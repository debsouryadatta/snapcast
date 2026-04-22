import cp from 'node:child_process'
import fs from 'node:fs/promises'
import path from 'node:path'
import { performance } from 'node:perf_hooks'
import { once } from 'node:events'
import ffmpeg from 'ffmpeg-static'

const args = parseArgs(process.argv.slice(2))
const width = Number(args.width ?? 1280)
const height = Number(args.height ?? 720)
const fps = Number(args.fps ?? 30)
const duration = Number(args.duration ?? 5)
const includeGif = args.gif !== 'false'
const totalFrames = Math.max(1, Math.round(duration * fps))
const outputDir = path.resolve(args.output ?? 'exports/phase0-spike')
const stamp = new Date().toISOString().replace(/[:.]/g, '-')
const mp4Path = path.join(outputDir, `synthetic-${width}x${height}-${fps}fps-${stamp}.mp4`)
const gifPath = includeGif
  ? path.join(outputDir, `synthetic-${width}x${height}-${fps}fps-${stamp}.gif`)
  : undefined
const metricsPath = path.join(outputDir, `synthetic-${width}x${height}-${fps}fps-${stamp}.json`)
let activeFfmpegProcess = null
let cancelled = false
let peakRssBytes = process.memoryUsage().rss

process.once('SIGINT', () => {
  cancelled = true
  activeFfmpegProcess?.kill('SIGINT')
})

await fs.mkdir(outputDir, { recursive: true })

const startedAt = performance.now()
await encodeMp4()
const mp4FinishedAt = performance.now()
if (includeGif) {
  await encodeGif()
}
const finishedAt = performance.now()

const metrics = {
  width,
  height,
  fps,
  duration,
  totalFrames,
  mp4Path,
  gifPath,
  mp4SizeMb: await fileSizeMb(mp4Path),
  gifSizeMb: gifPath ? await fileSizeMb(gifPath) : undefined,
  mp4Seconds: roundSeconds(mp4FinishedAt - startedAt),
  totalSeconds: roundSeconds(finishedAt - startedAt),
  realtimeMultiplier: roundNumber((finishedAt - startedAt) / 1000 / duration),
  peakRssMb: bytesToMb(peakRssBytes),
  generatedAt: new Date().toISOString()
}

await fs.writeFile(metricsPath, `${JSON.stringify(metrics, null, 2)}\n`)
console.log(JSON.stringify({ ...metrics, metricsPath }, null, 2))

async function encodeMp4() {
  const ffmpegProcess = cp.spawn(ffmpeg, [
    '-y',
    '-f',
    'rawvideo',
    '-pix_fmt',
    'rgb24',
    '-s',
    `${width}x${height}`,
    '-r',
    String(fps),
    '-i',
    'pipe:0',
    '-an',
    '-c:v',
    'libx264',
    '-preset',
    'veryfast',
    '-crf',
    '18',
    '-pix_fmt',
    'yuv420p',
    '-movflags',
    '+faststart',
    mp4Path
  ])
  activeFfmpegProcess = ffmpegProcess

  let stderr = ''
  let stdinError = null
  ffmpegProcess.stderr.on('data', (chunk) => {
    stderr += chunk.toString()
  })
  ffmpegProcess.stdin.on('error', (error) => {
    stdinError = error
  })

  for (let frame = 0; frame < totalFrames; frame++) {
    if (cancelled) break
    const buffer = renderFrame(frame / fps)
    recordMemory()
    try {
      if (!ffmpegProcess.stdin.write(buffer)) {
        await once(ffmpegProcess.stdin, 'drain')
      }
    } catch (error) {
      if (!cancelled) throw error
      break
    }
    if (stdinError && !cancelled) throw stdinError
  }

  if (!ffmpegProcess.stdin.destroyed) {
    ffmpegProcess.stdin.end()
  }
  const [exitCode] = await once(ffmpegProcess, 'close')
  activeFfmpegProcess = null
  if (cancelled) {
    await fs.rm(mp4Path, { force: true })
    console.error('Export cancelled.')
    process.exit(130)
  }
  if (exitCode !== 0) {
    throw new Error(`FFmpeg MP4 export failed with code ${exitCode}\n${stderr}`)
  }
}

async function encodeGif() {
  const palettePath = path.join(outputDir, `palette-${stamp}.png`)
  await runFfmpeg([
    '-y',
    '-i',
    mp4Path,
    '-vf',
    `fps=${Math.min(fps, 15)},scale=${Math.min(width, 960)}:-1:flags=lanczos,palettegen`,
    palettePath
  ])
  await runFfmpeg([
    '-y',
    '-i',
    mp4Path,
    '-i',
    palettePath,
    '-lavfi',
    `fps=${Math.min(fps, 15)},scale=${Math.min(width, 960)}:-1:flags=lanczos[x];[x][1:v]paletteuse`,
    gifPath
  ])
  await fs.rm(palettePath, { force: true })
}

function renderFrame(time) {
  const buffer = Buffer.allocUnsafe(width * height * 3)
  drawBackground(buffer)

  const progress = time / duration
  const zoomWave = easeInOut(Math.sin(progress * Math.PI))
  const zoom = 1 + zoomWave * 0.28
  const screenW = Math.round(width * 0.68 * zoom)
  const screenH = Math.round(height * 0.62 * zoom)
  const focusX = Math.sin(progress * Math.PI * 2) * width * 0.08
  const focusY = Math.cos(progress * Math.PI * 2) * height * 0.05
  const screenX = Math.round((width - screenW) / 2 - focusX)
  const screenY = Math.round((height - screenH) / 2 - focusY)

  drawShadow(buffer, screenX, screenY, screenW, screenH)
  drawRect(buffer, screenX, screenY, screenW, screenH, 234, 236, 230)
  drawGrid(buffer, screenX, screenY, screenW, screenH)
  drawHeader(buffer, screenX, screenY, screenW)

  const cursorX = Math.round(width * (0.18 + progress * 0.64))
  const cursorY = Math.round(height * (0.72 - Math.sin(progress * Math.PI) * 0.42))
  drawCursor(buffer, cursorX, cursorY, Math.max(18, Math.round(width / 45)))

  return buffer
}

function drawBackground(buffer) {
  for (let y = 0; y < height; y++) {
    const yRatio = y / Math.max(1, height - 1)
    for (let x = 0; x < width; x++) {
      const xRatio = x / Math.max(1, width - 1)
      const index = (y * width + x) * 3
      buffer[index] = Math.round(23 + xRatio * 28)
      buffer[index + 1] = Math.round(30 + yRatio * 32)
      buffer[index + 2] = Math.round(43 + (1 - xRatio) * 32)
    }
  }
}

function drawShadow(buffer, x, y, w, h) {
  drawRect(buffer, x + 18, y + 22, w, h, 4, 7, 12, 0.38)
}

function drawGrid(buffer, x, y, w, h) {
  const step = Math.max(32, Math.round(w / 10))
  for (let gx = x + step; gx < x + w; gx += step) {
    drawRect(buffer, gx, y, 2, h, 210, 214, 211, 0.38)
  }
  for (let gy = y + step; gy < y + h; gy += step) {
    drawRect(buffer, x, gy, w, 2, 210, 214, 211, 0.38)
  }
}

function drawHeader(buffer, x, y, w) {
  drawRect(buffer, x, y, w, Math.max(34, Math.round(height * 0.055)), 38, 51, 68)
  drawRect(buffer, x + 24, y + 13, 12, 12, 255, 107, 107)
  drawRect(buffer, x + 44, y + 13, 12, 12, 255, 212, 89)
  drawRect(buffer, x + 64, y + 13, 12, 12, 99, 230, 190)
}

function drawCursor(buffer, x, y, size) {
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      if (px < py * 0.55 || px > py * 1.7) continue
      setPixel(buffer, x + px, y + py, 255, 255, 255)
    }
  }
  drawRect(buffer, x + Math.round(size * 0.35), y + Math.round(size * 0.72), Math.max(3, size / 5), Math.max(12, size / 2), 24, 28, 34)
}

function drawRect(buffer, x, y, w, h, r, g, b, alpha = 1) {
  const startX = clamp(Math.floor(x), 0, width)
  const endX = clamp(Math.ceil(x + w), 0, width)
  const startY = clamp(Math.floor(y), 0, height)
  const endY = clamp(Math.ceil(y + h), 0, height)

  for (let py = startY; py < endY; py++) {
    for (let px = startX; px < endX; px++) {
      setPixel(buffer, px, py, r, g, b, alpha)
    }
  }
}

function setPixel(buffer, x, y, r, g, b, alpha = 1) {
  if (x < 0 || y < 0 || x >= width || y >= height) return
  const index = (Math.floor(y) * width + Math.floor(x)) * 3
  if (alpha === 1) {
    buffer[index] = r
    buffer[index + 1] = g
    buffer[index + 2] = b
    return
  }

  buffer[index] = Math.round(buffer[index] * (1 - alpha) + r * alpha)
  buffer[index + 1] = Math.round(buffer[index + 1] * (1 - alpha) + g * alpha)
  buffer[index + 2] = Math.round(buffer[index + 2] * (1 - alpha) + b * alpha)
}

function easeInOut(value) {
  return value * value * (3 - 2 * value)
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value))
}

function roundSeconds(ms) {
  return Math.round((ms / 1000) * 100) / 100
}

function roundNumber(value) {
  return Math.round(value * 100) / 100
}

async function runFfmpeg(args) {
  const result = cp.spawnSync(ffmpeg, args, { encoding: 'utf8' })
  recordMemory()
  if (result.status !== 0) {
    throw new Error(`FFmpeg failed with code ${result.status}\n${result.stderr}`)
  }
}

function recordMemory() {
  peakRssBytes = Math.max(peakRssBytes, process.memoryUsage().rss)
}

async function fileSizeMb(filePath) {
  const stats = await fs.stat(filePath)
  return bytesToMb(stats.size)
}

function bytesToMb(bytes) {
  return Math.round((bytes / 1024 / 1024) * 100) / 100
}

function parseArgs(argv) {
  return Object.fromEntries(
    argv
      .filter((arg) => arg.startsWith('--'))
      .map((arg) => {
        const [key, value = true] = arg.slice(2).split('=')
        return [key, value]
      })
  )
}
