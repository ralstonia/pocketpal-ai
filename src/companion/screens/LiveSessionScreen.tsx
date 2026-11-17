import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  SafeAreaView,
  AppState,
  ActivityIndicator,
} from 'react-native';
import {observer} from 'mobx-react';
import {
  Camera,
  useCameraDevices,
  getCameraDevice,
  CameraDevice,
} from 'react-native-vision-camera';
import {companionColors} from '../theme/colors';
import {EyeOrb} from '../components/EyeOrb';
import {TranscriptSheet} from '../components/TranscriptSheet';
import {SettingsSheet} from '../components/SettingsSheet';
import {
  CompanionSessionController,
  VisionAdapter,
  SpeechAdapter,
} from '../controllers/CompanionSessionController';
import {resizeAndEncodeImage} from '../utils/imageResize';
import {modelStore} from '../../store/ModelStore';
import {ttsStore} from '../../store/TTSStore';
import {LOOKIE_DEFAULT_MODEL} from '../../store/builtinPalModels';

interface LiveSessionScreenProps {
  onEndSession: () => void;
}

export const LiveSessionScreen: React.FC<LiveSessionScreenProps> = observer(
  ({onEndSession}) => {
    const [showTranscript, setShowTranscript] = useState(false);
    const [showSettings, setShowSettings] = useState(false);
    const [isModelReady, setIsModelReady] = useState(false);
    const [initError, setInitError] = useState<string | null>(null);

    const cameraRef = useRef<Camera>(null);
    const devices = useCameraDevices();
    const device: CameraDevice | undefined =
      getCameraDevice(devices, 'back') ?? devices[0];

    // Build the Vision and Speech adapters
    const visionAdapter: VisionAdapter = useMemo(
      () => ({
        captureFrame: async () => {
          if (!cameraRef.current) {
            throw new Error('Camera hardware not available');
          }
          // Take camera photo without shutter sound
          const photo = await cameraRef.current.takePhoto({
            flash: 'off',
            enableShutterSound: false,
          });

          // Resize to max long edge 512px and delete original high-res capture
          const result = await resizeAndEncodeImage(photo.path, 512, 85);
          return {
            filePath: photo.path,
            base64: result.base64,
            width: result.width,
            height: result.height,
          };
        },
        generateDescription: async (base64Image, onToken, signal) => {
          let fullText = '';
          await modelStore.startImageCompletion({
            prompt:
              'Describe what you see in the photo in one or two short, observant sentences.',
            image_path: base64Image,
            systemMessage:
              'You are an observant, calm companion. Describe what you see in the camera frame concisely in one or two plain sentences. Ground your output only in visible content, acknowledge uncertainty, and do not guess unclear text.',
            onToken: token => {
              if (signal?.aborted) return;
              fullText += token;
              onToken?.(token);
            },
            onComplete: text => {
              if (signal?.aborted) return;
              if (text) fullText = text;
            },
            onError: err => {
              throw err;
            },
          });
          return fullText;
        },
        abortGeneration: async () => {
          modelStore.abortActiveGeneration();
        },
      }),
      [],
    );

    const speechAdapter: SpeechAdapter = useMemo(
      () => ({
        speak: async (text: string) => {
          const messageId = `companion-${Date.now()}`;
          await ttsStore.play(messageId, text);
        },
        stop: async () => {
          await ttsStore.stop('user_pause');
        },
        isSpeaking: () => ttsStore.playbackState.mode !== 'idle',
      }),
      [],
    );

    const controller = useMemo(
      () =>
        new CompanionSessionController({
          visionAdapter,
          speechAdapter,
          defaultCooldownMs: 3000,
          inferenceTimeoutMs: 30000,
        }),
      [visionAdapter, speechAdapter],
    );

    // Initialize the model context on mount
    useEffect(() => {
      let isCancelled = false;

      const initModel = async () => {
        try {
          const targetModel = LOOKIE_DEFAULT_MODEL;

          // Find projection model
          const projModelId = targetModel.defaultProjectionModel;
          const projectionModel = modelStore.availableModels.find(
            m => m.id === projModelId,
          );

          let projPath: string | undefined;
          if (projectionModel) {
            projPath = await modelStore.getModelFullPath(projectionModel);
          }

          if (isCancelled) return;

          // Initialize context with vision model and projection model
          await modelStore.initContext(targetModel, projPath);

          if (isCancelled) return;
          setIsModelReady(true);
          controller.startSession();
        } catch (err: any) {
          console.error('[LiveSessionScreen] Model init failed:', err);
          if (!isCancelled) {
            setInitError(err?.message || 'Failed to initialize vision model');
          }
        }
      };

      initModel();

      // Listen to app state changes for backgrounding
      const appStateSub = AppState.addEventListener('change', nextState => {
        controller.handleAppStateChange(nextState);
      });

      return () => {
        isCancelled = true;
        appStateSub.remove();
        controller.endSession();
      };
    }, [controller]);

    const handleEnd = useCallback(async () => {
      await controller.endSession();
      onEndSession();
    }, [controller, onEndSession]);

    const handleTogglePause = useCallback(() => {
      if (controller.isPaused) {
        controller.resume();
      } else {
        controller.pause();
      }
    }, [controller]);

    // Status pill text
    const getStatusText = () => {
      if (controller.errorMessage) {
        return controller.errorMessage;
      }
      switch (controller.state) {
        case 'INITIALIZING':
          return 'Preparing model...';
        case 'READY':
        case 'COOLDOWN':
          return 'Observing';
        case 'CAPTURING':
          return 'Capturing frame';
        case 'GENERATING':
          return 'Thinking...';
        case 'SPEAKING':
          return 'Speaking';
        case 'PAUSED':
          return 'Paused';
        case 'ERROR':
          return 'Observing error';
        default:
          return 'Starting...';
      }
    };

    return (
      <View style={styles.container}>
        {/* Dominant Native Camera View */}
        {device && isModelReady ? (
          <Camera
            ref={cameraRef}
            style={StyleSheet.absoluteFill}
            device={device}
            isActive={!controller.isPaused}
            photo={true}
          />
        ) : (
          <View style={[StyleSheet.absoluteFill, styles.cameraPlaceholder]}>
            <ActivityIndicator
              size="large"
              color={companionColors.accentLime}
            />
            <Text style={styles.loadingText}>
              {initError
                ? initError
                : 'Loading vision model into device memory...'}
            </Text>
            {initError && (
              <TouchableOpacity
                style={styles.retryBtn}
                onPress={handleEnd}
                accessibilityRole="button"
                accessibilityLabel="Return to setup">
                <Text style={styles.retryBtnText}>Return to Setup</Text>
              </TouchableOpacity>
            )}
          </View>
        )}

        {/* Camera HUD Overlays */}
        <SafeAreaView style={styles.hudOverlay}>
          {/* Top Bar */}
          <View style={styles.topBar}>
            <View style={styles.statusPill}>
              <EyeOrb state={controller.state} size={28} />
              <Text style={styles.statusPillText}>{getStatusText()}</Text>
            </View>

            <View style={styles.topActions}>
              <TouchableOpacity
                style={styles.topBtn}
                onPress={() => setShowSettings(true)}
                accessibilityRole="button"
                accessibilityLabel="Settings">
                <Text style={styles.topBtnText}>⚙</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Center / Lower: Observation Card */}
          <View style={styles.observationContainer}>
            {controller.currentDescription.length > 0 && (
              <View style={styles.observationCard}>
                <Text style={styles.observationText}>
                  {controller.currentDescription}
                </Text>
                {controller.state === 'SPEAKING' && (
                  <View style={styles.speakingIndicator}>
                    <Text style={styles.speakingDot}>●</Text>
                    <Text style={styles.speakingLabel}>Speaking</Text>
                  </View>
                )}
              </View>
            )}
          </View>

          {/* Bottom Persistent Control Row */}
          <View style={styles.bottomControls}>
            {/* Voice Mute Toggle */}
            <TouchableOpacity
              style={[
                styles.iconControlBtn,
                controller.isMuted && styles.controlBtnMuted,
              ]}
              onPress={() => controller.toggleMute()}
              accessibilityRole="button"
              accessibilityLabel={
                controller.isMuted ? 'Unmute voice' : 'Mute voice'
              }>
              <Text style={styles.iconControlText}>
                {controller.isMuted ? '🔇' : '🔊'}
              </Text>
            </TouchableOpacity>

            {/* Prominent Pause / Resume Button */}
            <TouchableOpacity
              style={[
                styles.pauseResumeBtn,
                controller.isPaused && styles.resumeBtnActive,
              ]}
              onPress={handleTogglePause}
              accessibilityRole="button"
              accessibilityLabel={
                controller.isPaused ? 'Resume observation' : 'Pause observation'
              }>
              <Text
                style={[
                  styles.pauseResumeText,
                  controller.isPaused && styles.resumeTextActive,
                ]}>
                {controller.isPaused ? 'Resume' : 'Pause'}
              </Text>
            </TouchableOpacity>

            {/* Transcript Sheet Button */}
            <TouchableOpacity
              style={styles.iconControlBtn}
              onPress={() => setShowTranscript(true)}
              accessibilityRole="button"
              accessibilityLabel={`View transcript, ${controller.transcript.length} observations`}>
              <Text style={styles.iconControlText}>💬</Text>
              {controller.transcript.length > 0 && (
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>
                    {controller.transcript.length}
                  </Text>
                </View>
              )}
            </TouchableOpacity>

            {/* End Button */}
            <TouchableOpacity
              style={styles.endBtn}
              onPress={handleEnd}
              accessibilityRole="button"
              accessibilityLabel="End session">
              <Text style={styles.endBtnText}>End</Text>
            </TouchableOpacity>
          </View>
        </SafeAreaView>

        {/* Modal Sheets */}
        <TranscriptSheet
          visible={showTranscript}
          transcript={controller.transcript}
          onClose={() => setShowTranscript(false)}
          onClear={() => controller.clearTranscript()}
        />

        <SettingsSheet
          visible={showSettings}
          isMuted={controller.isMuted}
          cooldownDurationMs={controller.cooldownDurationMs}
          onToggleVoice={enabled => controller.setMuted(!enabled)}
          onSelectCooldown={ms => controller.setCooldownDuration(ms)}
          onClose={() => setShowSettings(false)}
        />
      </View>
    );
  },
);

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000',
  },
  cameraPlaceholder: {
    backgroundColor: companionColors.primaryDark,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  loadingText: {
    color: companionColors.background,
    fontSize: 16,
    textAlign: 'center',
    marginTop: 16,
    lineHeight: 22,
  },
  retryBtn: {
    marginTop: 20,
    paddingHorizontal: 20,
    paddingVertical: 12,
    backgroundColor: companionColors.accentTerracotta,
    borderRadius: 8,
  },
  retryBtnText: {
    color: companionColors.white,
    fontWeight: '700',
    fontSize: 14,
  },
  hudOverlay: {
    flex: 1,
    justifyContent: 'space-between',
    paddingHorizontal: 16,
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 8,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: companionColors.cameraHudBg,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.15)',
  },
  statusPillText: {
    color: companionColors.white,
    fontSize: 14,
    fontWeight: '600',
    marginLeft: 8,
  },
  topActions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  topBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: companionColors.cameraHudBg,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.15)',
  },
  topBtnText: {
    fontSize: 18,
    color: companionColors.white,
  },
  observationContainer: {
    paddingHorizontal: 8,
    marginBottom: 16,
  },
  observationCard: {
    backgroundColor: companionColors.cameraHudBg,
    borderRadius: 16,
    padding: 18,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowOffset: {width: 0, height: 4},
    shadowRadius: 12,
    elevation: 4,
  },
  observationText: {
    fontSize: 18,
    lineHeight: 26,
    fontWeight: '600',
    color: companionColors.white,
    letterSpacing: -0.2,
  },
  speakingIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 8,
  },
  speakingDot: {
    color: companionColors.accentLime,
    fontSize: 12,
    marginRight: 6,
  },
  speakingLabel: {
    color: companionColors.accentLime,
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  bottomControls: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: companionColors.cameraHudBg,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 24,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.15)',
  },
  iconControlBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  controlBtnMuted: {
    backgroundColor: 'rgba(238, 129, 92, 0.3)',
  },
  iconControlText: {
    fontSize: 20,
  },
  badge: {
    position: 'absolute',
    top: -2,
    right: -2,
    backgroundColor: companionColors.primary,
    borderRadius: 9,
    width: 18,
    height: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    color: companionColors.white,
    fontSize: 10,
    fontWeight: '800',
  },
  pauseResumeBtn: {
    minWidth: 110,
    height: 48,
    borderRadius: 24,
    backgroundColor: companionColors.accentLime,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  resumeBtnActive: {
    backgroundColor: companionColors.primary,
  },
  pauseResumeText: {
    fontSize: 16,
    fontWeight: '800',
    color: companionColors.primaryDark,
  },
  resumeTextActive: {
    color: companionColors.white,
  },
  endBtn: {
    minWidth: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  endBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: companionColors.accentTerracotta,
  },
});
