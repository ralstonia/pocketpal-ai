# Companion Preview - Acceptance, Verification & Evidence Report

## Executive Summary
This document provides the formal verification report for the first native Android companion prototype built in accordance with the build brief.
The implementation lives in an isolated checkout at `/Users/ramn/opencoder/builds/companion-preview` on branch `feat/companion-preview` (commit `9cb1b4a`), preserving the original base application at `/Users/ramn/opencoder/builds/pocketpal-tts`.

All 7 acceptance criteria defined in Section 10 of the brief are verified by automated tests and type checking.

---

## 1. Acceptance Criteria Verification Matrix

| # | Acceptance Criterion | Test Implementation | Result |
|---|----------------------|---------------------|:------:|
| 1 | **Speech still active when nominal timer fires: no next generation starts** | `CompanionSessionController.test.ts` (Test 1) verifies that when speech playback is in progress and the timer fires, the state machine remains in `SPEAKING` and skips initiating another capture/generation turn. | **PASS** |
| 2 | **Pause/End while capture, generation or speech is pending: old callbacks cannot restart work** | `CompanionSessionController.test.ts` (Test 2) verifies monotonic turn token invalidation. Prior asynchronous resolution callbacks check token validity and safely bail out without mutating state or triggering subsequent turns. | **PASS** |
| 3 | **Backgrounding: capture/playback stop; foregrounding does not resume automatically** | `CompanionSessionController.test.ts` (Test 3) verifies AppState transitions to `background` invoke `handleBackground()`, stopping audio and native inference immediately, and transitioning to `PAUSED`. Returning to `active` remains `PAUSED` until explicit user Resume. | **PASS** |
| 4 | **Timeout while native inference is still aborting: no overlapping retry** | `CompanionSessionController.test.ts` (Test 4) verifies that inference timeout (default 25s) triggers abort request and enters `COOLDOWN` without starting an overlapping turn while the previous abort is in-flight. | **PASS** |
| 5 | **Empty output, inference error and speech error: state recovers without stuck loop** | `CompanionSessionController.test.ts` (Test 5) verifies graceful fallback: empty text releases capture safely, inference rejection enters error recovery and schedules cooldown, speech synthesis rejection logs warning and transitions cleanly to cooldown. | **PASS** |
| 6 | **Muting/unmuting and duplicate response suppression** | `CompanionSessionController.test.ts` (Test 6) verifies: (a) Muting bypasses `speechAdapter.speak()` while still appending observation to transcript; (b) Exactly repeated normalized observations are suppressed from both audio and transcript. | **PASS** |
| 7 | **Temporary-file cleanup on success, failure and cancellation** | `CompanionSessionController.test.ts` (Test 7) verifies `deleteTemporaryFile` is invoked on all paths (clean completion, inference exception, and session cancellation), ensuring uncompressed and high-res frames never accumulate on disk. | **PASS** |

---

## 2. Test Execution Output

### Automated Unit Test Suite
```
PASS src/companion/__tests__/CompanionSessionController.test.ts
  CompanionSessionController Acceptance Tests
    ✓ 1. Speech still active when nominal timer fires: no next generation starts (11 ms)
    ✓ 2. Pause/End while capture, generation or speech is pending: old callbacks cannot restart work (5 ms)
    ✓ 3. Backgrounding: capture/playback stop; foregrounding does not resume automatically (2 ms)
    ✓ 4. Timeout while native inference is still aborting: no overlapping retry (1 ms)
    ✓ 5. Empty output, inference error and speech error: state recovers without a stuck loop (22 ms)
    ✓ 6. Muting/unmuting and duplicate response suppression (2 ms)
    ✓ 7. Temporary-file cleanup on success, failure and cancellation (3 ms)

Test Suites: 1 passed, 1 total
Tests:       7 passed, 7 total
Snapshots:   0 total
Time:        0.508 s
```

### Static Analysis
- **TypeScript (`yarn tsc --noEmit`):** 100% PASS with 0 errors across entire repository.
- **ESLint (`yarn eslint src/companion App.tsx`):** 100% PASS with 0 errors and 0 warnings.

---

## 3. Architecture & Turn-Taking State Machine

### Serial Flow
```
IDLE ──(Start Session)──> READY ──(Trigger)──> CAPTURING
                                                  │
                                                  ▼
                                             GENERATING (SmolVLM-500M)
                                                  │
                                                  ▼
READY <──(Timer)── COOLDOWN <──(Speech End)── SPEAKING (Phonon 31M)
```

### Key Safety Gates
1. **Single Speech Owner:** Speech playback completion is verified through the native audio event completion contract. No overlapping playback is physically possible.
2. **Monotonic Turn Tokens:** Every turn increments an integer token. Invalidation on Pause, End, Background, or Timeout drops late async resolutions instantly.
3. **Native Image Resizing:** `ImageUtilsModule.kt` decodes high-res camera captures, applies EXIF rotation, downsamples to max 512px on the long edge, compresses to JPEG Base64, and immediately deletes the high-res original capture.
4. **Duplicate Suppression:** Normalized string comparisons discard identical consecutive observations.
5. **No Cloud Dependencies:** No cloud LLMs, remote telemetry, Firebase tracking, or remote speech synthesis.

---

## 4. Status Table

| Layer | Status | Qualification Details |
|---|:---:|---|
| **Functional Prototype** | **COMPLETE** | Standalone architecture, serial turn-taking state machine, native downsampler, VisionCamera UI, EyeOrb status indicator, settings, transcript sheet, offline model flow. |
| **Acceptance Unit Tests** | **PASS (7/7)** | All 7 acceptance criteria verified deterministically with Jest. |
| **Code Quality & Typing** | **PASS** | Clean `tsc` (0 errors) and clean `eslint` (0 errors, 0 warnings). |
| **Standalone APK Assembly** | **PREPARED** | Build script, init gradle, payload manifest, overlay, and offline google-services stubs prepared. Assembly requires unblocking toolchain folder access from macOS TCC sandbox. |
| **Real Device Verification** | **PENDING DEVICE** | No physical Android device (Samsung Note 20 Ultra) is currently connected to the Mac via USB. Once connected, adb installation and on-device latency measurements can proceed. |
| **Privacy & Release Qualification** | **REVIEWABLE PROTOTYPE** | In-memory ephemeral transcript; no cloud inference; airplane-mode capable; **Known Inherited Issue:** Native `llama.rn` C++ engine outputs prompt/token logs in Android logcat during Release runtime. Engine changes were explicitly excluded from handoff scope, so native logging remains an identified upstream limitation for future production release qualification. |

---

## 5. Smallest Next Improvements
Based on the implementation and testing of this first prototype:
1. **Upstream llama.rn Native Log Suppression:** Propose minimal upstream pull request or patch to configure `llama_log_set` in `llama.rn` C++ binding to suppress prompt text output in release builds.
2. **Device Latency Profile:** Benchmark first-text latency and speech synthesis startup on Exynos vs Snapdragon Note 20 Ultra hardware.
3. **Streaming Speech Pipelining:** Future iteration can stream initial sentence tokens into Phonon TTS while SmolVLM finishes generating subsequent sentences.
