import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import ReactDOM from 'react-dom/client'
import type { ProjectOpenResult, RecentProject, SnapcastProject } from '../../shared/projectSchema'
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

type AppView = 'recorder' | 'editor'
type RecordingMode = 'display' | 'window' | 'area'
type RecordingStatus = 'idle' | 'preparing' | 'recording' | 'saving' | 'saved' | 'error'
type TrimHandle = 'start' | 'end'
type WaveformLoadStatus = 'idle' | 'loading' | 'ready' | 'error'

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
    <main className="app-shell">
      <header className="app-topbar">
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
            aria-selected={activeView === 'editor'}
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

      {projectError ? <p className="error-box">{projectError}</p> : null}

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
  const previewVideoRef = useRef<HTMLVideoElement | null>(null)
  const [previewCurrentTime, setPreviewCurrentTime] = useState(0)
  const [previewDuration, setPreviewDuration] = useState(0)
  const [isPreviewPlaying, setIsPreviewPlaying] = useState(false)
  const [isPreviewLoading, setIsPreviewLoading] = useState(Boolean(screenVideoUrl))
  const [previewError, setPreviewError] = useState('')
  const [previewAspectRatio, setPreviewAspectRatio] = useState('16 / 9')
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

  useEffect(() => {
    setPreviewCurrentTime(0)
    setPreviewDuration(media?.duration ?? 0)
    setIsPreviewPlaying(false)
    setIsPreviewLoading(Boolean(screenVideoUrl))
    setPreviewError('')
    setPreviewAspectRatio('16 / 9')
  }, [media?.duration, projectResult?.projectPath, screenVideoUrl])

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
    <section className="editor-grid">
      <aside className="tool-rail" aria-label="Editor tools">
        <button aria-label="Select" title="Select" type="button">
          V
        </button>
        <button aria-label="Zoom" title="Zoom" type="button">
          Z
        </button>
        <button aria-label="Cursor" title="Cursor" type="button">
          C
        </button>
        <button aria-label="Cut" title="Cut" type="button">
          X
        </button>
      </aside>

      <section className="preview-stage" aria-label="Preview">
        <div className="preview-canvas">
          <div
            className={`preview-frame${screenVideoUrl ? ' has-video' : ''}`}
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
        </div>
      </section>

      <aside className="settings-panel">
        <p className="eyebrow">Settings</p>
        <h2>Project</h2>
        <dl className="settings-list">
          <div>
            <dt>Duration</dt>
            <dd>{media ? formatDuration(media.duration * 1000) : '0:00'}</dd>
          </div>
          <div>
            <dt>Trim</dt>
            <dd>
              {media
                ? `${formatDuration(trimStart * 1000)} - ${formatDuration(trimEnd * 1000)}`
                : '0:00 - 0:00'}
            </dd>
          </div>
          <div>
            <dt>Canvas</dt>
            <dd>
              {project.render.canvas.width} x {project.render.canvas.height}
            </dd>
          </div>
          <div>
            <dt>Audio</dt>
            <dd>
              {media?.trackSummary?.micAudio ?? 0} mic / {media?.trackSummary?.systemAudio ?? 0}{' '}
              system
            </dd>
          </div>
          <div>
            <dt>Updated</dt>
            <dd>{formatShortDate(project.updatedAt)}</dd>
          </div>
        </dl>
      </aside>

      <section className="timeline-panel" aria-label="Timeline">
        <div className="timeline-heading">
          <strong>{project.name}</strong>
          <span>
            {trimError
              ? trimError
              : isTrimSaving
                ? 'Saving trim'
                : media
                  ? formatDuration(previewDuration * 1000)
                  : 'No media'}
          </span>
        </div>
        <div className="preview-controls">
          <button
            aria-label={isPreviewPlaying ? 'Pause preview' : 'Play preview'}
            className="transport-button"
            disabled={!screenVideoUrl || Boolean(previewError)}
            title={isPreviewPlaying ? 'Pause' : 'Play'}
            type="button"
            onClick={() => void togglePreviewPlayback()}
          >
            {isPreviewPlaying ? '||' : '>'}
          </button>
          <span>{formatDuration(previewCurrentTime * 1000)}</span>
          <input
            aria-label="Preview position"
            className="timeline-scrubber"
            disabled={!screenVideoUrl || effectivePreviewDuration <= 0 || Boolean(previewError)}
            max={Math.max(effectivePreviewDuration, 0)}
            min={0}
            step={0.01}
            type="range"
            value={Math.min(previewCurrentTime, effectivePreviewDuration || 0)}
            onChange={(event) => seekPreview(Number(event.currentTarget.value))}
          />
          <span>{formatDuration(effectivePreviewDuration * 1000)}</span>
        </div>
        <div className="time-ruler" aria-hidden="true">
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
          className={`timeline-track${activeTrimHandle ? ' is-trimming' : ''}`}
          ref={timelineTrackRef}
          onClick={(event) => seekTimelineFromPointer(event.clientX)}
        >
          {media ? (
            <div
              className="timeline-selection"
              style={{
                left: `${trimStartPercent}%`,
                width: `${Math.max(trimEndPercent - trimStartPercent, 0)}%`
              }}
            />
          ) : null}
          <WaveformView
            error={waveformError}
            loadStatus={waveformStatus}
            waveform={waveform}
          />
          <div
            className="timeline-clip"
            style={{ width: media ? '100%' : '18%' }}
            title={media?.screenVideoPath ?? 'Blank clip'}
          />
          <div className="timeline-play-progress" style={{ width: `${playheadPercent}%` }} />
          {media ? (
            <>
              <button
                aria-label="Start trim"
                className="timeline-trim-handle start"
                disabled={isTrimSaving}
                style={{ left: `${trimStartPercent}%` }}
                title="Start trim"
                type="button"
                onPointerDown={(event) => beginTrimDrag('start', event)}
              />
              <button
                aria-label="End trim"
                className="timeline-trim-handle end"
                disabled={isTrimSaving}
                style={{ left: `${trimEndPercent}%` }}
                title="End trim"
                type="button"
                onPointerDown={(event) => beginTrimDrag('end', event)}
              />
            </>
          ) : null}
          <div className="timeline-playhead" style={{ left: `${playheadPercent}%` }} />
        </div>
      </section>
    </section>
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
