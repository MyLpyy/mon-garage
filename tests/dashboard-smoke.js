'use strict';

const assert = require('node:assert/strict');
const { openDatabase, createVehicle } = require('../src/main/db');
const logsApi = require('../src/main/logs');
const plans = require('../src/main/plans');
const { getDashboard, derniersMois } = require('../src/main/dashboard');

const JOUR = '2026-03-10';

// Fenêtre de 12 mois
const fenetre = derniersMois(JOUR, 12);
assert.equal(fenetre.length, 12);
assert.equal(fenetre[0], '2025-04');
assert.equal(fenetre[11], '2026-03');
assert.equal(derniersMois('2026-01-15', 3).join(), '2025-11,2025-12,2026-01');

// Base vide
const vide = openDatabase(':memory:');
const rien = getDashboard(vide, null, JOUR);
assert.equal(rien.alertes.total, 0);
assert.equal(rien.totaux.cout_total, 0);
assert.equal(rien.par_mois.length, 12);
assert.ok(rien.par_mois.every((m) => m.total === 0 && m.nb === 0));
assert.deepEqual(rien.par_type, []);
vide.close();

// Données de test
const db = openDatabase(':memory:');
const moto = createVehicle(db, {
  type: 'moto',
  marque: 'Ducati',
  modele: 'Monster 695',
  annee: 2007,
  km_actuel: 12500
});
const clio = createVehicle(db, { type: 'voiture', marque: 'Renault', modele: 'Clio 4', annee: 2015, km_actuel: 80000 });

const entree = (vehicleId, date, km, type, cout) =>
  logsApi.createLog(db, vehicleId, { date, km, type, cout, realise_par: 'moi' });
entree(moto.id, '2026-03-05', 12600, 'Vidange', 60);
entree(moto.id, '2026-03-08', 12600, 'Pneus', 200);
entree(moto.id, '2025-04-02', 9000, 'Vidange', 50);
entree(moto.id, '2025-03-30', 8900, 'Chaîne', 100);
entree(clio.id, '2026-02-10', 80000, 'Freins', 150);

// Plans : une vidange en retard, un graissage seulement « bientôt » (entrées d'historique rattachées)
const modele = plans.listPlansWithDue(db, moto.id, JOUR).find((p) => p.tache === 'Vidange et filtre à huile');
const vidange = plans.updatePlan(db, modele.id, { tache: 'Vidange', intervalle_km: 6000, intervalle_mois: 12 });
plans.markDone(db, vidange.id, { date: '2025-01-10', km: 5000, cout: 0, realise_par: 'moi' });
const graissage = plans.createPlan(db, moto.id, { tache: 'Graissage câbles', intervalle_km: 5000 });
plans.markDone(db, graissage.id, { date: '2025-06-01', km: 8000, cout: 0, realise_par: 'moi' });
assert.equal(
  plans.listPlansWithDue(db, moto.id, JOUR).find((p) => p.tache === 'Graissage câbles').echeance.statut,
  'bientot'
);

// Tous les véhicules
const tout = getDashboard(db, null, JOUR);
assert.equal(tout.vehicules.length, 2);
assert.equal(tout.totaux.cout_total, 560);
assert.equal(tout.totaux.cout_12_mois, 460, 'le 30/03/2025 est hors fenêtre');
assert.equal(tout.totaux.nb_entretiens, 7);
assert.equal(tout.totaux.nb_vehicules, 2);
assert.equal(tout.par_mois[0].mois, '2025-04');
assert.equal(tout.par_mois[0].total, 50);
assert.equal(tout.par_mois[10].total, 150);
assert.equal(tout.par_mois[11].total, 260);
assert.equal(tout.par_mois[11].nb, 2);
assert.deepEqual(
  tout.par_type.map((t) => [t.type, t.total]),
  [
    ['Pneus', 200],
    ['Freins', 150],
    ['Vidange', 110],
    ['Chaîne', 100],
    ['Graissage câbles', 0]
  ]
);

// Alertes : uniquement les retards
assert.equal(tout.alertes.total, 1);
assert.equal(tout.alertes.liste[0].tache, 'Vidange');
assert.equal(tout.alertes.liste[0].vehicule, 'Ducati Monster 695');
assert.equal(tout.alertes.liste[0].echeance.statut, 'retard');

// Filtre par véhicule
const seulementMoto = getDashboard(db, moto.id, JOUR);
assert.equal(seulementMoto.totaux.cout_total, 410);
assert.equal(seulementMoto.totaux.cout_12_mois, 310);
assert.equal(seulementMoto.totaux.nb_vehicules, 1);
assert.equal(seulementMoto.alertes.total, 1);
assert.equal(seulementMoto.vehicules.length, 2, 'la liste du filtre reste complète');
const seulementClio = getDashboard(db, clio.id, JOUR);
assert.equal(seulementClio.totaux.cout_total, 150);
assert.equal(seulementClio.alertes.total, 0);

// Entrées invalides
assert.throws(() => getDashboard(db, 9999, JOUR), /introuvable/);
assert.throws(() => getDashboard(db, 'abc', JOUR), /invalide/);
assert.throws(() => getDashboard(db, 0, JOUR), /invalide/);
assert.throws(() => getDashboard(db, null, '2026-02-31'), /invalide/);
db.close();

// Arrondi et regroupement « Autres »
const autres = openDatabase(':memory:');
const v = createVehicle(autres, { type: 'moto', marque: 'Honda', modele: 'CB500', annee: 2020, km_actuel: 1000 });
const ajout = (type, cout) =>
  logsApi.createLog(autres, v.id, { date: '2026-03-01', km: 1000, type, cout, realise_par: 'moi' });
ajout('A', 0.1);
ajout('B', 0.2);
['C', 'D', 'E', 'F', 'G', 'H'].forEach((t) => ajout(t, 10));
const bilan = getDashboard(autres, null, JOUR);
assert.equal(bilan.par_type.length, 7);
assert.equal(bilan.par_type[6].type, 'Autres');
assert.equal(bilan.par_type[6].total, 0.3);
assert.equal(bilan.par_type[6].nb, 2);
assert.equal(bilan.totaux.cout_total, 60.3);
autres.close();

console.log('OK : tests du tableau de bord passent');
