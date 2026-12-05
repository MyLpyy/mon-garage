'use strict';

const PHOTO_PATH_PATTERN =
  /^photos\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$/;

const SPEC_FIELDS = {
  moto: [
    { key: 'cylindree', label: 'Cylindrée', kind: 'int', unit: 'cm³', min: 1, max: 3000 },
    {
      key: 'transmission',
      label: 'Transmission',
      kind: 'enum',
      options: [
        { value: 'chaine', label: 'Chaîne' },
        { value: 'cardan', label: 'Cardan' },
        { value: 'courroie', label: 'Courroie' }
      ]
    },
    { key: 'pas_chaine', label: 'Pas de chaîne', kind: 'text', max: 10 },
    { key: 'pneu_avant', label: 'Pneu avant', kind: 'text', max: 30 },
    { key: 'pneu_arriere', label: 'Pneu arrière', kind: 'text', max: 30 },
    { key: 'pression_avant', label: 'Pression avant', kind: 'number', unit: 'bar', min: 0, max: 10 },
    { key: 'pression_arriere', label: 'Pression arrière', kind: 'number', unit: 'bar', min: 0, max: 10 },
    { key: 'type_huile', label: "Type d'huile", kind: 'text', max: 60 },
    { key: 'capacite_huile', label: "Capacité d'huile", kind: 'number', unit: 'L', min: 0, max: 20 },
    {
      key: 'refroidissement',
      label: 'Refroidissement',
      kind: 'enum',
      options: [
        { value: 'air', label: 'Air' },
        { value: 'air_huile', label: 'Air / huile' },
        { value: 'liquide', label: 'Liquide' }
      ]
    }
  ],
  voiture: [
    {
      key: 'motorisation',
      label: 'Motorisation',
      kind: 'enum',
      options: [
        { value: 'essence', label: 'Essence' },
        { value: 'diesel', label: 'Diesel' },
        { value: 'hybride', label: 'Hybride' },
        { value: 'electrique', label: 'Électrique' }
      ]
    },
    {
      key: 'boite',
      label: 'Boîte de vitesses',
      kind: 'enum',
      options: [
        { value: 'manuelle', label: 'Manuelle' },
        { value: 'automatique', label: 'Automatique' },
        { value: 'robotisee', label: 'Robotisée' }
      ]
    },
    { key: 'taille_pneus', label: 'Taille des pneus', kind: 'text', max: 30 },
    { key: 'pression_avant', label: 'Pression avant', kind: 'number', unit: 'bar', min: 0, max: 10 },
    { key: 'pression_arriere', label: 'Pression arrière', kind: 'number', unit: 'bar', min: 0, max: 10 },
    { key: 'type_huile', label: "Type d'huile", kind: 'text', max: 60 },
    { key: 'capacite_huile', label: "Capacité d'huile", kind: 'number', unit: 'L', min: 0, max: 20 },
    { key: 'type_filtre', label: 'Type de filtre', kind: 'text', max: 60 }
  ]
};

function isValidPhotoPath(value) {
  return typeof value === 'string' && PHOTO_PATH_PATTERN.test(value);
}

function getSpecSchema() {
  return JSON.parse(JSON.stringify(SPEC_FIELDS));
}

function sanitizeSpecs(type, specs) {
  const defs = SPEC_FIELDS[type];
  if (!defs) throw new Error('Type de véhicule invalide');
  if (specs === undefined || specs === null) return {};
  if (typeof specs !== 'object' || Array.isArray(specs)) throw new Error('Caractéristiques invalides');

  const clean = {};
  for (const def of defs) {
    let value = specs[def.key];
    if (value === undefined || value === null || value === '') continue;

    if (def.kind === 'int') {
      if (!Number.isInteger(value) || value < def.min || value > def.max) {
        throw new Error(`${def.label} invalide (entre ${def.min} et ${def.max})`);
      }
    } else if (def.kind === 'number') {
      if (typeof value !== 'number' || !Number.isFinite(value) || value < def.min || value > def.max) {
        throw new Error(`${def.label} invalide (entre ${def.min} et ${def.max})`);
      }
    } else if (def.kind === 'enum') {
      if (!def.options.some((option) => option.value === value)) {
        throw new Error(`${def.label} invalide`);
      }
    } else if (def.kind === 'text') {
      if (typeof value !== 'string') throw new Error(`${def.label} invalide`);
      value = value.trim();
      if (value === '') continue;
      if (value.length > def.max) throw new Error(`${def.label} trop long (${def.max} caractères maximum)`);
    }
    clean[def.key] = value;
  }
  return clean;
}

module.exports = { SPEC_FIELDS, getSpecSchema, sanitizeSpecs, isValidPhotoPath };