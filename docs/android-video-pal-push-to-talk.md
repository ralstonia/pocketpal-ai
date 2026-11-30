# Android Video Pal — push-to-talk visual conversation

## Intent
Turn the existing Android camera view into a lightweight offline conversational
assistant. User questions (spoken or typed) are **separate** from the Pal's
editable system prompt and from its repeating scene-observation prompt.

Source integration:
- This branch is based on `feat/video-pal-speak-aloud-upstream`, retaining
  `VideoPalTtsSession` and its tests.
- Camera: `src/screens/ChatScreen/VideoPalScreen.tsx` and
  `src/components/EmbeddedVideoView/`.
- Whisper capture: existing `useVoiceCapture` + `ASRStore`, no new audio engine.
- Small text-only task context: `src/utils/videoConversation.ts`.

## Implemented slice (requires verification)
1. Android camera overlay has a text question field and press-and-hold microphone.
2. Recording pauses repeated photo sampling; speech goes through existing
   on-device Whisper and is submitted on release. Very short presses while
   permission is being requested are cancelled, not recorded after release.
3. User queries are answered against the next fresh captured camera frame, not
   the old analysis prompt. Six short recent user/assistant turns plus the last
   scene observation provide context for follow-ups.
4. While the microphone is in use, generation is interrupted and TTS stops;
   camera remains visible. Background / close attempts to release resources.
5. A user-initiated answer remains visible for ten seconds before automatic
   camera commentary resumes (unless another question arrives).

## Verification checklist — NOT YET EXECUTED
- On a machine with Android SDK, JDK 17, Node 22, Yarn Classic, and an Android device:
  `git fetch origin && git checkout feat/android-video-pal-push-to-talk`
  `yarn install && yarn lint && yarn typecheck && yarn test`
  `adb devices && yarn android`
- Inspect app signing identity and installed build before attempting an update.
  Do **not** uninstall an existing build or wipe its models/chat data to solve a
  signing mismatch. Preserve the same application ID and signing key if an
  in-place APK update is intended.
- Confirm Whisper tier is downloaded/ready under voice input settings.
- In camera mode, ask: “Are these onions translucent enough?”
  Then: “I'm making biryani.” Then: “Better now?”
  Confirm each turn references the current frame and earlier dialog.
- Test typed fallback, pressing/releasing before permission completes,
  microphone denial, camera switch, rapid taps, no-speech recording, ASR failure,
  interruption of TTS, app background and 5-minute camera run.
- Capture Android screenshot/screen recording, tokens/sec, audio response latency
  and memory on the target device.
- No remote STT/TTS/VLM traffic is introduced by this feature.

## Completion boundary
Do not claim the feature is verified or merge it into `main` before the checks
and device run pass. Fork's `AGENTS.md` requires all three JS quality gates,
at least one device/emulator run, and UI evidence before PR creation.

## Suggested editable Video Pal system prompt
You are a friendly, curious visual companion. Observe what the user shows you,
respond to what they ask, and genuinely try to help. Be brief and natural,
like a thoughtful WhatsApp message. Remember what the user has said. Ask one
useful question when it would improve your answer. Don't narrate every frame.
If a detail is unclear, say what you'd need to see. Don't guess when
uncertainty matters.
