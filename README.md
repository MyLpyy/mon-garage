# Mon garage

Application de bureau Windows pour suivre l'entretien de tes motos et voitures : historique, entretiens prévus, objectifs et pièces, documents. Fonctionne hors-ligne, tes données restent sur ton PC.

> Statut : en cours de développement (V1). Disponible : gestion du garage (motos et voitures avec photo), fiche véhicule, historique d'entretien avec photos et PDF, entretiens prévus avec échéances, objectifs de modification avec pièces et budget, tableau de bord avec alertes de retard et graphiques de coûts.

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

## Données
La base SQLite `mon-garage.db` est créée automatiquement dans le dossier de données de l'application (`%APPDATA%\mon-garage`). Le schéma est géré par des migrations versionnées (dossier `migrations/`).

Test rapide de la couche base de données :

    npm run test:db

## Tests
Logique pure (calcul des échéances) avec Jest :

    npm test

Couche base de données (Node, base en mémoire) :

    npm run test:db

## Documentation
- [Spécifications](docs/SPECS.md)
- [Architecture](docs/ARCHITECTURE.md)

## Licence
[MIT](LICENSE)