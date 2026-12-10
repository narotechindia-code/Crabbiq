const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('crabbiq', {
  getAppInfo: () => ipcRenderer.invoke('app:getInfo'),
  openExternal: (url) => ipcRenderer.invoke('app:openExternal', url),
  minimize: () => ipcRenderer.invoke('window:minimize'),
  maximizeToggle: () => ipcRenderer.invoke('window:maximizeToggle'),
  closeWindow: () => ipcRenderer.invoke('window:close'),

  setPopupPinned: (pinned) => ipcRenderer.invoke('popup:setPinned', pinned),
  getPopupPinned: () => ipcRenderer.invoke('popup:getPinned'),
  togglePopup: () => ipcRenderer.invoke('popup:toggle'),
  resizePopup: (height) => ipcRenderer.invoke('popup:resize', height),
  openInMain: (url) => ipcRenderer.invoke('popup:openInMain', url),

  readClipboard: () => ipcRenderer.invoke('clipboard:read'),
  testClipboardNotification: () => ipcRenderer.invoke('clipboard:testNotification'),
  extractMedia: (url) => ipcRenderer.invoke('media:extract', url),

  listDownloads: () => ipcRenderer.invoke('downloads:list'),
  startDownload: (payload) => ipcRenderer.invoke('downloads:start', payload),
  pauseDownload: (id) => ipcRenderer.invoke('downloads:pause', id),
  resumeDownload: (id) => ipcRenderer.invoke('downloads:resume', id),
  cancelDownload: (id) => ipcRenderer.invoke('downloads:cancel', id),
  retryDownload: (id) => ipcRenderer.invoke('downloads:retry', id),
  removeDownload: (id) => ipcRenderer.invoke('downloads:remove', id),
  clearHistory: () => ipcRenderer.invoke('downloads:clearHistory'),
  openFile: (filePath) => ipcRenderer.invoke('downloads:openFile', filePath),
  openFolder: (filePath) => ipcRenderer.invoke('downloads:openFolder', filePath),

  getSettings: () => ipcRenderer.invoke('settings:get'),
  updateSettings: (patch) => ipcRenderer.invoke('settings:update', patch),
  chooseDownloadDir: () => ipcRenderer.invoke('settings:chooseDownloadDir'),

  onDownloadUpdated: (cb) => {
    const listener = (_e, item) => cb(item);
    ipcRenderer.on('downloads:updated', listener);
    return () => ipcRenderer.removeListener('downloads:updated', listener);
  },
  onSettingsUpdated: (cb) => {
    const listener = (_e, s) => cb(s);
    ipcRenderer.on('settings:updated', listener);
    return () => ipcRenderer.removeListener('settings:updated', listener);
  },
  onNavigate: (cb) => {
    const listener = (_e, tab) => cb(tab);
    ipcRenderer.on('app:navigate', listener);
    return () => ipcRenderer.removeListener('app:navigate', listener);
  },
  onOpenUrl: (cb) => {
    const listener = (_e, url) => cb(url);
    ipcRenderer.on('app:open-url', listener);
    return () => ipcRenderer.removeListener('app:open-url', listener);
  },
  onPopupPrefill: (cb) => {
    const listener = (_e, url) => cb(url);
    ipcRenderer.on('popup:prefill', listener);
    return () => ipcRenderer.removeListener('popup:prefill', listener);
  },
  onMaximizedChanged: (cb) => {
    const listener = (_e, val) => cb(val);
    ipcRenderer.on('window:maximized', listener);
    return () => ipcRenderer.removeListener('window:maximized', listener);
  },
});
