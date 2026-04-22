import fs from 'node:fs/promises'
import path from 'node:path'
import {
  createDefaultExportSettings,
  createDefaultRenderConfig,
  SNAPCAST_PROJECT_SCHEMA_VERSION,
  type ProjectCreateRequest,
  type ProjectAssets,
  type ProjectOpenResult,
  type RecentProject,
  type SnapcastProject
} from '../../shared/projectSchema'
import { filePathToMediaUrl } from '../media/mediaProtocol'
import { migrateProject } from '../../shared/projectMigrations'
import { readSnapcastProject } from './readProject'

const RECENTS_FILE = 'recent-projects.json'
const MAX_RECENT_PROJECTS = 12

interface RecentProjectRecord {
  id: string
  name: string
  projectPath: string
  folderPath: string
  updatedAt: string
  lastOpenedAt: string
}

export async function createBlankProject(
  baseDir: string,
  request: ProjectCreateRequest = {}
): Promise<ProjectOpenResult> {
  const createdAt = new Date().toISOString()
  const projectId = `project-${createdAt.replace(/[:.]/g, '-')}`
  const folderPath = path.join(baseDir, 'projects', projectId)
  const projectPath = path.join(folderPath, 'project.json')

  await fs.mkdir(path.join(folderPath, 'media'), { recursive: true })
  await fs.mkdir(path.join(folderPath, 'metadata'), { recursive: true })

  const project: SnapcastProject = {
    schemaVersion: SNAPCAST_PROJECT_SCHEMA_VERSION,
    id: projectId,
    name: normalizeProjectName(request.name) ?? `Untitled ${createdAt}`,
    createdAt,
    updatedAt: createdAt,
    media: null,
    timeline: {
      trimStart: 0,
      trimEnd: 0,
      cuts: []
    },
    render: createDefaultRenderConfig(),
    exportDefaults: createDefaultExportSettings()
  }

  await writeProject(projectPath, project)
  await rememberRecentProject(baseDir, projectPath, project)

  return { projectPath, folderPath, project, assets: {} }
}

export async function openProject(baseDir: string, projectPath: string): Promise<ProjectOpenResult> {
  const absoluteProjectPath = path.resolve(projectPath)
  const project = await readSnapcastProject(absoluteProjectPath)
  await rememberRecentProject(baseDir, absoluteProjectPath, project)

  return {
    projectPath: absoluteProjectPath,
    folderPath: path.dirname(absoluteProjectPath),
    project,
    assets: resolveProjectAssets(absoluteProjectPath, project)
  }
}

export async function saveProject(
  baseDir: string,
  projectPath: string,
  project: SnapcastProject
): Promise<ProjectOpenResult> {
  const absoluteProjectPath = path.resolve(projectPath)
  const migratedProject = migrateProject({
    ...project,
    updatedAt: new Date().toISOString()
  })

  await writeProject(absoluteProjectPath, migratedProject)
  await rememberRecentProject(baseDir, absoluteProjectPath, migratedProject)

  return {
    projectPath: absoluteProjectPath,
    folderPath: path.dirname(absoluteProjectPath),
    project: migratedProject,
    assets: resolveProjectAssets(absoluteProjectPath, migratedProject)
  }
}

export async function rememberRecentProject(
  baseDir: string,
  projectPath: string,
  project: SnapcastProject
): Promise<void> {
  const absoluteProjectPath = path.resolve(projectPath)
  const records = await readRecentProjectRecords(baseDir)
  const nextRecord: RecentProjectRecord = {
    id: project.id,
    name: project.name,
    projectPath: absoluteProjectPath,
    folderPath: path.dirname(absoluteProjectPath),
    updatedAt: project.updatedAt,
    lastOpenedAt: new Date().toISOString()
  }

  const nextRecords = [
    nextRecord,
    ...records.filter((record) => path.resolve(record.projectPath) !== absoluteProjectPath)
  ].slice(0, MAX_RECENT_PROJECTS)

  await fs.mkdir(baseDir, { recursive: true })
  await fs.writeFile(recentProjectsPath(baseDir), `${JSON.stringify(nextRecords, null, 2)}\n`)
}

export async function listRecentProjects(baseDir: string): Promise<RecentProject[]> {
  const records = await readRecentProjectRecords(baseDir)

  return Promise.all(
    records.map(async (record) => ({
      ...record,
      missing: !(await fileExists(record.projectPath))
    }))
  )
}

async function writeProject(projectPath: string, project: SnapcastProject): Promise<void> {
  const validProject = migrateProject(project)
  await fs.mkdir(path.dirname(projectPath), { recursive: true })
  await fs.writeFile(projectPath, `${JSON.stringify(validProject, null, 2)}\n`)
}

async function readRecentProjectRecords(baseDir: string): Promise<RecentProjectRecord[]> {
  try {
    const parsed = JSON.parse(await fs.readFile(recentProjectsPath(baseDir), 'utf8'))
    if (!Array.isArray(parsed)) return []

    return parsed.filter(isRecentProjectRecord)
  } catch (error) {
    if (isFileNotFound(error)) return []
    throw error
  }
}

function recentProjectsPath(baseDir: string): string {
  return path.join(baseDir, RECENTS_FILE)
}

function normalizeProjectName(name: string | undefined): string | undefined {
  const normalized = name?.trim()
  return normalized ? normalized : undefined
}

function resolveProjectAssets(projectPath: string, project: SnapcastProject): ProjectAssets {
  const projectDir = path.dirname(projectPath)
  const media = project.media
  if (!media) return {}

  return {
    screenVideoUrl: resolveProjectAssetUrl(projectDir, media.screenVideoPath),
    micAudioUrl: resolveProjectAssetUrl(projectDir, media.micAudioPath),
    systemAudioUrl: resolveProjectAssetUrl(projectDir, media.systemAudioPath),
    cameraVideoUrl: resolveProjectAssetUrl(projectDir, media.cameraVideoPath),
    proxyVideoUrl: resolveProjectAssetUrl(projectDir, media.proxyVideoPath)
  }
}

function resolveProjectAssetUrl(projectDir: string, relativePath: string | undefined): string | undefined {
  if (!relativePath) return undefined

  const absolutePath = path.resolve(projectDir, relativePath)
  const relativeFromProject = path.relative(projectDir, absolutePath)
  if (relativeFromProject.startsWith('..') || path.isAbsolute(relativeFromProject)) return undefined

  return filePathToMediaUrl(absolutePath)
}

function isRecentProjectRecord(value: unknown): value is RecentProjectRecord {
  if (!isObject(value)) return false
  return (
    typeof value.id === 'string' &&
    typeof value.name === 'string' &&
    typeof value.projectPath === 'string' &&
    typeof value.folderPath === 'string' &&
    typeof value.updatedAt === 'string' &&
    typeof value.lastOpenedAt === 'string'
  )
}

async function fileExists(filePath: string): Promise<boolean> {
  try {
    await fs.access(filePath)
    return true
  } catch (error) {
    if (isFileNotFound(error)) return false
    throw error
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isFileNotFound(error: unknown): boolean {
  return isObject(error) && error.code === 'ENOENT'
}
