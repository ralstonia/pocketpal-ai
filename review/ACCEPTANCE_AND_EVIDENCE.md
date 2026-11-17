# Companion Preview - Acceptance, Verification & Evidence Report

## Executive Summary
This document provides the formal verification report for the native Android companion prototype built in accordance with the build brief and independent review cycles.
The implementation lives in an isolated checkout at `/Users/ramn/opencoder/builds/companion-preview` on branch `feat/companion-preview`, preserving the original working base application at `/Users/ramn/opencoder/builds/pocketpal-tts`.

All 7 core acceptance criteria from the brief, plus 21 additional regression and qualification tests (total **28/28 passing tests** across 3 test suites), have been verified with automated unit tests, strict TypeScript compilation, ESLint, and a successful standalone ARM64 Android APK build.

---

## 1. Acceptance Criteria & Regression Verification Matrix

| # | Category | Criterion / Scenario | Implementation & Verification | Result |
|---|---|---|---|:---:|
| 1 | Acceptance | **Speech active when nominal timer fires: no next generation starts** | `CompanionSessionController.test.ts` verifies state machine remains in `SPEAKING` and skips turn initiation while speech playback is active. | **PASS** |
| 2 | Acceptance | **Pause/End while turn is pending: old callbacks cannot restart work** | `CompanionSessionController.test.ts` verifies monotonic turn tokens and lifecycle epochs invalidate stale asynchronous callbacks. | **PASS** |
| 3 | Acceptance | **Backgrounding: capture/playback stop; foregrounding does not auto-resume** | `CompanionSessionController.test.ts` verifies AppState background transitions halt playback/inference to `PAUSED`; returning to `active` remains paused until explicit user Resume. | **PASS** |
| 4 | Acceptance | **Timeout while native inference is aborting: no overlapping retry** | `CompanionSessionController.test.ts` verifies timeout triggers abort and enters cooldown without starting an overlapping turn while abort is in-flight. | **PASS** |
| 5 | Acceptance | **Empty output, inference error, and speech error recovery** | `CompanionSessionController.test.ts` verifies empty text, inference rejection, and speech synthesis errors recover safely without infinite loops. | **PASS** |
| 6 | Acceptance | **Muting/unmuting and duplicate response suppression** | `CompanionSessionController.test.ts` verifies muting bypasses speech while updating transcript, and exact consecutive observations are suppressed. | **PASS** |
| 7 | Acceptance | **Temporary-file cleanup on success, failure and cancellation** | `CompanionSessionController.test.ts` verifies `deleteTemporaryFile` is invoked on all paths, ensuring no frame file accumulation. | **PASS** |
| 8 | Delayed Teardown | **Delayed speech-stop during start: zero captures until stop settles** | `CompanionSessionController.test.ts` verifies start awaits prior speech teardown before scheduling turn 1. | **PASS** |
| 9 | Delayed Teardown | **Pause during generation, Resume before deferred abort settles** | `CompanionSessionController.test.ts` verifies `resume()` joins active teardown before scheduling turn 2 rather than stalling. | **PASS** |
| 10 | Delayed Teardown | **Inference timeout abort settled after End: state remains IDLE** | `CompanionSessionController.test.ts` verifies post-await token/epoch checks prevent late callbacks from altering state after End. | **PASS** |
| 11 | Lifecycle Epoch | **End cancels a pending start before delayed speech stop settles** | `CompanionSessionController.test.ts` verifies `endSession()` bumps `lifecycleEpoch`, causing pending `startSession` to safely bail out into `IDLE` with 0 captures. | **PASS** |
| 12 | Lifecycle Epoch | **Resume waits for pause speech stop before capturing another frame** | `CompanionSessionController.test.ts` verifies `resume()` joins synchronous teardown covering both speech stop and native abort, capturing exactly 1 frame. | **PASS** |
| 13 | Lifecycle Epoch | **Backgrounding during pending start: initializes as PAUSED with 0 captures** | `CompanionSessionController.test.ts` verifies background intent is latched during startup; session settles into `PAUSED` without capturing until explicit Resume. | **PASS** |
| 14 | Lifecycle Epoch | **Concurrent starts: earlier start superseded without double-capture** | `CompanionSessionController.test.ts` verifies rapid concurrent `startSession()` calls bump epochs so only the final start initiates capture. | **PASS** |
| 15 | Lifecycle Epoch | **Unmount during pending start leaves controller in IDLE with 0 captures** | `CompanionSessionController.test.ts` verifies component unmount calling `endSession()` cancels in-flight start gracefully. | **PASS** |
| 16 | Adapter & Camera | **Production vision adapter awaits in-flight native generation on abort** | `LiveSessionAdapters.test.ts` verifies `createProductionVisionAdapter.abortGeneration()` retains and awaits the real in-flight generation promise. | **PASS** |
| 17 | Adapter & Camera | **Production vision adapter gates capture on hardware and isCameraReadyRef** | `LiveSessionAdapters.test.ts` verifies capture throws if camera hardware or readiness ref is false, and succeeds when ready without recreating adapter identity. | **PASS** |
| 18 | Adapter & Camera | **Deferred model initialization in background transitions to PAUSED** | `LiveSessionAdapters.test.ts` verifies `determineInitialSessionState('background')` starts session in `PAUSED` with 0 captures. | **PASS** |
| 19 | Voice Selection | **Offline Phonon voices accepted** | `voiceSelection.test.ts` verifies local Phonon neural voices pass eligibility. | **PASS** |
| 20 | Voice Selection | **Network-required voices strictly rejected** | `voiceSelection.test.ts` verifies voices with `requiresNetwork: true` are excluded from offline usage. | **PASS** |
| 21 | Voice Selection | **Offline English system voices accepted** | `voiceSelection.test.ts` verifies installed offline system English voices (`en-US`, `en-GB`) pass eligibility. | **PASS** |
| 22 | Voice Selection | **Offline non-English system voices rejected** | `voiceSelection.test.ts` verifies non-English system voices are rejected for the English companion. | **PASS** |
| 23 | Voice Selection | **Null / undefined voice handling** | `voiceSelection.test.ts` verifies safe rejection of null or undefined voices. | **PASS** |
| 24 | Voice Selection | **Network-first catalogue: skips network voices for offline English** | `voiceSelection.test.ts` verifies network voices ordered first in the catalogue are skipped in favor of installed offline voices. | **PASS** |
| 25 | Voice Selection | **Network-only catalogue: returns null (rejects network speech)** | `voiceSelection.test.ts` verifies catalogue with only network voices returns `null` rather than silently using network TTS. | **PASS** |
| 26 | Voice Selection | **Mixed-language catalogue: prioritizes offline English** | `voiceSelection.test.ts` verifies deterministic regional prioritization (`en-US` > `en-GB` > other English) over other languages and network voices. | **PASS** |
| 27 | Voice Selection | **Empty catalogue returns null** | `voiceSelection.test.ts` verifies clean handling of empty system voice lists. | **PASS** |
| 28 | Voice Selection | **Deterministic tie-breaker by name and identifier** | `voiceSelection.test.ts` verifies stable deterministic voice selection across runs. | **PASS** |

---

## 2. Test Execution Output

```
PASS src/companion/__tests__/voiceSelection.test.ts
PASS src/companion/__tests__/CompanionSessionController.test.ts
PASS src/companion/__tests__/LiveSessionAdapters.test.ts

Test Suites: 3 passed, 3 total
Tests:       28 passed, 28 total
Snapshots:   0 total
Time:        1.45 s
Ran all test suites matching /src\/companion\/__tests__/i.
```

### Static Analysis
- **TypeScript (`yarn tsc --noEmit`):** 100% PASS with 0 errors across entire repository.
- **ESLint (`yarn eslint src/companion App.tsx`):** 100% PASS with 0 errors and 0 warnings.

---

## 3. Standalone Android APK Build & Verification

### Build Metadata & Artifacts
- **Deliverable APK:** `review/Companion-Preview-arm64.apk`
- **Build Output APK:** `android/app/build/outputs/apk/prod/release/app-prod-release.apk`
- **Checksum File:** `review/Companion-Preview-arm64.apk.sha256`
- **File Size:** 187,249,566 bytes (~179 MB)
- **SHA-256 Digest:** `c1d6e3d1f23467ecaca0786644cf3dedecbcd487276af85f3a04e5850ccf287d`
- **Application ID:** `dev.ramn.companion.preview`
- **Application Label:** `Companion Preview`
- **Version Code:** `160`
- **Version Name:** `1.23.0-preview`
- **Target Platform:** Android 17 / API 37 (`compileSdkVersion 37`, `minSdkVersion 24`, `targetSdkVersion 36`)
- **Target ABI:** `arm64-v8a` (64-bit ARM)
- **Signing:** Development debug signed (APK Signature Scheme v2 verified, `CN=Android Debug`)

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
artifact: review/Companion-Preview-arm64.apk (apk)
  ABIs in the artifact: arm64-v8a
  arm64-v8a
    libraries: 12/12 present
    assets: 5/5 present
    extra rnllama libraries: none
    librnllama_v8_2_dotprod_i8mm_hexagon_opencl.so: 7862 .dynsym entries, llama.rn 0.13.0-rc.9
      present  ggml_backend_hexagon_reg
      present  ggml_backend_is_hexagon
    ...
PASS: every declared library, asset and backend symbol is present.
```

---

## 4. Architecture & Implementation Highlights

1. **Synchronous Joinable Teardown (`executeTeardown`):**
   A single, joinable teardown promise covers both audio playback stop and native vision cancellation. `pause()`, `endSession()`, and `resume()` join this teardown, preventing race conditions between audio stopping and frame capture.
2. **Lifecycle Epochs (`lifecycleEpoch`):**
   Monotonically incrementing lifecycle epoch allocated before asynchronous awaits. Any subsequent `endSession()`, `pause()`, or concurrent `startSession()` bumps the epoch, safely invalidating earlier pending operations.
3. **Strict Offline Voice Gating (`voiceSelection.ts`):**
   Voices reporting `requiresNetwork: true` are strictly excluded from offline companion usage. Deterministic ranking selects offline English voices (`en-US` > `en-GB` > general `en`) with tie-breaking by name and identifier. If only network voices are installed, offline readiness is refused with an explicit recovery prompt or text-only fallback.
4. **Stable Camera Adapter & Controller Identity:**
   Production adapters and start gating are encapsulated in `LiveSessionAdapters.ts`. Camera hardware availability and initialization are gated via `isCameraReadyRef` rather than state-driven component recreation, ensuring camera readiness transitions never trigger redundant model context reloads.
5. **Bounded On-Device Generation:**
   Enforced parameters (`n_predict: 64, temperature: 0.2`) keep SmolVLM-500M descriptions concise and suited for speech turn-taking.

---

## 5. Status & Qualification Truthfulness Table

| Layer | Status | Qualification Details |
|---|:---:|---|
| **Functional Prototype** | **IMPLEMENTED & LOCALLY TESTED** | Standalone architecture, serial turn-taking state machine, native 512px downsampler, stable VisionCamera UI, EyeOrb status indicator, settings, transcript sheet, offline voice selection. |
| **Acceptance & Regression Tests** | **PASS (28/28)** | All 7 original acceptance criteria + 21 review regressions verified deterministically with Jest across 3 test suites. |
| **Code Quality & Typing** | **PASS** | Clean `tsc` (0 errors across whole project) and clean `eslint` (0 errors, 0 warnings). |
| **Standalone APK Assembly** | **VERIFIED** | Standalone ARM64 release APK (`dev.ramn.companion.preview`) assembled and verified. SHA-256: `c1d6e3d1f23467ecaca0786644cf3dedecbcd487276af85f3a04e5850ccf287d`. v2 debug signed; all 12 native libraries, 5 assets, and Hexagon DSP/OpenCL symbols present. |
| **Physical Device Verification** | **PASS — NOTE20 ULTRA** | SM-N986B: camera descriptions, user-confirmed audible Phonon speech, Pause/Resume/End, no foreground auto-resume and a fresh session with Airplane mode on, Wi-Fi off and no default network. Connectivity restored. |
| **Privacy, Network & Airplane-Mode Qualification** | **REVIEWABLE PROTOTYPE WITH STRICT OFFLINE GATES** | Companion code exclusively executes local models (SmolVLM-500M and Phonon/offline system voice), strictly filters out `requiresNetwork` voices, and keeps transcript in ephemeral memory. Formal network packet analysis and physical airplane-mode operation remain pending physical device connection. |
| **Inherited Native Content Logging** | **KNOWN UPSTREAM LIMITATION** | The underlying `llama.rn` C++ engine outputs prompt tokens to Android logcat in Release builds. Engine changes are explicitly outside handoff scope; this remains an identified upstream distribution limitation. |

---

## 6. Next Steps for Physical Device Testing
When an Android device (Samsung Galaxy Note 20 Ultra) is connected via USB:
1. Verify device connection with `adb devices -l`.
2. Install APK: `adb install -r review/Companion-Preview-arm64.apk`.
3. Launch: `adb shell am start -n dev.ramn.companion.preview/com.pocketpal.MainActivity`.
4. Perform fresh-install verification:
   - Voice provisioning on clean storage.
   - Camera-to-speech turn-taking with physical objects.
   - Backgrounding during turn capture and playback.
   - Turn-taking under physical Airplane Mode.


## Codex physical-device verification and safe-area correction — 17 November 2026

The first installed APK generated descriptions and audible speech, but controls overlapped Samsung three-button system navigation. Four Companion views now use the existing react-native-safe-area-context SafeAreaView with appropriate top/bottom edges. The native camera preview remains full-screen; interaction controls respect system insets. No model, engine or lifecycle logic changed.

Cached prodRelease assembly succeeded in3m45s. Existing28 tests, TypeScript and focused lint pass. APK signature, declared payload and16KB alignment pass. Installed APK hash was read from the device and matches the current artifact. The prior APK is retained locally as Companion-Preview-before-safe-area-arm64.apk.

On Note20 Ultra SM-N986B: downloaded model assets and Zoey (Phonon31M Offline) survived install-r; camera described the authorized test objects; user confirmed audible output. Pause released the camera (Android active client list empty), Resume reactivated it, and End returned to ready setup. Backgrounding followed by foregrounding stayed Paused. A fresh session with Airplane mode on, Wi-Fi disabled and Active default network:none generated a new eyeglasses description, and the user explicitly confirmed hearing it offline. The original radio settings were restored and an active default network was confirmed afterward. Both original PocketPal packages remain installed; final app screen is ready setup with no camera client.

This demonstrates bounded local functionality, not a privacy audit, general cancellation proof or store qualification. Inherited content logging and privacy wording still need later work. Local device evidence and screenshots are in /Users/ramn/Documents/Codex/2026-11-16/you/outputs/Companion Preview device test.md and companion-device-verification.json; screenshots remain outside Git.
