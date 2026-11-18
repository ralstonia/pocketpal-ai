import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  CompanionSettingsStore,
  MAX_PRESETS,
  SETTINGS_STORAGE_KEY,
} from '../store/companionSettings';

jest.mock('@react-native-async-storage/async-storage', () => {
  const values = new Map<string, string>();
  return {
    getItem: jest.fn(async (key: string) => values.get(key) ?? null),
    setItem: jest.fn(async (key: string, value: string) => {
      values.set(key, value);
    }),
    clear: jest.fn(async () => values.clear()),
  };
});

describe('CompanionSettingsStore', () => {
  let store: CompanionSettingsStore;

  beforeEach(async () => {
    await AsyncStorage.clear();
    store = new CompanionSettingsStore();
  });

  it('initializes with expected default values', () => {
    expect(store.personality).toBe('calm');
    expect(store.selectedModelId).toBe('standard');
    expect(store.isMuted).toBe(false);
    expect(store.cooldownDurationMs).toBe(3000);
    expect(store.textOnlyFallback).toBe(false);
    expect(store.activeFocus).toBe('');
    expect(store.savedPresets).toEqual([]);
  });

  describe('Focus Prompt and Presets Management', () => {
    it('sets active focus when valid and validates character limit', () => {
      const validText = 'Describe the textures and materials';
      const result = store.setActiveFocus(validText);
      expect(result.success).toBe(true);
      expect(store.activeFocus).toBe(validText);

      // Over 600 chars rejected
      const invalidText = 'x'.repeat(601);
      const invalidResult = store.setActiveFocus(invalidText);
      expect(invalidResult.success).toBe(false);
      expect(invalidResult.error).toContain('600 characters or fewer');
      // activeFocus was not changed
      expect(store.activeFocus).toBe(validText);
    });

    it('resetSessionFocus clears active focus', () => {
      store.setActiveFocus('Some temporary focus');
      expect(store.activeFocus).toBe('Some temporary focus');

      store.resetSessionFocus();
      expect(store.activeFocus).toBe('');
    });

    it('saves up to 5 named presets and rejects empty names or excess presets', () => {
      // Empty name rejected
      const emptyNameRes = store.savePreset('   ', 'Focus on books');
      expect(emptyNameRes.success).toBe(false);
      expect(emptyNameRes.error).toContain('cannot be empty');

      // Add 5 valid presets
      for (let i = 1; i <= 5; i++) {
        const res = store.savePreset(`Preset ${i}`, `Instruction ${i}`);
        expect(res.success).toBe(true);
      }
      expect(store.savedPresets).toHaveLength(5);

      // 6th preset rejected by limit
      const sixthRes = store.savePreset('Preset 6', 'Instruction 6');
      expect(sixthRes.success).toBe(false);
      expect(sixthRes.error).toContain(`maximum ${MAX_PRESETS}`);
      expect(store.savedPresets).toHaveLength(5);
    });

    it('updates an existing preset', () => {
      const res = store.savePreset('Reading', 'Focus on text');
      expect(res.success).toBe(true);
      const id = res.preset!.id;

      const updateRes = store.updatePreset(
        id,
        'Reading & Signs',
        'Focus on visible signs',
      );
      expect(updateRes.success).toBe(true);

      const updated = store.savedPresets.find(p => p.id === id);
      expect(updated?.name).toBe('Reading & Signs');
      expect(updated?.text).toBe('Focus on visible signs');
    });

    it('deletes a preset', () => {
      const res = store.savePreset('ToDelete', 'Some text');
      const id = res.preset!.id;
      expect(store.savedPresets).toHaveLength(1);

      const deleted = store.deletePreset(id);
      expect(deleted).toBe(true);
      expect(store.savedPresets).toHaveLength(0);
    });

    it('applies a preset into active focus without mutating the preset', () => {
      const res = store.savePreset('Colors', 'Describe dominant colors');
      const id = res.preset!.id;

      const applied = store.applyPreset(id);
      expect(applied).toBe(true);
      expect(store.activeFocus).toBe('Describe dominant colors');

      // Modifying activeFocus does not affect saved preset
      store.setActiveFocus('New focus');
      const preset = store.savedPresets.find(p => p.id === id);
      expect(preset?.text).toBe('Describe dominant colors');
    });
  });

  describe('Hydration, Persistence, and Storage Boundaries', () => {
    it('persists general settings and presets across store instances', async () => {
      store.setPersonality('curious');
      store.setSelectedModelId('alternative');
      store.setMuted(true);
      store.setCooldownDuration(5000);
      store.setTextOnlyFallback(true);
      store.savePreset('Plants', 'Focus on indoor plants');
      store.setActiveFocus('Session only focus - must not persist');

      // Create new store instance and hydrate
      const newStore = new CompanionSettingsStore();
      await newStore.init();

      expect(newStore.personality).toBe('curious');
      expect(newStore.selectedModelId).toBe('alternative');
      expect(newStore.isMuted).toBe(true);
      expect(newStore.cooldownDurationMs).toBe(5000);
      expect(newStore.textOnlyFallback).toBe(true);
      expect(newStore.savedPresets).toHaveLength(1);
      expect(newStore.savedPresets[0].name).toBe('Plants');

      // CRITICAL BOUNDARY: activeFocus is session-only and never restored from storage
      expect(newStore.activeFocus).toBe('');
    });

    it('handles corrupt storage gracefully by falling back to defaults', async () => {
      await AsyncStorage.setItem(
        SETTINGS_STORAGE_KEY,
        '{"personality": "invalid_val", "savedPresets": "not an array"}',
      );

      const corruptStore = new CompanionSettingsStore();
      await corruptStore.init();

      // Safe defaults
      expect(corruptStore.personality).toBe('calm');
      expect(corruptStore.selectedModelId).toBe('standard');
      expect(corruptStore.savedPresets).toEqual([]);
      expect(corruptStore.activeFocus).toBe('');
    });

    it('handles malformed JSON in storage without crashing', async () => {
      await AsyncStorage.setItem(SETTINGS_STORAGE_KEY, '{ invalid json');

      const fallbackStore = new CompanionSettingsStore();
      await fallbackStore.init();

      expect(fallbackStore.personality).toBe('calm');
      expect(fallbackStore.isReady).toBe(true);
    });
  });
});
