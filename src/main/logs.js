'use strict';

const MAX_ID = Number.MAX_SAFE_INTEGER;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const REALISE_PAR = ['atelier', 'moi'];

function validateId(value, label) {
    if (!Number.isInteger(value) || value < 1 || value > MAX_ID) {
        throw new Error(`${label} invalide`);
    }
    return value;
}

function isRealDate(value) {
    if (typeof value !== 'string' || !DATE_PATTERN.test(value)) return false;
    const [year, month, day] = value.split('-').map(Number);
    if (year < 1900 || year > 2100) return false;
    const date = new Date(Date.UTC(year, month - 1, day));
    return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function text(value, label, max, required) {
    if (value === undefined || value === null || value === '') {
        if (required) throw new Error(`${label} obligatoire`);
        return null;
    }
    if (typeof value !== 'string') throw new Error(`${label} invalide`);
    const clean = value.trim();
    if (clean === '') {
        if (required) throw new Error(`${label} obligatoire`);
        return null;
    }
    if (clean.length > max) throw new Error(`${label} trop long (${max} caractères maximum)`);
    return clean;
}

function validateLog(input) {
    if (!input || typeof input !== 'object') throw new Error("Données de l'entretien invalides");
    if (!isRealDate(input.date)) throw new Error('Date invalide');
    if (!Number.isInteger(input.km) || input.km < 0 || input.km > 10000000) {
        throw new Error('Kilométrage invalide (entier entre 0 et 10 000 000)');
    }
    const rawCost = input.cout === undefined || input.cout === null || input.cout === '' ? 0 : input.cout;
    if (typeof rawCost !== 'number' || !Number.isFinite(rawCost) || rawCost < 0 || rawCost > 10000000) {
        throw new Error('Coût invalide');
    }
    const par = input.realise_par === undefined || input.realise_par === null ? 'moi' : input.realise_par;
    if (!REALISE_PAR.includes(par)) throw new Error('« Réalisé par » invalide');

    return {
        date: input.date,
        km: input.km,
        type: text(input.type, 'Type', 80, true),
        description: text(input.description, 'Description', 2000, false),
        pieces_utilisees: text(input.pieces_utilisees, 'Pièces utilisées', 1000, false),
        cout: Math.round(rawCost * 100) / 100,
        realise_par: par,
        notes: text(input.notes, 'Notes', 2000, false)
    };
}

function getLog(db, logId) {
    return db.prepare('SELECT * FROM maintenance_logs WHERE id = ?').get(validateId(logId, 'Entretien')) || null;
}

function createLog(db, vehicleId, input) {
    const id = validateId(vehicleId, 'Véhicule');
    const log = validateLog(input);

    const create = db.transaction(() => {
        const vehicle = db.prepare('SELECT id FROM vehicles WHERE id = ?').get(id);
        if (!vehicle) throw new Error('Véhicule introuvable');
        const info = db
            .prepare(
                `INSERT INTO maintenance_logs
           (vehicle_id, date, km, type, description, pieces_utilisees, cout, realise_par, notes)
         VALUES
           (@vehicle_id, @date, @km, @type, @description, @pieces_utilisees, @cout, @realise_par, @notes)`
            )
            .run({ vehicle_id: id, ...log });
        // Le kilométrage du véhicule ne diminue jamais à cause d'un ancien entretien.
        db.prepare('UPDATE vehicles SET km_actuel = MAX(km_actuel, ?) WHERE id = ?').run(log.km, id);
        return Number(info.lastInsertRowid);
    });

    return getLog(db, create());
}

function updateLog(db, logId, input) {
    const id = validateId(logId, 'Entretien');
    const existing = getLog(db, id);
    if (!existing) return null;
    const log = validateLog(input);

    db.transaction(() => {
        db.prepare(
            `UPDATE maintenance_logs SET
         date = @date, km = @km, type = @type, description = @description,
         pieces_utilisees = @pieces_utilisees, cout = @cout, realise_par = @realise_par, notes = @notes
       WHERE id = @id`
        ).run({ ...log, id });
        db.prepare('UPDATE vehicles SET km_actuel = MAX(km_actuel, ?) WHERE id = ?').run(log.km, existing.vehicle_id);
    })();

    return getLog(db, id);
}

function deleteLog(db, logId) {
    return db.prepare('DELETE FROM maintenance_logs WHERE id = ?').run(validateId(logId, 'Entretien')).changes > 0;
}

function escapeLike(value) {
    return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

function listLogs(db, vehicleId, filters) {
    const id = validateId(vehicleId, 'Véhicule');
    const f = filters && typeof filters === 'object' ? filters : {};
    const where = ['vehicle_id = @vehicle_id'];
    const params = { vehicle_id: id };

    const q = typeof f.q === 'string' ? f.q.trim().slice(0, 100) : '';
    if (q) {
        where.push(
            `(type LIKE @q ESCAPE '\\' OR description LIKE @q ESCAPE '\\' OR pieces_utilisees LIKE @q ESCAPE '\\' OR notes LIKE @q ESCAPE '\\')`
        );
        params.q = `%${escapeLike(q)}%`;
    }
    if (typeof f.type === 'string' && f.type.trim() !== '') {
        where.push('type = @type COLLATE NOCASE');
        params.type = f.type.trim();
    }
    if (REALISE_PAR.includes(f.realise_par)) {
        where.push('realise_par = @realise_par');
        params.realise_par = f.realise_par;
    }
    if (f.date_min) {
        if (!isRealDate(f.date_min)) throw new Error('Date de début invalide');
        where.push('date >= @date_min');
        params.date_min = f.date_min;
    }
    if (f.date_max) {
        if (!isRealDate(f.date_max)) throw new Error('Date de fin invalide');
        where.push('date <= @date_max');
        params.date_max = f.date_max;
    }

    const order = f.tri === 'ancien' ? 'ASC' : 'DESC';
    return db
        .prepare(`SELECT * FROM maintenance_logs WHERE ${where.join(' AND ')} ORDER BY date ${order}, id ${order}`)
        .all(params);
}

function getSummary(db, vehicleId) {
    const id = validateId(vehicleId, 'Véhicule');
    const totals = db
        .prepare('SELECT COUNT(*) AS nb, COALESCE(SUM(cout), 0) AS cout_total FROM maintenance_logs WHERE vehicle_id = ?')
        .get(id);
    const dernier =
        db
            .prepare('SELECT id, date, km, type FROM maintenance_logs WHERE vehicle_id = ? ORDER BY date DESC, id DESC LIMIT 1')
            .get(id) || null;
    return { nb: totals.nb, cout_total: Math.round(totals.cout_total * 100) / 100, dernier };
}

function lastLogByVehicle(db) {
    const rows = db
        .prepare(
            `SELECT m.vehicle_id, m.date, m.type
       FROM maintenance_logs m
       WHERE m.id = (
         SELECT id FROM maintenance_logs WHERE vehicle_id = m.vehicle_id ORDER BY date DESC, id DESC LIMIT 1
       )`
        )
        .all();
    const result = {};
    for (const row of rows) result[row.vehicle_id] = { date: row.date, type: row.type };
    return result;
}

function listKnownTypes(db, vehicleId) {
    const id = validateId(vehicleId, 'Véhicule');
    const utilises = db
        .prepare('SELECT DISTINCT type FROM maintenance_logs WHERE vehicle_id = ? ORDER BY type COLLATE NOCASE')
        .all(id)
        .map((row) => row.type);
    const suggestions = db
        .prepare(
            `SELECT tache AS t FROM maintenance_plans WHERE vehicle_id = ?
       UNION
       SELECT type AS t FROM maintenance_logs WHERE vehicle_id = ?
       ORDER BY 1 COLLATE NOCASE`
        )
        .all(id, id)
        .map((row) => row.t);
    return { utilises, suggestions };
}

module.exports = {
    createLog,
    updateLog,
    deleteLog,
    getLog,
    listLogs,
    getSummary,
    lastLogByVehicle,
    listKnownTypes
};