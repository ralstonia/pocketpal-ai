#!/usr/bin/env bash
set -euo pipefail

# Auto-detect toolchain location: check /Users/ramn/companion-work first, fallback to /Users/ramn/Documents/Codex/2026-11-16/you/work
if [ -d "/Users/ramn/companion-work/android-sdk" ]; then
  WORK_DIR="/Users/ramn/companion-work"
elif [ -d "/Users/ramn/Documents/Codex/2026-11-16/you/work/android-sdk" ]; then
  WORK_DIR="/Users/ramn/Documents/Codex/2026-11-16/you/work"
else
  WORK_DIR="/Users/ramn/companion-work"
fi

export JAVA_HOME='/Users/ramn/.local/share/mise/installs/java/temurin-17.0.21+9'
export ANDROID_HOME="$WORK_DIR/android-sdk"
export ANDROID_SDK_ROOT="$ANDROID_HOME"
export ANDROID_USER_HOME="$WORK_DIR/android-user"
export GRADLE_USER_HOME="$WORK_DIR/android-gradle"
export HEXAGON_SDK_ROOT="$WORK_DIR/hexagon-sdk/6.4.0.2"
export HEXAGON_TOOLS_ROOT="$HEXAGON_SDK_ROOT/tools/HEXAGON_Tools/19.0.04"
export NODE_OPTIONS='--max-old-space-size=4096'
export CMAKE_BUILD_PARALLEL_LEVEL=2
export PATH="$JAVA_HOME/bin:$ANDROID_HOME/platform-tools:$ANDROID_HOME/build-tools/37.0.0:$ANDROID_HOME/cmake/3.22.1/bin:/Users/ramn/.nvm/versions/node/v22.22.1/bin:$PATH"
export ORG_GRADLE_PROJECT_rnllamaBuildFromSource=true
unset APP_RELEASE_STORE_PASSWORD APP_RELEASE_KEY_PASSWORD
unset E2E_BUILD E2E_SKIP_ONBOARDING PLUS_STORE_GATE

cd /Users/ramn/opencoder/builds/companion-preview
export ORG_GRADLE_PROJECT_rnllamaVariants
ORG_GRADLE_PROJECT_rnllamaVariants=$(node scripts/verify-android-payload.js --manifest scripts/android-arm64-payload-manifest.json --print-variants)

cd android
exec ./gradlew --no-daemon --max-workers=1 --console=plain \
  --init-script /Users/ramn/opencoder/builds/companion-preview/android-companion.init.gradle \
  -PreactNativeArchitectures=arm64-v8a \
  -Pkotlin.compiler.execution.strategy=in-process \
  -Dorg.gradle.parallel=false \
  '-Dorg.gradle.jvmargs=-Xmx2048m -XX:MaxMetaspaceSize=512m' \
  "$@"
