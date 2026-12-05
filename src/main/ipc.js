'use strict';

const { app, ipcMain, shell } = require('electron');

function isSafeExternalUrl(value) {
  if (typeof value !== 'string' || value.length === 0 || value.length > 2048) {
    return false;
  }
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

function registerIpc(getMainWindow) {
  const isTrusted = (event) => {
    const win = getMainWindow();
    return Boolean(win) && event.sender === win.webContents;
  };

  ipcMain.handle('app:get-version', (event) => {
    if (!isTrusted(event)) throw new Error('Appelant non autorisé');
    return app.getVersion();
  });

  ipcMain.handle('shell:open-external', async (event, url) => {
    if (!isTrusted(event)) throw new Error('Appelant non autorisé');
    if (!isSafeExternalUrl(url)) {
      return { ok: false, error: 'URL refusée (http/https uniquement)' };
    }
    await shell.openExternal(url);
    return { ok: true };
  });
}

module.exports = { registerIpc, isSafeExternalUrl };