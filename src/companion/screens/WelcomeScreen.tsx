import React, {useState, useCallback, useEffect} from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Alert,
} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {observer} from 'mobx-react';
import {Camera} from 'react-native-vision-camera';
import {companionColors} from '../theme/colors';
import {EyeOrb} from '../components/EyeOrb';
import {SettingsSheet} from '../components/SettingsSheet';
import {modelStore} from '../../store/ModelStore';
import {ttsStore} from '../../store/TTSStore';
import {getEngine} from '../../services/tts';
import {downloadManager} from '../../services/downloads';
import {LOOKIE_DEFAULT_MODEL} from '../../store/builtinPalModels';
import {companionSettings} from '../store/companionSettings';
import {
  isEligibleCompanionVoice,
  selectEligibleSystemVoice,
} from '../utils/voiceSelection';

interface WelcomeScreenProps {
  onStartSession: () => void;
}

export const WelcomeScreen: React.FC<WelcomeScreenProps> = observer(
  ({onStartSession}) => {
    const [showSettings, setShowSettings] = useState(false);
    const [downloadError, setDownloadError] = useState<string | null>(null);

    const targetModel = LOOKIE_DEFAULT_MODEL;
    const storeModel = modelStore.models.find(m => m.id === targetModel.id);
    const projModelId = targetModel.defaultProjectionModel;
    const projModel = modelStore.models.find(m => m.id === projModelId);

    const isModelDownloaded = storeModel?.isDownloaded ?? false;
    const isProjectorDownloaded = projModel?.isDownloaded ?? false;
    const isVisionReady = isModelDownloaded && isProjectorDownloaded;

    // Speech readiness: true if a verified offline voice is selected or text-only mode explicitly opted
    const isVoiceEligible = isEligibleCompanionVoice(ttsStore.currentVoice);
    const isVoiceReady = isVoiceEligible || companionSettings.textOnlyFallback;
    const isReady = isVisionReady && isVoiceReady;

    const isDownloadingModel =
      downloadManager.isDownloading(targetModel.id) ||
      (projModelId ? downloadManager.isDownloading(projModelId) : false);
    const isDownloadingVoice = ttsStore.phononDownloadState === 'downloading';
    const isDownloading = isDownloadingModel || isDownloadingVoice;

    // ModelStore writes 0-100 percentage directly
    const rawProgress = storeModel?.progress ?? 0;
    const progressPercent = Math.min(100, Math.max(0, Math.round(rawProgress)));

    // Initialize speech store and auto-select / provision a verified offline voice on clean install
    useEffect(() => {
      let isMounted = true;
      const initSpeech = async () => {
        try {
          await ttsStore.init();
          // If current voice is already an eligible offline voice, keep it
          if (isEligibleCompanionVoice(ttsStore.currentVoice)) {
            return;
          }

          // 1. Check if Phonon is installed
          const phononEngine = getEngine('phonon');
          const phononInstalled = await phononEngine.isInstalled();
          if (phononInstalled) {
            const voices = await phononEngine.getVoices();
            const eligiblePhonon = voices.find(isEligibleCompanionVoice);
            if (eligiblePhonon && isMounted) {
              ttsStore.setCurrentVoice(eligiblePhonon);
              return;
            }
          }

          // 2. Check offline system voice fallback (strictly rejects requiresNetwork)
          const sysEngine = getEngine('system');
          const sysVoices = await sysEngine.getVoices();
          const eligibleSys = selectEligibleSystemVoice(sysVoices);
          if (eligibleSys && isMounted) {
            ttsStore.setCurrentVoice(eligibleSys);
            return;
          }

          // 3. Clear any ineligible/network voice
          if (
            isMounted &&
            ttsStore.currentVoice &&
            !isEligibleCompanionVoice(ttsStore.currentVoice)
          ) {
            ttsStore.setCurrentVoice(null as any);
          }
        } catch (err) {
          console.warn('[WelcomeScreen] Failed to init speech store:', err);
        }
      };

      initSpeech();
      return () => {
        isMounted = false;
      };
    }, []);

    const handleStartPress = useCallback(async () => {
      if (!isVisionReady) {
        Alert.alert(
          'Model Required',
          'Please complete the on-device vision model and projector download before starting.',
        );
        return;
      }

      if (!isVoiceReady) {
        Alert.alert(
          'Offline Voice Required',
          'Please download Phonon 31M or select an offline system voice before starting. Alternatively, enable text-only mode in Settings.',
        );
        return;
      }

      // Request camera permission only when starting the session
      try {
        const cameraPermission = await Camera.getCameraPermissionStatus();
        if (cameraPermission !== 'granted') {
          const req = await Camera.requestCameraPermission();
          if (req !== 'granted') {
            Alert.alert(
              'Camera Permission Required',
              'Companion Preview uses your camera to notice and describe everyday objects locally. Please enable camera access in Settings.',
            );
            return;
          }
        }
        onStartSession();
      } catch (err: any) {
        console.warn('Camera permission check failed:', err);
        onStartSession();
      }
    }, [isVisionReady, isVoiceReady, onStartSession]);

    const handleDownload = useCallback(async () => {
      setDownloadError(null);
      try {
        // 1. Download multimodal vision model and matching projection model
        await modelStore.downloadHFModel(
          targetModel.hfModel!,
          targetModel.hfModelFile!,
          {enableVision: true},
        );

        // 2. Provision speech if no eligible offline voice is available yet
        if (!isEligibleCompanionVoice(ttsStore.currentVoice)) {
          try {
            await ttsStore.downloadPhonon();
            const phononEngine = getEngine('phonon');
            const voices = await phononEngine.getVoices();
            const eligiblePhonon = voices.find(isEligibleCompanionVoice);
            if (eligiblePhonon) {
              ttsStore.setCurrentVoice(eligiblePhonon);
            }
          } catch (voiceErr: any) {
            console.warn(
              '[WelcomeScreen] Phonon download failed, trying offline system voice fallback:',
              voiceErr,
            );
            const sysEngine = getEngine('system');
            const sysVoices = await sysEngine.getVoices();
            const eligibleSys = selectEligibleSystemVoice(sysVoices);
            if (eligibleSys) {
              ttsStore.setCurrentVoice(eligibleSys);
            } else {
              Alert.alert(
                'Offline Voice Required',
                'Phonon download failed and no offline English system voice is installed. You can retry the download or enable Text-only Mode in Settings.',
              );
            }
          }
        }
      } catch (err: any) {
        setDownloadError(
          err?.message || 'Download failed. Please check network connection.',
        );
      }
    }, [targetModel]);

    const handleCancelDownload = useCallback(() => {
      if (isDownloadingModel) {
        modelStore.cancelDownload(targetModel.id);
        if (projModelId) {
          modelStore.cancelDownload(projModelId);
        }
      }
    }, [isDownloadingModel, targetModel.id, projModelId]);

    const handleEnableTextOnly = useCallback(() => {
      companionSettings.setTextOnlyFallback(true);
      companionSettings.setMuted(true);
    }, []);

    return (
      <SafeAreaView style={styles.container}>
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}>
          {/* Top Header */}
          <View style={styles.topHeader}>
            <Text style={styles.appBadge}>PREVIEW</Text>
            <TouchableOpacity
              style={styles.settingsIconBtn}
              onPress={() => setShowSettings(true)}
              accessibilityRole="button"
              accessibilityLabel="Open settings and privacy">
              <Text style={styles.settingsIconText}>Privacy</Text>
            </TouchableOpacity>
          </View>

          {/* Central Eye Orb */}
          <View style={styles.eyeSection}>
            <EyeOrb state={isDownloading ? 'GENERATING' : 'READY'} size={88} />
            <Text style={styles.appName}>Companion Preview</Text>
            <Text style={styles.tagline}>
              An observant, calm companion that notices and speaks what you show
              it.
            </Text>
          </View>

          {/* Benefit and One-time Setup Card */}
          <View style={styles.setupCard}>
            <View style={styles.setupHeader}>
              <Text style={styles.setupTitle}>On-Device Vision & Voice</Text>
              <Text style={styles.setupBadge}>Offline</Text>
            </View>
            <Text style={styles.setupDescription}>
              Runs SmolVLM-500M and local neural speech entirely on your phone.
              One-time download: ~545 MB vision pair + 67 MB voice. No cloud
              accounts, subscriptions, or telemetry.
            </Text>

            {/* Model & Voice Status Section */}
            <View style={styles.modelStatusSection}>
              {isReady ? (
                <View style={styles.readyBadge}>
                  <Text style={styles.readyBadgeText}>
                    ✓ Vision model and voice ready on device
                  </Text>
                  {isVoiceEligible && ttsStore.currentVoice && (
                    <Text style={styles.voiceInfoText}>
                      Voice: {ttsStore.currentVoice.name} (
                      {ttsStore.currentVoice.engine === 'phonon'
                        ? 'Phonon 31M Offline'
                        : 'System Offline'}
                      )
                    </Text>
                  )}
                  {companionSettings.textOnlyFallback && !isVoiceEligible && (
                    <Text style={styles.voiceInfoText}>
                      Mode: Text-only (Visual Observations)
                    </Text>
                  )}
                </View>
              ) : isDownloading ? (
                <View style={styles.downloadProgressContainer}>
                  <View style={styles.progressHeader}>
                    <Text style={styles.progressLabel}>
                      {isDownloadingVoice
                        ? 'Downloading voice assets...'
                        : 'Downloading vision pair...'}
                    </Text>
                    <Text style={styles.progressPercent}>
                      {progressPercent}%
                    </Text>
                  </View>
                  <View style={styles.progressBarTrack}>
                    <View
                      style={[
                        styles.progressBarFill,
                        {width: `${progressPercent}%`},
                      ]}
                    />
                  </View>
                  <TouchableOpacity
                    style={styles.cancelDownloadBtn}
                    onPress={handleCancelDownload}
                    accessibilityRole="button"
                    accessibilityLabel="Cancel download">
                    <Text style={styles.cancelDownloadText}>Cancel</Text>
                  </TouchableOpacity>
                </View>
              ) : (
                <View style={styles.downloadActionContainer}>
                  {downloadError && (
                    <Text style={styles.errorText}>{downloadError}</Text>
                  )}

                  <TouchableOpacity
                    style={styles.downloadBtn}
                    onPress={handleDownload}
                    accessibilityRole="button"
                    accessibilityLabel="Download on-device model and voice">
                    <Text style={styles.downloadBtnText}>
                      {downloadError
                        ? 'Retry Download'
                        : 'Download Model & Voice (~612 MB)'}
                    </Text>
                  </TouchableOpacity>

                  {/* Surface text-only recovery if voice setup fails */}
                  {isVisionReady && !isVoiceReady && (
                    <TouchableOpacity
                      style={styles.textOnlyFallbackBtn}
                      onPress={handleEnableTextOnly}
                      accessibilityRole="button"
                      accessibilityLabel="Continue in text-only mode">
                      <Text style={styles.textOnlyFallbackText}>
                        Continue in Text-Only Mode (Muted)
                      </Text>
                      <Text style={styles.textOnlyDisclaimer}>
                        *Text-only mode allows visual preview but does not
                        satisfy spoken acceptance.
                      </Text>
                    </TouchableOpacity>
                  )}
                </View>
              )}
            </View>
          </View>

          {/* Primary Action Button */}
          <View style={styles.actionSection}>
            <TouchableOpacity
              style={[styles.startBtn, !isReady && styles.startBtnDisabled]}
              onPress={handleStartPress}
              accessibilityRole="button"
              accessibilityLabel="Start companion session">
              <Text
                style={[
                  styles.startBtnText,
                  !isReady && styles.startBtnTextDisabled,
                ]}>
                Start Companion
              </Text>
            </TouchableOpacity>

            <Text style={styles.privacyStatement}>
              All vision inference and speech synthesis happen completely
              offline on this device. No images, audio or transcripts leave your
              phone.
            </Text>
          </View>
        </ScrollView>

        {/* Settings & Privacy Sheet */}
        <SettingsSheet
          visible={showSettings}
          isMuted={companionSettings.isMuted}
          cooldownDurationMs={companionSettings.cooldownDurationMs}
          onToggleVoice={enabled => companionSettings.setMuted(!enabled)}
          onSelectCooldown={ms => companionSettings.setCooldownDuration(ms)}
          onClose={() => setShowSettings(false)}
        />
      </SafeAreaView>
    );
  },
);

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: companionColors.background,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingBottom: 40,
  },
  topHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
  },
  appBadge: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1.2,
    color: companionColors.accentCoral,
    backgroundColor: 'rgba(238, 129, 92, 0.12)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
  },
  settingsIconBtn: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 8,
    backgroundColor: 'rgba(37, 55, 46, 0.08)',
  },
  settingsIconText: {
    fontSize: 13,
    fontWeight: '600',
    color: companionColors.forestDeep,
  },
  eyeSection: {
    alignItems: 'center',
    marginTop: 24,
    marginBottom: 28,
  },
  appName: {
    fontSize: 26,
    fontWeight: '700',
    color: companionColors.textPrimary,
    marginTop: 16,
    letterSpacing: -0.3,
  },
  tagline: {
    fontSize: 15,
    color: companionColors.textMuted,
    textAlign: 'center',
    marginTop: 8,
    paddingHorizontal: 20,
    lineHeight: 22,
  },
  setupCard: {
    backgroundColor: companionColors.surface,
    borderRadius: 16,
    padding: 20,
    marginBottom: 24,
    borderWidth: 1,
    borderColor: 'rgba(37, 55, 46, 0.08)',
    shadowColor: '#000',
    shadowOffset: {width: 0, height: 2},
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  setupHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  setupTitle: {
    fontSize: 17,
    fontWeight: '600',
    color: companionColors.forestDeep,
  },
  setupBadge: {
    fontSize: 11,
    fontWeight: '600',
    color: companionColors.forestMid,
    backgroundColor: companionColors.accentLime,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  setupDescription: {
    fontSize: 14,
    color: companionColors.textMuted,
    lineHeight: 20,
    marginBottom: 16,
  },
  modelStatusSection: {
    marginTop: 4,
  },
  readyBadge: {
    backgroundColor: 'rgba(52, 103, 71, 0.1)',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 10,
    alignItems: 'center',
  },
  readyBadgeText: {
    color: companionColors.forestMid,
    fontSize: 14,
    fontWeight: '600',
  },
  voiceInfoText: {
    color: companionColors.textMuted,
    fontSize: 12,
    marginTop: 4,
  },
  downloadProgressContainer: {
    paddingVertical: 8,
  },
  progressHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  progressLabel: {
    fontSize: 13,
    color: companionColors.textMuted,
  },
  progressPercent: {
    fontSize: 13,
    fontWeight: '600',
    color: companionColors.forestDeep,
  },
  progressBarTrack: {
    height: 8,
    backgroundColor: 'rgba(37, 55, 46, 0.08)',
    borderRadius: 4,
    overflow: 'hidden',
    marginBottom: 12,
  },
  progressBarFill: {
    height: '100%',
    backgroundColor: companionColors.accentLime,
    borderRadius: 4,
  },
  cancelDownloadBtn: {
    alignSelf: 'center',
    paddingVertical: 6,
    paddingHorizontal: 14,
  },
  cancelDownloadText: {
    fontSize: 13,
    color: companionColors.accentCoral,
    fontWeight: '500',
  },
  downloadActionContainer: {
    alignItems: 'center',
  },
  downloadBtn: {
    backgroundColor: companionColors.forestMid,
    paddingVertical: 14,
    paddingHorizontal: 24,
    borderRadius: 12,
    width: '100%',
    alignItems: 'center',
  },
  downloadBtnText: {
    color: companionColors.surface,
    fontSize: 15,
    fontWeight: '600',
  },
  textOnlyFallbackBtn: {
    marginTop: 12,
    alignItems: 'center',
    padding: 8,
  },
  textOnlyFallbackText: {
    fontSize: 13,
    fontWeight: '600',
    color: companionColors.accentCoral,
  },
  textOnlyDisclaimer: {
    fontSize: 11,
    color: companionColors.textMuted,
    textAlign: 'center',
    marginTop: 4,
  },
  errorText: {
    color: companionColors.accentCoral,
    fontSize: 13,
    marginBottom: 10,
    textAlign: 'center',
  },
  actionSection: {
    alignItems: 'center',
  },
  startBtn: {
    backgroundColor: companionColors.accentLime,
    paddingVertical: 16,
    paddingHorizontal: 32,
    borderRadius: 14,
    width: '100%',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: {width: 0, height: 2},
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  startBtnDisabled: {
    backgroundColor: 'rgba(37, 55, 46, 0.12)',
    shadowOpacity: 0,
    elevation: 0,
  },
  startBtnText: {
    fontSize: 17,
    fontWeight: '700',
    color: companionColors.forestDeep,
    letterSpacing: 0.3,
  },
  startBtnTextDisabled: {
    color: companionColors.textMuted,
  },
  privacyStatement: {
    fontSize: 12,
    color: companionColors.textMuted,
    textAlign: 'center',
    marginTop: 16,
    paddingHorizontal: 16,
    lineHeight: 18,
  },
});
