import fs from 'node:fs/promises'
import path from 'node:path'
import {
  createDefaultExportSettings,
  createDefaultRenderConfig,
  SNAPCAST_PROJECT_SCHEMA_VERSION,
  summarizeInputEvents,
  type SnapcastProject
} from '../../shared/projectSchema'
import type { Phase0RecordingPayload, Phase0SaveResult } from '../../shared/types'
import { probeMediaDuration } from '../media/mediaProbe'
import { rememberRecentProject } from './projectStore'

export async function savePhase0ProjectBundle(
  baseDir: string,
  payload: Phase0RecordingPayload
): Promise<Phase0SaveResult> {
  const createdAt = new Date(payload.metadata.startedAtUnixMs).toISOString()
  const projectId = `phase0-${createdAt.replace(/[:.]/g, '-')}`
  const folderPath = path.join(baseDir, 'projects', projectId)
  const mediaDir = path.join(folderPath, 'media')
  const metadataDir = path.join(folderPath, 'metadata')

  await fs.mkdir(mediaDir, { recursive: true })
  await fs.mkdir(metadataDir, { recursive: true })

  const screenPath = path.join(mediaDir, payload.screen.name)
  await fs.writeFile(screenPath, toBuffer(payload.screen.data))

  let micPath: string | undefined
  if (payload.mic) {
    micPath = path.join(mediaDir, payload.mic.name)
    await fs.writeFile(micPath, toBuffer(payload.mic.data))
  }

  const metadataPath = path.join(metadataDir, 'phase0-recording.json')
  const inputEventsPath = path.join(metadataDir, 'input-events.json')
  const projectPath = path.join(folderPath, 'project.json')
  const fallbackDuration = payload.metadata.durationMs / 1000
  const durationProbe = await probeMediaDuration(screenPath, fallbackDuration)
  const duration = durationProbe.durationSeconds

  await fs.writeFile(metadataPath, JSON.stringify(payload.metadata, null, 2))
  await fs.writeFile(inputEventsPath, JSON.stringify(payload.inputEvents, null, 2))

  const project: SnapcastProject = {
    schemaVersion: SNAPCAST_PROJECT_SCHEMA_VERSION,
    id: projectId,
    name: `${payload.metadata.sourceName} ${createdAt}`,
    createdAt,
    updatedAt: new Date().toISOString(),
    media: {
      screenVideoPath: relativeToProject(folderPath, screenPath),
      micAudioPath: micPath ? relativeToProject(folderPath, micPath) : undefined,
      duration,
      capture: {
        ...payload.metadata.capture,
        sourceType:
          payload.metadata.capture?.sourceType ??
          (payload.metadata.sourceKind === 'screen' ? 'display' : 'window'),
        sourceId: payload.metadata.sourceId,
        sourceName: payload.metadata.sourceName,
        fps: payload.metadata.capture?.fps ?? 60
      },
      trackSummary: payload.metadata.trackSummary,
      inputEventsPath: relativeToProject(folderPath, inputEventsPath),
      inputEventSummary: summarizeInputEvents(payload.inputEvents)
    },
    timeline: {
      trimStart: 0,
      trimEnd: duration,
      cuts: []
    },
    render: createDefaultRenderConfig(),
    exportDefaults: createDefaultExportSettings()
  }

  await fs.writeFile(projectPath, JSON.stringify(project, null, 2))
  await rememberRecentProject(baseDir, projectPath, project)

  return {
    folderPath,
    screenPath,
    micPath,
    metadataPath,
    inputEventsPath,
    projectPath
  }
}

function relativeToProject(projectPath: string, filePath: string): string {
  return path.relative(projectPath, filePath)
}

function toBuffer(data: ArrayBuffer | Uint8Array): Buffer {
  if (data instanceof Uint8Array) {
    return Buffer.from(data)
  }

  return Buffer.from(new Uint8Array(data))
}
