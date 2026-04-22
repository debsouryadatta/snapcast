import { contextBridge, ipcRenderer } from 'electron'
import type {
  ProjectCreateRequest,
  ProjectOpenResult,
  ProjectSaveRequest,
  RecentProject
} from '../shared/projectSchema'
import type {
  CaptureSource,
  InputEventLog,
  Phase0RecordingPayload,
  Phase0SaveResult,
  PermissionStatusSnapshot,
  PreferredSourceRequest,
  RuntimeVersions,
  WaveformData
} from '../shared/types'

const api = {
  closeWindow: (): Promise<void> => invoke('window:close'),
  minimizeWindow: (): Promise<void> => invoke('window:minimize'),
  toggleWindowFullscreen: (): Promise<void> => invoke('window:toggle-fullscreen'),
  getRuntimeVersions: (): Promise<RuntimeVersions> => invoke('runtime:get-versions'),
  getPermissionStatus: (): Promise<PermissionStatusSnapshot> =>
    invoke('permissions:get-status'),
  openSystemSettings: (): Promise<void> => invoke('permissions:open-settings'),
  listSources: (): Promise<CaptureSource[]> => invoke('capture:list-sources'),
  setPreferredSource: (request: PreferredSourceRequest): Promise<void> =>
    invoke('capture:set-preferred-source', request),
  startInputLog: (): Promise<void> => invoke('input:start-log'),
  stopInputLog: (): Promise<InputEventLog> => invoke('input:stop-log'),
  savePhase0Recording: (payload: Phase0RecordingPayload): Promise<Phase0SaveResult> =>
    invoke('phase0:save-recording', payload),
  createProject: (request: ProjectCreateRequest = {}): Promise<ProjectOpenResult> =>
    invoke('project:create', request),
  openProject: (projectPath: string): Promise<ProjectOpenResult> =>
    invoke('project:open', projectPath),
  saveProject: (request: ProjectSaveRequest): Promise<ProjectOpenResult> =>
    invoke('project:save', request),
  listRecentProjects: (): Promise<RecentProject[]> => invoke('project:list-recents'),
  getWaveform: (projectPath: string): Promise<WaveformData> => invoke('waveform:get', projectPath),
  revealPath: (filePath: string): Promise<void> => invoke('file:reveal', filePath)
}

contextBridge.exposeInMainWorld('snapcast', api)

export type SnapcastApi = typeof api

async function invoke<T>(channel: string, ...args: unknown[]): Promise<T> {
  try {
    return await ipcRenderer.invoke(channel, ...args)
  } catch (error) {
    throw new Error(normalizeIpcError(error))
  }
}

function normalizeIpcError(error: unknown): string {
  if (error instanceof Error) {
    return error.message.replace(/^Error invoking remote method '[^']+':\s*/, '')
  }

  return String(error)
}
