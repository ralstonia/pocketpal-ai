import React, {useState, useCallback} from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  SafeAreaView,
  ScrollView,
  Alert,
} from 'react-native';
import {observer} from 'mobx-react';
import {Camera} from 'react-native-vision-camera';
import {companionColors} from '../theme/colors';
import {EyeOrb} from '../components/EyeOrb';
import {SettingsSheet} from '../components/SettingsSheet';
import {modelStore} from '../../store/ModelStore';
import {downloadManager} from '../../services/downloads';
import {LOOKIE_DEFAULT_MODEL} from '../../store/builtinPalModels';

interface WelcomeScreenProps {
  onStartSession: () => void;
}

export const WelcomeScreen: React.FC<WelcomeScreenProps> = observer(
  ({onStartSession}) => {
    const [showSettings, setShowSettings] = useState(false);
    const [downloadError, setDownloadError] = useState<string | null>(null);

    const targetModel = LOOKIE_DEFAULT_MODEL;
    const storeModel = modelStore.models.find(m => m.id === targetModel.id);
    const isDownloaded = storeModel?.isDownloaded ?? false;
    const isDownloading = downloadManager.isDownloading(targetModel.id);
    const progress = storeModel?.progress ?? 0;

    const handleStartPress = useCallback(async () => {
      if (!isDownloaded) {
        Alert.alert(
          'Model Required',
          'Please complete the on-device model setup before starting a session.',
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
        // Fallback attempt to start session
        onStartSession();
      }
    }, [isDownloaded, onStartSession]);

    const handleDownload = useCallback(async () => {
      setDownloadError(null);
      try {
        await modelStore.downloadHFModel(
          targetModel.hfModel!,
          targetModel.hfModelFile!,
          {enableVision: true},
        );
      } catch (err: any) {
        setDownloadError(
          err?.message || 'Download failed. Please check network connection.',
        );
      }
    }, [targetModel]);

    const handleCancelDownload = useCallback(() => {
      if (isDownloading) {
        modelStore.cancelDownload(targetModel.id);
      }
    }, [isDownloading, targetModel.id]);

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
              One-time download: ~545 MB. No cloud accounts, subscriptions, or
              telemetry.
            </Text>

            {/* Model Status Section */}
            <View style={styles.modelStatusSection}>
              {isDownloaded ? (
                <View style={styles.readyBadge}>
                  <Text style={styles.readyBadgeText}>
                    ✓ Model ready on device
                  </Text>
                </View>
              ) : isDownloading ? (
                <View style={styles.downloadProgressContainer}>
                  <View style={styles.progressHeader}>
                    <Text style={styles.progressLabel}>
                      Downloading model assets...
                    </Text>
                    <Text style={styles.progressPercent}>
                      {Math.round(progress * 100)}%
                    </Text>
                  </View>
                  <View style={styles.progressBarTrack}>
                    <View
                      style={[
                        styles.progressBarFill,
                        {width: `${Math.round(progress * 100)}%`},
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
                    accessibilityLabel="Download on-device model">
                    <Text style={styles.downloadBtnText}>
                      {downloadError
                        ? 'Retry Download'
                        : 'Download Model (~545 MB)'}
                    </Text>
                  </TouchableOpacity>
                </View>
              )}
            </View>
          </View>

          {/* Primary Action Button */}
          <View style={styles.actionSection}>
            <TouchableOpacity
              style={[
                styles.primaryBtn,
                !isDownloaded && styles.primaryBtnDisabled,
              ]}
              onPress={handleStartPress}
              disabled={!isDownloaded}
              accessibilityRole="button"
              accessibilityLabel="Let's take a look: start camera companion session">
              <Text
                style={[
                  styles.primaryBtnText,
                  !isDownloaded && styles.primaryBtnTextDisabled,
                ]}>
                Let’s take a look
              </Text>
            </TouchableOpacity>
            <Text style={styles.cameraNote}>
              Camera permission is requested when starting.
            </Text>
          </View>
        </ScrollView>

        {/* Settings & Privacy Sheet */}
        <SettingsSheet
          visible={showSettings}
          isMuted={false}
          cooldownDurationMs={3000}
          onToggleVoice={() => {}}
          onSelectCooldown={() => {}}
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
    paddingHorizontal: 24,
    paddingBottom: 40,
    flexGrow: 1,
    justifyContent: 'space-between',
  },
  topHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 12,
  },
  appBadge: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.2,
    color: companionColors.primary,
    backgroundColor: companionColors.accentLime,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  settingsIconBtn: {
    minHeight: 48,
    minWidth: 48,
    justifyContent: 'center',
    alignItems: 'center',
  },
  settingsIconText: {
    fontSize: 14,
    fontWeight: '600',
    color: companionColors.primaryDark,
  },
  eyeSection: {
    alignItems: 'center',
    marginTop: 20,
    marginBottom: 28,
  },
  appName: {
    fontSize: 28,
    fontWeight: '800',
    color: companionColors.textPrimary,
    marginTop: 18,
    letterSpacing: -0.5,
  },
  tagline: {
    fontSize: 15,
    lineHeight: 22,
    textAlign: 'center',
    color: companionColors.textSecondary,
    marginTop: 8,
    paddingHorizontal: 16,
  },
  setupCard: {
    backgroundColor: companionColors.surface,
    borderRadius: 16,
    padding: 20,
    borderWidth: 1,
    borderColor: companionColors.border,
    shadowColor: '#000',
    shadowOpacity: 0.04,
    shadowOffset: {width: 0, height: 2},
    shadowRadius: 8,
    elevation: 1,
  },
  setupHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  setupTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: companionColors.textPrimary,
  },
  setupBadge: {
    fontSize: 11,
    fontWeight: '700',
    color: companionColors.primary,
    backgroundColor: 'rgba(52, 103, 71, 0.12)',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  setupDescription: {
    fontSize: 13,
    lineHeight: 19,
    color: companionColors.textSecondary,
    marginTop: 8,
  },
  modelStatusSection: {
    marginTop: 16,
  },
  readyBadge: {
    backgroundColor: 'rgba(52, 103, 71, 0.1)',
    borderRadius: 10,
    paddingVertical: 12,
    paddingHorizontal: 16,
    alignItems: 'center',
  },
  readyBadgeText: {
    fontSize: 14,
    fontWeight: '700',
    color: companionColors.primary,
  },
  downloadProgressContainer: {
    marginTop: 8,
  },
  progressHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  progressLabel: {
    fontSize: 13,
    color: companionColors.textSecondary,
  },
  progressPercent: {
    fontSize: 13,
    fontWeight: '700',
    color: companionColors.primary,
  },
  progressBarTrack: {
    height: 8,
    backgroundColor: companionColors.surfaceVariant,
    borderRadius: 4,
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    backgroundColor: companionColors.primary,
    borderRadius: 4,
  },
  cancelDownloadBtn: {
    marginTop: 10,
    alignSelf: 'center',
    padding: 8,
    minHeight: 48,
    justifyContent: 'center',
  },
  cancelDownloadText: {
    fontSize: 13,
    color: companionColors.accentTerracotta,
    fontWeight: '600',
  },
  downloadActionContainer: {
    marginTop: 4,
  },
  downloadBtn: {
    height: 48,
    backgroundColor: companionColors.primary,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  downloadBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: companionColors.white,
  },
  errorText: {
    fontSize: 13,
    color: companionColors.error,
    marginBottom: 8,
  },
  actionSection: {
    marginTop: 32,
    alignItems: 'center',
  },
  primaryBtn: {
    height: 56,
    width: '100%',
    backgroundColor: companionColors.primaryDark,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#25372E',
    shadowOpacity: 0.18,
    shadowOffset: {width: 0, height: 4},
    shadowRadius: 10,
    elevation: 3,
  },
  primaryBtnDisabled: {
    backgroundColor: companionColors.border,
    shadowOpacity: 0,
    elevation: 0,
  },
  primaryBtnText: {
    fontSize: 18,
    fontWeight: '700',
    color: companionColors.accentLime,
  },
  primaryBtnTextDisabled: {
    color: companionColors.textMuted,
  },
  cameraNote: {
    fontSize: 12,
    color: companionColors.textMuted,
    marginTop: 10,
  },
});
