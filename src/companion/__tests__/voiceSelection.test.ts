import type {Voice} from '../../services/tts/types';
import {
  isEligibleCompanionVoice,
  selectEligibleSystemVoice,
} from '../utils/voiceSelection';

describe('Companion Voice Selection & Offline Eligibility', () => {
  describe('isEligibleCompanionVoice', () => {
    it('accepts offline Phonon voices', () => {
      const phononVoice: Voice = {
        id: 'phonon-en',
        name: 'Phonon English (Neural)',
        engine: 'phonon',
        language: 'en-US',
      };
      expect(isEligibleCompanionVoice(phononVoice)).toBe(true);
    });

    it('rejects any voice that requires network', () => {
      const networkVoice: Voice = {
        id: 'google-cloud-en-us',
        name: 'English (US) · Network',
        engine: 'system',
        language: 'en-US',
        requiresNetwork: true,
      };
      expect(isEligibleCompanionVoice(networkVoice)).toBe(false);
    });

    it('accepts offline English system voices', () => {
      const offlineSysEnUS: Voice = {
        id: 'com.google.android.tts:en-us-x-sfg#female',
        name: 'English (United States) · Voice 1',
        engine: 'system',
        language: 'en-US',
      };
      const offlineSysEnGB: Voice = {
        id: 'com.google.android.tts:en-gb-x-rjs#male',
        name: 'English (United Kingdom) · Voice 1',
        engine: 'system',
        language: 'en_GB',
      };
      expect(isEligibleCompanionVoice(offlineSysEnUS)).toBe(true);
      expect(isEligibleCompanionVoice(offlineSysEnGB)).toBe(true);
    });

    it('rejects offline non-English voices', () => {
      const offlineSpanish: Voice = {
        id: 'es-es-offline',
        name: 'Spanish (Spain)',
        engine: 'system',
        language: 'es-ES',
      };
      const offlineFrench: Voice = {
        id: 'fr-fr-offline',
        name: 'French (France)',
        engine: 'system',
        language: 'fr-FR',
      };
      expect(isEligibleCompanionVoice(offlineSpanish)).toBe(false);
      expect(isEligibleCompanionVoice(offlineFrench)).toBe(false);
    });

    it('rejects null or undefined voices', () => {
      expect(isEligibleCompanionVoice(null)).toBe(false);
      expect(isEligibleCompanionVoice(undefined)).toBe(false);
    });
  });

  describe('selectEligibleSystemVoice', () => {
    it('network-first catalogue: skips network voices and selects offline English voice', () => {
      const catalogue: Voice[] = [
        {
          id: 'net-en-1',
          name: 'English (US) Cloud High-Quality',
          engine: 'system',
          language: 'en-US',
          requiresNetwork: true,
        },
        {
          id: 'offline-en-local',
          name: 'English (US) Device Voice',
          engine: 'system',
          language: 'en-US',
        },
      ];

      const selected = selectEligibleSystemVoice(catalogue);
      expect(selected).not.toBeNull();
      expect(selected?.id).toBe('offline-en-local');
      expect(selected?.requiresNetwork).toBeUndefined();
    });

    it('network-only catalogue: returns null and does not claim offline readiness', () => {
      const catalogue: Voice[] = [
        {
          id: 'net-en-1',
          name: 'English (US) Cloud 1',
          engine: 'system',
          language: 'en-US',
          requiresNetwork: true,
        },
        {
          id: 'net-en-2',
          name: 'English (GB) Cloud 2',
          engine: 'system',
          language: 'en-GB',
          requiresNetwork: true,
        },
      ];

      const selected = selectEligibleSystemVoice(catalogue);
      expect(selected).toBeNull();
    });

    it('mixed-language catalogue: prefers English (en-US / en-GB) offline over other languages and network voices', () => {
      const catalogue: Voice[] = [
        {
          id: 'es-offline',
          name: 'Spanish Device',
          engine: 'system',
          language: 'es-ES',
        },
        {
          id: 'en-net',
          name: 'English Cloud Voice',
          engine: 'system',
          language: 'en-US',
          requiresNetwork: true,
        },
        {
          id: 'fr-offline',
          name: 'French Device',
          engine: 'system',
          language: 'fr-FR',
        },
        {
          id: 'en-gb-offline',
          name: 'English (UK) Device Voice',
          engine: 'system',
          language: 'en-GB',
        },
        {
          id: 'en-us-offline',
          name: 'English (US) Device Voice',
          engine: 'system',
          language: 'en-US',
        },
      ];

      const selected = selectEligibleSystemVoice(catalogue);
      expect(selected).not.toBeNull();
      expect(selected?.id).toBe('en-us-offline');
      expect(selected?.language).toBe('en-US');
    });

    it('empty catalogue returns null', () => {
      expect(selectEligibleSystemVoice([])).toBeNull();
    });

    it('deterministic tie-breaker by name and id', () => {
      const catalogue: Voice[] = [
        {
          id: 'voice-b',
          name: 'English Voice B',
          engine: 'system',
          language: 'en-US',
        },
        {
          id: 'voice-a',
          name: 'English Voice A',
          engine: 'system',
          language: 'en-US',
        },
      ];

      const selected = selectEligibleSystemVoice(catalogue);
      expect(selected?.id).toBe('voice-a');
    });
  });
});
