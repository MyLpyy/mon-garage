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

// La date et le kilométrage du dernier entretien ne se saisissent plus : ils viennent de l'historique.
function validatePlan(input) {
    if (!input || typeof input !== 'object') throw new Error("Données de la tâche d'entretien invalides");
    const tache = typeof input.tache === 'string' ? input.tache.trim() : '';
    if (tache === '') throw new Error('Nom de la tâche obligatoire');
    if (tache.length > 80) throw new Error('Nom de la tâche trop long (80 caractères maximum)');

    const intervalleKm = optionalInt(input.intervalle_km, 'Intervalle en km', 1, 1000000);
    const intervalleMois = optionalInt(input.intervalle_mois, 'Intervalle en mois', 1, 600);
    if (intervalleKm === null && intervalleMois === null) {
        throw new Error('Renseigne au moins un intervalle (km ou mois)');
    }

    return { tache, intervalle_km: intervalleKm, intervalle_mois: intervalleMois };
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
    return db.prepare('SELECT * FROM maintenance_plans WHERE id = ?').get(validateId(planId, 'Tâche')) || null;
}

function createPlan(db, vehicleId, input) {
    const id = validateId(vehicleId, 'Véhicule');
    const plan = validatePlan(input);
    if (!db.prepare('SELECT id FROM vehicles WHERE id = ?').get(id)) throw new Error('Véhicule introuvable');
    const info = db
        .prepare(
            `INSERT INTO maintenance_plans (vehicle_id, tache, intervalle_km, intervalle_mois)
       VALUES (@vehicle_id, @tache, @intervalle_km, @intervalle_mois)`
        )
        .run({ vehicle_id: id, ...plan });
    return getPlan(db, Number(info.lastInsertRowid));
}

function updatePlan(db, planId, input) {
    const id = validateId(planId, 'Tâche');
    if (!getPlan(db, id)) return null;
    const plan = validatePlan(input);
    db.prepare(
        `UPDATE maintenance_plans SET
       tache = @tache, intervalle_km = @intervalle_km, intervalle_mois = @intervalle_mois
     WHERE id = @id`
    ).run({ ...plan, id });
    return getPlan(db, id);
}

function deletePlan(db, planId) {
    return db.prepare('DELETE FROM maintenance_plans WHERE id = ?').run(validateId(planId, 'Tâche')).changes > 0;
}

// Pour chaque tâche, l'entrée d'historique rattachée la plus récente : { [plan_id]: { id, date, km } }
function dernieresEntrees(db) {
    const rows = db
        .prepare(
            `SELECT m.plan_id, m.id, m.date, m.km
       FROM maintenance_logs m
       WHERE m.plan_id IS NOT NULL
         AND m.id = (
           SELECT id FROM maintenance_logs WHERE plan_id = m.plan_id ORDER BY date DESC, id DESC LIMIT 1
         )`
        )
        .all();
    const result = {};
    for (const row of rows) result[row.plan_id] = { id: row.id, date: row.date, km: row.km };
    return result;
}

// Complète la tâche avec les valeurs de sa dernière entrée rattachée (ou null : non suivi).
function avecDerniere(plan, dernieres) {
    const derniere = dernieres[plan.id] || null;
    return {
        ...plan,
        derniere_date: derniere ? derniere.date : null,
        dernier_km: derniere ? derniere.km : null,
        dernier_log_id: derniere ? derniere.id : null
    };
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
    const dernieres = dernieresEntrees(db);
    return db
        .prepare('SELECT * FROM maintenance_plans WHERE vehicle_id = ? ORDER BY id')
        .all(id)
        .map((plan) => {
            const complet = avecDerniere(plan, dernieres);
            return { ...complet, echeance: evaluer(complet, vehicle.km_actuel, jour, seuils) };
        })
        .sort((a, b) => due.comparerUrgence(a.echeance, b.echeance));
}

function summariesByVehicle(db, jour = due.aujourdhui()) {
    const seuils = seuilsDe(getSettings(db));
    const dernieres = dernieresEntrees(db);
    const vehicles = db.prepare('SELECT id, km_actuel FROM vehicles').all();
    const plans = db.prepare('SELECT * FROM maintenance_plans ORDER BY id').all();

    const result = {};
    for (const vehicle of vehicles) {
        const elements = plans
            .filter((plan) => plan.vehicle_id === vehicle.id)
            .map((plan) => ({
                tache: plan.tache,
                echeance: evaluer(avecDerniere(plan, dernieres), vehicle.km_actuel, jour, seuils)
            }));
        result[vehicle.id] = due.resumer(elements);
    }
    return result;
}

// Crée l'entrée d'historique, rattachée à la tâche. Tout est annulé si l'une des deux étapes échoue.
function markDone(db, planId, input) {
    const id = validateId(planId, 'Tâche');
    const plan = getPlan(db, id);
    if (!plan) return null;

    const run = db.transaction(() => {
        const created = logsApi.createLog(db, plan.vehicle_id, { ...input, type: plan.tache });
        db.prepare('UPDATE maintenance_logs SET plan_id = ? WHERE id = ?').run(id, created.id);
        return created.id;
    });

    const logId = run();
    return {
        log: logsApi.getLog(db, logId),
        plan: avecDerniere(getPlan(db, id), dernieresEntrees(db))
    };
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