import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import ReactDOM from 'react-dom/client'
import type {
  ProjectOpenResult,
  RecentProject,
  RenderConfig,
  SnapcastProject
} from '../../shared/projectSchema'
import type {
  CaptureSource,
  InputEventLog,
  MediaTrackSnapshot,
  PermissionStatusSnapshot,
  Phase0SaveResult,
  Rect,
  RuntimeVersions,
  SerializedBlob,
  WaveformData
} from '../../shared/types'
import './styles.css'
import './editor.css'

type AppView = 'recorder' | 'editor'
type RecordingMode = 'display' | 'window' | 'area'
type RecordingStatus = 'idle' | 'preparing' | 'recording' | 'saving' | 'saved' | 'error'
type TrimHandle = 'start' | 'end'
type WaveformLoadStatus = 'idle' | 'loading' | 'ready' | 'error'
type InspectorTool = 'background' | 'cursor' | 'camera' | 'captions' | 'audio' | 'keyboard' | 'motion'
type BackgroundMode = 'wallpaper' | 'gradient' | 'color' | 'image'
type PreviewTool = 'auto' | 'crop' | 'mask'
type CameraPosition =
  | 'top-left'
  | 'top-center'
  | 'top-right'
  | 'middle-left'
  | 'middle-center'
  | 'middle-right'
  | 'bottom-left'
  | 'bottom-center'
  | 'bottom-right'
type CameraShape = 'square' | 'horizontal' | 'vertical' | 'original'
type IconName =
  | 'audio'
  | 'background'
  | 'camera'
  | 'captions'
  | 'chevron-down'
  | 'command'
  | 'crop'
  | 'cursor'
  | 'eye'
  | 'folder'
  | 'gauge'
  | 'keyboard'
  | 'mask'
  | 'motion'
  | 'panel'
  | 'pause'
  | 'play'
  | 'redo'
  | 'scissors'
  | 'search'
  | 'sparkle'
  | 'trash'
  | 'undo'
  | 'upload'

interface ChunkRecorder {
  mimeType: string
  recorder: MediaRecorder
  chunks: Blob[]
  stop: () => Promise<Blob>
}

interface SavedRecordingState {
  result: Phase0SaveResult
  inputEvents: InputEventLog
  systemAudioTracks: number
}

interface TimelineTick {
  timeSeconds: number
  positionPercent: number
}

interface TrimRange {
  start: number
  end: number
}

interface StudioSliderProps {
  disabled?: boolean
  label: string
  max: number
  min: number
  value: number
  onChange: (value: number) => void
  onCommit?: () => void
  onReset?: () => void
}

interface StudioToggleProps {
  checked: boolean
  disabled?: boolean
  label: string
  description?: string
  icon?: IconName
  onChange: (checked: boolean) => void
}

interface StudioCursorVisualProps {
  className?: string
  variant: string
}

interface ToolButton {
  icon: IconName
  id: InspectorTool
  label: string
}

const backgroundModes: BackgroundMode[] = ['wallpaper', 'gradient', 'color', 'image']
const wallpaperCategories = ['star', 'macOS', 'Spring', 'Sunset', 'Radia']
const wallpaperSwatches = [
  'wallpaper-blue',
  'wallpaper-indigo',
  'wallpaper-peach',
  'wallpaper-cyan',
  'wallpaper-green',
  'wallpaper-lime',
  'wallpaper-hills',
  'wallpaper-field',
  'wallpaper-storm',
  'wallpaper-coast',
  'wallpaper-lake',
  'wallpaper-coral',
  'wallpaper-sunrise',
  'wallpaper-flame',
  'wallpaper-orange',
  'wallpaper-gold'
]
const cursorStyleOptions = ['classic', 'bold', 'teal', 'outline', 'compact']
const cursorVariantOptions = ['yellow', 'teal', 'red', 'record', 'hand', 'pencil', 'sticker']
const cameraPositions: CameraPosition[] = [
  'top-left',
  'top-center',
  'top-right',
  'middle-left',
  'middle-center',
  'middle-right',
  'bottom-left',
  'bottom-center',
  'bottom-right'
]
const cameraShapes: CameraShape[] = ['square', 'horizontal', 'vertical', 'original']
const backgroundAudioStyles = [
  'Lo-Fi',
  'Commercial',
  'Electronic',
  'Instrumental',
  'Sunny Lo-Fi',
  'Lean Groove',
  'Bright Lounge'
]
const inspectorTools: ToolButton[] = [
  { id: 'background', icon: 'background', label: 'Background' },
  { id: 'cursor', icon: 'cursor', label: 'Cursor' },
  { id: 'camera', icon: 'camera', label: 'Camera' },
  { id: 'captions', icon: 'captions', label: 'Captions' },
  { id: 'audio', icon: 'audio', label: 'Audio' },
  { id: 'keyboard', icon: 'keyboard', label: 'Keyboard shortcuts' },
  { id: 'motion', icon: 'motion', label: 'Motion path' }
]

const screenMimeCandidates = [
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm'
]

const micMimeCandidates = ['audio/webm;codecs=opus', 'audio/webm']

function App(): React.JSX.Element {
  const [activeView, setActiveView] = useState<AppView>('recorder')
  const [currentProject, setCurrentProject] = useState<ProjectOpenResult | null>(null)
  const [recentProjects, setRecentProjects] = useState<RecentProject[]>([])
  const [projectError, setProjectError] = useState('')
  const [sources, setSources] = useState<CaptureSource[]>([])
  const [recordingMode, setRecordingMode] = useState<RecordingMode>('display')
  const [selectedSourceId, setSelectedSourceId] = useState('')
  const [areaCrop, setAreaCrop] = useState<Rect>({ x: 0, y: 0, width: 640, height: 360 })
  const [includeMic, setIncludeMic] = useState(true)
  const [includeSystemAudio, setIncludeSystemAudio] = useState(false)
  const [status, setStatus] = useState<RecordingStatus>('idle')
  const [error, setError] = useState('')
  const [versions, setVersions] = useState<RuntimeVersions | null>(null)
  const [permissions, setPermissions] = useState<PermissionStatusSnapshot | null>(null)
  const [durationMs, setDurationMs] = useState(0)
  const [savedRecording, setSavedRecording] = useState<SavedRecordingState | null>(null)

  const screenRecorderRef = useRef<ChunkRecorder | null>(null)
  const micRecorderRef = useRef<ChunkRecorder | null>(null)
  const screenStreamRef = useRef<MediaStream | null>(null)
  const micStreamRef = useRef<MediaStream | null>(null)
  const startedAtUnixMsRef = useRef(0)
  const durationTimerRef = useRef<number | null>(null)

  const displaySources = useMemo(() => sources.filter((source) => source.kind === 'screen'), [sources])
  const windowSources = useMemo(() => sources.filter((source) => source.kind === 'window'), [sources])
  const pickerSources = recordingMode === 'window' ? windowSources : displaySources
  const selectedSource = useMemo(
    () => pickerSources.find((source) => source.id === selectedSourceId) ?? pickerSources[0],
    [pickerSources, selectedSourceId]
  )

  const refreshSources = useCallback(async () => {
    const [nextSources, nextPermissions] = await Promise.all([
      window.snapcast.listSources(),
      window.snapcast.getPermissionStatus()
    ])
    setSources(nextSources)
    setPermissions(nextPermissions)
    setSelectedSourceId((current) => current || nextSources[0]?.id || '')
  }, [])

  const refreshRecentProjects = useCallback(async () => {
    setRecentProjects(await window.snapcast.listRecentProjects())
  }, [])

  useEffect(() => {
    window.snapcast.getRuntimeVersions().then(setVersions).catch(console.error)
    refreshRecentProjects().catch((nextError) => {
      setProjectError(formatError(nextError))
    })
    refreshSources().catch((nextError) => {
      setError(formatError(nextError))
      setStatus('error')
    })
  }, [refreshRecentProjects, refreshSources])

  useEffect(() => {
    return () => {
      stopDurationTimer()
      stopTracks(screenStreamRef.current)
      stopTracks(micStreamRef.current)
    }
  }, [])

  useEffect(() => {
    setSelectedSourceId((current) => {
      if (pickerSources.some((source) => source.id === current)) return current
      return pickerSources[0]?.id ?? ''
    })
  }, [pickerSources])

  useEffect(() => {
    if (recordingMode !== 'area' || !selectedSource?.bounds) return
    setAreaCrop(createDefaultAreaCrop(selectedSource.bounds))
  }, [recordingMode, selectedSource])

  const createBlankProject = async (): Promise<void> => {
    try {
      setProjectError('')
      const project = await window.snapcast.createProject()
      setCurrentProject(project)
      setActiveView('editor')
      await refreshRecentProjects()
    } catch (nextError) {
      setProjectError(formatError(nextError))
    }
  }

  const openRecentProject = async (projectPath: string): Promise<void> => {
    try {
      setProjectError('')
      const project = await window.snapcast.openProject(projectPath)
      setCurrentProject(project)
      setActiveView('editor')
      await refreshRecentProjects()
    } catch (nextError) {
      setProjectError(formatError(nextError))
    }
  }

  const saveOpenProject = async (project: SnapcastProject): Promise<void> => {
    if (!currentProject) return

    try {
      setProjectError('')
      const savedProject = await window.snapcast.saveProject({
        projectPath: currentProject.projectPath,
        project
      })
      setCurrentProject(savedProject)
      await refreshRecentProjects()
    } catch (nextError) {
      setProjectError(formatError(nextError))
      throw nextError
    }
  }

  const openSystemSettings = async (): Promise<void> => {
    try {
      setProjectError('')
      await window.snapcast.openSystemSettings()
    } catch (nextError) {
      setProjectError(formatError(nextError))
    }
  }

  const startRecording = async (): Promise<void> => {
    if (!selectedSource) {
      setError('Select a display or window before recording.')
      setStatus('error')
      return
    }

    try {
      setError('')
      setSavedRecording(null)
      setStatus('preparing')
      setDurationMs(0)

      await window.snapcast.setPreferredSource({
        sourceId: selectedSource.id,
        includeSystemAudio
      })
      await window.snapcast.startInputLog()

      const screenStream = await navigator.mediaDevices.getDisplayMedia({
        video: {
          frameRate: { ideal: 60 }
        },
        audio: includeSystemAudio
      })
      screenStreamRef.current = screenStream

      if (includeMic) {
        micStreamRef.current = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true
          }
        })
      }

      const screenRecorder = createChunkRecorder(screenStream, screenMimeCandidates)
      const micRecorder = micStreamRef.current
        ? createChunkRecorder(micStreamRef.current, micMimeCandidates)
        : null

      screenRecorderRef.current = screenRecorder
      micRecorderRef.current = micRecorder
      startedAtUnixMsRef.current = Date.now()

      screenRecorder.recorder.start(1000)
      micRecorder?.recorder.start(1000)
      startDurationTimer()
      setStatus('recording')
    } catch (nextError) {
      await safeStopInputLog()
      stopTracks(screenStreamRef.current)
      stopTracks(micStreamRef.current)
      setError(formatError(nextError))
      setStatus('error')
    }
  }

  const stopRecording = async (): Promise<void> => {
    if (!screenRecorderRef.current || !selectedSource) return

    try {
      setStatus('saving')
      stopDurationTimer()

      const stoppedAtUnixMs = Date.now()
      const [screenBlob, micBlob, inputEvents] = await Promise.all([
        screenRecorderRef.current.stop(),
        micRecorderRef.current?.stop() ?? Promise.resolve(undefined),
        window.snapcast.stopInputLog()
      ])

      const screenVideoTracks = snapshotMediaTracks(screenStreamRef.current?.getVideoTracks() ?? [])
      const systemAudioTracks = snapshotMediaTracks(screenStreamRef.current?.getAudioTracks() ?? [])
      const micAudioTracks = snapshotMediaTracks(micStreamRef.current?.getAudioTracks() ?? [])

      stopTracks(screenStreamRef.current)
      stopTracks(micStreamRef.current)

      const screenPayload = await blobToSerializedBlob(
        screenBlob,
        'screen.webm',
        screenRecorderRef.current.mimeType
      )
      const micPayload = micBlob
        ? await blobToSerializedBlob(micBlob, 'mic.webm', micRecorderRef.current?.mimeType ?? micBlob.type)
        : undefined
      const captureSourceType = getCaptureSourceType(recordingMode, selectedSource)
      const captureCrop =
        captureSourceType === 'area' && selectedSource.bounds
          ? ensureAreaCrop(areaCrop, selectedSource.bounds)
          : undefined

      const result = await window.snapcast.savePhase0Recording({
        screen: screenPayload,
        mic: micPayload,
        metadata: {
          sourceId: selectedSource.id,
          sourceName: selectedSource.name,
          sourceKind: selectedSource.kind,
          includeMic,
          includeSystemAudio,
          screenMimeType: screenRecorderRef.current.mimeType,
          micMimeType: micPayload?.mimeType,
          trackSummary: {
            screenVideo: screenVideoTracks.length,
            systemAudio: systemAudioTracks.length,
            micAudio: micAudioTracks.length
          },
          screenVideoTracks,
          systemAudioTracks,
          micAudioTracks,
          startedAtUnixMs: startedAtUnixMsRef.current,
          stoppedAtUnixMs,
          durationMs: stoppedAtUnixMs - startedAtUnixMsRef.current,
          userAgent: navigator.userAgent,
          capture: {
            sourceType: captureSourceType,
            sourceId: selectedSource.id,
            sourceName: selectedSource.name,
            bounds: selectedSource.bounds,
            scaleFactor: selectedSource.scaleFactor,
            fps: 60,
            startedAtMonotonicMs: 0,
            crop: captureCrop
          }
        },
        inputEvents
      })

      const openedProject = await window.snapcast.openProject(result.projectPath)
      setSavedRecording({ result, inputEvents, systemAudioTracks: systemAudioTracks.length })
      setCurrentProject(openedProject)
      setActiveView('editor')
      await refreshRecentProjects()
      setPermissions(await window.snapcast.getPermissionStatus())
      setStatus('saved')
    } catch (nextError) {
      setError(formatError(nextError))
      setStatus('error')
    } finally {
      screenRecorderRef.current = null
      micRecorderRef.current = null
      screenStreamRef.current = null
      micStreamRef.current = null
    }
  }

  const cancelRecording = async (): Promise<void> => {
    try {
      stopDurationTimer()
      setStatus('idle')
      await Promise.all([
        screenRecorderRef.current?.stop() ?? Promise.resolve(undefined),
        micRecorderRef.current?.stop() ?? Promise.resolve(undefined),
        safeStopInputLog()
      ])
    } finally {
      stopTracks(screenStreamRef.current)
      stopTracks(micStreamRef.current)
      screenRecorderRef.current = null
      micRecorderRef.current = null
      screenStreamRef.current = null
      micStreamRef.current = null
      setDurationMs(0)
    }
  }

  const revealRecording = async (): Promise<void> => {
    if (savedRecording) {
      await window.snapcast.revealPath(savedRecording.result.metadataPath)
    }
  }

  const isRecording = status === 'recording'
  const canRecord = status === 'idle' || status === 'saved' || status === 'error'

  return (
    <main className={`app-shell${activeView === 'editor' ? ' is-editor-mode' : ''}`}>
      {activeView === 'recorder' ? (
        <header className="app-topbar">
          <WindowControls />
          <div className="brand-lockup">
            <strong>Snapcast</strong>
            <span>{currentProject?.project.name ?? 'No project open'}</span>
          </div>
          <div className="segmented-control" role="tablist" aria-label="Workspace view">
            <button
              aria-selected={activeView === 'recorder'}
              role="tab"
              type="button"
              onClick={() => setActiveView('recorder')}
            >
              Recorder
            </button>
            <button
              aria-selected={false}
              role="tab"
              type="button"
              onClick={() => setActiveView('editor')}
            >
              Editor
            </button>
          </div>
          <button className="secondary-button" type="button" onClick={createBlankProject}>
            New project
          </button>
        </header>
      ) : null}

      {activeView === 'recorder' && projectError ? <p className="error-box">{projectError}</p> : null}

      {activeView === 'recorder' ? (
        <>
          <section className="hero">
            <div>
              <p className="eyebrow">Phase 0 feasibility</p>
              <h1>Snapcast media lab</h1>
              <p className="lede">
                Validate the capture pipeline before we build the full editor. This screen records a
                selected source, microphone audio, and input-event metadata into a local project.
              </p>
            </div>
            <div className="version-card" aria-label="Runtime versions">
              <span>Electron {versions?.electron ?? '-'}</span>
              <span>Chrome {versions?.chrome ?? '-'}</span>
              <span>Node {versions?.node ?? '-'}</span>
            </div>
          </section>

          <section className="workspace-grid">
            <section className="panel source-panel">
              <div className="panel-heading">
                <div>
                  <p className="eyebrow">Step 1</p>
                  <h2>Choose source</h2>
                </div>
                <button className="secondary-button" type="button" onClick={refreshSources}>
                  Refresh
                </button>
              </div>

              <div className="picker-tabs" role="tablist" aria-label="Recording source type">
                {(['display', 'window', 'area'] as RecordingMode[]).map((mode) => (
                  <button
                    aria-selected={recordingMode === mode}
                    key={mode}
                    role="tab"
                    type="button"
                    onClick={() => setRecordingMode(mode)}
                  >
                    {mode}
                  </button>
                ))}
              </div>

              <div className="source-grid">
                {pickerSources.map((source) => (
                  <button
                    className={`source-card ${source.id === selectedSource?.id ? 'selected' : ''}`}
                    key={source.id}
                    type="button"
                    onClick={() => setSelectedSourceId(source.id)}
                  >
                    <span className="source-thumb">
                      <img src={source.thumbnailDataUrl} alt="" />
                      {recordingMode === 'area' && source.id === selectedSource?.id ? (
                        <span className="area-overlay" style={areaOverlayStyle(source, areaCrop)} />
                      ) : null}
                    </span>
                    <span>{source.name}</span>
                    <small>{recordingMode === 'area' ? 'area source' : source.kind}</small>
                  </button>
                ))}
              </div>

              {pickerSources.length === 0 ? (
                <p className="muted-copy">No {recordingMode} sources available.</p>
              ) : null}
            </section>

            <aside className="panel controls-panel">
              <p className="eyebrow">Step 2</p>
              <h2>Record test</h2>

              {permissions ? (
                <PermissionPanel permissions={permissions} onOpenSettings={openSystemSettings} />
              ) : null}

              <label className="toggle-row">
                <input
                  checked={includeMic}
                  disabled={isRecording}
                  type="checkbox"
                  onChange={(event) => setIncludeMic(event.currentTarget.checked)}
                />
                <span>Record microphone</span>
              </label>

              <label className="toggle-row">
                <input
                  checked={includeSystemAudio}
                  disabled={isRecording}
                  type="checkbox"
                  onChange={(event) => setIncludeSystemAudio(event.currentTarget.checked)}
                />
                <span>Attempt system audio</span>
              </label>

              {recordingMode === 'area' && selectedSource?.bounds ? (
                <AreaControls
                  bounds={selectedSource.bounds}
                  crop={areaCrop}
                  disabled={isRecording}
                  onChange={setAreaCrop}
                />
              ) : null}

              <div className={`status-pill ${status}`}>{statusLabel(status, durationMs)}</div>

              {status === 'recording' ? (
                <div className="record-actions">
                  <button className="danger-button" type="button" onClick={stopRecording}>
                    Stop and save
                  </button>
                  <button className="secondary-button" type="button" onClick={cancelRecording}>
                    Cancel
                  </button>
                </div>
              ) : canRecord ? (
                <button className="primary-button" type="button" onClick={startRecording}>
                  Start recording
                </button>
              ) : (
                <button className="primary-button" disabled type="button">
                  Working
                </button>
              )}

              {error ? <p className="error-box">{error}</p> : null}

              {savedRecording ? (
                <div className="result-box">
                  <h3>Saved Phase 0 sample</h3>
                  <p>{savedRecording.result.folderPath}</p>
                  <p>Project: {savedRecording.result.projectPath}</p>
                  <dl>
                    <div>
                      <dt>Cursor samples</dt>
                      <dd>{savedRecording.inputEvents.cursor.length}</dd>
                    </div>
                    <div>
                      <dt>Clicks</dt>
                      <dd>{savedRecording.inputEvents.clicks.length}</dd>
                    </div>
                    <div>
                      <dt>Scrolls</dt>
                      <dd>{savedRecording.inputEvents.scrolls.length}</dd>
                    </div>
                    <div>
                      <dt>System audio tracks</dt>
                      <dd>{savedRecording.systemAudioTracks}</dd>
                    </div>
                  </dl>
                  <button className="secondary-button" type="button" onClick={revealRecording}>
                    Reveal files
                  </button>
                </div>
              ) : null}
            </aside>
          </section>

          <RecentProjects
            projects={recentProjects}
            onCreateProject={createBlankProject}
            onOpenProject={openRecentProject}
          />
        </>
      ) : (
        <EditorShell
          projectResult={currentProject}
          recentProjects={recentProjects}
          onCreateProject={createBlankProject}
          onOpenProject={openRecentProject}
          onRecord={() => setActiveView('recorder')}
          onSaveProject={saveOpenProject}
        />
      )}
    </main>
  )

  function startDurationTimer(): void {
    stopDurationTimer()
    durationTimerRef.current = window.setInterval(() => {
      setDurationMs(Date.now() - startedAtUnixMsRef.current)
    }, 200)
  }

  function stopDurationTimer(): void {
    if (durationTimerRef.current) {
      window.clearInterval(durationTimerRef.current)
      durationTimerRef.current = null
    }
  }
}

interface PermissionPanelProps {
  permissions: PermissionStatusSnapshot
  onOpenSettings: () => Promise<void>
}

function PermissionPanel({
  permissions,
  onOpenSettings
}: PermissionPanelProps): React.JSX.Element {
  const warnings = getPermissionWarnings(permissions)

  return (
    <div className="permission-panel">
      <div className="permission-grid" aria-label="Permission status">
        <span>Mic: {permissions.microphone}</span>
        <span>Screen: {permissions.screen}</span>
        <span>Camera: {permissions.camera}</span>
        <span>System: {permissions.systemAudio}</span>
        <span>Accessibility: {permissions.accessibilityTrusted ? 'trusted' : 'not trusted'}</span>
      </div>
      {warnings.length > 0 ? (
        <div className="permission-warning">
          <span>{warnings.join(' ')}</span>
          <button className="mini-button" type="button" onClick={() => void onOpenSettings()}>
            Open Settings
          </button>
        </div>
      ) : null}
    </div>
  )
}

interface AreaControlsProps {
  bounds: Rect
  crop: Rect
  disabled: boolean
  onChange: (crop: Rect) => void
}

function AreaControls({ bounds, crop, disabled, onChange }: AreaControlsProps): React.JSX.Element {
  const safeCrop = ensureAreaCrop(crop, bounds)

  const updateField = (field: keyof Rect, value: number): void => {
    onChange(ensureAreaCrop({ ...safeCrop, [field]: value }, bounds))
  }

  return (
    <div className="area-controls">
      <div className="area-heading">
        <span>Area rectangle</span>
        <div>
          <button
            className="mini-button"
            disabled={disabled}
            type="button"
            onClick={() => onChange(createDefaultAreaCrop(bounds))}
          >
            16:9
          </button>
          <button
            className="mini-button"
            disabled={disabled}
            type="button"
            onClick={() => onChange({ x: 0, y: 0, width: bounds.width, height: bounds.height })}
          >
            Full
          </button>
        </div>
      </div>

      <div className="area-input-grid">
        {(['x', 'y', 'width', 'height'] as (keyof Rect)[]).map((field) => (
          <label key={field}>
            <span>{field}</span>
            <input
              disabled={disabled}
              min={field === 'width' || field === 'height' ? 32 : 0}
              type="number"
              value={Math.round(safeCrop[field])}
              onChange={(event) => updateField(field, Number(event.currentTarget.value))}
            />
          </label>
        ))}
      </div>
    </div>
  )
}

interface EditorShellProps {
  projectResult: ProjectOpenResult | null
  recentProjects: RecentProject[]
  onCreateProject: () => Promise<void>
  onOpenProject: (projectPath: string) => Promise<void>
  onRecord: () => void
  onSaveProject: (project: SnapcastProject) => Promise<void>
}

function EditorShell({
  projectResult,
  recentProjects,
  onCreateProject,
  onOpenProject,
  onRecord,
  onSaveProject
}: EditorShellProps): React.JSX.Element {
  const project = projectResult?.project ?? null
  const media = project?.media ?? null
  const screenVideoUrl = projectResult?.assets.screenVideoUrl ?? ''
  const cameraVideoUrl = projectResult?.assets.cameraVideoUrl ?? ''
  const previewVideoRef = useRef<HTMLVideoElement | null>(null)
  const [previewCurrentTime, setPreviewCurrentTime] = useState(0)
  const [previewDuration, setPreviewDuration] = useState(0)
  const [isPreviewPlaying, setIsPreviewPlaying] = useState(false)
  const [isPreviewLoading, setIsPreviewLoading] = useState(Boolean(screenVideoUrl))
  const [previewError, setPreviewError] = useState('')
  const [previewAspectRatio, setPreviewAspectRatio] = useState('16 / 9')
  const [previewPlaybackRate, setPreviewPlaybackRate] = useState(1)
  const [isPreviewHidden, setIsPreviewHidden] = useState(false)
  const [activePreviewTool, setActivePreviewTool] = useState<PreviewTool>('auto')
  const [waveform, setWaveform] = useState<WaveformData | null>(null)
  const [waveformStatus, setWaveformStatus] = useState<WaveformLoadStatus>('idle')
  const [waveformError, setWaveformError] = useState('')
  const [draftTrimStart, setDraftTrimStart] = useState(0)
  const [draftTrimEnd, setDraftTrimEnd] = useState(0)
  const [activeTrimHandle, setActiveTrimHandle] = useState<TrimHandle | null>(null)
  const [isTrimSaving, setIsTrimSaving] = useState(false)
  const [trimError, setTrimError] = useState('')
  const timelineTrackRef = useRef<HTMLDivElement | null>(null)
  const trimDraftRef = useRef<TrimRange>({ start: 0, end: 0 })
  const effectivePreviewDuration = Math.max(previewDuration, media?.duration ?? 0, 0)
  const playheadPercent =
    effectivePreviewDuration > 0
      ? clampNumber((previewCurrentTime / effectivePreviewDuration) * 100, 0, 100)
      : 0
  const trimStart = media ? clampNumber(draftTrimStart, 0, effectivePreviewDuration) : 0
  const trimEnd = media
    ? clampNumber(draftTrimEnd || effectivePreviewDuration, trimStart, effectivePreviewDuration)
    : 0
  const trimStartPercent =
    effectivePreviewDuration > 0 ? (trimStart / effectivePreviewDuration) * 100 : 0
  const trimEndPercent = effectivePreviewDuration > 0 ? (trimEnd / effectivePreviewDuration) * 100 : 0
  const timelineTicks = useMemo(
    () => createTimelineTicks(effectivePreviewDuration),
    [effectivePreviewDuration]
  )
  const [activeInspectorTool, setActiveInspectorTool] = useState<InspectorTool>('background')
  const [backgroundMode, setBackgroundMode] = useState<BackgroundMode>('wallpaper')
  const [selectedWallpaper, setSelectedWallpaper] = useState(0)
  const [backgroundBlur, setBackgroundBlur] = useState(0)
  const [screenPadding, setScreenPadding] = useState(project?.render.screen.padding ?? 96)
  const [screenRoundedCorners, setScreenRoundedCorners] = useState(
    project?.render.screen.roundedCorners ?? 16
  )
  const [cursorSize, setCursorSize] = useState(project?.render.cursor.size ?? 42)
  const [cursorStyle, setCursorStyle] = useState('teal')
  const [cursorVariant, setCursorVariant] = useState('teal')
  const [alwaysPointerCursor, setAlwaysPointerCursor] = useState(false)
  const [hideCursorWhenIdle, setHideCursorWhenIdle] = useState(
    project?.render.cursor.hideWhenIdle ?? true
  )
  const [loopCursorPosition, setLoopCursorPosition] = useState(
    project?.render.cursor.loopToStart ?? false
  )
  const [hideCursor, setHideCursor] = useState(project?.render.cursor.hidden ?? false)
  const [cameraPosition, setCameraPosition] = useState<CameraPosition>('bottom-right')
  const [cameraSize, setCameraSize] = useState(38)
  const [cameraRoundness, setCameraRoundness] = useState(58)
  const [cameraShape, setCameraShape] = useState<CameraShape>('horizontal')
  const [mirrorCamera, setMirrorCamera] = useState(false)
  const [hideCamera, setHideCamera] = useState(false)
  const [muteMicrophone, setMuteMicrophone] = useState(project?.render.audio.micMuted ?? false)
  const [improveMicrophoneAudio, setImproveMicrophoneAudio] = useState(false)
  const [muteSystemAudio, setMuteSystemAudio] = useState(project?.render.audio.systemMuted ?? false)
  const [backgroundAudioStyle, setBackgroundAudioStyle] = useState('Lo-Fi')
  const [timelineZoom, setTimelineZoom] = useState(14)
  const projectTitle = useMemo(() => createStudioProjectTitle(project), [project])
  const previewBackgroundClass =
    backgroundMode === 'wallpaper'
      ? wallpaperSwatches[selectedWallpaper] ?? wallpaperSwatches[0]
      : `studio-${backgroundMode}-preview`
  const studioCanvasStyle = useMemo(
    () =>
      ({
        '--studio-screen-padding': `${clampNumber(screenPadding / 12, 4, 16)}%`,
        '--studio-screen-radius': `${clampNumber(screenRoundedCorners, 0, 42)}px`,
        '--studio-background-blur': `${clampNumber(backgroundBlur / 8, 0, 10)}px`,
        '--studio-camera-size': `${clampNumber(cameraSize, 20, 70)}%`,
        '--studio-camera-radius': `${clampNumber(cameraRoundness, 0, 72)}px`
      }) as React.CSSProperties,
    [backgroundBlur, cameraRoundness, cameraSize, screenPadding, screenRoundedCorners]
  )

  const randomizeWallpaper = useCallback((): void => {
    setBackgroundMode('wallpaper')
    setSelectedWallpaper(
      (current) =>
        (current + 1 + Math.floor(Math.random() * Math.max(wallpaperSwatches.length - 1, 1))) %
        wallpaperSwatches.length
    )
  }, [])

  const cyclePreviewPlaybackRate = (): void => {
    const playbackRates = [0.75, 1, 1.25, 1.5, 2]
    const currentIndex = playbackRates.indexOf(previewPlaybackRate)
    const nextRate = playbackRates[(currentIndex + 1) % playbackRates.length] ?? 1
    setPreviewPlaybackRate(nextRate)
    if (previewVideoRef.current) {
      previewVideoRef.current.playbackRate = nextRate
    }
  }

  const persistRender = useCallback(
    (update: (render: RenderConfig) => RenderConfig): void => {
      if (!project) return
      void onSaveProject({
        ...project,
        render: update(project.render)
      })
    },
    [onSaveProject, project]
  )

  const commitScreenSettings = useCallback(
    (nextPadding = screenPadding, nextCorners = screenRoundedCorners): void => {
      persistRender((render) => ({
        ...render,
        screen: {
          ...render.screen,
          padding: nextPadding,
          roundedCorners: nextCorners
        }
      }))
    },
    [persistRender, screenPadding, screenRoundedCorners]
  )

  const commitCursorSettings = useCallback(
    (
      nextSize = cursorSize,
      nextHideWhenIdle = hideCursorWhenIdle,
      nextHidden = hideCursor,
      nextLoopToStart = loopCursorPosition
    ): void => {
      persistRender((render) => ({
        ...render,
        cursor: {
          ...render.cursor,
          size: nextSize,
          hideWhenIdle: nextHideWhenIdle,
          hidden: nextHidden,
          loopToStart: nextLoopToStart
        }
      }))
    },
    [cursorSize, hideCursor, hideCursorWhenIdle, loopCursorPosition, persistRender]
  )

  const commitAudioSettings = useCallback(
    (nextMicMuted = muteMicrophone, nextSystemMuted = muteSystemAudio): void => {
      persistRender((render) => ({
        ...render,
        audio: {
          ...render.audio,
          micMuted: nextMicMuted,
          systemMuted: nextSystemMuted
        }
      }))
    },
    [muteMicrophone, muteSystemAudio, persistRender]
  )

  useEffect(() => {
    setPreviewCurrentTime(0)
    setPreviewDuration(media?.duration ?? 0)
    setIsPreviewPlaying(false)
    setIsPreviewLoading(Boolean(screenVideoUrl))
    setPreviewError('')
    setPreviewAspectRatio('16 / 9')
    setIsPreviewHidden(false)
  }, [media?.duration, projectResult?.projectPath, screenVideoUrl])

  useEffect(() => {
    if (previewVideoRef.current) {
      previewVideoRef.current.playbackRate = previewPlaybackRate
    }
  }, [previewPlaybackRate, screenVideoUrl])

  useEffect(() => {
    const nextRange = {
      start: clampNumber(project?.timeline.trimStart ?? 0, 0, media?.duration ?? 0),
      end: clampNumber(
        project?.timeline.trimEnd ?? media?.duration ?? 0,
        project?.timeline.trimStart ?? 0,
        media?.duration ?? 0
      )
    }
    trimDraftRef.current = nextRange
    setDraftTrimStart(nextRange.start)
    setDraftTrimEnd(nextRange.end)
    setTrimError('')
  }, [
    media?.duration,
    project?.timeline.trimEnd,
    project?.timeline.trimStart,
    projectResult?.projectPath
  ])

  useEffect(() => {
    setScreenPadding(project?.render.screen.padding ?? 96)
    setScreenRoundedCorners(project?.render.screen.roundedCorners ?? 16)
    setCursorSize(project?.render.cursor.size ?? 42)
    setHideCursorWhenIdle(project?.render.cursor.hideWhenIdle ?? true)
    setLoopCursorPosition(project?.render.cursor.loopToStart ?? false)
    setHideCursor(project?.render.cursor.hidden ?? false)
    setMuteMicrophone(project?.render.audio.micMuted ?? false)
    setMuteSystemAudio(project?.render.audio.systemMuted ?? false)
  }, [
    project?.render.audio.micMuted,
    project?.render.audio.systemMuted,
    project?.render.cursor.hidden,
    project?.render.cursor.hideWhenIdle,
    project?.render.cursor.loopToStart,
    project?.render.cursor.size,
    project?.render.screen.padding,
    project?.render.screen.roundedCorners,
    projectResult?.projectPath
  ])

  useEffect(() => {
    let canceled = false

    if (!projectResult?.projectPath || !media) {
      setWaveform(null)
      setWaveformStatus('idle')
      setWaveformError('')
      return
    }

    setWaveformStatus('loading')
    setWaveformError('')

    window.snapcast
      .getWaveform(projectResult.projectPath)
      .then((nextWaveform) => {
        if (canceled) return
        setWaveform(nextWaveform)
        setWaveformStatus('ready')
      })
      .catch((error) => {
        if (canceled) return
        setWaveform(null)
        setWaveformStatus('error')
        setWaveformError(formatError(error))
      })

    return () => {
      canceled = true
    }
  }, [media, projectResult?.projectPath])

  const handlePreviewLoadedMetadata = (): void => {
    const video = previewVideoRef.current
    if (!video) return

    const nextDuration =
      Number.isFinite(video.duration) && video.duration > 0 ? video.duration : media?.duration ?? 0
    setPreviewDuration(nextDuration)
    setPreviewCurrentTime(video.currentTime)
    setIsPreviewLoading(false)
    setPreviewError('')

    if (video.videoWidth > 0 && video.videoHeight > 0) {
      setPreviewAspectRatio(`${video.videoWidth} / ${video.videoHeight}`)
    }
  }

  const handlePreviewError = (): void => {
    setIsPreviewLoading(false)
    setIsPreviewPlaying(false)
    setPreviewError('Video file could not be loaded. It may be missing or unsupported.')
  }

  const togglePreviewPlayback = async (): Promise<void> => {
    const video = previewVideoRef.current
    if (!video || previewError) return

    try {
      if (video.paused || video.ended) {
        if (trimEnd > trimStart && (video.ended || video.currentTime < trimStart || video.currentTime >= trimEnd)) {
          video.currentTime = trimStart
        } else if (video.ended) {
          video.currentTime = 0
        }
        await video.play()
      } else {
        video.pause()
      }
    } catch (playbackError) {
      setPreviewError(formatError(playbackError))
      setIsPreviewPlaying(false)
    }
  }

  const seekPreview = (timeSeconds: number): void => {
    const video = previewVideoRef.current
    const clampedTime = clampNumber(timeSeconds, 0, effectivePreviewDuration)
    setPreviewCurrentTime(clampedTime)
    if (video) video.currentTime = clampedTime
  }

  const handlePreviewTimeUpdate = (event: React.SyntheticEvent<HTMLVideoElement>): void => {
    const video = event.currentTarget
    if (trimEnd > trimStart && video.currentTime > trimEnd) {
      video.pause()
      video.currentTime = trimStart
      setPreviewCurrentTime(trimStart)
      setIsPreviewPlaying(false)
      return
    }

    setPreviewCurrentTime(video.currentTime)
  }

  const seekTimelineFromPointer = (clientX: number): void => {
    if (!screenVideoUrl || effectivePreviewDuration <= 0 || previewError) return

    const track = timelineTrackRef.current
    if (!track) return

    const bounds = track.getBoundingClientRect()
    const ratio = clampNumber((clientX - bounds.left) / bounds.width, 0, 1)
    seekPreview(ratio * effectivePreviewDuration)
  }

  const setTrimDraftRange = (range: TrimRange): void => {
    trimDraftRef.current = range
    setDraftTrimStart(range.start)
    setDraftTrimEnd(range.end)
  }

  const trimRangeFromPointer = (handle: TrimHandle, clientX: number): TrimRange => {
    const track = timelineTrackRef.current
    const currentRange = trimDraftRef.current
    if (!track || effectivePreviewDuration <= 0) return currentRange

    const bounds = track.getBoundingClientRect()
    const pointerTime = clampNumber(
      ((clientX - bounds.left) / bounds.width) * effectivePreviewDuration,
      0,
      effectivePreviewDuration
    )
    const minimumGap = Math.min(0.25, effectivePreviewDuration / 2)

    if (handle === 'start') {
      return {
        start: clampNumber(pointerTime, 0, currentRange.end - minimumGap),
        end: currentRange.end
      }
    }

    return {
      start: currentRange.start,
      end: clampNumber(pointerTime, currentRange.start + minimumGap, effectivePreviewDuration)
    }
  }

  const commitTrimRange = async (range: TrimRange): Promise<void> => {
    if (!project || !media) return

    const normalizedRange = {
      start: roundTime(range.start),
      end: roundTime(range.end)
    }
    setTrimDraftRange(normalizedRange)
    setTrimError('')
    setIsTrimSaving(true)

    try {
      await onSaveProject({
        ...project,
        timeline: {
          ...project.timeline,
          trimStart: normalizedRange.start,
          trimEnd: normalizedRange.end
        }
      })
    } catch (error) {
      setTrimError(formatError(error))
    } finally {
      setIsTrimSaving(false)
    }
  }

  const beginTrimDrag = (
    handle: TrimHandle,
    event: React.PointerEvent<HTMLButtonElement>
  ): void => {
    if (!media || effectivePreviewDuration <= 0) return

    event.preventDefault()
    event.stopPropagation()
    setActiveTrimHandle(handle)
    setTrimDraftRange(trimRangeFromPointer(handle, event.clientX))

    const handlePointerMove = (moveEvent: PointerEvent): void => {
      setTrimDraftRange(trimRangeFromPointer(handle, moveEvent.clientX))
    }
    const handlePointerUp = (upEvent: PointerEvent): void => {
      window.removeEventListener('pointermove', handlePointerMove)
      window.removeEventListener('pointerup', handlePointerUp)
      const nextRange = trimRangeFromPointer(handle, upEvent.clientX)
      setTrimDraftRange(nextRange)
      setActiveTrimHandle(null)
      void commitTrimRange(nextRange)
    }

    window.addEventListener('pointermove', handlePointerMove)
    window.addEventListener('pointerup', handlePointerUp)
  }

  if (!project) {
    return (
      <section className="editor-empty">
        <div>
          <p className="eyebrow">Editor</p>
          <h1>No project open</h1>
        </div>
        <div className="empty-actions">
          <button className="primary-button" type="button" onClick={() => void onCreateProject()}>
            New project
          </button>
          <button className="secondary-button" type="button" onClick={onRecord}>
            Record
          </button>
        </div>
        <RecentProjects
          projects={recentProjects}
          onCreateProject={onCreateProject}
          onOpenProject={onOpenProject}
        />
      </section>
    )
  }

  return (
    <section className="studio-editor">
      <header className="studio-titlebar">
        <div className="studio-titlebar-left">
          <WindowControls />
          <button aria-label="Open recordings" className="chrome-icon-button" title="Open recordings" type="button" onClick={onRecord}>
            <StudioIcon name="folder" />
          </button>
          <button aria-label="Delete clip" className="chrome-icon-button" disabled title="Delete clip" type="button">
            <StudioIcon name="trash" />
          </button>
        </div>
        <div className="studio-document-title">{projectTitle}</div>
        <div className="studio-titlebar-right">
          <button
            aria-label="Keyboard shortcuts"
            className="chrome-icon-button"
            title="Keyboard shortcuts"
            type="button"
            onClick={() => setActiveInspectorTool('keyboard')}
          >
            <StudioIcon name="command" />
          </button>
          <span className="studio-toolbar-separator" />
          <button aria-label="Undo" className="chrome-icon-button" disabled title="Undo" type="button">
            <StudioIcon name="undo" />
          </button>
          <button aria-label="Redo" className="chrome-icon-button" disabled title="Redo" type="button">
            <StudioIcon name="redo" />
          </button>
          <span className="studio-toolbar-separator" />
          <button className="studio-presets-button" disabled type="button">
            <StudioIcon name="sparkle" />
            <span>Presets</span>
            <StudioIcon name="chevron-down" />
          </button>
          <span className="studio-toolbar-separator" />
          <button
            aria-label={isPreviewHidden ? 'Show preview' : 'Hide preview'}
            aria-pressed={!isPreviewHidden}
            className="chrome-icon-button"
            title={isPreviewHidden ? 'Show preview' : 'Hide preview'}
            type="button"
            onClick={() => setIsPreviewHidden((current) => !current)}
          >
            <StudioIcon name="eye" />
          </button>
          <button
            aria-label="Playback speed"
            className="chrome-speed-button"
            title="Playback speed"
            type="button"
            onClick={cyclePreviewPlaybackRate}
          >
            <StudioIcon name="gauge" />
            <span>{formatPlaybackRate(previewPlaybackRate)}</span>
          </button>
          <button className="studio-export-button" disabled type="button">
            <StudioIcon name="upload" />
            <span>Export</span>
          </button>
        </div>
      </header>

      <section className="studio-workspace">
        <button aria-label="Add timeline" className="studio-add-button" disabled title="Add timeline" type="button">
          <span />
        </button>

        <section className="studio-preview-area" aria-label="Preview">
          <div className="preview-toolstrip">
            <button
              aria-pressed={activePreviewTool === 'auto'}
              className="preview-tool-button"
              type="button"
              onClick={() => setActivePreviewTool('auto')}
            >
              <StudioIcon name="panel" />
              <span>Auto</span>
              <StudioIcon name="chevron-down" />
            </button>
            <button
              aria-pressed={activePreviewTool === 'crop'}
              className="preview-tool-button"
              type="button"
              onClick={() => setActivePreviewTool('crop')}
            >
              <StudioIcon name="crop" />
              <span>Crop</span>
            </button>
            <button
              aria-pressed={activePreviewTool === 'mask'}
              className="preview-tool-button"
              type="button"
              onClick={() => setActivePreviewTool('mask')}
            >
              <StudioIcon name="mask" />
              <span>Mask</span>
            </button>
          </div>

          <div
            className={`studio-preview-canvas ${previewBackgroundClass}${
              isPreviewHidden ? ' is-preview-hidden' : ''
            }`}
            style={studioCanvasStyle}
          >
            <span className="studio-wallpaper-blur" aria-hidden="true" />
            <div
              className={`studio-screen-card${screenVideoUrl ? ' has-video' : ''}`}
              style={{ aspectRatio: screenVideoUrl ? previewAspectRatio : '16 / 10' }}
            >
              {screenVideoUrl ? (
                <>
                  <video
                    className="preview-video"
                    preload="metadata"
                    ref={previewVideoRef}
                    src={screenVideoUrl}
                    onCanPlay={() => setIsPreviewLoading(false)}
                    onEnded={() => setIsPreviewPlaying(false)}
                    onError={handlePreviewError}
                    onLoadedMetadata={handlePreviewLoadedMetadata}
                    onLoadStart={() => {
                      setIsPreviewLoading(true)
                      setPreviewError('')
                    }}
                    onPause={() => setIsPreviewPlaying(false)}
                    onPlay={() => setIsPreviewPlaying(true)}
                    onTimeUpdate={handlePreviewTimeUpdate}
                  />
                  {isPreviewLoading ? <div className="preview-overlay">Loading media</div> : null}
                  {previewError ? <div className="preview-overlay error">{previewError}</div> : null}
                  {isPreviewHidden && !previewError ? (
                    <div className="preview-overlay muted">Preview hidden</div>
                  ) : null}
                </>
              ) : (
                <>
                  <div className="preview-window-bar" />
                  <div className="preview-content">
                    <strong>{project.name}</strong>
                    <span>{media ? 'Media file unavailable' : 'Blank project'}</span>
                  </div>
                </>
              )}
            </div>
            {cameraVideoUrl && !hideCamera ? (
              <div
                aria-hidden="true"
                className={`studio-camera-overlay ${cameraPosition} ${cameraShape}${
                  mirrorCamera ? ' is-mirrored' : ''
                }`}
              >
                <video
                  className="studio-camera-video"
                  muted
                  playsInline
                  preload="metadata"
                  src={cameraVideoUrl}
                />
              </div>
            ) : null}
            {!hideCursor ? (
              <StudioCursorVisual className="studio-preview-cursor" variant={cursorVariant} />
            ) : null}
          </div>
        </section>

        <aside className="studio-inspector-rail" aria-label="Editor settings categories">
          {inspectorTools.map((tool) => (
            <button
              aria-label={tool.label}
              aria-pressed={activeInspectorTool === tool.id}
              className={activeInspectorTool === tool.id ? 'is-active' : ''}
              key={tool.id}
              title={tool.label}
              type="button"
              onClick={() => setActiveInspectorTool(tool.id)}
            >
              <StudioIcon name={tool.icon} />
            </button>
          ))}
        </aside>

        <StudioInspectorPanel
          activeTool={activeInspectorTool}
          alwaysPointerCursor={alwaysPointerCursor}
          backgroundAudioStyle={backgroundAudioStyle}
          backgroundBlur={backgroundBlur}
          backgroundMode={backgroundMode}
          cameraPosition={cameraPosition}
          cameraRoundness={cameraRoundness}
          cameraShape={cameraShape}
          cameraSize={cameraSize}
          cursorSize={cursorSize}
          cursorStyle={cursorStyle}
          cursorVariant={cursorVariant}
          hideCamera={hideCamera}
          hideCursor={hideCursor}
          hideCursorWhenIdle={hideCursorWhenIdle}
          improveMicrophoneAudio={improveMicrophoneAudio}
          loopCursorPosition={loopCursorPosition}
          mirrorCamera={mirrorCamera}
          muteMicrophone={muteMicrophone}
          muteSystemAudio={muteSystemAudio}
          screenPadding={screenPadding}
          screenRoundedCorners={screenRoundedCorners}
          selectedWallpaper={selectedWallpaper}
          hasCameraTrack={Boolean(cameraVideoUrl)}
          onAlwaysPointerCursorChange={setAlwaysPointerCursor}
          onBackgroundAudioStyleChange={setBackgroundAudioStyle}
          onBackgroundBlurChange={setBackgroundBlur}
          onBackgroundModeChange={setBackgroundMode}
          onBackgroundRandomize={randomizeWallpaper}
          onCameraPositionChange={setCameraPosition}
          onCameraRoundnessChange={setCameraRoundness}
          onCameraShapeChange={setCameraShape}
          onCameraSizeChange={setCameraSize}
          onCommitCursorSettings={commitCursorSettings}
          onCommitScreenSettings={commitScreenSettings}
          onCursorSizeChange={setCursorSize}
          onCursorStyleChange={setCursorStyle}
          onCursorVariantChange={setCursorVariant}
          onHideCameraChange={setHideCamera}
          onHideCursorChange={(checked) => {
            setHideCursor(checked)
            persistRender((render) => ({
              ...render,
              cursor: {
                ...render.cursor,
                hidden: checked,
                hideWhenIdle: hideCursorWhenIdle,
                loopToStart: loopCursorPosition,
                size: cursorSize
              }
            }))
          }}
          onHideCursorWhenIdleChange={(checked) => {
            setHideCursorWhenIdle(checked)
            persistRender((render) => ({
              ...render,
              cursor: {
                ...render.cursor,
                hidden: hideCursor,
                hideWhenIdle: checked,
                loopToStart: loopCursorPosition,
                size: cursorSize
              }
            }))
          }}
          onImproveMicrophoneAudioChange={setImproveMicrophoneAudio}
          onLoopCursorPositionChange={(checked) => {
            setLoopCursorPosition(checked)
            persistRender((render) => ({
              ...render,
              cursor: {
                ...render.cursor,
                hidden: hideCursor,
                hideWhenIdle: hideCursorWhenIdle,
                loopToStart: checked,
                size: cursorSize
              }
            }))
          }}
          onMirrorCameraChange={setMirrorCamera}
          onMuteMicrophoneChange={(checked) => {
            setMuteMicrophone(checked)
            commitAudioSettings(checked, muteSystemAudio)
          }}
          onMuteSystemAudioChange={(checked) => {
            setMuteSystemAudio(checked)
            commitAudioSettings(muteMicrophone, checked)
          }}
          onScreenPaddingChange={setScreenPadding}
          onScreenRoundedCornersChange={setScreenRoundedCorners}
          onSelectedWallpaperChange={setSelectedWallpaper}
        />
      </section>

      <section className="studio-timeline" aria-label="Timeline">
        <div className="studio-timeline-controls">
          <button className="studio-visible-timeline" type="button">
            <StudioIcon name="panel" />
            <span>1 visible timeline</span>
            <StudioIcon name="chevron-down" />
          </button>
          <div className="studio-transport">
            <button
              aria-label="Previous marker"
              type="button"
              onClick={() => seekPreview(Math.max(previewCurrentTime - 5, trimStart))}
            >
              <span className="transport-previous" />
            </button>
            <button
              aria-label={isPreviewPlaying ? 'Pause preview' : 'Play preview'}
              disabled={!screenVideoUrl || Boolean(previewError)}
              title={isPreviewPlaying ? 'Pause' : 'Play'}
              type="button"
              onClick={() => void togglePreviewPlayback()}
            >
              <StudioIcon name={isPreviewPlaying ? 'pause' : 'play'} />
            </button>
            <button
              aria-label="Next marker"
              type="button"
              onClick={() => seekPreview(Math.min(previewCurrentTime + 5, trimEnd || effectivePreviewDuration))}
            >
              <span className="transport-next" />
            </button>
          </div>
          <div className="studio-timeline-tools">
            <button aria-label="Split" disabled title="Split" type="button">
              <StudioIcon name="scissors" />
            </button>
            <span className="studio-toolbar-separator" />
            <button aria-label="Audio zoom" disabled title="Audio zoom" type="button">
              <StudioIcon name="audio" />
            </button>
            <button aria-label="Timeline zoom" title="Timeline zoom" type="button">
              <StudioIcon name="search" />
            </button>
            <span className="studio-speed-label">{formatPlaybackRate(previewPlaybackRate)}</span>
            <input
              aria-label="Timeline zoom amount"
              max="100"
              min="0"
              style={
                {
                  '--studio-slider-progress': `${timelineZoom}%`
                } as React.CSSProperties
              }
              type="range"
              value={timelineZoom}
              onChange={(event) => setTimelineZoom(Number(event.currentTarget.value))}
            />
          </div>
        </div>
        <div className="studio-time-ruler" aria-hidden="true">
          {timelineTicks.map((tick) => (
            <span
              className="time-ruler-tick"
              key={`${tick.timeSeconds}-${tick.positionPercent}`}
              style={{ left: `${tick.positionPercent}%` }}
            >
              <i />
              <em>{formatDuration(tick.timeSeconds * 1000)}</em>
            </span>
          ))}
        </div>
        <div
          className={`studio-timeline-track${activeTrimHandle ? ' is-trimming' : ''}`}
          ref={timelineTrackRef}
          onClick={(event) => seekTimelineFromPointer(event.clientX)}
        >
          <div
            className="studio-timeline-clip"
            style={{
              left: `${trimStartPercent}%`,
              width: media ? `${Math.max(trimEndPercent - trimStartPercent, 0)}%` : '18%'
            }}
            title={media?.screenVideoPath ?? 'Blank clip'}
          >
            <WaveformView error={waveformError} loadStatus={waveformStatus} waveform={waveform} />
            <span className="studio-clip-label">Clip</span>
            <span className="studio-clip-meta">
              {media
                ? `${formatDuration((trimEnd - trimStart) * 1000)}  ${formatPlaybackRate(previewPlaybackRate)}`
                : `0:00  ${formatPlaybackRate(previewPlaybackRate)}`}
            </span>
          </div>
          <div className="timeline-playhead" style={{ left: `${playheadPercent}%` }} />
        </div>
        <div className="studio-zoom-lane">
          <span>{trimError || (isTrimSaving ? 'Saving trim' : 'Click or drag to add zoom on cursor')}</span>
          <i />
        </div>
      </section>
    </section>
  )
}

interface StudioInspectorPanelProps {
  activeTool: InspectorTool
  alwaysPointerCursor: boolean
  backgroundAudioStyle: string
  backgroundBlur: number
  backgroundMode: BackgroundMode
  cameraPosition: CameraPosition
  cameraRoundness: number
  cameraShape: CameraShape
  cameraSize: number
  cursorSize: number
  cursorStyle: string
  cursorVariant: string
  hideCamera: boolean
  hideCursor: boolean
  hideCursorWhenIdle: boolean
  hasCameraTrack: boolean
  improveMicrophoneAudio: boolean
  loopCursorPosition: boolean
  mirrorCamera: boolean
  muteMicrophone: boolean
  muteSystemAudio: boolean
  screenPadding: number
  screenRoundedCorners: number
  selectedWallpaper: number
  onAlwaysPointerCursorChange: (checked: boolean) => void
  onBackgroundAudioStyleChange: (style: string) => void
  onBackgroundBlurChange: (value: number) => void
  onBackgroundModeChange: (mode: BackgroundMode) => void
  onBackgroundRandomize: () => void
  onCameraPositionChange: (position: CameraPosition) => void
  onCameraRoundnessChange: (value: number) => void
  onCameraShapeChange: (shape: CameraShape) => void
  onCameraSizeChange: (value: number) => void
  onCommitCursorSettings: (
    size?: number,
    hideWhenIdle?: boolean,
    hidden?: boolean,
    loopToStart?: boolean
  ) => void
  onCommitScreenSettings: (padding?: number, roundedCorners?: number) => void
  onCursorSizeChange: (value: number) => void
  onCursorStyleChange: (style: string) => void
  onCursorVariantChange: (variant: string) => void
  onHideCameraChange: (checked: boolean) => void
  onHideCursorChange: (checked: boolean) => void
  onHideCursorWhenIdleChange: (checked: boolean) => void
  onImproveMicrophoneAudioChange: (checked: boolean) => void
  onLoopCursorPositionChange: (checked: boolean) => void
  onMirrorCameraChange: (checked: boolean) => void
  onMuteMicrophoneChange: (checked: boolean) => void
  onMuteSystemAudioChange: (checked: boolean) => void
  onScreenPaddingChange: (value: number) => void
  onScreenRoundedCornersChange: (value: number) => void
  onSelectedWallpaperChange: (index: number) => void
}

function StudioInspectorPanel(props: StudioInspectorPanelProps): React.JSX.Element {
  const {
    activeTool,
    alwaysPointerCursor,
    backgroundAudioStyle,
    backgroundBlur,
    backgroundMode,
    cameraPosition,
    cameraRoundness,
    cameraShape,
    cameraSize,
    cursorSize,
    cursorStyle,
    cursorVariant,
    hideCamera,
    hideCursor,
    hideCursorWhenIdle,
    hasCameraTrack,
    improveMicrophoneAudio,
    loopCursorPosition,
    mirrorCamera,
    muteMicrophone,
    muteSystemAudio,
    screenPadding,
    screenRoundedCorners,
    selectedWallpaper,
    onAlwaysPointerCursorChange,
    onBackgroundAudioStyleChange,
    onBackgroundBlurChange,
    onBackgroundModeChange,
    onBackgroundRandomize,
    onCameraPositionChange,
    onCameraRoundnessChange,
    onCameraShapeChange,
    onCameraSizeChange,
    onCommitCursorSettings,
    onCommitScreenSettings,
    onCursorSizeChange,
    onCursorStyleChange,
    onCursorVariantChange,
    onHideCameraChange,
    onHideCursorChange,
    onHideCursorWhenIdleChange,
    onImproveMicrophoneAudioChange,
    onLoopCursorPositionChange,
    onMirrorCameraChange,
    onMuteMicrophoneChange,
    onMuteSystemAudioChange,
    onScreenPaddingChange,
    onScreenRoundedCornersChange,
    onSelectedWallpaperChange
  } = props

  return (
    <aside className="studio-settings-panel">
      {activeTool === 'background' ? (
        <div className="studio-settings-scroll">
          <h2>Background</h2>
          <div className="studio-segmented-control" role="tablist" aria-label="Background type">
            {backgroundModes.map((mode) => (
              <button
                aria-selected={backgroundMode === mode}
                key={mode}
                role="tab"
                type="button"
                onClick={() => onBackgroundModeChange(mode)}
              >
                {capitalize(mode)}
              </button>
            ))}
          </div>

          {backgroundMode === 'wallpaper' ? (
            <>
              <h3>Wallpaper</h3>
              <div className="studio-chip-row" aria-label="Wallpaper groups">
                {wallpaperCategories.map((category) => (
                  <button
                    aria-pressed={category === 'macOS'}
                    className={category === 'star' ? 'studio-chip is-icon' : 'studio-chip'}
                    key={category}
                    type="button"
                  >
                    {category === 'star' ? <span className="star-outline" /> : category}
                  </button>
                ))}
              </div>
              <button className="studio-random-button" type="button" onClick={onBackgroundRandomize}>
                <StudioIcon name="sparkle" />
                <span>Pick random wallpaper</span>
              </button>
              <div className="wallpaper-grid" aria-label="Wallpaper thumbnails">
                {wallpaperSwatches.map((swatch, index) => (
                  <button
                    aria-label={`Wallpaper ${index + 1}`}
                    aria-pressed={selectedWallpaper === index}
                    className={`wallpaper-thumb ${swatch}`}
                    key={swatch}
                    type="button"
                    onClick={() => onSelectedWallpaperChange(index)}
                  />
                ))}
              </div>
            </>
          ) : (
            <BackgroundModePanel mode={backgroundMode} />
          )}

          <StudioSlider
            label="Background blur"
            max={80}
            min={0}
            value={backgroundBlur}
            onChange={onBackgroundBlurChange}
          />
          <div className="studio-divider" />
          <StudioSlider
            label="Padding"
            max={180}
            min={0}
            value={screenPadding}
            onChange={onScreenPaddingChange}
            onCommit={() => onCommitScreenSettings()}
            onReset={() => {
              onScreenPaddingChange(96)
              onCommitScreenSettings(96, screenRoundedCorners)
            }}
          />
          <StudioSlider
            label="Rounded corners"
            max={42}
            min={0}
            value={screenRoundedCorners}
            onChange={onScreenRoundedCornersChange}
            onCommit={() => onCommitScreenSettings()}
            onReset={() => {
              onScreenRoundedCornersChange(16)
              onCommitScreenSettings(screenPadding, 16)
            }}
          />
        </div>
      ) : null}

      {activeTool === 'cursor' ? (
        <div className="studio-settings-scroll">
          <StudioSlider
            label="Cursor size"
            max={96}
            min={20}
            value={cursorSize}
            onChange={onCursorSizeChange}
            onCommit={() => onCommitCursorSettings()}
            onReset={() => {
              onCursorSizeChange(42)
              onCommitCursorSettings(42, hideCursorWhenIdle, hideCursor, loopCursorPosition)
            }}
          />
          <h3>Cursor style</h3>
          <div className="cursor-style-row">
            {cursorStyleOptions.map((style) => (
              <button
                aria-label={`${style} cursor`}
                aria-pressed={cursorStyle === style}
                className={`cursor-style-option ${style}`}
                key={style}
                type="button"
                onClick={() => onCursorStyleChange(style)}
              >
                <StudioCursorVisual variant={style === 'outline' ? 'outline' : style === 'teal' ? 'teal' : 'white'} />
              </button>
            ))}
          </div>
          <p className="studio-muted-label">Variant</p>
          <div className="cursor-variant-row">
            {cursorVariantOptions.map((variant) => (
              <button
                aria-label={`${variant} cursor variant`}
                aria-pressed={cursorVariant === variant}
                className={`cursor-variant-option ${variant}`}
                key={variant}
                type="button"
                onClick={() => onCursorVariantChange(variant)}
              >
                <StudioCursorVisual variant={variant} />
              </button>
            ))}
          </div>
          <StudioToggle
            checked={alwaysPointerCursor}
            description="Don't change cursor, even if selecting text, etc."
            label="Always use pointer cursor"
            onChange={onAlwaysPointerCursorChange}
          />
          <div className="studio-divider" />
          <StudioToggle
            checked={hideCursorWhenIdle}
            label="Hide cursor if not moving"
            onChange={onHideCursorWhenIdleChange}
          />
          <StudioToggle
            checked={loopCursorPosition}
            description="Near the end of the video, cursor will move back to its initial position"
            label="Loop cursor position"
            onChange={onLoopCursorPositionChange}
          />
          <StudioToggle
            checked={hideCursor}
            icon="eye"
            label="Hide cursor"
            onChange={onHideCursorChange}
          />
        </div>
      ) : null}

      {activeTool === 'camera' ? (
        <div className="studio-settings-scroll">
          <div className="camera-layout-heading">
            <StudioIcon name="camera" />
            <h2>Dynamic camera layout</h2>
            <button aria-label="Camera layout options" type="button">
              <StudioIcon name="chevron-down" />
            </button>
          </div>
          {!hasCameraTrack ? (
            <p className="studio-inline-status">No camera track in this recording.</p>
          ) : null}
          <h3>Camera position</h3>
          <div className="camera-position-grid" aria-label="Camera position">
            {cameraPositions.map((position) => (
              <button
                aria-label={position.replace('-', ' ')}
                aria-pressed={cameraPosition === position}
                key={position}
                type="button"
                onClick={() => onCameraPositionChange(position)}
              >
                <span />
              </button>
            ))}
          </div>
          <div className="studio-divider" />
          <StudioSlider
            label="Camera size"
            max={70}
            min={20}
            value={cameraSize}
            onChange={onCameraSizeChange}
            onReset={() => onCameraSizeChange(38)}
          />
          <StudioSlider
            label="Roundness"
            max={72}
            min={0}
            value={cameraRoundness}
            onChange={onCameraRoundnessChange}
            onReset={() => onCameraRoundnessChange(58)}
          />
          <h3>Shape</h3>
          <div className="studio-segmented-control camera-shapes" role="tablist" aria-label="Camera shape">
            {cameraShapes.map((shape) => (
              <button
                aria-selected={cameraShape === shape}
                key={shape}
                role="tab"
                type="button"
                onClick={() => onCameraShapeChange(shape)}
              >
                {capitalize(shape)}
              </button>
            ))}
          </div>
          <div className="studio-divider" />
          <StudioToggle checked={mirrorCamera} label="Mirror horizontally" onChange={onMirrorCameraChange} />
          <StudioToggle
            checked={hideCamera || !hasCameraTrack}
            disabled={!hasCameraTrack}
            icon="eye"
            label="Hide camera"
            onChange={onHideCameraChange}
          />
        </div>
      ) : null}

      {activeTool === 'audio' ? (
        <div className="studio-settings-scroll">
          <p className="studio-muted-label">Microphone</p>
          <StudioToggle checked={muteMicrophone} label="Mute microphone" onChange={onMuteMicrophoneChange} />
          <StudioToggle
            checked={improveMicrophoneAudio}
            description="Reduce microphone recording noise and normalize volume"
            label="Improve microphone audio"
            onChange={onImproveMicrophoneAudioChange}
          />
          <div className="studio-divider" />
          <p className="studio-muted-label">System audio</p>
          <StudioToggle checked={muteSystemAudio} label="Mute system audio" onChange={onMuteSystemAudioChange} />
          <div className="studio-divider" />
          <p className="studio-muted-label">Background audio</p>
          <div className="background-audio-grid">
            {backgroundAudioStyles.map((style) => (
              <button
                aria-pressed={backgroundAudioStyle === style}
                className="studio-chip"
                key={style}
                type="button"
                onClick={() => onBackgroundAudioStyleChange(style)}
              >
                {style}
              </button>
            ))}
          </div>
          <div className="studio-divider" />
          <button className="studio-add-audio-button" type="button">
            <StudioIcon name="audio" />
            <span>Add background audio</span>
          </button>
        </div>
      ) : null}

      {activeTool === 'captions' || activeTool === 'keyboard' || activeTool === 'motion' ? (
        <div className="studio-settings-scroll">
          <h2>{activeTool === 'captions' ? 'Captions' : activeTool === 'keyboard' ? 'Keyboard shortcuts' : 'Motion path'}</h2>
          <p className="studio-panel-placeholder">
            {activeTool === 'captions'
              ? 'Caption styling will live here.'
              : activeTool === 'keyboard'
                ? 'Shortcut overlays will live here.'
                : 'Manual zoom and cursor path controls will live here.'}
          </p>
        </div>
      ) : null}
    </aside>
  )
}

function BackgroundModePanel({ mode }: { mode: BackgroundMode }): React.JSX.Element {
  if (mode === 'gradient') {
    return (
      <div className="background-mode-panel">
        <h3>Gradient</h3>
        <div className="wallpaper-grid compact" aria-label="Gradient presets">
          {['wallpaper-cyan', 'wallpaper-lime', 'wallpaper-sunrise', 'wallpaper-orange'].map(
            (swatch) => (
              <button
                aria-label={swatch.replace('wallpaper-', '')}
                className={`wallpaper-thumb ${swatch}`}
                key={swatch}
                type="button"
              />
            )
          )}
        </div>
      </div>
    )
  }

  if (mode === 'color') {
    return (
      <div className="background-mode-panel">
        <h3>Color</h3>
        <div className="color-swatch-row" aria-label="Color presets">
          {['#11141b', '#e7ecf5', '#203a59', '#57633f', '#7a4b62'].map((color) => (
            <button
              aria-label={color}
              key={color}
              style={{ background: color }}
              type="button"
            />
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="background-mode-panel">
      <h3>Image</h3>
      <button className="studio-image-drop" type="button">
        Choose image
      </button>
    </div>
  )
}

function StudioCursorVisual({ className, variant }: StudioCursorVisualProps): React.JSX.Element {
  return (
    <svg
      aria-hidden="true"
      className={`studio-cursor-visual ${className ?? ''} ${variant}`}
      viewBox="0 0 64 72"
    >
      <path className="cursor-shadow" d="M11 5 54 35 34 39 45 62 34 68 23 45 8 61z" />
      <path className="cursor-fill" d="M8 2 51 32 31 36 42 59 31 65 20 42 5 58z" />
      <path className="cursor-edge" d="M8 2 51 32 31 36 42 59 31 65 20 42 5 58z" />
    </svg>
  )
}

function StudioSlider({
  disabled,
  label,
  max,
  min,
  value,
  onChange,
  onCommit,
  onReset
}: StudioSliderProps): React.JSX.Element {
  return (
    <label className="studio-slider">
      <span>{label}</span>
      <span
        className="studio-slider-row"
        style={
          {
            '--studio-slider-progress': `${clampNumber(((value - min) / (max - min)) * 100, 0, 100)}%`
          } as React.CSSProperties
        }
      >
        <input
          disabled={disabled}
          max={max}
          min={min}
          type="range"
          value={value}
          onBlur={onCommit}
          onChange={(event) => onChange(Number(event.currentTarget.value))}
          onPointerUp={onCommit}
        />
        {onReset ? (
          <button disabled={disabled} type="button" onClick={onReset}>
            Reset
          </button>
        ) : null}
      </span>
    </label>
  )
}

function StudioToggle({
  checked,
  description,
  disabled,
  icon,
  label,
  onChange
}: StudioToggleProps): React.JSX.Element {
  return (
    <label className="studio-toggle-row">
      <span className="studio-toggle-copy">
        <span className="studio-toggle-title">
          {icon ? <StudioIcon name={icon} /> : null}
          <span>{label}</span>
        </span>
        {description ? <small>{description}</small> : null}
      </span>
      <input
        checked={checked}
        disabled={disabled}
        type="checkbox"
        onChange={(event) => onChange(event.currentTarget.checked)}
      />
      <span className="studio-switch" aria-hidden="true" />
    </label>
  )
}

function WindowControls(): React.JSX.Element {
  return (
    <span className="traffic-lights" aria-label="Window controls">
      <button
        aria-label="Close window"
        className="red"
        type="button"
        onClick={() => void window.snapcast.closeWindow()}
      />
      <button
        aria-label="Minimize window"
        className="yellow"
        type="button"
        onClick={() => void window.snapcast.minimizeWindow()}
      />
      <button
        aria-label="Toggle fullscreen"
        className="green"
        type="button"
        onClick={() => void window.snapcast.toggleWindowFullscreen()}
      />
    </span>
  )
}

function StudioIcon({ name }: { name: IconName }): React.JSX.Element {
  const common = {
    fill: 'none',
    stroke: 'currentColor',
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    strokeWidth: 2
  }

  return (
    <svg aria-hidden="true" viewBox="0 0 24 24">
      {name === 'audio' ? (
        <>
          <path {...common} d="M4 10v4h4l5 4V6l-5 4H4z" />
          <path {...common} d="M16 9a4 4 0 0 1 0 6" />
        </>
      ) : null}
      {name === 'background' ? (
        <>
          <rect {...common} height="15" rx="2" width="15" x="4.5" y="4.5" />
          <path {...common} d="M8 2.5v4M16 2.5v4M8 17.5v4M16 17.5v4M2.5 8h4M2.5 16h4M17.5 8h4M17.5 16h4" />
        </>
      ) : null}
      {name === 'camera' ? (
        <>
          <path {...common} d="M6 17h12a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-2l-2-2h-4L8 7H6a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2z" />
          <circle {...common} cx="12" cy="12" r="3" />
        </>
      ) : null}
      {name === 'captions' ? (
        <>
          <rect {...common} height="14" rx="2" width="18" x="3" y="4" />
          <path {...common} d="M7 10h4M7 14h10M13 10h4" />
        </>
      ) : null}
      {name === 'chevron-down' ? <path {...common} d="m6 9 6 6 6-6" /> : null}
      {name === 'command' ? (
        <path {...common} d="M9 9H7a3 3 0 1 1 3-3v12a3 3 0 1 1-3-3h10a3 3 0 1 1-3 3V6a3 3 0 1 1 3 3H9z" />
      ) : null}
      {name === 'crop' ? <path {...common} d="M7 3v14h14M3 7h14v14" /> : null}
      {name === 'cursor' ? (
        <path
          d="M6 3.5 18.5 13l-6.2 1.2 3.2 5.8-2.9 1.6-3.1-5.8-4 4.7L6 3.5z"
          fill="currentColor"
          stroke="currentColor"
          strokeLinejoin="round"
          strokeWidth="1.5"
        />
      ) : null}
      {name === 'eye' ? (
        <>
          <path {...common} d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12z" />
          <circle {...common} cx="12" cy="12" r="3" />
        </>
      ) : null}
      {name === 'folder' ? (
        <path {...common} d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z" />
      ) : null}
      {name === 'gauge' ? (
        <>
          <path {...common} d="M5 17a8 8 0 1 1 14 0" />
          <path {...common} d="m12 13 4-5" />
          <path {...common} d="M8 17h8" />
        </>
      ) : null}
      {name === 'keyboard' ? (
        <>
          <rect {...common} height="12" rx="2" width="18" x="3" y="6" />
          <path {...common} d="M7 10h.01M10 10h.01M13 10h.01M16 10h.01M8 14h8" />
        </>
      ) : null}
      {name === 'mask' ? (
        <>
          <rect {...common} height="12" rx="3" width="18" x="3" y="7" />
          <path {...common} d="M7 13h4M13 13h4" />
        </>
      ) : null}
      {name === 'motion' ? <path {...common} d="M5 6c8 0 5 12 14 12M5 6h2M19 18h-2" /> : null}
      {name === 'panel' ? (
        <>
          <rect {...common} height="14" rx="2" width="18" x="3" y="5" />
          <path {...common} d="M8 5v14" />
        </>
      ) : null}
      {name === 'pause' ? (
        <>
          <path {...common} d="M8 6v12" />
          <path {...common} d="M16 6v12" />
        </>
      ) : null}
      {name === 'play' ? (
        <path {...common} d="M9 6v12l9-6-9-6z" />
      ) : null}
      {name === 'redo' ? <path {...common} d="M20 7v6h-6M20 13a8 8 0 0 0-14-5" /> : null}
      {name === 'scissors' ? (
        <>
          <circle {...common} cx="6" cy="7" r="2" />
          <circle {...common} cx="6" cy="17" r="2" />
          <path {...common} d="M8 8.5 20 3M8 15.5 20 21M8 12h5" />
        </>
      ) : null}
      {name === 'search' ? (
        <>
          <circle {...common} cx="11" cy="11" r="6" />
          <path {...common} d="m16 16 4 4" />
        </>
      ) : null}
      {name === 'sparkle' ? <path {...common} d="M12 2v5M12 17v5M4.9 4.9l3.5 3.5M15.6 15.6l3.5 3.5M2 12h5M17 12h5M4.9 19.1l3.5-3.5M15.6 8.4l3.5-3.5" /> : null}
      {name === 'trash' ? (
        <>
          <path {...common} d="M4 7h16M10 11v6M14 11v6M6 7l1 14h10l1-14M9 7V4h6v3" />
        </>
      ) : null}
      {name === 'undo' ? <path {...common} d="M4 7v6h6M4 13a8 8 0 0 1 14-5" /> : null}
      {name === 'upload' ? (
        <>
          <path {...common} d="M12 16V4M7 9l5-5 5 5" />
          <path {...common} d="M5 15v4h14v-4" />
        </>
      ) : null}
    </svg>
  )
}

interface WaveformViewProps {
  error: string
  loadStatus: WaveformLoadStatus
  waveform: WaveformData | null
}

function WaveformView({ error, loadStatus, waveform }: WaveformViewProps): React.JSX.Element | null {
  if (loadStatus === 'idle') return null

  if (loadStatus === 'error') {
    return <div className="timeline-waveform-message">{error || 'Waveform unavailable'}</div>
  }

  if (loadStatus === 'ready' && waveform?.status === 'unavailable') {
    return <div className="timeline-waveform-message">{waveform.error ?? 'Waveform unavailable'}</div>
  }

  const peaks = loadStatus === 'loading' ? createPlaceholderWaveform() : waveform?.peaks ?? []
  const isSilent = waveform?.status === 'silent'

  return (
    <div
      aria-hidden="true"
      className={`timeline-waveform${loadStatus === 'loading' ? ' is-loading' : ''}${
        isSilent ? ' is-silent' : ''
      }`}
      style={{ gridTemplateColumns: `repeat(${Math.max(peaks.length, 1)}, minmax(1px, 1fr))` }}
    >
      {peaks.map((peak, index) => (
        <i
          key={`${index}-${peak}`}
          style={{ height: `${Math.max(isSilent ? 4 : 8, Math.round(peak * 100))}%` }}
        />
      ))}
    </div>
  )
}

interface RecentProjectsProps {
  projects: RecentProject[]
  onCreateProject: () => Promise<void>
  onOpenProject: (projectPath: string) => Promise<void>
}

function RecentProjects({
  projects,
  onCreateProject,
  onOpenProject
}: RecentProjectsProps): React.JSX.Element {
  return (
    <section className="recent-projects">
      <div className="panel-heading">
        <div>
          <p className="eyebrow">Projects</p>
          <h2>Recent</h2>
        </div>
        <button className="secondary-button" type="button" onClick={() => void onCreateProject()}>
          New project
        </button>
      </div>
      {projects.length > 0 ? (
        <div className="recent-grid">
          {projects.map((project) => (
            <button
              className="recent-card"
              disabled={project.missing}
              key={project.projectPath}
              type="button"
              onClick={() => void onOpenProject(project.projectPath)}
            >
              <strong>{project.name}</strong>
              <span>{project.missing ? 'Missing' : formatShortDate(project.updatedAt)}</span>
            </button>
          ))}
        </div>
      ) : (
        <p className="muted-copy">No recent projects.</p>
      )}
    </section>
  )
}

function createChunkRecorder(stream: MediaStream, candidates: string[]): ChunkRecorder {
  const mimeType = candidates.find((candidate) => MediaRecorder.isTypeSupported(candidate)) ?? ''
  const chunks: Blob[] = []
  const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined)

  recorder.ondataavailable = (event) => {
    if (event.data.size > 0) {
      chunks.push(event.data)
    }
  }

  return {
    mimeType: mimeType || recorder.mimeType,
    recorder,
    chunks,
    stop: () =>
      new Promise((resolve) => {
        recorder.onstop = () => {
          resolve(new Blob(chunks, { type: mimeType || recorder.mimeType }))
        }

        if (recorder.state === 'inactive') {
          resolve(new Blob(chunks, { type: mimeType || recorder.mimeType }))
          return
        }

        recorder.stop()
      })
  }
}

async function blobToSerializedBlob(
  blob: Blob,
  name: string,
  fallbackMimeType: string
): Promise<SerializedBlob> {
  return {
    name,
    mimeType: blob.type || fallbackMimeType,
    data: await blob.arrayBuffer()
  }
}

async function safeStopInputLog(): Promise<void> {
  try {
    await window.snapcast.stopInputLog()
  } catch {
    // Best effort cleanup after failed recording startup.
  }
}

function stopTracks(stream: MediaStream | null): void {
  stream?.getTracks().forEach((track) => track.stop())
}

function getCaptureSourceType(
  recordingMode: RecordingMode,
  source: CaptureSource
): 'display' | 'window' | 'area' {
  if (recordingMode === 'area') return 'area'
  return source.kind === 'screen' ? 'display' : 'window'
}

function areaOverlayStyle(source: CaptureSource, crop: Rect): React.CSSProperties {
  if (!source.bounds) return {}
  const safeCrop = ensureAreaCrop(crop, source.bounds)
  return {
    left: `${(safeCrop.x / source.bounds.width) * 100}%`,
    top: `${(safeCrop.y / source.bounds.height) * 100}%`,
    width: `${(safeCrop.width / source.bounds.width) * 100}%`,
    height: `${(safeCrop.height / source.bounds.height) * 100}%`
  }
}

function ensureAreaCrop(crop: Rect, bounds: Rect): Rect {
  if (bounds.width <= 0 || bounds.height <= 0) {
    return { x: 0, y: 0, width: 32, height: 32 }
  }

  const fallback = createDefaultAreaCrop(bounds)
  const width = clampNumber(
    Number.isFinite(crop.width) ? Math.round(crop.width) : fallback.width,
    32,
    bounds.width
  )
  const height = clampNumber(
    Number.isFinite(crop.height) ? Math.round(crop.height) : fallback.height,
    32,
    bounds.height
  )

  return {
    x: clampNumber(Number.isFinite(crop.x) ? Math.round(crop.x) : fallback.x, 0, bounds.width - width),
    y: clampNumber(Number.isFinite(crop.y) ? Math.round(crop.y) : fallback.y, 0, bounds.height - height),
    width,
    height
  }
}

function createDefaultAreaCrop(bounds: Rect): Rect {
  const width = Math.round(bounds.width * 0.72)
  const height = Math.min(Math.round(width * (9 / 16)), Math.round(bounds.height * 0.72))
  return {
    x: Math.round((bounds.width - width) / 2),
    y: Math.round((bounds.height - height) / 2),
    width,
    height
  }
}

function clampNumber(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), Math.max(min, max))
}

function roundTime(value: number): number {
  return Math.round(value * 100) / 100
}

function getPermissionWarnings(permissions: PermissionStatusSnapshot): string[] {
  const warnings: string[] = []

  if (permissions.screen !== 'granted') {
    warnings.push('Screen capture needs permission.')
  }
  if (permissions.microphone === 'denied' || permissions.microphone === 'restricted') {
    warnings.push('Microphone is blocked.')
  }
  if (permissions.camera === 'denied' || permissions.camera === 'restricted') {
    warnings.push('Camera is blocked.')
  }
  if (!permissions.accessibilityTrusted) {
    warnings.push('Input hooks need Accessibility access.')
  }

  return warnings
}

function snapshotMediaTracks(tracks: MediaStreamTrack[]): MediaTrackSnapshot[] {
  return tracks.map((track) => ({
    kind: track.kind,
    label: track.label,
    enabled: track.enabled,
    muted: track.muted,
    readyState: track.readyState,
    settings: sanitizeTrackSettings(track.getSettings())
  }))
}

function sanitizeTrackSettings(
  settings: MediaTrackSettings
): Record<string, string | number | boolean | null> {
  return Object.fromEntries(
    Object.entries(settings).filter(([key, value]) => {
      if (key === 'deviceId' || key === 'groupId') return false
      return (
        typeof value === 'string' ||
        typeof value === 'number' ||
        typeof value === 'boolean' ||
        value === null
      )
    })
  )
}

function statusLabel(status: RecordingStatus, durationMs: number): string {
  if (status === 'recording') return `Recording ${formatDuration(durationMs)}`
  if (status === 'preparing') return 'Preparing capture'
  if (status === 'saving') return 'Saving sample'
  if (status === 'saved') return 'Sample saved'
  if (status === 'error') return 'Needs attention'
  return 'Idle'
}

function formatDuration(durationMs: number): string {
  const totalSeconds = Math.floor(durationMs / 1000)
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return `${minutes}:${seconds.toString().padStart(2, '0')}`
}

function formatPlaybackRate(rate: number): string {
  return `${Number.isInteger(rate) ? rate.toFixed(0) : rate.toString()}x`
}

function createTimelineTicks(durationSeconds: number): TimelineTick[] {
  if (durationSeconds <= 0) {
    return [{ timeSeconds: 0, positionPercent: 0 }]
  }

  const divisions = durationSeconds <= 30 ? 4 : durationSeconds <= 120 ? 5 : 6
  return Array.from({ length: divisions + 1 }, (_, index) => {
    const ratio = index / divisions
    return {
      timeSeconds: durationSeconds * ratio,
      positionPercent: ratio * 100
    }
  })
}

function createPlaceholderWaveform(): number[] {
  return Array.from({ length: 80 }, (_, index) => {
    const value = 0.14 + Math.abs(Math.sin(index * 0.64)) * 0.18
    return Number(value.toFixed(4))
  })
}

function createStudioProjectTitle(project: SnapcastProject | null): string {
  if (!project) return 'Built-in Retina Display . screenstudio'

  const date = new Date(project.createdAt)
  const safeDate = Number.isNaN(date.getTime()) ? '' : formatStudioTitleDate(date)
  return `Built-in Retina Display ${safeDate} . screenstudio`
}

function formatStudioTitleDate(date: Date): string {
  const year = date.getFullYear()
  const month = `${date.getMonth() + 1}`.padStart(2, '0')
  const day = `${date.getDate()}`.padStart(2, '0')
  const hour = `${date.getHours()}`.padStart(2, '0')
  const minute = `${date.getMinutes()}`.padStart(2, '0')
  const second = `${date.getSeconds()}`.padStart(2, '0')
  return `${year}-${month}-${day} ${hour}:${minute}:${second}`
}

function capitalize(value: string): string {
  return value.length > 0 ? `${value[0].toUpperCase()}${value.slice(1)}` : value
}

function formatShortDate(value: string): string {
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  }).format(new Date(value))
}

function formatError(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
)
