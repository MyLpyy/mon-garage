'use strict';

const { app, dialog, nativeImage, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const documents = require('./documents');

const MAX_BYTES = 50 * 1024 * 1024;
const MAX_FILES_PER_LOG = 20;
const EXTENSIONS = { '.jpg': 'photo', '.jpeg': 'photo', '.png': 'photo', '.webp': 'photo', '.pdf': 'pdf' };
const PATH_PATTERN = documents.ATTACHMENT_PATH_PATTERN;

const staged = new Map();
const thumbnailCache = new Map();

const rootDir = () => path.join(app.getPath('userData'), 'attachments');
const tmpDir = () => path.join(rootDir(), '_tmp');

function sanitizeName(filePath) {
    const base = String(filePath).split(/[\\/]/).pop() || 'fichier';
    const clean = base
        .replace(/[\u0000-\u001f\u007f]/g, '')
        .replace(/[<>:"|?*]/g, '_')
        .trim();
    if (clean === '' || clean === '.' || clean === '..') return 'fichier';
    if (clean.length <= 120) return clean;
    const ext = path.extname(clean);
    return clean.slice(0, 120 - ext.length) + ext;
}

function matchesType(filePath, type) {
    const fd = fs.openSync(filePath, 'r');
    try {
        const header = Buffer.alloc(12);
        fs.readSync(fd, header, 0, 12, 0);
        if (type === 'pdf') return header.toString('ascii', 0, 4) === '%PDF';
        const isJpeg = header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff;
        const isPng = header.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
        const isWebp = header.toString('ascii', 0, 4) === 'RIFF' && header.toString('ascii', 8, 12) === 'WEBP';
        return isJpeg || isPng || isWebp;
    } finally {
        fs.closeSync(fd);
    }
}

function absolutePath(relativePath) {
    if (typeof relativePath !== 'string' || !PATH_PATTERN.test(relativePath)) {
        throw new Error('Chemin de pièce jointe invalide');
    }
    const absolute = path.join(app.getPath('userData'), ...relativePath.split('/'));
    if (!absolute.startsWith(rootDir() + path.sep)) throw new Error('Chemin de pièce jointe invalide');
    return absolute;
}

function removeFile(relativePath) {
    try {
        fs.unlinkSync(absolutePath(relativePath));
    } catch (err) {
        if (err.code !== 'ENOENT') console.error('Suppression de pièce jointe impossible :', err.message);
    }
    thumbnailCache.delete(relativePath);
}

function thumbnail(relativePath) {
    try {
        const absolute = absolutePath(relativePath);
        const mtime = fs.statSync(absolute).mtimeMs;
        const cached = thumbnailCache.get(relativePath);
        if (cached && cached.mtime === mtime) return cached.dataUrl;
        const image = nativeImage.createFromPath(absolute);
        if (image.isEmpty()) return null;
        const resized = image.resize({ width: 160, quality: 'good' });
        const dataUrl = `data:image/jpeg;base64,${resized.toJPEG(75).toString('base64')}`;
        thumbnailCache.set(relativePath, { mtime, dataUrl });
        return dataUrl;
    } catch {
        return null;
    }
}

function cleanupTmp() {
    staged.clear();
    fs.rmSync(tmpDir(), { recursive: true, force: true });
}

async function stageFiles(parentWindow) {
    const result = await dialog.showOpenDialog(parentWindow, {
        title: 'Ajouter des pièces jointes',
        properties: ['openFile', 'multiSelections'],
        filters: [{ name: 'Photos et PDF', extensions: ['jpg', 'jpeg', 'png', 'webp', 'pdf'] }]
    });
    if (result.canceled || result.filePaths.length === 0) return { canceled: true, files: [], errors: [] };

    fs.mkdirSync(tmpDir(), { recursive: true });
    const files = [];
    const errors = [];

    for (const source of result.filePaths.slice(0, MAX_FILES_PER_LOG)) {
        const nom = sanitizeName(source);
        try {
            const extension = path.extname(source).toLowerCase();
            const type = EXTENSIONS[extension];
            if (!type) throw new Error('format non pris en charge');
            const stats = fs.statSync(source);
            if (!stats.isFile()) throw new Error('fichier invalide');
            if (stats.size > MAX_BYTES) throw new Error('fichier trop volumineux (50 Mo maximum)');
            if (!matchesType(source, type)) throw new Error('contenu non valide');

            const token = crypto.randomUUID();
            const finalExtension = extension === '.jpeg' ? '.jpg' : extension;
            const tmpPath = path.join(tmpDir(), `${token}${finalExtension}`);
            fs.copyFileSync(source, tmpPath, fs.constants.COPYFILE_EXCL);
            staged.set(token, { tmpPath, nom, type, extension: finalExtension });
            files.push({ token, nom, type, size: stats.size });
        } catch (err) {
            errors.push(`${nom} : ${err.message}`);
        }
    }
    const ignores = result.filePaths.length - MAX_FILES_PER_LOG;
    if (ignores > 0) errors.push(`${ignores} fichier(s) ignoré(s) : ${MAX_FILES_PER_LOG} maximum par ajout`);
    return { canceled: false, files, errors };
}

function discardStaged(tokens) {
    for (const token of Array.isArray(tokens) ? tokens : []) {
        const item = typeof token === 'string' ? staged.get(token) : null;
        if (!item) continue;
        try {
            fs.unlinkSync(item.tmpPath);
        } catch {
            // Fichier déjà supprimé.
        }
        staged.delete(token);
    }
}

function commitStaged(db, vehicleId, logId, tokens) {
    const list = Array.isArray(tokens) ? tokens.filter((t) => typeof t === 'string') : [];
    if (list.length === 0) return;
    if (!Number.isInteger(vehicleId) || vehicleId < 1) throw new Error('Véhicule invalide');

    const isDocument = logId === null;
    const limit = isDocument ? documents.MAX_DOCUMENTS_PER_VEHICLE : MAX_FILES_PER_LOG;
    const existing = isDocument
        ? documents.countDocuments(db, vehicleId)
        : db.prepare('SELECT COUNT(*) AS n FROM attachments WHERE log_id = ?').get(logId).n;
    if (existing + list.length > limit) {
        throw new Error(
            isDocument
                ? `trop de documents (${limit} maximum par véhicule)`
                : `trop de pièces jointes (${limit} maximum par entretien)`
        );
    }

    const folder = path.join(rootDir(), String(vehicleId));
    fs.mkdirSync(folder, { recursive: true });
    const insert = db.prepare(
        'INSERT INTO attachments (vehicle_id, log_id, type, chemin, nom_original) VALUES (?, ?, ?, ?, ?)'
    );

    for (const token of list) {
        const item = staged.get(token);
        if (!item) throw new Error('une pièce jointe sélectionnée est introuvable, à ajouter à nouveau');
        const fileName = `${crypto.randomUUID()}${item.extension}`;
        fs.copyFileSync(item.tmpPath, path.join(folder, fileName), fs.constants.COPYFILE_EXCL);
        fs.unlinkSync(item.tmpPath);
        insert.run(vehicleId, logId, item.type, `attachments/${vehicleId}/${fileName}`, item.nom);
        staged.delete(token);
    }
}

function removeFromLog(db, logId, attachmentIds) {
    for (const id of Array.isArray(attachmentIds) ? attachmentIds : []) {
        if (!Number.isInteger(id) || id < 1) continue;
        const row = db.prepare('SELECT id, chemin FROM attachments WHERE id = ? AND log_id = ?').get(id, logId);
        if (!row) continue;
        removeFile(row.chemin);
        db.prepare('DELETE FROM attachments WHERE id = ?').run(row.id);
    }
}

function deleteLogAttachments(db, logId) {
    const rows = db.prepare('SELECT id, chemin FROM attachments WHERE log_id = ?').all(logId);
    for (const row of rows) removeFile(row.chemin);
    db.prepare('DELETE FROM attachments WHERE log_id = ?').run(logId);
}

function deleteVehicleFolder(vehicleId) {
    if (!Number.isInteger(vehicleId) || vehicleId < 1) return;
    fs.rmSync(path.join(rootDir(), String(vehicleId)), { recursive: true, force: true });
}

function listForLogs(db, logIds) {
    const result = {};
    if (!Array.isArray(logIds) || logIds.length === 0) return result;
    const rows = db
        .prepare(
            `SELECT id, log_id, type, chemin, nom_original FROM attachments
       WHERE log_id IN (${logIds.map(() => '?').join(',')}) ORDER BY id`
        )
        .all(...logIds);
    for (const row of rows) {
        if (!result[row.log_id]) result[row.log_id] = [];
        result[row.log_id].push({
            id: row.id,
            type: row.type,
            nom_original: row.nom_original,
            thumbnail: row.type === 'photo' ? thumbnail(row.chemin) : null
        });
    }
    return result;
}

async function openAttachment(db, id) {
    if (!Number.isInteger(id) || id < 1) throw new Error('Identifiant invalide');
    const row = db.prepare('SELECT chemin FROM attachments WHERE id = ?').get(id);
    if (!row) throw new Error('Pièce jointe introuvable');
    const absolute = absolutePath(row.chemin);
    if (!fs.existsSync(absolute)) throw new Error('Le fichier est introuvable sur le disque');
    const error = await shell.openPath(absolute);
    if (error) throw new Error(error);
    return true;
}

function withThumbnail(row) {
    return {
        id: row.id,
        type: row.type,
        nom_original: row.nom_original,
        created_at: row.created_at,
        thumbnail: row.type === 'photo' ? thumbnail(row.chemin) : null
    };
}

function listForVehicle(db, vehicleId) {
    return {
        documents: documents.listDocumentRows(db, vehicleId).map(withThumbnail),
        entretiens: documents.listEntryRows(db, vehicleId).map((row) => ({
            ...withThumbnail(row),
            log_id: row.log_id,
            log_date: row.log_date,
            log_type: row.log_type
        }))
    };
}

function removeDocument(db, id) {
    const row = documents.getDocumentRow(db, id);
    if (!row) return false;
    removeFile(row.chemin);
    documents.deleteDocumentRow(db, row.id);
    return true;
}

module.exports = {
    cleanupTmp,
    stageFiles,
    discardStaged,
    commitStaged,
    removeFromLog,
    deleteLogAttachments,
    deleteVehicleFolder,
    listForLogs,
    openAttachment,
    listForVehicle,
    absolutePath,
    removeDocument
};