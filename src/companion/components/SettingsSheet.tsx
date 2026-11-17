import React from 'react';
import {
  View,
  Text,
  Modal,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Switch,
} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {companionColors} from '../theme/colors';

interface SettingsSheetProps {
  visible: boolean;
  isMuted: boolean;
  cooldownDurationMs: number;
  onToggleVoice: (voiceEnabled: boolean) => void;
  onSelectCooldown: (ms: number) => void;
  onClose: () => void;
}

const PACE_OPTIONS = [
  {label: 'Brag (2s)', ms: 2000},
  {label: 'Calm (3s)', ms: 3000},
  {label: 'Leisurely (5s)', ms: 5000},
  {label: 'Spaced (8s)', ms: 8000},
];

export const SettingsSheet: React.FC<SettingsSheetProps> = ({
  visible,
  isMuted,
  cooldownDurationMs,
  onToggleVoice,
  onSelectCooldown,
  onClose,
}) => {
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
            <Text style={styles.title}>Companion Settings</Text>
            <TouchableOpacity
              style={styles.closeButton}
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Close settings">
              <Text style={styles.closeButtonText}>Done</Text>
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.content}>
            {/* Voice commentary section */}
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Speech</Text>
              <View style={styles.settingRow}>
                <View style={styles.settingTextContainer}>
                  <Text style={styles.settingLabel}>Spoken commentary</Text>
                  <Text style={styles.settingDescription}>
                    Speak observations aloud as they are generated
                  </Text>
                </View>
                <Switch
                  value={!isMuted}
                  onValueChange={onToggleVoice}
                  trackColor={{
                    false: companionColors.border,
                    true: companionColors.primary,
                  }}
                  thumbColor={companionColors.surface}
                  accessibilityLabel="Toggle spoken commentary"
                />
              </View>
            </View>

            {/* Commentary pace section */}
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Commentary Pace</Text>
              <Text style={styles.settingDescription}>
                Pause between completed commentary turns
              </Text>
              <View style={styles.paceButtonGrid}>
                {PACE_OPTIONS.map(opt => {
                  const isSelected = cooldownDurationMs === opt.ms;
                  return (
                    <TouchableOpacity
                      key={opt.ms}
                      style={[
                        styles.paceButton,
                        isSelected && styles.paceButtonActive,
                      ]}
                      onPress={() => onSelectCooldown(opt.ms)}
                      accessibilityRole="button"
                      accessibilityLabel={`Commentary pace: ${opt.label}`}>
                      <Text
                        style={[
                          styles.paceButtonText,
                          isSelected && styles.paceButtonTextActive,
                        ]}>
                        {opt.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            {/* Active models & qualification */}
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>On-Device Engines</Text>
              <View style={styles.infoCard}>
                <Text style={styles.infoRowTitle}>Vision</Text>
                <Text style={styles.infoRowValue}>
                  SmolVLM-500M-Instruct (Q8_0) + mmproj
                </Text>
                <Text style={styles.infoSubtext}>
                  ggml-org/SmolVLM-500M-Instruct-GGUF (~545 MB)
                </Text>

                <View style={styles.divider} />

                <Text style={styles.infoRowTitle}>Speech</Text>
                <Text style={styles.infoRowValue}>
                  Phonon 31M English / On-device system voice
                </Text>
                <Text style={styles.infoSubtext}>
                  Local offline acoustic synthesis
                </Text>
              </View>
            </View>

            {/* Privacy Guarantee */}
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>
                Privacy & Offline Guarantee
              </Text>
              <View style={styles.privacyCard}>
                <Text style={styles.privacyText}>
                  • Core inference is 100% on-device. Images never leave your
                  phone.
                </Text>
                <Text style={styles.privacyText}>
                  • Temporary frame captures are downsampled to 512px and
                  immediately deleted from storage after processing.
                </Text>
                <Text style={styles.privacyText}>
                  • No microphone audio is recorded during commentary.
                </Text>
                <Text style={styles.privacyText}>
                  • Transcripts remain in memory only during the active session.
                </Text>
                <Text style={styles.privacyText}>
                  • No analytics, telemetry, cloud LLMs, or accounts.
                </Text>
              </View>
            </View>
          </ScrollView>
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
  content: {
    padding: 20,
  },
  section: {
    marginBottom: 24,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: companionColors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 8,
  },
  settingRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: companionColors.surface,
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: companionColors.border,
  },
  settingTextContainer: {
    flex: 1,
    paddingRight: 16,
  },
  settingLabel: {
    fontSize: 16,
    fontWeight: '600',
    color: companionColors.textPrimary,
  },
  settingDescription: {
    fontSize: 13,
    color: companionColors.textSecondary,
    marginTop: 2,
    lineHeight: 18,
  },
  paceButtonGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 10,
  },
  paceButton: {
    flex: 1,
    minWidth: '45%',
    height: 48,
    borderRadius: 10,
    backgroundColor: companionColors.surface,
    borderWidth: 1,
    borderColor: companionColors.border,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  paceButtonActive: {
    backgroundColor: companionColors.primary,
    borderColor: companionColors.primary,
  },
  paceButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: companionColors.textPrimary,
  },
  paceButtonTextActive: {
    color: companionColors.white,
  },
  infoCard: {
    backgroundColor: companionColors.surface,
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: companionColors.border,
  },
  infoRowTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: companionColors.primary,
    textTransform: 'uppercase',
  },
  infoRowValue: {
    fontSize: 15,
    fontWeight: '600',
    color: companionColors.textPrimary,
    marginTop: 2,
  },
  infoSubtext: {
    fontSize: 12,
    color: companionColors.textMuted,
    marginTop: 2,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: companionColors.border,
    marginVertical: 12,
  },
  privacyCard: {
    backgroundColor: 'rgba(52, 103, 71, 0.08)',
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(52, 103, 71, 0.2)',
  },
  privacyText: {
    fontSize: 13,
    color: companionColors.textPrimary,
    lineHeight: 20,
    marginBottom: 6,
  },
});
