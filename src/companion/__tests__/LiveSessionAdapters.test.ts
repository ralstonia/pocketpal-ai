import type {AppStateStatus} from 'react-native';
import {
  createProductionVisionAdapter,
  determineInitialSessionState,
} from '../adapters/LiveSessionAdapters';
import {
  CompanionSessionController,
  VisionAdapter,
  SpeechAdapter,
} from '../controllers/CompanionSessionController';
import {modelStore} from '../../store/ModelStore';

jest.mock('../../store/ModelStore', () => ({
  modelStore: {
    startImageCompletion: jest.fn(),
    abortActiveGeneration: jest.fn(),
  },
}));

jest.mock('../utils/imageResize', () => ({
  deleteTemporaryFile: jest.fn().mockResolvedValue(true),
  resizeAndEncodeImage: jest.fn().mockResolvedValue({
    base64: 'data:image/jpeg;base64,mockb64',
    width: 512,
    height: 384,
  }),
}));

const flushPromises = async () => {
  for (let i = 0; i < 10; i++) {
    await Promise.resolve();
    await jest.advanceTimersByTimeAsync(0);
  }
};

describe('Production LiveSessionAdapters & Background Latching', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('production vision adapter waits for real in-flight generation promise to settle on abort', async () => {
    let generationSettled = false;
    let abortCalled = false;
    let resolveNativeCompletion: () => void;

    (modelStore.startImageCompletion as jest.Mock).mockImplementation(() => {
      return new Promise<void>(resolve => {
        resolveNativeCompletion = () => {
          generationSettled = true;
          resolve();
        };
      });
    });

    (modelStore.abortActiveGeneration as jest.Mock).mockImplementation(() => {
      abortCalled = true;
    });

    const cameraRef = {
      current: {
        takePhoto: jest.fn().mockResolvedValue({path: '/tmp/test.jpg'}),
      } as any,
    };
    const isCameraReadyRef = {current: true};
    const activeGenPromiseRef = {current: null as Promise<string> | null};

    // Instantiate REAL production vision adapter
    const visionAdapter = createProductionVisionAdapter({
      cameraRef,
      isCameraReadyRef,
      activeGenPromiseRef,
    });

    // Start generation
    const genPromise = visionAdapter.generateDescription('b64');
    await flushPromises();

    expect(generationSettled).toBe(false);

    // Call abortGeneration
    let abortSettled = false;
    const abortPromise = visionAdapter.abortGeneration().then(() => {
      abortSettled = true;
    });
    await flushPromises();

    // Verify signal was sent, but adapter has NOT settled because native inference is still running
    expect(abortCalled).toBe(true);
    expect(abortSettled).toBe(false);

    // Settle the real in-flight native generation
    resolveNativeCompletion!();
    await abortPromise;
    await genPromise;

    // Now adapter abort has cleanly settled
    expect(abortSettled).toBe(true);
    expect(generationSettled).toBe(true);
  });

  it('production vision adapter gates capture on camera hardware and isCameraReadyRef', async () => {
    const cameraRef = {current: null as any};
    const isCameraReadyRef = {current: false};
    const activeGenPromiseRef = {current: null};

    const visionAdapter = createProductionVisionAdapter({
      cameraRef,
      isCameraReadyRef,
      activeGenPromiseRef,
    });

    // Hardware not present -> throws
    await expect(visionAdapter.captureFrame()).rejects.toThrow(
      'Camera hardware not available or not ready',
    );

    // Hardware present, but not ready -> throws
    cameraRef.current = {
      takePhoto: jest.fn().mockResolvedValue({path: '/tmp/photo.jpg'}),
    };
    await expect(visionAdapter.captureFrame()).rejects.toThrow(
      'Camera hardware not available or not ready',
    );

    // Ready -> succeeds
    isCameraReadyRef.current = true;
    const frame = await visionAdapter.captureFrame();
    expect(frame.width).toBe(512);
    expect(frame.filePath).toBe('/tmp/photo.jpg');
  });

  it('deferred model initialization in background transitions to PAUSED without starting captures', async () => {
    const currentAppState: AppStateStatus = 'background';
    const mockVision: jest.Mocked<VisionAdapter> = {
      captureFrame: jest.fn().mockResolvedValue({
        filePath: '/tmp/capture.jpg',
        base64: 'mockb64',
        width: 512,
        height: 384,
      }),
      generateDescription: jest.fn().mockResolvedValue('Description'),
      abortGeneration: jest.fn().mockResolvedValue(undefined),
    };

    const mockSpeech: jest.Mocked<SpeechAdapter> = {
      speak: jest.fn().mockResolvedValue(undefined),
      stop: jest.fn().mockResolvedValue(undefined),
      isSpeaking: jest.fn().mockReturnValue(false),
    };

    const controller = new CompanionSessionController({
      visionAdapter: mockVision,
      speechAdapter: mockSpeech,
      defaultCooldownMs: 2000,
      inferenceTimeoutMs: 5000,
    });

    // Use production determineInitialSessionState logic
    const {startPaused} = determineInitialSessionState(currentAppState);
    await controller.startSession({startPaused});
    await flushPromises();

    // Must be in PAUSED state
    expect(controller.state).toBe('PAUSED');
    expect(controller.isPaused).toBe(true);
    // Crucially: no camera captures should have been performed while in background
    expect(mockVision.captureFrame).not.toHaveBeenCalled();

    // Return to foreground (active)
    await controller.handleAppStateChange('active');
    await flushPromises();

    // Foregrounding must NOT auto-resume
    expect(controller.state).toBe('PAUSED');
    expect(mockVision.captureFrame).not.toHaveBeenCalled();

    // Explicit user resume in foreground
    controller.resume();
    expect(controller.isPaused).toBe(false);
    await flushPromises();

    // Now capture starts
    expect(mockVision.captureFrame).toHaveBeenCalledTimes(1);
  });

  it('production vision adapter composes prompt and passes scoped completion settings to ModelStore', async () => {
    (modelStore.startImageCompletion as jest.Mock).mockImplementation(
      async (params: any) => {
        params.onToken?.('Observed text');
        params.onComplete?.('Observed text');
      },
    );

    const cameraRef = {current: null as any};
    const isCameraReadyRef = {current: true};
    const activeGenPromiseRef = {current: null as Promise<string> | null};

    const visionAdapter = createProductionVisionAdapter({
      cameraRef,
      isCameraReadyRef,
      activeGenPromiseRef,
    });

    const snapshot = {
      modelId: 'standard',
      personalityId: 'playful',
      promptVersion: '1.0',
      focus: 'Focus on any books',
      completionSettings: {
        n_predict: 64,
        temperature: 0.2,
      },
    };

    const result = await visionAdapter.generateDescription(
      'mock_b64',
      undefined,
      undefined,
      snapshot,
    );

    expect(result).toBe('Observed text');
    expect(modelStore.startImageCompletion).toHaveBeenCalledTimes(1);

    const callArgs = (modelStore.startImageCompletion as jest.Mock).mock
      .calls[0][0];
    expect(callArgs.prompt).toContain('Focus on any books');
    expect(callArgs.systemMessage).toContain('Playful');
    expect(callArgs.systemMessage).toContain('Strict visual grounding rules');
    expect(callArgs.completionSettings).toEqual({
      n_predict: 64,
      temperature: 0.2,
    });
  });
});
