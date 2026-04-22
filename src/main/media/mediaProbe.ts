import cp from 'node:child_process'
import ffmpeg from 'ffmpeg-static'

export interface MediaDurationProbe {
  durationSeconds: number
  source: 'container' | 'decode' | 'fallback'
}

export async function probeMediaDuration(
  filePath: string,
  fallbackSeconds: number
): Promise<MediaDurationProbe> {
  try {
    const output = await runFfmpeg(['-hide_banner', '-i', filePath, '-f', 'null', '-'])
    const containerDuration = parseContainerDuration(output)
    if (containerDuration !== null) {
      return { durationSeconds: containerDuration, source: 'container' }
    }

    const decodeDuration = parseLastDecodedTimestamp(output)
    if (decodeDuration !== null) {
      return { durationSeconds: decodeDuration, source: 'decode' }
    }
  } catch {
    // Invalid spike fixtures and interrupted media fall back to recorder metadata.
  }

  return { durationSeconds: fallbackSeconds, source: 'fallback' }
}

export function parseContainerDuration(output: string): number | null {
  const match = output.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/)
  if (!match) return null
  return toSeconds(match[1], match[2], match[3])
}

export function parseLastDecodedTimestamp(output: string): number | null {
  const matches = [...output.matchAll(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/g)]
  const match = matches.at(-1)
  if (!match) return null
  return toSeconds(match[1], match[2], match[3])
}

function runFfmpeg(args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!ffmpeg) {
      reject(new Error('FFmpeg binary is unavailable.'))
      return
    }

    const child = cp.spawn(ffmpeg, args)
    let output = ''

    child.stdout.on('data', (chunk: Buffer) => {
      output += chunk.toString()
    })
    child.stderr.on('data', (chunk: Buffer) => {
      output += chunk.toString()
    })
    child.on('error', reject)
    child.on('close', (exitCode: number | null) => {
      if (exitCode === 0) {
        resolve(output)
        return
      }

      reject(new Error(output || `FFmpeg exited with code ${exitCode}`))
    })
  })
}

function toSeconds(hours: string, minutes: string, seconds: string): number {
  return Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds)
}
