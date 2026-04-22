import { contextBridge, ipcRenderer } from 'electron'
import type {
  CaptureSource,
  InputEventLog,
  Phase0RecordingPayload,
  Phase0SaveResult,
  PreferredSourceRequest,
  RuntimeVersions
} from '../shared/types'

const api = {
  getRuntimeVersions: (): Promise<RuntimeVersions> => ipcRenderer.invoke('runtime:get-versions'),
  listSources: (): Promise<CaptureSource[]> => ipcRenderer.invoke('capture:list-sources'),
  setPreferredSource: (request: PreferredSourceRequest): Promise<void> =>
    ipcRenderer.invoke('capture:set-preferred-source', request),
  startInputLog: (): Promise<void> => ipcRenderer.invoke('input:start-log'),
  stopInputLog: (): Promise<InputEventLog> => ipcRenderer.invoke('input:stop-log'),
  savePhase0Recording: (payload: Phase0RecordingPayload): Promise<Phase0SaveResult> =>
    ipcRenderer.invoke('phase0:save-recording', payload),
  revealPath: (filePath: string): Promise<void> => ipcRenderer.invoke('file:reveal', filePath)
}

contextBridge.exposeInMainWorld('snapcast', api)

export type SnapcastApi = typeof api
