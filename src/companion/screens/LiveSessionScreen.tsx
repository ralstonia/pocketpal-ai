import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  AppState,
  AppStateStatus,
  ActivityIndicator,
} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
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
import {
  createProductionVisionAdapter,
  createProductionSpeechAdapter,
  determineInitialSessionState,
} from '../adapters/LiveSessionAdapters';
import {modelStore} from '../../store/ModelStore';
import {LOOKIE_DEFAULT_MODEL} from '../../store/builtinPalModels';
import {chatSessionRepository} from '../../repositories/ChatSessionRepository';
import {defaultCompletionParams} from '../../utils/completionSettingsVersions';
import {companionSettings} from '../store/companionSettings';

interface LiveSessionScreenProps {
  onEndSession: () => void;
}

export const LiveSessionScreen: React.FC<LiveSessionScreenProps> = observer(
  ({onEndSession}) => {
    const [showTranscript, setShowTranscript] = useState(false);
    const [showSettings, setShowSettings] = useState(false);
    const [isModelReady, setIsModelReady] = useState(false);
    const [isCameraReady, setIsCameraReady] = useState(false);
    const [isForeground, setIsForeground] = useState(
      AppState.currentState === 'active',
    );
    const [initError, setInitError] = useState<string | null>(null);

    const currentAppState = useRef<AppStateStatus>(
      (AppState.currentState || 'active') as AppStateStatus,
    );
    const cameraRef = useRef<Camera>(null);
    const isCameraReadyRef = useRef<boolean>(false);
    const activeGenPromiseRef = useRef<Promise<string> | null>(null);

    const devices = useCameraDevices();
    const device: CameraDevice | undefined =
      getCameraDevice(devices, 'back') ?? devices[0];

    // Build the Vision and Speech adapters with stable reference identity
    const visionAdapter: VisionAdapter = useMemo(
      () =>
        createProductionVisionAdapter({
          cameraRef,
          isCameraReadyRef,
          activeGenPromiseRef,
        }),
      [],
    );

    const speechAdapter: SpeechAdapter = useMemo(
      () => createProductionSpeechAdapter(),
      [],
    );

    const controller = useMemo(
      () =>
        new CompanionSessionController({
          visionAdapter,
          speechAdapter,
          defaultCooldownMs: companionSettings.cooldownDurationMs,
          inferenceTimeoutMs: 30000,
        }),
      [visionAdapter, speechAdapter],
    );

    // Sync settings store with controller
    useEffect(() => {
      controller.setMuted(companionSettings.isMuted);
      controller.setCooldownDuration(companionSettings.cooldownDurationMs);
    }, [controller]);

    // Initialize model context and enforce concise completion settings
    useEffect(() => {
      let isCancelled = false;

      const initModel = async () => {
        try {
          // Enforce bounded, concise generation settings via supported ChatSessionRepository API
          await chatSessionRepository.saveGlobalCompletionSettings({
            ...defaultCompletionParams,
            n_predict: 64,
            temperature: 0.2,
          });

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

          // Gate startup on foreground state
          const {startPaused} = determineInitialSessionState(
            currentAppState.current,
          );
          controller.startSession({startPaused});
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
        currentAppState.current = nextState;
        setIsForeground(nextState === 'active');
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
            isActive={
              isForeground &&
              isModelReady &&
              isCameraReady &&
              !controller.isPaused
            }
            onInitialized={() => {
              isCameraReadyRef.current = true;
              setIsCameraReady(true);
            }}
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
                <Text style={styles.retryBtnText}>Back to Setup</Text>
              </TouchableOpacity>
            )}
          </View>
        )}

        {/* Top Floating Chrome Bar */}
        <SafeAreaView
          edges={['top', 'left', 'right']}
          style={styles.topChromeContainer}>
          <View style={styles.topBar}>
            {/* Ambient Eye Status Cue */}
            <View style={styles.eyeContainer}>
              <EyeOrb state={controller.state} size={36} />
            </View>

            {/* Status Pill */}
            <View style={styles.statusPill}>
              <Text style={styles.statusPillText}>{getStatusText()}</Text>
            </View>

            {/* Mute and Settings Controls */}
            <View style={styles.topRightControls}>
              <TouchableOpacity
                style={[
                  styles.iconButton,
                  controller.isMuted && styles.iconButtonActive,
                ]}
                onPress={() => {
                  controller.toggleMute();
                  companionSettings.setMuted(controller.isMuted);
                }}
                accessibilityRole="button"
                accessibilityLabel={
                  controller.isMuted ? 'Unmute voice' : 'Mute voice'
                }>
                <Text style={styles.iconButtonText}>
                  {controller.isMuted ? '🔇' : '🔊'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.iconButton}
                onPress={() => setShowSettings(true)}
                accessibilityRole="button"
                accessibilityLabel="Open settings">
                <Text style={styles.iconButtonText}>⚙️</Text>
              </TouchableOpacity>
            </View>
          </View>
        </SafeAreaView>

        {/* Bottom Floating Chrome: Observation Overlay & Primary Controls */}
        <SafeAreaView
          edges={['bottom', 'left', 'right']}
          style={styles.bottomChromeContainer}>
          {/* Latest Generated Observation Card */}
          {controller.currentDescription ? (
            <View style={styles.observationCard}>
              <Text style={styles.observationText}>
                {controller.currentDescription}
              </Text>
            </View>
          ) : null}

          {/* Controls Bar */}
          <View style={styles.bottomBar}>
            {/* Transcript Modal Button */}
            <TouchableOpacity
              style={styles.controlBtn}
              onPress={() => setShowTranscript(true)}
              accessibilityRole="button"
              accessibilityLabel="View session transcript">
              <Text style={styles.controlBtnText}>
                History ({controller.transcript.length})
              </Text>
            </TouchableOpacity>

            {/* Pause / Resume Button */}
            <TouchableOpacity
              style={[
                styles.primaryControlBtn,
                controller.isPaused && styles.primaryControlBtnPaused,
              ]}
              onPress={handleTogglePause}
              accessibilityRole="button"
              accessibilityLabel={
                controller.isPaused ? 'Resume session' : 'Pause session'
              }>
              <Text style={styles.primaryControlBtnText}>
                {controller.isPaused ? 'Resume' : 'Pause'}
              </Text>
            </TouchableOpacity>

            {/* End Session Button */}
            <TouchableOpacity
              style={[styles.controlBtn, styles.endBtn]}
              onPress={handleEnd}
              accessibilityRole="button"
              accessibilityLabel="End session and return home">
              <Text style={[styles.controlBtnText, styles.endBtnText]}>
                End
              </Text>
            </TouchableOpacity>
          </View>
        </SafeAreaView>

        {/* Temporary In-Memory Transcript Sheet */}
        <TranscriptSheet
          visible={showTranscript}
          transcript={controller.transcript}
          onClose={() => setShowTranscript(false)}
          onClear={() => controller.clearTranscript()}
        />

        {/* Settings & Privacy Sheet */}
        <SettingsSheet
          visible={showSettings}
          isMuted={controller.isMuted}
          cooldownDurationMs={controller.cooldownDurationMs}
          onToggleVoice={enabled => {
            controller.setMuted(!enabled);
            companionSettings.setMuted(!enabled);
          }}
          onSelectCooldown={ms => {
            controller.setCooldownDuration(ms);
            companionSettings.setCooldownDuration(ms);
          }}
          onClose={() => setShowSettings(false)}
        />
      </View>
    );
  },
);

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000',
  },
  cameraPlaceholder: {
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: companionColors.forestDeep,
    padding: 24,
  },
  loadingText: {
    marginTop: 16,
    color: companionColors.surface,
    fontSize: 16,
    textAlign: 'center',
  },
  retryBtn: {
    marginTop: 20,
    paddingVertical: 10,
    paddingHorizontal: 20,
    backgroundColor: companionColors.surface,
    borderRadius: 8,
  },
  retryBtnText: {
    color: companionColors.forestDeep,
    fontWeight: '600',
  },
  topChromeContainer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  eyeContainer: {
    width: 44,
    height: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  statusPill: {
    backgroundColor: 'rgba(37, 55, 46, 0.85)',
    paddingVertical: 6,
    paddingHorizontal: 16,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(220, 234, 181, 0.3)',
  },
  statusPillText: {
    color: companionColors.accentLime,
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: 0.2,
  },
  topRightControls: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  iconButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(37, 55, 46, 0.85)',
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 8,
    borderWidth: 1,
    borderColor: 'rgba(220, 234, 181, 0.2)',
  },
  iconButtonActive: {
    backgroundColor: companionColors.accentCoral,
  },
  iconButtonText: {
    fontSize: 18,
  },
  bottomChromeContainer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
  },
  observationCard: {
    marginHorizontal: 16,
    marginBottom: 12,
    padding: 16,
    borderRadius: 14,
    backgroundColor: 'rgba(37, 55, 46, 0.92)',
    borderWidth: 1,
    borderColor: 'rgba(220, 234, 181, 0.25)',
    shadowColor: '#000',
    shadowOffset: {width: 0, height: 4},
    shadowOpacity: 0.3,
    shadowRadius: 6,
    elevation: 4,
  },
  observationText: {
    color: companionColors.surface,
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '500',
  },
  bottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
  controlBtn: {
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 12,
    backgroundColor: 'rgba(37, 55, 46, 0.85)',
    borderWidth: 1,
    borderColor: 'rgba(220, 234, 181, 0.2)',
  },
  controlBtnText: {
    color: companionColors.surface,
    fontSize: 14,
    fontWeight: '600',
  },
  primaryControlBtn: {
    paddingVertical: 14,
    paddingHorizontal: 28,
    borderRadius: 14,
    backgroundColor: companionColors.accentLime,
    shadowColor: '#000',
    shadowOffset: {width: 0, height: 2},
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 3,
  },
  primaryControlBtnPaused: {
    backgroundColor: companionColors.accentCoral,
  },
  primaryControlBtnText: {
    color: companionColors.forestDeep,
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  endBtn: {
    backgroundColor: 'rgba(52, 103, 71, 0.85)',
    borderColor: 'rgba(238, 129, 92, 0.4)',
  },
  endBtnText: {
    color: companionColors.surface,
  },
});
