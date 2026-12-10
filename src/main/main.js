'use strict';

const { app, BrowserWindow, Menu, dialog, session, shell } = require('electron');
const path = require('path');
const { registerIpc, isSafeExternalUrl } = require('./ipc');
const { openDatabase } = require('./db');

const isDev = process.argv.includes('--dev');
let mainWindow = null;
let db = null;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    show: false,
    backgroundColor: '#0a0a0a',
    title: 'Mon garage',
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      devTools: isDev
    }
  });

  mainWindow.setMenuBarVisibility(false);
  mainWindow.once('ready-to-show', () => mainWindow.show());

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isSafeExternalUrl(url)) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event) => {
    event.preventDefault();
  });

  mainWindow.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));

  if (isDev) {
    mainWindow.webContents.openDevTools({ mode: 'detach' });
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.on('web-contents-created', (_event, contents) => {
  contents.on('will-attach-webview', (e) => e.preventDefault());
});

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });

  app.whenReady().then(() => {
    if (!isDev) {
      // Menu minimal : garde le copier-coller, sans rechargement ni outils de développement.
      Menu.setApplicationMenu(Menu.buildFromTemplate([{ role: 'editMenu' }]));
    }

    session.defaultSession.setPermissionRequestHandler((_wc, _permission, callback) => {
      callback(false);
    });

    try {
      db = openDatabase(path.join(app.getPath('userData'), 'mon-garage.db'));
    } catch (err) {
      dialog.showErrorBox('Erreur de base de données', err.message);
      app.quit();
      return;
    }

    registerIpc(
      () => mainWindow,
      () => db
    );
    createWindow();
  });
}

app.on('before-quit', () => {
  if (db) {
    db.close();
    db = null;
  }
});

app.on('window-all-closed', () => app.quit());
