# Mon garage

Application de bureau Windows pour suivre l'entretien de tes motos et voitures : historique, entretiens prévus, objectifs et pièces, documents. Fonctionne hors-ligne, tes données restent sur ton PC.

> Statut : en cours de développement (V1).

## Fonctionnalités prévues
- Garage de véhicules avec badges OK / Bientôt / En retard
- Historique d'entretien filtrable
- Entretiens prévus (échéance en km ou en temps)
- Objectifs, pièces et budget
- Pièces jointes (photos, PDF)
- Alertes, tableau de bord, graphiques de coûts
- Export CSV/PDF, sauvegarde JSON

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

## Documentation
- [Spécifications](docs/SPECS.md)
- [Architecture](docs/ARCHITECTURE.md)

## Licence
[MIT](LICENSE)