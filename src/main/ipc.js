'use strict';

const { app, ipcMain, shell } = require('electron');
const dbApi = require('./db');
const files = require('./files');
const { getSpecSchema, isValidPhotoPath } = require('./specs');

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

function registerIpc(getMainWindow, getDb) {
  const isTrusted = (event) => {
    const win = getMainWindow();
    return Boolean(win) && event.sender === win.webContents;
  };

  // Canaux renvoyant { ok, data } ou { ok: false, error }
  const handleSafe = (channel, fn) => {
    ipcMain.handle(channel, async (event, ...args) => {
      if (!isTrusted(event)) throw new Error('Appelant non autorisé');
      try {
        return { ok: true, data: await fn(...args) };
      } catch (err) {
        console.error(`[${channel}]`, err);
        const isSqlite = err && typeof err.code === 'string' && err.code.startsWith('SQLITE');
        return { ok: false, error: isSqlite ? 'Erreur de base de données' : (err && err.message) || 'Erreur inconnue' };
      }
    });
  };

  const withThumbnail = (vehicle) =>
    vehicle ? { ...vehicle, thumbnail: vehicle.photo_path ? files.getThumbnail(vehicle.photo_path) : null } : null;

  ipcMain.handle('app:get-version', (event) => {
    if (!isTrusted(event)) throw new Error('Appelant non autorisé');
    return app.getVersion();
  });

  ipcMain.handle('db:get-status', (event) => {
    if (!isTrusted(event)) throw new Error('Appelant non autorisé');
    return dbApi.getDbStatus(getDb());
  });

  ipcMain.handle('shell:open-external', async (event, url) => {
    if (!isTrusted(event)) throw new Error('Appelant non autorisé');
    if (!isSafeExternalUrl(url)) {
      return { ok: false, error: 'URL refusée (http/https uniquement)' };
    }
    await shell.openExternal(url);
    return { ok: true };
  });

  handleSafe('vehicles:get-spec-schema', () => getSpecSchema());

  handleSafe('vehicles:list', () => dbApi.listVehicles(getDb()).map(withThumbnail));

  handleSafe('vehicles:get', (id) => withThumbnail(dbApi.getVehicle(getDb(), id)));

  handleSafe('vehicles:create', (input) => withThumbnail(dbApi.createVehicle(getDb(), input)));

  handleSafe('vehicles:update', (id, input) => {
    const db = getDb();
    const before = dbApi.getVehicle(db, id);
    if (!before) throw new Error('Véhicule introuvable');
    const after = dbApi.updateVehicle(db, id, input);
    if (before.photo_path && before.photo_path !== after.photo_path) {
      files.deletePhotoFile(before.photo_path);
    }
    return withThumbnail(after);
  });

  handleSafe('vehicles:remove', (id) => {
    const db = getDb();
    const before = dbApi.getVehicle(db, id);
    if (!before) return false;
    dbApi.deleteVehicle(db, id);
    if (before.photo_path) files.deletePhotoFile(before.photo_path);
    return true;
  });

  handleSafe('vehicles:pick-photo', () => files.pickVehiclePhoto(getMainWindow()));

  handleSafe('vehicles:discard-photo', (photoPath) => {
    if (!isValidPhotoPath(photoPath)) return false;
    const used = getDb().prepare('SELECT 1 FROM vehicles WHERE photo_path = ?').get(photoPath);
    if (used) return false;
    files.deletePhotoFile(photoPath);
    return true;
  });
}

module.exports = { registerIpc, isSafeExternalUrl };