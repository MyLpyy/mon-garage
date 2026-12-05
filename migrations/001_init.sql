-- Migration 001 : schéma initial de Mon garage
-- Dates au format texte ISO (AAAA-MM-JJ). Montants en euros.

CREATE TABLE vehicles (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  type TEXT NOT NULL CHECK (type IN ('moto', 'voiture')),
  marque TEXT NOT NULL,
  modele TEXT NOT NULL,
  annee INTEGER NOT NULL CHECK (annee BETWEEN 1885 AND 2100),
  km_actuel INTEGER NOT NULL DEFAULT 0 CHECK (km_actuel >= 0),
  photo_path TEXT,
  specs_json TEXT NOT NULL DEFAULT '{}',
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE maintenance_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  vehicle_id INTEGER NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  km INTEGER NOT NULL CHECK (km >= 0),
  type TEXT NOT NULL,
  description TEXT,
  pieces_utilisees TEXT,
  cout REAL NOT NULL DEFAULT 0 CHECK (cout >= 0),
  realise_par TEXT NOT NULL DEFAULT 'moi' CHECK (realise_par IN ('atelier', 'moi')),
  notes TEXT
);
CREATE INDEX idx_logs_vehicle_date ON maintenance_logs (vehicle_id, date);

CREATE TABLE maintenance_plans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  vehicle_id INTEGER NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
  tache TEXT NOT NULL,
  intervalle_km INTEGER CHECK (intervalle_km IS NULL OR intervalle_km > 0),
  intervalle_mois INTEGER CHECK (intervalle_mois IS NULL OR intervalle_mois > 0),
  derniere_date TEXT,
  dernier_km INTEGER CHECK (dernier_km IS NULL OR dernier_km >= 0),
  CHECK (intervalle_km IS NOT NULL OR intervalle_mois IS NOT NULL)
);
CREATE INDEX idx_plans_vehicle ON maintenance_plans (vehicle_id);

CREATE TABLE goals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  vehicle_id INTEGER NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
  titre TEXT NOT NULL,
  statut TEXT NOT NULL DEFAULT 'idee' CHECK (statut IN ('idee', 'a_acheter', 'commande', 'monte')),
  priorite INTEGER NOT NULL DEFAULT 2 CHECK (priorite BETWEEN 1 AND 3),
  budget REAL CHECK (budget IS NULL OR budget >= 0),
  notes TEXT
);
CREATE INDEX idx_goals_vehicle ON goals (vehicle_id);

CREATE TABLE parts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  goal_id INTEGER NOT NULL REFERENCES goals(id) ON DELETE CASCADE,
  nom TEXT NOT NULL,
  reference TEXT,
  url TEXT,
  prix REAL CHECK (prix IS NULL OR prix >= 0),
  boutique TEXT,
  statut TEXT NOT NULL DEFAULT 'a_acheter',
  notes TEXT
);
CREATE INDEX idx_parts_goal ON parts (goal_id);

CREATE TABLE attachments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  vehicle_id INTEGER NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
  log_id INTEGER REFERENCES maintenance_logs(id) ON DELETE SET NULL,
  type TEXT NOT NULL CHECK (type IN ('photo', 'pdf')),
  chemin TEXT NOT NULL,
  nom_original TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_attachments_vehicle ON attachments (vehicle_id);

CREATE TABLE settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  unites TEXT NOT NULL DEFAULT 'km' CHECK (unites IN ('km', 'mi')),
  theme TEXT NOT NULL DEFAULT 'sombre' CHECK (theme IN ('sombre', 'clair')),
  seuils_alerte_km INTEGER NOT NULL DEFAULT 1000 CHECK (seuils_alerte_km >= 0),
  seuils_alerte_jours INTEGER NOT NULL DEFAULT 30 CHECK (seuils_alerte_jours >= 0)
);
INSERT INTO settings (id) VALUES (1);

CREATE TABLE templates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  type TEXT NOT NULL CHECK (type IN ('moto', 'voiture')),
  tache TEXT NOT NULL,
  intervalle_km INTEGER CHECK (intervalle_km IS NULL OR intervalle_km > 0),
  intervalle_mois INTEGER CHECK (intervalle_mois IS NULL OR intervalle_mois > 0),
  CHECK (intervalle_km IS NOT NULL OR intervalle_mois IS NOT NULL)
);