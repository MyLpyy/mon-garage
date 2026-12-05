'use strict';

const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const { sanitizeSpecs, isValidPhotoPath } = require('./specs');

const MIGRATIONS_DIR = path.join(__dirname, '..', '..', 'migrations');
const VEHICLE_TYPES = ['moto', 'voiture'];
const MAX_ID = Number.MAX_SAFE_INTEGER;

/* ---------- Ouverture et migrations ---------- */

function listMigrations(dir) {
  return fs
    .readdirSync(dir)
    .filter((f) => /^\d{3}_.+\.sql$/.test(f))
    .sort()
    .map((f) => ({
      version: parseInt(f.slice(0, 3), 10),
      file: f,
      sql: fs.readFileSync(path.join(dir, f), 'utf8')
    }));
}

function runMigrations(db, dir) {
  const migrations = listMigrations(dir);
  const latest = migrations.length ? migrations[migrations.length - 1].version : 0;
  const current = db.pragma('user_version', { simple: true });

  if (current > latest) {
    throw new Error(
      `La base est en version ${current}, plus récente que l'application (${latest}). Mets l'application à jour.`
    );
  }

  for (const migration of migrations.filter((m) => m.version > current)) {
    const apply = db.transaction(() => {
      db.exec(migration.sql);
      db.pragma(`user_version = ${migration.version}`);
    });
    apply();
  }
  return db.pragma('user_version', { simple: true });
}

function openDatabase(dbPath, migrationsDir = MIGRATIONS_DIR) {
  const db = new Database(dbPath);
  db.pragma('foreign_keys = ON');
  runMigrations(db, migrationsDir);
  return db;
}

/* ---------- Validation ---------- */

function requiredText(value, label, max) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(`${label} obligatoire`);
  }
  const text = value.trim();
  if (text.length > max) throw new Error(`${label} trop long (${max} caractères maximum)`);
  return text;
}

function optionalText(value, label, max) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string') throw new Error(`${label} invalide`);
  const text = value.trim();
  if (text.length > max) throw new Error(`${label} trop long (${max} caractères maximum)`);
  return text === '' ? null : text;
}

function integerInRange(value, label, min, max) {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(`${label} invalide (entier entre ${min} et ${max})`);
  }
  return value;
}

function validateVehicle(input) {
  if (!input || typeof input !== 'object') throw new Error('Données du véhicule invalides');
  if (!VEHICLE_TYPES.includes(input.type)) throw new Error('Type de véhicule invalide');

  const photoPath =
    input.photo_path === undefined || input.photo_path === null || input.photo_path === ''
      ? null
      : input.photo_path;
  if (photoPath !== null && !isValidPhotoPath(photoPath)) throw new Error('Chemin de photo invalide');

  return {
    type: input.type,
    marque: requiredText(input.marque, 'Marque', 60),
    modele: requiredText(input.modele, 'Modèle', 60),
    annee: integerInRange(input.annee, 'Année', 1885, 2100),
    km_actuel: integerInRange(input.km_actuel ?? 0, 'Kilométrage', 0, 10000000),
    photo_path: photoPath,
    specs_json: JSON.stringify(sanitizeSpecs(input.type, input.specs)),
    notes: optionalText(input.notes, 'Notes', 5000)
  };
}

function validateId(id) {
  return integerInRange(id, 'Identifiant', 1, MAX_ID);
}

/* ---------- Véhicules ---------- */

function rowToVehicle(row) {
  if (!row) return null;
  const { specs_json: specsJson, ...rest } = row;
  let specs = {};
  try {
    specs = JSON.parse(specsJson || '{}');
  } catch {
    specs = {};
  }
  return { ...rest, specs };
}

function getVehicle(db, id) {
  const row = db.prepare('SELECT * FROM vehicles WHERE id = ?').get(validateId(id));
  return rowToVehicle(row);
}

function listVehicles(db) {
  return db
    .prepare('SELECT * FROM vehicles ORDER BY marque COLLATE NOCASE, modele COLLATE NOCASE')
    .all()
    .map(rowToVehicle);
}

function createVehicle(db, input) {
  const vehicle = validateVehicle(input);

  const create = db.transaction(() => {
    const info = db
      .prepare(
        `INSERT INTO vehicles (type, marque, modele, annee, km_actuel, photo_path, specs_json, notes)
         VALUES (@type, @marque, @modele, @annee, @km_actuel, @photo_path, @specs_json, @notes)`
      )
      .run(vehicle);
    const vehicleId = Number(info.lastInsertRowid);

    db.prepare(
      `INSERT INTO maintenance_plans (vehicle_id, tache, intervalle_km, intervalle_mois)
       SELECT ?, tache, intervalle_km, intervalle_mois
       FROM templates WHERE type = ? ORDER BY id`
    ).run(vehicleId, vehicle.type);

    return vehicleId;
  });

  return getVehicle(db, create());
}

function updateVehicle(db, id, input) {
  const existing = getVehicle(db, id);
  if (!existing) return null;

  // Le type d'un véhicule ne change pas après création.
  const vehicle = validateVehicle({ ...input, type: existing.type });

  db.prepare(
    `UPDATE vehicles SET
       marque = @marque, modele = @modele, annee = @annee, km_actuel = @km_actuel,
       photo_path = @photo_path, specs_json = @specs_json, notes = @notes
     WHERE id = @id`
  ).run({ ...vehicle, id: existing.id });

  return getVehicle(db, existing.id);
}

function deleteVehicle(db, id) {
  const info = db.prepare('DELETE FROM vehicles WHERE id = ?').run(validateId(id));
  return info.changes > 0;
}

/* ---------- Modèles et état ---------- */

function listTemplates(db, type) {
  if (!VEHICLE_TYPES.includes(type)) throw new Error('Type de véhicule invalide');
  return db
    .prepare('SELECT id, type, tache, intervalle_km, intervalle_mois FROM templates WHERE type = ? ORDER BY id')
    .all(type);
}

function getDbStatus(db) {
  return {
    schemaVersion: db.pragma('user_version', { simple: true }),
    vehicles: db.prepare('SELECT COUNT(*) AS n FROM vehicles').get().n,
    templates: db.prepare('SELECT COUNT(*) AS n FROM templates').get().n
  };
}

module.exports = {
  openDatabase,
  runMigrations,
  createVehicle,
  getVehicle,
  listVehicles,
  updateVehicle,
  deleteVehicle,
  listTemplates,
  getDbStatus
};