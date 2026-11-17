import type {Voice} from '../../services/tts/types';

/**
 * Validates whether a Voice is eligible for offline Companion Preview usage.
 *
 * Requirements:
 * 1. Must NOT require network (`voice.requiresNetwork !== true`).
 * 2. Phonon engine voices are locally bundled/downloaded and always offline.
 * 3. System voices must have an English language tag (e.g. 'en-US', 'en-GB', 'en').
 * 4. Ineligible/network voices are strictly rejected.
 */
export function isEligibleCompanionVoice(
  voice: Voice | null | undefined,
): boolean {
  if (!voice) {
    return false;
  }

  // Reject any voice flagged as requiring network connection
  if (voice.requiresNetwork === true) {
    return false;
  }

  // Phonon voices are offline neural models
  if (voice.engine === 'phonon') {
    return true;
  }

  // System voices must be offline English voices
  if (voice.engine === 'system') {
    const lang = (voice.language || '').toLowerCase().replace(/_/g, '-');
    return lang === 'en' || lang.startsWith('en-');
  }

  return false;
}

/**
 * Deterministically selects the best available offline English voice from a
 * catalogue of system voices.
 *
 * Selection Rules:
 * 1. Filters out any voice with `requiresNetwork: true` or non-English language.
 * 2. Ranks by English regional preference:
 *    - Priority 1: 'en-US'
 *    - Priority 2: 'en-GB'
 *    - Priority 3: Other English ('en-AU', 'en-CA', etc.)
 * 3. Tie-breaker: deterministic alphabetical sort by name, then by identifier.
 * 4. Returns `null` if no voice in the catalogue satisfies offline English requirements.
 */
export function selectEligibleSystemVoice(voices: Voice[]): Voice | null {
  const eligible = voices.filter(isEligibleCompanionVoice);
  if (eligible.length === 0) {
    return null;
  }

  const scoreVoice = (v: Voice): number => {
    const lang = (v.language || '').toLowerCase().replace(/_/g, '-');
    if (lang === 'en-us' || lang.startsWith('en-us')) {
      return 3;
    }
    if (lang === 'en-gb' || lang.startsWith('en-gb')) {
      return 2;
    }
    if (lang.startsWith('en')) {
      return 1;
    }
    return 0;
  };

  const sorted = [...eligible].sort((a, b) => {
    const scoreDiff = scoreVoice(b) - scoreVoice(a);
    if (scoreDiff !== 0) {
      return scoreDiff;
    }
    const nameDiff = (a.name || '').localeCompare(b.name || '');
    if (nameDiff !== 0) {
      return nameDiff;
    }
    return (a.id || '').localeCompare(b.id || '');
  });

  return sorted[0] ?? null;
}
