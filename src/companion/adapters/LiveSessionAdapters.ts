import type {MutableRefObject} from 'react';
import type {AppStateStatus} from 'react-native';
import type {Camera} from 'react-native-vision-camera';
import type {
  VisionAdapter,
  SpeechAdapter,
} from '../controllers/CompanionSessionController';
import {resizeAndEncodeImage} from '../utils/imageResize';
import {modelStore} from '../../store/ModelStore';
import {ttsStore} from '../../store/TTSStore';

export interface VisionAdapterDeps {
  cameraRef: MutableRefObject<Camera | null>;
  isCameraReadyRef: MutableRefObject<boolean>;
  activeGenPromiseRef: MutableRefObject<Promise<string> | null>;
}

/**
 * Creates the production VisionAdapter bound to native Camera hardware
 * and on-device llama.rn multimodal completion via ModelStore.
 */
export function createProductionVisionAdapter(
  deps: VisionAdapterDeps,
): VisionAdapter {
  return {
    captureFrame: async () => {
      if (!deps.cameraRef.current || !deps.isCameraReadyRef.current) {
        throw new Error('Camera hardware not available or not ready');
      }

      // Capture native frame without shutter audio
      const photo = await deps.cameraRef.current.takePhoto({
        flash: 'off',
        enableShutterSound: false,
      });

      // Resize to max long edge 512px and delete high-res capture
      const result = await resizeAndEncodeImage(photo.path, 512, 85);
      return {
        filePath: photo.path,
        base64: result.base64,
        width: result.width,
        height: result.height,
      };
    },

    generateDescription: async (base64Image, onToken, signal) => {
      const genPromise = (async () => {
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
      })();

      deps.activeGenPromiseRef.current = genPromise;
      try {
        return await genPromise;
      } finally {
        if (deps.activeGenPromiseRef.current === genPromise) {
          deps.activeGenPromiseRef.current = null;
        }
      }
    },

    abortGeneration: async () => {
      // Signal abort to llama.rn native engine
      modelStore.abortActiveGeneration();

      // Await real in-flight generation promise resolution to prevent lease overlap
      if (deps.activeGenPromiseRef.current) {
        try {
          await deps.activeGenPromiseRef.current;
        } catch {
          // Abort rejection settled cleanly
        }
      }
    },
  };
}

/**
 * Creates the production SpeechAdapter bound to PocketPal's TTSStore.
 */
export function createProductionSpeechAdapter(): SpeechAdapter {
  return {
    speak: async (text: string) => {
      const messageId = `companion-${Date.now()}`;
      await ttsStore.play(messageId, text);
    },
    stop: async () => {
      await ttsStore.stop('user_pause');
    },
    isSpeaking: () => ttsStore.playbackState.mode !== 'idle',
  };
}

/**
 * Determines whether a session starting with the given AppState should begin paused.
 */
export function determineInitialSessionState(appState: AppStateStatus): {
  startPaused: boolean;
} {
  return {
    startPaused: appState !== 'active',
  };
}
