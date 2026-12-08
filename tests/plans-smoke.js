'use strict';

const assert = require('node:assert/strict');
const { openDatabase, createVehicle, deleteVehicle } = require('../src/main/db');
const logsApi = require('../src/main/logs');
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

const etat = (planId) => plans.listPlansWithDue(db, moto.id, AUJOURDHUI).find((p) => p.id === planId);
const entree = (date, km) => ({ date, km, cout: 60, realise_par: 'moi', description: 'Huile 10W-40' });
const nbLogs = () => db.prepare('SELECT COUNT(*) AS n FROM maintenance_logs').get().n;

// Réglages par défaut
const settings = plans.getSettings(db);
assert.equal(settings.seuils_alerte_km, 1000);
assert.equal(settings.seuils_alerte_jours, 30);

// Tâches copiées depuis le modèle, aucune entrée rattachée : non suivi
let liste = plans.listPlansWithDue(db, moto.id, AUJOURDHUI);
assert.equal(liste.length, 12);
assert.ok(liste.every((p) => p.echeance.statut === 'inconnu'));
assert.equal(plans.summariesByVehicle(db, AUJOURDHUI)[moto.id].statut, 'inconnu');

const modele = liste.find((p) => p.tache === 'Vidange et filtre à huile');
const vidange = plans.updatePlan(db, modele.id, { tache: modele.tache, intervalle_km: 6000, intervalle_mois: 12 });
assert.equal(vidange.derniere_date, null);
assert.equal(etat(vidange.id).echeance.statut, 'inconnu');

// « Marquer comme fait » crée une entrée rattachée à la tâche
const premier = plans.markDone(db, vidange.id, entree('2026-01-10', 10000));
assert.equal(premier.log.type, vidange.tache);
assert.equal(premier.log.plan_id, vidange.id);
assert.equal(premier.plan.derniere_date, '2026-01-10');
assert.equal(premier.plan.dernier_km, 10000);
let vue = etat(vidange.id);
assert.equal(vue.echeance.statut, 'ok');
assert.equal(vue.echeance.reste_km, 3500);
assert.equal(vue.dernier_log_id, premier.log.id);

// La dernière entrée rattachée (par date) est celle qui compte
const second = plans.markDone(db, vidange.id, entree('2026-02-01', 7000));
vue = etat(vidange.id);
assert.equal(vue.dernier_log_id, second.log.id);
assert.equal(vue.echeance.reste_km, 500);
assert.equal(vue.echeance.statut, 'bientot');
assert.equal(plans.listPlansWithDue(db, moto.id, AUJOURDHUI)[0].id, vidange.id, 'tri par urgence');
const resume = plans.summariesByVehicle(db, AUJOURDHUI)[moto.id];
assert.equal(resume.statut, 'bientot');
assert.equal(resume.prochain.tache, 'Vidange et filtre à huile');

// Supprimer la dernière entrée : la précédente reprend la main
logsApi.deleteLog(db, second.log.id);
vue = etat(vidange.id);
assert.equal(vue.dernier_km, 10000);
assert.equal(vue.dernier_log_id, premier.log.id);
assert.equal(vue.echeance.statut, 'ok');

// Plus aucune entrée rattachée : non suivi, sans date ni échéance
logsApi.deleteLog(db, premier.log.id);
vue = etat(vidange.id);
assert.equal(vue.derniere_date, null);
assert.equal(vue.dernier_km, null);
assert.equal(vue.echeance.statut, 'inconnu');
assert.equal(vue.echeance.reste_km, null);
assert.equal(plans.summariesByVehicle(db, AUJOURDHUI)[moto.id].statut, 'inconnu');

// Une entrée libre de même nom ne compte pas
logsApi.createLog(db, moto.id, { ...entree('2026-03-01', 12400), type: vidange.tache });
assert.equal(etat(vidange.id).echeance.statut, 'inconnu');

// Un plan_id fourni par l'appelant est ignoré
const libre = logsApi.createLog(db, moto.id, { ...entree('2026-03-02', 12500), type: 'Autre', plan_id: vidange.id });
assert.equal(libre.plan_id, null);

// Marquer comme fait : le kilométrage du véhicule suit, les erreurs ne laissent rien
const fait = plans.markDone(db, vidange.id, entree('2026-03-10', 12600));
assert.equal(db.prepare('SELECT km_actuel FROM vehicles WHERE id = ?').get(moto.id).km_actuel, 12600);
assert.equal(etat(vidange.id).echeance.statut, 'ok');
assert.equal(plans.markDone(db, 9999, entree('2026-03-10', 1)), null);
const avant = nbLogs();
assert.throws(() => plans.markDone(db, vidange.id, entree('2026-02-31', 12600)));
assert.equal(nbLogs(), avant, 'échec : aucune entrée créée');

// Modifier la date d'une entrée rattachée recalcule l'échéance et garde le rattachement
const modifie = logsApi.updateLog(db, fait.log.id, {
    date: '2025-01-10',
    km: 12600,
    type: vidange.tache,
    cout: 60,
    realise_par: 'moi'
});
assert.equal(modifie.plan_id, vidange.id);
assert.equal(etat(vidange.id).echeance.statut, 'retard');

// Supprimer une tâche détache ses entrées sans les supprimer
const graissage = plans.createPlan(db, moto.id, { tache: 'Graissage câbles', intervalle_mois: 6 });
const gFait = plans.markDone(db, graissage.id, entree('2026-03-05', 12600));
assert.equal(plans.deletePlan(db, graissage.id), true);
assert.equal(logsApi.getLog(db, gFait.log.id).plan_id, null);
assert.equal(plans.deletePlan(db, graissage.id), false);

// Création et validation : les valeurs de dernier entretien saisies à la main sont ignorées
const nouveau = plans.createPlan(db, moto.id, {
    tache: 'Contrôle chaîne',
    intervalle_mois: 6,
    derniere_date: '2026-01-01',
    dernier_km: 5
});
assert.equal(nouveau.intervalle_km, null);
assert.equal(nouveau.derniere_date, null);
assert.equal(nouveau.dernier_km, null);
assert.throws(() => plans.createPlan(db, moto.id, { tache: 'Sans intervalle' }));
assert.throws(() => plans.createPlan(db, moto.id, { tache: '', intervalle_km: 1000 }));
assert.throws(() => plans.createPlan(db, moto.id, { tache: 'X', intervalle_km: -5 }));
assert.throws(() => plans.createPlan(db, 9999, { tache: 'X', intervalle_km: 1000 }));
assert.equal(plans.updatePlan(db, 9999, { tache: 'X', intervalle_km: 1000 }), null);
assert.equal(plans.deletePlan(db, nouveau.id), true);

// Suppression en cascade avec le véhicule
deleteVehicle(db, moto.id);
assert.equal(db.prepare('SELECT COUNT(*) AS n FROM maintenance_plans WHERE vehicle_id = ?').get(moto.id).n, 0);
assert.equal(db.prepare('SELECT COUNT(*) AS n FROM maintenance_logs WHERE vehicle_id = ?').get(moto.id).n, 0);

db.close();
console.log('OK : tests du suivi d\'entretien passent');