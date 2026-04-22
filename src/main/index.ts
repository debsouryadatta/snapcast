import {
  app,
  BrowserWindow,
  desktopCapturer,
  ipcMain,
  screen,
  session,
  shell,
  systemPreferences
} from 'electron'
import fs from 'node:fs/promises'
import path from 'node:path'
import { performance } from 'node:perf_hooks'
import { fileURLToPath } from 'node:url'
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
    minWidth: 1080,
    minHeight: 720,
    title: 'Snapcast',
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

function setupIpc(): void {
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
      accessibilityTrusted:
        process.platform === 'darwin'
          ? systemPreferences.isTrustedAccessibilityClient(false)
          : true
    }
  })

  ipcMain.handle('capture:list-sources', async (): Promise<CaptureSource[]> => {
    const sources = await desktopCapturer.getSources({
      types: ['screen', 'window'],
      thumbnailSize: { width: 320, height: 180 },
      fetchWindowIcons: true
    })

    return sources.map((source) => ({
      id: source.id,
      name: source.name,
      kind: source.id.startsWith('screen:') ? 'screen' : 'window',
      thumbnailDataUrl: source.thumbnail.toDataURL(),
      displayId: source.display_id
    }))
  })

  ipcMain.handle('capture:set-preferred-source', (_event, request: PreferredSourceRequest) => {
    preferredSource = request
  })

  ipcMain.handle('input:start-log', () => {
    inputTracker.start()
  })

  ipcMain.handle('input:stop-log', () => inputTracker.stop())

  ipcMain.handle(
    'phase0:save-recording',
    async (_event, payload: Phase0RecordingPayload): Promise<Phase0SaveResult> => {
      const folderName = new Date(payload.metadata.startedAtUnixMs)
        .toISOString()
        .replace(/[:.]/g, '-')
      const folderPath = path.join(app.getPath('userData'), 'phase-0-recordings', folderName)
      await fs.mkdir(folderPath, { recursive: true })

      const screenPath = path.join(folderPath, payload.screen.name)
      await fs.writeFile(screenPath, toBuffer(payload.screen.data))

      let micPath: string | undefined
      if (payload.mic) {
        micPath = path.join(folderPath, payload.mic.name)
        await fs.writeFile(micPath, toBuffer(payload.mic.data))
      }

      const metadataPath = path.join(folderPath, 'metadata.json')
      await fs.writeFile(
        metadataPath,
        JSON.stringify(
          {
            ...payload.metadata,
            inputEvents: payload.inputEvents
          },
          null,
          2
        )
      )

      return {
        folderPath,
        screenPath,
        micPath,
        metadataPath
      }
    }
  )

  ipcMain.handle('file:reveal', (_event, filePath: string) => {
    shell.showItemInFolder(filePath)
  })
}

function getMediaAccessStatus(mediaType: 'microphone' | 'camera' | never): string {
  try {
    return systemPreferences.getMediaAccessStatus(mediaType)
  } catch (error) {
    return error instanceof Error ? `unavailable: ${error.message}` : 'unavailable'
  }
}

function toBuffer(data: ArrayBuffer | Uint8Array): Buffer {
  if (data instanceof Uint8Array) {
    return Buffer.from(data)
  }

  return Buffer.from(new Uint8Array(data))
}

app.whenReady().then(() => {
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
