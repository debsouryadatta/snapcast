import fs from 'node:fs/promises'
import path from 'node:path'
import { migrateProject } from '../../shared/projectMigrations'
import type { SnapcastProject } from '../../shared/projectSchema'

export async function readSnapcastProject(projectPath: string): Promise<SnapcastProject> {
  const rawProject = JSON.parse(await fs.readFile(projectPath, 'utf8'))
  return migrateProject(rawProject)
}

export function resolveProjectAsset(projectPath: string, relativePath: string): string {
  return path.resolve(path.dirname(projectPath), relativePath)
}
