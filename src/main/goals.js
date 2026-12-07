'use strict';

const logsApi = require('./logs');
const MAX_ID = Number.MAX_SAFE_INTEGER;
const STATUTS_OBJECTIF = ['idee', 'a_acheter', 'commande', 'monte'];
const STATUTS_PIECE = ['a_acheter', 'commande', 'recu', 'monte'];

function validateId(value, label) {
    if (!Number.isInteger(value) || value < 1 || value > MAX_ID) throw new Error(`${label} invalide`);
    return value;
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

function money(value, label) {
    if (value === undefined || value === null || value === '') return null;
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 10000000) {
        throw new Error(`${label} invalide`);
    }
    return Math.round(value * 100) / 100;
}

function round2(value) {
    return Math.round(value * 100) / 100;
}

function normalizeUrl(value) {
    if (value === undefined || value === null) return null;
    if (typeof value !== 'string') throw new Error('Lien invalide');
    const trimmed = value.trim();
    if (trimmed === '') return null;
    if (trimmed.length > 2048) throw new Error('Lien trop long');
    let url;
    try {
        url = new URL(trimmed);
    } catch {
        throw new Error('Lien invalide (adresse complète attendue, par exemple https://…)');
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
        throw new Error('Lien invalide (http ou https uniquement)');
    }
    return trimmed;
}

function validateGoal(input) {
    if (!input || typeof input !== 'object') throw new Error("Données de l'objectif invalides");
    const statut = input.statut === undefined || input.statut === null ? 'idee' : input.statut;
    if (!STATUTS_OBJECTIF.includes(statut)) throw new Error("Statut de l'objectif invalide");
    const priorite = input.priorite === undefined || input.priorite === null ? 2 : input.priorite;
    if (!Number.isInteger(priorite) || priorite < 1 || priorite > 3) throw new Error('Priorité invalide (1 à 3)');
    return {
        titre: text(input.titre, 'Titre', 100, true),
        statut,
        priorite,
        budget: money(input.budget, 'Budget'),
        notes: text(input.notes, 'Notes', 2000, false)
    };
}

function validatePart(input) {
    if (!input || typeof input !== 'object') throw new Error('Données de la pièce invalides');
    const statut = input.statut === undefined || input.statut === null ? 'a_acheter' : input.statut;
    if (!STATUTS_PIECE.includes(statut)) throw new Error('Statut de la pièce invalide');
    return {
        nom: text(input.nom, 'Nom', 100, true),
        reference: text(input.reference, 'Référence', 60, false),
        url: normalizeUrl(input.url),
        prix: money(input.prix, 'Prix'),
        boutique: text(input.boutique, 'Boutique', 60, false),
        statut,
        notes: text(input.notes, 'Notes', 1000, false)
    };
}

/* ---------- Objectifs ---------- */

function getGoal(db, goalId) {
    return db.prepare('SELECT * FROM goals WHERE id = ?').get(validateId(goalId, 'Objectif')) || null;
}

function createGoal(db, vehicleId, input) {
    const id = validateId(vehicleId, 'Véhicule');
    const goal = validateGoal(input);
    if (!db.prepare('SELECT id FROM vehicles WHERE id = ?').get(id)) throw new Error('Véhicule introuvable');
    const info = db
        .prepare(
            `INSERT INTO goals (vehicle_id, titre, statut, priorite, budget, notes)
       VALUES (@vehicle_id, @titre, @statut, @priorite, @budget, @notes)`
        )
        .run({ vehicle_id: id, ...goal });
    return getGoal(db, Number(info.lastInsertRowid));
}

function updateGoal(db, goalId, input) {
    const id = validateId(goalId, 'Objectif');
    if (!getGoal(db, id)) return null;
    const goal = validateGoal(input);
    db.prepare(
        `UPDATE goals SET titre = @titre, statut = @statut, priorite = @priorite, budget = @budget, notes = @notes
     WHERE id = @id`
    ).run({ ...goal, id });
    return getGoal(db, id);
}

function deleteGoal(db, goalId) {
    return db.prepare('DELETE FROM goals WHERE id = ?').run(validateId(goalId, 'Objectif')).changes > 0;
}

/* ---------- Pièces ---------- */

function getPart(db, partId) {
    return db.prepare('SELECT * FROM parts WHERE id = ?').get(validateId(partId, 'Pièce')) || null;
}

function createPart(db, goalId, input) {
    const id = validateId(goalId, 'Objectif');
    const part = validatePart(input);
    if (!getGoal(db, id)) throw new Error('Objectif introuvable');
    const info = db
        .prepare(
            `INSERT INTO parts (goal_id, nom, reference, url, prix, boutique, statut, notes)
       VALUES (@goal_id, @nom, @reference, @url, @prix, @boutique, @statut, @notes)`
        )
        .run({ goal_id: id, ...part });
    return getPart(db, Number(info.lastInsertRowid));
}

function updatePart(db, partId, input) {
    const id = validateId(partId, 'Pièce');
    if (!getPart(db, id)) return null;
    const part = validatePart(input);
    db.prepare(
        `UPDATE parts SET nom = @nom, reference = @reference, url = @url, prix = @prix,
       boutique = @boutique, statut = @statut, notes = @notes
     WHERE id = @id`
    ).run({ ...part, id });
    return getPart(db, id);
}

function deletePart(db, partId) {
    return db.prepare('DELETE FROM parts WHERE id = ?').run(validateId(partId, 'Pièce')).changes > 0;
}

function markPartInstalled(db, partId, input) {
    const id = validateId(partId, 'Pièce');
    const part = getPart(db, id);
    if (!part) return null;
    if (part.log_id !== null) throw new Error("Cette pièce est déjà dans l'historique");
    const goal = getGoal(db, part.goal_id);

    const run = db.transaction(() => {
        const log = logsApi.createLog(db, goal.vehicle_id, input);
        db.prepare("UPDATE parts SET log_id = ?, statut = 'monte' WHERE id = ?").run(log.id, id);
        return log;
    });

    const log = run();
    return { log, part: getPart(db, id) };
}

/* ---------- Lecture et totaux ---------- */

function listGoals(db, vehicleId) {
    const id = validateId(vehicleId, 'Véhicule');
    const goals = db
        .prepare(
            `SELECT * FROM goals WHERE vehicle_id = ?
       ORDER BY CASE statut WHEN 'monte' THEN 1 ELSE 0 END, priorite, id`
        )
        .all(id);
    if (goals.length === 0) return [];

    const parts = db
        .prepare(
            `SELECT p.*, l.date AS log_date
       FROM parts p LEFT JOIN maintenance_logs l ON l.id = p.log_id
       WHERE p.goal_id IN (${goals.map(() => '?').join(',')})
       ORDER BY p.id`
        )
        .all(...goals.map((g) => g.id));

    return goals.map((goal) => {
        const pieces = parts.filter((p) => p.goal_id === goal.id);
        const piecesTotal = round2(pieces.reduce((sum, p) => sum + (p.prix === null ? 0 : p.prix), 0));
        return {
            ...goal,
            pieces,
            pieces_total: piecesTotal,
            reste_budget: goal.budget === null ? null : round2(goal.budget - piecesTotal),
            depasse: goal.budget !== null && piecesTotal > goal.budget
        };
    });
}

function computeTotals(goals) {
    let budget = 0;
    let pieces = 0;
    let aAcheter = 0;
    let depasse = 0;
    for (const goal of goals) {
        if (goal.budget !== null) budget += goal.budget;
        pieces += goal.pieces_total;
        if (goal.depasse) depasse += 1;
        for (const part of goal.pieces) {
            if (part.statut === 'a_acheter' && part.prix !== null) aAcheter += part.prix;
        }
    }
    return {
        nb_objectifs: goals.length,
        budget_total: round2(budget),
        pieces_total: round2(pieces),
        a_acheter_total: round2(aAcheter),
        depasse
    };
}

module.exports = {
    STATUTS_OBJECTIF,
    STATUTS_PIECE,
    normalizeUrl,
    getGoal,
    createGoal,
    updateGoal,
    deleteGoal,
    getPart,
    createPart,
    updatePart,
    deletePart,
    listGoals,
    markPartInstalled,
    computeTotals
};