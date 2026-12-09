# Mon garage

Application de bureau Windows pour suivre l'entretien de tes motos et voitures : historique, suivi d'entretien, objectifs et pièces, documents. Fonctionne hors-ligne, tes données restent sur ton PC.

> Statut : en cours de développement (V1). Disponible : gestion du garage (motos et voitures avec photo), fiche véhicule, historique d'entretien avec photos et PDF, suivi d'entretien avec échéances, objectifs de modification avec pièces et budget, documents du véhicule, tableau de bord avec alertes de retard et graphiques de coûts, export de dossier de revente par véhicule, sauvegarde et restauration complètes. À venir : tests de bout en bout, finitions et installateur Windows.

## Fonctionnalités
- Garage de véhicules avec badges OK / Bientôt / En retard
- Historique d'entretien filtrable, avec pièces jointes (photos, PDF)
- Suivi d'entretien (échéance en km ou en temps), calculé à partir de l'historique
- Objectifs, pièces et budget, avec ajout des pièces montées à l'historique
- Documents du véhicule (factures, manuel, photos)
- Tableau de bord : alertes de retard et graphiques de coûts
- Export par véhicule pour la revente : dossier avec historique CSV, rapport PDF et fichiers joints
- Sauvegarde et restauration complètes (dossier contenant la base, les photos et les pièces jointes), avec copie de sécurité automatique avant restauration

## Technologies
Electron, HTML/CSS/JS, SQLite (better-sqlite3), Jest, Playwright.

## Prérequis
- Node.js 22.12 ou plus (LTS recommandée)
- Git

## Installation et lancement

    git clone https://github.com/Mylpyy/mon-garage.git
    cd mon-garage
    npm install
    npm start

Mode développement (ouvre les outils de développement) :

    npm run dev

## Données
Les données sont stockées dans `%APPDATA%\mon-garage` :
- `mon-garage.db` : la base SQLite, créée automatiquement. Le schéma est géré par des migrations versionnées (dossier `migrations/`).
- `photos/` et `attachments/` : photos des véhicules, pièces jointes et documents.
- `sauvegardes-auto/` : copies de sécurité créées avant chaque restauration (les 5 dernières sont conservées).

Les sauvegardes que tu crées depuis la page « Sauvegarde » ne sont pas chiffrées. Garde-les dans un endroit sûr.

## Tests
Logique pure (calcul des échéances) avec Jest :

    npm test

Couche base de données et logique métier (Node, bases en mémoire ou temporaires) :

    npm run test:db

## Documentation
- [Spécifications](docs/SPECS.md)
- [Architecture](docs/ARCHITECTURE.md)

## Licence
[MIT](LICENSE)