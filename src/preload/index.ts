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
  RuntimeVersions
} from '../shared/types'

const api = {
  getRuntimeVersions: (): Promise<RuntimeVersions> => ipcRenderer.invoke('runtime:get-versions'),
  getPermissionStatus: (): Promise<PermissionStatusSnapshot> =>
    ipcRenderer.invoke('permissions:get-status'),
  listSources: (): Promise<CaptureSource[]> => ipcRenderer.invoke('capture:list-sources'),
  setPreferredSource: (request: PreferredSourceRequest): Promise<void> =>
    ipcRenderer.invoke('capture:set-preferred-source', request),
  startInputLog: (): Promise<void> => ipcRenderer.invoke('input:start-log'),
  stopInputLog: (): Promise<InputEventLog> => ipcRenderer.invoke('input:stop-log'),
  savePhase0Recording: (payload: Phase0RecordingPayload): Promise<Phase0SaveResult> =>
    ipcRenderer.invoke('phase0:save-recording', payload),
  createProject: (request: ProjectCreateRequest = {}): Promise<ProjectOpenResult> =>
    ipcRenderer.invoke('project:create', request),
  openProject: (projectPath: string): Promise<ProjectOpenResult> =>
    ipcRenderer.invoke('project:open', projectPath),
  saveProject: (request: ProjectSaveRequest): Promise<ProjectOpenResult> =>
    ipcRenderer.invoke('project:save', request),
  listRecentProjects: (): Promise<RecentProject[]> => ipcRenderer.invoke('project:list-recents'),
  revealPath: (filePath: string): Promise<void> => ipcRenderer.invoke('file:reveal', filePath)
}

contextBridge.exposeInMainWorld('snapcast', api)

export type SnapcastApi = typeof api
