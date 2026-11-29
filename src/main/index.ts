import { app, shell, BrowserWindow, dialog, ipcMain } from 'electron'
import { join } from 'path'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import icon from '../../resources/icon.png?asset'
import { reportToUser, setAlertSink } from './alerts'
import { MAIN_ALERT_CHANNEL } from '../shared/types'
import { initDatabase, closeDatabase } from './persistence/database'
import { registerIpcHandlers } from './ipc'
import type { GameEngine } from './game/engine'

let engine: GameEngine | null = null
let mainWindow: BrowserWindow | null = null

function createWindow(): void {
  // Create the browser window.
  const window = new BrowserWindow({
    width: 900,
    height: 670,
    show: false,
    autoHideMenuBar: true,
    ...(process.platform === 'linux' ? { icon } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      // The preload only uses ipcRenderer/contextBridge, so the renderer can
      // run sandboxed. Context isolation stays on (Electron's default).
      sandbox: true
    }
  })

  mainWindow = window

  window.on('ready-to-show', () => {
    window.show()
  })
  window.on('closed', () => {
    if (mainWindow === window) mainWindow = null
  })

  window.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  // HMR for renderer base on electron-vite cli.
  // Load the remote URL for development or the local html file for production.
  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    window.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    window.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

// This method will be called when Electron has finished
// initialization and is ready to create browser windows.
// Some APIs can only be used after this event occurs.
app.whenReady().then(() => {
  // Set app user model id for windows
  electronApp.setAppUserModelId('com.electron')

  // Default open or close DevTools by F12 in development
  // and ignore CommandOrControl + R in production.
  // see https://github.com/alex8088/electron-toolkit/tree/master/packages/utils
  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  // Route main-process failures to the renderer's error line. Before the
  // window exists — or after it has gone — fall back to a native dialog,
  // since there is nowhere else for them to surface.
  setAlertSink((alert) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send(MAIN_ALERT_CHANNEL, alert)
    } else {
      dialog.showErrorBox(alert.message, alert.detail ?? '')
    }
  })

  // Nothing else catches these, and an Electron main process keeps running
  // after them, so without this they are lost entirely.
  process.on('uncaughtException', (err) => {
    reportToUser('Unexpected error in the main process', err)
  })
  process.on('unhandledRejection', (reason) => {
    reportToUser('Unhandled promise rejection in the main process', reason)
  })

  // Initialize database and wire the game engine to IPC. Handlers only accept
  // invocations from this app's own window.
  try {
    initDatabase()
  } catch (err) {
    // Without a database there is no game to show, so this is fatal: report
    // it in a dialog the player cannot miss and stop rather than opening a
    // window that fails on every action.
    const detail = err instanceof Error ? (err.stack ?? err.message) : String(err)
    console.error('Could not open the database', err)
    dialog.showErrorBox('Could not open the database', detail)
    app.quit()
    return
  }
  engine = registerIpcHandlers(
    ipcMain,
    (event) => mainWindow !== null && event.sender === mainWindow.webContents
  )

  createWindow()

  app.on('activate', function () {
    // On macOS it's common to re-create a window in the app when the
    // dock icon is clicked and there are no other windows open.
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

// Quit when all windows are closed, except on macOS. There, it's common
// for applications and their menu bar to stay active until the user quits
// explicitly with Cmd + Q.
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    // Close the open game row and the database connection before quitting
    engine?.endSession()
    closeDatabase()
    app.quit()
  }
})

// In this file you can include the rest of your app's specific main process
// code. You can also put them in separate files and require them here.
