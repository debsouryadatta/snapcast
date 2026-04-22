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
- [ ] Is system audio MVP, P1, or native-helper only?
- [ ] Is Canvas 2D export acceptable for MVP?
- [ ] Do we need `native/macos-capture-helper` before Phase 1?

---

## Capture Pipeline Findings

Record observations here after testing:

- 30-second display capture: succeeded on 2026-04-22, saved to `/Users/debsouryadatta/Library/Application Support/snapcast/phase-0-recordings/2026-04-22T11-20-46-157Z`.
- 5-minute display capture:
- Window capture:
- Area capture:
- Retina display: sample recorded at 3024 x 1964 VP9 from built-in Retina display.
- Multi-monitor:
- QuickTime playback:
- FFmpeg probe: succeeded for `screen.webm`; video stream is VP9, 3024x1964, about 58 fps. FFmpeg reported non-monotonic DTS warnings during null decode, so timestamp stability needs follow-up.

---

## Microphone Findings

- Built-in mic: `mic.webm` saved successfully.
- Bluetooth mic:
- 5-minute drift:
- Permission behavior: microphone capture worked in dev Electron app for the 30-second sample.

---

## System Audio Findings

- Permission behavior:
- All-app audio:
- Mic + system mix:
- Compatibility notes:

---

## Cursor And Input Findings

- Cursor sample quality: cursor polling captured 1661 samples over a 30.9-second recording.
- Click logging: 0 click samples captured in both 30.9-second and 17.9-second automated samples despite Accessibility being trusted. `uiohook-napi` reports hook startup, but click events remain unvalidated and need a follow-up with physical mouse input or alternate native hook path.
- Scroll logging: second sample captured 37 native scroll events, so the hook is receiving at least some global input event types.
- Keyboard logging:
- Hook fallback behavior: first implementation could block recording during hook startup; changed hook startup to best-effort background initialization with cursor polling fallback and explicit Accessibility status display.
- Multi-monitor behavior:

---

## Export Findings

- Synthetic raw-frame pipe: succeeded on 2026-04-22 with `npm run phase0:export-spike -- --duration=5 --width=1280 --height=720 --fps=30`.
- 720p30 synthetic MP4: 5.0-second H.264 output, 150 frames, exported in 0.90 seconds for MP4 encode and 1.84 seconds total including GIF.
- 1080p60:
- 4K30:
- GIF: 5.0-second 960x540/15fps GIF generated successfully from synthetic MP4.
- Peak memory:
- Cancel behavior: not implemented yet.

---

## Exit Gate

- [ ] 60-second exported sample exists.
- [ ] Capture decision documented.
- [ ] Audio decision documented.
- [ ] Export decision documented.
- [ ] Main plan updated if needed.
