import React from 'react';
import {
  View,
  Text,
  Modal,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {companionColors} from '../theme/colors';
import {TranscriptItem} from '../controllers/CompanionSessionController';
import {getPersonality} from '../prompts/personalities';
import {getCuratedModel} from '../models/curatedModels';

interface TranscriptSheetProps {
  visible: boolean;
  transcript: TranscriptItem[];
  personalityId?: string;
  modelId?: string;
  onClose: () => void;
  onClear: () => void;
}

export const TranscriptSheet: React.FC<TranscriptSheetProps> = ({
  visible,
  transcript,
  personalityId = 'calm',
  modelId = 'standard',
  onClose,
  onClear,
}) => {
  const activePersonality = getPersonality(personalityId as any);
  const activeModel = getCuratedModel(modelId as any);

  const formatTime = (ts: number) => {
    const d = new Date(ts);
    return d.toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent={true}
      onRequestClose={onClose}>
      <View style={styles.modalOverlay}>
        <SafeAreaView
          edges={['bottom', 'left', 'right']}
          style={styles.sheetContainer}>
          {/* Header */}
          <View style={styles.header}>
            <View style={styles.headerTitleGroup}>
              <Text style={styles.title}>Session Transcript</Text>
              <Text style={styles.activeConfigHeader}>
                {activePersonality.name} · {activeModel.name}
              </Text>
              <Text style={styles.subtitle}>
                Temporary in-memory record · Cleared on End
              </Text>
            </View>
            <TouchableOpacity
              style={styles.closeButton}
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Close transcript">
              <Text style={styles.closeButtonText}>Done</Text>
            </TouchableOpacity>
          </View>

          {/* Transcript List */}
          <ScrollView
            style={styles.scrollList}
            contentContainerStyle={styles.scrollContent}>
            {transcript.length === 0 ? (
              <View style={styles.emptyContainer}>
                <Text style={styles.emptyText}>
                  No observations recorded yet. Point the camera at an object to
                  begin.
                </Text>
              </View>
            ) : (
              transcript.map((item, index) => (
                <View key={item.id || index} style={styles.transcriptCard}>
                  <View style={styles.cardMeta}>
                    <Text style={styles.cardTurnLabel}>Turn {index + 1}</Text>
                    {item.personality && (
                      <Text style={styles.cardPersonality}>
                        {getPersonality(item.personality as any).name}
                      </Text>
                    )}
                    <Text style={styles.cardTime}>
                      {formatTime(item.timestamp)}
                    </Text>
                  </View>
                  <Text style={styles.cardText}>{item.text}</Text>
                </View>
              ))
            )}
          </ScrollView>

          {/* Footer actions */}
          <View style={styles.footer}>
            <TouchableOpacity
              style={[
                styles.clearButton,
                transcript.length === 0 && styles.disabledButton,
              ]}
              onPress={onClear}
              disabled={transcript.length === 0}
              accessibilityRole="button"
              accessibilityLabel="Clear current transcript">
              <Text
                style={[
                  styles.clearButtonText,
                  transcript.length === 0 && styles.disabledButtonText,
                ]}>
                Clear In-Memory Transcript
              </Text>
            </TouchableOpacity>
          </View>
        </SafeAreaView>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    justifyContent: 'flex-end',
  },
  sheetContainer: {
    backgroundColor: companionColors.background,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: '85%',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: companionColors.border,
  },
  headerTitleGroup: {
    flex: 1,
    marginRight: 12,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    color: companionColors.textPrimary,
  },
  activeConfigHeader: {
    fontSize: 13,
    fontWeight: '600',
    color: companionColors.primary,
    marginTop: 2,
  },
  subtitle: {
    fontSize: 12,
    color: companionColors.textSecondary,
    marginTop: 2,
  },
  closeButton: {
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  closeButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: companionColors.primary,
  },
  scrollList: {
    paddingHorizontal: 16,
  },
  scrollContent: {
    paddingTop: 12,
    paddingBottom: 24,
  },
  emptyContainer: {
    paddingVertical: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyText: {
    fontSize: 14,
    color: companionColors.textSecondary,
    textAlign: 'center',
    lineHeight: 20,
  },
  transcriptCard: {
    backgroundColor: companionColors.surface,
    borderRadius: 12,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: companionColors.border,
  },
  cardMeta: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  cardTurnLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: companionColors.textSecondary,
  },
  cardPersonality: {
    fontSize: 11,
    fontWeight: '600',
    color: companionColors.primary,
    backgroundColor: '#EDF5EF',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  cardTime: {
    fontSize: 11,
    color: companionColors.textSecondary,
  },
  cardText: {
    fontSize: 14,
    lineHeight: 20,
    color: companionColors.textPrimary,
  },
  footer: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: companionColors.border,
  },
  clearButton: {
    backgroundColor: '#FFF0F0',
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
  },
  clearButtonText: {
    color: '#D32F2F',
    fontWeight: '600',
    fontSize: 14,
  },
  disabledButton: {
    opacity: 0.4,
  },
  disabledButtonText: {
    color: companionColors.textSecondary,
  },
});
