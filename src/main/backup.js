'use strict';

const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const { runMigrations } = require('./db');
const { isValidPhotoPath } = require('./specs');
const { ATTACHMENT_PATH_PATTERN } = require('./documents');

const MIGRATIONS_DIR = path.join(__dirname, '..', '..', 'migrations');
const MANIFEST_NAME = 'manifest.json';
const DB_NAME = 'mon-garage.db';
const FORMAT = 1;
const TABLES = [
    'vehicles',
    'maintenance_plans',
    'maintenance_logs',
    'goals',
    'parts',
    'attachments',
    'settings',
    'templates'
];
const AUTO_PATTERN = /^avant-restauration-\d{8}-\d{6}$/;
const INVALID = "Ce dossier n'est pas une sauvegarde de Mon garage valide";

const pad = (n, length = 2) => String(n).padStart(length, '0');

/* ---------- Fichiers référencés par la base ---------- */

function listReferencedFiles(db) {
    const photos = db
        .prepare('SELECT DISTINCT photo_path AS p FROM vehicles WHERE photo_path IS NOT NULL')
        .all()
        .map((row) => row.p)
        .filter(isValidPhotoPath);
    const attachments = db
        .prepare('SELECT DISTINCT chemin AS p FROM attachments')
        .all()
        .map((row) => row.p)
        .filter((p) => ATTACHMENT_PATH_PATTERN.test(p));
    return { photos, attachments, all: [...photos, ...attachments] };
}

function isRegularFile(filePath) {
    try {
        return fs.lstatSync(filePath).isFile();
    } catch {
        return false;
    }
}

function missingFiles(baseDir, relativePaths) {
    return relativePaths.filter((rel) => !isRegularFile(path.join(baseDir, ...rel.split('/'))));
}

/* ---------- Manifeste ---------- */

function count(db, table) {
    return db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n;
}

function buildManifest(db, { appVersion, now = new Date() }) {
    return {
        application: 'mon-garage',
        format: FORMAT,
        app_version: String(appVersion),
        schema_version: db.pragma('user_version', { simple: true }),
        cree_le: now.toISOString(),
        nb_vehicules: count(db, 'vehicles'),
        nb_entretiens: count(db, 'maintenance_logs'),
        nb_fichiers: listReferencedFiles(db).all.length
    };
}

function parseManifest(text) {
    let data;
    try {
        data = JSON.parse(text);
    } catch {
        throw new Error('Le manifeste de la sauvegarde est illisible');
    }
    if (!data || typeof data !== 'object' || data.application !== 'mon-garage' || data.format !== FORMAT) {
        throw new Error(INVALID);
    }
    for (const key of ['schema_version', 'nb_vehicules', 'nb_entretiens', 'nb_fichiers']) {
        if (!Number.isInteger(data[key]) || data[key] < 0) throw new Error(INVALID);
    }
    if (typeof data.app_version !== 'string' || data.app_version.length > 30) throw new Error(INVALID);
    if (typeof data.cree_le !== 'string' || Number.isNaN(Date.parse(data.cree_le))) throw new Error(INVALID);
    return {
        application: data.application,
        format: data.format,
        app_version: data.app_version,
        schema_version: data.schema_version,
        cree_le: data.cree_le,
        nb_vehicules: data.nb_vehicules,
        nb_entretiens: data.nb_entretiens,
        nb_fichiers: data.nb_fichiers
    };
}

/* ---------- Création et inspection ---------- */

async function createBackupFile(db, destFile) {
    await db.backup(destFile);
}

function friendly(err) {
    if (err && typeof err.code === 'string' && err.code.startsWith('SQLITE')) {
        return new Error('La base de la sauvegarde est illisible ou endommagée');
    }
    return err;
}

// Travaille sur une copie (workFile) : le dossier de sauvegarde n'est jamais modifié.
function inspectBackup(backupDir, workFile) {
    const manifestPath = path.join(backupDir, MANIFEST_NAME);
    const dbPath = path.join(backupDir, DB_NAME);
    if (!isRegularFile(manifestPath) || !isRegularFile(dbPath)) {
        throw new Error("Ce dossier n'est pas une sauvegarde de Mon garage (manifest.json ou mon-garage.db manquant)");
    }
    if (fs.statSync(manifestPath).size > 100000) throw new Error(INVALID);
    const manifest = parseManifest(fs.readFileSync(manifestPath, 'utf8'));

    fs.copyFileSync(dbPath, workFile);
    let db = null;
    try {
        const probe = new Database(workFile, { readonly: true });
        let version;
        try {
            version = probe.pragma('user_version', { simple: true });
        } finally {
            probe.close();
        }
        if (version !== manifest.schema_version) {
            throw new Error('La base de la sauvegarde ne correspond pas à son manifeste');
        }

        db = new Database(workFile);
        db.pragma('foreign_keys = ON');
        runMigrations(db, MIGRATIONS_DIR);
        if (db.pragma('integrity_check', { simple: true }) !== 'ok' || db.pragma('foreign_key_check').length > 0) {
            throw new Error('La base de la sauvegarde est endommagée');
        }
        const refs = listReferencedFiles(db);
        const result = {
            manifest,
            refs,
            missing: missingFiles(backupDir, refs.all)
        };
        db.close();
        db = null;
        return result;
    } catch (err) {
        if (db) db.close();
        fs.rmSync(workFile, { force: true });
        throw friendly(err);
    }
}

/* ---------- Remplacement des données (une seule transaction) ---------- */

function columnsOf(db, schema, table) {
    return db
        .prepare(`PRAGMA ${schema}.table_info(${table})`)
        .all()
        .map((column) => column.name);
}

function hasSequenceTable(db, schema) {
    return Boolean(db.prepare(`SELECT 1 FROM ${schema}.sqlite_master WHERE name = 'sqlite_sequence'`).get());
}

function replaceAllData(db, sourceFile) {
    const version = db.pragma('user_version', { simple: true });
    db.prepare('ATTACH DATABASE ? AS sauvegarde').run(sourceFile);
    try {
        if (db.pragma('sauvegarde.user_version', { simple: true }) !== version) {
            throw new Error("La sauvegarde n'a pas la même version de base que l'application");
        }

        const run = db.transaction(() => {
            for (const table of TABLES) {
                if (columnsOf(db, 'main', table).join() !== columnsOf(db, 'sauvegarde', table).join()) {
                    throw new Error(`La table « ${table} » de la sauvegarde ne correspond pas à l'application`);
                }
            }
            for (const table of [...TABLES].reverse()) db.exec(`DELETE FROM main.${table}`);
            for (const table of TABLES) {
                const columns = columnsOf(db, 'main', table)
                    .map((name) => `"${name}"`)
                    .join(', ');
                db.exec(`INSERT INTO main.${table} (${columns}) SELECT ${columns} FROM sauvegarde.${table}`);
            }
            db.exec('INSERT OR IGNORE INTO main.settings (id) VALUES (1)');
            if (hasSequenceTable(db, 'main')) {
                db.exec('DELETE FROM main.sqlite_sequence');
                if (hasSequenceTable(db, 'sauvegarde')) {
                    db.exec('INSERT INTO main.sqlite_sequence (name, seq) SELECT name, seq FROM sauvegarde.sqlite_sequence');
                }
            }
            if (db.pragma('foreign_key_check').length > 0) throw new Error('constraint');
            return { vehicules: count(db, 'vehicles'), entretiens: count(db, 'maintenance_logs') };
        });

        try {
            return run();
        } catch (err) {
            const incoherent =
                (err && typeof err.code === 'string' && err.code.startsWith('SQLITE_CONSTRAINT')) ||
                (err && err.message === 'constraint');
            if (incoherent) throw new Error("La sauvegarde contient des données incohérentes. Rien n'a été modifié.");
            throw err;
        }
    } finally {
        db.exec('DETACH DATABASE sauvegarde');
    }
}

/* ---------- Noms et copies automatiques ---------- */

function backupFolderName(jour) {
    return `Mon garage - sauvegarde ${jour}`;
}

function autoBackupName(now = new Date()) {
    const date = `${pad(now.getFullYear(), 4)}${pad(now.getMonth() + 1)}${pad(now.getDate())}`;
    const heure = `${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
    return `avant-restauration-${date}-${heure}`;
}

function pruneAutoBackups(dir, keep = 5) {
    if (!fs.existsSync(dir)) return [];
    const names = fs
        .readdirSync(dir, { withFileTypes: true })
        .filter((entry) => entry.isDirectory() && AUTO_PATTERN.test(entry.name))
        .map((entry) => entry.name)
        .sort();
    const toDelete = names.slice(0, Math.max(0, names.length - keep));
    for (const name of toDelete) fs.rmSync(path.join(dir, name), { recursive: true, force: true });
    return toDelete;
}

module.exports = {
    MANIFEST_NAME,
    DB_NAME,
    listReferencedFiles,
    missingFiles,
    buildManifest,
    parseManifest,
    createBackupFile,
    inspectBackup,
    replaceAllData,
    backupFolderName,
    autoBackupName,
    pruneAutoBackups
};