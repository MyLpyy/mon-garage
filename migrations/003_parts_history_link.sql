-- Migration 003 : lien entre une pièce et l'entrée d'historique créée lors de son montage

ALTER TABLE parts ADD COLUMN log_id INTEGER REFERENCES maintenance_logs(id) ON DELETE SET NULL;
CREATE INDEX idx_parts_log ON parts (log_id);