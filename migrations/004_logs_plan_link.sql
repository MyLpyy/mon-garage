-- Migration 004 : rattachement d'une entrée d'historique à une tâche du suivi d'entretien

ALTER TABLE maintenance_logs ADD COLUMN plan_id INTEGER REFERENCES maintenance_plans(id) ON DELETE SET NULL;
CREATE INDEX idx_logs_plan ON maintenance_logs (plan_id);