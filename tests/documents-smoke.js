'use strict';

const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const documents = require('../src/main/documents');

const db = new Database(':memory:');
db.pragma('foreign_keys = ON');
const dir = path.join(__dirname, '..', 'migrations');
for (const file of fs.readdirSync(dir).filter((f) => /^\d+_.*\.sql$/.test(f)).sort()) {
    db.exec(fs.readFileSync(path.join(dir, file), 'utf8'));
}

const addVehicle = (modele) =>
    Number(
        db
            .prepare("INSERT INTO vehicles (type, marque, modele, annee) VALUES ('moto', 'Test', ?, 2020)")
            .run(modele).lastInsertRowid
    );
const addAttachment = (vehicleId, logId, nom) =>
    Number(
        db
            .prepare(
                "INSERT INTO attachments (vehicle_id, log_id, type, chemin, nom_original) VALUES (?, ?, 'pdf', ?, ?)"
            )
            .run(vehicleId, logId, `attachments/${vehicleId}/${nom}.pdf`, nom).lastInsertRowid
    );

const v1 = addVehicle('Un');
const v2 = addVehicle('Deux');
const log = Number(
    db
        .prepare("INSERT INTO maintenance_logs (vehicle_id, date, km, type) VALUES (?, '2026-01-10', 1000, 'Vidange')")
        .run(v1).lastInsertRowid
);

const doc1 = addAttachment(v1, null, 'facture-achat');
const doc2 = addAttachment(v1, null, 'manuel');
const entryFile = addAttachment(v1, log, 'facture-vidange');
addAttachment(v2, null, 'autre-vehicule');

assert.equal(documents.countDocuments(db, v1), 2);

const docs = documents.listDocumentRows(db, v1);
assert.deepEqual(docs.map((d) => d.id), [doc2, doc1]);

const entries = documents.listEntryRows(db, v1);
assert.equal(entries.length, 1);
assert.equal(entries[0].id, entryFile);
assert.equal(entries[0].log_type, 'Vidange');
assert.equal(entries[0].log_date, '2026-01-10');

assert.equal(documents.getDocumentRow(db, entryFile), null);
assert.equal(documents.deleteDocumentRow(db, entryFile), false);
assert.equal(documents.deleteDocumentRow(db, doc1), true);
assert.equal(documents.deleteDocumentRow(db, doc1), false);
assert.equal(documents.countDocuments(db, v1), 1);
assert.equal(documents.countDocuments(db, v2), 1);

assert.throws(() => documents.countDocuments(db, 'x'));
assert.throws(() => documents.getDocumentRow(db, 0));

console.log('OK : tests de documents passent');