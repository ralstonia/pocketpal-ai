import React, {useEffect, useRef, useState, useCallback, useMemo} from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  AppState,
  ActivityIndicator,
  Alert,
  AppStateStatus,
} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {Camera, useCameraDevice} from 'react-native-vision-camera';
import {observer} from 'mobx-react';
import {companionColors} from '../theme/colors';
import {EyeOrb} from '../components/EyeOrb';
import {TranscriptSheet} from '../components/TranscriptSheet';
import {SettingsSheet} from '../components/SettingsSheet';
import {ModelSelectionSheet} from '../components/ModelSelectionSheet';
import {CompanionSessionController} from '../controllers/CompanionSessionController';
import {
  createProductionVisionAdapter,
  createProductionSpeechAdapter,
  determineInitialSessionState,
} from '../adapters/LiveSessionAdapters';
import {modelStore} from '../../store/ModelStore';
import {companionSettings} from '../store/companionSettings';
import {
  CuratedModelId,
  getPalModelForCurated,
  getCuratedModel,
} from '../models/curatedModels';
import {
  checkAndRecordPairVerification,
  modelVerificationRegistry,
} from '../models/modelVerification';

interface LiveSessionScreenProps {
  onEndSession: () => void;
}

export const LiveSessionScreen: React.FC<LiveSessionScreenProps> = observer(
  ({onEndSession}) => {
    const [isModelReady, setIsModelReady] = useState(false);
    const [initError, setInitError] = useState<string | null>(null);
    const [showTranscript, setShowTranscript] = useState(false);
    const [showSettings, setShowSettings] = useState(false);
    const [showModelSheet, setShowModelSheet] = useState(false);
    const [isSwitchingModel, setIsSwitchingModel] = useState(false);
    const [isCameraReady, setIsCameraReady] = useState(false);
    const [isForeground, setIsForeground] = useState(
      AppState.currentState === 'active',
    );

    const cameraRef = useRef<Camera | null>(null);
    const isCameraReadyRef = useRef<boolean>(false);
    const activeGenPromiseRef = useRef<Promise<string> | null>(null);
    const currentAppState = useRef<AppStateStatus>(
      (AppState.currentState ?? 'active') as AppStateStatus,
    );
    const isMountedRef = useRef<boolean>(true);
    const modelOpEpochRef = useRef<number>(0);

    // Lifecycle tracking
    useEffect(() => {
      isMountedRef.current = true;
      return () => {
        isMountedRef.current = false;
        modelOpEpochRef.current += 1;
      };
    }, []);

    // Prefer back-facing camera for pointing at physical environment
    const device = useCameraDevice('back');

    // Production adapters bound to real camera and PocketPal models
    const visionAdapter = useMemo(
      () =>
        createProductionVisionAdapter({
          cameraRef,
          isCameraReadyRef,
          activeGenPromiseRef,
        }),
      [],
    );

    const speechAdapter = useMemo(() => createProductionSpeechAdapter(), []);

    // Configuration snapshot callback per turn
    const getConfigurationSnapshot = useCallback(() => {
      return {
        modelId: companionSettings.selectedModelId,
        personalityId: companionSettings.personality,
        promptVersion: '1.0',
        focus: companionSettings.activeFocus.trim() || undefined,
        completionSettings: {
          n_predict: 64,
          temperature: 0.2,
        },
      };
    }, []);

    const controller = useMemo(
      () =>
        new CompanionSessionController({
          visionAdapter,
          speechAdapter,
          defaultCooldownMs: companionSettings.cooldownDurationMs,
          inferenceTimeoutMs: 30000,
          getConfigurationSnapshot,
        }),
      [visionAdapter, speechAdapter, getConfigurationSnapshot],
    );

    // Sync settings store with controller
    useEffect(() => {
      controller.setMuted(companionSettings.isMuted);
      controller.setCooldownDuration(companionSettings.cooldownDurationMs);
    }, [controller]);

    // Initialize model context for currently selected model
    useEffect(() => {
      let isCancelled = false;
      const opEpoch = ++modelOpEpochRef.current;

      const initModel = async () => {
        try {
          const targetModel = getPalModelForCurated(
            companionSettings.selectedModelId,
          );

          // Find matching projection model
          const projModelId = targetModel.defaultProjectionModel;
          const projectionModel = modelStore.models.find(
            m => m.id === projModelId,
          );

          let projPath: string | undefined;
          if (projectionModel) {
            projPath = await modelStore.getModelFullPath(projectionModel);
          }

          if (
            isCancelled ||
            !isMountedRef.current ||
            opEpoch !== modelOpEpochRef.current
          ) {
            return;
          }

          // Gate native load on on-disk file integrity verification
          const hasStoreModel = modelStore.models.some(
            m => m.id === targetModel.id,
          );
          if (hasStoreModel) {
            const curated = getCuratedModel(companionSettings.selectedModelId);
            const isVerified = await checkAndRecordPairVerification(
              curated,
              modelStore.models,
            );
            if (!isVerified) {
              const errText =
                modelVerificationRegistry.getPairError(curated.id) ||
                'Model files failed integrity verification';
              throw new Error(errText);
            }
          }

          if (
            isCancelled ||
            !isMountedRef.current ||
            opEpoch !== modelOpEpochRef.current
          ) {
            return;
          }

          // Initialize context with vision model and projection model
          await modelStore.initContext(targetModel, projPath);

          if (
            isCancelled ||
            !isMountedRef.current ||
            opEpoch !== modelOpEpochRef.current
          ) {
            return;
          }
          setIsModelReady(true);

          // Gate startup on foreground state
          const {startPaused} = determineInitialSessionState(
            currentAppState.current,
          );
          controller.startSession({startPaused});
        } catch (err: any) {
          console.error('[LiveSessionScreen] Model init failed:', err);
          if (
            !isCancelled &&
            isMountedRef.current &&
            opEpoch === modelOpEpochRef.current
          ) {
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
      modelOpEpochRef.current += 1;
      await controller.endSession();
      // Invariant: Session-only active focus is cleared on End
      companionSettings.resetSessionFocus();
      onEndSession();
    }, [controller, onEndSession]);

    const handleTogglePause = useCallback(() => {
      // Invariant: Cannot resume while a model switch or init is pending
      if (isSwitchingModel || !isModelReady) {
        return;
      }
      if (controller.isPaused) {
        controller.resume();
      } else {
        controller.pause();
      }
    }, [controller, isSwitchingModel, isModelReady]);

    // Sheet opening actions pause capture, generation and audio per brief
    const handleOpenSettings = useCallback(async () => {
      await controller.pause();
      setShowSettings(true);
    }, [controller]);

    const handleOpenTranscript = useCallback(async () => {
      await controller.pause();
      setShowTranscript(true);
    }, [controller]);

    const handleOpenModelSheet = useCallback(async () => {
      await controller.pause();
      setShowModelSheet(true);
    }, [controller]);

    // Model switching requires paused session and leaves session paused
    const handleSwitchModel = useCallback(
      async (newModelId: CuratedModelId) => {
        if (
          isSwitchingModel ||
          newModelId === companionSettings.selectedModelId
        ) {
          return;
        }

        const previousModelId = companionSettings.selectedModelId;
        const opEpoch = ++modelOpEpochRef.current;

        await controller.pause();
        setIsSwitchingModel(true);

        try {
          const palModel = getPalModelForCurated(newModelId);
          const projModelId = palModel.defaultProjectionModel;
          const projectionModel = modelStore.models.find(
            m => m.id === projModelId,
          );

          let projPath: string | undefined;
          if (projectionModel) {
            projPath = await modelStore.getModelFullPath(projectionModel);
          }

          if (!isMountedRef.current || opEpoch !== modelOpEpochRef.current) {
            return;
          }

          // Gate native load on on-disk file integrity verification
          const hasStoreModel = modelStore.models.some(
            m => m.id === palModel.id,
          );
          if (hasStoreModel) {
            const curated = getCuratedModel(newModelId);
            const isVerified = await checkAndRecordPairVerification(
              curated,
              modelStore.models,
            );
            if (!isVerified) {
              const errText =
                modelVerificationRegistry.getPairError(curated.id) ||
                'Model files failed integrity verification';
              throw new Error(errText);
            }
          }

          if (!isMountedRef.current || opEpoch !== modelOpEpochRef.current) {
            return;
          }

          // Context init safely releases old context and loads new context
          const ctx = await modelStore.initContext(palModel, projPath);

          if (!isMountedRef.current || opEpoch !== modelOpEpochRef.current) {
            return;
          }

          // Check multimodal readiness
          const isMultimodalReady =
            ctx != null &&
            (modelStore.isMultimodalActive !== undefined
              ? modelStore.isMultimodalActive
              : true);

          if (!isMultimodalReady) {
            throw new Error(
              'Multimodal projection failed to initialize for ' + palModel.name,
            );
          }

          companionSettings.setSelectedModelId(newModelId);
          setIsModelReady(true);
          setShowModelSheet(false);
        } catch (switchErr: any) {
          console.warn('[LiveSessionScreen] Model switch failed:', switchErr);

          if (!isMountedRef.current || opEpoch !== modelOpEpochRef.current) {
            return;
          }

          // Attempt to restore previous working model pair
          try {
            const prevPalModel = getPalModelForCurated(previousModelId);
            const prevProjModelId = prevPalModel.defaultProjectionModel;
            const prevProjModel = modelStore.models.find(
              m => m.id === prevProjModelId,
            );

            let prevProjPath: string | undefined;
            if (prevProjModel) {
              prevProjPath = await modelStore.getModelFullPath(prevProjModel);
            }

            await modelStore.initContext(prevPalModel, prevProjPath);

            if (!isMountedRef.current || opEpoch !== modelOpEpochRef.current) {
              return;
            }

            setIsModelReady(true);
            const modelLabel =
              typeof getCuratedModel === 'function'
                ? getCuratedModel(previousModelId)?.displayName ||
                  previousModelId
                : previousModelId;
            Alert.alert(
              'Model Switch Failed',
              `${switchErr?.message || 'Failed to switch model.'} Restored ${modelLabel}. Session remains paused.`,
            );
          } catch (recoveryErr: any) {
            console.error(
              '[LiveSessionScreen] Model recovery also failed:',
              recoveryErr,
            );
            if (!isMountedRef.current || opEpoch !== modelOpEpochRef.current) {
              return;
            }
            setIsModelReady(false);
            setInitError(
              'Model switch and recovery failed. Please reinitialize the vision model.',
            );
            Alert.alert(
              'Model Recovery Failed',
              'Failed to switch model and could not restore the previous working model.',
            );
          }
        } finally {
          if (isMountedRef.current && opEpoch === modelOpEpochRef.current) {
            setIsSwitchingModel(false);
          }
          // Invariant: Model switch leaves session in PAUSED state
        }
      },
      [controller, isSwitchingModel],
    );

    const handleDownloadModel = useCallback(async (modelId: CuratedModelId) => {
      const palModel = getPalModelForCurated(modelId);
      if (palModel.hfModel && palModel.hfModelFile) {
        try {
          await modelStore.downloadHFModel(
            palModel.hfModel,
            palModel.hfModelFile,
            {enableVision: true},
          );
        } catch (err: any) {
          Alert.alert(
            'Download Failed',
            err?.message || 'Could not initiate model download.',
          );
        }
      }
    }, []);

    // Status pill text
    const getStatusText = () => {
      if (isSwitchingModel) {
        return 'Switching model...';
      }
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
              <Text
                numberOfLines={2}
                ellipsizeMode="tail"
                style={styles.statusPillText}>
                {getStatusText()}
              </Text>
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
                onPress={handleOpenSettings}
                accessibilityRole="button"
                accessibilityLabel="Open settings">
                <Text style={styles.iconButtonText}>⚙️</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Active Focus Pill Indicator */}
          {companionSettings.activeFocus.trim().length > 0 && (
            <View style={styles.focusIndicatorContainer}>
              <View style={styles.focusIndicatorPill}>
                <Text style={styles.focusIndicatorText} numberOfLines={1}>
                  🎯 {companionSettings.activeFocus.trim()}
                </Text>
              </View>
            </View>
          )}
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
              onPress={handleOpenTranscript}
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
                (isSwitchingModel || !isModelReady) &&
                  styles.controlBtnDisabled,
              ]}
              disabled={isSwitchingModel || !isModelReady}
              onPress={handleTogglePause}
              accessibilityRole="button"
              accessibilityLabel={
                controller.isPaused ? 'Resume session' : 'Pause session'
              }>
              <Text style={styles.primaryControlBtnText}>
                {isSwitchingModel
                  ? 'Switching...'
                  : controller.isPaused
                    ? 'Resume'
                    : 'Pause'}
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
          personalityId={companionSettings.personality}
          modelId={companionSettings.selectedModelId}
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
          onOpenModelSheet={() => {
            setShowSettings(false);
            handleOpenModelSheet();
          }}
          onClose={() => setShowSettings(false)}
        />

        {/* Curated Model Selection Sheet */}
        <ModelSelectionSheet
          visible={showModelSheet}
          selectedModelId={companionSettings.selectedModelId}
          isSwitchingModel={isSwitchingModel}
          onSelectModel={handleSwitchModel}
          onDownloadModel={handleDownloadModel}
          onClose={() => setShowModelSheet(false)}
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
    flexShrink: 0,
    width: 44,
    height: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  statusPill: {
    flexShrink: 1,
    minWidth: 0,
    marginHorizontal: 8,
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
    flexShrink: 0,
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
  focusIndicatorContainer: {
    alignItems: 'center',
    paddingHorizontal: 24,
    marginTop: 4,
  },
  focusIndicatorPill: {
    backgroundColor: 'rgba(37, 55, 46, 0.88)',
    paddingHorizontal: 14,
    paddingVertical: 4,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(220, 234, 181, 0.3)',
    maxWidth: '90%',
  },
  focusIndicatorText: {
    fontSize: 12,
    color: companionColors.accentLime,
    fontWeight: '500',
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
  controlBtnDisabled: {
    opacity: 0.5,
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
