import {makeAutoObservable, runInAction} from 'mobx';
import {deleteTemporaryFile} from '../utils/imageResize';

export type SessionState =
  | 'IDLE'
  | 'INITIALIZING'
  | 'READY'
  | 'CAPTURING'
  | 'GENERATING'
  | 'SPEAKING'
  | 'COOLDOWN'
  | 'PAUSED'
  | 'ERROR';

export interface TranscriptItem {
  id: string;
  text: string;
  timestamp: number;
}

export interface TurnTimings {
  captureMs?: number;
  generationMs?: number;
  speechMs?: number;
  totalTurnMs?: number;
  inputWidth?: number;
  inputHeight?: number;
}

export interface VisionAdapter {
  captureFrame(): Promise<{
    filePath: string;
    base64: string;
    width: number;
    height: number;
  }>;
  generateDescription(
    base64Image: string,
    onToken?: (token: string) => void,
    signal?: {aborted: boolean},
  ): Promise<string>;
  abortGeneration(): Promise<void> | void;
}

export interface SpeechAdapter {
  speak(text: string): Promise<void>;
  stop(): Promise<void>;
  isSpeaking?(): boolean;
}

export interface CompanionControllerOptions {
  visionAdapter: VisionAdapter;
  speechAdapter: SpeechAdapter;
  defaultCooldownMs?: number;
  inferenceTimeoutMs?: number;
}

/**
 * Normalizes text for exact repetition suppression.
 */
export function normalizeDescription(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\w\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Serial state machine orchestrator for Companion Preview.
 * Enforces:
 * READY -> CAPTURING -> GENERATING -> SPEAKING -> COOLDOWN -> CAPTURING
 */
export class CompanionSessionController {
  state: SessionState = 'IDLE';
  currentDescription: string = '';
  lastSpokenDescription: string = '';
  lastNormalizedDescription: string = '';
  errorMessage: string | null = null;
  isMuted: boolean = false;
  isPaused: boolean = false;
  cooldownDurationMs: number = 3000;
  inferenceTimeoutMs: number = 30000;

  turnCount: number = 0;
  transcript: TranscriptItem[] = [];
  lastTimings: TurnTimings = {};

  private visionAdapter: VisionAdapter;
  private speechAdapter: SpeechAdapter;

  private sessionToken: string | null = null;
  private currentTurnToken: string | null = null;
  private cooldownTimer: any = null;
  private timeoutTimer: any = null;
  private isAbortingInference: boolean = false;
  private activeTempFilePath: string | null = null;

  constructor(options: CompanionControllerOptions) {
    this.visionAdapter = options.visionAdapter;
    this.speechAdapter = options.speechAdapter;
    if (options.defaultCooldownMs !== undefined) {
      this.cooldownDurationMs = options.defaultCooldownMs;
    }
    if (options.inferenceTimeoutMs !== undefined) {
      this.inferenceTimeoutMs = options.inferenceTimeoutMs;
    }
    makeAutoObservable(this, {}, {autoBind: true});
  }

  get isActive(): boolean {
    return this.state !== 'IDLE' && this.sessionToken !== null;
  }

  get isBusy(): boolean {
    return (
      this.state === 'CAPTURING' ||
      this.state === 'GENERATING' ||
      this.state === 'SPEAKING'
    );
  }

  setCooldownDuration(ms: number) {
    this.cooldownDurationMs = Math.max(500, ms);
  }

  setMuted(muted: boolean) {
    if (this.isMuted === muted) {
      return;
    }
    this.isMuted = muted;
    // If currently speaking and muted, immediately stop playback and advance to cooldown
    if (muted && this.state === 'SPEAKING') {
      this.speechAdapter.stop().catch(() => {});
      this.transitionToCooldown();
    }
  }

  toggleMute() {
    this.setMuted(!this.isMuted);
  }

  /**
   * Starts a new session.
   */
  async startSession() {
    this.endSession();

    const token = `session-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    runInAction(() => {
      this.sessionToken = token;
      this.state = 'READY';
      this.currentDescription = '';
      this.lastSpokenDescription = '';
      this.lastNormalizedDescription = '';
      this.errorMessage = null;
      this.isPaused = false;
      this.turnCount = 0;
      this.transcript = [];
      this.lastTimings = {};
    });

    // Schedule the first turn
    this.scheduleNextTurn(0);
  }

  /**
   * Pauses the active session (halts capture, inference, speech).
   */
  async pause() {
    if (!this.isActive || this.isPaused) {
      return;
    }

    runInAction(() => {
      this.isPaused = true;
      this.state = 'PAUSED';
      this.currentTurnToken = null; // Invalidate current turn callbacks
    });

    this.clearTimers();

    // Clean up any in-flight temporary file
    if (this.activeTempFilePath) {
      const p = this.activeTempFilePath;
      this.activeTempFilePath = null;
      deleteTemporaryFile(p).catch(() => {});
    }

    // Stop speech immediately
    try {
      await this.speechAdapter.stop();
    } catch (err) {
      console.warn('[CompanionController] Speech stop failed on pause:', err);
    }

    // Abort native generation
    await this.abortNativeGeneration();
  }

  /**
   * Resumes the paused session. Explicit user action.
   */
  resume() {
    if (!this.isActive || !this.isPaused) {
      return;
    }

    runInAction(() => {
      this.isPaused = false;
      this.state = 'READY';
      this.errorMessage = null;
    });

    // Immediately trigger a fresh capture
    this.scheduleNextTurn(0);
  }

  /**
   * Ends the session, invalidates all tokens, stops audio/inference, clears transcript.
   */
  async endSession() {
    this.clearTimers();

    runInAction(() => {
      this.sessionToken = null;
      this.currentTurnToken = null;
      this.state = 'IDLE';
      this.isPaused = false;
      this.currentDescription = '';
      this.transcript = []; // In-memory transcript cleared on End per brief
      this.errorMessage = null;
    });

    if (this.activeTempFilePath) {
      const p = this.activeTempFilePath;
      this.activeTempFilePath = null;
      deleteTemporaryFile(p).catch(() => {});
    }

    try {
      await this.speechAdapter.stop();
    } catch {}

    await this.abortNativeGeneration();
  }

  /**
   * Handles OS app state change (e.g. backgrounding).
   * Backgrounding halts capture/playback; foregrounding does NOT auto-resume.
   */
  async handleAppStateChange(nextAppState: string) {
    if (nextAppState !== 'active') {
      if (this.isActive && !this.isPaused) {
        await this.pause();
      }
    }
  }

  /**
   * Clears the in-memory transcript during an active session.
   */
  clearTranscript() {
    runInAction(() => {
      this.transcript = [];
    });
  }

  /**
   * Internal scheduler for turns.
   */
  private scheduleNextTurn(delayMs: number) {
    this.clearTimers();
    if (!this.isActive || this.isPaused) {
      return;
    }

    if (delayMs <= 0) {
      this.executeTurn();
    } else {
      this.cooldownTimer = setTimeout(() => {
        this.cooldownTimer = null;
        this.executeTurn();
      }, delayMs);
    }
  }

  /**
   * Executes a single turn:
   * CAPTURING -> GENERATING -> SPEAKING -> COOLDOWN
   */
  private async executeTurn() {
    if (!this.isActive || this.isPaused || this.isAbortingInference) {
      return;
    }

    // Guard: Do not start if already busy
    if (this.isBusy && this.state !== 'READY') {
      return;
    }

    // Verify speech adapter is not still active
    if (this.speechAdapter.isSpeaking && this.speechAdapter.isSpeaking()) {
      return;
    }

    const sessionAtStart = this.sessionToken;
    const turnToken = `turn-${sessionAtStart}-${++this.turnCount}`;
    this.currentTurnToken = turnToken;

    const timings: TurnTimings = {};
    const turnStartTime = Date.now();

    try {
      // 1. CAPTURING STATE
      runInAction(() => {
        this.state = 'CAPTURING';
        this.errorMessage = null;
      });

      const captureStart = Date.now();
      const frame = await this.visionAdapter.captureFrame();
      timings.captureMs = Date.now() - captureStart;
      timings.inputWidth = frame.width;
      timings.inputHeight = frame.height;

      // Check if cancelled/paused during capture
      if (!this.isCurrentTurn(sessionAtStart, turnToken)) {
        if (frame.filePath) {
          deleteTemporaryFile(frame.filePath).catch(() => {});
        }
        return;
      }

      this.activeTempFilePath = frame.filePath;

      // 2. GENERATING STATE
      runInAction(() => {
        this.state = 'GENERATING';
        this.currentDescription = '';
      });

      const generationStart = Date.now();
      let aborted = false;

      // Setup timeout for inference
      this.timeoutTimer = setTimeout(async () => {
        if (this.isCurrentTurn(sessionAtStart, turnToken)) {
          aborted = true;
          await this.abortNativeGeneration();
          runInAction(() => {
            this.errorMessage = 'Taking longer than usual. Please retry.';
            this.transitionToReadyOrCooldown(2000);
          });
        }
      }, this.inferenceTimeoutMs);

      let generatedText = '';
      try {
        generatedText = await this.visionAdapter.generateDescription(
          frame.base64,
          (token: string) => {
            if (this.isCurrentTurn(sessionAtStart, turnToken)) {
              runInAction(() => {
                this.currentDescription += token;
              });
            }
          },
          {
            get aborted() {
              return aborted;
            },
          },
        );
      } finally {
        if (this.timeoutTimer) {
          clearTimeout(this.timeoutTimer);
          this.timeoutTimer = null;
        }
      }

      timings.generationMs = Date.now() - generationStart;

      // Clean up capture temp file immediately after generation
      if (this.activeTempFilePath) {
        const p = this.activeTempFilePath;
        this.activeTempFilePath = null;
        deleteTemporaryFile(p).catch(() => {});
      }

      if (!this.isCurrentTurn(sessionAtStart, turnToken) || aborted) {
        return;
      }

      const trimmedText = generatedText.trim();
      if (!trimmedText) {
        // Empty output: recover safely without stuck loop
        this.transitionToReadyOrCooldown(1500);
        return;
      }

      // Check for duplicate response
      const normalized = normalizeDescription(trimmedText);
      const isDuplicate = normalized === this.lastNormalizedDescription;

      if (isDuplicate) {
        // Suppress exact duplicate description: do not record again, do not speak
        this.transitionToCooldown();
        return;
      }

      runInAction(() => {
        this.currentDescription = trimmedText;
        this.lastSpokenDescription = trimmedText;
        this.lastNormalizedDescription = normalized;
        // Record in session transcript
        this.transcript.push({
          id: `obs-${Date.now()}`,
          text: trimmedText,
          timestamp: Date.now(),
        });
      });

      // If muted, do not speak
      if (this.isMuted) {
        this.transitionToCooldown();
        return;
      }

      // 3. SPEAKING STATE
      runInAction(() => {
        this.state = 'SPEAKING';
      });

      const speechStart = Date.now();
      try {
        await this.speechAdapter.speak(trimmedText);
      } catch (speechErr) {
        console.warn('[CompanionController] Speech failed:', speechErr);
        // Speech failure recovers safely without stuck loop
      }
      timings.speechMs = Date.now() - speechStart;

      if (!this.isCurrentTurn(sessionAtStart, turnToken)) {
        return;
      }

      timings.totalTurnMs = Date.now() - turnStartTime;
      runInAction(() => {
        this.lastTimings = timings;
      });

      // 4. COOLDOWN STATE
      this.transitionToCooldown();
    } catch (error: any) {
      console.error('[CompanionController] Turn execution error:', error);
      if (this.activeTempFilePath) {
        const p = this.activeTempFilePath;
        this.activeTempFilePath = null;
        deleteTemporaryFile(p).catch(() => {});
      }

      if (this.isCurrentTurn(sessionAtStart, turnToken)) {
        runInAction(() => {
          this.errorMessage = error?.message || 'Observation error';
        });
        // Recover safely without infinite stuck loop
        this.transitionToReadyOrCooldown(3000);
      }
    }
  }

  private transitionToCooldown() {
    runInAction(() => {
      this.state = 'COOLDOWN';
    });
    this.scheduleNextTurn(this.cooldownDurationMs);
  }

  private transitionToReadyOrCooldown(delayMs: number) {
    runInAction(() => {
      this.state = 'READY';
    });
    this.scheduleNextTurn(delayMs);
  }

  private isCurrentTurn(
    sessionToken: string | null,
    turnToken: string | null,
  ): boolean {
    return (
      this.isActive &&
      !this.isPaused &&
      this.sessionToken === sessionToken &&
      this.currentTurnToken === turnToken
    );
  }

  private clearTimers() {
    if (this.cooldownTimer) {
      clearTimeout(this.cooldownTimer);
      this.cooldownTimer = null;
    }
    if (this.timeoutTimer) {
      clearTimeout(this.timeoutTimer);
      this.timeoutTimer = null;
    }
  }

  private async abortNativeGeneration() {
    if (this.isAbortingInference) {
      return;
    }
    this.isAbortingInference = true;
    try {
      await this.visionAdapter.abortGeneration();
    } catch (err) {
      console.warn('[CompanionController] Abort generation error:', err);
    } finally {
      this.isAbortingInference = false;
    }
  }
}
