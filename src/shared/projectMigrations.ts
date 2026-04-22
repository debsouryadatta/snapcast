import {
  SNAPCAST_PROJECT_SCHEMA_VERSION,
  type SnapcastProject
} from './projectSchema'

export function migrateProject(project: unknown): SnapcastProject {
  if (!isObject(project)) {
    throw new Error('Invalid Snapcast project: expected an object.')
  }

  const version = Number(project.schemaVersion ?? 0)
  if (version > SNAPCAST_PROJECT_SCHEMA_VERSION) {
    throw new Error(
      `Unsupported Snapcast project schema ${version}; app supports ${SNAPCAST_PROJECT_SCHEMA_VERSION}.`
    )
  }

  if (version === SNAPCAST_PROJECT_SCHEMA_VERSION) {
    validateCurrentProject(project)
    return project
  }

  throw new Error(`Unsupported legacy Snapcast project schema ${version}.`)
}

export function validateCurrentProject(project: unknown): asserts project is SnapcastProject {
  if (!isObject(project)) {
    throw new Error('Invalid Snapcast project: expected an object.')
  }

  assertNumber(project.schemaVersion, 'schemaVersion')
  assertString(project.id, 'id')
  assertString(project.name, 'name')
  assertString(project.createdAt, 'createdAt')
  assertString(project.updatedAt, 'updatedAt')
  validateMedia(project.media)
  validateTimeline(project.timeline)
  validateRender(project.render)
  validateExportDefaults(project.exportDefaults)
}

function validateMedia(media: unknown): void {
  if (media === null) return
  if (!isObject(media)) {
    throw new Error('Invalid Snapcast project: media must be an object or null.')
  }

  assertString(media.screenVideoPath, 'media.screenVideoPath')
  assertNumber(media.duration, 'media.duration')
  assertObject(media.capture, 'media.capture')
  assertString(media.inputEventsPath, 'media.inputEventsPath')
  assertObject(media.inputEventSummary, 'media.inputEventSummary')

  for (const optionalPath of [
    'cameraVideoPath',
    'micAudioPath',
    'systemAudioPath',
    'proxyVideoPath'
  ]) {
    const value = media[optionalPath]
    if (value !== undefined) assertString(value, `media.${optionalPath}`)
  }
}

function validateTimeline(timeline: unknown): void {
  assertObject(timeline, 'timeline')
  assertNumber(timeline.trimStart, 'timeline.trimStart')
  assertNumber(timeline.trimEnd, 'timeline.trimEnd')
  if (!Array.isArray(timeline.cuts)) {
    throw new Error('Invalid Snapcast project: timeline.cuts must be an array.')
  }

  timeline.cuts.forEach((cut, index) => {
    assertObject(cut, `timeline.cuts[${index}]`)
    assertString(cut.id, `timeline.cuts[${index}].id`)
    assertNumber(cut.start, `timeline.cuts[${index}].start`)
    assertNumber(cut.end, `timeline.cuts[${index}].end`)
  })
}

function validateRender(render: unknown): void {
  assertObject(render, 'render')
  assertObject(render.canvas, 'render.canvas')
  assertObject(render.screen, 'render.screen')
  assertObject(render.cursor, 'render.cursor')
  assertObject(render.audio, 'render.audio')
  if (!Array.isArray(render.zooms)) {
    throw new Error('Invalid Snapcast project: render.zooms must be an array.')
  }
  if (!Array.isArray(render.masks)) {
    throw new Error('Invalid Snapcast project: render.masks must be an array.')
  }
}

function validateExportDefaults(exportDefaults: unknown): void {
  assertObject(exportDefaults, 'exportDefaults')
  assertString(exportDefaults.format, 'exportDefaults.format')
  assertNumber(exportDefaults.width, 'exportDefaults.width')
  assertNumber(exportDefaults.height, 'exportDefaults.height')
  assertNumber(exportDefaults.fps, 'exportDefaults.fps')
  assertString(exportDefaults.quality, 'exportDefaults.quality')
}

function assertObject(value: unknown, path: string): asserts value is Record<string, unknown> {
  if (!isObject(value)) {
    throw new Error(`Invalid Snapcast project: ${path} must be an object.`)
  }
}

function assertString(value: unknown, path: string): asserts value is string {
  if (typeof value !== 'string' || value.length === 0) {
    throw new Error(`Invalid Snapcast project: ${path} must be a non-empty string.`)
  }
}

function assertNumber(value: unknown, path: string): asserts value is number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`Invalid Snapcast project: ${path} must be a finite number.`)
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}
