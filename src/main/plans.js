'use strict';

const logsApi = require('./logs');
const due = require('./due');

const MAX_ID = Number.MAX_SAFE_INTEGER;

function validateId(value, label) {
    if (!Number.isInteger(value) || value < 1 || value > MAX_ID) throw new Error(`${label} invalide`);
    return value;
}

function optionalInt(value, label, min, max) {
    if (value === undefined || value === null || value === '') return null;
    if (!Number.isInteger(value) || value < min || value > max) {
        throw new Error(`${label} invalide (entier entre ${min} et ${max})`);
    }
    return value;
}

function validatePlan(input) {
    if (!input || typeof input !== 'object') throw new Error("Données de l'entretien prévu invalides");
    const tache = typeof input.tache === 'string' ? input.tache.trim() : '';
    if (tache === '') throw new Error('Nom de la tâche obligatoire');
    if (tache.length > 80) throw new Error('Nom de la tâche trop long (80 caractères maximum)');

    const intervalleKm = optionalInt(input.intervalle_km, 'Intervalle en km', 1, 1000000);
    const intervalleMois = optionalInt(input.intervalle_mois, 'Intervalle en mois', 1, 600);
    if (intervalleKm === null && intervalleMois === null) {
        throw new Error('Renseigne au moins un intervalle (km ou mois)');
    }

    let derniereDate = null;
    if (input.derniere_date) {
        due.parseIsoDate(input.derniere_date, 'Dernière date');
        derniereDate = input.derniere_date;
    }
    const dernierKm = optionalInt(input.dernier_km, 'Dernier kilométrage', 0, 10000000);

    return {
        tache,
        intervalle_km: intervalleKm,
        intervalle_mois: intervalleMois,
        derniere_date: derniereDate,
        dernier_km: dernierKm
    };
}

function getSettings(db) {
    return db
        .prepare('SELECT unites, theme, seuils_alerte_km, seuils_alerte_jours FROM settings WHERE id = 1')
        .get();
}

function seuilsDe(settings) {
    return { km: settings.seuils_alerte_km, jours: settings.seuils_alerte_jours };
}

function getPlan(db, planId) {
    return db.prepare('SELECT * FROM maintenance_plans WHERE id = ?').get(validateId(planId, 'Entretien prévu')) || null;
}

function createPlan(db, vehicleId, input) {
    const id = validateId(vehicleId, 'Véhicule');
    const plan = validatePlan(input);
    if (!db.prepare('SELECT id FROM vehicles WHERE id = ?').get(id)) throw new Error('Véhicule introuvable');
    const info = db
        .prepare(
            `INSERT INTO maintenance_plans (vehicle_id, tache, intervalle_km, intervalle_mois, derniere_date, dernier_km)
       VALUES (@vehicle_id, @tache, @intervalle_km, @intervalle_mois, @derniere_date, @dernier_km)`
        )
        .run({ vehicle_id: id, ...plan });
    return getPlan(db, Number(info.lastInsertRowid));
}

function updatePlan(db, planId, input) {
    const id = validateId(planId, 'Entretien prévu');
    if (!getPlan(db, id)) return null;
    const plan = validatePlan(input);
    db.prepare(
        `UPDATE maintenance_plans SET
       tache = @tache, intervalle_km = @intervalle_km, intervalle_mois = @intervalle_mois,
       derniere_date = @derniere_date, dernier_km = @dernier_km
     WHERE id = @id`
    ).run({ ...plan, id });
    return getPlan(db, id);
}

function deletePlan(db, planId) {
    return db.prepare('DELETE FROM maintenance_plans WHERE id = ?').run(validateId(planId, 'Entretien prévu')).changes > 0;
}

function evaluer(plan, kmActuel, jour, seuils) {
    try {
        return due.computeDue({ plan, kmActuel, aujourdhui: jour, seuils });
    } catch (err) {
        return {
            statut: 'inconnu',
            critere: null,
            fraction: null,
            reste_km: null,
            reste_jours: null,
            echeance_km: null,
            echeance_date: null,
            erreur: err.message
        };
    }
}

function listPlansWithDue(db, vehicleId, jour = due.aujourdhui()) {
    const id = validateId(vehicleId, 'Véhicule');
    const vehicle = db.prepare('SELECT id, km_actuel FROM vehicles WHERE id = ?').get(id);
    if (!vehicle) throw new Error('Véhicule introuvable');
    const seuils = seuilsDe(getSettings(db));
    return db
        .prepare('SELECT * FROM maintenance_plans WHERE vehicle_id = ? ORDER BY id')
        .all(id)
        .map((plan) => ({ ...plan, echeance: evaluer(plan, vehicle.km_actuel, jour, seuils) }))
        .sort((a, b) => due.comparerUrgence(a.echeance, b.echeance));
}

function summariesByVehicle(db, jour = due.aujourdhui()) {
    const seuils = seuilsDe(getSettings(db));
    const vehicles = db.prepare('SELECT id, km_actuel FROM vehicles').all();
    const plans = db.prepare('SELECT * FROM maintenance_plans ORDER BY id').all();

    const result = {};
    for (const vehicle of vehicles) {
        const elements = plans
            .filter((plan) => plan.vehicle_id === vehicle.id)
            .map((plan) => ({ tache: plan.tache, echeance: evaluer(plan, vehicle.km_actuel, jour, seuils) }));
        result[vehicle.id] = due.resumer(elements);
    }
    return result;
}

function markDone(db, planId, input) {
    const id = validateId(planId, 'Entretien prévu');
    const plan = getPlan(db, id);
    if (!plan) return null;

    const run = db.transaction(() => {
        const log = logsApi.createLog(db, plan.vehicle_id, { ...input, type: plan.tache });
        db.prepare('UPDATE maintenance_plans SET derniere_date = ?, dernier_km = ? WHERE id = ?').run(
            log.date,
            log.km,
            id
        );
        return log;
    });

    const log = run();
    return { log, plan: getPlan(db, id) };
}

module.exports = {
    getSettings,
    getPlan,
    createPlan,
    updatePlan,
    deletePlan,
    listPlansWithDue,
    summariesByVehicle,
    markDone
};