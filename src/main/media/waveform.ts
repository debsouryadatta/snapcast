import cp from 'node:child_process'
import fs from 'node:fs/promises'
import path from 'node:path'
import ffmpeg from 'ffmpeg-static'
import type { ProjectMedia } from '../../shared/projectSchema'
import type { WaveformData, WaveformStatus } from '../../shared/types'
import { readSnapcastProject } from '../projects/readProject'

const DEFAULT_POINT_COUNT = 160
const PCM_SAMPLE_RATE = 8000
const WAVEFORM_CACHE_PATH = path.join('metadata', 'waveform-screen.json')

interface WaveformCache extends WaveformData {
  sourceMtimeMs?: number
  sourceSize?: number
}

export async function getProjectWaveform(
  projectPath: string,
  pointCount = DEFAULT_POINT_COUNT
): Promise<WaveformData> {
  const absoluteProjectPath = path.resolve(projectPath)
  const project = await readSnapcastProject(absoluteProjectPath)
  const duration = project.media?.duration ?? 0

  if (!project.media) {
    return createWaveformData({
      duration,
      peaks: createSilentPeaks(pointCount),
      pointCount,
      status: 'unavailable',
      error: 'Project has no media.'
    })
  }

  const sourceRelativePath = chooseWaveformSource(project.media)
  const sourcePath = resolveProjectLocalPath(absoluteProjectPath, sourceRelativePath)
  const sourceStats = await fs.stat(sourcePath)
  const cachePath = resolveProjectLocalPath(absoluteProjectPath, WAVEFORM_CACHE_PATH)
  const cached = await readWaveformCache(cachePath, {
    duration,
    pointCount,
    sourcePath: sourceRelativePath,
    sourceMtimeMs: sourceStats.mtimeMs,
    sourceSize: sourceStats.size
  })
  if (cached) return cached

  const waveform = await analyzeAudioWaveform(sourcePath, duration, pointCount)
  const nextWaveform: WaveformCache = {
    ...waveform,
    sourcePath: sourceRelativePath,
    sourceMtimeMs: sourceStats.mtimeMs,
    sourceSize: sourceStats.size
  }

  await fs.mkdir(path.dirname(cachePath), { recursive: true })
  await fs.writeFile(cachePath, `${JSON.stringify(nextWaveform, null, 2)}\n`)

  return toPublicWaveformData(nextWaveform)
}

export async function analyzeAudioWaveform(
  filePath: string,
  duration: number,
  pointCount = DEFAULT_POINT_COUNT
): Promise<WaveformData> {
  if (!ffmpeg) {
    return createWaveformData({
      duration,
      peaks: createSilentPeaks(pointCount),
      pointCount,
      status: 'unavailable',
      error: 'FFmpeg binary is unavailable.'
    })
  }

  try {
    const pcmBuffer = await extractPcmAudio(filePath)
    const peaks = calculateWaveformPeaks(pcmBuffer, pointCount)
    const maxPeak = Math.max(...peaks)

    return createWaveformData({
      duration,
      peaks,
      pointCount,
      status: maxPeak > 0.001 ? 'ready' : 'silent'
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    const status: WaveformStatus = isNoAudioError(message) ? 'silent' : 'unavailable'

    return createWaveformData({
      duration,
      peaks: createSilentPeaks(pointCount),
      pointCount,
      status,
      error: status === 'silent' ? undefined : message
    })
  }
}

export function calculateWaveformPeaks(pcmBuffer: Buffer, pointCount: number): number[] {
  const safePointCount = Math.max(1, Math.round(pointCount))
  const sampleCount = Math.floor(pcmBuffer.length / 2)
  if (sampleCount === 0) return createSilentPeaks(safePointCount)

  return Array.from({ length: safePointCount }, (_, index) => {
    const start = Math.floor((index / safePointCount) * sampleCount)
    const end = Math.max(start + 1, Math.floor(((index + 1) / safePointCount) * sampleCount))
    let peak = 0

    for (let sampleIndex = start; sampleIndex < end; sampleIndex += 1) {
      const sample = Math.abs(pcmBuffer.readInt16LE(sampleIndex * 2)) / 32768
      if (sample > peak) peak = sample
    }

    return Number(peak.toFixed(4))
  })
}

function chooseWaveformSource(media: ProjectMedia): string {
  return media.micAudioPath ?? media.systemAudioPath ?? media.screenVideoPath
}

function createWaveformData({
  duration,
  error,
  peaks,
  pointCount,
  sourcePath,
  status
}: {
  duration: number
  error?: string
  peaks: number[]
  pointCount: number
  sourcePath?: string
  status: WaveformStatus
}): WaveformData {
  return {
    duration,
    generatedAt: new Date().toISOString(),
    peaks,
    pointCount,
    sourcePath,
    status,
    error
  }
}

function createSilentPeaks(pointCount: number): number[] {
  return Array.from({ length: Math.max(1, Math.round(pointCount)) }, () => 0)
}

function extractPcmAudio(filePath: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const child = cp.spawn(ffmpeg as string, [
      '-hide_banner',
      '-loglevel',
      'error',
      '-i',
      filePath,
      '-vn',
      '-ac',
      '1',
      '-ar',
      String(PCM_SAMPLE_RATE),
      '-f',
      's16le',
      'pipe:1'
    ])
    const stdoutChunks: Buffer[] = []
    let stderr = ''

    child.stdout.on('data', (chunk: Buffer) => stdoutChunks.push(chunk))
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString()
    })
    child.on('error', reject)
    child.on('close', (exitCode: number | null) => {
      if (exitCode === 0) {
        resolve(Buffer.concat(stdoutChunks))
        return
      }

      reject(new Error(stderr || `FFmpeg exited with code ${exitCode}`))
    })
  })
}

async function readWaveformCache(
  cachePath: string,
  expected: {
    duration: number
    pointCount: number
    sourcePath: string
    sourceMtimeMs: number
    sourceSize: number
  }
): Promise<WaveformData | null> {
  try {
    const cached = JSON.parse(await fs.readFile(cachePath, 'utf8')) as Partial<WaveformCache>
    if (!Array.isArray(cached.peaks)) return null
    if (cached.pointCount !== expected.pointCount) return null
    if (cached.sourcePath !== expected.sourcePath) return null
    if (cached.sourceMtimeMs !== expected.sourceMtimeMs) return null
    if (cached.sourceSize !== expected.sourceSize) return null
    if (cached.duration !== expected.duration) return null
    if (!isWaveformStatus(cached.status)) return null
    if (typeof cached.generatedAt !== 'string') return null

    return toPublicWaveformData(cached as WaveformCache)
  } catch (error) {
    if (isFileNotFound(error)) return null
    throw error
  }
}

function toPublicWaveformData(cache: WaveformCache): WaveformData {
  return {
    duration: cache.duration,
    generatedAt: cache.generatedAt,
    peaks: cache.peaks,
    pointCount: cache.pointCount,
    sourcePath: cache.sourcePath,
    status: cache.status,
    error: cache.error
  }
}

function resolveProjectLocalPath(projectPath: string, relativePath: string): string {
  const projectDir = path.dirname(projectPath)
  const absolutePath = path.resolve(projectDir, relativePath)
  const relativeFromProject = path.relative(projectDir, absolutePath)
  if (relativeFromProject.startsWith('..') || path.isAbsolute(relativeFromProject)) {
    throw new Error('Project media path escapes the project folder.')
  }

  return absolutePath
}

function isNoAudioError(message: string): boolean {
  return /does not contain any stream|matches no streams|audio: none/i.test(message)
}

function isWaveformStatus(status: unknown): status is WaveformStatus {
  return status === 'ready' || status === 'silent' || status === 'unavailable'
}

function isFileNotFound(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT'
}
