# Companion Preview - Build & Installation Guide

## Application Identity & Metadata
- **Display Name:** Companion Preview
- **Application ID:** `dev.ramn.companion.preview`
- **Target ABI:** `arm64-v8a` (64-bit ARM)
- **Runtime:** `prodRelease` (Hermes bundled, development/debug signed for local review)
- **Source Branch:** `feat/companion-preview`
- **Base Commit:** `2134f1f` (`feat/video-pal-tts`)
- **Companion Commit:** `9cb1b4a`

---

## 1. Toolchain Prerequisites
The Android build requires the toolchain previously validated during the base build:
- **Java JDK 17:** Temurin 17.0.21+9 (`/Users/ramn/.local/share/mise/installs/java/temurin-17.0.21+9`)
- **Android SDK:** Platform 37, Build-Tools 37.0.0, CMake 3.22.1, NDK 27.3.13750724, NDK 28.2.13676358
- **Hexagon SDK:** Qualcomm Hexagon SDK 6.4.0.2
- **Node.js:** Node v22.22.1 (`/Users/ramn/.nvm/versions/node/v22.22.1/bin`)

> **macOS TCC Sandbox Note:** On macOS, GUI applications (such as Gemini / Antigravity) cannot access files in `~/Documents` due to macOS TCC privacy boundaries. To allow the build scripts to access the toolchain without permission errors, the toolchain directory should be cloned to `/Users/ramn/companion-work`:
> ```bash
> cp -cR /Users/ramn/Documents/Codex/2026-11-16/you/work /Users/ramn/companion-work
> ```
> (Using `-c` creates instant APFS copy-on-write clones taking 0 extra storage).

---

## 2. Reproducible Build Steps

Run the adapted build script located at `/Users/ramn/opencoder/builds/companion-preview/build_companion_android.sh`:

### Step 1: Bundle JavaScript & Assets
```bash
cd /Users/ramn/opencoder/builds/companion-preview
./build_companion_android.sh :app:createBundleProdReleaseJsAndAssets
```

### Step 2: Assemble Release APK
```bash
./build_companion_android.sh :app:assembleProdRelease
```

The resulting standalone APK will be generated at:
`android/app/build/outputs/apk/prod/release/app-prod-release.apk`

---

## 3. Installation onto Android Device

### Connecting the Device
1. Connect the target device (e.g., Samsung Galaxy Note 20 Ultra) via USB.
2. Enable **USB Debugging** in Android Developer Options.
3. Verify adb sees the device:
   ```bash
   adb devices -l
   ```
   (Accept the USB debugging RSA authorization prompt on the device screen if prompted).

### Installing the APK
```bash
adb install -r android/app/build/outputs/apk/prod/release/app-prod-release.apk
```

### Launching the Companion
Launch the app from the application launcher (icon labeled **Companion Preview**) or start directly via adb:
```bash
adb shell am start -n dev.ramn.companion.preview/com.pocketpalai.MainActivity
```

---

## 4. Verification Commands

### Run TypeScript Verification
```bash
export PATH="/Users/ramn/.nvm/versions/node/v22.22.1/bin:$PATH"
cd /Users/ramn/opencoder/builds/companion-preview
yarn tsc --noEmit
```

### Run Acceptance Test Suite
```bash
yarn jest src/companion/__tests__/CompanionSessionController.test.ts --coverage=false
```

### Run Touched-File Lint
```bash
yarn eslint src/companion App.tsx
```
