import {
  CompanionSessionController,
  VisionAdapter,
  SpeechAdapter,
} from '../controllers/CompanionSessionController';
import * as imageResizeModule from '../utils/imageResize';

jest.mock('../utils/imageResize', () => ({
  deleteTemporaryFile: jest.fn().mockResolvedValue(true),
  resizeAndEncodeImage: jest.fn().mockResolvedValue({
    base64: 'data:image/jpeg;base64,mockbase64',
    width: 512,
    height: 384,
    originalWidth: 4000,
    originalHeight: 3000,
  }),
}));

const flushPromises = async () => {
  for (let i = 0; i < 10; i++) {
    await Promise.resolve();
    await jest.advanceTimersByTimeAsync(0);
  }
};

describe('CompanionSessionController Acceptance Tests', () => {
  let mockVision: jest.Mocked<VisionAdapter>;
  let mockSpeech: jest.Mocked<SpeechAdapter>;
  let controller: CompanionSessionController;

  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();

    mockVision = {
      captureFrame: jest.fn().mockResolvedValue({
        filePath: '/tmp/test_capture.jpg',
        base64: 'data:image/jpeg;base64,mockbase64',
        width: 512,
        height: 384,
      }),
      generateDescription: jest
        .fn()
        .mockResolvedValue('A yellow coffee mug on a desk.'),
      abortGeneration: jest.fn().mockResolvedValue(undefined),
    };

    let isSpeakingInternal = false;
    mockSpeech = {
      speak: jest.fn().mockImplementation(() => {
        isSpeakingInternal = true;
        return new Promise<void>(resolve => {
          setTimeout(() => {
            isSpeakingInternal = false;
            resolve();
          }, 1000);
        });
      }),
      stop: jest.fn().mockImplementation(() => {
        isSpeakingInternal = false;
        return Promise.resolve();
      }),
      isSpeaking: jest.fn().mockImplementation(() => isSpeakingInternal),
    };

    controller = new CompanionSessionController({
      visionAdapter: mockVision,
      speechAdapter: mockSpeech,
      defaultCooldownMs: 2000,
      inferenceTimeoutMs: 5000,
    });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  // Acceptance Test 1: Speech still active when nominal timer fires
  it('1. Speech still active when nominal timer fires: no next generation starts', async () => {
    let speechResolve: () => void;
    mockSpeech.speak.mockImplementation(
      () =>
        new Promise<void>(resolve => {
          speechResolve = resolve;
        }),
    );

    mockVision.generateDescription
      .mockResolvedValueOnce('A yellow coffee mug on a desk.')
      .mockResolvedValueOnce('A ceramic pen holder beside the keyboard.');

    await controller.startSession();
    await flushPromises();

    // Controller should have progressed through CAPTURING -> GENERATING -> SPEAKING
    expect(controller.state).toBe('SPEAKING');
    expect(mockVision.captureFrame).toHaveBeenCalledTimes(1);
    expect(mockVision.generateDescription).toHaveBeenCalledTimes(1);

    // Advance by nominal cooldown duration (2000 ms) while speech is still active
    await jest.advanceTimersByTimeAsync(2000);
    await flushPromises();

    // Should NOT have started next turn capture
    expect(controller.state).toBe('SPEAKING');
    expect(mockVision.captureFrame).toHaveBeenCalledTimes(1);
    expect(mockVision.generateDescription).toHaveBeenCalledTimes(1);

    // Now resolve speech
    speechResolve!();
    await flushPromises();

    // Controller should now transition to COOLDOWN
    expect(controller.state).toBe('COOLDOWN');

    // Advance past cooldown (2000 ms)
    await jest.advanceTimersByTimeAsync(2000);
    await flushPromises();

    // Now next capture starts and reaches SPEAKING
    expect(controller.state).toBe('SPEAKING');
    expect(mockVision.captureFrame).toHaveBeenCalledTimes(2);
  });

  // Acceptance Test 2: Pause/End while capture, generation or speech is pending
  it('2. Pause/End while capture, generation or speech is pending: old callbacks cannot restart work', async () => {
    let resolveGen: (val: string) => void;
    mockVision.generateDescription.mockImplementation(
      () =>
        new Promise<string>(resolve => {
          resolveGen = resolve;
        }),
    );

    await controller.startSession();
    await flushPromises();

    expect(controller.state).toBe('GENERATING');

    // Pause while generation is in flight
    await controller.pause();
    expect(controller.state).toBe('PAUSED');
    expect(mockVision.abortGeneration).toHaveBeenCalled();

    // Now resolve stale generation
    resolveGen!('Stale description after pause');
    await flushPromises();

    // State should remain PAUSED, speech should NOT have been called
    expect(controller.state).toBe('PAUSED');
    expect(mockSpeech.speak).not.toHaveBeenCalled();

    // Now test End while in session
    await controller.endSession();
    expect(controller.state).toBe('IDLE');
    expect(controller.transcript).toEqual([]);
  });

  // Acceptance Test 3: Backgrounding: capture/playback stop, foregrounding does not resume automatically
  it('3. Backgrounding: capture/playback stop; foregrounding does not resume automatically', async () => {
    await controller.startSession();
    await flushPromises();

    expect(controller.state).toBe('SPEAKING');

    // App state changes to background
    await controller.handleAppStateChange('background');

    expect(controller.state).toBe('PAUSED');
    expect(mockSpeech.stop).toHaveBeenCalled();

    // App returns to foreground ('active')
    await controller.handleAppStateChange('active');

    // Must NOT auto-resume; should remain PAUSED until explicit resume
    expect(controller.state).toBe('PAUSED');
    await jest.advanceTimersByTimeAsync(5000);
    expect(controller.state).toBe('PAUSED');

    // Provide a new scene description on resume so it is not suppressed as a duplicate
    mockVision.generateDescription.mockResolvedValueOnce(
      'A blue notebook opened on a table.',
    );

    // Explicit resume
    controller.resume();
    expect(controller.isPaused).toBe(false);
    await flushPromises();
    expect(controller.state).toBe('SPEAKING');
  });

  // Acceptance Test 4: Timeout while native inference is still aborting
  it('4. Timeout while native inference is still aborting: no overlapping retry', async () => {
    let abortResolve: () => void;
    mockVision.abortGeneration.mockImplementation(
      () =>
        new Promise<void>(resolve => {
          abortResolve = resolve;
        }),
    );

    // Make generation hang
    mockVision.generateDescription.mockImplementation(
      () => new Promise<string>(() => {}),
    );

    await controller.startSession();
    await flushPromises();

    expect(controller.state).toBe('GENERATING');

    // Advance past inference timeout (5000 ms)
    await jest.advanceTimersByTimeAsync(5000);
    await flushPromises();

    expect(mockVision.abortGeneration).toHaveBeenCalled();
    // While aborting, capture count should still be 1 (no overlapping retry started)
    expect(mockVision.captureFrame).toHaveBeenCalledTimes(1);

    // Safe error message set
    expect(controller.errorMessage).toContain('Taking longer than usual');

    // Resolve abort
    abortResolve!();
    await flushPromises();
  });

  // Acceptance Test 5: Empty output, inference error and speech error
  it('5. Empty output, inference error and speech error: state recovers without a stuck loop', async () => {
    // 5a. Empty output
    mockVision.generateDescription.mockResolvedValueOnce('   ');
    await controller.startSession();
    await flushPromises();

    // Did not speak empty text
    expect(mockSpeech.speak).not.toHaveBeenCalled();

    // 5b. Inference error
    mockVision.generateDescription.mockRejectedValueOnce(
      new Error('Inference crash'),
    );
    // Advance past empty output recovery (1500 ms)
    await jest.advanceTimersByTimeAsync(1500);
    await flushPromises();
    expect(controller.errorMessage).toBe('Inference crash');

    // 5c. Speech error
    mockVision.generateDescription.mockResolvedValueOnce('Valid text');
    mockSpeech.speak.mockRejectedValueOnce(new Error('Audio device busy'));
    // Advance past error cooldown (3000 ms)
    await jest.advanceTimersByTimeAsync(3000);
    await flushPromises();

    // Still successfully transitions to COOLDOWN instead of being stuck
    expect(controller.state).toBe('COOLDOWN');
  });

  // Acceptance Test 6: Muting/unmuting and duplicate response suppression
  it('6. Muting/unmuting and duplicate response suppression', async () => {
    mockVision.generateDescription
      .mockResolvedValueOnce('A green apple on the counter.')
      .mockResolvedValueOnce('A green apple on the counter.'); // exact duplicate

    await controller.startSession();
    await flushPromises(); // Turn 1 generation
    expect(mockSpeech.speak).toHaveBeenCalledWith(
      'A green apple on the counter.',
    );

    // Complete speech for Turn 1 (1000 ms)
    await jest.advanceTimersByTimeAsync(1000);
    await flushPromises();
    expect(controller.state).toBe('COOLDOWN');

    // Wait cooldown for Turn 2 (2000 ms)
    await jest.advanceTimersByTimeAsync(2000);
    await flushPromises();

    // Turn 2 was generated but duplicate -> should NOT be spoken and not duplicated in transcript
    expect(mockSpeech.speak).toHaveBeenCalledTimes(1);
    expect(controller.transcript.length).toBe(1);
    expect(controller.state).toBe('COOLDOWN');

    // Now test Mute:
    controller.setMuted(true);
    mockVision.generateDescription.mockResolvedValueOnce(
      'A new view of a book.',
    );
    await jest.advanceTimersByTimeAsync(2000);
    await flushPromises();

    // Transcript updated, but speech was muted
    expect(controller.transcript.length).toBe(2);
    expect(mockSpeech.speak).toHaveBeenCalledTimes(1);

    // Unmuting must NOT replay old comments
    controller.setMuted(false);
    expect(mockSpeech.speak).toHaveBeenCalledTimes(1);
  });

  // Acceptance Test 7: Temporary-file cleanup on success, failure and cancellation
  it('7. Temporary-file cleanup on success, failure and cancellation', async () => {
    const deleteSpy = imageResizeModule.deleteTemporaryFile as jest.Mock;

    // 7a. Normal turn completion cleans up
    await controller.startSession();
    await flushPromises();
    expect(deleteSpy).toHaveBeenCalledWith('/tmp/test_capture.jpg');

    deleteSpy.mockClear();

    // 7b. Turn with error cleans up
    mockVision.generateDescription.mockRejectedValueOnce(
      new Error('Decode error'),
    );
    await jest.advanceTimersByTimeAsync(1000 + 2000); // Complete turn 1 speech and cooldown
    await flushPromises();
    expect(deleteSpy).toHaveBeenCalled();

    deleteSpy.mockClear();

    // 7c. Pause cleans up
    mockVision.generateDescription.mockImplementation(
      () => new Promise(() => {}),
    );
    await jest.advanceTimersByTimeAsync(3000); // Start next turn
    await flushPromises();
    await controller.pause();
    expect(deleteSpy).toHaveBeenCalled();
  });
});

describe('Independent delayed teardown checks', () => {
  const deferred = () => {
    let resolve!: (value?: any) => void;
    const promise = new Promise<any>(r => {
      resolve = r;
    });
    return {promise, resolve};
  };

  function setup() {
    const vision = {
      captureFrame: jest.fn().mockResolvedValue({
        filePath: '/tmp/frame.jpg',
        base64: 'image',
        width: 512,
        height: 384,
      }),
      generateDescription: jest
        .fn()
        .mockImplementation(() => new Promise<string>(() => {})),
      abortGeneration: jest.fn().mockResolvedValue(undefined),
    };
    const speech = {
      speak: jest.fn().mockResolvedValue(undefined),
      stop: jest.fn().mockResolvedValue(undefined),
      isSpeaking: jest.fn().mockReturnValue(false),
    };
    const c = new CompanionSessionController({
      visionAdapter: vision,
      speechAdapter: speech,
      inferenceTimeoutMs: 5000,
      defaultCooldownMs: 2000,
    });
    return {vision, speech, c};
  }

  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('does not start a new capture until previous speech teardown settles', async () => {
    const {vision, speech, c} = setup();
    const stopping = deferred();
    speech.stop.mockImplementationOnce(() => stopping.promise);
    c.startSession();
    await flushPromises();
    expect(vision.captureFrame).not.toHaveBeenCalled();
    stopping.resolve();
    await flushPromises();
    expect(vision.captureFrame).toHaveBeenCalledTimes(1);
  });

  it('resumes after a pending pause abort settles instead of remaining READY forever', async () => {
    const {vision, c} = setup();
    await c.startSession();
    await flushPromises();
    const aborting = deferred();
    vision.abortGeneration.mockImplementationOnce(() => aborting.promise);
    const pausing = c.pause();
    await flushPromises();
    c.resume();
    await flushPromises();
    expect(vision.captureFrame).toHaveBeenCalledTimes(1);
    aborting.resolve();
    await pausing;
    await flushPromises();
    await jest.advanceTimersByTimeAsync(1000);
    await flushPromises();
    expect(vision.captureFrame).toHaveBeenCalledTimes(2);
  });

  it('a timed-out turn cannot change IDLE after End while its abort was pending', async () => {
    const {vision, c} = setup();
    await c.startSession();
    await flushPromises();
    const aborting = deferred();
    vision.abortGeneration.mockImplementationOnce(() => aborting.promise);
    await jest.advanceTimersByTimeAsync(5000);
    await flushPromises();
    await c.endSession();
    expect(c.state).toBe('IDLE');
    aborting.resolve();
    await flushPromises();
    expect(c.state).toBe('IDLE');
  });
});

describe('Second review pending start and speech stop regressions', () => {
  const deferred = () => {
    let resolve!: () => void;
    const promise = new Promise<void>(r => {
      resolve = r;
    });
    return {promise, resolve};
  };

  function setup() {
    const vision = {
      captureFrame: jest.fn().mockResolvedValue({
        filePath: '/tmp/f.jpg',
        base64: 'b64',
        width: 512,
        height: 384,
      }),
      generateDescription: jest
        .fn()
        .mockImplementation(() => new Promise<string>(() => {})),
      abortGeneration: jest.fn().mockResolvedValue(undefined),
    };
    const speech = {
      speak: jest.fn().mockResolvedValue(undefined),
      stop: jest.fn().mockResolvedValue(undefined),
      isSpeaking: jest.fn().mockReturnValue(false),
    };
    return {
      vision,
      speech,
      c: new CompanionSessionController({
        visionAdapter: vision,
        speechAdapter: speech,
      }),
    };
  }

  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('End cancels a pending start before delayed speech stop settles', async () => {
    const {c, vision, speech} = setup();
    const stopping = deferred();
    speech.stop.mockImplementationOnce(() => stopping.promise);
    const starting = c.startSession();
    await flushPromises();
    await c.endSession();
    stopping.resolve();
    await starting;
    await flushPromises();
    expect(c.state).toBe('IDLE');
    expect(vision.captureFrame).not.toHaveBeenCalled();
  });

  it('Resume waits for pause speech stop before capturing another frame', async () => {
    const {c, vision, speech} = setup();
    await c.startSession();
    await flushPromises();
    const stopping = deferred();
    speech.stop.mockImplementationOnce(() => stopping.promise);
    const pausing = c.pause();
    await flushPromises();
    c.resume();
    await flushPromises();
    expect(vision.captureFrame).toHaveBeenCalledTimes(1);
    stopping.resolve();
    await pausing;
    await flushPromises();
  });

  it('Backgrounding during pending start initializes as PAUSED without capturing frames', async () => {
    const {c, vision, speech} = setup();
    const stopping = deferred();
    speech.stop.mockImplementationOnce(() => stopping.promise);
    const starting = c.startSession();
    await flushPromises();

    // App state changes to background while start is awaiting speech stop
    await c.handleAppStateChange('background');
    stopping.resolve();
    await starting;
    await flushPromises();

    // Session must initialize into PAUSED state without capturing
    expect(c.state).toBe('PAUSED');
    expect(c.isPaused).toBe(true);
    expect(vision.captureFrame).not.toHaveBeenCalled();

    // Foregrounding must NOT auto-resume
    await c.handleAppStateChange('active');
    await flushPromises();
    expect(c.state).toBe('PAUSED');
    expect(vision.captureFrame).not.toHaveBeenCalled();

    // Explicit resume starts capture
    c.resume();
    await flushPromises();
    expect(vision.captureFrame).toHaveBeenCalledTimes(1);
  });

  it('Concurrent starts: earlier start is superseded and does not double-capture', async () => {
    const {c, vision, speech} = setup();
    const stopping1 = deferred();
    speech.stop.mockImplementationOnce(() => stopping1.promise);

    // Call startSession twice in rapid succession
    const start1 = c.startSession();
    await flushPromises();
    const start2 = c.startSession();
    await flushPromises();

    stopping1.resolve();
    await start1;
    await start2;
    await flushPromises();

    // Exactly one capture initiated by the second start
    expect(vision.captureFrame).toHaveBeenCalledTimes(1);
    expect(c.isActive).toBe(true);
  });

  it('Unmount during pending start leaves controller in IDLE with 0 captures', async () => {
    const {c, vision, speech} = setup();
    const stopping = deferred();
    speech.stop.mockImplementationOnce(() => stopping.promise);

    const starting = c.startSession();
    await flushPromises();

    // Component unmount effect calls endSession()
    await c.endSession();
    stopping.resolve();
    await starting;
    await flushPromises();

    expect(c.state).toBe('IDLE');
    expect(c.isActive).toBe(false);
    expect(vision.captureFrame).not.toHaveBeenCalled();
  });

  it('records turn configuration snapshot in transcript items', async () => {
    const {vision, speech} = setup();
    vision.generateDescription.mockResolvedValue(
      'A lovely plant on the windowsill.',
    );
    const currentConfig = {
      modelId: 'standard',
      personalityId: 'calm',
      promptVersion: '1.0',
      focus: undefined,
      completionSettings: {n_predict: 64, temperature: 0.2},
    };

    const c = new CompanionSessionController({
      visionAdapter: vision,
      speechAdapter: speech,
      defaultCooldownMs: 2000,
      inferenceTimeoutMs: 5000,
      getConfigurationSnapshot: () => currentConfig,
    });

    await c.startSession();
    await flushPromises();

    expect(c.transcript).toHaveLength(1);
    expect(c.transcript[0].personality).toBe('calm');
    expect(c.transcript[0].modelId).toBe('standard');
  });

  it('snapshot isolation: pause immediately invalidates turn and late generation callback cannot play', async () => {
    const {c, vision, speech} = setup();
    let resolveGen: (text: string) => void;
    vision.generateDescription.mockImplementation(
      () =>
        new Promise<string>(resolve => {
          resolveGen = resolve;
        }),
    );

    await c.startSession();
    await flushPromises();

    expect(c.state).toBe('GENERATING');

    // User pauses (e.g. opens settings sheet)
    await c.pause();
    expect(c.state).toBe('PAUSED');

    // Late generation settles from old turn
    resolveGen!('Late text that should be ignored');
    await flushPromises();

    // Must not have transitioned to SPEAKING or updated transcript
    expect(c.state).toBe('PAUSED');
    expect(c.transcript).toHaveLength(0);
    expect(speech.speak).not.toHaveBeenCalled();
  });
});
