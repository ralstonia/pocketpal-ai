# Companion Preview - Build & Installation Guide

## Application Identity & Metadata
- **Display Name:** Companion Preview
- **Application ID:** `dev.ramn.companion.preview`
- **Target ABI:** `arm64-v8a` (64-bit ARM)
- **Runtime:** `prodRelease` (Hermes bundled, development/debug signed for local review)
- **Source Branch:** `feat/companion-preview`
- **Deliverable APK:** `review/Companion-Preview-arm64.apk`
- **Deliverable APK SHA-256:** `a0e08fe844b9000b5abeda892d3daf6cad0f89c1831ffbae331a39730c6c9b04`
- **Deliverable APK Size:** `187,281,066` bytes (~178.6 MB)
- **Previous APKs Retained:**
  - `review/Companion-Preview-218f6d9-arm64.apk` (SHA-256: `f542a16d0d34904032d372ffea00bd3b4550dee6fe029109d159ba6e991aaa27`)
  - `review/Companion-Preview-4cf6fb6-arm64.apk` (SHA-256: `c1d6e3d1f23467ecaca0786644cf3dedecbcd487276af85f3a04e5850ccf287d`)
- **Original Base Applications:** Preserved unmodified at `/Users/ramn/opencoder/builds/pocketpal-tts`

---

## 1. Toolchain Setup
The build environment is fully bootstrapped in `/Users/ramn/companion-work` to bypass macOS TCC sandbox boundaries and unreadable iCloud placeholders:
- **Java JDK 17:** Eclipse Temurin 17.0.21+9 (`/Users/ramn/.local/share/mise/installs/java/temurin-17.0.21+9`)
- **Android SDK:** `/Users/ramn/companion-work/android-sdk`
  - Platforms: `platforms/android-37.0` (symlinked as `android-37`)
  - Build Tools: `build-tools/37.0.0`
  - CMake: `cmake/3.22.1`
  - NDKs: `ndk/27.3.13750724` and `ndk/28.2.13676358`
  - Command-Line Tools: `cmdline-tools/latest`
- **Hexagon SDK:** Qualcomm Hexagon SDK 6.4.0.2 at `/Users/ramn/companion-work/hexagon-sdk/6.4.0.2`
- **Node.js:** Node v22.22.1 / v22.22.3 (`/Users/ramn/.local/bin/node` / `/Users/ramn/.nvm/versions/node/v22.22.1/bin`)
- **Gradle:** Gradle 9.4.1

---

## 2. Reproducible Build Steps

Run the build script at `/Users/ramn/opencoder/builds/companion-preview/build_companion_android.sh`:

### Step 1: Bundle JavaScript & Assets
```bash
cd /Users/ramn/opencoder/builds/companion-preview
export PATH="/Users/ramn/.local/bin:/Users/ramn/.yarn/bin:$PATH"
./build_companion_android.sh :app:createBundleProdReleaseJsAndAssets
```

### Step 2: Assemble Release APK
```bash
./build_companion_android.sh :app:assembleProdRelease
```

The resulting standalone APK is generated at:
`android/app/build/outputs/apk/prod/release/app-prod-release.apk`
and mirrored to:
`review/Companion-Preview-arm64.apk`

---

## 3. Installation onto Android Device

### Connecting the Device
1. Connect target device (e.g., Samsung Galaxy Note 20 Ultra) via USB.
2. Enable **USB Debugging** in Developer Options.
3. Check connected devices:
   ```bash
   adb devices -l
   ```
   (Accept the RSA authorization prompt on the device screen if prompted).

### Installing the APK (Preserving Downloaded Models via `install -r`)
```bash
adb install -r review/Companion-Preview-arm64.apk
```

### Launching the Companion
Launch from the home screen icon labeled **Companion Preview**, or via adb:
```bash
adb shell am start -n dev.ramn.companion.preview/com.pocketpal.MainActivity
```

---

## 4. Verification Commands

### Automated Test Suite (92/92 PASS across 11 test suites)
```bash
export PATH="/Users/ramn/.local/bin:/Users/ramn/.yarn/bin:$PATH"
cd /Users/ramn/opencoder/builds/companion-preview
yarn jest src/companion/__tests__ --coverage=false
```

### Static Analysis
```bash
# TypeScript verification (0 errors across whole project)
yarn tsc --noEmit

# ESLint verification (0 errors, 0 warnings)
yarn eslint src/companion App.tsx
```

### Native Payload Verification
```bash
node scripts/verify-android-payload.js \
  --apk review/Companion-Preview-arm64.apk \
  --manifest scripts/android-arm64-payload-manifest.json
```

### APK Signature Check
```bash
export JAVA_HOME='/Users/ramn/.local/share/mise/installs/java/temurin-17.0.21+9'
/Users/ramn/companion-work/android-sdk/build-tools/37.0.0/apksigner verify \
  --verbose --print-certs review/Companion-Preview-arm64.apk
```

### Alignment Check
```bash
/Users/ramn/companion-work/android-sdk/build-tools/37.0.0/zipalign -c -v 4 \
  review/Companion-Preview-arm64.apk
```


## Codex device follow-up — 18 November 2026

Independent review accepted the90-test implementation changes, then hardware testing found a startup verification timing bug: previously downloaded files remained unavailable until opening the model sheet. The same missing reactive dependency affected completed downloads. Two production-screen regressions reproduced it; Welcome now rechecks when pair download/settings readiness changes, and the model sheet reacts to in-place pair-download changes. All92 tests, TypeScript and focused lint pass.

An observed long timeout message pushed Settings partly offscreen. The live status pill now shrinks within the toolbar and limits text to two lines while preserving button space. Both local UI fixes assembled successfully; final APK signature, declared payload and16KB alignment pass. The previous52ea9b7 APK is retained locally.

Observed on SM-N986B: old model/Zoey assets survived updates; startup readiness now completes automatically without opening a sheet. Curious selection and focus entry worked; a temporary preset was saved, edited without mutating active focus, persisted across update, applied, deleted, and End cleared session focus. Standard and Alternative both loaded and produced camera descriptions; model switching stayed paused until explicit Resume. User confirmed audible speech but similar-feeling personalities. Sample outputs misidentified objects and one inference exceeded the30s timeout. This is functional smoke evidence, not a controlled quality/latency benchmark or successful personality differentiation. Scene framing changed, so no model ranking is supported.

Final install hash matches current APK; Standard/Calm restored, no test preset remains, app left at ready setup, no active camera clients and original PocketPal packages retained. No radio settings changed; this APK was not re-tested in Airplane mode in this session. Native logging/privacy, full large-text coverage, forced model-failure recovery and stronger personality quality remain separately scoped. The final long-error layout was patched and compiled, without deliberately reinducing the timeout after final install.

Private evidence is in /Users/ramn/Documents/Codex/2026-11-16/you/outputs/Companion personality device test.md. User proposed Lythri/LFM/Gemma variants for the next measured evaluation; these were recorded, not silently added or downloaded.
