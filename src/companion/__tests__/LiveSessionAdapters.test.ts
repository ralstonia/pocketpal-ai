import {AppStateStatus} from 'react-native';
import {
  CompanionSessionController,
  VisionAdapter,
  SpeechAdapter,
} from '../controllers/CompanionSessionController';

const flushPromises = async () => {
  for (let i = 0; i < 10; i++) {
    await Promise.resolve();
    await jest.advanceTimersByTimeAsync(0);
  }
};

describe('LiveSessionAdapters & Background Latching Regressions', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  // Fix 4: Production abort adapter regression
  it('production vision adapter waits for real in-flight generation promise to settle on abort', async () => {
    let generationSettled = false;
    let abortCalled = false;
    let resolveNativeCompletion: () => void;

    const mockStartImageCompletion = jest.fn().mockImplementation(() => {
      return new Promise<void>(resolve => {
        resolveNativeCompletion = () => {
          generationSettled = true;
          resolve();
        };
      });
    });

    const mockAbortActiveGeneration = jest.fn().mockImplementation(() => {
      abortCalled = true;
      // In production, abortActiveGeneration is VOID and synchronous (signal-only)
    });

    // Mirror production adapter implementation from LiveSessionScreen
    let activeGenPromise: Promise<string> | null = null;
    const visionAdapter: VisionAdapter = {
      captureFrame: jest.fn().mockResolvedValue({
        filePath: '/tmp/f.jpg',
        base64: 'b64',
        width: 512,
        height: 384,
      }),
      generateDescription: async () => {
        const promise = (async () => {
          await mockStartImageCompletion();
          return 'Observation text';
        })();
        activeGenPromise = promise;
        try {
          return await promise;
        } finally {
          if (activeGenPromise === promise) {
            activeGenPromise = null;
          }
        }
      },
      abortGeneration: async () => {
        mockAbortActiveGeneration();
        if (activeGenPromise) {
          try {
            await activeGenPromise;
          } catch {
            // Settle on abort without throwing
          }
        }
      },
    };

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

  // Fix 5: Deferred initialization & background latching regression
  it('deferred model initialization in background transitions to PAUSED without starting captures', async () => {
    let currentAppState: AppStateStatus = 'background';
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

    // Simulate model initialization completing while in the background
    // (AppState is 'background')
    const startForState = (state: AppStateStatus) =>
      state === 'active'
        ? controller.startSession()
        : controller.startSession({startPaused: true});

    await startForState(currentAppState);
    await flushPromises();

    // Must be in PAUSED state
    expect(controller.state).toBe('PAUSED');
    expect(controller.isPaused).toBe(true);
    // Crucially: no camera captures should have been performed while in background
    expect(mockVision.captureFrame).not.toHaveBeenCalled();

    // Return to foreground (active)
    currentAppState = 'active';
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
});
