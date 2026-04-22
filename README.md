# Snapcast

Snapcast is a macOS-first screen recording and polishing app inspired by the
Screen Studio workflow. The current implementation spans **Phase 0: Media
Feasibility** and the first **Phase 3: Timeline And Preview** foundations:
capture validation is working, and recorded projects can now be opened,
previewed, scrubbed, waveform-rendered, and trimmed non-destructively.

## Current Status

Implemented so far:

- Electron + Vite + React + TypeScript scaffold.
- Phase 0 media lab UI.
- Display/window source listing with thumbnails.
- Recording experiment flow for screen, optional microphone, and optional system
  audio.
- Local saving of Phase 0 recording samples and input-event metadata.
- Snapcast project bundle creation with `project.json`, media, and metadata.
- Project create/open/save APIs, runtime project validation, and recent-project
  tracking.
- Recorder/Editor app shell with top bar, editor preview area, settings panel,
  timeline band, and recent-project reopening.
- Export spike metrics for 60-second 1080p MP4, 15-second GIF, peak RSS, and
  process-level cancellation.
- Recorder source tabs for display, window, and area modes. Area mode saves a
  crop rectangle in project metadata, and saved recordings are duration-probed
  with FFmpeg before opening in the editor.
- Permission status and recovery plumbing for screen, microphone, camera,
  system-audio, and Accessibility checks, plus normalized IPC errors.
- Editor media preview for saved recordings with file-backed video loading,
  aspect-ratio detection, play/pause, seek, loading, and media error states.
- Timeline ruler, playhead, cached audio waveform rendering, click-to-seek, and
  non-destructive start/end trim handles that save back into `project.json`.
- Runtime environment report template.
- Coordinate mapping utility with tests for Retina, window, area, multi-monitor,
  and crop cases.

## Commands

```bash
npm install
npm run dev
npm test
npm run typecheck
npm run build
npm run phase0:export-spike
```

## Notes

- Phase 0 sample recordings are saved under the app's user-data directory.
- The app is being developed directly on `main` per project preference.
- System audio is validated on the tested modern macOS/Electron path; older
  macOS compatibility and 5-minute drift remain open gates.
- Do not force `npm audit fix` yet; Electron dependency trees often need careful
  upgrades rather than broad automatic changes.
- Synthetic export spike outputs are written to `exports/phase0-spike/`.

## Planning Docs

- [Build plan](plans/screen-studio-clone-plan.md)
- [Implementation checklist](plans/snapcast-implementation-checklist.md)
- [Phase 0 report](plans/phase-0-report.md)
