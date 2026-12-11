import { contextBridge, ipcRenderer } from 'electron'
import { IPC } from '../shared/contracts'
import type { PetSnapshot, WaterAssistantAPI } from '../shared/contracts'

const waterAssistant: WaterAssistantAPI = {
  getSnapshot: () => ipcRenderer.invoke(IPC.snapshot),
  savePreferences: (preferences) => ipcRenderer.invoke(IPC.savePreferences, preferences),
  drink: (reminderId) => ipcRenderer.invoke(IPC.drink, reminderId),
  snooze: (reminderId) => ipcRenderer.invoke(IPC.snooze, reminderId),
  remindNow: () => ipcRenderer.invoke(IPC.remindNow),
  setInteractive: (interactive) => ipcRenderer.send(IPC.interactive, interactive),
  onSnapshot: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, snapshot: PetSnapshot): void => {
      listener(snapshot)
    }
    ipcRenderer.on(IPC.changed, handler)
    return () => ipcRenderer.removeListener(IPC.changed, handler)
  },
  setSettingsOpen: (open) => ipcRenderer.invoke(IPC.setSettingsOpen, open),
  minimizeSettings: () => ipcRenderer.invoke(IPC.minimizeSettings),
  getLoginSettings: () => ipcRenderer.invoke(IPC.getLoginSettings),
  setLoginSettings: (enabled) => ipcRenderer.invoke(IPC.setLoginSettings, enabled),
  importAvatar: () => ipcRenderer.invoke(IPC.importAvatar),
  listAvatars: () => ipcRenderer.invoke(IPC.listAvatars),
  deleteAvatar: (avatar) => ipcRenderer.invoke(IPC.deleteAvatar, avatar),
  getAvatarContent: (avatar) => ipcRenderer.invoke(IPC.getAvatarContent, avatar),
  onSettingsVisibility: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, open: boolean): void => listener(open)
    ipcRenderer.on(IPC.settingsVisibility, handler)
    return () => ipcRenderer.removeListener(IPC.settingsVisibility, handler)
  }
}

contextBridge.exposeInMainWorld('waterAssistant', waterAssistant)
