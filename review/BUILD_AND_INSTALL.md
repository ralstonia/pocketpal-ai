# Companion Preview - Build & Installation Guide

## Application Identity & Metadata
- **Display Name:** Companion Preview
- **Application ID:** `dev.ramn.companion.preview`
- **Target ABI:** `arm64-v8a` (64-bit ARM)
- **Runtime:** `prodRelease` (Hermes bundled, development/debug signed for local review)
- **Source Branch:** `feat/companion-preview`
- **Base Commit:** `2134f1f` (`feat/video-pal-tts`)
- **Deliverable APK:** `review/Companion-Preview-arm64.apk`
- **Deliverable APK SHA-256:** `c1d6e3d1f23467ecaca0786644cf3dedecbcd487276af85f3a04e5850ccf287d`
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
- **Hexagon SDK:** Qualcomm Hexagon SDK 6.4.0.2 at `/Users/ramn/companion-work/hexagon-sdk/6.4.0.2` (Verified host input digest: `f56685ec2513933ab6465c44e40e8ce0263bc40751961aa2468da9cbcdfe7409`)
- **Node.js:** Node v22.22.1 (`/Users/ramn/.nvm/versions/node/v22.22.1/bin`)
- **Gradle:** Gradle 9.4.1 (SHA-256 verified)

---

## 2. Reproducible Build Steps

Run the build script at `/Users/ramn/opencoder/builds/companion-preview/build_companion_android.sh`:

### Step 1: Bundle JavaScript & Assets
```bash
cd /Users/ramn/opencoder/builds/companion-preview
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

### Installing the APK
```bash
adb install -r review/Companion-Preview-arm64.apk
```
Or from the build output directly:
```bash
adb install -r android/app/build/outputs/apk/prod/release/app-prod-release.apk
```

### Launching the Companion
Launch from the home screen icon labeled **Companion Preview**, or via adb:
```bash
adb shell am start -n dev.ramn.companion.preview/com.pocketpal.MainActivity
```

---

## 4. Verification Commands

### Automated Test Suite (28/28 PASS)
```bash
PATH="/Users/ramn/.nvm/versions/node/v22.22.1/bin:$PATH"
cd /Users/ramn/opencoder/builds/companion-preview
yarn jest src/companion/__tests__ --coverage=false
```

### Static Analysis
```bash
# TypeScript verification (0 errors)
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
JAVA_HOME='/Users/ramn/.local/share/mise/installs/java/temurin-17.0.21+9' \
/Users/ramn/companion-work/android-sdk/build-tools/37.0.0/apksigner verify \
  --verbose --print-certs review/Companion-Preview-arm64.apk
```


## Codex physical-device verification and safe-area correction — 17 November 2026

The first installed APK generated descriptions and audible speech, but controls overlapped Samsung three-button system navigation. Four Companion views now use the existing react-native-safe-area-context SafeAreaView with appropriate top/bottom edges. The native camera preview remains full-screen; interaction controls respect system insets. No model, engine or lifecycle logic changed.

Cached prodRelease assembly succeeded in3m45s. Existing28 tests, TypeScript and focused lint pass. APK signature, declared payload and16KB alignment pass. Installed APK hash was read from the device and matches the current artifact. The prior APK is retained locally as Companion-Preview-before-safe-area-arm64.apk.

On Note20 Ultra SM-N986B: downloaded model assets and Zoey (Phonon31M Offline) survived install-r; camera described the authorized test objects; user confirmed audible output. Pause released the camera (Android active client list empty), Resume reactivated it, and End returned to ready setup. Backgrounding followed by foregrounding stayed Paused. A fresh session with Airplane mode on, Wi-Fi disabled and Active default network:none generated a new eyeglasses description, and the user explicitly confirmed hearing it offline. The original radio settings were restored and an active default network was confirmed afterward. Both original PocketPal packages remain installed; final app screen is ready setup with no camera client.

This demonstrates bounded local functionality, not a privacy audit, general cancellation proof or store qualification. Inherited content logging and privacy wording still need later work. Local device evidence and screenshots are in /Users/ramn/Documents/Codex/2026-11-16/you/outputs/Companion Preview device test.md and companion-device-verification.json; screenshots remain outside Git.
