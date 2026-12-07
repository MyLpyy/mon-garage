'use strict';

const assert = require('node:assert/strict');
const { openDatabase, createVehicle, deleteVehicle } = require('../src/main/db');
const plans = require('../src/main/plans');

const db = openDatabase(':memory:');
const moto = createVehicle(db, {
    type: 'moto',
    marque: 'Ducati',
    modele: 'Monster 695',
    annee: 2007,
    km_actuel: 12500
});
const AUJOURDHUI = '2026-03-10';

// Réglages par défaut
const settings = plans.getSettings(db);
assert.equal(settings.seuils_alerte_km, 1000);
assert.equal(settings.seuils_alerte_jours, 30);

// Plans copiés depuis le modèle, sans dernier entretien : statut inconnu
let liste = plans.listPlansWithDue(db, moto.id, AUJOURDHUI);
assert.equal(liste.length, 12);
assert.ok(liste.every((p) => p.echeance.statut === 'inconnu'));
assert.equal(plans.summariesByVehicle(db, AUJOURDHUI)[moto.id].statut, 'inconnu');

// Renseigner le dernier entretien de la vidange
const vidange = liste.find((p) => p.tache === 'Vidange et filtre à huile');
let maj = plans.updatePlan(db, vidange.id, {
    tache: vidange.tache,
    intervalle_km: 6000,
    intervalle_mois: 12,
    derniere_date: '2026-01-10',
    dernier_km: 10000
});
assert.equal(maj.dernier_km, 10000);
let evalVidange = plans.listPlansWithDue(db, moto.id, AUJOURDHUI).find((p) => p.id === vidange.id);
assert.equal(evalVidange.echeance.statut, 'ok');
assert.equal(evalVidange.echeance.reste_km, 3500);

plans.updatePlan(db, vidange.id, { ...maj, dernier_km: 7000 });
evalVidange = plans.listPlansWithDue(db, moto.id, AUJOURDHUI).find((p) => p.id === vidange.id);
assert.equal(evalVidange.echeance.reste_km, 500);
assert.equal(evalVidange.echeance.statut, 'bientot');
assert.equal(plans.listPlansWithDue(db, moto.id, AUJOURDHUI)[0].id, vidange.id, 'tri par urgence');
const resume = plans.summariesByVehicle(db, AUJOURDHUI)[moto.id];
assert.equal(resume.statut, 'bientot');
assert.equal(resume.prochain.tache, 'Vidange et filtre à huile');

// Marquer comme fait : crée une entrée d'historique et met le plan à jour
const fait = plans.markDone(db, vidange.id, {
    date: '2026-03-10',
    km: 12600,
    cout: 60,
    realise_par: 'moi',
    description: 'Huile 10W-40'
});
assert.equal(fait.log.type, 'Vidange et filtre à huile');
assert.equal(fait.plan.dernier_km, 12600);
assert.equal(fait.plan.derniere_date, '2026-03-10');
evalVidange = plans.listPlansWithDue(db, moto.id, AUJOURDHUI).find((p) => p.id === vidange.id);
assert.equal(evalVidange.echeance.statut, 'ok');
assert.equal(db.prepare('SELECT km_actuel FROM vehicles WHERE id = ?').get(moto.id).km_actuel, 12600);
assert.equal(plans.markDone(db, 9999, { date: '2026-03-10', km: 1 }), null);
assert.throws(() => plans.markDone(db, vidange.id, { date: '2026-02-31', km: 12600 }));
assert.equal(plans.getPlan(db, vidange.id).derniere_date, '2026-03-10', 'échec : le plan reste inchangé');

// Création, validation et suppression
const nouveau = plans.createPlan(db, moto.id, { tache: 'Graissage câbles', intervalle_mois: 6 });
assert.equal(nouveau.intervalle_km, null);
assert.throws(() => plans.createPlan(db, moto.id, { tache: 'Sans intervalle' }));
assert.throws(() => plans.createPlan(db, moto.id, { tache: '', intervalle_km: 1000 }));
assert.throws(() => plans.createPlan(db, moto.id, { tache: 'X', intervalle_km: -5 }));
assert.throws(() => plans.createPlan(db, moto.id, { tache: 'X', intervalle_mois: 6, derniere_date: '2026-13-01' }));
assert.throws(() => plans.createPlan(db, 9999, { tache: 'X', intervalle_km: 1000 }));
assert.equal(plans.updatePlan(db, 9999, { tache: 'X', intervalle_km: 1000 }), null);
assert.equal(plans.deletePlan(db, nouveau.id), true);
assert.equal(plans.deletePlan(db, nouveau.id), false);

// Suppression en cascade avec le véhicule
deleteVehicle(db, moto.id);
assert.equal(db.prepare('SELECT COUNT(*) AS n FROM maintenance_plans WHERE vehicle_id = ?').get(moto.id).n, 0);

db.close();
console.log("OK : tests des entretiens prévus passent");