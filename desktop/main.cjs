// RM Ledger — Windows desktop shell.
// Loads the hosted web app, so the desktop app always shows the same live data as the browser.
const { app, BrowserWindow, shell, Menu } = require('electron')
const path = require('path')
const { autoUpdater } = require('electron-updater')

const APP_URL = process.env.RM_LEDGER_URL || require('./package.json').appUrl
const APP_ORIGIN = new URL(APP_URL).origin

let win

function createWindow() {
  win = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    title: 'RM Ledger',
    icon: path.join(__dirname, 'icon.png'),
    backgroundColor: '#f8fafc',
    autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: true },
  })

  win.loadURL(APP_URL)

  // No internet / site down → friendly offline page with a retry button
  win.webContents.on('did-fail-load', (_e, code, _desc, url, isMainFrame) => {
    if (!isMainFrame || code === -3) return // -3 = aborted (normal during navigation)
    win.loadFile(path.join(__dirname, 'offline.html'), { query: { url: APP_URL } })
  })

  // Keep the app on its own site; anything else (signed PDF links, external sites) opens in the default browser
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http')) shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (e, url) => {
    if (url.startsWith('file:')) return
    if (new URL(url).origin !== APP_ORIGIN) { e.preventDefault(); shell.openExternal(url) }
  })
}

// Only one window — a second launch focuses the existing one
if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus() } })
  app.whenReady().then(() => {
    Menu.setApplicationMenu(Menu.buildFromTemplate([
      { label: 'View', submenu: [{ role: 'reload' }, { role: 'forceReload' }, { type: 'separator' }, { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { role: 'togglefullscreen' }] },
    ]))
    createWindow()
    if (app.isPackaged) autoUpdater.checkForUpdatesAndNotify().catch(() => {})
  })
  app.on('window-all-closed', () => app.quit())
}
