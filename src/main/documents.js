'use strict';

const MAX_DOCUMENTS_PER_VEHICLE = 100;
const ATTACHMENT_PATH_PATTERN = /^attachments\/[1-9]\d{0,9}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp|pdf)$/;

function checkId(value, label) {
    if (!Number.isInteger(value) || value < 1) throw new Error(`${label} invalide`);
    return value;
}

function countDocuments(db, vehicleId) {
    checkId(vehicleId, 'Véhicule');
    return db
        .prepare('SELECT COUNT(*) AS n FROM attachments WHERE vehicle_id = ? AND log_id IS NULL')
        .get(vehicleId).n;
}

function listDocumentRows(db, vehicleId) {
    checkId(vehicleId, 'Véhicule');
    return db
        .prepare(
            `SELECT id, type, chemin, nom_original, created_at FROM attachments
             WHERE vehicle_id = ? AND log_id IS NULL ORDER BY id DESC`
        )
        .all(vehicleId);
}

function listEntryRows(db, vehicleId) {
    checkId(vehicleId, 'Véhicule');
    return db
        .prepare(
            `SELECT a.id, a.type, a.chemin, a.nom_original, a.created_at,
                    l.id AS log_id, l.date AS log_date, l.type AS log_type
             FROM attachments a JOIN maintenance_logs l ON l.id = a.log_id
             WHERE a.vehicle_id = ?
             ORDER BY l.date DESC, l.id DESC, a.id`
        )
        .all(vehicleId);
}

function getDocumentRow(db, id) {
    checkId(id, 'Document');
    return db.prepare('SELECT id, chemin FROM attachments WHERE id = ? AND log_id IS NULL').get(id) || null;
}

function deleteDocumentRow(db, id) {
    checkId(id, 'Document');
    return db.prepare('DELETE FROM attachments WHERE id = ? AND log_id IS NULL').run(id).changes > 0;
}

module.exports = {
    MAX_DOCUMENTS_PER_VEHICLE,
    countDocuments,
    listDocumentRows,
    listEntryRows,
    getDocumentRow,
    deleteDocumentRow,
    ATTACHMENT_PATH_PATTERN
};