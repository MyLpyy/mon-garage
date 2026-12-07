'use strict';

const assert = require('node:assert/strict');
const { openDatabase, createVehicle, deleteVehicle } = require('../src/main/db');
const goals = require('../src/main/goals');
const logsApi = require('../src/main/logs');

// Liens
assert.equal(goals.normalizeUrl('  https://exemple.fr/pot?x=1  '), 'https://exemple.fr/pot?x=1');
assert.equal(goals.normalizeUrl('http://exemple.fr'), 'http://exemple.fr');
assert.equal(goals.normalizeUrl(''), null);
assert.equal(goals.normalizeUrl(null), null);
for (const bad of ['javascript:alert(1)', 'file:///C:/Windows/win.ini', 'ftp://exemple.fr', 'exemple.fr', 'data:text/html,x']) {
    assert.throws(() => goals.normalizeUrl(bad), undefined, bad);
}

const db = openDatabase(':memory:');
const moto = createVehicle(db, { type: 'moto', marque: 'Ducati', modele: 'Monster 695', annee: 2007, km_actuel: 12600 });

// Validation des objectifs
assert.throws(() => goals.createGoal(db, moto.id, { titre: '   ' }));
assert.throws(() => goals.createGoal(db, moto.id, { titre: 'X', statut: 'perdu' }));
assert.throws(() => goals.createGoal(db, moto.id, { titre: 'X', priorite: 4 }));
assert.throws(() => goals.createGoal(db, moto.id, { titre: 'X', priorite: 0 }));
assert.throws(() => goals.createGoal(db, moto.id, { titre: 'X', budget: -1 }));
assert.throws(() => goals.createGoal(db, 9999, { titre: 'X' }));

// Valeurs par défaut
const defaut = goals.createGoal(db, moto.id, { titre: 'Idée vague' });
assert.equal(defaut.statut, 'idee');
assert.equal(defaut.priorite, 2);
assert.equal(defaut.budget, null);

// Objectifs et pièces
const g1 = goals.createGoal(db, moto.id, { titre: 'Échappement', statut: 'commande', priorite: 1, budget: 600 });
const g2 = goals.createGoal(db, moto.id, { titre: 'Poignées', statut: 'monte', priorite: 3, budget: 80 });

const silencieux = goals.createPart(db, g1.id, {
    nom: 'Silencieux',
    reference: 'S-100',
    url: 'https://exemple.fr/silencieux',
    prix: 450,
    boutique: 'Boutique A',
    statut: 'commande'
});
goals.createPart(db, g1.id, { nom: 'Joint', prix: 20 });
goals.createPart(db, g2.id, { nom: 'Poignées chauffantes', prix: 95, statut: 'monte' });

assert.throws(() => goals.createPart(db, g1.id, { nom: '' }));
assert.throws(() => goals.createPart(db, g1.id, { nom: 'X', url: 'javascript:alert(1)' }));
assert.throws(() => goals.createPart(db, g1.id, { nom: 'X', prix: -3 }));
assert.throws(() => goals.createPart(db, g1.id, { nom: 'X', statut: 'perdue' }));
assert.throws(() => goals.createPart(db, 9999, { nom: 'X' }));

// Tri : priorité, objectifs montés en dernier
const liste = goals.listGoals(db, moto.id);
assert.deepEqual(
    liste.map((g) => g.id),
    [g1.id, defaut.id, g2.id]
);
assert.equal(liste[0].pieces.length, 2);
assert.equal(liste[0].pieces_total, 470);
assert.equal(liste[0].reste_budget, 130);
assert.equal(liste[0].depasse, false);
assert.equal(liste[2].pieces_total, 95);
assert.equal(liste[2].depasse, true);
assert.equal(liste[1].reste_budget, null);

// Totaux
const totaux = goals.computeTotals(liste);
assert.deepEqual(totaux, {
    nb_objectifs: 3,
    budget_total: 680,
    pieces_total: 565,
    a_acheter_total: 20,
    depasse: 1
});
assert.deepEqual(goals.computeTotals([]), {
    nb_objectifs: 0,
    budget_total: 0,
    pieces_total: 0,
    a_acheter_total: 0,
    depasse: 0
});

// Modification
const maj = goals.updatePart(db, silencieux.id, { nom: 'Silencieux titane', prix: 480, statut: 'recu' });
assert.equal(maj.prix, 480);
assert.equal(maj.url, null);
assert.equal(goals.updatePart(db, 9999, { nom: 'X' }), null);
assert.equal(goals.updateGoal(db, g1.id, { titre: 'Échappement complet', statut: 'monte', priorite: 1, budget: 700 }).statut, 'monte');
assert.equal(goals.updateGoal(db, 9999, { titre: 'X' }), null);

// Ajout à l'historique d'une pièce montée
const joint = goals.listGoals(db, moto.id).flatMap((g) => g.pieces).find((p) => p.nom === 'Joint');
const entree = {
    date: '2026-04-02',
    km: 12700,
    type: 'Échappement complet',
    description: 'Montage : Joint',
    pieces_utilisees: 'Joint',
    cout: 20,
    realise_par: 'moi'
};
const fait = goals.markPartInstalled(db, joint.id, entree);
assert.equal(fait.part.statut, 'monte');
assert.equal(fait.part.log_id, fait.log.id);
assert.equal(fait.log.cout, 20);
assert.throws(() => goals.markPartInstalled(db, joint.id, entree), /déjà/);
assert.equal(goals.markPartInstalled(db, 9999, entree), null);
const liee = goals.listGoals(db, moto.id).flatMap((g) => g.pieces).find((p) => p.id === joint.id);
assert.equal(liee.log_date, '2026-04-02');

// Un échec de validation ne modifie rien
const vis = goals.createPart(db, g1.id, { nom: 'Vis', prix: 5 });
assert.throws(() => goals.markPartInstalled(db, vis.id, { ...entree, date: '2026-02-31' }));
assert.equal(goals.getPart(db, vis.id).log_id, null);
assert.equal(goals.getPart(db, vis.id).statut, 'a_acheter');

// Supprimer l'entrée d'historique détache la pièce, qui reste montée
logsApi.deleteLog(db, fait.log.id);
assert.equal(goals.getPart(db, joint.id).log_id, null);
assert.equal(goals.getPart(db, joint.id).statut, 'monte');

// Suppression en cascade
assert.equal(goals.deletePart(db, silencieux.id), true);
assert.equal(goals.deletePart(db, silencieux.id), false);
assert.equal(goals.deleteGoal(db, g1.id), true);
assert.equal(db.prepare('SELECT COUNT(*) AS n FROM parts WHERE goal_id = ?').get(g1.id).n, 0);
deleteVehicle(db, moto.id);
assert.equal(db.prepare('SELECT COUNT(*) AS n FROM goals WHERE vehicle_id = ?').get(moto.id).n, 0);
assert.equal(db.prepare('SELECT COUNT(*) AS n FROM parts').get().n, 0);

db.close();
console.log('OK : tests des objectifs et pièces passent');