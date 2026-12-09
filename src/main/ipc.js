'use strict';

const { app, ipcMain, shell } = require('electron');
const dbApi = require('./db');
const logsApi = require('./logs');
const plansApi = require('./plans');
const goalsApi = require('./goals');
const dashboardApi = require('./dashboard');
const files = require('./files');
const attachments = require('./attachments');
const { getSpecSchema, isValidPhotoPath } = require('./specs');
const vehicleExport = require('./vehicle-export');
const backupFiles = require('./backup-files');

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

function tokensOf(input) {
  return input && Array.isArray(input.attachment_tokens)
    ? input.attachment_tokens.filter((t) => typeof t === 'string')
    : [];
}

function registerIpc(getMainWindow, getDb) {
  attachments.cleanupTmp();
  backupFiles.cleanupRestoreTmp();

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

  const withAttachments = (db, log, avertissement) => ({
    ...log,
    attachments: attachments.listForLogs(db, [log.id])[log.id] || [],
    avertissement: avertissement || null
  });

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

  /* ---------- Véhicules ---------- */

  handleSafe('vehicles:get-spec-schema', () => getSpecSchema());

  handleSafe('vehicles:list', () => {
    const db = getDb();
    const last = logsApi.lastLogByVehicle(db);
    const suivis = plansApi.summariesByVehicle(db);
    return dbApi.listVehicles(db).map((vehicle) => ({
      ...withThumbnail(vehicle),
      dernier_entretien: last[vehicle.id] || null,
      suivi: suivis[vehicle.id] || { statut: 'inconnu', prochain: null, en_retard: 0, bientot: 0 }
    }));
  });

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
    attachments.deleteVehicleFolder(before.id);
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

  /* ---------- Historique d'entretien ---------- */

  handleSafe('logs:list', (vehicleId, filters) => {
    const db = getDb();
    const logs = logsApi.listLogs(db, vehicleId, filters);
    const byLog = attachments.listForLogs(
      db,
      logs.map((log) => log.id)
    );
    return logs.map((log) => ({ ...log, attachments: byLog[log.id] || [] }));
  });

  handleSafe('logs:summary', (vehicleId) => logsApi.getSummary(getDb(), vehicleId));

  handleSafe('logs:types', (vehicleId) => logsApi.listKnownTypes(getDb(), vehicleId));

  handleSafe('logs:create', (vehicleId, input) => {
    const db = getDb();
    const tokens = tokensOf(input);
    const log = logsApi.createLog(db, vehicleId, input);
    let avertissement = null;
    try {
      attachments.commitStaged(db, log.vehicle_id, log.id, tokens);
    } catch (err) {
      attachments.discardStaged(tokens);
      avertissement = `Entretien enregistré, mais les pièces jointes ont échoué : ${err.message}`;
    }
    return withAttachments(db, log, avertissement);
  });

  handleSafe('logs:update', (logId, input) => {
    const db = getDb();
    const tokens = tokensOf(input);
    const updated = logsApi.updateLog(db, logId, input);
    if (!updated) throw new Error('Entretien introuvable');

    const toRemove = Array.isArray(input.remove_attachment_ids) ? input.remove_attachment_ids : [];
    attachments.removeFromLog(db, updated.id, toRemove);

    let avertissement = null;
    try {
      attachments.commitStaged(db, updated.vehicle_id, updated.id, tokens);
    } catch (err) {
      attachments.discardStaged(tokens);
      avertissement = `Entretien enregistré, mais les pièces jointes ont échoué : ${err.message}`;
    }
    return withAttachments(db, updated, avertissement);
  });

  handleSafe('logs:remove', (logId) => {
    const db = getDb();
    const existing = logsApi.getLog(db, logId);
    if (!existing) return false;
    attachments.deleteLogAttachments(db, existing.id);
    return logsApi.deleteLog(db, existing.id);
  });

  /* ---------- Entretiens prévus ---------- */

  handleSafe('plans:list', (vehicleId) => plansApi.listPlansWithDue(getDb(), vehicleId));

  handleSafe('plans:create', (vehicleId, input) => plansApi.createPlan(getDb(), vehicleId, input));

  handleSafe('plans:update', (planId, input) => {
    const plan = plansApi.updatePlan(getDb(), planId, input);
    if (!plan) throw new Error('Entretien prévu introuvable');
    return plan;
  });

  handleSafe('plans:remove', (planId) => plansApi.deletePlan(getDb(), planId));

  handleSafe('plans:mark-done', (planId, input) => {
    const db = getDb();
    const tokens = tokensOf(input);
    const result = plansApi.markDone(db, planId, input);
    if (!result) throw new Error('Entretien prévu introuvable');
    let avertissement = null;
    try {
      attachments.commitStaged(db, result.log.vehicle_id, result.log.id, tokens);
    } catch (err) {
      attachments.discardStaged(tokens);
      avertissement = `Entretien enregistré, mais les pièces jointes ont échoué : ${err.message}`;
    }
    return { ...withAttachments(db, result.log, avertissement), plan: result.plan };
  });

  /* ---------- Objectifs et pièces ---------- */

  handleSafe('goals:list', (vehicleId) => {
    const goals = goalsApi.listGoals(getDb(), vehicleId);
    return { goals, totaux: goalsApi.computeTotals(goals) };
  });

  handleSafe('goals:create', (vehicleId, input) => goalsApi.createGoal(getDb(), vehicleId, input));

  handleSafe('goals:update', (goalId, input) => {
    const goal = goalsApi.updateGoal(getDb(), goalId, input);
    if (!goal) throw new Error('Objectif introuvable');
    return goal;
  });

  handleSafe('goals:remove', (goalId) => goalsApi.deleteGoal(getDb(), goalId));

  handleSafe('parts:create', (goalId, input) => goalsApi.createPart(getDb(), goalId, input));

  handleSafe('parts:update', (partId, input) => {
    const part = goalsApi.updatePart(getDb(), partId, input);
    if (!part) throw new Error('Pièce introuvable');
    return part;
  });

  handleSafe('parts:remove', (partId) => goalsApi.deletePart(getDb(), partId));

  handleSafe('parts:add-to-history', (partId, input) => {
    const db = getDb();
    const tokens = tokensOf(input);
    const result = goalsApi.markPartInstalled(db, partId, input);
    if (!result) throw new Error('Pièce introuvable');
    let avertissement = null;
    try {
      attachments.commitStaged(db, result.log.vehicle_id, result.log.id, tokens);
    } catch (err) {
      attachments.discardStaged(tokens);
      avertissement = `Entretien enregistré, mais les pièces jointes ont échoué : ${err.message}`;
    }
    return { ...withAttachments(db, result.log, avertissement), part: result.part };
  });

  /* ---------- Tableau de bord ---------- */

  handleSafe('dashboard:get', (vehicleId) => dashboardApi.getDashboard(getDb(), vehicleId));

  /* ---------- Pièces jointes ---------- */

  handleSafe('attachments:stage', () => attachments.stageFiles(getMainWindow()));

  handleSafe('attachments:discard', (tokens) => {
    attachments.discardStaged(tokens);
    return true;
  });

  handleSafe('attachments:open', (id) => attachments.openAttachment(getDb(), id));

  /* ---------- Documents du véhicule ---------- */

  handleSafe('documents:list', (vehicleId) => attachments.listForVehicle(getDb(), vehicleId));

  handleSafe('documents:add', async (vehicleId) => {
    const db = getDb();
    if (!Number.isInteger(vehicleId) || vehicleId < 1) throw new Error('Véhicule invalide');
    if (!dbApi.getVehicle(db, vehicleId)) throw new Error('Véhicule introuvable');
    const staged = await attachments.stageFiles(getMainWindow());
    if (staged.canceled) return { canceled: true, ajoutes: 0, errors: [] };
    const tokens = staged.files.map((file) => file.token);
    try {
      attachments.commitStaged(db, vehicleId, null, tokens);
    } catch (err) {
      attachments.discardStaged(tokens);
      throw err;
    }
    return { canceled: false, ajoutes: tokens.length, errors: staged.errors };
  });

  handleSafe('documents:remove', (id) => attachments.removeDocument(getDb(), id));

  /* ---------- Export ---------- */

  handleSafe('export:vehicle', (vehicleId) => vehicleExport.exportVehicle(getMainWindow(), getDb(), vehicleId));

  /* ---------- Sauvegarde et restauration ---------- */

  handleSafe('backup:create', () => backupFiles.exportBackup(getMainWindow(), getDb()));

  handleSafe('backup:pick', () => backupFiles.pickBackup(getMainWindow()));

  handleSafe('backup:restore', (token) => backupFiles.restoreBackup(getDb(), token));

  handleSafe('backup:discard', (token) => {
    backupFiles.discard(token);
    return true;
  });

  handleSafe('backup:reload', () => {
    const win = getMainWindow();
    if (win) win.webContents.reload();
    return true;
  });

}

module.exports = { registerIpc, isSafeExternalUrl };