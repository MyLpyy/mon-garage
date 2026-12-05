# Mon garage : Architecture

## Vue d'ensemble
Application Electron locale, sans réseau ni backend.

- **Main process** (`src/main`) : fenêtre, base SQLite, fichiers, IPC.
- **Preload** (`src/preload/preload.js`) : seul pont entre main et renderer. Expose via `contextBridge` une API minimale et validée.
- **Renderer** (`src/renderer`) : HTML/CSS/JS vanilla. Aucun accès direct à Node.

Flux des appels :

    Renderer --(window.api.*)--> Preload --(ipcRenderer.invoke)--> Main (ipc.js) --> db.js / files.js

## Arborescence

    mon-garage/
    ├── src/
    │   ├── main/        main.js, db.js, ipc.js, files.js
    │   ├── preload/     preload.js
    │   └── renderer/    index.html, css/, js/ (pages garage, vehicule)
    ├── migrations/      001_init.sql, ...
    ├── tests/
    ├── docs/            SPECS.md, ARCHITECTURE.md
    ├── build/           icône
    ├── README.md, package.json, .gitignore, LICENSE

## Stack
Electron, HTML/CSS/JS vanilla, SQLite via better-sqlite3, electron-builder (NSIS), Jest (logique), Playwright (UI), GitHub Actions (build). Les versions sont vérifiées au moment de chaque installation.

## Sécurité Electron
- `contextIsolation: true`, `nodeIntegration: false`.
- API IPC minimale : un canal par action, arguments validés côté main.
- CSP stricte dans `index.html`.
- `shell.openExternal` limité aux URL http/https.
- Aucun secret dans le code ni dans le dépôt.

## Canaux IPC (état étape 2)
| Canal | Rôle | Validation |
|---|---|---|
| `app:get-version` | Renvoie la version de l'application | Appelant = fenêtre principale |
| `shell:open-external` | Ouvre un lien dans le navigateur | Appelant de confiance, URL http/https uniquement |
| `db:get-status` | Version du schéma, nombre de véhicules et de modèles | Appelant = fenêtre principale |

Autres protections : navigation interne bloquée (`will-navigate`), ouverture de fenêtres refusée (sauf lien http/https envoyé au navigateur), webviews interdites, permissions Chromium refusées, `sandbox: true`.

## Données
Base SQLite dans `userData`. Migrations versionnées dans `migrations/` (table de suivi de version).
Tables : vehicles, maintenance_logs, maintenance_plans, goals, parts, attachments, settings, templates.

- `vehicles.specs_json` : champs spécifiques moto ou voiture.
- `maintenance_plans` : l'échéance n'est jamais stockée, elle est calculée.
- `attachments.log_id` : nullable (document rattaché au véhicule ou à une entrée d'historique).
- `templates` : modèles par défaut copiés dans `maintenance_plans` à la création d'un véhicule.

## Base de données (état étape 3)
- Fichier : `%APPDATA%\mon-garage\mon-garage.db`.
- `src/main/db.js` ne dépend pas d'Electron : il s'utilise aussi en Node pur (tests, base en mémoire).
- Migrations : fichiers `NNN_nom.sql` lus par ordre croissant, appliqués dans une transaction. La version courante est stockée dans `PRAGMA user_version`. Une base plus récente que l'application est refusée.
- Clés étrangères activées. Supprimer un véhicule supprime en cascade ses entretiens, plans, objectifs, pièces et pièces jointes (hors fichiers sur disque, traités à l'étape 5).
- better-sqlite3 13 utilise N-API avec binaires précompilés : pas de rebuild Electron. À l'étape 11, le fichier natif `.node` devra être exclu de l'archive asar (`asarUnpack`).
- Le nom du dossier de données découle du `name` de `package.json`. Il ne doit pas changer, sinon les données ne seront plus retrouvées.

## Fichiers joints
Copie dans `userData/attachments/<vehicle_id>/`, noms nettoyés, extensions jpg/png/webp/pdf, 50 Mo max.

## Calcul des échéances
Fonction pure (sans accès base ni horloge implicite), testée avec Jest.

## Décisions
- Pas de framework front : taille réduite, surface d'attaque réduite.
- Pas de synchronisation en V1 : données 100 % locales.