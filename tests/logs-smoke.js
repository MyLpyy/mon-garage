'use strict';

const assert = require('node:assert/strict');
const { openDatabase, createVehicle, getVehicle, deleteVehicle } = require('../src/main/db');
const logs = require('../src/main/logs');

const db = openDatabase(':memory:');
const moto = createVehicle(db, {
  type: 'moto',
  marque: 'Ducati',
  modele: 'Monster 695',
  annee: 2007,
  km_actuel: 12000
});
const voiture = createVehicle(db, {
  type: 'voiture',
  marque: 'Renault',
  modele: 'Clio',
  annee: 2015,
  km_actuel: 90000
});

const base1 = {
  date: '2026-03-10',
  km: 12500,
  type: 'Vidange et filtre à huile',
  description: 'Huile 10W-40',
  pieces_utilisees: 'Filtre HF153',
  cout: 54.9,
  realise_par: 'moi'
};
const base2 = {
  date: '2026-01-05',
  km: 12000,
  type: 'Pneus',
  description: 'Avant et arrière',
  cout: 310,
  realise_par: 'atelier'
};

// Création et kilométrage du véhicule
const l1 = logs.createLog(db, moto.id, base1);
assert.equal(l1.cout, 54.9);
assert.equal(getVehicle(db, moto.id).km_actuel, 12500);
const l2 = logs.createLog(db, moto.id, base2);
assert.equal(getVehicle(db, moto.id).km_actuel, 12500, 'un ancien entretien ne fait pas baisser le km');
assert.equal(logs.createLog(db, moto.id, { ...base1, cout: 19.999 }).cout, 20);
const l3Id = logs.listLogs(db, moto.id, { q: '' }).find((l) => l.cout === 20).id;
logs.deleteLog(db, l3Id);

// Validation
assert.throws(() => logs.createLog(db, moto.id, { ...base1, date: '2026-02-31' }));
assert.throws(() => logs.createLog(db, moto.id, { ...base1, date: '10/03/2026' }));
assert.throws(() => logs.createLog(db, moto.id, { ...base1, km: -1 }));
assert.throws(() => logs.createLog(db, moto.id, { ...base1, km: 1.5 }));
assert.throws(() => logs.createLog(db, moto.id, { ...base1, cout: -3 }));
assert.throws(() => logs.createLog(db, moto.id, { ...base1, realise_par: 'garage' }));
assert.throws(() => logs.createLog(db, moto.id, { ...base1, type: '   ' }));
assert.throws(() => logs.createLog(db, 9999, base1));

// Filtres et tri
const ids = (filters) => logs.listLogs(db, moto.id, filters).map((l) => l.id);
assert.deepEqual(ids({}), [l1.id, l2.id]);
assert.deepEqual(ids({ tri: 'ancien' }), [l2.id, l1.id]);
assert.deepEqual(ids({ q: 'huile' }), [l1.id]);
assert.deepEqual(ids({ q: 'avant' }), [l2.id]);
assert.deepEqual(ids({ q: '%' }), []);
assert.deepEqual(ids({ type: 'pneus' }), [l2.id]);
assert.deepEqual(ids({ realise_par: 'atelier' }), [l2.id]);
assert.deepEqual(ids({ date_min: '2026-02-01' }), [l1.id]);
assert.deepEqual(ids({ date_max: '2026-02-01' }), [l2.id]);
assert.deepEqual(ids({ date_min: '2026-01-01', date_max: '2026-12-31' }), [l1.id, l2.id]);
assert.throws(() => ids({ date_min: '2026-13-01' }));
assert.deepEqual(logs.listLogs(db, voiture.id, {}), []);

// Résumé, dernier entretien, types
const summary = logs.getSummary(db, moto.id);
assert.equal(summary.nb, 2);
assert.equal(summary.cout_total, 364.9);
assert.equal(summary.dernier.id, l1.id);
assert.equal(logs.getSummary(db, voiture.id).nb, 0);
assert.equal(logs.getSummary(db, voiture.id).dernier, null);
assert.equal(logs.lastLogByVehicle(db)[moto.id].date, '2026-03-10');
assert.equal(logs.lastLogByVehicle(db)[voiture.id], undefined);

const types = logs.listKnownTypes(db, moto.id);
assert.deepEqual(types.utilises, ['Pneus', 'Vidange et filtre à huile']);
assert.ok(types.suggestions.includes('Bougies'), 'les tâches du plan sont proposées');

// Modification et suppression
assert.equal(logs.updateLog(db, l2.id, { ...base2, cout: 320 }).cout, 320);
assert.equal(logs.updateLog(db, 9999, base2), null);
assert.equal(logs.deleteLog(db, l2.id), true);
assert.equal(logs.deleteLog(db, l2.id), false);
assert.equal(logs.listLogs(db, moto.id, {}).length, 1);

// Suppression en cascade avec le véhicule
deleteVehicle(db, moto.id);
assert.equal(db.prepare('SELECT COUNT(*) AS n FROM maintenance_logs WHERE vehicle_id = ?').get(moto.id).n, 0);

db.close();
console.log("OK : tests de l'historique d'entretien passent");
