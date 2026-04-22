import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import ReactDOM from 'react-dom/client'
import type { ProjectOpenResult, RecentProject } from '../../shared/projectSchema'
import type {
  CaptureSource,
  InputEventLog,
  MediaTrackSnapshot,
  PermissionStatusSnapshot,
  Phase0SaveResult,
  RuntimeVersions,
  SerializedBlob
} from '../../shared/types'
import './styles.css'

type AppView = 'recorder' | 'editor'
type RecordingStatus = 'idle' | 'preparing' | 'recording' | 'saving' | 'saved' | 'error'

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
  const [selectedSourceId, setSelectedSourceId] = useState('')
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

  const selectedSource = useMemo(
    () => sources.find((source) => source.id === selectedSourceId) ?? sources[0],
    [selectedSourceId, sources]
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
            sourceType: selectedSource.kind === 'screen' ? 'display' : 'window',
            sourceId: selectedSource.id,
            sourceName: selectedSource.name,
            bounds: selectedSource.bounds,
            scaleFactor: selectedSource.scaleFactor,
            fps: 60,
            startedAtMonotonicMs: 0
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

              <div className="source-grid">
                {sources.map((source) => (
                  <button
                    className={`source-card ${source.id === selectedSource?.id ? 'selected' : ''}`}
                    key={source.id}
                    type="button"
                    onClick={() => setSelectedSourceId(source.id)}
                  >
                    <img src={source.thumbnailDataUrl} alt="" />
                    <span>{source.name}</span>
                    <small>{source.kind}</small>
                  </button>
                ))}
              </div>
            </section>

            <aside className="panel controls-panel">
              <p className="eyebrow">Step 2</p>
              <h2>Record test</h2>

              {permissions ? (
                <div className="permission-grid" aria-label="Permission status">
                  <span>Mic: {permissions.microphone}</span>
                  <span>Screen: {permissions.screen}</span>
                  <span>
                    Accessibility: {permissions.accessibilityTrusted ? 'trusted' : 'not trusted'}
                  </span>
                </div>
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

              <div className={`status-pill ${status}`}>{statusLabel(status, durationMs)}</div>

              {canRecord ? (
                <button className="primary-button" type="button" onClick={startRecording}>
                  Start recording
                </button>
              ) : (
                <button className="danger-button" type="button" onClick={stopRecording}>
                  Stop and save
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

interface EditorShellProps {
  projectResult: ProjectOpenResult | null
  recentProjects: RecentProject[]
  onCreateProject: () => Promise<void>
  onOpenProject: (projectPath: string) => Promise<void>
  onRecord: () => void
}

function EditorShell({
  projectResult,
  recentProjects,
  onCreateProject,
  onOpenProject,
  onRecord
}: EditorShellProps): React.JSX.Element {
  const project = projectResult?.project ?? null
  const media = project?.media ?? null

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
          <div className="preview-frame">
            <div className="preview-window-bar" />
            <div className="preview-content">
              <strong>{project.name}</strong>
              <span>{media ? media.screenVideoPath : 'Blank project'}</span>
            </div>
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
          <span>{media ? formatDuration(media.duration * 1000) : 'No media'}</span>
        </div>
        <div className="timeline-track">
          <div
            className="timeline-clip"
            style={{ width: media ? '100%' : '18%' }}
            title={media?.screenVideoPath ?? 'Blank clip'}
          />
        </div>
      </section>
    </section>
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
