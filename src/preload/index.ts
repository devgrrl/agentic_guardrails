import { contextBridge, ipcRenderer } from 'electron'
import type { IpcRendererEvent } from 'electron'
import { MAIN_ALERT_CHANNEL } from '../shared/types'
import type { GameApi, MainAlert } from '../shared/types'

const api: GameApi = {
  newGame: (playerName) => ipcRenderer.invoke('game:new', playerName),
  spin: () => ipcRenderer.invoke('game:spin'),
  restart: () => ipcRenderer.invoke('game:restart'),
  insertCredits: () => ipcRenderer.invoke('game:insert-credits'),
  setBet: (multiplier) => ipcRenderer.invoke('game:set-bet', multiplier),
  setLines: (lines) => ipcRenderer.invoke('game:set-lines', lines),
  setConfiguration: (id) => ipcRenderer.invoke('game:set-configuration', id),
  endSession: () => ipcRenderer.invoke('game:end-session'),
  getPayoutTable: () => ipcRenderer.invoke('game:paytable'),
  getLeaderboard: () => ipcRenderer.invoke('leaderboard:get'),
  getHistory: () => ipcRenderer.invoke('game:history'),
  onMainAlert: (listener: (alert: MainAlert) => void) => {
    // The event object is not forwarded — the renderer has no use for it and
    // it would hand a sandboxed page an Electron internal.
    const wrapped = (_event: IpcRendererEvent, alert: MainAlert): void => listener(alert)
    ipcRenderer.on(MAIN_ALERT_CHANNEL, wrapped)
    return () => ipcRenderer.removeListener(MAIN_ALERT_CHANNEL, wrapped)
  }
}

// Only the game API is exposed. The scaffold also published the full
// @electron-toolkit `electronAPI` surface, which the renderer never used —
// dropping it removes that attack surface and keeps the preload compatible
// with a sandboxed renderer.
contextBridge.exposeInMainWorld('api', api)
