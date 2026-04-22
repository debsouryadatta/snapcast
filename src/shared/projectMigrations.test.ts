import { describe, expect, it } from 'vitest'
import {
  createDefaultExportSettings,
  createDefaultRenderConfig,
  SNAPCAST_PROJECT_SCHEMA_VERSION,
  type SnapcastProject
} from './projectSchema'
import { migrateProject } from './projectMigrations'

describe('migrateProject', () => {
  it('accepts the current schema version', () => {
    const project = createProject()

    expect(migrateProject(project)).toBe(project)
  })

  it('rejects unknown future schema versions', () => {
    expect(() => migrateProject({ schemaVersion: SNAPCAST_PROJECT_SCHEMA_VERSION + 1 })).toThrow(
      /Unsupported Snapcast project schema/
    )
  })

  it('rejects invalid project shapes', () => {
    expect(() => migrateProject(null)).toThrow(/expected an object/)
    expect(() => migrateProject({ schemaVersion: SNAPCAST_PROJECT_SCHEMA_VERSION })).toThrow(
      /id must be a non-empty string/
    )
  })
})

function createProject(): SnapcastProject {
  return {
    schemaVersion: SNAPCAST_PROJECT_SCHEMA_VERSION,
    id: 'project-1',
    name: 'Test project',
    createdAt: '2026-04-22T10:00:00.000Z',
    updatedAt: '2026-04-22T10:00:00.000Z',
    media: null,
    timeline: {
      trimStart: 0,
      trimEnd: 0,
      cuts: []
    },
    render: createDefaultRenderConfig(),
    exportDefaults: createDefaultExportSettings()
  }
}
