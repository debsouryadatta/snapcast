# Snapcast - Screen Studio Inspired Build Plan

> A practical, phased plan for building Snapcast: a macOS-first screen recording
> and editing app that turns raw captures into polished demo videos.

Last reviewed: 2026-04-22

---

## Verdict

The original plan had the right product instinct, but it was too broad to start
from safely. It listed nearly every Screen Studio capability without separating
MVP, parity, technical spikes, and long-term bets. This revision keeps the
Snapcast name, narrows the first release, and makes the risky native media
parts explicit before large UI work begins.

Snapcast should begin as:

- A local-first, macOS-focused recorder/editor.
- Optimized for product demos, tutorials, bug walkthroughs, and social clips.
- Built around one core promise: record normally, then Snapcast automatically
  creates a polished video with zoom, cursor smoothing, background framing, and
  export-ready output.

Do not begin by trying to clone every Screen Studio feature. Begin by nailing
record -> auto-zoom -> beautiful frame -> export.

---

## Research Baseline

The plan was cross-checked against Screen Studio's current public product pages,
guide pages, roadmap, and Electron capture documentation.

Primary references:

- Screen Studio homepage: https://screen.studio/
- Screen Studio guide: https://preview.screen.studio/guide
- Screen Studio roadmap: https://screen.studio/roadmap
- Electron `desktopCapturer` docs: https://www.electronjs.org/docs/latest/api/desktop-capturer

Observed Screen Studio strengths:

- Automatic zoom and manual zoom on the timeline.
- Smooth cursor movement, cursor resizing, cursor hiding, and loopable cursor
  return.
- Backgrounds, spacing, output aspect ratios, shadow, inset, and branding.
- Webcam, microphone, system audio, and iOS device recording.
- Local captions/transcripts.
- MP4/GIF export, copy to clipboard, quick sharing, and shareable links.
- Keyboard shortcut overlays, crop, hide desktop icons, and masking sensitive
  information.
- Roadmap direction: AI voiceover, stronger voice enhancement, multi-clip
  projects, annotations, text slides, enter/exit animations, and videos from
  screenshots.

Snapcast should not blindly copy that entire surface. It should pick the most
valuable workflow and make it excellent.

---

## Naming Decision

Working product name: **Snapcast**

Use Snapcast in the app, docs, code comments, and roadmap for now. Before public
launch, run a real brand and trademark review because the name is already used
by:

- An established open-source multi-room audio project named Snapcast.
- At least one browser extension using "SnapCast" for screen capture.

Recommendation: keep Snapcast as the internal/product name during development,
but add a launch checkpoint:

- Confirm domain availability.
- Search app stores and extension stores.
- Run a basic trademark search in intended markets.
- Decide whether to launch as Snapcast, Snapcast Studio, Snapcast Recorder, or a
  new name.

---

## Product Positioning

Snapcast is not a full non-linear video editor. It is an opinionated screen
recording workflow for people who need polished output quickly.

Target users:

- Developers recording product demos, issue reproductions, and tutorials.
- Founders and marketers creating social/product clips.
- Designers recording UI walkthroughs.
- Support and success teams creating short explainers.

Non-goals for the first release:

- Full Final Cut/Premiere-style editing.
- Cloud collaboration.
- Multi-track timeline editing.
- Live streaming.
- Cross-platform parity.
- AI voiceover or AI-generated videos.

---

## MVP Definition

The MVP is good to go only when a user can:

1. Pick a screen, window, or area.
2. Record screen plus optional microphone.
3. Stop recording and open the project in the editor.
4. See automatically generated zooms from click/cursor events.
5. Preview smoothed cursor movement and zooms.
6. Adjust background, padding, rounded corners, shadow, output aspect ratio, and
   basic cursor size.
7. Trim start/end and cut obvious dead sections.
8. Export a polished MP4 and GIF locally.
9. Reopen the project later without losing edits.

Everything else is post-MVP unless a spike proves it is cheap.

---

## Scope Matrix

| Capability | MVP | P1 | P2 / Later | Notes |
|---|---:|---:|---:|---|
| Display recording | Yes | - | - | Required |
| Window recording | Yes | - | - | Required |
| Area recording | Yes | - | - | Required |
| Microphone recording | Yes | - | - | Required |
| System audio all apps | Yes | - | - | Verified on macOS 26.3.1 / Electron 35; keep compatibility gate |
| System audio selected apps | No | Spike | Yes | Needs native capture/filtering |
| Webcam recording | Basic | Yes | - | MVP can defer overlay editing if needed |
| iPhone/iPad recording | No | No | Yes | Large native/device scope |
| Auto zoom | Yes | - | - | Core differentiator |
| Manual zoom | Basic | Yes | - | MVP: add/delete/drag markers |
| Cursor smoothing | Yes | - | - | Core polish |
| Cursor replacement/high-res cursors | Basic | Yes | - | MVP can use one high-res cursor |
| Background/padding/corners | Yes | - | - | Core polish |
| Shadow/inset | Yes | - | - | Current Screen Studio parity gap in old plan |
| Aspect ratio presets | Yes | - | - | 16:9, 9:16, 1:1 |
| Trim/cut/speed-up | Trim + cut | Yes | - | Speed-up can be P1 if MVP slips |
| Captions/transcripts | No | Yes | - | Local-first later |
| Keyboard shortcut overlay | No | Yes | - | Important for tutorials |
| Mask sensitive data | No | Yes | - | Screen Studio completed feature |
| Hide desktop icons | No | Yes | - | Polish/privacy feature |
| Presets | Basic | Yes | - | MVP: save/load local style presets |
| Shareable links | No | No | Yes | Requires backend/storage/security |
| Copy to clipboard | No | Yes | - | Useful local sharing |
| Multi-clip projects | No | No | Yes | Roadmap-level complexity |
| AI voiceover | No | No | Yes | Screen Studio roadmap item |
| Annotations/text slides | No | No | Yes | Useful but not core v1 |

---

## Technical Direction

Use Electron for the app shell and editor UI, but avoid assuming pure Electron
capture can deliver Screen Studio-level media quality.

Recommended architecture:

```text
Snapcast.app
|
|-- Electron main process
|   |-- window lifecycle
|   |-- permissions orchestration
|   |-- project file IO
|   |-- export process orchestration
|   |-- IPC boundary
|
|-- React renderer
|   |-- recording picker
|   |-- editor
|   |-- timeline
|   |-- preview compositor
|   |-- settings panels
|
|-- Native capture adapter
|   |-- first spike: Electron getDisplayMedia/desktopCapturer
|   |-- target: macOS ScreenCaptureKit helper if quality/audio requires it
|   |-- writes video/audio/event streams with shared timebase
|
|-- Render/export engine
|   |-- shared render graph for preview and export
|   |-- FFmpeg encoding and audio mixing
|   |-- optional WebCodecs/WebGL acceleration later
|
|-- Local project store
    |-- project JSON
    |-- raw media
    |-- generated proxy media
    |-- exported videos
```

Important decision: Electron `desktopCapturer` is acceptable for the prototype
and remains the preferred MVP capture path unless longer recordings or older
macOS compatibility fail. System audio is MVP-capable on the tested modern macOS
path, but the plan must keep an exit path to ScreenCaptureKit/CoreAudio for
older macOS versions, selected-app audio, cursor hiding, or drift/performance
issues.

---

## Tech Stack

| Layer | Choice | Notes |
|---|---|---|
| Desktop shell | Electron + electron-vite | Fast UI iteration and packaging |
| Renderer | React + TypeScript | Editor UI and stateful interactions |
| Styling | Tailwind CSS | Keep components dense and practical |
| State | Zustand | Editor state, timeline state, project state |
| Capture prototype | Electron `desktopCapturer` + `getDisplayMedia` | Use current Electron API style |
| Capture target | ScreenCaptureKit helper | Required if Electron capture is not enough |
| Event capture | `uiohook-napi` initially | Validate signed app permissions and timing |
| Encoding | FFmpeg static binary | MP4/GIF, audio filters, muxing |
| Preview compositor | Canvas 2D first, WebGL later | Same render math as export |
| Timeline waveform | `wavesurfer.js` or custom canvas | Choose after audio pipeline spike |
| Captions later | whisper.cpp or Apple Speech Recognition | Prefer local/offline path |
| Packaging | electron-builder | macOS first |

Do not install both `@ffmpeg/ffmpeg` and native FFmpeg by default. Start with a
bundled native FFmpeg binary. Browser/WASM FFmpeg is useful for some workflows
but is usually slower and harder to integrate with large local video files.

---

## Required Technical Spikes

These must happen before heavy product UI work.

### Spike 1 - Capture Pipeline

Goal: prove that Snapcast can record a selected display/window/area with stable
audio/video sync.

Test cases:

- 30-second display recording at 1080p60.
- 5-minute display recording at 1080p60.
- Window recording on Retina display.
- Area recording on Retina display.
- Multi-monitor recording with non-zero display origin.
- Mic recording and muxed output.

Acceptance criteria:

- No black frames.
- No obvious frame drops.
- Audio drift under 100 ms over 5 minutes.
- Raw recording can be opened by FFmpeg and QuickTime.
- Project metadata contains exact selected source bounds and scale factor.

### Spike 2 - System Audio

Goal: decide if Electron capture is enough or if native ScreenCaptureKit/CoreAudio
is required.

Notes from Electron docs:

- Use `session.defaultSession.setDisplayMediaRequestHandler` and
  `navigator.mediaDevices.getDisplayMedia`, not the old
  `chromeMediaSource`-only pattern as the final approach.
- macOS 14.2+ requires `NSAudioCaptureUsageDescription` for desktop audio
  capture.
- Missing audio permissions can produce a dead audio stream without a clear
  runtime error.
- Older macOS versions have system audio limitations.

Acceptance criteria:

- All-app system audio records on supported macOS versions.
- Mic and system audio can be kept as separate tracks or separate files.
- Missing permission is detected and shown as a clear recovery UI.
- A compatibility table is documented.

Current Phase 0 status:

- All-app system audio was verified on 2026-04-22 using Electron loopback audio.
- The saved system-only sample contains VP9 screen video plus one Opus audio
  track in `media/screen.webm`.
- `project.json` now records `trackSummary.systemAudio = 1` so future samples
  can prove actual audio-track capture without reopening the media file.
- Compatibility, missing-permission UX, and 5-minute drift are still open gates
  before removing the native-helper fallback.

### Spike 3 - Cursor and Click Event Fidelity

Goal: record global cursor movement and clicks with enough accuracy for zoom and
cursor smoothing.

Test cases:

- Fast cursor movement.
- Clicks near window edges.
- Dragging.
- Scroll wheel.
- Multi-monitor transitions.
- Retina and non-Retina displays.

Acceptance criteria:

- Events are timestamped against the recording start time, not wall-clock only.
- Event coordinates map correctly into capture coordinates.
- Event sampling is high enough for smooth interpolation.
- Event hooks clean up correctly after stop.

### Spike 4 - Export Performance

Goal: prove the render/export design is viable before building all editor
panels.

Test cases:

- 60-second 1080p30 export with background, zoom, cursor, and audio.
- 60-second 1080p60 export.
- 60-second 4K30 export.
- 15-second GIF export.

Acceptance criteria:

- 1080p60 export completes in an acceptable multiple of realtime.
- Memory usage stays bounded.
- Export progress is measurable and cancellable.
- Final output visually matches preview.

Current Phase 0 status:

- 60-second 1080p30 synthetic MP4 succeeded on 2026-04-22 in 77.95 seconds
  total, or 1.30x realtime, with 126.44 MB peak RSS.
- 15-second GIF export succeeded from the same raw-frame pipeline in 16.66
  seconds total.
- `SIGINT` cancellation now terminates the active FFmpeg child and exits 130.
- MVP export direction: shared JS/Canvas-style compositor math piping raw frames
  to native FFmpeg. Revisit WebGL/WebCodecs only if preview/export parity,
  1080p60, or 4K metrics fail.

### Spike 5 - Project Persistence

Goal: define the project file format early.

Acceptance criteria:

- Project can be closed and reopened.
- Raw media paths are stable or copied into a project bundle.
- Edits are non-destructive.
- Versioned schema supports migrations.

---

## Project Structure

```text
snapcast/
|-- package.json
|-- electron.vite.config.ts
|-- plans/
|   `-- screen-studio-clone-plan.md
|-- src/
|   |-- main/
|   |   |-- index.ts
|   |   |-- windows/
|   |   |-- ipc/
|   |   |-- capture/
|   |   |-- export/
|   |   |-- projects/
|   |   `-- permissions/
|   |-- preload/
|   |   `-- index.ts
|   |-- renderer/
|   |   |-- main.tsx
|   |   |-- App.tsx
|   |   |-- components/
|   |   |-- editor/
|   |   |-- recorder/
|   |   |-- timeline/
|   |   |-- stores/
|   |   |-- compositor/
|   |   `-- styles/
|   `-- shared/
|       |-- projectSchema.ts
|       |-- timelineTypes.ts
|       |-- renderTypes.ts
|       `-- mediaTypes.ts
|-- native/
|   `-- macos-capture-helper/       # created only if spikes require it
|-- resources/
|   |-- ffmpeg/
|   |-- cursors/
|   |-- wallpapers/
|   `-- presets/
|-- build/
|   |-- entitlements.mac.plist
|   `-- icons/
`-- tests/
    |-- fixtures/
    |-- integration/
    `-- export/
```

---

## Core Data Model

### Project

```ts
interface SnapcastProject {
  schemaVersion: number
  id: string
  name: string
  createdAt: string
  updatedAt: string
  media: ProjectMedia
  timeline: TimelineState
  render: RenderConfig
  exportDefaults: ExportSettings
}
```

### Media

```ts
interface ProjectMedia {
  screenVideoPath: string
  cameraVideoPath?: string
  micAudioPath?: string
  systemAudioPath?: string
  proxyVideoPath?: string
  duration: number
  capture: CaptureMetadata
  events: InputEventLog
}
```

### Capture Metadata

```ts
interface CaptureMetadata {
  sourceType: 'display' | 'window' | 'area'
  sourceId: string
  sourceName: string
  bounds: { x: number; y: number; width: number; height: number }
  scaleFactor: number
  fps: number
  startedAtMonotonicMs: number
}
```

### Input Events

```ts
interface InputEventLog {
  cursor: CursorSample[]
  clicks: ClickSample[]
  scrolls: ScrollSample[]
  keys: KeySample[]
}

interface CursorSample {
  t: number        // seconds from recording start
  globalX: number
  globalY: number
}

interface ClickSample {
  t: number
  globalX: number
  globalY: number
  button: 'left' | 'right' | 'middle'
}
```

### Render Config

```ts
interface RenderConfig {
  canvas: CanvasConfig
  screen: ScreenLayerConfig
  cursor: CursorConfig
  zooms: ZoomSegment[]
  camera?: CameraConfig
  audio: AudioConfig
  captions?: CaptionConfig
  masks: MaskConfig[]
}
```

---

## Coordinate Mapping Rules

This was the largest weakness in the original plan. Auto-zoom cannot simply use
`event.x / videoWidth`.

Every pointer event must be mapped through this chain:

```text
global desktop coordinates
-> selected capture bounds
-> source pixels, adjusted for scaleFactor
-> crop coordinates, if crop is active
-> fitted screen layer inside output canvas
-> current zoom/pan transform
```

Required helper:

```ts
function mapGlobalPointToSource(
  point: { x: number; y: number },
  capture: CaptureMetadata
): { x: number; y: number; normalizedX: number; normalizedY: number } | null
```

Acceptance tests:

- Top-left click in selected area maps near `(0, 0)`.
- Bottom-right click maps near `(1, 1)`.
- Window capture on Retina display maps correctly.
- Secondary monitor with negative or positive origin maps correctly.
- Cropped recordings remap zoom targets after crop.

---

## Render Graph

Preview and export must share the same render math. Avoid one path using CSS
transforms and another path using unrelated FFmpeg expressions.

Render graph order:

1. Clear output canvas.
2. Draw background.
3. Draw shadow/inset frame.
4. Draw screen recording with padding, aspect fit, crop, rounded corners, and
   zoom transform.
5. Draw masks/highlights.
6. Draw camera overlay, if enabled.
7. Draw cursor overlay.
8. Draw keyboard shortcut overlay, if enabled.
9. Draw captions, if enabled.
10. Submit frame to preview or export encoder.

MVP renderer:

- Canvas 2D compositor.
- Same transform functions for preview/export.
- Export uses raw frame pipe to FFmpeg if possible.
- Image sequence fallback only for debugging or very short clips.

Later renderer:

- WebGL compositor for faster scaling, blur, shadows, and masks.
- WebCodecs where available for frame decoding/encoding.

---

## Zoom System

Snapcast's core feature is automatic camera motion over the screen recording.

### MVP Behavior

- Generate a zoom segment from click events.
- Merge click events that are too close together.
- Avoid zooming if the click is already near the current focus point.
- Clamp zoom targets so the recording never pans beyond visible bounds.
- Allow user to delete generated zooms.
- Allow user to add a manual zoom at the playhead.
- Allow user to drag a zoom marker in the timeline.

### Zoom Segment Model

```ts
interface ZoomSegment {
  id: string
  source: 'auto' | 'manual'
  start: number
  focusTime: number
  end: number
  target: { normalizedX: number; normalizedY: number }
  scale: number
  easing: 'standard' | 'instant' | 'smooth'
  disabled?: boolean
}
```

### Generation Rules

Default settings:

- Start transition: 250 ms before click.
- Zoom scale: 1.6x for desktop output, adjusted for vertical/social output.
- Hold: 900 ms.
- Exit transition: 450 ms.
- Minimum distance between zooms: 500 ms.

Add a settings panel later for:

- Zoom strength.
- Transition speed.
- Hold duration.
- Disable automatic zooms.
- Bulk remove generated zooms.

---

## Cursor System

MVP cursor features:

- Cursor position smoothing.
- Cursor size adjustment.
- Hide cursor when idle.
- Loop cursor position near end.
- One high-quality default cursor asset.

P1 cursor features:

- Multiple cursor styles.
- Click animations.
- Cursor spotlight.
- Force pointer cursor.
- Hide cursor in specific sections.
- Mouse click sound.

Implementation notes:

- Do not rely on the captured OS cursor being usable in final output.
- Prefer rendering Snapcast's own cursor overlay from event logs.
- If possible, hide the captured system cursor only after a native spike proves
  it is safe and reversible.
- If the OS cursor cannot be hidden in MVP, provide a fallback crop/export mode
  and document the limitation.

---

## Recording UX

### MVP Flow

```text
Launch Snapcast
-> Recording picker opens
-> User selects Display / Window / Area
-> User toggles mic on/off
-> User clicks Record
-> Countdown
-> Floating recording control shows duration + stop
-> User stops recording
-> Quick project modal appears
-> User chooses Edit / Save / Export Last Settings
-> Editor opens
```

### P1 Flow Additions

- Camera picker.
- System audio picker.
- Hide desktop icons toggle.
- Countdown duration setting.
- Pause/resume recording.
- Keyboard shortcut start/stop.
- Quick share widget with Save, Copy, Edit.

---

## Editor UX

The first screen after recording should be the editor, not a landing page.

Layout:

```text
+------------------------------------------------------------------------+
| Top bar: project name, aspect ratio, presets, export                   |
+-------+---------------------------------------------+------------------+
| Tools | Preview canvas                              | Active settings  |
|       |                                             | panel            |
|       |                                             |                  |
|       +---------------------------------------------+                  |
|       | Timeline: waveform, playhead, cuts, zooms   |                  |
+-------+---------------------------------------------+------------------+
```

MVP panels:

- Canvas: background, aspect ratio, padding, corners, shadow, inset.
- Zoom: auto/manual zoom list and default strength.
- Cursor: size, smoothing, idle hide, loop position.
- Audio: mic/system mute and volume.
- Export: MP4/GIF presets.

P1 panels:

- Camera.
- Captions.
- Masks/highlights.
- Keyboard overlays.
- Presets management.

Screenshot parity target, added from the April 22, 2026 Screen Studio reference
captures:

- The editor should open directly into a dark Screen Studio-like workspace, not
  a generic app dashboard.
- Top chrome should carry the document title, presets, preview/speed controls,
  and the purple Export action.
- The preview should sit center-left with compact Auto, Crop, and Mask controls
  above it, a wallpaper-backed canvas, rounded screen layer, and camera overlay.
- The category rail should sit between preview and inspector with icon-only
  buttons for background, cursor, camera, captions, audio, keyboard overlays,
  and motion/zoom path controls.
- The right inspector should use the exact panel flow seen in the screenshots:
  Background, Cursor, Camera, and Audio controls with pill tabs, thumbnail grids,
  sliders, reset buttons, and macOS-style toggles.
- The timeline should remain visually simple: visible-timeline dropdown,
  centered transport, compact edit/zoom controls, one gold clip lane, and a
  single purple zoom lane reading "Click or drag to add zoom on cursor".

---

## Export System

MVP export formats:

- MP4/H.264.
- GIF.

MVP presets:

- Web 1080p30.
- Smooth 1080p60.
- Social vertical 1080x1920.
- Square 1080x1080.

P1 presets:

- 2K.
- 4K.
- WebM.
- Copy to clipboard.
- Export raw recording files.

Export requirements:

- Progress UI with current stage.
- Cancel export.
- Show output path on completion.
- Reveal in Finder.
- Preserve project after failed export.
- Never block the renderer while encoding.

FFmpeg should be treated as the encoder/muxer, not as the entire visual effects
engine. Visual compositing should come from Snapcast's render graph so preview
and export remain consistent.

---

## Audio System

MVP:

- Microphone capture.
- Mic mute/unmute in editor.
- Mic volume adjustment.
- Basic normalization during export if reliable.

P1:

- System audio from all apps.
- Separate mic/system volume controls.
- Noise reduction.
- Background music import.

P2:

- System audio from selected apps.
- Bundled royalty-free background tracks.
- Advanced voice enhancement.

Implementation notes:

- Keep mic and system audio as separate files or tracks when possible.
- Use FFmpeg for final mixing.
- Add permissions and dead-stream checks for macOS audio capture.
- Add test fixtures for silent audio, mic-only, system-only, and mixed audio.

---

## Captions

Defer captions to P1. They are important, but they should not block the core
record/zoom/export workflow.

P1 caption scope:

- Generate transcript from microphone audio.
- Local-first engine preferred.
- Editable transcript.
- Burned-in captions.
- Export SRT/VTT.
- Caption size and position.

Later caption scope:

- Word-by-word highlighting.
- Multiple styles.
- Speaker/language controls.
- Prompt terms for product names.

---

## Camera System

MVP camera scope:

- Optional webcam capture spike.
- If stable, show/hide simple overlay.

P1 camera scope:

- Resize.
- Reposition.
- Roundness.
- Mirror.
- Shape presets.
- Camera shrinks during zoom to avoid covering the cursor.

P2 camera scope:

- Dynamic camera layouts on a layout timeline.
- Fullscreen camera sections.
- Background removal.

Do not build dynamic camera layouts as a static 9-point picker only. Screen
Studio's stronger version is timeline-aware: camera layout can change through
the project.

---

## Presets

MVP:

- Save local style preset.
- Apply local style preset.
- Include canvas, cursor, zoom defaults, and export defaults.

P1:

- Preset thumbnail.
- Import/export preset file.
- Shareable preset file.
- Team preset folder later if a backend exists.

Suggested built-in presets:

- Clean Light.
- Product Dark.
- Social Pop.
- Minimal Docs.

---

## Permissions and Entitlements

Required macOS permission strings:

```xml
<key>NSCameraUsageDescription</key>
<string>Snapcast needs camera access when webcam recording is enabled.</string>

<key>NSMicrophoneUsageDescription</key>
<string>Snapcast needs microphone access to record narration.</string>

<key>NSScreenCaptureUsageDescription</key>
<string>Snapcast needs screen recording access to capture your selected screen, window, or area.</string>

<key>NSAudioCaptureUsageDescription</key>
<string>Snapcast needs audio capture access to record system audio when enabled.</string>
```

Required app behavior:

- Detect missing screen recording permission.
- Detect missing microphone permission.
- Detect missing camera permission.
- Detect missing audio capture permission on macOS versions that require it.
- Explain that the app may need to be restarted after permission changes.
- Provide a direct button to open System Settings when possible.

---

## Phase Plan

### Phase 0 - Media Feasibility

Goal: prove capture, events, coordinate mapping, and export can work.

Tasks:

- Build minimal Electron app with recording picker.
- Test current `getDisplayMedia` + `desktopCapturer` flow.
- Record mic and test muxing.
- Log cursor/click events with monotonic timestamps.
- Build coordinate mapping tests.
- Export a composited test clip with one background, one zoom, and one cursor.
- Decide whether to create `native/macos-capture-helper`.

Deliverable:

- A written spike report.
- A 60-second exported sample video.
- A go/no-go decision for pure Electron capture.

### Phase 1 - App Shell and Project Store

Goal: build the foundation without final media complexity.

Tasks:

- Set up Electron + React + TypeScript.
- Add secure preload IPC APIs.
- Add main window and recording picker window.
- Add local project bundle format.
- Add project create/open/save.
- Add Zustand stores.
- Add basic editor layout.

Deliverable:

- App launches, creates a project, opens editor, saves and reloads project JSON.

### Phase 2 - Recording MVP

Goal: capture usable raw recordings.

Tasks:

- Implement display/window/area selection.
- Implement countdown and floating recording control.
- Record screen and microphone.
- Save raw media into project bundle.
- Save capture metadata.
- Save event logs.
- Add permission recovery UI.

Deliverable:

- User can record and reopen a raw project in the editor.

### Phase 3 - Timeline and Preview

Goal: play recorded media with basic timeline control.

Tasks:

- Video preview.
- Play/pause/scrub.
- Time ruler.
- Audio waveform.
- Start/end trim handles.
- Cut/delete section support if feasible.
- Undo/redo foundation.

Deliverable:

- User can preview and trim a recording non-destructively.

### Phase 4 - Shared Render Graph

Goal: create one rendering model for preview and export.

Tasks:

- Implement canvas/background renderer.
- Implement screen layer fit/crop/padding/corners.
- Implement shadow and inset.
- Implement aspect ratio presets.
- Add render snapshots for tests.

Deliverable:

- Preview canvas renders a polished framed recording.

### Phase 5 - Auto Zoom

Goal: ship the core Snapcast magic.

Tasks:

- Generate zoom segments from click events.
- Merge noisy click clusters.
- Clamp zoom transforms.
- Add zoom markers to timeline.
- Add delete/disable zoom.
- Add manual zoom at playhead.
- Add zoom strength setting.

Deliverable:

- Auto zoom works in preview with editable timeline markers.

### Phase 6 - Cursor Polish

Goal: make cursor movement intentional and readable.

Tasks:

- Interpolate cursor position.
- Smooth cursor movement.
- Draw high-res cursor overlay.
- Add cursor size setting.
- Add idle hide.
- Add loop return.

Deliverable:

- Cursor in preview is smooth, readable, and configurable.

### Phase 7 - Export MVP

Goal: export polished MP4/GIF that matches preview.

Tasks:

- Pipe rendered frames to FFmpeg.
- Mix audio.
- Export MP4 presets.
- Export GIF preset.
- Add progress/cancel UI.
- Reveal output in Finder.
- Add export failure handling.

Deliverable:

- User can export a polished local MP4/GIF.

### Phase 8 - Style Presets and Polish

Goal: make repeated creation fast.

Tasks:

- Save/apply presets.
- Add built-in presets.
- Add keyboard shortcuts for editor playback.
- Add app icon.
- Add onboarding/permission screen.
- Package signed macOS build.

Deliverable:

- MVP candidate build.

### Phase 9 - P1 Feature Expansion

Goal: close the most important Screen Studio parity gaps.

Tasks:

- System audio all-app capture.
- Camera overlay editing.
- Captions/transcripts.
- Keyboard shortcut overlays.
- Mask/highlight sensitive regions.
- Copy to clipboard.
- Pause/resume recording.
- Hide desktop icons.
- Import existing video as project.

Deliverable:

- First serious parity release.

### Phase 10 - P2 Platform and Collaboration

Goal: add larger differentiators after core quality is proven.

Tasks:

- Shareable links and backend.
- Comments on shared videos.
- Multi-clip projects.
- iPhone/iPad recording.
- Dynamic camera layout timeline.
- AI voiceover.
- Annotations and text slides.
- Screenshot-to-video workflow.
- Windows feasibility study.

Deliverable:

- Snapcast grows beyond local-only MVP.

---

## Acceptance Criteria for MVP

Snapcast MVP is ready when:

- Recording display/window/area works on supported macOS versions.
- Mic capture works and permission recovery is clear.
- A 5-minute recording remains in sync.
- Cursor/click events map correctly across Retina and multi-monitor setups.
- Auto zoom output is smooth and does not show black edges.
- Cursor overlay is smooth and readable.
- Background, padding, corners, shadow, and aspect ratio render correctly.
- MP4 export visually matches preview.
- GIF export is usable for short clips.
- Export can be cancelled.
- Project can be closed and reopened.
- Packaged app has required permissions and does not rely on dev-only paths.

---

## Test Plan

### Unit Tests

- Coordinate mapping.
- Zoom segment generation.
- Cursor interpolation.
- Timeline trim/cut math.
- Project schema migration.
- Preset serialization.

### Integration Tests

- Create project from fixture video.
- Apply zoom/cursor/background settings.
- Export MP4.
- Export GIF.
- Reopen project and verify edit state.

### Manual QA Matrix

- macOS Ventura, Sonoma, Sequoia where available.
- Intel Mac if available.
- Apple Silicon Mac.
- Single monitor.
- Multiple monitors.
- Retina and non-Retina displays.
- AirPods/Bluetooth mic.
- Built-in mic.
- Long recording: 10+ minutes.
- High-motion recording.
- Social vertical export.

### Visual Regression

Keep a small set of fixture projects and compare rendered frames at known
timestamps:

- Before zoom.
- During zoom transition.
- While zoomed.
- During cursor idle hide.
- With rounded corners and shadow.
- With vertical output.

---

## Known Risks

| Risk | Impact | Mitigation |
|---|---|---|
| Electron system audio is unreliable | Blocks parity | Spike early; use native helper if needed |
| Cursor hiding is hard | Duplicate cursor in capture | Render own cursor; hide OS cursor only after native spike |
| Coordinate mapping is wrong | Zooms feel broken | Dedicated mapping layer and tests |
| Export is too slow | Product feels unusable | Benchmark before UI expansion; raw frame pipe; WebGL later |
| Media drift | Long recordings unusable | Shared timebase and drift tests |
| Feature sprawl | MVP never ships | Enforce MVP/P1/P2 matrix |
| Name conflict | Launch/legal problem | Brand checkpoint before public release |
| Captions scope grows | Delays MVP | Keep captions P1 |
| Cloud sharing scope grows | Security/backend burden | Keep share links P2 |

---

## Immediate Next Steps

1. Build Phase 0 spike branch.
2. Implement recording picker with current Electron `getDisplayMedia` flow.
3. Capture cursor/click logs with monotonic timestamps.
4. Export a 60-second fixture with one zoom and one cursor overlay.
5. Decide whether Snapcast needs a native macOS capture helper before Phase 1.

This plan is now good to start from, with one caveat: Phase 0 is mandatory.
Skipping it would push the biggest unknowns into the middle of the product build,
where they are much more expensive to fix.
