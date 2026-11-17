# Companion Preview - Acceptance, Verification & Evidence Report

## Executive Summary
This document provides the formal verification report for the first native Android companion prototype built in accordance with the build brief and subsequent independent review.
The implementation lives in an isolated checkout at `/Users/ramn/opencoder/builds/companion-preview` on branch `feat/companion-preview`, preserving the original base application at `/Users/ramn/opencoder/builds/pocketpal-tts`.

All 7 core acceptance criteria defined in Section 10 of the brief, plus 5 additional behavioral regression criteria identified during independent review (total 12/12 tests), are verified by automated tests, type checking, and successful native ARM64 compilation.

---

## 1. Acceptance Criteria Verification Matrix

| # | Acceptance Criterion | Test Implementation | Result |
|---|----------------------|---------------------|:------:|
| 1 | **Speech still active when nominal timer fires: no next generation starts** | `CompanionSessionController.test.ts` verifies that when speech playback is in progress and the timer fires, the state machine remains in `SPEAKING` and skips initiating another capture/generation turn. | **PASS** |
| 2 | **Pause/End while capture, generation or speech is pending: old callbacks cannot restart work** | `CompanionSessionController.test.ts` verifies monotonic turn token invalidation. Prior asynchronous resolution callbacks check token validity and safely bail out without mutating state or triggering subsequent turns. | **PASS** |
| 3 | **Backgrounding: capture/playback stop; foregrounding does not resume automatically** | `CompanionSessionController.test.ts` verifies AppState transitions to `background` invoke `handleBackground()`, stopping audio and native inference immediately, and transitioning to `PAUSED`. Returning to `active` remains `PAUSED` until explicit user Resume. | **PASS** |
| 4 | **Timeout while native inference is still aborting: no overlapping retry** | `CompanionSessionController.test.ts` verifies that inference timeout (default 25s) triggers abort request and enters `COOLDOWN` without starting an overlapping turn while the previous abort is in-flight. | **PASS** |
| 5 | **Empty output, inference error and speech error: state recovers without stuck loop** | `CompanionSessionController.test.ts` verifies graceful fallback: empty text releases capture safely, inference rejection enters error recovery and schedules cooldown, speech synthesis rejection logs warning and transitions cleanly to cooldown. | **PASS** |
| 6 | **Muting/unmuting and duplicate response suppression** | `CompanionSessionController.test.ts` verifies: (a) Muting bypasses `speechAdapter.speak()` while still appending observation to transcript; (b) Exactly repeated normalized observations are suppressed from both audio and transcript. | **PASS** |
| 7 | **Temporary-file cleanup on success, failure and cancellation** | `CompanionSessionController.test.ts` verifies `deleteTemporaryFile` is invoked on all paths (clean completion, inference exception, and session cancellation), ensuring uncompressed and high-res frames never accumulate on disk. | **PASS** |
| 8 | **Delayed speech-stop during start: serialization prevents stale captures** | `CompanionSessionController.test.ts` verifies that when speech-stop is delayed during `startSession()`, turns are serialized so no capture occurs until the pending stop settles. | **PASS** |
| 9 | **Pause during generation, Resume before deferred abort settles** | `CompanionSessionController.test.ts` verifies that `resume()` joins the in-flight abort before scheduling a turn, properly capturing the new frame rather than stalling in READY. | **PASS** |
| 10 | **Inference timeout abort settled after session End remains IDLE** | `CompanionSessionController.test.ts` verifies that when inference abort settles after `endSession()`, post-await turn identity checks ensure state remains `IDLE` and does not revert to `READY`. | **PASS** |
| 11 | **Deferred model initialization while backgrounded transitions to PAUSED** | `LiveSessionAdapters.test.ts` verifies that if model loading settles while the app is in `background`, `startSession({startPaused: true})` initializes state as `PAUSED` with 0 camera captures until explicit user foreground Resume. | **PASS** |
| 12 | **Production abort adapter awaits native inference completion** | `LiveSessionAdapters.test.ts` verifies that `abortGeneration()` retains and awaits the real in-flight generation promise after signaling `modelStore.abortActiveGeneration()`, preventing overlapping native execution. | **PASS** |

---

## 2. Test Execution Output

### Automated Unit Test Suites
Command: `yarn jest src/companion/__tests__ --coverage=false`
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
    ✓ 8. Delayed speech-stop during start: zero captures until stop settles (2 ms)
    ✓ 9. Pause during generation, Resume before deferred abort settles (3 ms)
    ✓ 10. Inference timeout starts deferred abort, End completes, then abort settles: state remains IDLE (2 ms)

PASS src/companion/__tests__/LiveSessionAdapters.test.ts
  LiveSessionAdapters & Background Latching Regressions
    ✓ production abort adapter awaits in-flight native generation promise (3 ms)
    ✓ deferred model initialization in background transitions to PAUSED without starting captures (2 ms)

Test Suites: 2 passed, 2 total
Tests:       12 passed, 12 total
Snapshots:   0 total
Time:        0.894 s
```

### Static Analysis
- **TypeScript (`yarn tsc --noEmit`):** 100% PASS with 0 errors across entire repository.
- **ESLint (`yarn eslint src/companion App.tsx`):** 100% PASS with 0 errors and 0 warnings.

---

## 3. Standalone Android APK Build & Verification

### Build Metadata & Artifacts
- **APK Path:** `android/app/build/outputs/apk/prod/release/app-prod-release.apk`
- **Review Copy:** `review/Companion-Preview-arm64.apk`
- **Checksum File:** `review/Companion-Preview-arm64.apk.sha256`
- **File Size:** 187,227,994 bytes (~179 MB)
- **SHA-256 Digest:** `197f43dde14060ff24f7945bfdeb0d176dc0dee13babbeee17b9cd2bbdacdc42`
- **Application ID:** `dev.ramn.companion.preview`
- **Application Label:** `Companion Preview`
- **Version Code:** `160`
- **Version Name:** `1.23.0-preview`
- **Target Platform:** Android 17 / API 37 (`compileSdkVersion 37`, `minSdkVersion 24`, `targetSdkVersion 36`)
- **Target ABI:** `arm64-v8a` (64-bit ARM)
- **Gradle Build Time:** 52m 30s (1677 actionable tasks: 1666 executed, 11 up-to-date)

### AAPT2 Dump Badging Verification
```
package: name='dev.ramn.companion.preview' versionCode='160' versionName='1.23.0-preview' platformBuildVersionName='17' platformBuildVersionCode='37' compileSdkVersion='37' compileSdkVersionCodename='17'
minSdkVersion:'24'
targetSdkVersion:'36'
uses-permission: name='android.permission.INTERNET'
uses-permission: name='android.permission.ACCESS_NETWORK_STATE'
uses-permission: name='android.permission.CAMERA'
uses-permission: name='android.permission.RECORD_AUDIO'
uses-permission: name='android.permission.RUN_USER_INITIATED_JOBS'
uses-permission: name='android.permission.POST_NOTIFICATIONS'
uses-permission: name='android.permission.FOREGROUND_SERVICE'
uses-permission: name='android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK'
uses-permission: name='android.permission.READ_EXTERNAL_STORAGE' maxSdkVersion='28'
uses-permission: name='android.permission.WRITE_EXTERNAL_STORAGE' maxSdkVersion='28'
uses-permission: name='android.permission.USE_BIOMETRIC'
uses-permission: name='android.permission.USE_FINGERPRINT'
uses-permission: name='android.permission.WAKE_LOCK'
uses-permission: name='android.permission.VIBRATE'
uses-permission: name='android.permission.RECEIVE_BOOT_COMPLETED'
application-label:'Companion Preview'
```

### Signature Verification (`apksigner verify --verbose --print-certs`)
```
Verifies
Verified using v1 scheme (JAR signing): false
Verified using v2 scheme (APK Signature Scheme v2): true
Verified using v3 scheme (APK Signature Scheme v3): false
Number of signers: 1
V2 Signer: certificate DN: CN=Android Debug, OU=Android, O=Unknown, L=Unknown, ST=Unknown, C=US
V2 Signer: certificate SHA-256 digest: fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c
V2 Signer: key algorithm: RSA, size: 2048
```

### Native Payload Verification (`verify-android-payload.js`)
```
Android payload check
manifest: scripts/android-arm64-payload-manifest.json
artifact: android/app/build/outputs/apk/prod/release/app-prod-release.apk (apk)
  ABIs in the artifact: arm64-v8a
  arm64-v8a
    libraries: 12/12 present
    assets: 5/5 present
    extra rnllama libraries: none
    librnllama_v8_2_dotprod_i8mm_hexagon_opencl.so: 7862 .dynsym entries, llama.rn 0.13.0-rc.9
      present  ggml_backend_hexagon_reg
      present  ggml_backend_is_hexagon
    librnllama.so: 7606 .dynsym entries, llama.rn 0.13.0-rc.9
      present  rnllama_patch_abort_v3
    librnllama_jni.so: 303 .dynsym entries, llama.rn 0.13.0-rc.9
      present  rnllama_jsi_patch_ownership_v3
    librnllama_v8.so: 7666 .dynsym entries, llama.rn 0.13.0-rc.9
      present  rnllama_patch_abort_v3
    librnllama_jni_v8.so: 303 .dynsym entries, llama.rn 0.13.0-rc.9
      present  rnllama_jsi_patch_ownership_v3
    librnllama_v8_2.so: 7665 .dynsym entries, llama.rn 0.13.0-rc.9
      present  rnllama_patch_abort_v3
    librnllama_jni_v8_2.so: 300 .dynsym entries, llama.rn 0.13.0-rc.9
      present  rnllama_jsi_patch_ownership_v3
    librnllama_v8_2_dotprod.so: 7665 .dynsym entries, llama.rn 0.13.0-rc.9
      present  rnllama_patch_abort_v3
    librnllama_jni_v8_2_dotprod.so: 300 .dynsym entries, llama.rn 0.13.0-rc.9
      present  rnllama_jsi_patch_ownership_v3
    librnllama_v8_2_dotprod_i8mm.so: 7665 .dynsym entries, llama.rn 0.13.0-rc.9
      present  rnllama_patch_abort_v3
    librnllama_jni_v8_2_dotprod_i8mm.so: 300 .dynsym entries, llama.rn 0.13.0-rc.9
      present  rnllama_jsi_patch_ownership_v3
    librnllama_v8_2_dotprod_i8mm_hexagon_opencl.so: 7862 .dynsym entries, llama.rn 0.13.0-rc.9
      present  rnllama_patch_abort_v3
    librnllama_jni_v8_2_dotprod_i8mm_hexagon_opencl.so: 301 .dynsym entries, llama.rn 0.13.0-rc.9
      present  rnllama_jsi_patch_ownership_v3

PASS: every declared library, asset and backend symbol is present.
```

---

## 4. Architecture & Turn-Taking State Machine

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

### Key Safety Gates & Implementation Guarantees
1. **Serialized Teardown & Monotonic Turn Tokens:** All start, pause/resume, and timeout cancellations are serialized through a shared, joinable teardown promise (`activeAbortPromise`). Every turn increments an integer token; stale resolution callbacks cannot alter state or schedule subsequent turns.
2. **Production Abort Adapter Awaiting:** `LiveSessionScreen` retains the real in-flight generation promise and awaits it during abort, preventing overlapping native inference leases.
3. **Background Latching & Camera Gate:** AppState changes are latched in refs. If model loading completes while backgrounded, the session initializes as `PAUSED` without capturing frames. VisionCamera is strictly gated on foreground active state, controller run state, and native camera initialization.
4. **Native Image Resizing:** `ImageUtilsModule.kt` decodes camera captures, applies EXIF orientation, resizes to a maximum of 512px on the longest dimension, and outputs compressed JPEG base64 while deleting intermediate uncompressed files. The simulated fallback has been removed; missing native bindings throw actionable errors.
5. **Speech Store & Voice Provisioning:** On mount, `WelcomeScreen` initializes `ttsStore.init()`, automatically selects Phonon 31M or an installed system offline fallback, validates combined model/projector readiness, and bounds generation parameters (`n_predict: 64, temperature: 0.2`).
6. **No Cloud Dependencies:** 100% offline local vision and speech execution. No cloud LLMs, remote telemetry, or Firebase tracking.

---

## 5. Status Table

| Layer | Status | Qualification Details |
|---|:---:|---|
| **Functional Prototype** | **COMPLETE** | Standalone architecture, serial turn-taking state machine, native downsampler, VisionCamera UI, EyeOrb status indicator, settings, transcript sheet, offline model flow. |
| **Acceptance Unit Tests** | **PASS (12/12)** | All 7 original acceptance criteria + 5 independent review regression scenarios verified deterministically with Jest across 2 test suites. |
| **Code Quality & Typing** | **PASS** | Clean `tsc` (0 errors across whole project) and clean `eslint` (0 errors, 0 warnings). |
| **Standalone APK Assembly** | **COMPLETE** | Built development-signed ARM64 release APK (`dev.ramn.companion.preview`). SHA-256 verified, v2 debug signed, and native payload verified (12/12 libraries, 5/5 assets, Hexagon DSP + OpenCL backend symbols). |
| **Real Device Verification** | **PENDING DEVICE** | No physical Android device (Samsung Note 20 Ultra) is currently connected via USB (`adb devices -l` reports no connected devices). Once connected, adb installation and on-device latency measurements can proceed. |
| **Privacy & Release Qualification** | **REVIEWABLE PROTOTYPE** | In-memory ephemeral transcript; no cloud inference; airplane-mode capable; **Known Inherited Issue:** Native `llama.rn` C++ engine outputs prompt/token logs in Android logcat during Release runtime. Engine changes were explicitly excluded from handoff scope, so native logging remains an identified upstream limitation for future production release qualification. |

---

## 6. Smallest Next Improvements
1. **Upstream llama.rn Native Log Suppression:** Propose minimal upstream pull request or patch to configure `llama_log_set` in `llama.rn` C++ binding to suppress prompt text output in release builds.
2. **Device Latency Profile:** Benchmark first-text latency and speech synthesis startup on Exynos vs Snapdragon Note 20 Ultra hardware when device is attached.
3. **Streaming Speech Pipelining:** Future iteration can stream initial sentence tokens into Phonon TTS while SmolVLM finishes generating subsequent sentences.
