import React, {useState} from 'react';
import {
  View,
  Text,
  Modal,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Switch,
  TextInput,
  Alert,
} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {observer} from 'mobx-react';
import {companionColors} from '../theme/colors';
import {companionSettings, FocusPreset} from '../store/companionSettings';
import {
  getAllPersonalities,
  CompanionPersonalityId,
} from '../prompts/personalities';
import {getCuratedModel} from '../models/curatedModels';
import {MAX_FOCUS_LENGTH, validateFocusText} from '../prompts/promptComposer';

interface SettingsSheetProps {
  visible: boolean;
  isMuted?: boolean;
  cooldownDurationMs?: number;
  onToggleVoice?: (voiceEnabled: boolean) => void;
  onSelectCooldown?: (ms: number) => void;
  onOpenModelSheet?: () => void;
  onClose: () => void;
}

const PACE_OPTIONS = [
  {label: 'Brief (2s)', ms: 2000},
  {label: 'Calm (3s)', ms: 3000},
  {label: 'Leisurely (5s)', ms: 5000},
  {label: 'Spaced (8s)', ms: 8000},
];

const FOCUS_EXAMPLES = [
  'Focus on the plants',
  'Describe colours and shapes',
  'Keep it very brief',
];

export const SettingsSheet: React.FC<SettingsSheetProps> = observer(
  ({
    visible,
    isMuted = companionSettings.isMuted,
    cooldownDurationMs = companionSettings.cooldownDurationMs,
    onToggleVoice,
    onSelectCooldown,
    onOpenModelSheet,
    onClose,
  }) => {
    const [isSavingPreset, setIsSavingPreset] = useState(false);
    const [presetNameInput, setPresetNameInput] = useState('');
    const [presetError, setPresetError] = useState<string | null>(null);

    // Preset editing state
    const [editingPresetId, setEditingPresetId] = useState<string | null>(null);
    const [editingPresetName, setEditingPresetName] = useState('');
    const [editingPresetText, setEditingPresetText] = useState('');
    const [editingPresetError, setEditingPresetError] = useState<string | null>(
      null,
    );

    const personalities = getAllPersonalities();
    const selectedModel = getCuratedModel(companionSettings.selectedModelId);

    const handlePersonalitySelect = (id: CompanionPersonalityId) => {
      companionSettings.setPersonality(id);
    };

    const handleFocusChange = (text: string) => {
      companionSettings.setActiveFocus(text);
    };

    const handleExampleTap = (example: string) => {
      companionSettings.setActiveFocus(example);
    };

    const handleStartSavePreset = () => {
      const activeText = companionSettings.activeFocus.trim();
      if (!activeText) {
        Alert.alert(
          'Focus Required',
          'Enter what to pay attention to before saving as a preset.',
        );
        return;
      }
      if (companionSettings.savedPresets.length >= 5) {
        Alert.alert(
          'Preset Limit Reached',
          'You can save up to 5 presets. Please delete an existing preset to save a new one.',
        );
        return;
      }
      setPresetNameInput('');
      setPresetError(null);
      setIsSavingPreset(true);
    };

    const handleConfirmSavePreset = () => {
      const activeText = companionSettings.activeFocus.trim();
      const res = companionSettings.savePreset(presetNameInput, activeText);
      if (res.success) {
        setIsSavingPreset(false);
        setPresetNameInput('');
        setPresetError(null);
      } else {
        setPresetError(res.error || 'Failed to save preset.');
      }
    };

    const handleCancelSavePreset = () => {
      setIsSavingPreset(false);
      setPresetNameInput('');
      setPresetError(null);
    };

    const handleStartEditPreset = (preset: FocusPreset) => {
      setIsSavingPreset(false);
      setEditingPresetId(preset.id);
      setEditingPresetName(preset.name);
      setEditingPresetText(preset.text);
      setEditingPresetError(null);
    };

    const handleCancelEditPreset = () => {
      setEditingPresetId(null);
      setEditingPresetName('');
      setEditingPresetText('');
      setEditingPresetError(null);
    };

    const handleConfirmEditPreset = () => {
      if (!editingPresetId) return;
      const res = companionSettings.updatePreset(
        editingPresetId,
        editingPresetName,
        editingPresetText,
      );
      if (res.success) {
        setEditingPresetId(null);
        setEditingPresetName('');
        setEditingPresetText('');
        setEditingPresetError(null);
      } else {
        setEditingPresetError(res.error || 'Failed to update preset.');
      }
    };

    const handleDeletePreset = (id: string, name: string) => {
      Alert.alert('Delete Preset', `Delete "${name}"?`, [
        {text: 'Cancel', style: 'cancel'},
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => companionSettings.deletePreset(id),
        },
      ]);
    };

    const handleApplyPreset = (id: string) => {
      companionSettings.applyPreset(id);
    };

    const handleToggleMute = (enabled: boolean) => {
      if (onToggleVoice) {
        onToggleVoice(enabled);
      } else {
        companionSettings.setMuted(!enabled);
      }
    };

    const handlePaceChange = (ms: number) => {
      if (onSelectCooldown) {
        onSelectCooldown(ms);
      } else {
        companionSettings.setCooldownDuration(ms);
      }
    };

    const activeFocusLength = companionSettings.activeFocus.length;
    const focusValidation = validateFocusText(companionSettings.activeFocus);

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

            <ScrollView
              style={styles.content}
              contentContainerStyle={styles.scrollContent}
              keyboardShouldPersistTaps="handled">
              {/* 1. Personality Section */}
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Personality</Text>
                <Text style={styles.sectionDescription}>
                  Changes phrasing and warmth while maintaining strict visual
                  grounding.
                </Text>
                <View style={styles.personalityGrid}>
                  {personalities.map(p => {
                    const isSelected = companionSettings.personality === p.id;
                    return (
                      <TouchableOpacity
                        key={p.id}
                        style={[
                          styles.personalityCard,
                          isSelected && styles.personalityCardActive,
                        ]}
                        onPress={() => handlePersonalitySelect(p.id)}
                        accessibilityRole="button"
                        accessibilityLabel={`Select ${p.name} personality`}>
                        <View style={styles.personalityHeader}>
                          <Text
                            style={[
                              styles.personalityName,
                              isSelected && styles.personalityNameActive,
                            ]}>
                            {p.name}
                          </Text>
                          {isSelected && (
                            <View style={styles.radioDot}>
                              <View style={styles.radioInner} />
                            </View>
                          )}
                        </View>
                        <Text style={styles.personalityExplanation}>
                          {p.oneLineExplanation}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>

              {/* 2. Focus Prompt Section */}
              <View style={styles.section}>
                <View style={styles.sectionTitleRow}>
                  <Text style={styles.sectionTitle}>Focus</Text>
                  <Text
                    style={[
                      styles.charCount,
                      !focusValidation.isValid && styles.charCountError,
                    ]}>
                    {activeFocusLength} / {MAX_FOCUS_LENGTH}
                  </Text>
                </View>
                <Text style={styles.sectionDescription}>
                  What should I pay attention to? Leave blank to restore general
                  commentary.
                </Text>

                <TextInput
                  style={[
                    styles.focusInput,
                    !focusValidation.isValid && styles.focusInputError,
                  ]}
                  value={companionSettings.activeFocus}
                  onChangeText={handleFocusChange}
                  placeholder="e.g. Focus on the plants, describe colours and shapes..."
                  placeholderTextColor={companionColors.textSecondary}
                  multiline={true}
                  numberOfLines={3}
                  maxLength={MAX_FOCUS_LENGTH + 20}
                  accessibilityLabel="Focus prompt input"
                />

                {!focusValidation.isValid && (
                  <Text style={styles.errorText}>{focusValidation.error}</Text>
                )}

                {/* Example Quick Pills */}
                <View style={styles.examplesContainer}>
                  <Text style={styles.examplesLabel}>Examples:</Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    style={styles.examplesScroll}>
                    {FOCUS_EXAMPLES.map(ex => (
                      <TouchableOpacity
                        key={ex}
                        style={styles.examplePill}
                        onPress={() => handleExampleTap(ex)}
                        accessibilityRole="button"
                        accessibilityLabel={`Use example focus: ${ex}`}>
                        <Text style={styles.exampleText}>{ex}</Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                </View>

                {/* Preset Save Form / Action */}
                {isSavingPreset ? (
                  <View style={styles.savePresetBox}>
                    <Text style={styles.savePresetTitle}>Name this preset</Text>
                    <TextInput
                      style={styles.presetNameInput}
                      value={presetNameInput}
                      onChangeText={setPresetNameInput}
                      placeholder="e.g. Garden Walk, Reading Desk"
                      placeholderTextColor={companionColors.textSecondary}
                      autoFocus={true}
                    />
                    {presetError && (
                      <Text style={styles.presetErrorText}>{presetError}</Text>
                    )}
                    <View style={styles.presetActionRow}>
                      <TouchableOpacity
                        style={styles.presetCancelBtn}
                        onPress={handleCancelSavePreset}>
                        <Text style={styles.presetCancelText}>Cancel</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.presetSaveBtn}
                        onPress={handleConfirmSavePreset}>
                        <Text style={styles.presetSaveText}>Save Preset</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                ) : (
                  <View style={styles.presetToolbar}>
                    <TouchableOpacity
                      style={styles.savePresetBtn}
                      onPress={handleStartSavePreset}
                      accessibilityRole="button"
                      accessibilityLabel="Save current focus as preset">
                      <Text style={styles.savePresetBtnText}>
                        + Save as Preset (
                        {companionSettings.savedPresets.length}/5)
                      </Text>
                    </TouchableOpacity>
                    {companionSettings.activeFocus.trim().length > 0 && (
                      <TouchableOpacity
                        style={styles.clearFocusBtn}
                        onPress={() => companionSettings.setActiveFocus('')}
                        accessibilityRole="button"
                        accessibilityLabel="Clear active focus">
                        <Text style={styles.clearFocusText}>Clear</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                )}

                {/* Saved Presets List */}
                {companionSettings.savedPresets.length > 0 && (
                  <View style={styles.presetsList}>
                    <Text style={styles.presetsListHeader}>Saved Presets</Text>
                    {companionSettings.savedPresets.map(preset => {
                      const isActive =
                        companionSettings.activeFocus.trim() ===
                        preset.text.trim();
                      const isEditing = editingPresetId === preset.id;

                      if (isEditing) {
                        return (
                          <View key={preset.id} style={styles.editPresetBox}>
                            <Text style={styles.editPresetTitle}>
                              Edit Preset
                            </Text>
                            <TextInput
                              style={styles.presetNameInput}
                              value={editingPresetName}
                              onChangeText={setEditingPresetName}
                              placeholder="Preset name"
                              placeholderTextColor={
                                companionColors.textSecondary
                              }
                              accessibilityLabel="Edit preset name input"
                            />
                            <TextInput
                              style={styles.presetTextInput}
                              value={editingPresetText}
                              onChangeText={setEditingPresetText}
                              placeholder="What should I pay attention to?"
                              placeholderTextColor={
                                companionColors.textSecondary
                              }
                              multiline={true}
                              numberOfLines={2}
                              maxLength={MAX_FOCUS_LENGTH + 10}
                              accessibilityLabel="Edit preset focus text input"
                            />
                            <Text style={styles.editPresetCharCount}>
                              {editingPresetText.length} / {MAX_FOCUS_LENGTH}
                            </Text>
                            {editingPresetError && (
                              <Text style={styles.presetErrorText}>
                                {editingPresetError}
                              </Text>
                            )}
                            <View style={styles.presetActionRow}>
                              <TouchableOpacity
                                style={styles.presetCancelBtn}
                                onPress={handleCancelEditPreset}
                                accessibilityRole="button"
                                accessibilityLabel="Cancel editing preset">
                                <Text style={styles.presetCancelText}>
                                  Cancel
                                </Text>
                              </TouchableOpacity>
                              <TouchableOpacity
                                style={styles.presetSaveBtn}
                                onPress={handleConfirmEditPreset}
                                accessibilityRole="button"
                                accessibilityLabel="Save preset changes">
                                <Text style={styles.presetSaveText}>
                                  Save Changes
                                </Text>
                              </TouchableOpacity>
                            </View>
                          </View>
                        );
                      }

                      return (
                        <View key={preset.id} style={styles.presetItemRow}>
                          <TouchableOpacity
                            style={styles.presetItemContent}
                            onPress={() => handleApplyPreset(preset.id)}
                            accessibilityRole="button"
                            accessibilityLabel={`Apply preset ${preset.name}`}>
                            <Text
                              style={[
                                styles.presetItemName,
                                isActive && styles.presetItemNameActive,
                              ]}>
                              {preset.name} {isActive && '(active)'}
                            </Text>
                            <Text
                              style={styles.presetItemText}
                              numberOfLines={1}>
                              {preset.text}
                            </Text>
                          </TouchableOpacity>
                          <View style={styles.presetItemActions}>
                            <TouchableOpacity
                              style={styles.editPresetBtn}
                              onPress={() => handleStartEditPreset(preset)}
                              accessibilityRole="button"
                              accessibilityLabel={`Edit preset ${preset.name}`}>
                              <Text style={styles.editPresetBtnText}>Edit</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                              style={styles.deletePresetBtn}
                              onPress={() =>
                                handleDeletePreset(preset.id, preset.name)
                              }
                              accessibilityRole="button"
                              accessibilityLabel={`Delete preset ${preset.name}`}>
                              <Text style={styles.deletePresetText}>✕</Text>
                            </TouchableOpacity>
                          </View>
                        </View>
                      );
                    })}
                  </View>
                )}
              </View>

              {/* 3. Voice & Commentary Pace */}
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Speech & Pace</Text>
                <View style={styles.settingRow}>
                  <View style={styles.settingTextContainer}>
                    <Text style={styles.settingLabel}>Spoken commentary</Text>
                    <Text style={styles.settingDescription}>
                      Speak observations aloud as they are generated
                    </Text>
                  </View>
                  <Switch
                    value={!isMuted}
                    onValueChange={handleToggleMute}
                    trackColor={{
                      false: companionColors.border,
                      true: companionColors.primary,
                    }}
                    thumbColor={companionColors.surface}
                    accessibilityLabel="Toggle spoken commentary"
                  />
                </View>

                <View style={styles.paceContainer}>
                  <Text style={styles.settingLabel}>Commentary Pace</Text>
                  <Text style={styles.settingDescription}>
                    Pause after completion of the whole spoken turn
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
                          onPress={() => handlePaceChange(opt.ms)}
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
              </View>

              {/* 4. On-Device Model */}
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>On-Device Model</Text>
                <View style={styles.modelSummaryCard}>
                  <View style={styles.modelSummaryLeft}>
                    <Text style={styles.modelSummaryName}>
                      {selectedModel.name}
                    </Text>
                    <Text style={styles.modelSummaryMeta}>
                      {selectedModel.displayName} • ~
                      {Math.round(selectedModel.totalSizeBytes / 1024 / 1024)}{' '}
                      MB
                    </Text>
                  </View>
                  {onOpenModelSheet && (
                    <TouchableOpacity
                      style={styles.changeModelBtn}
                      onPress={onOpenModelSheet}
                      accessibilityRole="button"
                      accessibilityLabel="Open curated models sheet">
                      <Text style={styles.changeModelBtnText}>Choose</Text>
                    </TouchableOpacity>
                  )}
                </View>
              </View>

              {/* 5. Privacy and Operational Policy */}
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>
                  Privacy & On-Device Processing
                </Text>
                <View style={styles.privacyCard}>
                  <Text style={styles.privacyBullet}>
                    • Core vision inference and offline speech run 100% locally
                    on device after initial downloads.
                  </Text>
                  <Text style={styles.privacyBullet}>
                    • Camera frames are downsampled to 512px in memory and
                    immediately deleted from storage after each turn.
                  </Text>
                  <Text style={styles.privacyBullet}>
                    • The active commentary transcript and focus prompt exist
                    only in memory and are cleared when you tap End.
                  </Text>
                  <Text style={styles.privacyBullet}>
                    • Saved focus presets remain stored on your device until you
                    explicitly delete them.
                  </Text>
                  <Text style={styles.privacyBullet}>
                    • Known preview diagnostic limitation: vendor native engine
                    (llama.rn) outputs inference logs to Android logcat.
                  </Text>
                </View>
              </View>
            </ScrollView>
          </SafeAreaView>
        </View>
      </Modal>
    );
  },
);

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    justifyContent: 'flex-end',
  },
  sheetContainer: {
    backgroundColor: companionColors.background,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: '90%',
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
    paddingVertical: 6,
  },
  closeButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: companionColors.primary,
  },
  content: {
    paddingHorizontal: 16,
  },
  scrollContent: {
    paddingTop: 14,
    paddingBottom: 36,
  },
  section: {
    marginBottom: 22,
  },
  sectionTitleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: companionColors.textPrimary,
    marginBottom: 4,
  },
  sectionDescription: {
    fontSize: 13,
    color: companionColors.textSecondary,
    marginBottom: 10,
    lineHeight: 18,
  },
  personalityGrid: {
    gap: 8,
  },
  personalityCard: {
    backgroundColor: companionColors.surface,
    borderRadius: 12,
    padding: 12,
    borderWidth: 1.5,
    borderColor: companionColors.border,
  },
  personalityCardActive: {
    borderColor: companionColors.primary,
    backgroundColor: '#F5FAF6',
  },
  personalityHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  personalityName: {
    fontSize: 15,
    fontWeight: '700',
    color: companionColors.textPrimary,
  },
  personalityNameActive: {
    color: companionColors.primary,
  },
  radioDot: {
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: companionColors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioInner: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: companionColors.primary,
  },
  personalityExplanation: {
    fontSize: 12,
    color: companionColors.textSecondary,
    lineHeight: 16,
  },
  charCount: {
    fontSize: 12,
    color: companionColors.textSecondary,
    fontWeight: '500',
  },
  charCountError: {
    color: '#D32F2F',
    fontWeight: '700',
  },
  focusInput: {
    backgroundColor: companionColors.surface,
    borderWidth: 1,
    borderColor: companionColors.border,
    borderRadius: 10,
    padding: 12,
    fontSize: 14,
    color: companionColors.textPrimary,
    minHeight: 72,
    textAlignVertical: 'top',
  },
  focusInputError: {
    borderColor: '#D32F2F',
  },
  errorText: {
    marginTop: 4,
    fontSize: 12,
    color: '#D32F2F',
  },
  examplesContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 8,
  },
  examplesLabel: {
    fontSize: 12,
    color: companionColors.textSecondary,
    marginRight: 6,
  },
  examplesScroll: {
    flexGrow: 0,
  },
  examplePill: {
    backgroundColor: '#EDF5EF',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14,
    marginRight: 8,
  },
  exampleText: {
    fontSize: 12,
    color: companionColors.primary,
  },
  presetToolbar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 10,
  },
  savePresetBtn: {
    paddingVertical: 6,
    paddingHorizontal: 10,
    backgroundColor: '#EDF5EF',
    borderRadius: 8,
  },
  savePresetBtnText: {
    fontSize: 12,
    fontWeight: '600',
    color: companionColors.primary,
  },
  clearFocusBtn: {
    paddingVertical: 6,
    paddingHorizontal: 10,
  },
  clearFocusText: {
    fontSize: 12,
    color: companionColors.textSecondary,
  },
  savePresetBox: {
    backgroundColor: '#FAFAF8',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: companionColors.border,
    padding: 12,
    marginTop: 10,
  },
  savePresetTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: companionColors.textPrimary,
    marginBottom: 6,
  },
  presetNameInput: {
    backgroundColor: companionColors.surface,
    borderWidth: 1,
    borderColor: companionColors.border,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 13,
    color: companionColors.textPrimary,
  },
  presetErrorText: {
    color: '#D32F2F',
    fontSize: 11,
    marginTop: 4,
  },
  presetActionRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginTop: 8,
    gap: 8,
  },
  presetCancelBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  presetCancelText: {
    fontSize: 13,
    color: companionColors.textSecondary,
  },
  presetSaveBtn: {
    backgroundColor: companionColors.primary,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 6,
  },
  presetSaveText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  presetsList: {
    marginTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: companionColors.border,
    paddingTop: 8,
  },
  presetsListHeader: {
    fontSize: 12,
    fontWeight: '700',
    color: companionColors.textSecondary,
    marginBottom: 6,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  presetItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: companionColors.surface,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 8,
    marginBottom: 6,
    borderWidth: 1,
    borderColor: companionColors.border,
  },
  presetItemContent: {
    flex: 1,
    marginRight: 8,
  },
  presetItemName: {
    fontSize: 13,
    fontWeight: '600',
    color: companionColors.textPrimary,
    marginBottom: 2,
  },
  presetItemNameActive: {
    color: companionColors.primary,
  },
  presetItemText: {
    fontSize: 11,
    color: companionColors.textSecondary,
  },
  editPresetBox: {
    backgroundColor: '#FAFAF8',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: companionColors.primary,
    padding: 12,
    marginBottom: 8,
  },
  editPresetTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: companionColors.primary,
    marginBottom: 6,
  },
  presetTextInput: {
    backgroundColor: companionColors.surface,
    borderWidth: 1,
    borderColor: companionColors.border,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 12,
    color: companionColors.textPrimary,
    minHeight: 52,
    textAlignVertical: 'top',
    marginTop: 6,
  },
  editPresetCharCount: {
    fontSize: 11,
    color: companionColors.textSecondary,
    textAlign: 'right',
    marginTop: 2,
  },
  presetItemActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  editPresetBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    backgroundColor: '#F1F5F9',
    borderRadius: 4,
  },
  editPresetBtnText: {
    fontSize: 11,
    fontWeight: '600',
    color: companionColors.textSecondary,
  },
  deletePresetBtn: {
    padding: 6,
  },
  deletePresetText: {
    fontSize: 13,
    color: '#9E9E9E',
  },
  settingRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8,
  },
  settingTextContainer: {
    flex: 1,
    marginRight: 12,
  },
  settingLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: companionColors.textPrimary,
    marginBottom: 2,
  },
  settingDescription: {
    fontSize: 12,
    color: companionColors.textSecondary,
    lineHeight: 16,
  },
  paceContainer: {
    marginTop: 10,
  },
  paceButtonGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 8,
  },
  paceButton: {
    flex: 1,
    minWidth: '45%',
    backgroundColor: companionColors.surface,
    borderWidth: 1,
    borderColor: companionColors.border,
    borderRadius: 8,
    paddingVertical: 10,
    alignItems: 'center',
  },
  paceButtonActive: {
    backgroundColor: companionColors.primary,
    borderColor: companionColors.primary,
  },
  paceButtonText: {
    fontSize: 13,
    fontWeight: '600',
    color: companionColors.textPrimary,
  },
  paceButtonTextActive: {
    color: '#FFFFFF',
  },
  modelSummaryCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: companionColors.surface,
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: companionColors.border,
  },
  modelSummaryLeft: {
    flex: 1,
    marginRight: 8,
  },
  modelSummaryName: {
    fontSize: 14,
    fontWeight: '700',
    color: companionColors.textPrimary,
    marginBottom: 2,
  },
  modelSummaryMeta: {
    fontSize: 12,
    color: companionColors.textSecondary,
  },
  changeModelBtn: {
    backgroundColor: '#EDF5EF',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
  },
  changeModelBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: companionColors.primary,
  },
  privacyCard: {
    backgroundColor: companionColors.surface,
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: companionColors.border,
    gap: 8,
  },
  privacyBullet: {
    fontSize: 12,
    lineHeight: 17,
    color: companionColors.textSecondary,
  },
});
