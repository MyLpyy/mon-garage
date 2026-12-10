'use strict';

const assert = require('node:assert/strict');
const {
  openDatabase,
  createVehicle,
  getVehicle,
  listVehicles,
  updateVehicle,
  deleteVehicle
} = require('../src/main/db');

const db = openDatabase(':memory:');
const countPlans = (id) =>
  db.prepare('SELECT COUNT(*) AS n FROM maintenance_plans WHERE vehicle_id = ?').get(id).n;

// Migrations et modèles
const countTemplates = (type) => db.prepare('SELECT COUNT(*) AS n FROM templates WHERE type = ?').get(type).n;
assert.equal(db.pragma('user_version', { simple: true }), 4);
assert.equal(countTemplates('moto'), 12);
assert.equal(countTemplates('voiture'), 10);

// Création moto : specs JSON + copie des modèles
const moto = createVehicle(db, {
  type: 'moto',
  marque: 'Ducati',
  modele: 'Monster',
  annee: 2019,
  km_actuel: 12000,
  specs: { cylindree: 821, transmission: 'chaine' }
});
assert.equal(moto.specs.cylindree, 821);
assert.equal(countPlans(moto.id), 12);

// Création voiture
const voiture = createVehicle(db, {
  type: 'voiture',
  marque: 'Renault',
  modele: 'Clio',
  annee: 2015,
  km_actuel: 90000
});
assert.equal(countPlans(voiture.id), 10);
assert.equal(listVehicles(db).length, 2);

// Validation
assert.throws(() => createVehicle(db, { type: 'avion', marque: 'X', modele: 'Y', annee: 2000 }));
assert.throws(() => createVehicle(db, { type: 'moto', marque: 'X', modele: 'Y', annee: 2000, km_actuel: -5 }));
assert.throws(() => createVehicle(db, { type: 'moto', marque: '', modele: 'Y', annee: 2000 }));

// Modification : le type ne change pas
const updated = updateVehicle(db, moto.id, {
  type: 'voiture',
  marque: 'Ducati',
  modele: 'Monster',
  annee: 2019,
  km_actuel: 12500
});
assert.equal(updated.km_actuel, 12500);
assert.equal(updated.type, 'moto');

// Suppression en cascade
assert.equal(deleteVehicle(db, moto.id), true);
assert.equal(getVehicle(db, moto.id), null);
assert.equal(countPlans(moto.id), 0);
assert.equal(countPlans(voiture.id), 10);

db.close();
console.log('OK : tous les tests base de données passent');