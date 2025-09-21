import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Alert, ScrollView, Platform } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import * as MediaLibrary from 'expo-media-library';
import { useAuth } from '../contexts/AuthContext';

export default function SubmitAssignment({ navigation, route }) {
  const { assignment, classroom } = route.params;
  const [files, setFiles] = useState([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const { user, addSubmission, getSubmissionByAssignmentAndStudent } = useAuth();

  // Check if student has already submitted this assignment
  const existingSubmission = getSubmissionByAssignmentAndStudent ? 
    getSubmissionByAssignmentAndStudent(assignment.id, user.userId) : null;

  const pickDocuments = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: [
          'application/pdf', 
          'application/msword', 
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          'image/*'
        ],
        copyToCacheDirectory: true,
        multiple: false,
      });
      
      console.log('Document picker result:', result);
      
      if (!result.canceled) {
        let selectedFile;
        
        if (result.assets && result.assets.length > 0) {
          selectedFile = result.assets[0];
        } else if (result.uri) {
          selectedFile = result;
        }
        
        if (selectedFile && selectedFile.uri) {
          if (selectedFile.size > 10 * 1024 * 1024) {
            Alert.alert('File Too Large', 'Please select a file smaller than 10MB.');
            return;
          }

          setFiles([{
            type: 'document',
            name: selectedFile.name,
            size: selectedFile.size,
            uri: selectedFile.uri,
            mimeType: selectedFile.mimeType || selectedFile.type
          }]);
          
          Alert.alert('Success', `File "${selectedFile.name}" selected successfully!`);
        } else {
          console.log('No valid file found in result');
          Alert.alert('Error', 'No valid file selected');
        }
      }
    } catch (err) {
      console.error('Document picker error:', err);
      Alert.alert('Error', 'Failed to pick document: ' + err.message);
    }
  };

  const handleQuestionPaperDownload = async () => {
    if (!assignment.questionPaper) {
      Alert.alert('No Question Paper', 'This assignment does not have a question paper attached.');
      return;
    }

    Alert.alert(
      'Download Question Paper',
      `Do you want to download "${assignment.questionPaperName || 'Question Paper'}"?`,
      [
        {
          text: 'Cancel',
          style: 'cancel',
        },
        {
          text: 'Download',
          onPress: () => performQuestionPaperDownload(),
        },
      ]
    );
  };

  const performQuestionPaperDownload = async () => {
    if (!assignment.questionPaper) return;
    
    setIsDownloading(true);
    
    try {
      const fileName = assignment.questionPaperName || `${assignment.title}_QuestionPaper.pdf`;
      
      // Check if it's a web URL or local file
      if (assignment.questionPaper.startsWith('http')) {
        // Download from web URL
        await downloadFromWeb(assignment.questionPaper, fileName);
      } else {
        // Handle local file
        await downloadLocalFile(assignment.questionPaper, fileName);
      }
      
    } catch (error) {
      console.error('Download error:', error);
      Alert.alert('Download Failed', 'Could not download the question paper. Please try again or contact your instructor.');
    } finally {
      setIsDownloading(false);
    }
  };

  const downloadFromWeb = async (url, fileName) => {
    try {
      // Download to app's document directory first
      const fileUri = FileSystem.documentDirectory + fileName;
      const downloadResult = await FileSystem.downloadAsync(url, fileUri);
      
      if (downloadResult.status === 200) {
        await saveToDevice(downloadResult.uri, fileName);
      } else {
        throw new Error('Download failed');
      }
    } catch (error) {
      console.error('Web download error:', error);
      throw error;
    }
  };

  const downloadLocalFile = async (sourceUri, fileName) => {
    try {
      // Copy the local file to a new location
      const fileUri = FileSystem.documentDirectory + fileName;
      await FileSystem.copyAsync({
        from: sourceUri,
        to: fileUri
      });
      
      await saveToDevice(fileUri, fileName);
    } catch (error) {
      console.error('Local file download error:', error);
      throw error;
    }
  };

  const saveToDevice = async (fileUri, fileName) => {
    try {
      if (Platform.OS === 'android') {
        // On Android, try to save to Downloads folder
        const permissions = await MediaLibrary.requestPermissionsAsync();
        
        if (permissions.granted) {
          const asset = await MediaLibrary.createAssetAsync(fileUri);
          const album = await MediaLibrary.getAlbumAsync('Downloads');
          
          if (album == null) {
            await MediaLibrary.createAlbumAsync('Downloads', asset, false);
          } else {
            await MediaLibrary.addAssetsToAlbumAsync([asset], album, false);
          }
          
          Alert.alert(
            'Download Complete!',
            `"${fileName}" has been saved to your Downloads folder.`,
            [{ text: 'OK' }]
          );
        } else {
          // Fallback to sharing if no permissions
          await shareFile(fileUri, fileName);
        }
      } else {
        // On iOS, use sharing
        await shareFile(fileUri, fileName);
      }
    } catch (error) {
      console.error('Save to device error:', error);
      // Fallback to sharing
      await shareFile(fileUri, fileName);
    }
  };

  const shareFile = async (fileUri, fileName) => {
    try {
      const canShare = await Sharing.isAvailableAsync();
      
      if (canShare) {
        await Sharing.shareAsync(fileUri, {
          mimeType: 'application/pdf',
          dialogTitle: `Save ${fileName}`,
          UTI: 'public.data'
        });
        
        Alert.alert(
          'File Ready',
          `"${fileName}" is ready to save. Choose your preferred app to save or share the file.`,
          [{ text: 'OK' }]
        );
      } else {
        Alert.alert('Cannot Share', 'File sharing is not available on this device.');
      }
    } catch (error) {
      console.error('Share error:', error);
      Alert.alert('Share Failed', 'Could not share the file.');
    }
  };

  const handleSubmit = async () => {
    if (files.length === 0) {
      Alert.alert('Error', 'Please select a file to submit');
      return;
    }

    const action = existingSubmission ? 'resubmit' : 'submit';
    const actionText = existingSubmission ? 'Resubmit' : 'Submit';
    
    Alert.alert(
      `${actionText} Assignment`,
      `Are you sure you want to ${action.toLowerCase()} this assignment?${existingSubmission ? ' This will replace your previous submission.' : ''}`,
      [
        {
          text: 'Cancel',
          style: 'cancel',
        },
        {
          text: actionText,
          style: existingSubmission ? 'destructive' : 'default',
          onPress: () => performSubmission(),
        },
      ]
    );
  };

  const performSubmission = async () => {
    setIsSubmitting(true);
    
    try {
      const submissionData = {
        assignmentId: assignment.id,
        classroomId: classroom.id,
        assignmentName: assignment.title,
        classroomName: classroom.name,
        studentId: user.userId,
        studentName: user.name,
        files: files,
        submittedAt: new Date().toISOString(),
        status: 'submitted',
        isResubmission: !!existingSubmission,
        previousSubmissionId: existingSubmission?.id || null,
      };

      addSubmission(submissionData);
      
      const successMessage = existingSubmission 
        ? `Assignment "${assignment.title}" resubmitted successfully!`
        : `Assignment "${assignment.title}" submitted successfully!`;
        
      Alert.alert('Success', successMessage);
      navigation.goBack();
    } catch (error) {
      console.error('Submission error:', error);
      Alert.alert('Error', 'Failed to submit assignment: ' + error.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const clearSelection = () => {
    Alert.alert(
      'Remove File',
      'Are you sure you want to remove the selected file?',
      [
        {
          text: 'Cancel',
          style: 'cancel',
        },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: () => setFiles([]),
        },
      ]
    );
  };

  const formatFileSize = (bytes) => {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  };

  const formatDate = (dateString) => {
    return new Date(dateString).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const isOverdue = new Date(assignment.dueDate) < new Date();

  return (
    <ScrollView style={styles.container} showsVerticalScrollIndicator={false}>
      <Text style={styles.title}>Submit Assignment</Text>
      <Text style={styles.assignmentTitle}>{assignment.title}</Text>
      <Text style={styles.classroomName}>For: {classroom.name}</Text>
      <Text style={styles.studentInfo}>Student: {user.name} ({user.userId})</Text>
      
      {/* Assignment Description */}
      {assignment.description && (
        <View style={styles.descriptionContainer}>
          <Text style={styles.sectionTitle}>📝 Description</Text>
          <Text style={styles.descriptionText}>{assignment.description}</Text>
        </View>
      )}

      {/* Due Date Information */}
      <View style={[styles.dueDateContainer, isOverdue && styles.overdueContainer]}>
        <Text style={styles.dueDateLabel}>Due Date:</Text>
        <Text style={[styles.dueDateText, isOverdue && styles.overdue]}>
          {new Date(assignment.dueDate).toLocaleDateString('en-US', {
            year: 'numeric',
            month: 'long',
            day: 'numeric',
          })}
          {isOverdue && ' (Overdue)'}
        </Text>
      </View>

      {/* Previous Submission Info */}
      {existingSubmission && (
        <View style={styles.existingSubmissionContainer}>
          <Text style={styles.existingSubmissionTitle}>📋 Previous Submission</Text>
          <Text style={styles.existingSubmissionText}>
            Submitted: {formatDate(existingSubmission.submittedAt)}
          </Text>
          <Text style={styles.existingSubmissionText}>
            File: {existingSubmission.files[0]?.name || 'Unknown file'}
          </Text>
          <Text style={styles.resubmissionNote}>
            You can resubmit to replace your previous submission.
          </Text>
        </View>
      )}

      {/* Question Paper Section */}
      {assignment.questionPaper && (
        <View style={styles.questionPaperContainer}>
          <Text style={styles.sectionTitle}>📄 Question Paper</Text>
          <View style={styles.questionPaperInfo}>
            <View style={styles.questionPaperDetails}>
              <Text style={styles.questionPaperName}>
                {assignment.questionPaperName || 'Question Paper'}
              </Text>
              <Text style={styles.questionPaperSubtext}>
                Tap to download the assignment question paper
              </Text>
            </View>
            <TouchableOpacity 
              style={[
                styles.downloadButton,
                isDownloading && styles.downloadingButton
              ]}
              onPress={handleQuestionPaperDownload}
              disabled={isDownloading}
            >
              <Text style={styles.downloadButtonText}>
                {isDownloading ? '⏳ Downloading...' : '📥 Download'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* File Upload Section */}
      <View style={styles.uploadSection}>
        <Text style={styles.sectionTitle}>📤 Your Submission</Text>
        
        <TouchableOpacity 
          style={styles.uploadButton} 
          onPress={pickDocuments}
          disabled={isSubmitting}
        >
          <Text style={styles.uploadButtonText}>
            {files.length > 0 ? '🔄 Change Document' : '📎 Select Document'}
          </Text>
        </TouchableOpacity>

        {files.length > 0 ? (
          <View style={styles.fileContainer}>
            <View style={styles.fileInfo}>
              <Text style={styles.fileName} numberOfLines={2}>{files[0].name}</Text>
              <Text style={styles.fileDetails}>
                {files[0].mimeType?.split('/')[1]?.toUpperCase() || 'Document'} • {formatFileSize(files[0].size)}
              </Text>
            </View>
            <TouchableOpacity 
              style={styles.removeButton} 
              onPress={clearSelection}
              disabled={isSubmitting}
            >
              <Text style={styles.removeText}>✕</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.noFileContainer}>
            <Text style={styles.noFileText}>📂 No file selected</Text>
            <Text style={styles.noFileSubtext}>Select a document to submit your assignment</Text>
          </View>
        )}

        <Text style={styles.supportedFormats}>
          📋 Supported formats: PDF, DOC, DOCX, Images (Max: 10MB)
        </Text>
      </View>
      
      {/* Submit Button */}
      <TouchableOpacity 
        style={[
          styles.submitButton, 
          files.length === 0 && styles.disabledButton,
          isSubmitting && styles.loadingButton
        ]}
        onPress={handleSubmit}
        disabled={files.length === 0 || isSubmitting}
      >
        <Text style={styles.submitButtonText}>
          {isSubmitting 
            ? '⏳ Submitting...' 
            : files.length > 0 
              ? existingSubmission 
                ? '🔄 Resubmit Assignment' 
                : '✅ Submit Assignment'
              : '📎 Select a file to submit'
          }
        </Text>
      </TouchableOpacity>

      <View style={styles.bottomPadding} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f8f9fa',
  },
  title: {
    fontSize: 24,
    fontWeight: 'bold',
    marginBottom: 10,
    marginTop: 20,
    textAlign: 'center',
    color: '#2c3e50',
    paddingHorizontal: 20,
  },
  assignmentTitle: {
    fontSize: 18,
    fontWeight: '600',
    marginBottom: 5,
    textAlign: 'center',
    color: '#34495e',
    paddingHorizontal: 20,
  },
  classroomName: {
    fontSize: 16,
    marginBottom: 5,
    textAlign: 'center',
    color: '#7f8c8d',
  },
  studentInfo: {
    fontSize: 14,
    marginBottom: 20,
    textAlign: 'center',
    color: '#95a5a6',
    fontStyle: 'italic',
  },
  descriptionContainer: {
    backgroundColor: '#fff',
    marginHorizontal: 20,
    marginBottom: 15,
    padding: 15,
    borderRadius: 10,
    borderLeftWidth: 4,
    borderLeftColor: '#9b59b6',
  },
  descriptionText: {
    fontSize: 14,
    color: '#2c3e50',
    lineHeight: 20,
  },
  dueDateContainer: {
    backgroundColor: '#fff',
    marginHorizontal: 20,
    marginBottom: 15,
    padding: 15,
    borderRadius: 10,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderLeftWidth: 4,
    borderLeftColor: '#3498db',
  },
  overdueContainer: {
    borderLeftColor: '#e74c3c',
    backgroundColor: '#fdf2f2',
  },
  dueDateLabel: {
    fontSize: 16,
    fontWeight: '600',
    color: '#2c3e50',
  },
  dueDateText: {
    fontSize: 16,
    color: '#27ae60',
    fontWeight: '500',
  },
  overdue: {
    color: '#e74c3c',
    fontWeight: '600',
  },
  existingSubmissionContainer: {
    backgroundColor: '#fff3cd',
    marginHorizontal: 20,
    marginBottom: 15,
    padding: 15,
    borderRadius: 10,
    borderLeftWidth: 4,
    borderLeftColor: '#ffc107',
  },
  existingSubmissionTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#856404',
    marginBottom: 8,
  },
  existingSubmissionText: {
    fontSize: 14,
    color: '#856404',
    marginBottom: 4,
  },
  resubmissionNote: {
    fontSize: 12,
    color: '#856404',
    fontStyle: 'italic',
    marginTop: 8,
  },
  questionPaperContainer: {
    backgroundColor: '#e8f5e8',
    marginHorizontal: 20,
    marginBottom: 15,
    padding: 15,
    borderRadius: 10,
    borderLeftWidth: 4,
    borderLeftColor: '#27ae60',
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#2c3e50',
    marginBottom: 10,
  },
  questionPaperInfo: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  questionPaperDetails: {
    flex: 1,
    marginRight: 10,
  },
  questionPaperName: {
    fontSize: 16,
    color: '#27ae60',
    fontWeight: '500',
    marginBottom: 4,
  },
  questionPaperSubtext: {
    fontSize: 12,
    color: '#27ae60',
    opacity: 0.8,
  },
  downloadButton: {
    backgroundColor: '#27ae60',
    paddingHorizontal: 15,
    paddingVertical: 8,
    borderRadius: 6,
  },
  downloadingButton: {
    backgroundColor: '#f39c12',
  },
  downloadButtonText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '500',
  },
  uploadSection: {
    marginHorizontal: 20,
    marginBottom: 20,
  },
  uploadButton: {
    backgroundColor: '#3498db',
    padding: 15,
    borderRadius: 10,
    alignItems: 'center',
    marginBottom: 15,
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 2,
    },
    shadowOpacity: 0.1,
    shadowRadius: 3.84,
    elevation: 5,
  },
  uploadButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  fileContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    padding: 15,
    borderRadius: 10,
    marginBottom: 15,
    borderWidth: 1,
    borderColor: '#e0e6ed',
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 1,
    },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 2,
  },
  fileInfo: {
    flex: 1,
  },
  fileName: {
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 5,
    color: '#2c3e50',
  },
  fileDetails: {
    fontSize: 14,
    color: '#7f8c8d',
  },
  removeButton: {
    padding: 8,
    backgroundColor: '#e74c3c',
    borderRadius: 20,
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 10,
  },
  removeText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  noFileContainer: {
    backgroundColor: '#fff',
    padding: 20,
    borderRadius: 10,
    marginBottom: 15,
    borderWidth: 2,
    borderColor: '#e0e6ed',
    borderStyle: 'dashed',
    alignItems: 'center',
  },
  noFileText: {
    fontSize: 16,
    color: '#7f8c8d',
    marginBottom: 5,
    fontWeight: '500',
  },
  noFileSubtext: {
    fontSize: 14,
    color: '#bdc3c7',
    textAlign: 'center',
  },
  supportedFormats: {
    textAlign: 'center',
    color: '#7f8c8d',
    fontSize: 12,
    fontStyle: 'italic',
  },
  submitButton: {
    backgroundColor: '#27ae60',
    padding: 16,
    borderRadius: 10,
    alignItems: 'center',
    marginHorizontal: 20,
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 2,
    },
    shadowOpacity: 0.1,
    shadowRadius: 3.84,
    elevation: 5,
  },
  disabledButton: {
    backgroundColor: '#bdc3c7',
  },
  loadingButton: {
    backgroundColor: '#f39c12',
  },
  submitButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  bottomPadding: {
    height: 30,
  },
});