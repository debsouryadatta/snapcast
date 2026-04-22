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
    return project as unknown as SnapcastProject
  }

  throw new Error(`Unsupported legacy Snapcast project schema ${version}.`)
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}
