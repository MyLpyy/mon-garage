'use strict';

const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Database = require('better-sqlite3');
const { openDatabase, createVehicle, deleteVehicle } = require('../src/main/db');
const logsApi = require('../src/main/logs');
const goalsApi = require('../src/main/goals');
const backup = require('../src/main/backup');

const UUID_A = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const UUID_B = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';

async function main(tmp) {
    // Base source avec des données variées
    const a = openDatabase(path.join(tmp, 'a.db'));
    const photo = `photos/${UUID_A}.jpg`;
    const moto = createVehicle(a, {
        type: 'moto',
        marque: 'Ducati',
        modele: 'Monster 695',
        annee: 2007,
        km_actuel: 12000,
        photo_path: photo,
        notes: 'Remarque'
    });
    createVehicle(a, { type: 'voiture', marque: 'Renault', modele: 'Clio', annee: 2015, km_actuel: 90000 });
    const temporaire = createVehicle(a, { type: 'moto', marque: 'Temp', modele: 'X', annee: 2000 });
    deleteVehicle(a, temporaire.id);

    const log = logsApi.createLog(a, moto.id, { date: '2026-03-10', km: 12500, type: 'Vidange', cout: 54.9 });
    const goal = goalsApi.createGoal(a, moto.id, { titre: 'Échappement', statut: 'monte' });
    goalsApi.createPart(a, goal.id, { nom: 'Silencieux', prix: 450, statut: 'monte' });
    const insertAttachment = a.prepare(
        'INSERT INTO attachments (vehicle_id, log_id, type, chemin, nom_original) VALUES (?, ?, ?, ?, ?)'
    );
    const pdfPath = `attachments/${moto.id}/${UUID_B}.pdf`;
    insertAttachment.run(moto.id, log.id, 'pdf', pdfPath, 'facture.pdf');
    insertAttachment.run(moto.id, null, 'pdf', '../../evil.pdf', 'evil.pdf');
    a.prepare('UPDATE settings SET seuils_alerte_km = 2000 WHERE id = 1').run();

    // Fichiers référencés : le chemin dangereux est ignoré
    const refs = backup.listReferencedFiles(a);
    assert.deepEqual(refs.photos, [photo]);
    assert.deepEqual(refs.attachments, [pdfPath]);

    // Manifeste
    const manifest = backup.buildManifest(a, { appVersion: '0.1.0', now: new Date('2026-12-09T18:00:00Z') });
    assert.equal(manifest.nb_vehicules, 2);
    assert.equal(manifest.nb_entretiens, 1);
    assert.equal(manifest.nb_fichiers, 2);
    assert.equal(manifest.cree_le, '2026-12-09T18:00:00.000Z');
    assert.equal(manifest.schema_version, a.pragma('user_version', { simple: true }));
    assert.deepEqual(backup.parseManifest(JSON.stringify(manifest)), manifest);
    assert.throws(() => backup.parseManifest('pas du json'), /illisible/);
    assert.throws(() => backup.parseManifest(JSON.stringify({ ...manifest, application: 'autre' })), /n'est pas une sauvegarde/);
    assert.throws(() => backup.parseManifest(JSON.stringify({ ...manifest, schema_version: '4' })), /n'est pas une sauvegarde/);
    assert.throws(() => backup.parseManifest(JSON.stringify({ ...manifest, format: 2 })), /n'est pas une sauvegarde/);

    // Dossier de sauvegarde
    const dir = path.join(tmp, 'sauvegarde');
    fs.mkdirSync(dir);
    await backup.createBackupFile(a, path.join(dir, backup.DB_NAME));
    fs.writeFileSync(path.join(dir, backup.MANIFEST_NAME), JSON.stringify(manifest, null, 2));
    for (const rel of refs.all) {
        const abs = path.join(dir, ...rel.split('/'));
        fs.mkdirSync(path.dirname(abs), { recursive: true });
        fs.writeFileSync(abs, 'x');
    }

    // Inspection
    const work1 = path.join(tmp, 'work1.db');
    const info = backup.inspectBackup(dir, work1);
    assert.equal(info.manifest.nb_vehicules, 2);
    assert.deepEqual(info.missing, []);

    // Restauration : la base cible est entièrement remplacée
    const b = openDatabase(path.join(tmp, 'b.db'));
    createVehicle(b, { type: 'voiture', marque: 'Autre', modele: 'Auto', annee: 2010 });
    assert.deepEqual(backup.replaceAllData(b, work1), { vehicules: 2, entretiens: 1 });
    assert.deepEqual(
        b.prepare('SELECT marque FROM vehicles ORDER BY id').all().map((r) => r.marque),
        ['Ducati', 'Renault']
    );
    assert.equal(b.prepare('SELECT COUNT(*) AS n FROM attachments').get().n, 2);
    assert.equal(b.prepare('SELECT COUNT(*) AS n FROM parts').get().n, 1);
    assert.equal(b.prepare('SELECT seuils_alerte_km AS s FROM settings WHERE id = 1').get().s, 2000);
    assert.equal(b.pragma('foreign_key_check').length, 0);
    const suivant = createVehicle(b, { type: 'moto', marque: 'Nouveau', modele: 'N', annee: 2020 });
    assert.equal(suivant.id, 4, 'les identifiants continuent après la restauration');

    // Fichiers manquants signalés
    fs.rmSync(path.join(dir, ...photo.split('/')));
    assert.deepEqual(backup.inspectBackup(dir, path.join(tmp, 'work2.db')).missing, [photo]);

    // Données incohérentes : rien n'est modifié
    const bad = path.join(tmp, 'bad.db');
    fs.copyFileSync(work1, bad);
    const raw = new Database(bad);
    raw.pragma('foreign_keys = OFF');
    raw.prepare("INSERT INTO attachments (vehicle_id, type, chemin, nom_original) VALUES (999, 'pdf', 'attachments/999/x.pdf', 'x')").run();
    raw.close();
    const c = openDatabase(path.join(tmp, 'c.db'));
    createVehicle(c, { type: 'voiture', marque: 'Garde', modele: 'Moi', annee: 2012 });
    assert.throws(() => backup.replaceAllData(c, bad), /incohérentes/);
    assert.equal(c.prepare('SELECT COUNT(*) AS n FROM vehicles').get().n, 1);
    assert.equal(c.prepare('SELECT marque FROM vehicles').get().marque, 'Garde');

    // Sauvegarde plus récente que l'application
    const newer = path.join(tmp, 'newer');
    fs.mkdirSync(newer);
    const nd = new Database(path.join(newer, backup.DB_NAME));
    nd.exec('CREATE TABLE t (x)');
    nd.pragma('user_version = 99');
    nd.close();
    fs.writeFileSync(path.join(newer, backup.MANIFEST_NAME), JSON.stringify({ ...manifest, schema_version: 99 }));
    const work3 = path.join(tmp, 'work3.db');
    assert.throws(() => backup.inspectBackup(newer, work3), /plus récente/);
    assert.ok(!fs.existsSync(work3));

    // Dossier qui n'est pas une sauvegarde
    const vide = path.join(tmp, 'vide');
    fs.mkdirSync(vide);
    assert.throws(() => backup.inspectBackup(vide, path.join(tmp, 'work4.db')), /manifest\.json ou mon-garage\.db manquant/);

    // Noms et nettoyage des copies automatiques
    assert.equal(backup.backupFolderName('2026-12-09'), 'Mon garage - sauvegarde 2026-12-09');
    assert.equal(backup.autoBackupName(new Date(2026, 11, 9, 18, 5, 7)), 'avant-restauration-20261209-180507');
    const autoDir = path.join(tmp, 'auto');
    fs.mkdirSync(autoDir);
    const noms = [1, 2, 3, 4, 5, 6, 7].map((i) => `avant-restauration-2026010${i}-000000`);
    for (const nom of noms) fs.mkdirSync(path.join(autoDir, nom));
    fs.mkdirSync(path.join(autoDir, 'autre'));
    assert.deepEqual(backup.pruneAutoBackups(autoDir, 5), noms.slice(0, 2));
    assert.deepEqual(fs.readdirSync(autoDir).sort(), ['autre', ...noms.slice(2)]);
    assert.deepEqual(backup.pruneAutoBackups(path.join(tmp, 'inexistant'), 5), []);

    a.close();
    b.close();
    c.close();
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mon-garage-backup-'));
main(tmp)
    .then(() => console.log('OK : tests de backup passent'))
    .catch((err) => {
        console.error(err);
        process.exitCode = 1;
    })
    .finally(() => fs.rmSync(tmp, { recursive: true, force: true }));