const {
  app,
  BrowserWindow,
  ipcMain,
  clipboard,
  Notification,
  Tray,
  Menu,
  shell,
  dialog,
  screen,
  nativeImage,
} = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { CrabbiqDatabase } = require('./db');
const { DownloadEngine } = require('./downloadEngine');
const { extractMediaInfo } = require('./extractor');
const { isValidHttpUrlSyntax } = require('./security');

// Ensure single instance
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
}

// Required on Windows for native Toast Notifications to show app name & icon properly
app.setAppUserModelId('com.crabbiq.downloader');

let mainWindow = null;
let popupWindow = null;
let tray = null;
let db = null;
let engine = null;
let isQuitting = false;
let clipboardTimer = null;
let lastClipboardText = '';
const notifiedUrls = new Map(); // url -> timestamp

function isPortableMode() {
  if (process.env.PORTABLE_EXECUTABLE_DIR) return true;
  if (process.argv.includes('--portable')) return true;
  const exeDir = path.dirname(app.getPath('exe'));
  return fs.existsSync(path.join(exeDir, 'portable.marker'));
}

function getPortableBaseDir() {
  return process.env.PORTABLE_EXECUTABLE_DIR || path.dirname(app.getPath('exe'));
}

function getIconPath() {
  const candidates = [
    path.join(process.resourcesPath || '', 'logo.png'),
    path.join(__dirname, '..', 'resources', 'logo.png'),
    path.join(__dirname, '..', '..', 'Assets', 'Logo.png'),
  ];
  for (const c of candidates) {
    if (c && fs.existsSync(c)) return c;
  }
  return null;
}

function getTrayIcon() {
  const iconPath = getIconPath();
  if (!iconPath) return nativeImage.createEmpty();
  return nativeImage.createFromPath(iconPath).resize({ width: 16, height: 16 });
}

function getAppUrl(hash = '') {
  const isDev = !app.isPackaged && process.env.VITE_DEV_SERVER_URL;
  if (isDev) {
    return `${process.env.VITE_DEV_SERVER_URL}${hash}`;
  }
  const indexFile = path.join(__dirname, '..', 'dist-renderer', 'index.html');
  return `file://${indexFile}${hash}`;
}

function createMainWindow() {
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
    return mainWindow;
  }

  const iconPath = getIconPath();
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 1040,
    minHeight: 680,
    frame: false,
    backgroundColor: '#FFFFFF',
    icon: iconPath || undefined,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  mainWindow.loadURL(getAppUrl());
  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  mainWindow.on('maximize', () => {
    mainWindow?.webContents.send('window:maximized', true);
  });
  mainWindow.on('unmaximize', () => {
    mainWindow?.webContents.send('window:maximized', false);
  });

  mainWindow.on('close', (e) => {
    if (isQuitting || !db || !db.db) return;
    const settings = db.getAllSettings();
    if (settings.minimizeToTray) {
      e.preventDefault();
      mainWindow.hide();
    }
  });

  return mainWindow;
}

function computePopupBounds(position) {
  const { workArea } = screen.getPrimaryDisplay();
  const width = 400;
  const height = 270;
  const margin = 18;
  let x = workArea.x + workArea.width - width - margin;
  let y = workArea.y + workArea.height - height - margin;
  if (position === 'top-right') {
    y = workArea.y + margin;
  } else if (position === 'top-left') {
    x = workArea.x + margin;
    y = workArea.y + margin;
  } else if (position === 'bottom-left') {
    x = workArea.x + margin;
  }
  return { x, y, width, height };
}

function createOrShowPopup(prefillUrl = '') {
  const settings = db.getAllSettings();
  const alwaysOnTop = Boolean(settings.popupAlwaysOnTop);

  if (popupWindow && !popupWindow.isDestroyed()) {
    popupWindow.setAlwaysOnTop(alwaysOnTop, 'floating');
    if (popupWindow.isMinimized()) popupWindow.restore();
    popupWindow.show();
    popupWindow.focus();
    if (prefillUrl) {
      popupWindow.webContents.send('popup:prefill', prefillUrl);
    }
    return popupWindow;
  }

  const bounds = computePopupBounds(settings.popupPosition);
  const iconPath = getIconPath();

  popupWindow = new BrowserWindow({
    ...bounds,
    frame: false,
    transparent: true,
    resizable: false,
    skipTaskbar: false,
    alwaysOnTop,
    icon: iconPath || undefined,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  popupWindow.loadURL(getAppUrl('#/popup'));
  popupWindow.once('ready-to-show', () => {
    popupWindow.show();
    if (prefillUrl) {
      popupWindow.webContents.send('popup:prefill', prefillUrl);
    }
  });

  popupWindow.on('closed', () => {
    popupWindow = null;
  });

  return popupWindow;
}

function buildTrayMenu() {
  const settings = db.getAllSettings();
  const clipEnabled = Boolean(settings.clipboardDetection);

  return Menu.buildFromTemplate([
    {
      label: 'Open CRABBIQ',
      click: () => createMainWindow(),
    },
    {
      label: 'Open Downloads',
      click: () => {
        const win = createMainWindow();
        win.webContents.send('app:navigate', 'downloads');
      },
    },
    {
      label: 'Open Pinned Popup',
      click: () => createOrShowPopup(),
    },
    { type: 'separator' },
    {
      label: 'Pause All Downloads',
      click: () => engine.pauseAll(),
    },
    {
      label: 'Resume All Downloads',
      click: () => engine.resumeAll(),
    },
    { type: 'separator' },
    {
      label: clipEnabled ? 'Disable Clipboard Detection' : 'Enable Clipboard Detection',
      click: () => {
        const updated = db.updateSettings({ clipboardDetection: !clipEnabled });
        broadcastSettings(updated);
        updateTrayMenu();
      },
    },
    {
      label: 'Open Download Folder',
      click: () => {
        const s = db.getAllSettings();
        fs.mkdirSync(s.downloadDir, { recursive: true });
        shell.openPath(s.downloadDir);
      },
    },
    { type: 'separator' },
    {
      label: 'Exit',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);
}

function updateTrayMenu() {
  if (tray && !tray.isDestroyed()) {
    tray.setContextMenu(buildTrayMenu());
  }
}

function createTray() {
  tray = new Tray(getTrayIcon());
  tray.setToolTip('CRABBIQ — All-in-One Downloader');
  tray.setContextMenu(buildTrayMenu());
  tray.on('double-click', () => createMainWindow());
}

function showClipboardNotification(detectedUrl) {
  const iconPath = getIconPath();
  let hostLabel = 'Supported media link';
  try {
    hostLabel = new URL(detectedUrl).hostname.replace(/^www\./, '');
  } catch {}

  const openTarget = () => {
    const settings = db.getAllSettings();
    if (settings.showDownloadPopup) {
      createOrShowPopup(detectedUrl);
    } else {
      const win = createMainWindow();
      win.webContents.send('app:open-url', detectedUrl);
    }
  };

  try {
    if (Notification.isSupported()) {
      const notif = new Notification({
        title: 'CRABBIQ — Download link detected',
        body: `${hostLabel} • ${detectedUrl.slice(0, 110)}${detectedUrl.length > 110 ? '...' : ''}`,
        icon: iconPath || undefined,
      });
      notif.on('click', openTarget);
      notif.show();
    }
  } catch {}

  // Also show the dedicated CRABBIQ Pinnable Popup immediately when enabled,
  // because Windows Action Center often suppresses toasts for portable/unregistered EXEs.
  const settings = db.getAllSettings();
  if (settings.showDownloadPopup) {
    createOrShowPopup(detectedUrl);
  }
}

function startClipboardMonitor() {
  if (clipboardTimer) clearInterval(clipboardTimer);
  try {
    lastClipboardText = clipboard.readText() || '';
  } catch {
    lastClipboardText = '';
  }

  clipboardTimer = setInterval(() => {
    const settings = db.getAllSettings();
    if (!settings.clipboardDetection) return;

    let current = '';
    try {
      current = (clipboard.readText() || '').trim();
    } catch {
      return;
    }

    if (!current || current === lastClipboardText) return;
    lastClipboardText = current;

    if (!isValidHttpUrlSyntax(current)) return;

    // Never re-notify for a link already notified in this session
    if (notifiedUrls.has(current)) return;

    notifiedUrls.set(current, Date.now());
    if (notifiedUrls.size > 200) {
      const firstKey = notifiedUrls.keys().next().value;
      notifiedUrls.delete(firstKey);
    }

    showClipboardNotification(current);
  }, 600);
}

function broadcastSettings(settings) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('settings:updated', settings);
  }
  if (popupWindow && !popupWindow.isDestroyed()) {
    popupWindow.webContents.send('settings:updated', settings);
  }
}

function registerIpc() {
  ipcMain.handle('app:getInfo', () => ({
    version: app.getVersion(),
    isPortable: isPortableMode(),
    dataDir: db.dataDir,
    platform: process.platform,
    arch: process.arch,
  }));

  ipcMain.handle('app:openExternal', (_e, url) => {
    if (typeof url === 'string' && (url.startsWith('https://') || url.startsWith('http://'))) {
      shell.openExternal(url);
      return true;
    }
    return false;
  });

  ipcMain.handle('window:minimize', (e) => {
    BrowserWindow.fromWebContents(e.sender)?.minimize();
  });

  ipcMain.handle('window:maximizeToggle', (e) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    if (!win) return false;
    if (win.isMaximized()) {
      win.unmaximize();
      return false;
    }
    win.maximize();
    return true;
  });

  ipcMain.handle('window:close', (e) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    if (!win) return;
    if (win === popupWindow) {
      win.close();
      return;
    }
    const settings = db.getAllSettings();
    if (settings.minimizeToTray) {
      win.hide();
    } else {
      isQuitting = true;
      app.quit();
    }
  });

  ipcMain.handle('popup:setPinned', (_e, pinned) => {
    const val = Boolean(pinned);
    db.updateSettings({ popupAlwaysOnTop: val });
    if (popupWindow && !popupWindow.isDestroyed()) {
      popupWindow.setAlwaysOnTop(val, 'floating');
    }
    return val;
  });

  ipcMain.handle('popup:getPinned', () => {
    if (popupWindow && !popupWindow.isDestroyed()) {
      return popupWindow.isAlwaysOnTop();
    }
    return Boolean(db.getAllSettings().popupAlwaysOnTop);
  });

  ipcMain.handle('popup:toggle', () => {
    if (popupWindow && !popupWindow.isDestroyed() && popupWindow.isVisible()) {
      popupWindow.close();
      return false;
    }
    createOrShowPopup();
    return true;
  });

  ipcMain.handle('popup:resize', (_e, height) => {
    if (popupWindow && !popupWindow.isDestroyed()) {
      const bounds = popupWindow.getBounds();
      const targetH = Math.max(260, Math.min(560, Number(height) || 270));
      const delta = targetH - bounds.height;
      popupWindow.setBounds({
        x: bounds.x,
        y: Math.max(20, bounds.y - delta),
        width: bounds.width,
        height: targetH,
      }, true);
    }
    return true;
  });

  ipcMain.handle('popup:openInMain', (_e, url) => {
    const win = createMainWindow();
    if (url) {
      win.webContents.send('app:open-url', url);
    }
  });

  ipcMain.handle('clipboard:read', () => {
    return (clipboard.readText() || '').trim();
  });

  ipcMain.handle('clipboard:testNotification', () => {
    const sample = (clipboard.readText() || '').trim();
    const testUrl = isValidHttpUrlSyntax(sample) ? sample : 'https://youtube.com/shorts/5fcaMzSsDq0';
    showClipboardNotification(testUrl);
    return true;
  });

  ipcMain.handle('media:extract', async (_e, url) => {
    return extractMediaInfo(url);
  });

  ipcMain.handle('downloads:list', () => db.getAllDownloads());

  ipcMain.handle('downloads:start', (_e, payload) => {
    return engine.enqueue(payload);
  });

  ipcMain.handle('downloads:pause', (_e, id) => {
    engine.pause(id);
    return true;
  });

  ipcMain.handle('downloads:resume', (_e, id) => {
    engine.resume(id);
    return true;
  });

  ipcMain.handle('downloads:cancel', (_e, id) => {
    engine.cancel(id);
    return true;
  });

  ipcMain.handle('downloads:retry', (_e, id) => {
    engine.retry(id);
    return true;
  });

  ipcMain.handle('downloads:remove', (_e, id) => {
    engine.cancel(id);
    db.deleteDownload(id);
    return db.getAllDownloads();
  });

  ipcMain.handle('downloads:clearHistory', () => {
    db.clearHistory();
    return db.getAllDownloads();
  });

  ipcMain.handle('downloads:openFile', (_e, filePath) => {
    if (filePath && fs.existsSync(filePath)) {
      shell.openPath(filePath);
      return true;
    }
    return false;
  });

  ipcMain.handle('downloads:openFolder', (_e, filePath) => {
    if (filePath && fs.existsSync(filePath)) {
      shell.showItemInFolder(filePath);
      return true;
    }
    const dir = db.getAllSettings().downloadDir;
    fs.mkdirSync(dir, { recursive: true });
    shell.openPath(dir);
    return true;
  });

  ipcMain.handle('settings:get', () => db.getAllSettings());

  ipcMain.handle('settings:update', (_e, patch) => {
    const updated = db.updateSettings(patch);
    engine.applySettings();
    if ('startWithWindows' in patch && !isPortableMode()) {
      app.setLoginItemSettings({ openAtLogin: Boolean(updated.startWithWindows) });
    }
    if ('popupAlwaysOnTop' in patch && popupWindow && !popupWindow.isDestroyed()) {
      popupWindow.setAlwaysOnTop(Boolean(updated.popupAlwaysOnTop), 'floating');
    }
    updateTrayMenu();
    broadcastSettings(updated);
    return updated;
  });

  ipcMain.handle('settings:chooseDownloadDir', async (e) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    const res = await dialog.showOpenDialog(win, {
      properties: ['openDirectory', 'createDirectory'],
      defaultPath: db.getAllSettings().downloadDir,
    });
    if (res.canceled || !res.filePaths[0]) return null;
    const updated = db.updateSettings({ downloadDir: res.filePaths[0] });
    broadcastSettings(updated);
    return res.filePaths[0];
  });
}

app.on('second-instance', () => {
  createMainWindow();
});

app.whenReady().then(async () => {
  const portable = isPortableMode();
  const dataDir = portable
    ? path.join(getPortableBaseDir(), 'data')
    : app.getPath('userData');
  const defaultDownloadDir = portable
    ? path.join(getPortableBaseDir(), 'Downloads')
    : path.join(app.getPath('downloads'), 'CRABBIQ');

  db = await CrabbiqDatabase.create(dataDir, defaultDownloadDir);
  engine = new DownloadEngine(db);

  engine.on('updated', (item) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('downloads:updated', item);
    }
    if (popupWindow && !popupWindow.isDestroyed()) {
      popupWindow.webContents.send('downloads:updated', item);
    }
  });

  registerIpc();
  createTray();
  createMainWindow();
  startClipboardMonitor();
});

app.on('before-quit', () => {
  isQuitting = true;
  if (clipboardTimer) clearInterval(clipboardTimer);
  if (db) db.close();
});

app.on('window-all-closed', () => {
  // Keep alive in tray on Windows unless explicitly quitting
});
