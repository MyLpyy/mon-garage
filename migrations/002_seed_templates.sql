-- Migration 002 : modèles d'entretien par défaut (valeurs génériques, à adapter au manuel du constructeur)

INSERT INTO templates (type, tache, intervalle_km, intervalle_mois) VALUES
  ('moto', 'Vidange et filtre à huile', 5000, 12),
  ('moto', 'Filtre à air', 12000, 24),
  ('moto', 'Bougies', 12000, 24),
  ('moto', 'Liquide de frein', NULL, 24),
  ('moto', 'Liquide de refroidissement', NULL, 36),
  ('moto', 'Chaîne : graissage', 500, 2),
  ('moto', 'Chaîne : tension', 1000, 4),
  ('moto', 'Chaîne : remplacement', 20000, NULL),
  ('moto', 'Plaquettes de frein', 15000, 24),
  ('moto', 'Pneus', 15000, 60),
  ('moto', 'Jeu aux soupapes', 24000, NULL),
  ('moto', 'Batterie', NULL, 48),

  ('voiture', 'Vidange et filtre à huile', 15000, 12),
  ('voiture', 'Filtre à air', 30000, 24),
  ('voiture', 'Filtre habitacle', 15000, 12),
  ('voiture', 'Filtre à carburant', 60000, 48),
  ('voiture', 'Bougies', 60000, 48),
  ('voiture', 'Plaquettes et disques', 40000, NULL),
  ('voiture', 'Liquide de frein', NULL, 24),
  ('voiture', 'Liquide de refroidissement', 60000, 60),
  ('voiture', 'Courroie de distribution', 120000, 60),
  ('voiture', 'Pneus', 40000, 72);