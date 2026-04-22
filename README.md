# Snapcast

Snapcast is a macOS-first screen recording and polishing app inspired by the
Screen Studio workflow. The current implementation is in **Phase 0: Media
Feasibility**, where the goal is to validate capture, input-event logging,
coordinate mapping, and export performance before building the full editor.

## Current Status

Implemented so far:

- Electron + Vite + React + TypeScript scaffold.
- Phase 0 media lab UI.
- Display/window source listing with thumbnails.
- Recording experiment flow for screen, optional microphone, and optional system
  audio attempt.
- Local saving of Phase 0 recording samples and input-event metadata.
- Snapcast project bundle creation with `project.json`, media, and metadata.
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
- Do not treat system audio as validated until the Phase 0 checklist says so.
- Do not force `npm audit fix` yet; Electron dependency trees often need careful
  upgrades rather than broad automatic changes.
- Synthetic export spike outputs are written to `exports/phase0-spike/`.

## Planning Docs

- [Build plan](plans/screen-studio-clone-plan.md)
- [Implementation checklist](plans/snapcast-implementation-checklist.md)
- [Phase 0 report](plans/phase-0-report.md)
