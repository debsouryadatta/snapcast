import {
  app,
  BrowserWindow,
  desktopCapturer,
  ipcMain,
  protocol,
  screen,
  session,
  shell,
  systemPreferences
} from 'electron'
import { createReadStream } from 'node:fs'
import fs from 'node:fs/promises'
import path from 'node:path'
import { performance } from 'node:perf_hooks'
import { Readable } from 'node:stream'
import { fileURLToPath } from 'node:url'
import { SNAPCAST_MEDIA_PROTOCOL, mediaUrlToFilePath } from './media/mediaProtocol'
import { getProjectWaveform } from './media/waveform'
import { savePhase0ProjectBundle } from './projects/projectBundle'
import { createBlankProject, listRecentProjects, openProject, saveProject } from './projects/projectStore'
import type { ProjectCreateRequest, ProjectSaveRequest } from '../shared/projectSchema'
import type {
  CaptureSource,
  ClickSample,
  InputEventLog,
  KeySample,
  Phase0RecordingPayload,
  Phase0SaveResult,
  PermissionStatusSnapshot,
  PreferredSourceRequest,
  ScrollSample
} from '../shared/types'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

let mainWindow: BrowserWindow | null = null
let preferredSource: PreferredSourceRequest | null = null

app.setName('Snapcast')
app.setPath('userData', path.join(app.getPath('appData'), 'snapcast'))

protocol.registerSchemesAsPrivileged([
  {
    scheme: SNAPCAST_MEDIA_PROTOCOL,
    privileges: {
      standard: true,
      secure: true,
      stream: true,
      supportFetchAPI: true
    }
  }
])

class InputTracker {
  private cursorTimer: NodeJS.Timeout | null = null
  private startedAtPerformanceMs = 0
  private hook: any = null
  private hookAvailable = false
  private fallbackUsed = false
  private error: string | undefined
  private runId = 0
  private readonly log: InputEventLog = {
    cursor: [],
    clicks: [],
    scrolls: [],
    keys: [],
    tracker: {
      startedAtUnixMs: 0,
      hookAvailable: false,
      fallbackUsed: false
    }
  }

  start(): void {
    this.stop()
    const currentRunId = ++this.runId
    this.startedAtPerformanceMs = performance.now()
    this.log.cursor = []
    this.log.clicks = []
    this.log.scrolls = []
    this.log.keys = []
    this.log.tracker = {
      startedAtUnixMs: Date.now(),
      hookAvailable: false,
      fallbackUsed: false
    }
    this.error = undefined
    this.fallbackUsed = false
    this.hookAvailable = false

    this.cursorTimer = setInterval(() => {
      const point = screen.getCursorScreenPoint()
      this.log.cursor.push({
        t: this.elapsedSeconds(),
        globalX: point.x,
        globalY: point.y
      })
    }, 16)

    this.startNativeHook(currentRunId)
  }

  stop(): InputEventLog {
    this.runId++

    if (this.cursorTimer) {
      clearInterval(this.cursorTimer)
      this.cursorTimer = null
    }

    if (this.hook) {
      try {
        this.hook.off?.('mousedown', this.handleMouseDown)
        this.hook.off?.('click', this.handleMouseDown)
        this.hook.off?.('wheel', this.handleWheel)
        this.hook.off?.('keydown', this.handleKeyDown)
        this.hook.stop?.()
      } catch (error) {
        this.error = error instanceof Error ? error.message : String(error)
      }
    }

    this.log.tracker.stoppedAtUnixMs = Date.now()
    this.log.tracker.hookAvailable = this.hookAvailable
    this.log.tracker.fallbackUsed = this.fallbackUsed
    if (this.error) {
      this.log.tracker.error = this.error
    }

    return structuredClone(this.log)
  }

  private startNativeHook(runId: number): void {
    if (process.platform === 'darwin' && !systemPreferences.isTrustedAccessibilityClient(false)) {
      this.fallbackUsed = true
      this.error = 'macOS Accessibility permission is not trusted; global click/key hooks are unavailable.'
      this.log.tracker.fallbackUsed = true
      this.log.tracker.error = this.error
      return
    }

    const timeout = setTimeout(() => {
      if (runId !== this.runId || this.hookAvailable) return
      this.fallbackUsed = true
      this.error = 'uiohook-napi did not initialize within 750ms; using cursor polling fallback.'
      this.log.tracker.fallbackUsed = true
      this.log.tracker.error = this.error
    }, 750)

    void import('uiohook-napi')
      .then((module) => {
        clearTimeout(timeout)
        if (runId !== this.runId) return

        this.hook = module.uIOhook
        this.hook.on('mousedown', this.handleMouseDown)
        this.hook.on('click', this.handleMouseDown)
        this.hook.on('wheel', this.handleWheel)
        this.hook.on('keydown', this.handleKeyDown)
        this.hook.start()
        this.hookAvailable = true
        this.log.tracker.hookAvailable = true
      })
      .catch((error) => {
        clearTimeout(timeout)
        if (runId !== this.runId) return

        this.fallbackUsed = true
        this.error = error instanceof Error ? error.message : String(error)
        this.log.tracker.fallbackUsed = true
        this.log.tracker.error = this.error
      })
  }

  private elapsedSeconds(): number {
    return (performance.now() - this.startedAtPerformanceMs) / 1000
  }

  private handleMouseDown = (event: { x: number; y: number; button?: number }): void => {
    const sample: ClickSample = {
      t: this.elapsedSeconds(),
      globalX: event.x,
      globalY: event.y,
      button: mapMouseButton(event.button)
    }
    const previous = this.log.clicks.at(-1)
    if (
      previous &&
      Math.abs(previous.t - sample.t) < 0.05 &&
      previous.globalX === sample.globalX &&
      previous.globalY === sample.globalY &&
      previous.button === sample.button
    ) {
      return
    }

    this.log.clicks.push(sample)
  }

  private handleWheel = (event: { x: number; y: number; amount?: number; rotation?: number }): void => {
    const sample: ScrollSample = {
      t: this.elapsedSeconds(),
      globalX: event.x,
      globalY: event.y,
      deltaX: 0,
      deltaY: event.amount ?? event.rotation ?? 0
    }
    this.log.scrolls.push(sample)
  }

  private handleKeyDown = (event: { keycode?: number }): void => {
    const sample: KeySample = {
      t: this.elapsedSeconds(),
      keycode: event.keycode ?? -1
    }
    this.log.keys.push(sample)
  }
}

const inputTracker = new InputTracker()

function mapMouseButton(button: number | undefined): ClickSample['button'] {
  if (button === 1) return 'left'
  if (button === 2) return 'right'
  if (button === 3) return 'middle'
  return 'unknown'
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 960,
    minHeight: 680,
    title: 'Snapcast',
    frame: process.platform !== 'darwin',
    backgroundColor: '#101114',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.mjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  })

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show()
  })

  if (process.env.ELECTRON_RENDERER_URL) {
    mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'))
  }
}

function setupDisplayMediaHandler(): void {
  session.defaultSession.setDisplayMediaRequestHandler(async (_request, callback) => {
    const sources = await desktopCapturer.getSources({
      types: ['screen', 'window'],
      thumbnailSize: { width: 0, height: 0 }
    })

    const selectedSource =
      sources.find((source) => source.id === preferredSource?.sourceId) ?? sources[0]

    if (!selectedSource) {
      callback({} as never)
      return
    }

    callback({
      video: selectedSource,
      audio: preferredSource?.includeSystemAudio ? 'loopback' : undefined
    } as never)
  })
}

async function setupMediaProtocolHandler(): Promise<void> {
  if (protocol.isProtocolHandled(SNAPCAST_MEDIA_PROTOCOL)) return

  protocol.handle(SNAPCAST_MEDIA_PROTOCOL, async (request) => {
    try {
      const filePath = mediaUrlToFilePath(request.url)
      if (!isPathInside(path.join(app.getPath('userData'), 'projects'), filePath)) {
        return new Response('Not found', { status: 404 })
      }

      return createMediaFileResponse(filePath, request)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Media request failed.'
      return new Response(message, { status: 404 })
    }
  })
}

async function createMediaFileResponse(filePath: string, request: Request): Promise<Response> {
  const stats = await fs.stat(filePath)
  if (!stats.isFile()) {
    return new Response('Not found', { status: 404 })
  }

  const headers = new Headers({
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'no-store',
    'Content-Type': mediaContentType(filePath)
  })

  if (request.method === 'HEAD') {
    headers.set('Content-Length', String(stats.size))
    return new Response(null, { headers })
  }

  const range = parseByteRange(request.headers.get('range'), stats.size)
  if (request.headers.has('range') && !range) {
    return new Response(null, {
      status: 416,
      headers: new Headers({
        'Content-Range': `bytes */${stats.size}`
      })
    })
  }

  const start = range?.start ?? 0
  const end = range?.end ?? Math.max(stats.size - 1, 0)
  const contentLength = Math.max(end - start + 1, 0)
  headers.set('Content-Length', String(contentLength))

  if (range) {
    headers.set('Content-Range', `bytes ${start}-${end}/${stats.size}`)
  }

  return new Response(Readable.toWeb(createReadStream(filePath, { start, end })) as ReadableStream, {
    status: range ? 206 : 200,
    headers
  })
}

function parseByteRange(
  rangeHeader: string | null,
  fileSize: number
): { start: number; end: number } | null {
  if (!rangeHeader || fileSize <= 0) return null

  const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader)
  if (!match) return null

  const [, startValue, endValue] = match
  if (!startValue && !endValue) return null

  if (!startValue) {
    const suffixLength = Number(endValue)
    if (!Number.isFinite(suffixLength) || suffixLength <= 0) return null
    return {
      start: Math.max(fileSize - suffixLength, 0),
      end: fileSize - 1
    }
  }

  const start = Number(startValue)
  const end = endValue ? Number(endValue) : fileSize - 1
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start >= fileSize || end < start) {
    return null
  }

  return {
    start,
    end: Math.min(end, fileSize - 1)
  }
}

function mediaContentType(filePath: string): string {
  switch (path.extname(filePath).toLowerCase()) {
    case '.webm':
      return 'video/webm'
    case '.mp4':
      return 'video/mp4'
    case '.mov':
      return 'video/quicktime'
    case '.m4a':
      return 'audio/mp4'
    case '.mp3':
      return 'audio/mpeg'
    case '.wav':
      return 'audio/wav'
    default:
      return 'application/octet-stream'
  }
}

function setupIpc(): void {
  ipcMain.handle('window:close', () => {
    BrowserWindow.getFocusedWindow()?.close()
  })

  ipcMain.handle('window:minimize', () => {
    BrowserWindow.getFocusedWindow()?.minimize()
  })

  ipcMain.handle('window:toggle-fullscreen', () => {
    const window = BrowserWindow.getFocusedWindow()
    if (!window) return
    window.setFullScreen(!window.isFullScreen())
  })

  ipcMain.handle('runtime:get-versions', () => ({
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node,
    v8: process.versions.v8
  }))

  ipcMain.handle('permissions:get-status', (): PermissionStatusSnapshot => {
    return {
      microphone: getMediaAccessStatus('microphone'),
      camera: getMediaAccessStatus('camera'),
      screen: getMediaAccessStatus('screen' as never),
      systemAudio: 'uses-screen-capture-permission',
      accessibilityTrusted:
        process.platform === 'darwin'
          ? systemPreferences.isTrustedAccessibilityClient(false)
          : true
    }
  })

  ipcMain.handle('permissions:open-settings', () => openSystemSettings())

  ipcMain.handle('capture:list-sources', async (): Promise<CaptureSource[]> => {
    const sources = await desktopCapturer.getSources({
      types: ['screen', 'window'],
      thumbnailSize: { width: 320, height: 180 },
      fetchWindowIcons: true
    })
    const displays = screen.getAllDisplays()

    return sources.map((source) => {
      const display = displays.find((candidate) => String(candidate.id) === source.display_id)

      return {
        id: source.id,
        name: source.name,
        kind: source.id.startsWith('screen:') ? 'screen' : 'window',
        thumbnailDataUrl: source.thumbnail.toDataURL(),
        displayId: source.display_id,
        bounds: display?.bounds,
        scaleFactor: display?.scaleFactor
      }
    })
  })

  ipcMain.handle('capture:set-preferred-source', (_event, request: unknown) => {
    preferredSource = validatePreferredSourceRequest(request)
  })

  ipcMain.handle('input:start-log', () => {
    inputTracker.start()
  })

  ipcMain.handle('input:stop-log', () => inputTracker.stop())

  ipcMain.handle('phase0:save-recording', async (_event, payload: unknown) => {
    return savePhase0ProjectBundle(app.getPath('userData'), validatePhase0RecordingPayload(payload))
  })

  ipcMain.handle('project:create', (_event, request: unknown = {}) =>
    createBlankProject(app.getPath('userData'), validateProjectCreateRequest(request))
  )

  ipcMain.handle('project:open', (_event, projectPath: unknown) =>
    openProject(app.getPath('userData'), validateString(projectPath, 'projectPath'))
  )

  ipcMain.handle('project:save', (_event, request: unknown) => {
    const saveRequest = validateProjectSaveRequest(request)
    return saveProject(app.getPath('userData'), saveRequest.projectPath, saveRequest.project)
  })

  ipcMain.handle('project:list-recents', () => listRecentProjects(app.getPath('userData')))

  ipcMain.handle('waveform:get', (_event, projectPath: unknown) =>
    getProjectWaveform(validateString(projectPath, 'projectPath'))
  )

  ipcMain.handle('file:reveal', (_event, filePath: unknown) => {
    shell.showItemInFolder(validateString(filePath, 'filePath'))
  })
}

function getMediaAccessStatus(mediaType: 'microphone' | 'camera' | never): string {
  try {
    return systemPreferences.getMediaAccessStatus(mediaType)
  } catch (error) {
    return error instanceof Error ? `unavailable: ${error.message}` : 'unavailable'
  }
}

async function openSystemSettings(): Promise<void> {
  if (process.platform === 'darwin') {
    const result = await shell.openPath('/System/Applications/System Settings.app')
    if (!result) return

    await shell.openPath('/System/Applications/System Preferences.app')
    return
  }

  await shell.openExternal('app-settings:')
}

function validatePreferredSourceRequest(value: unknown): PreferredSourceRequest {
  assertObject(value, 'preferred source request')
  return {
    sourceId: validateString(value.sourceId, 'sourceId'),
    includeSystemAudio: validateBoolean(value.includeSystemAudio, 'includeSystemAudio')
  }
}

function validatePhase0RecordingPayload(value: unknown): Phase0RecordingPayload {
  assertObject(value, 'recording payload')
  assertObject(value.screen, 'screen')
  assertObject(value.metadata, 'metadata')
  assertObject(value.inputEvents, 'inputEvents')

  return value as unknown as Phase0RecordingPayload
}

function validateProjectCreateRequest(value: unknown): ProjectCreateRequest {
  assertObject(value, 'project create request')
  const name = value.name
  if (name !== undefined && typeof name !== 'string') {
    throw new Error('Invalid project create request: name must be a string.')
  }

  return { name }
}

function validateProjectSaveRequest(value: unknown): ProjectSaveRequest {
  assertObject(value, 'project save request')
  assertObject(value.project, 'project')
  return {
    projectPath: validateString(value.projectPath, 'projectPath'),
    project: value.project as unknown as ProjectSaveRequest['project']
  }
}

function validateString(value: unknown, fieldName: string): string {
  if (typeof value !== 'string' || value.length === 0) {
    throw new Error(`Invalid IPC payload: ${fieldName} must be a non-empty string.`)
  }

  return value
}

function validateBoolean(value: unknown, fieldName: string): boolean {
  if (typeof value !== 'boolean') {
    throw new Error(`Invalid IPC payload: ${fieldName} must be a boolean.`)
  }

  return value
}

function assertObject(value: unknown, name: string): asserts value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) {
    throw new Error(`Invalid IPC payload: ${name} must be an object.`)
  }
}

function isPathInside(parentPath: string, childPath: string): boolean {
  const relativePath = path.relative(parentPath, childPath)
  return Boolean(relativePath) && !relativePath.startsWith('..') && !path.isAbsolute(relativePath)
}

app.whenReady().then(async () => {
  await setupMediaProtocolHandler()
  setupDisplayMediaHandler()
  setupIpc()
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow()
    }
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

app.on('before-quit', () => {
  inputTracker.stop()
})
