import {makeAutoObservable, runInAction} from 'mobx';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  CompanionPersonalityId,
  DEFAULT_PERSONALITY_ID,
} from '../prompts/personalities';
import {CuratedModelId} from '../models/curatedModels';
import {validateFocusText, MAX_FOCUS_LENGTH} from '../prompts/promptComposer';

export interface FocusPreset {
  id: string;
  name: string;
  text: string;
  createdAt: number;
}

export const MAX_PRESETS = 5;
export const SETTINGS_STORAGE_KEY = '@companion_settings_v2';
export const SETTINGS_SCHEMA_VERSION = 2;

export interface PersistedSettingsV2 {
  version: number;
  personality: CompanionPersonalityId;
  selectedModelId: CuratedModelId;
  savedPresets: FocusPreset[];
  isMuted: boolean;
  cooldownDurationMs: number;
  textOnlyFallback: boolean;
}

export class CompanionSettingsStore {
  personality: CompanionPersonalityId = DEFAULT_PERSONALITY_ID;
  selectedModelId: CuratedModelId = 'standard';
  isMuted: boolean = false;
  cooldownDurationMs: number = 3000;
  textOnlyFallback: boolean = false;
  savedPresets: FocusPreset[] = [];

  /**
   * Session-only active focus prompt.
   * INVARIANT: Never persisted to durable storage; cleared on End.
   */
  activeFocus: string = '';

  private isHydrated: boolean = false;
  private hydrationPromise: Promise<void> | null = null;
  private dirtyFields = new Set<string>();

  constructor() {
    makeAutoObservable(this);
  }

  get isReady(): boolean {
    return this.isHydrated;
  }

  setPersonality(personality: CompanionPersonalityId) {
    if (['calm', 'curious', 'playful'].includes(personality)) {
      this.personality = personality;
      this.dirtyFields.add('personality');
      this.persist();
    }
  }

  setSelectedModelId(modelId: CuratedModelId) {
    if (['standard', 'alternative'].includes(modelId)) {
      this.selectedModelId = modelId;
      this.dirtyFields.add('selectedModelId');
      this.persist();
    }
  }

  setMuted(muted: boolean) {
    this.isMuted = muted;
    this.dirtyFields.add('isMuted');
    this.persist();
  }

  setCooldownDuration(ms: number) {
    if (
      typeof ms === 'number' &&
      Number.isFinite(ms) &&
      ms >= 500 &&
      ms <= 60000
    ) {
      this.cooldownDurationMs = Math.round(ms);
      this.dirtyFields.add('cooldownDurationMs');
      this.persist();
    }
  }

  setTextOnlyFallback(val: boolean) {
    this.textOnlyFallback = val;
    this.dirtyFields.add('textOnlyFallback');
    this.persist();
  }

  /**
   * Updates the session-only active focus prompt.
   * Does NOT persist to storage.
   */
  setActiveFocus(text: string): {success: boolean; error?: string} {
    const validation = validateFocusText(text);
    if (!validation.isValid) {
      return {success: false, error: validation.error};
    }
    this.activeFocus = text;
    return {success: true};
  }

  /**
   * Clears session-only focus on session End.
   */
  resetSessionFocus() {
    this.activeFocus = '';
  }

  /**
   * Saves current text or custom text as a named preset (max 5).
   */
  savePreset(
    name: string,
    text: string,
  ): {success: boolean; error?: string; preset?: FocusPreset} {
    const trimmedName = name.trim();
    if (!trimmedName) {
      return {success: false, error: 'Preset name cannot be empty.'};
    }

    if (this.savedPresets.length >= MAX_PRESETS) {
      return {
        success: false,
        error: `Preset limit reached (maximum ${MAX_PRESETS}). Please delete an existing preset first.`,
      };
    }

    const validation = validateFocusText(text);
    if (!validation.isValid) {
      return {success: false, error: validation.error};
    }

    const preset: FocusPreset = {
      id: `preset-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
      name: trimmedName,
      text: text.trim(),
      createdAt: Date.now(),
    };

    this.savedPresets.push(preset);
    this.dirtyFields.add('savedPresets');
    this.persist();
    return {success: true, preset};
  }

  /**
   * Updates an existing preset's name or text.
   */
  updatePreset(
    id: string,
    name: string,
    text: string,
  ): {success: boolean; error?: string} {
    const index = this.savedPresets.findIndex(p => p.id === id);
    if (index === -1) {
      return {success: false, error: 'Preset not found.'};
    }

    const trimmedName = name.trim();
    if (!trimmedName) {
      return {success: false, error: 'Preset name cannot be empty.'};
    }

    const validation = validateFocusText(text);
    if (!validation.isValid) {
      return {success: false, error: validation.error};
    }

    this.savedPresets[index] = {
      ...this.savedPresets[index],
      name: trimmedName,
      text: text.trim(),
    };
    this.dirtyFields.add('savedPresets');
    this.persist();
    return {success: true};
  }

  /**
   * Deletes a preset by ID.
   */
  deletePreset(id: string): boolean {
    const initialLen = this.savedPresets.length;
    this.savedPresets = this.savedPresets.filter(p => p.id !== id);
    if (this.savedPresets.length !== initialLen) {
      this.dirtyFields.add('savedPresets');
      this.persist();
      return true;
    }
    return false;
  }

  /**
   * Applies a saved preset into the session-only active focus.
   */
  applyPreset(id: string): boolean {
    const preset = this.savedPresets.find(p => p.id === id);
    if (preset) {
      this.activeFocus = preset.text;
      return true;
    }
    return false;
  }

  /**
   * Hydrates persisted settings from AsyncStorage with validation and schema checking.
   * INVARIANT: Idempotent joined hydration. Never starts camera or active sessions during hydration.
   * INVARIANT: Never overwrites session focus or user edits made prior to hydration completion.
   */
  init(): Promise<void> {
    if (this.isHydrated) {
      return Promise.resolve();
    }
    if (this.hydrationPromise) {
      return this.hydrationPromise;
    }

    this.hydrationPromise = this.doInit().finally(() => {
      this.hydrationPromise = null;
    });
    return this.hydrationPromise;
  }

  private async doInit(): Promise<void> {
    try {
      const raw = await AsyncStorage.getItem(SETTINGS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          const version =
            typeof parsed.version === 'number' &&
            Number.isFinite(parsed.version)
              ? parsed.version
              : 1;

          if (version > SETTINGS_SCHEMA_VERSION) {
            console.info(
              `[CompanionSettings] Future schema version (${version}) detected; parsing forward-compatible fields safely.`,
            );
          }

          runInAction(() => {
            // Validate personality
            if (
              !this.dirtyFields.has('personality') &&
              ['calm', 'curious', 'playful'].includes(parsed.personality)
            ) {
              this.personality = parsed.personality;
            }

            // Validate model
            if (
              !this.dirtyFields.has('selectedModelId') &&
              ['standard', 'alternative'].includes(parsed.selectedModelId)
            ) {
              this.selectedModelId = parsed.selectedModelId;
            }

            // Validate isMuted
            if (
              !this.dirtyFields.has('isMuted') &&
              typeof parsed.isMuted === 'boolean'
            ) {
              this.isMuted = parsed.isMuted;
            }

            // Validate cooldown duration (finite, bounded 500ms to 60000ms)
            if (!this.dirtyFields.has('cooldownDurationMs')) {
              if (
                typeof parsed.cooldownDurationMs === 'number' &&
                Number.isFinite(parsed.cooldownDurationMs) &&
                parsed.cooldownDurationMs >= 500 &&
                parsed.cooldownDurationMs <= 60000
              ) {
                this.cooldownDurationMs = Math.round(parsed.cooldownDurationMs);
              }
            }

            // Validate textOnlyFallback
            if (
              !this.dirtyFields.has('textOnlyFallback') &&
              typeof parsed.textOnlyFallback === 'boolean'
            ) {
              this.textOnlyFallback = parsed.textOnlyFallback;
            }

            // Validate presets or migrate from v1 schema
            if (!this.dirtyFields.has('savedPresets')) {
              if (version === 1 && typeof parsed.focusPreset === 'string') {
                // V1 migration: single legacy focusPreset converted to saved preset
                if (parsed.focusPreset.trim().length > 0) {
                  this.savedPresets = [
                    {
                      id: `preset-v1-migrated`,
                      name: 'Migrated Focus',
                      text: parsed.focusPreset.trim(),
                      createdAt: Date.now(),
                    },
                  ];
                }
              } else if (Array.isArray(parsed.savedPresets)) {
                const validPresets: FocusPreset[] = [];
                for (const p of parsed.savedPresets) {
                  if (
                    p &&
                    typeof p.id === 'string' &&
                    typeof p.name === 'string' &&
                    p.name.trim().length > 0 &&
                    p.name.trim().length <= 50 &&
                    typeof p.text === 'string' &&
                    p.text.length <= MAX_FOCUS_LENGTH &&
                    validPresets.length < MAX_PRESETS
                  ) {
                    validPresets.push({
                      id: p.id,
                      name: p.name.trim(),
                      text: p.text.trim(),
                      createdAt:
                        typeof p.createdAt === 'number' &&
                        Number.isFinite(p.createdAt)
                          ? p.createdAt
                          : Date.now(),
                    });
                  }
                }
                this.savedPresets = validPresets;
              }
            }
          });
        }
      }
    } catch (err) {
      console.warn(
        '[CompanionSettings] Failed to hydrate settings, using safe defaults:',
        err,
      );
    } finally {
      runInAction(() => {
        this.isHydrated = true;
      });
    }
  }

  private async persist(): Promise<void> {
    try {
      const data: PersistedSettingsV2 = {
        version: SETTINGS_SCHEMA_VERSION,
        personality: this.personality,
        selectedModelId: this.selectedModelId,
        savedPresets: this.savedPresets.slice(0, MAX_PRESETS),
        isMuted: this.isMuted,
        cooldownDurationMs: this.cooldownDurationMs,
        textOnlyFallback: this.textOnlyFallback,
      };
      await AsyncStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(data));
    } catch (err) {
      console.warn('[CompanionSettings] Failed to persist settings:', err);
    }
  }
}

export const companionSettings = new CompanionSettingsStore();
