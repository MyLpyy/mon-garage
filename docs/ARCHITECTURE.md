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

Autres protections : navigation interne bloquée (`will-navigate`), ouverture de fenêtres refusée (sauf lien http/https envoyé au navigateur), webviews interdites, permissions Chromium refusées, `sandbox: true`.

## Données
Base SQLite dans `userData`. Migrations versionnées dans `migrations/` (table de suivi de version).
Tables : vehicles, maintenance_logs, maintenance_plans, goals, parts, attachments, settings, templates.

- `vehicles.specs_json` : champs spécifiques moto ou voiture.
- `maintenance_plans` : l'échéance n'est jamais stockée, elle est calculée.
- `attachments.log_id` : nullable (document rattaché au véhicule ou à une entrée d'historique).
- `templates` : modèles par défaut copiés dans `maintenance_plans` à la création d'un véhicule.

## Fichiers joints
Copie dans `userData/attachments/<vehicle_id>/`, noms nettoyés, extensions jpg/png/webp/pdf, 50 Mo max.

## Calcul des échéances
Fonction pure (sans accès base ni horloge implicite), testée avec Jest.

## Décisions
- Pas de framework front : taille réduite, surface d'attaque réduite.
- Pas de synchronisation en V1 : données 100 % locales.