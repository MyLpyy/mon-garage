'use strict';

const assert = require('node:assert/strict');
const { sanitizeSpecs, isValidPhotoPath } = require('../src/main/specs');
const { openDatabase, createVehicle } = require('../src/main/db');

// Nettoyage des caractéristiques
assert.deepEqual(
  sanitizeSpecs('moto', { cylindree: 821, transmission: 'chaine', inconnu: 'x', pas_chaine: '' }),
  { cylindree: 821, transmission: 'chaine' }
);
assert.deepEqual(
  sanitizeSpecs('voiture', { motorisation: 'hybride', type_huile: '  0W-20 ' }),
  { motorisation: 'hybride', type_huile: '0W-20' }
);
assert.deepEqual(sanitizeSpecs('voiture', { cylindree: 600 }), {});
assert.throws(() => sanitizeSpecs('moto', { transmission: 'laser' }));
assert.throws(() => sanitizeSpecs('moto', { cylindree: -1 }));
assert.throws(() => sanitizeSpecs('moto', { pression_avant: 'beaucoup' }));
assert.throws(() => sanitizeSpecs('avion', {}));

// Chemins de photo
assert.equal(isValidPhotoPath('photos/123e4567-e89b-12d3-a456-426614174000.jpg'), true);
assert.equal(isValidPhotoPath('../secret.png'), false);
assert.equal(isValidPhotoPath('photos/../../secret.png'), false);
assert.equal(isValidPhotoPath('C:\\Windows\\win.ini'), false);

// Intégration avec la base
const db = openDatabase(':memory:');
const voiture = createVehicle(db, {
  type: 'voiture',
  marque: 'Renault',
  modele: 'Zoé',
  annee: 2021,
  specs: { motorisation: 'electrique', cylindree: 5 }
});
assert.deepEqual(voiture.specs, { motorisation: 'electrique' });

assert.throws(() =>
  createVehicle(db, { type: 'moto', marque: 'A', modele: 'B', annee: 2020, photo_path: '../../secret.png' })
);
const avecPhoto = createVehicle(db, {
  type: 'moto',
  marque: 'A',
  modele: 'B',
  annee: 2020,
  photo_path: 'photos/123e4567-e89b-12d3-a456-426614174000.jpg'
});
assert.equal(avecPhoto.photo_path, 'photos/123e4567-e89b-12d3-a456-426614174000.jpg');

db.close();
console.log('OK : tests des caractéristiques et des photos passent');