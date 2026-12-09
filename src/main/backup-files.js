'use strict';

const { app, dialog, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const backup = require('./backup');
const due = require('./due');
const { createUniqueFolder } = require('./vehicle-export');

const KEEP_AUTO = 5;
const pending = new Map();

const userData = () => app.getPath('userData');
const restoreDir = () => path.join(userData(), '_restore');
const autoDir = () => path.join(userData(), 'sauvegardes-auto');

function cleanupRestoreTmp() {
    pending.clear();
    fs.rmSync(restoreDir(), { recursive: true, force: true });
}

function discard(token) {
    const item = typeof token === 'string' ? pending.get(token) : null;
    if (!item) return;
    fs.rmSync(item.workFile, { force: true });
    pending.delete(token);
}

function discardAll() {
    for (const token of [...pending.keys()]) discard(token);
}

function copyAll(fromBase, toBase, relativePaths) {
    let copies = 0;
    const avertissements = [];
    for (const rel of relativePaths) {
        try {
            const source = path.join(fromBase, ...rel.split('/'));
            const dest = path.join(toBase, ...rel.split('/'));
            if (!fs.lstatSync(source).isFile()) throw new Error('fichier invalide');
            fs.mkdirSync(path.dirname(dest), { recursive: true });
            fs.copyFileSync(source, dest, fs.constants.COPYFILE_EXCL);
            copies += 1;
        } catch (err) {
            avertissements.push(`${rel} : ${err.code === 'ENOENT' ? 'fichier introuvable' : err.message}`);
        }
    }
    return { copies, avertissements };
}

async function writeBackup(db, target) {
    fs.mkdirSync(target, { recursive: true });
    await backup.createBackupFile(db, path.join(target, backup.DB_NAME));
    const refs = backup.listReferencedFiles(db);
    const { copies, avertissements } = copyAll(userData(), target, refs.all);
    const manifest = backup.buildManifest(db, { appVersion: app.getVersion() });
    fs.writeFileSync(path.join(target, backup.MANIFEST_NAME), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
    return { manifest, copies, avertissements };
}

async function exportBackup(parentWindow, db) {
    const choix = await dialog.showOpenDialog(parentWindow, {
        title: 'Choisir où créer la sauvegarde',
        properties: ['openDirectory', 'createDirectory']
    });
    if (choix.canceled || choix.filePaths.length === 0) return { canceled: true };

    const target = createUniqueFolder(choix.filePaths[0], backup.backupFolderName(due.aujourdhui()));
    let result;
    try {
        result = await writeBackup(db, target);
    } catch (err) {
        fs.rmSync(target, { recursive: true, force: true });
        throw err;
    }
    shell.showItemInFolder(path.join(target, backup.MANIFEST_NAME));
    return {
        canceled: false,
        dossier: target,
        manifest: result.manifest,
        nb_fichiers: result.copies,
        avertissements: result.avertissements
    };
}

async function pickBackup(parentWindow) {
    const choix = await dialog.showOpenDialog(parentWindow, {
        title: 'Choisir le dossier de sauvegarde à restaurer',
        properties: ['openDirectory']
    });
    if (choix.canceled || choix.filePaths.length === 0) return { canceled: true };

    discardAll();
    fs.mkdirSync(restoreDir(), { recursive: true });
    const token = crypto.randomUUID();
    const workFile = path.join(restoreDir(), `${token}.db`);
    const info = backup.inspectBackup(choix.filePaths[0], workFile);
    pending.set(token, { dir: choix.filePaths[0], workFile, ...info });
    return {
        canceled: false,
        token,
        manifest: info.manifest,
        nb_manquants: info.missing.length,
        manquants: info.missing.slice(0, 10)
    };
}

function swapDir(name, staging, trash) {
    const live = path.join(userData(), name);
    const staged = path.join(staging, name);
    const old = path.join(trash, name);
    fs.mkdirSync(trash, { recursive: true });
    if (fs.existsSync(live)) fs.renameSync(live, old);
    try {
        if (fs.existsSync(staged)) fs.renameSync(staged, live);
    } catch (err) {
        if (fs.existsSync(old)) fs.renameSync(old, live);
        throw err;
    }
}

async function restoreBackup(db, token) {
    const item = typeof token === 'string' ? pending.get(token) : null;
    if (!item) throw new Error('Aucune sauvegarde sélectionnée. Recommence la sélection.');

    const staging = path.join(restoreDir(), `staging-${crypto.randomUUID()}`);
    const trash = path.join(restoreDir(), `old-${crypto.randomUUID()}`);
    const securite = path.join(autoDir(), backup.autoBackupName());

    try {
        try {
            await writeBackup(db, securite);
        } catch (err) {
            fs.rmSync(securite, { recursive: true, force: true });
            throw new Error(`Copie de sécurité impossible, restauration annulée : ${err.message}`);
        }

        const presents = item.refs.all.filter((rel) => !item.missing.includes(rel));
        const { copies, avertissements } = copyAll(item.dir, staging, presents);

        const resultat = backup.replaceAllData(db, item.workFile);

        try {
            swapDir('photos', staging, trash);
            swapDir('attachments', staging, trash);
        } catch (err) {
            throw new Error(
                `Les données ont été restaurées mais les fichiers n'ont pas pu être remplacés (${err.message}). ` +
                    `Ta copie de sécurité est dans : ${securite}`
            );
        }

        backup.pruneAutoBackups(autoDir(), KEEP_AUTO);
        return {
            ...resultat,
            nb_fichiers: copies,
            manquants: item.missing.length,
            avertissements,
            copie_securite: securite
        };
    } finally {
        fs.rmSync(staging, { recursive: true, force: true });
        fs.rmSync(trash, { recursive: true, force: true });
        discard(token);
    }
}

module.exports = { cleanupRestoreTmp, exportBackup, pickBackup, restoreBackup, discard };