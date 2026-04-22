export type CaptureSourceKind = 'screen' | 'window'

export interface CaptureSource {
  id: string
  name: string
  kind: CaptureSourceKind
  thumbnailDataUrl: string
  displayId?: string
  bounds?: Rect
  scaleFactor?: number
}

export interface PreferredSourceRequest {
  sourceId: string
  includeSystemAudio: boolean
}

export interface CursorSample {
  t: number
  globalX: number
  globalY: number
}

export interface ClickSample {
  t: number
  globalX: number
  globalY: number
  button: 'left' | 'right' | 'middle' | 'unknown'
}

export interface ScrollSample {
  t: number
  globalX: number
  globalY: number
  deltaX: number
  deltaY: number
}

export interface KeySample {
  t: number
  keycode: number
}

export interface InputEventLog {
  cursor: CursorSample[]
  clicks: ClickSample[]
  scrolls: ScrollSample[]
  keys: KeySample[]
  tracker: {
    startedAtUnixMs: number
    stoppedAtUnixMs?: number
    hookAvailable: boolean
    fallbackUsed: boolean
    error?: string
  }
}

export interface SerializedBlob {
  name: string
  mimeType: string
  data: ArrayBuffer
}

export interface Phase0RecordingMetadata {
  sourceId: string
  sourceName: string
  sourceKind: CaptureSourceKind
  includeMic: boolean
  includeSystemAudio: boolean
  screenMimeType: string
  micMimeType?: string
  trackSummary?: MediaTrackSummary
  screenVideoTracks?: MediaTrackSnapshot[]
  systemAudioTracks?: MediaTrackSnapshot[]
  micAudioTracks?: MediaTrackSnapshot[]
  startedAtUnixMs: number
  stoppedAtUnixMs: number
  durationMs: number
  userAgent: string
  capture?: Partial<CaptureMetadata>
}

export interface Phase0RecordingPayload {
  screen: SerializedBlob
  mic?: SerializedBlob
  metadata: Phase0RecordingMetadata
  inputEvents: InputEventLog
}

export interface Phase0SaveResult {
  folderPath: string
  screenPath: string
  micPath?: string
  metadataPath: string
  inputEventsPath: string
  projectPath: string
}

export interface RuntimeVersions {
  electron: string
  chrome: string
  node: string
  v8: string
}

export type WaveformStatus = 'ready' | 'silent' | 'unavailable'

export interface WaveformData {
  duration: number
  generatedAt: string
  peaks: number[]
  pointCount: number
  sourcePath?: string
  status: WaveformStatus
  error?: string
}

export interface PermissionStatusSnapshot {
  microphone: string
  camera: string
  screen: string
  systemAudio: string
  accessibilityTrusted: boolean
}

export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

export interface CaptureMetadata {
  sourceType: 'display' | 'window' | 'area'
  sourceId: string
  sourceName: string
  bounds: Rect
  scaleFactor: number
  fps: number
  startedAtMonotonicMs: number
  crop?: Rect
}

export interface MediaTrackSummary {
  screenVideo: number
  systemAudio: number
  micAudio: number
}

export interface MediaTrackSnapshot {
  kind: string
  label: string
  enabled: boolean
  muted: boolean
  readyState: string
  settings: Record<string, string | number | boolean | null>
}

export interface SourcePoint {
  x: number
  y: number
  normalizedX: number
  normalizedY: number
}
