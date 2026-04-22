import { describe, expect, it } from 'vitest'
import { SNAPCAST_PROJECT_SCHEMA_VERSION, type SnapcastProject } from './projectSchema'
import { migrateProject } from './projectMigrations'

describe('migrateProject', () => {
  it('accepts the current schema version', () => {
    const project = {
      schemaVersion: SNAPCAST_PROJECT_SCHEMA_VERSION
    } as SnapcastProject

    expect(migrateProject(project)).toBe(project)
  })

  it('rejects unknown future schema versions', () => {
    expect(() => migrateProject({ schemaVersion: SNAPCAST_PROJECT_SCHEMA_VERSION + 1 })).toThrow(
      /Unsupported Snapcast project schema/
    )
  })

  it('rejects invalid project shapes', () => {
    expect(() => migrateProject(null)).toThrow(/expected an object/)
  })
})
