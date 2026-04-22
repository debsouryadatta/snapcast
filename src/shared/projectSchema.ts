import type { CaptureMetadata, InputEventLog, MediaTrackSummary } from './types'

export const SNAPCAST_PROJECT_SCHEMA_VERSION = 1

export interface SnapcastProject {
  schemaVersion: number
  id: string
  name: string
  createdAt: string
  updatedAt: string
  media: ProjectMedia | null
  timeline: TimelineState
  render: RenderConfig
  exportDefaults: ExportSettings
}

export interface ProjectCreateRequest {
  name?: string
}

export interface ProjectSaveRequest {
  projectPath: string
  project: SnapcastProject
}

export interface ProjectOpenResult {
  projectPath: string
  folderPath: string
  project: SnapcastProject
  assets: ProjectAssets
}

export interface ProjectAssets {
  screenVideoUrl?: string
  micAudioUrl?: string
  systemAudioUrl?: string
  cameraVideoUrl?: string
  proxyVideoUrl?: string
}

export interface RecentProject {
  id: string
  name: string
  projectPath: string
  folderPath: string
  updatedAt: string
  lastOpenedAt: string
  missing: boolean
}

export interface ProjectMedia {
  screenVideoPath: string
  cameraVideoPath?: string
  micAudioPath?: string
  systemAudioPath?: string
  proxyVideoPath?: string
  duration: number
  capture: Partial<CaptureMetadata>
  trackSummary?: MediaTrackSummary
  inputEventsPath: string
  inputEventSummary: InputEventSummary
}

export interface InputEventSummary {
  cursorSamples: number
  clicks: number
  scrolls: number
  keys: number
  hookAvailable: boolean
  fallbackUsed: boolean
  error?: string
}

export interface TimelineState {
  trimStart: number
  trimEnd: number
  cuts: TimelineCut[]
}

export interface TimelineCut {
  id: string
  start: number
  end: number
}

export interface RenderConfig {
  canvas: {
    aspectRatio: '16:9' | '9:16' | '1:1'
    width: number
    height: number
  }
  screen: {
    padding: number
    roundedCorners: number
    shadow: number
    inset: number
  }
  cursor: {
    size: number
    smoothing: number
    hidden: boolean
    hideWhenIdle: boolean
    loopToStart: boolean
  }
  zooms: unknown[]
  audio: {
    micMuted: boolean
    systemMuted: boolean
  }
  masks: unknown[]
}

export interface ExportSettings {
  format: 'mp4' | 'gif'
  width: number
  height: number
  fps: number
  quality: 'standard' | 'high'
}

export function createDefaultRenderConfig(): RenderConfig {
  return {
    canvas: {
      aspectRatio: '16:9',
      width: 1920,
      height: 1080
    },
    screen: {
      padding: 96,
      roundedCorners: 16,
      shadow: 30,
      inset: 1
    },
    cursor: {
      size: 42,
      smoothing: 0.35,
      hidden: false,
      hideWhenIdle: true,
      loopToStart: false
    },
    zooms: [],
    audio: {
      micMuted: false,
      systemMuted: false
    },
    masks: []
  }
}

export function createDefaultExportSettings(): ExportSettings {
  return {
    format: 'mp4',
    width: 1920,
    height: 1080,
    fps: 30,
    quality: 'high'
  }
}

export function summarizeInputEvents(inputEvents: InputEventLog): InputEventSummary {
  return {
    cursorSamples: inputEvents.cursor.length,
    clicks: inputEvents.clicks.length,
    scrolls: inputEvents.scrolls.length,
    keys: inputEvents.keys.length,
    hookAvailable: inputEvents.tracker.hookAvailable,
    fallbackUsed: inputEvents.tracker.fallbackUsed,
    error: inputEvents.tracker.error
  }
}
