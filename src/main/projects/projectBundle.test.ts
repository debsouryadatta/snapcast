import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { savePhase0ProjectBundle } from './projectBundle'
import type { Phase0RecordingPayload } from '../../shared/types'

describe('savePhase0ProjectBundle', () => {
  it('writes media, metadata, input events, and project json', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'snapcast-project-'))
    const payload: Phase0RecordingPayload = {
      screen: {
        name: 'screen.webm',
        mimeType: 'video/webm',
        data: new TextEncoder().encode('screen').buffer
      },
      mic: {
        name: 'mic.webm',
        mimeType: 'audio/webm',
        data: new TextEncoder().encode('mic').buffer
      },
      metadata: {
        sourceId: 'screen:1:0',
        sourceName: 'Entire screen',
        sourceKind: 'screen',
        includeMic: true,
        includeSystemAudio: false,
        screenMimeType: 'video/webm',
        micMimeType: 'audio/webm',
        startedAtUnixMs: Date.parse('2026-04-22T10:00:00.000Z'),
        stoppedAtUnixMs: Date.parse('2026-04-22T10:00:03.000Z'),
        durationMs: 3000,
        userAgent: 'vitest'
      },
      inputEvents: {
        cursor: [{ t: 0, globalX: 10, globalY: 20 }],
        clicks: [{ t: 1, globalX: 30, globalY: 40, button: 'left' }],
        scrolls: [],
        keys: [],
        tracker: {
          startedAtUnixMs: Date.parse('2026-04-22T10:00:00.000Z'),
          stoppedAtUnixMs: Date.parse('2026-04-22T10:00:03.000Z'),
          hookAvailable: true,
          fallbackUsed: false
        }
      }
    }

    const result = await savePhase0ProjectBundle(tmpDir, payload)
    const project = JSON.parse(await fs.readFile(result.projectPath, 'utf8'))
    const inputEvents = JSON.parse(await fs.readFile(result.inputEventsPath, 'utf8'))

    expect(await fs.readFile(result.screenPath, 'utf8')).toBe('screen')
    expect(await fs.readFile(result.micPath!, 'utf8')).toBe('mic')
    expect(project.schemaVersion).toBe(1)
    expect(project.media.screenVideoPath).toBe('media/screen.webm')
    expect(project.media.micAudioPath).toBe('media/mic.webm')
    expect(project.media.duration).toBe(3)
    expect(project.media.inputEventSummary.clicks).toBe(1)
    expect(inputEvents.cursor).toHaveLength(1)
  })
})
