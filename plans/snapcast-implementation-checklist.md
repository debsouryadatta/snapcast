# Snapcast Implementation Checklist

> Day-to-day build tracker for Snapcast. Tick items only after the feature works,
> has been manually checked, and any related tests/docs have been updated.

Last updated: 2026-04-22

---

## How To Use This Checklist

- Work from top to bottom unless a later item is explicitly unblocked.
- Keep Phase 0 strict: it answers whether the chosen media approach is viable.
- Treat every checkbox as a real completion gate, not a reminder.
- Add notes directly under an item when a decision or tradeoff is made.
- Move unfinished MVP items into a new follow-up section only with a clear reason.

Status legend:

- `[ ]` Not started
- `[x]` Done
- `[~]` In progress, if you choose to use this manually
- `[!]` Blocked, if you choose to use this manually

---

## Phase 0 - Media Feasibility

Goal: prove the riskiest media pieces before building the full app.

### 0.1 Repository And Spike Setup

- [x] Confirm Phase 0 will be implemented directly on `main`.
- [x] Confirm Node, npm/pnpm, Electron, and FFmpeg versions.
- [ ] Add a small `spikes/` or `experiments/` workspace if needed.
- [x] Add a short `phase-0-report.md` file for decisions and measurements.
- [x] Define supported macOS versions for the first test pass.
- [x] Define test hardware details: Apple Silicon/Intel, display setup, OS version.
- [x] Add a sample output folder that is ignored by git.

### 0.2 Capture Pipeline Validation

- [x] Build a minimal Electron app window.
- [x] Implement source listing for displays and windows.
- [x] Implement current Electron `getDisplayMedia` capture flow.
- [x] Record a full display for 30 seconds at 1080p.
- [ ] Record a full display for 5 minutes at 1080p.
- [ ] Record a single window.
- [x] Record a selected rectangular area.
- [x] Test capture on a Retina display.
- [ ] Test capture on a non-primary display.
- [ ] Test capture with multiple monitors attached.
- [x] Save raw video into a local project/spike folder.
- [ ] Confirm raw video opens in QuickTime.
- [x] Confirm raw video probes correctly with FFmpeg.
- [x] Measure dropped frames or obvious stutter.
- [x] Record capture bounds and display scale factor in metadata.
- [ ] Document whether pure Electron capture is acceptable for MVP.

### 0.3 Microphone Validation

- [x] Request microphone permission.
- [ ] Detect missing microphone permission.
- [x] Record microphone audio with screen video.
- [x] Record microphone as a separate file or separate track.
- [ ] Mux microphone audio with screen video using FFmpeg.
- [x] Test built-in microphone.
- [ ] Test Bluetooth/AirPods microphone if available.
- [ ] Check 5-minute audio/video drift.
- [ ] Document mic drift result in the Phase 0 report.

### 0.4 System Audio Validation

- [x] Add `NSAudioCaptureUsageDescription` to the test app.
- [ ] Request/detect system audio capture permission where required.
- [x] Attempt all-app system audio capture.
- [ ] Test behavior when permission is missing.
- [ ] Test behavior when no system audio is playing.
- [x] Save system audio as separate file or separate track if possible.
- [ ] Mix mic and system audio with FFmpeg.
- [ ] Check audio/video drift over 5 minutes.
- [ ] Create a macOS compatibility table.
- [x] Decide whether system audio is MVP, P1, or requires native helper.

  Note: 2026-04-22 sample saved one system-audio Opus track in `screen.webm` and records `trackSummary.systemAudio = 1`; keep native-helper contingency open until compatibility and drift tests pass.

### 0.5 Cursor And Input Event Validation

- [x] Add global cursor movement logging.
- [ ] Add global click logging.
- [x] Add scroll logging.
- [x] Add keypress logging for future shortcut overlays, if safe.
- [x] Use monotonic timestamps relative to recording start.
- [x] Confirm event hooks start cleanly.
- [x] Confirm event hooks stop cleanly.
- [ ] Test fast cursor motion.
- [ ] Test clicks near capture edges.
- [ ] Test dragging.
- [x] Test scroll wheel events.
- [ ] Test multi-monitor cursor movement.
- [x] Store event logs in project/spike metadata.
- [x] Document event fidelity result.

### 0.6 Coordinate Mapping Validation

- [x] Implement `mapGlobalPointToSource`.
- [x] Add tests for full-display capture coordinates.
- [x] Add tests for window capture coordinates.
- [x] Add tests for area capture coordinates.
- [x] Add tests for Retina scale factor.
- [x] Add tests for secondary monitor origin offsets.
- [x] Add tests for negative monitor origins if available.
- [x] Add tests for crop-adjusted coordinates.
- [x] Confirm top-left clicks map near `(0, 0)`.
- [x] Confirm bottom-right clicks map near `(1, 1)`.
- [ ] Document any OS/window-manager coordinate quirks.

### 0.7 Export Performance Validation

- [ ] Build a minimal Canvas compositor.
- [x] Draw background.
- [x] Draw captured video frame.
- [x] Draw one zoom transform.
- [x] Draw one cursor overlay.
- [x] Pipe frames directly to FFmpeg if feasible.
- [ ] Add image-sequence fallback for debugging only.
- [x] Export 60-second 1080p30 MP4.
- [ ] Export 60-second 1080p60 MP4.
- [ ] Export 60-second 4K30 MP4 if hardware allows.
- [x] Export 15-second GIF.
- [x] Export short synthetic GIF.
- [x] Measure export time.
- [x] Measure peak memory usage.
- [x] Check that output visually matches preview.
- [x] Check that export can be cancelled or safely interrupted.
- [x] Decide whether Canvas 2D is enough for MVP.

  Note: 60-second 1080p30 synthetic MP4 exported in 77.95 seconds at 1.30x realtime with 126.44 MB peak RSS. 15-second GIF exported in 16.66 seconds. `SIGINT` cancellation exits 130 and leaves no FFmpeg child running.

### 0.8 Project Persistence Validation

- [x] Draft initial project JSON schema.
- [x] Decide project bundle folder structure.
- [x] Save raw media paths in project metadata.
- [x] Save capture metadata.
- [x] Save event logs.
- [x] Save render settings.
- [x] Close and reopen a spike project.
- [x] Add schema version field.
- [x] Write one migration placeholder.
- [x] Document project persistence decision.

  Decision: keep Snapcast projects as versioned folder bundles with `project.json`, `media/`, and `metadata/` so raw captures, event logs, and render settings remain portable and migration-friendly.

### 0.9 Phase 0 Exit Gate

- [ ] Write Phase 0 findings.
- [x] Attach or reference a 60-second exported sample.
- [ ] Decide pure Electron capture vs native macOS helper.
- [x] Decide MVP support for system audio.
- [x] Decide MVP export renderer path.
- [ ] Update the main plan if decisions changed.
- [ ] Move to Phase 1 only after the above decisions are recorded.

---

## Phase 1 - App Shell And Project Store

Goal: create the real app foundation.

### 1.1 Project Scaffold

- [x] Initialize Electron + Vite + React + TypeScript.
- [x] Configure TypeScript for main, preload, renderer, and shared code.
- [ ] Configure linting.
- [ ] Configure formatting.
- [x] Configure package scripts for dev, build, test, and package.
- [x] Add app metadata with Snapcast product name.
- [x] Add basic folder structure from the plan.
- [x] Add git ignore rules for build outputs, exports, temp media, and local projects.

### 1.2 Electron Main Process

- [x] Create main app entry.
- [x] Create main editor window.
- [x] Set secure BrowserWindow defaults.
- [x] Disable unsafe Node access in renderer.
- [x] Add window lifecycle handling.
- [x] Add app quit handling.
- [x] Add development reload behavior.
- [x] Add production path resolution helpers.
- [ ] Add app logging helper.

### 1.3 Preload And IPC

- [x] Create typed preload API.
- [x] Expose project APIs.
- [ ] Expose recording APIs.
- [ ] Expose export APIs.
- [x] Expose permission APIs.
- [x] Validate IPC payloads.
- [x] Add error normalization for IPC failures.
- [x] Add tests or type checks for IPC contracts.

### 1.4 Renderer Foundation

- [x] Create React app shell.
- [x] Add route/view state for recorder and editor.
- [x] Add global app layout.
- [x] Add base theme tokens.
- [ ] Add reusable button component.
- [ ] Add reusable icon button component.
- [ ] Add reusable slider component.
- [ ] Add reusable toggle component.
- [ ] Add reusable segmented control component.
- [ ] Add reusable modal/dialog component.
- [ ] Add toast or inline error component.

### 1.5 Project Store

- [x] Define `SnapcastProject` TypeScript type.
- [x] Define `ProjectMedia` type.
- [x] Define `CaptureMetadata` type.
- [x] Define `RenderConfig` type.
- [x] Define timeline state type.
- [x] Define project schema version.
- [x] Implement create project.
- [x] Implement save project.
- [x] Implement open project.
- [x] Implement recent projects list.
- [x] Implement project bundle path helper.
- [x] Implement media path resolution.
- [x] Add project schema validation.
- [x] Add migration placeholder.

### 1.6 Editor Shell

- [x] Add top bar.
- [x] Add left tool rail.
- [x] Add central preview area.
- [x] Add right settings panel.
- [x] Add bottom timeline area.
- [x] Add empty state for no project.
- [ ] Add loading state for opening project.
- [ ] Add save status indicator.
- [ ] Add basic keyboard focus handling.
- [x] Confirm layout works at target window size.

### 1.7 Phase 1 Exit Gate

- [x] App launches in development.
- [x] App creates a blank project.
- [x] App saves project JSON.
- [x] App reopens saved project JSON.
- [x] Renderer uses typed IPC only.
- [x] No dev-only absolute paths are required.
- [x] Phase 1 notes are added to the checklist or plan.

  Note: 2026-04-22 manual pass created a blank project from the app shell, opened it in the editor view, and reopened it from the recent-project list.

---

## Phase 2 - Recording MVP

Goal: record screen/window/area plus microphone into a project.

### 2.1 Permission UX

- [x] Add screen recording permission check.
- [x] Add microphone permission check.
- [x] Add camera permission check placeholder.
- [x] Add system audio permission check placeholder.
- [x] Add permission recovery screen.
- [x] Add button to open System Settings where possible.
- [ ] Add explanation that restart may be needed after permission changes.
- [ ] Test missing screen recording permission.
- [ ] Test missing microphone permission.

### 2.2 Recording Picker

- [x] Build display/window/area tabs.
- [x] List available displays.
- [x] List available windows.
- [x] Show source thumbnails.
- [x] Add selected source state.
- [x] Add area selection overlay.
- [x] Add microphone on/off toggle.
- [x] Add basic recording settings.
- [x] Add start recording button.
- [ ] Add source unavailable state.

### 2.3 Recording Control

- [ ] Add countdown.
- [x] Add floating recording control.
- [x] Show recording duration.
- [x] Add stop button.
- [x] Add cancel recording button.
- [ ] Add keyboard shortcut placeholder.
- [ ] Handle recording errors.
- [x] Clean up streams after stop/cancel.

### 2.4 Media Capture

- [x] Start screen/window/area recording.
- [ ] Start microphone recording when enabled.
- [ ] Start event logging at same logical start time.
- [x] Save raw screen video.
- [ ] Save mic audio or muxed audio.
- [x] Save capture metadata.
- [x] Save event logs.
- [x] Probe media duration with FFmpeg.
- [ ] Generate proxy media if needed for preview.
- [x] Open project in editor after stop.

  Note: 2026-04-22 area-mode manual pass recorded a centered 16:9 crop over the display source, saved `capture.sourceType = "area"` and `capture.crop`, probed the WebM duration to 44.09 seconds from FFmpeg decode output, and opened the saved project in the editor. Cancel recording was manually checked and returned to idle without saving a new project.

### 2.5 Recording Edge Cases

- [ ] Handle user denying source picker.
- [ ] Handle selected window closing.
- [ ] Handle display disconnecting.
- [ ] Handle mic device disappearing.
- [ ] Handle zero-byte recordings.
- [ ] Handle very short recordings.
- [ ] Handle long recordings.
- [ ] Handle app quit during recording.

### 2.6 Phase 2 Exit Gate

- [ ] Record full display successfully.
- [ ] Record window successfully.
- [x] Record area successfully.
- [ ] Record with microphone successfully.
- [ ] Save all media into project bundle.
- [x] Reopen recorded project.
- [ ] Verify 5-minute sync target.
- [ ] Update known risks based on results.

---

## Phase 3 - Timeline And Preview

Goal: make recorded projects playable and editable at a basic level.

### 3.1 Media Preview

- [x] Load recorded video in editor.
- [x] Show loading state while media initializes.
- [x] Display correct aspect ratio.
- [x] Play video.
- [x] Pause video.
- [x] Seek video.
- [x] Serve local project media through a range-aware playback protocol.
- [x] Show current time.
- [x] Show duration.
- [x] Handle missing media file.
- [x] Handle unsupported media file.

### 3.2 Timeline Base

- [x] Render timeline container.
- [x] Render time ruler.
- [x] Render playhead.
- [x] Drag playhead to scrub.
- [x] Click timeline to seek.
- [ ] Zoom timeline scale if needed.
- [x] Show selected range.
- [x] Keep timeline synced with video playback.

### 3.3 Waveform

- [x] Extract audio waveform data.
- [x] Render waveform.
- [x] Cache waveform data.
- [x] Show waveform loading state.
- [x] Handle silent audio.
- [x] Handle mic-less recording.

### 3.4 Trim And Cut

- [x] Add start trim handle.
- [x] Add end trim handle.
- [x] Preview trimmed range.
- [ ] Add split/cut action.
- [ ] Delete selected section.
- [x] Store edits non-destructively.
- [ ] Update playback around cuts.
- [ ] Update export range from edits.

### 3.5 Undo And Redo Foundation

- [ ] Add edit history store.
- [ ] Add undo command.
- [ ] Add redo command.
- [ ] Add keyboard shortcuts for undo/redo.
- [ ] Track timeline edits.
- [ ] Track render setting edits.
- [ ] Avoid storing large media objects in history.

### 3.6 Phase 3 Exit Gate

- [ ] User can play, pause, and scrub.
- [ ] User can trim start and end.
- [ ] User can cut/delete a section if included in MVP.
- [ ] Timeline stays synced during playback.
- [ ] Project reload preserves timeline edits.

---

## Phase 4 - Shared Render Graph

Goal: render polished visuals in preview using the same math export will use.

### 4.1 Canvas And Output Setup

- [ ] Define output canvas config.
- [ ] Add aspect ratio presets: 16:9, 9:16, 1:1.
- [ ] Add resolution presets.
- [ ] Add device-pixel-ratio handling.
- [ ] Add fit/fill calculation helpers.
- [ ] Add preview scaling separate from export resolution.

### 4.2 Background Renderer

- [ ] Add solid color background.
- [ ] Add gradient background.
- [ ] Add image background.
- [x] Add bundled wallpaper background UI.
- [x] Add background blur preview control.
- [x] Add random background picker UI.
- [ ] Persist background settings.

### 4.3 Screen Layer Renderer

- [x] Draw source video into screen layer.
- [x] Add padding preview control.
- [x] Add rounded corners preview control.
- [ ] Add crop support foundation.
- [x] Add shadow.
- [x] Add inset/border.
- [ ] Prevent black edges during transforms.
- [ ] Clamp screen layer inside canvas.
- [x] Persist screen layer padding and rounded corner settings.

### 4.4 Render Architecture

- [ ] Define render frame input type.
- [ ] Define render frame output path.
- [ ] Share transform helpers between preview and export.
- [ ] Add deterministic easing helpers.
- [ ] Add render invalidation strategy.
- [ ] Add basic render performance logging.
- [ ] Add snapshot test fixture.

### 4.5 Canvas Settings Panel

- [ ] Build aspect ratio segmented control.
- [x] Build screenshot-matched Background inspector shell.
- [x] Build background picker.
- [x] Build padding slider.
- [x] Build rounded corner slider.
- [ ] Build shadow controls.
- [ ] Build inset controls.
- [x] Add reset buttons.
- [ ] Add preset-ready state shape.

### 4.5a Screen Studio Screenshot Editor Shell

- [x] Replace generic editor layout with Screen Studio-like top chrome.
- [x] Add center-left preview composition with Auto, Crop, and Mask controls.
- [x] Add icon-only inspector rail between preview and settings.
- [x] Add Background inspector matching the provided screenshots.
- [x] Add Cursor inspector matching the provided screenshots.
- [x] Add Camera inspector matching the provided screenshots.
- [x] Add Audio inspector matching the provided screenshots.
- [x] Simplify the bottom timeline to one gold clip lane plus zoom lane.
- [x] Add an authoritative editor CSS layer for consistent control sizing and spacing.
- [x] Disable unfinished editor actions instead of leaving inert active-looking buttons.
- [x] Wire preview visibility and playback-rate controls to real preview state.
- [ ] Hook Export button to the real export pipeline.
- [ ] Connect Camera inspector to captured webcam media.
- [ ] Connect background audio picker to imported audio files.

### 4.6 Phase 4 Exit Gate

- [ ] Preview renders a polished framed recording.
- [ ] Aspect ratio changes work.
- [ ] Padding/corners/shadow/inset work.
- [ ] Render settings persist after project reopen.
- [ ] Snapshot or visual fixture exists.

---

## Phase 5 - Auto Zoom

Goal: generate and edit smooth zooms from click events.

### 5.1 Zoom Data Model

- [ ] Define `ZoomSegment` type.
- [ ] Add zoom defaults to render config.
- [ ] Store generated zooms separately from manual zooms.
- [ ] Add disabled state for zoom segments.
- [ ] Persist zoom segments.
- [ ] Add schema migration if needed.

### 5.2 Zoom Generation

- [ ] Read click events from event log.
- [ ] Map global click points into source coordinates.
- [ ] Ignore clicks outside capture bounds.
- [ ] Merge clicks that are too close together.
- [ ] Avoid jittery zooms for nearby clicks.
- [ ] Generate start/focus/end times.
- [ ] Clamp zoom start to `0`.
- [ ] Clamp zoom end to project duration.
- [ ] Choose default scale.
- [ ] Choose default easing.
- [ ] Regenerate zooms on command without deleting manual zooms.

### 5.3 Zoom Rendering

- [ ] Compute zoom transform at current time.
- [ ] Interpolate scale.
- [ ] Interpolate pan.
- [ ] Clamp pan to avoid black edges.
- [ ] Apply transform in preview render graph.
- [ ] Verify zoom target centers correctly.
- [ ] Verify zoom works for vertical output.
- [ ] Verify zoom works after trim/cut.

### 5.4 Zoom Timeline UI

- [ ] Render zoom markers.
- [ ] Select zoom marker.
- [ ] Drag zoom marker timing.
- [ ] Disable zoom marker.
- [ ] Delete zoom marker.
- [ ] Add manual zoom at playhead.
- [ ] Show auto vs manual distinction.
- [ ] Add zoom strength control.
- [ ] Add bulk regenerate action.

### 5.5 Phase 5 Exit Gate

- [ ] Auto zooms are generated from real clicks.
- [ ] User can edit generated zooms.
- [ ] Manual zooms work.
- [ ] Zooms persist after project reopen.
- [ ] Zooms look smooth in preview.
- [ ] No black edges appear during zoom.

---

## Phase 6 - Cursor Polish

Goal: draw a smooth, readable cursor overlay.

### 6.1 Cursor Data Processing

- [ ] Load cursor samples from event log.
- [ ] Map cursor points into source coordinates.
- [ ] Interpolate cursor position by time.
- [ ] Smooth cursor movement.
- [ ] Handle missing cursor samples.
- [ ] Handle cursor outside capture area.
- [ ] Handle timeline cuts/trims.

### 6.2 Cursor Rendering

- [ ] Add high-resolution default cursor asset.
- [ ] Draw cursor in render graph.
- [ ] Scale cursor relative to output resolution.
- [ ] Keep cursor sharp at 1080p.
- [ ] Keep cursor sharp at 4K if supported.
- [ ] Add optional click pulse if cheap.
- [ ] Ensure cursor is drawn after screen layer.

### 6.3 Cursor Controls

- [x] Add cursor size slider.
- [ ] Add smoothing amount setting.
- [x] Add hide cursor toggle.
- [x] Add idle-hide toggle.
- [ ] Add idle timeout setting.
- [x] Add loop cursor position toggle.
- [x] Persist cursor size, hide, idle-hide, and loop settings.

### 6.4 Cursor Edge Cases

- [ ] Test fast movement.
- [ ] Test idle sections.
- [ ] Test clicks near edge.
- [ ] Test cursor leaving selected area.
- [ ] Test vertical output.
- [ ] Test zoomed sections.
- [ ] Check for duplicate captured OS cursor.
- [ ] Document duplicate cursor fallback if needed.

### 6.5 Phase 6 Exit Gate

- [ ] Cursor overlay is smooth.
- [ ] Cursor is readable.
- [ ] Cursor settings persist.
- [ ] Cursor aligns with clicks and zooms.
- [ ] Cursor does not visibly jitter.

---

## Phase 7 - Export MVP

Goal: export local MP4 and GIF files that match preview.

### 7.1 Export Pipeline

- [ ] Define export job type.
- [ ] Add export IPC API.
- [ ] Run export outside renderer.
- [ ] Feed render graph with timeline edits.
- [ ] Pipe frames to FFmpeg.
- [ ] Add FFmpeg path resolution.
- [ ] Add audio mixing step.
- [ ] Add output file path selection.
- [ ] Add temp file cleanup.

### 7.2 MP4 Export

- [ ] Add H.264 export.
- [ ] Add 1080p30 preset.
- [ ] Add 1080p60 preset.
- [ ] Add vertical 1080x1920 preset.
- [ ] Add square 1080x1080 preset.
- [ ] Add bitrate/quality setting.
- [ ] Add file naming with timestamp.
- [ ] Verify exported MP4 opens in QuickTime.
- [ ] Verify exported MP4 uploads/plays in browser.

### 7.3 GIF Export

- [ ] Add GIF export preset.
- [ ] Add short-duration warning.
- [ ] Add GIF palette generation.
- [ ] Add GIF FPS setting.
- [ ] Add GIF size estimate if feasible.
- [ ] Verify exported GIF loops.
- [ ] Verify exported GIF quality is acceptable.

### 7.4 Export UI

- [ ] Build export dialog.
- [ ] Add format selector.
- [ ] Add preset selector.
- [ ] Add resolution selector.
- [ ] Add FPS selector.
- [ ] Add quality control.
- [ ] Add progress bar.
- [ ] Show current export stage.
- [ ] Add cancel button.
- [ ] Add success state.
- [ ] Add failure state.
- [ ] Add reveal in Finder button.

### 7.5 Export Reliability

- [ ] Handle export cancellation.
- [ ] Handle FFmpeg failure.
- [ ] Handle missing media.
- [ ] Handle invalid output path.
- [ ] Handle disk full or write failure if detectable.
- [ ] Keep project intact after failed export.
- [ ] Clean temp files after success.
- [ ] Clean temp files after failure.
- [ ] Log export diagnostics.

### 7.6 Phase 7 Exit Gate

- [ ] MP4 export matches preview.
- [ ] GIF export is usable.
- [ ] Export progress is accurate enough.
- [ ] Export can be cancelled.
- [ ] Export failures are understandable.
- [ ] Project remains usable after export.

---

## Phase 8 - Style Presets And MVP Polish

Goal: turn the working app into an MVP candidate.

### 8.1 Presets

- [ ] Define preset schema.
- [ ] Save local preset.
- [ ] Apply local preset.
- [ ] Delete local preset.
- [ ] Rename local preset.
- [ ] Add built-in Clean Light preset.
- [ ] Add built-in Product Dark preset.
- [ ] Add built-in Social Pop preset.
- [ ] Add built-in Minimal Docs preset.
- [ ] Persist presets outside project files.

### 8.2 Keyboard Shortcuts

- [ ] Add play/pause shortcut.
- [ ] Add seek backward shortcut.
- [ ] Add seek forward shortcut.
- [ ] Add undo shortcut.
- [ ] Add redo shortcut.
- [ ] Add export shortcut.
- [ ] Add shortcut help modal.
- [ ] Avoid shortcuts while typing in inputs.

### 8.3 Onboarding And Empty States

- [ ] Add first-launch permission/onboarding screen.
- [ ] Add no-project empty state.
- [ ] Add no-recording empty state.
- [ ] Add recording failed recovery state.
- [ ] Add export failed recovery state.
- [ ] Add missing media recovery state.
- [ ] Keep onboarding concise.

### 8.4 Visual Polish

- [ ] Add Snapcast app icon.
- [ ] Add window title.
- [ ] Add polished loading states.
- [ ] Add polished disabled states.
- [ ] Add hover/focus states.
- [ ] Add tooltips for icon-only controls.
- [ ] Check text does not overflow.
- [ ] Check layout at minimum window size.
- [ ] Check dark theme contrast.

### 8.5 Packaging

- [ ] Add electron-builder config.
- [ ] Add macOS entitlements.
- [ ] Add Info.plist permission strings.
- [ ] Package local macOS build.
- [ ] Open packaged app.
- [ ] Record from packaged app.
- [ ] Export from packaged app.
- [ ] Verify no dev-only paths are required.
- [ ] Decide signing/notarization approach.

### 8.6 MVP QA

- [ ] Run unit tests.
- [ ] Run integration tests.
- [ ] Run visual fixtures.
- [ ] Complete manual QA matrix.
- [ ] Record 10-minute test clip.
- [ ] Export 10-minute test clip.
- [ ] Test project reopen after app restart.
- [ ] Test app restart after permission changes.
- [ ] Fix all P0/P1 bugs.
- [ ] Create MVP release notes.

### 8.7 Phase 8 Exit Gate

- [ ] MVP acceptance criteria from the plan are all checked.
- [ ] Packaged app can record and export.
- [ ] Known limitations are documented.
- [ ] Product is ready for private testing.

---

## Phase 9 - P1 Feature Expansion

Goal: close the most important Screen Studio parity gaps after MVP.

### 9.1 System Audio All Apps

- [ ] Implement final chosen system audio approach.
- [ ] Add system audio toggle in recorder.
- [ ] Save system audio separately when possible.
- [ ] Add editor mute/unmute for system audio.
- [ ] Add system audio volume control.
- [ ] Add permission recovery UI.
- [ ] Add system audio compatibility docs.
- [ ] Test audio drift with mic plus system audio.

### 9.2 Camera Overlay Editing

- [ ] Add camera permission flow.
- [ ] Add camera device picker.
- [ ] Record camera stream.
- [ ] Sync camera stream with screen recording.
- [ ] Draw camera overlay in render graph.
- [x] Add camera size control UI.
- [x] Add camera position control UI.
- [x] Add camera roundness control UI.
- [x] Add mirror toggle UI.
- [x] Add hide camera toggle UI.
- [ ] Export camera overlay.

### 9.3 Captions And Transcripts

- [ ] Pick local transcription engine.
- [ ] Extract narration audio.
- [ ] Generate transcript.
- [ ] Generate caption timings.
- [ ] Add editable caption list.
- [ ] Add caption style controls.
- [ ] Burn captions into export.
- [ ] Export SRT.
- [ ] Export VTT.
- [ ] Handle no-speech recordings.

### 9.4 Keyboard Shortcut Overlays

- [ ] Record keypress events safely.
- [ ] Add shortcut overlay renderer.
- [ ] Add overlay style controls.
- [ ] Add overlay duration controls.
- [ ] Hide sensitive key sequences when needed.
- [ ] Export overlays.

### 9.5 Masking And Privacy

- [ ] Add rectangular mask tool.
- [ ] Add blur mask.
- [ ] Add solid mask.
- [ ] Add timeline duration for masks.
- [ ] Add drag/resize handles.
- [ ] Persist masks.
- [ ] Export masks.

### 9.6 Other P1 Features

- [ ] Add copy exported video to clipboard.
- [ ] Add pause/resume recording.
- [ ] Add hide desktop icons toggle if feasible.
- [ ] Add import existing video.
- [ ] Add export raw recording files.
- [ ] Add preset import/export.

### 9.7 P1 Exit Gate

- [ ] System audio works on supported macOS versions.
- [ ] Camera overlay edits export correctly.
- [ ] Captions can be generated, edited, and exported.
- [ ] Privacy masking works.
- [ ] Imported videos can use Snapcast styling.
- [ ] Updated parity release notes are written.

---

## Phase 10 - P2 Platform And Collaboration

Goal: grow beyond the local-only MVP after core quality is proven.

### 10.1 Shareable Links And Backend

- [ ] Define sharing requirements.
- [ ] Pick storage provider.
- [ ] Define upload API.
- [ ] Define video access model.
- [ ] Implement authenticated upload if needed.
- [ ] Implement unauthenticated share links if allowed.
- [ ] Add delete/unshare support.
- [ ] Add upload progress.
- [ ] Add upload failure recovery.
- [ ] Add privacy/security review.

### 10.2 Comments On Shared Videos

- [ ] Define comment data model.
- [ ] Add timestamped comments.
- [ ] Add resolve/delete flow.
- [ ] Add basic notification strategy.
- [ ] Add abuse/spam controls if public.

### 10.3 Multi-Clip Projects

- [ ] Extend timeline for multiple clips.
- [ ] Add clip import.
- [ ] Add clip ordering.
- [ ] Add clip transitions if needed.
- [ ] Add per-clip render config.
- [ ] Update export pipeline for multi-clip projects.
- [ ] Update project schema migration.

### 10.4 Device And Advanced Recording

- [ ] Research iPhone/iPad capture options.
- [ ] Prototype device recording.
- [ ] Decide device recording scope.
- [ ] Research Windows capture feasibility.
- [ ] Prototype Windows display recording.
- [ ] Prototype Windows audio recording.
- [ ] Decide cross-platform roadmap.

### 10.5 Advanced Creative Tools

- [ ] Add dynamic camera layout timeline.
- [ ] Add annotations.
- [ ] Add text slides.
- [ ] Add enter/exit animations.
- [ ] Add screenshot-to-video workflow.
- [ ] Add AI voiceover feasibility test.
- [ ] Add advanced voice enhancement feasibility test.

### 10.6 P2 Exit Gate

- [ ] Backend/sharing scope is production-safe.
- [ ] Multi-clip project format is stable.
- [ ] Platform expansion decisions are documented.
- [ ] Advanced tools do not degrade core workflow.

---

## Cross-Cutting Checklists

### Testing

- [ ] Add unit test runner.
- [ ] Add coordinate mapping tests.
- [ ] Add zoom generation tests.
- [ ] Add cursor interpolation tests.
- [ ] Add trim/cut math tests.
- [ ] Add project schema tests.
- [ ] Add preset serialization tests.
- [ ] Add integration test fixture project.
- [ ] Add MP4 export integration test.
- [ ] Add GIF export integration test.
- [ ] Add project reopen integration test.
- [ ] Add visual regression fixture frames.
- [ ] Add manual QA checklist for each release.

### Performance

- [ ] Track preview FPS.
- [ ] Track export time.
- [ ] Track export memory use.
- [ ] Track project open time.
- [ ] Track waveform generation time.
- [ ] Add performance logs behind debug flag.
- [ ] Add large-recording test fixture.
- [ ] Add export cancellation stress test.

### Accessibility And UX

- [ ] Add keyboard navigation for main controls.
- [ ] Add visible focus states.
- [ ] Add labels for icon buttons.
- [ ] Add tooltips for unfamiliar icons.
- [ ] Check contrast.
- [ ] Check reduced motion handling where relevant.
- [ ] Ensure dialogs trap focus.
- [ ] Ensure error messages are actionable.

### Security And Privacy

- [ ] Keep context isolation enabled.
- [ ] Avoid exposing raw Node APIs to renderer.
- [ ] Validate all IPC payloads.
- [ ] Sanitize file paths from renderer.
- [ ] Keep project files local by default.
- [ ] Ask before uploading anything in future sharing features.
- [ ] Document local media storage behavior.
- [ ] Add crash/error logs that do not leak sensitive recordings.

### Documentation

- [ ] Keep main plan updated.
- [ ] Keep this checklist updated.
- [ ] Add architecture notes after Phase 0.
- [x] Add README with current phase and commands.
- [ ] Add permissions troubleshooting docs.
- [ ] Add export troubleshooting docs.
- [ ] Add known limitations section.
- [ ] Add private tester guide.
- [ ] Add release notes template.

### Brand And Launch

- [ ] Complete Snapcast naming review.
- [ ] Check domain availability.
- [ ] Check app store naming conflicts.
- [ ] Check extension store naming conflicts.
- [ ] Run basic trademark search.
- [ ] Decide final public product name.
- [ ] Create final app icon.
- [ ] Create simple product page later if needed.

---

## MVP Final Acceptance Checklist

- [ ] Display recording works.
- [ ] Window recording works.
- [ ] Area recording works.
- [ ] Microphone recording works.
- [ ] Permission recovery is clear.
- [ ] 5-minute recording remains in sync.
- [ ] Cursor events map correctly.
- [ ] Click events map correctly.
- [ ] Auto zoom is smooth.
- [ ] Auto zoom avoids black edges.
- [ ] Cursor overlay is smooth.
- [ ] Cursor overlay is readable.
- [ ] Background rendering works.
- [ ] Padding rendering works.
- [ ] Rounded corners work.
- [ ] Shadow/inset works.
- [ ] Aspect ratio presets work.
- [ ] Trim works.
- [ ] Project save works.
- [ ] Project reopen works.
- [ ] MP4 export works.
- [ ] GIF export works.
- [ ] Export matches preview.
- [ ] Export can be cancelled.
- [ ] Packaged macOS app works.
- [ ] Known limitations are documented.
- [ ] Private tester build is ready.
