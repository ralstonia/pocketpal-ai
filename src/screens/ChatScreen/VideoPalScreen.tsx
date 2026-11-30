import React, {
  useState,
  useCallback,
  useContext,
  useEffect,
  useRef,
} from 'react';
import {View, StyleSheet, AppState} from 'react-native';
import {reaction} from 'mobx';
import {observer} from 'mobx-react';
import {ChatView, EmbeddedVideoView} from '../../components';
import {PalSheet} from '../../components/PalsSheets';
import {L10nContext, UserContext, safeAlert} from '../../utils';
import {asrStore, modelStore, palStore, ttsStore} from '../../store';
import {useVoiceCapture} from '../../hooks';
import {Pal} from '../../types/pal';
import 'react-native-get-random-values';
import {user as defaultUser} from '../../utils/chat';

import {hasVideoCapability} from '../../utils/pal-capabilities';
import {VideoPalTtsSession} from '../../utils/videoPalTts';
import {
  addVideoConversationTurn,
  buildVideoQuestionPrompt,
  type VideoConversationTurn,
} from '../../utils/videoConversation';

interface VideoPalScreenProps {
  activePal: Pal;
}

export const VideoPalScreen = observer(({activePal}: VideoPalScreenProps) => {
  const l10n = useContext(L10nContext);

  const contextUser = useContext(UserContext);
  const user = contextUser || defaultUser;

  const [isCameraActive, setIsCameraActive] = useState(false);
  const [responseText, setResponseText] = useState('');
  const [promptText, setPromptText] = useState('What do you see?');
  const [captureInterval, setCaptureInterval] = useState(1000); // Default to 1 second
  const [isStoppingCamera, setIsStoppingCamera] = useState(false);

  // Refs invalidate callbacks synchronously when a camera run ends.
  const cameraActiveRef = useRef(false);
  const ttsSessionRef = useRef<VideoPalTtsSession | null>(null);
  const lastAnalysisTimeRef = useRef(0);
  const conversationRef = useRef<VideoConversationTurn[]>([]);
  const previousObservationRef = useRef('');
  const userReplyHoldUntilRef = useRef(0);
  const pendingQuestionRef = useRef<string | null>(null);
  const pausedForSpeechRef = useRef(false);

  // A user turn is a different instruction from the Video Pal's editable
  // observation prompt. The next freshly captured frame answers this turn.
  const submitQuestion = useCallback((text: string) => {
    const question = text.trim();
    if (!question || !cameraActiveRef.current) {
      return;
    }
    pendingQuestionRef.current = question;
    pausedForSpeechRef.current = false;
    setResponseText(`You: ${question}`);
  }, []);

  const {
    start: startVoiceCapture,
    stop: stopVoiceCapture,
    cancel: cancelVoiceCapture,
  } = useVoiceCapture({onTranscript: submitQuestion});

  // Whisper's capture hook owns microphone teardown. A failed / silent
  // capture must not leave camera observations paused indefinitely.
  useEffect(
    () =>
      reaction(
        () => asrStore.captureState,
        state => {
          if (state === 'idle' || state === 'error') {
            pausedForSpeechRef.current = false;
          }
        },
      ),
    [],
  );

  const interruptVisualReply = useCallback(() => {
    ttsSessionRef.current?.onError();
    ttsSessionRef.current = null;
    modelStore.abortActiveGeneration();
    ttsStore.stop('video_user_question').catch(err => {
      console.warn('[VideoPalScreen] Could not stop previous speech:', err);
    });
  }, []);

  const handleHoldToTalkStart = useCallback(() => {
    if (!asrStore.asrAvailable || !asrStore.isSelectedTierReady) {
      safeAlert(
        'Offline speech input not ready',
        'Enable voice input and download a Whisper model in Settings, then try again.',
        [{text: l10n.common.ok}],
      );
      return;
    }
    pausedForSpeechRef.current = true;
    interruptVisualReply();
    startVoiceCapture();
  }, [interruptVisualReply, l10n, startVoiceCapture]);

  const handleHoldToTalkEnd = useCallback(() => {
    if (asrStore.captureState === 'recording') {
      stopVoiceCapture();
    } else if (asrStore.captureState === 'requesting_perm') {
      // A very short press during Android's permission flow should not
      // start recording later, after the user has released the button.
      cancelVoiceCapture();
      pausedForSpeechRef.current = false;
    }
  }, [stopVoiceCapture, cancelVoiceCapture]);

  const handleTypedQuestion = useCallback(
    (text: string) => {
      if (!text.trim()) {
        return;
      }
      interruptVisualReply();
      submitQuestion(text);
    },
    [interruptVisualReply, submitQuestion],
  );

  // State for pal sheet
  const [isPalSheetVisible, setIsPalSheetVisible] = useState(false);

  // Use active pal if it has video capability, otherwise fallback to first video pal
  // TODO: need to figure out why the fallback is needed, if the active pal is not video why wer are here in the first place.
  const activeVideoPal =
    activePal && hasVideoCapability(activePal)
      ? activePal
      : palStore.pals.find(p => hasVideoCapability(p));

  useEffect(() => {
    // Switching Video Pals ends the previous camera session visibly too.
    setIsCameraActive(false);
    setResponseText('');
    return () => {
      const wasActive = cameraActiveRef.current;
      cameraActiveRef.current = false;
      pausedForSpeechRef.current = false;
      pendingQuestionRef.current = null;
      cancelVoiceCapture();
      ttsSessionRef.current?.onError();
      ttsSessionRef.current = null;
      if (wasActive) {
        modelStore.abortActiveGeneration();
      }
    };
  }, [activeVideoPal?.id, cancelVoiceCapture]);

  // Initialize captureInterval from the active VideoPal
  useEffect(() => {
    if (activeVideoPal?.parameters?.captureInterval) {
      setCaptureInterval(activeVideoPal.parameters.captureInterval);
    }
  }, [activeVideoPal]);

  // Initialize the model with the projection model if needed
  useEffect(() => {
    if (
      activeVideoPal &&
      !modelStore.activeModel &&
      activeVideoPal.defaultModel
    ) {
      const palDefaultModel = modelStore.availableModels.find(
        m => m.id === activeVideoPal.defaultModel?.id,
      );

      if (palDefaultModel) {
        console.log('Initializing Video Pal model with projection model');

        // Check if this model supports multimodal and has a default projection model
        if (
          palDefaultModel.supportsMultimodal &&
          palDefaultModel.defaultProjectionModel
        ) {
          // Find the default projection model
          const projectionModel = modelStore.availableModels.find(
            m => m.id === palDefaultModel.defaultProjectionModel,
          );

          if (projectionModel) {
            console.log(
              'Found default projection model:',
              projectionModel.name,
            );
            // Get the projection model path
            modelStore
              .getModelFullPath(projectionModel)
              .then(projectionModelPath => {
                console.log(
                  'Initializing with projection model path:',
                  projectionModelPath,
                );
                // Initialize with both the main model and projection model
                modelStore.initContext(palDefaultModel, projectionModelPath);
              })
              .catch(error => {
                console.error('Failed to get projection model path:', error);
                // Fall back to initializing without projection model
                modelStore.initContext(palDefaultModel);
              });
          } else {
            console.warn(
              'Default projection model not found, initializing without it',
            );
            modelStore.initContext(palDefaultModel);
          }
        } else {
          console.log(
            'Model does not support multimodal or has no default projection model',
          );
          modelStore.initContext(palDefaultModel);
        }
      }
    }
  }, [activeVideoPal]);

  // Handle starting the camera
  const handleStartCamera = useCallback(async () => {
    if (!modelStore.context) {
      safeAlert(l10n.chat.modelNotLoaded, l10n.chat.pleaseLoadModel, [
        {
          text: l10n.common.ok,
        },
      ]);
      return;
    }

    // Check if multimodal is enabled
    try {
      if (!modelStore.activeModelCaps.visionActive) {
        safeAlert(
          'Multimodal Not Enabled',
          'This model does not support image analysis. Please load a multimodal model.',
          [
            {
              text: l10n.common.ok,
            },
          ],
        );
        return;
      }

      conversationRef.current = [];
      previousObservationRef.current = '';
      userReplyHoldUntilRef.current = 0;
      pendingQuestionRef.current = null;
      pausedForSpeechRef.current = false;
      lastAnalysisTimeRef.current = 0;
      cameraActiveRef.current = true;
      setIsCameraActive(true);
    } catch (error) {
      console.error('Error checking multimodal capability:', error);
      safeAlert('Error', 'Failed to check if model supports images.', [
        {
          text: l10n.common.ok,
        },
      ]);
    }
  }, [l10n]);

  // Handle stopping the camera
  const handleStopCamera = useCallback(() => {
    cameraActiveRef.current = false;
    pausedForSpeechRef.current = false;
    pendingQuestionRef.current = null;
    cancelVoiceCapture();
    ttsSessionRef.current?.onError();
    ttsSessionRef.current = null;
    setIsStoppingCamera(true);

    modelStore.abortActiveGeneration();

    // Stop any in-flight TTS — the analysis run is aborted, so buffered
    // audio should not keep playing.
    ttsStore.stop('video_stopped').catch(err => {
      console.warn('[VideoPalScreen] TTS stop on camera stop failed:', err);
    });

    // Clear response text and stop camera
    setResponseText('');
    setIsCameraActive(false);
    setIsStoppingCamera(false);
  }, [cancelVoiceCapture]);

  // Do not leave the camera or microphone running in the background.
  useEffect(() => {
    const sub = AppState.addEventListener('change', state => {
      if (state === 'background' && cameraActiveRef.current) {
        handleStopCamera();
      }
    });
    return () => sub.remove();
  }, [handleStopCamera]);

  // Callback handler for opening pal sheet
  const handleOpenPalSheet = useCallback((_pal: Pal) => {
    // We expect this to be called with the activePal, but we use activePal directly
    setIsPalSheetVisible(true);
  }, []);

  const handleClosePalSheet = useCallback(() => {
    setIsPalSheetVisible(false);
  }, []);

  // Handle capture interval change
  const handleCaptureIntervalChange = useCallback(
    (interval: number) => {
      setCaptureInterval(interval);

      // Update the VideoPal's captureInterval setting
      if (activeVideoPal) {
        palStore.updatePal(activeVideoPal.id, {
          parameters: {
            ...activeVideoPal.parameters,
            captureInterval: interval,
          },
        });
      }
    },
    [activeVideoPal],
  );

  // Frame capture continues while the camera is open, but only one vision
  // inference runs at a time. A spoken question takes priority over captions.
  const handleImageCapture = useCallback(
    async (imageBase64: string) => {
      if (!cameraActiveRef.current || isStoppingCamera) {
        return;
      }
      if (
        pausedForSpeechRef.current ||
        asrStore.captureState === 'recording' ||
        asrStore.captureState === 'requesting_perm' ||
        asrStore.captureState === 'transcribing'
      ) {
        return;
      }
      if (modelStore.isGenerationBusy) {
        return;
      }

      const now = Date.now();
      const userQuestion = pendingQuestionRef.current;
      if (
        !userQuestion &&
        (now - lastAnalysisTimeRef.current < captureInterval ||
          now < userReplyHoldUntilRef.current)
      ) {
        return;
      }
      lastAnalysisTimeRef.current = now;
      pendingQuestionRef.current = null;
      setResponseText('');

      const systemPrompt = activeVideoPal?.systemPrompt || '';
      const prompt = userQuestion
        ? buildVideoQuestionPrompt(
            userQuestion,
            conversationRef.current,
            previousObservationRef.current,
          )
        : promptText;

      // Keep the existing Video Pal voice implementation; it is only
      // fed tokens from this single, current generation.
      ttsSessionRef.current?.onError();
      const ttsSession = new VideoPalTtsSession(
        activeVideoPal != null && activeVideoPal.voiceEnabled !== false,
      );
      ttsSessionRef.current = ttsSession;
      const isCurrent = () =>
        cameraActiveRef.current && ttsSessionRef.current === ttsSession;

      try {
        await modelStore.startImageCompletion({
          prompt,
          image_path: imageBase64,
          systemMessage: systemPrompt,
          onToken: token => {
            if (isCurrent()) {
              setResponseText(prev => prev + token);
              ttsSession.onToken(token);
            }
          },
          onComplete: text => {
            if (!isCurrent()) {
              return;
            }
            ttsSession.onComplete(text);
            if (text?.trim()) {
              setResponseText(text);
            }
            if (!text?.trim()) {
              return;
            }
            if (userQuestion) {
              // Give the user time to hear/read the answer and reply before
              // another automatic visual observation replaces it.
              userReplyHoldUntilRef.current = Date.now() + 10000;
              conversationRef.current = addVideoConversationTurn(
                conversationRef.current,
                'user',
                userQuestion,
              );
              conversationRef.current = addVideoConversationTurn(
                conversationRef.current,
                'assistant',
                text,
              );
            } else {
              previousObservationRef.current = text;
            }
          },
          onError: error => {
            console.error('Error processing image:', error);
            if (isCurrent()) {
              ttsSession.onError();
              setResponseText('Could not analyze the image. Please try again.');
            }
          },
        });
      } catch (error) {
        console.error('Error processing image:', error);
        if (isCurrent()) {
          ttsSession.onError();
          setResponseText('Could not analyze the image. Please try again.');
        }
      }
    },
    [promptText, captureInterval, activeVideoPal, isStoppingCamera],
  );

  // Render the chat view with embedded camera when active
  return (
    <UserContext.Provider value={user}>
      <View style={styles.container}>
        {isCameraActive ? (
          // Full-screen camera view with response overlay
          <View style={styles.fullScreenContainer}>
            <EmbeddedVideoView
              onCapture={handleImageCapture}
              onClose={handleStopCamera}
              captureInterval={captureInterval}
              onCaptureIntervalChange={handleCaptureIntervalChange}
              responseText={responseText}
              onHoldToTalkStart={handleHoldToTalkStart}
              onHoldToTalkEnd={handleHoldToTalkEnd}
              onQuestionSubmit={handleTypedQuestion}
              voiceCaptureState={asrStore.captureState}
              capturePaused={
                asrStore.captureState !== 'idle' &&
                asrStore.captureState !== 'error'
              }
            />
          </View>
        ) : (
          // Regular chat view when camera is not active
          <ChatView
            messages={[]}
            onSendPress={() => {}}
            onStopPress={() => modelStore.abortActiveGeneration()}
            onPalSettingsSelect={handleOpenPalSheet}
            user={user}
            isStopVisible={modelStore.inferencing}
            isStreaming={modelStore.isStreaming}
            sendButtonVisibilityMode="editing"
            textInputProps={{
              editable: !modelStore.isStreaming && !isCameraActive,
              value: promptText,
              onChangeText: setPromptText,
            }}
            inputProps={{
              isCameraActive: isCameraActive,
              onStartCamera: handleStartCamera,
              promptText: promptText,
              onPromptTextChange: setPromptText,
            }}
          />
        )}
      </View>
      {activePal && (
        <PalSheet
          isVisible={isPalSheetVisible}
          onClose={handleClosePalSheet}
          pal={activePal}
        />
      )}
    </UserContext.Provider>
  );
});

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  fullScreenContainer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 10,
  },
});
