# Mon garage

Application de bureau Windows pour suivre l'entretien de tes motos et voitures : historique, suivi d'entretien, objectifs et pièces, documents. Fonctionne hors-ligne, tes données restent sur ton PC.

> Statut : V1.0. Toutes les fonctionnalités sont disponibles.

![Garage](docs/images/garage.png)

## Fonctionnalités
- Garage de véhicules avec badges OK / Bientôt / En retard ; un clic sur une carte ouvre la fiche
- Historique d'entretien filtrable, avec pièces jointes (photos, PDF)
- Suivi d'entretien (échéance en km ou en temps), calculé à partir de l'historique
- Objectifs, pièces et budget, avec ajout des pièces montées à l'historique
- Documents du véhicule (factures, manuel, photos)
- Tableau de bord : alertes de retard et graphiques de coûts
- Export par véhicule pour la revente : dossier avec historique CSV, rapport PDF et fichiers joints
- Sauvegarde et restauration complètes (dossier contenant la base, les photos et les pièces jointes), avec copie de sécurité automatique avant restauration

## Aperçu
![Fiche véhicule](docs/images/fiche-resume.png)
![Suivi d'entretien](docs/images/suivi-entretien.png)
![Objectifs et pièces](docs/images/objectifs-pieces.png)
![Tableau de bord](docs/images/tableau-de-bord.png)

## Technologies
Electron, HTML/CSS/JS, SQLite (better-sqlite3), Jest, Prettier, electron-builder.

## Prérequis
- Node.js 22.12 ou plus (LTS recommandée)
- Git

## Installation
Télécharge `Mon garage Setup <version>.exe` depuis la page [Releases](https://github.com/MyLpyy/mon-garage/releases) et lance-le. L'installateur n'est pas signé : si Windows affiche « Windows a protégé votre ordinateur », clique sur « Informations complémentaires », puis « Exécuter quand même ».

Pour mettre à jour, lance l'installateur de la nouvelle version : il remplace l'ancienne, tes données sont conservées. Désinstaller l'application ne supprime pas non plus tes données.

## Développement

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

Les tests restent dans le dépôt mais ne sont pas inclus dans l'application distribuée.

## Construire l'installateur

    npm run dist

L'installateur est créé dans `dist/` (non versionné). `npm run pack` construit seulement le dossier de l'application, pour un essai rapide.

## Formatage
Le code est formaté par Prettier :

    npm run format
    npm run format:check

## Documentation
- [Spécifications](docs/SPECS.md)
- [Architecture](docs/ARCHITECTURE.md)

## Licence
[MIT](LICENSE)