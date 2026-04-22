# Snapcast Phase 0 Report

> Technical validation notes for the media feasibility phase.

Created: 2026-04-22

---

## Environment

- [x] macOS version: 26.3.1
- [x] Hardware: Apple M5
- [x] CPU architecture: arm64
- [x] Display setup: Built-in Liquid Retina XDR Display, 3024 x 1964 Retina, main display
- [x] Electron version: 35.7.5
- [x] Chrome version: 134.0.6998.205 from running Electron app
- [x] Electron runtime Node version: 22.16.0
- [x] Local CLI Node version: v24.13.0
- [x] npm version: 11.6.2
- [x] FFmpeg version: 6.0 from `ffmpeg-static`

---

## Decisions To Make

- [ ] Is pure Electron capture acceptable for MVP?
- [x] Is system audio MVP, P1, or native-helper only?
- [x] Is Canvas 2D export acceptable for MVP?
- [ ] Do we need `native/macos-capture-helper` before Phase 1?

---

## Capture Pipeline Findings

Record observations here after testing:

- 30-second display capture: succeeded on 2026-04-22, saved to `/Users/debsouryadatta/Library/Application Support/snapcast/phase-0-recordings/2026-04-22T11-20-46-157Z`.
- 46-second display capture with system audio: succeeded on 2026-04-22, saved to `/Users/debsouryadatta/Library/Application Support/snapcast/projects/phase0-2026-04-22T11-43-51-540Z`.
- 5-minute display capture:
- Window capture:
- Area capture: succeeded on 2026-04-22 as logical crop metadata over display capture, saved to `/Users/debsouryadatta/Library/Application Support/snapcast/projects/phase0-2026-04-22T12-15-45-517Z`; `capture.sourceType = "area"` and crop is `{ x: 212, y: 185, width: 1089, height: 613 }`.
- Retina display: sample recorded at 3024 x 1964 VP9 from built-in Retina display.
- Multi-monitor:
- QuickTime playback:
- FFmpeg probe: succeeded for `screen.webm`; video stream is VP9, 3024x1964. The first 30-second mic sample measured about 58 fps and reported non-monotonic DTS warnings during null decode, so timestamp stability needs follow-up on longer recordings. Project save now probes WebM duration with FFmpeg decode output when the container reports `Duration: N/A`.

---

## Microphone Findings

- Built-in mic: `mic.webm` saved successfully.
- Bluetooth mic:
- 5-minute drift:
- Permission behavior: microphone capture worked in dev Electron app for the 30-second sample.

---

## System Audio Findings

- Permission behavior: Electron 35 loopback capture works in the dev app without an additional visible permission prompt after screen recording permission is granted.
- All-app audio: enabled through `setDisplayMediaRequestHandler({ audio: 'loopback' })`.
- Saved track: the 2026-04-22 sample saved one Opus system-audio track inside `media/screen.webm`; `project.json` records `trackSummary.systemAudio = 1`.
- Mic + system mix:
- Compatibility notes: verified on macOS 26.3.1 / Apple M5 / Electron 35.7.5 only. Older macOS and Intel compatibility still need a table.
- Decision: treat system audio as MVP-capable on the tested modern macOS path, but keep a native-helper contingency until a compatibility matrix and 5-minute drift test pass.

---

## Cursor And Input Findings

- Cursor sample quality: cursor polling captured 1661 samples over a 30.9-second recording.
- Click logging: 0 click samples captured in both 30.9-second and 17.9-second automated samples despite Accessibility being trusted. `uiohook-napi` reports hook startup, but click events remain unvalidated and need a follow-up with physical mouse input or alternate native hook path.
- Scroll logging: second sample captured 37 native scroll events, so the hook is receiving at least some global input event types.
- Keyboard logging: keycode-only logging is wired and captured 6 keydown events in the 46-second system-audio sample.
- Hook fallback behavior: first implementation could block recording during hook startup; changed hook startup to best-effort background initialization with cursor polling fallback and explicit Accessibility status display.
- Multi-monitor behavior:

---

## Export Findings

- Synthetic raw-frame pipe: succeeded on 2026-04-22 with `npm run phase0:export-spike -- --duration=5 --width=1280 --height=720 --fps=30`.
- 720p30 synthetic MP4: 5.0-second H.264 output, 150 frames, exported in 0.90 seconds for MP4 encode and 1.84 seconds total including GIF.
- 1080p30: 60.0-second H.264 output succeeded at `exports/phase0-spike/synthetic-1920x1080-30fps-2026-04-22T12-00-32-978Z.mp4`; 77.95 seconds total, 1.30x realtime, 126.44 MB peak RSS.
- 1080p60:
- 4K30:
- GIF: 15.0-second 960x540/15fps GIF generated at `exports/phase0-spike/synthetic-1280x720-30fps-2026-04-22T12-02-02-149Z.gif`; 16.66 seconds total, 5.43 MB output, 124.13 MB peak RSS.
- Peak memory: measured in the export script; 60-second 1080p30 MP4 peaked at 126.44 MB RSS.
- Cancel behavior: `SIGINT` now kills the active FFmpeg child, removes the in-progress MP4, exits 130, and leaves no export/FFmpeg process running.
- Decision: the MVP export path can use a shared JS/Canvas-style compositor that pipes raw frames into native FFmpeg. Keep WebGL/WebCodecs as later optimizations only if preview/export parity or 1080p60/4K metrics fail.

---

## Exit Gate

- [x] 60-second exported sample exists.
- [ ] Capture decision documented.
- [x] Audio decision documented.
- [x] Export decision documented.
- [ ] Main plan updated if needed.
