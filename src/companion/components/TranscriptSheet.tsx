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

interface TranscriptSheetProps {
  visible: boolean;
  transcript: TranscriptItem[];
  onClose: () => void;
  onClear: () => void;
}

export const TranscriptSheet: React.FC<TranscriptSheetProps> = ({
  visible,
  transcript,
  onClose,
  onClear,
}) => {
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
            <View>
              <Text style={styles.title}>Session Transcript</Text>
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
                Clear session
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
    maxHeight: '80%',
    minHeight: '40%',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: companionColors.border,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    color: companionColors.textPrimary,
  },
  subtitle: {
    fontSize: 12,
    color: companionColors.textSecondary,
    marginTop: 2,
  },
  closeButton: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    minHeight: 48,
    minWidth: 48,
    justifyContent: 'center',
    alignItems: 'center',
  },
  closeButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: companionColors.primary,
  },
  scrollList: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
  },
  emptyContainer: {
    paddingVertical: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyText: {
    fontSize: 14,
    color: companionColors.textMuted,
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
    marginBottom: 6,
  },
  cardTurnLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: companionColors.primary,
  },
  cardTime: {
    fontSize: 11,
    color: companionColors.textMuted,
  },
  cardText: {
    fontSize: 15,
    lineHeight: 22,
    color: companionColors.textPrimary,
  },
  footer: {
    padding: 16,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: companionColors.border,
  },
  clearButton: {
    height: 48,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(238, 129, 92, 0.12)',
  },
  clearButtonText: {
    fontSize: 15,
    fontWeight: '600',
    color: companionColors.accentTerracotta,
  },
  disabledButton: {
    backgroundColor: 'transparent',
  },
  disabledButtonText: {
    color: companionColors.textMuted,
  },
});
