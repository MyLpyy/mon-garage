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
    │   ├── main/        main.js, ipc.js, db.js, specs.js, validation.js, logs.js, plans.js, due.js,
    │   │                goals.js, dashboard.js, documents.js, attachments.js, files.js, image-utils.js,
    │   │                vehicle-report.js, report-html.js, vehicle-export.js, backup.js, backup-files.js
    │   ├── preload/     preload.js
    │   └── renderer/    index.html, css/style.css, js/ (dom.js, app.js, nav.js, garage.js, fiche.js,
    │                    formulaires, documents.js, dashboard.js, backup.js, export-ui.js)
    ├── migrations/      001_init.sql à 004_logs_plan_link.sql
    ├── tests/           Jest (échéances) et scripts de test Node (*-smoke.js), hors installateur
    ├── docs/            SPECS.md, ARCHITECTURE.md, images/ (captures du README)
    ├── build/           icône (étape 11)
    ├── README.md, package.json, .gitignore, .prettierrc, LICENSE

## Stack
Electron, HTML/CSS/JS vanilla, SQLite via better-sqlite3, Jest (logique), Prettier (formatage), electron-builder (NSIS). 
Les versions sont vérifiées au moment de chaque installation.

## Sécurité Electron
- `contextIsolation: true`, `nodeIntegration: false`.
- API IPC minimale : un canal par action, arguments validés côté main.
- CSP stricte dans `index.html`.
- `shell.openExternal` limité aux URL http/https.
- Aucun secret dans le code ni dans le dépôt.
- Une seule instance de l'application (requestSingleInstanceLock) : une seconde ouverture remet la première fenêtre au premier plan.
- Outils de développement désactivés hors mode --dev ; menu réduit à « Édition » dans la version distribuée.

## Canaux IPC
| Canal | Rôle | Validation |
|---|---|---|
| `app:get-version` | Renvoie la version de l'application | Appelant = fenêtre principale |
| `shell:open-external` | Ouvre un lien dans le navigateur | Appelant de confiance, URL http/https uniquement |
| `vehicles:get-spec-schema` | Schéma des champs moto/voiture (sert à construire les formulaires) | Appelant de confiance |
| `vehicles:list`, `vehicles:get` | Lecture des véhicules, avec miniature | Appelant de confiance, id validé |
| `vehicles:create`, `vehicles:update` | Écriture d'un véhicule | Données validées et nettoyées côté main |
| `vehicles:remove` | Suppression d'un véhicule et de sa photo | Appelant de confiance, id validé |
| `vehicles:pick-photo` | Dialogue natif et copie d'une photo | Extension, taille, contenu réel vérifiés |
| `vehicles:discard-photo` | Supprime une photo choisie mais non enregistrée | Chemin validé, photo non utilisée |
| `logs:list`, `logs:summary`, `logs:types` | Historique filtré, résumé et types connus d'un véhicule | Appelant de confiance, id et filtres validés |
| `logs:create`, `logs:update`, `logs:remove` | Écriture d'une entrée d'entretien | Données validées côté main |
| `attachments:stage` | Dialogue natif, copie temporaire de pièces jointes | Extension, taille, contenu réel, 20 fichiers maximum |
| `attachments:discard` | Supprime des fichiers temporaires non enregistrés | Jetons connus uniquement |
| `attachments:open` | Ouvre une pièce jointe avec l'application par défaut | Chemin reconstruit et validé depuis la base |
| `plans:list` | Tâches d'entretien d'un véhicule avec échéance calculée | Appelant de confiance, id validé |
| `plans:create`, `plans:update`, `plans:remove` | Gestion des tâches prévues | Données validées côté main |
| `plans:mark-done` | Crée une entrée d'historique et met à jour la tâche (transaction) | Données validées, pièces jointes via jetons |
| `goals:list` | Objectifs d'un véhicule avec pièces, totaux par objectif et totaux généraux | Appelant de confiance, id validé |
| `goals:create`, `goals:update`, `goals:remove` | Gestion des objectifs | Données validées côté main |
| `parts:create`, `parts:update`, `parts:remove` | Gestion des pièces | Données validées côté main, lien http/https uniquement |
| `parts:add-to-history` | Crée une entrée d'historique et lie la pièce (transaction) | Données validées, pièces jointes via jetons |
| `dashboard:get` | Alertes en retard, totaux, coûts par mois et par type, avec filtre véhicule facultatif | Appelant de confiance, id validé |
| `documents:list` | Documents du véhicule et pièces des entretiens, avec miniatures | Appelant de confiance, id validé |
| `documents:add` | Dialogue natif et ajout de documents rattachés au véhicule | Véhicule existant, extension, taille, contenu réel, limite de 100 |
| `documents:remove` | Supprime un document du véhicule (jamais une pièce d'entretien) | Id validé, `log_id` vide exigé |
| `export:vehicle` | Dialogue de dossier, puis création du dossier de revente (CSV, PDF, fichiers copiés) | Appelant de confiance, id validé, chemins sources reconstruits depuis la base, dossier existant jamais écrasé |
| `backup:create` | Dialogue de dossier, puis création d'une sauvegarde (base, manifeste, fichiers référencés) | Appelant de confiance, dossier existant jamais écrasé |
| `backup:pick` | Dialogue de dossier, contrôle d'une sauvegarde sur une copie de travail, renvoie un jeton et un résumé | Manifeste, version et intégrité vérifiés ; chemin jamais renvoyé au renderer |
| `backup:restore` | Copie de sécurité, puis remplacement des données et des fichiers | Jeton connu uniquement ; transaction unique |
| `backup:discard` | Abandonne une sauvegarde sélectionnée | Jeton connu uniquement |
| `backup:reload` | Recharge la fenêtre après une restauration | Appelant de confiance |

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
- better-sqlite3 13 utilise N-API avec binaires précompilés : pas de rebuild Electron.
- Le fichier natif .node est exclu de l'archive asar (asarUnpack).
- Le nom du dossier de données découle du `name` de `package.json`. Il ne doit pas changer, sinon les données ne seront plus retrouvées.

## Page Garage (état étape 4)
- Le renderer utilise des scripts classiques (`dom.js`, `vehicle-form.js`, `garage.js`, `app.js`) partageant l'espace de noms `MG`. Aucun HTML n'est construit par concaténation : tout passe par `MG.h()` et `textContent`.
- Les canaux de données renvoient `{ ok: true, data }` ou `{ ok: false, error }` : le renderer affiche le message sans exception IPC.
- `src/main/specs.js` est la source unique des champs spécifiques : il valide côté main et fournit le schéma des formulaires au renderer.
- Photos de véhicule : `userData/photos/<uuid>.<ext>`, chemin relatif stocké dans `vehicles.photo_path` et validé par une expression régulière stricte. Le nom d'origine n'est jamais réutilisé. Les miniatures (480 px, JPEG) sont générées côté main et envoyées en data URL, ce qui évite d'ouvrir la CSP aux fichiers locaux.
- Les photos de véhicule sont distinctes des pièces jointes (étape 5). L'export de sauvegarde (étape 9) devra inclure `photos/`.
- Le dossier `photos/` n'est pas touché par la suppression en cascade SQL : `vehicles:remove` supprime le fichier.

## Fiche véhicule et pièces jointes (état étape 5)
- `src/main/logs.js` : validation et requêtes de l'historique, sans dépendance à Electron (testé en Node pur).
- `src/main/attachments.js` : pièces jointes, avec Electron (dialogue natif, miniatures, ouverture).
- Déroulé d'un ajout : le fichier choisi est copié dans `userData/attachments/_tmp/` et reçoit un jeton conservé en mémoire. À l'enregistrement de l'entrée, le fichier est déplacé vers `userData/attachments/<id du véhicule>/<uuid>.<ext>` et une ligne est ajoutée dans `attachments`. Si le formulaire est annulé, les fichiers temporaires sont supprimés. Le dossier `_tmp` est vidé à chaque démarrage.
- Les chemins ne sont jamais fournis par le renderer : ils sont relus dans la base et validés par une expression régulière stricte. Le nom d'origine, nettoyé, ne sert qu'à l'affichage.
- Supprimer une entrée supprime ses pièces jointes (lignes et fichiers). Supprimer un véhicule supprime son dossier de pièces jointes.
- Le renderer s'organise en deux vues (`vue-garage`, `vue-fiche`) : `fiche.js` gère les onglets, `log-form.js` le formulaire d'entretien.
- L'export de sauvegarde (étape 9) devra inclure `photos/` et `attachments/`.

## Échéances (état étape 6)
- `src/main/due.js` : calcul pur, sans base ni horloge implicite (la date du jour est un paramètre). Testé par `tests/due.test.js` (Jest).
- `src/main/plans.js` : accès à la base (tâches, seuils de `settings`) et agrégation par véhicule. Une tâche aux données invalides n'empêche pas l'affichage des autres : elle passe en « Non suivi » avec le message d'erreur.
- Le renderer ne calcule rien : il reçoit `echeance` (statut, reste_km, reste_jours, échéances, critère retenu, fraction restante) pour chaque tâche, et `suivi` (statut, prochaine tâche) pour chaque véhicule.
- Jauge des cartes : 12 crans remplis selon la part de l'intervalle déjà consommée pour la tâche la plus urgente.
- Le test d'intégration `tests/plans-smoke.js` couvre la base ; Jest ne lance que les fichiers `*.test.js`.

## Objectifs et pièces (état étape 7)
- `src/main/goals.js` : validation, requêtes et calcul des totaux, sans dépendance à Electron (testé par `tests/goals-smoke.js`).
- Les montants sont arrondis au centime côté main. Le tri place les objectifs montés en dernier.
- Les liens sont validés deux fois : à l'enregistrement (`normalizeUrl`, http/https uniquement) et à l'ouverture (canal `shell:open-external`). Le renderer intercepte le clic sur le lien et passe par l'API ; la navigation interne reste bloquée.
- Les statuts d'objectif et de pièce sont validés dans le code (pas de contrainte SQL pour les pièces).
- Migration 003 : colonne `parts.log_id` (clé étrangère vers `maintenance_logs`, `ON DELETE SET NULL`). `goals.markPartInstalled` crée l'entrée et lie la pièce dans une même transaction.

## Tableau de bord (état étape 8)
- `src/main/dashboard.js` : calcul en lecture seule, sans dépendance à Electron (testé par `tests/dashboard-smoke.js`). Aucune donnée n'est stockée.
- Les alertes réutilisent `plans.listPlansWithDue` pour rester identiques aux fiches véhicule ; le statut retenu est `retard`.
- La fenêtre de 12 mois est calculée à partir de `due.aujourdhui()` (fuseau local). Les montants sont arrondis au centime côté main.
- `src/renderer/js/dashboard.js` : résumé affiché sur l'écran Garage, page complète (menu latéral, filtre véhicule) et graphiques SVG construits avec `createElementNS`. La CSP interdit les styles en ligne, donc les couleurs passent par des classes CSS.
- La navigation Garage, Fiche et Tableau de bord se fait en masquant ou en affichant les trois vues `vue-garage`, `vue-fiche` et `vue-dashboard`. Le bouton « Voir » d'une alerte ouvre la fiche du véhicule sur l'onglet « Entretien prévu ».

## Suivi d'entretien lié à l'historique (migration 004)
- Colonne `maintenance_logs.plan_id` (clé étrangère vers `maintenance_plans`, `ON DELETE SET NULL`). Elle n'est écrite que par `plans.markDone`, dans la même transaction que la création de l'entrée ; l'interface ne peut pas la fournir.
- `plans.dernieresEntrees` retient, pour chaque tâche, l'entrée rattachée la plus récente (date puis identifiant). `listPlansWithDue` et `summariesByVehicle` en tirent `derniere_date`, `dernier_km` et `dernier_log_id`. Aucune entrée rattachée donne le statut `inconnu`.
- Les colonnes `maintenance_plans.derniere_date` et `dernier_km` ne sont plus lues ni écrites.
- Interface : `fiche.js` ouvre un petit dialogue à deux choix depuis « + Ajouter » ; `plan-form.js` ne contient plus que le nom de la tâche et ses intervalles.

## Documents (état étape 9)
- `src/main/documents.js` : requêtes sans Electron (testé par `tests/documents-smoke.js`). Un document est une ligne de `attachments` dont `log_id` est vide.
- Aucune migration : les fichiers restent dans `userData/attachments/<id du véhicule>/`.
- `commitStaged` accepte `logId = null` (limite de 100 documents par véhicule). L'ouverture d'un document réutilise `attachments:open`.
- Interface : `src/renderer/js/documents.js` construit l'onglet (documents du véhicule, pièces des entretiens regroupées par entrée) ; `fiche.js` ne fait que l'appeler.

## Export par véhicule (état étape 9b)
- `src/main/vehicle-report.js` : construit le rapport (fiche, historique, accessoires montés, échéances, plan de copie des fichiers) et le CSV. Sans dépendance à Electron (testé par `tests/vehicle-report-smoke.js`).
- Les noms de fichiers exportés sont nettoyés (caractères interdits sous Windows, noms réservés, doublons) ; les fichiers sources sont désignés par leur chemin relatif en base, jamais fourni par le renderer.
- `src/main/report-html.js` : HTML du rapport (tout le texte échappé, photo acceptée seulement en data URL JPEG). Testé par `tests/report-html-smoke.js`.
- `src/main/vehicle-export.js` : écrit le dossier (CSV avec BOM, copie des fichiers, PDF). Le PDF est imprimé par une fenêtre cachée, sans JavaScript, chargée depuis un fichier HTML temporaire supprimé ensuite. En cas d'erreur, le dossier partiel est supprimé.
- Interface : bouton « Exporter » dans l'en-tête de la fiche (`src/renderer/js/export-ui.js`).

## Sauvegarde et restauration (état étape 9c)
- `src/main/backup.js` : logique sans Electron (testée par `tests/backup-smoke.js`) : manifeste, inspection d'une sauvegarde sur une copie de travail migrée, remplacement des données par `ATTACH` + `INSERT … SELECT` dans une transaction, copie des compteurs `sqlite_sequence`, nettoyage des copies automatiques.
- Seuls les fichiers référencés par la base, dont le chemin respecte les expressions régulières strictes (`isValidPhotoPath`, `ATTACHMENT_PATH_PATTERN`), sont sauvegardés et restaurés. `ATTACHMENT_PATH_PATTERN` est défini dans `documents.js` et partagé avec `attachments.js`.
- `src/main/backup-files.js` : partie Electron. La restauration se fait en deux étapes (`backup:pick` puis `backup:restore` avec un jeton) : le renderer ne fournit jamais de chemin. Ordre : copie de sécurité dans `userData/sauvegardes-auto/`, fichiers de la sauvegarde copiés dans `userData/_restore/`, remplacement de la base en transaction, échange des dossiers `photos` et `attachments` (retour arrière en cas d'échec). `_restore` est vidé à chaque démarrage.
- Interface : `src/renderer/js/backup.js` (page « Sauvegarde », entrée de menu S). La restauration enchaîne `pick` (contrôle et résumé), une confirmation, `restore`, puis `reload` de la fenêtre. La navigation reste gérée par le masquage des vues `vue-garage`, `vue-fiche`, `vue-dashboard` et `vue-sauvegarde`.

## Modules partagés (étape 10)
- `src/main/validation.js` : `validateId` et `text`, utilisés par `logs.js`, `goals.js`, `plans.js` et `documents.js`.
- `src/main/image-utils.js` : contrôle du contenu réel des images et PDF, et miniatures JPEG mises en cache (utilisés par `files.js` et `attachments.js`).
- Pièces jointes : `commitStaged` fonctionne en « tout ou rien ». Les copies et les lignes de base sont créées dans une transaction ; en cas d'échec, les fichiers déjà copiés sont supprimés.
- `src/renderer/js/dom.js` regroupe les outils d'interface : `h`, `field`, `numberOrNull`, `pluriel`, `TYPE_LABEL`, `TYPE_ICON`, `marquerMenu`, `confirmDialog` et `afficherInfo`.
- Carte du garage : un clic ouvre la fiche, sauf sur ses boutons, qui gardent leur action.

## Fichiers joints
Copie dans `userData/attachments/<vehicle_id>/`, noms nettoyés, extensions jpg/png/webp/pdf, 50 Mo max.

## Calcul des échéances
Fonction pure (sans accès base ni horloge implicite), testée avec Jest.

## Décisions
- Pas de framework front : taille réduite, surface d'attaque réduite.
- Pas de synchronisation en V1 : données 100 % locales.
- Pas de page de réglages ni de réinitialisation des données en V1.
- Les tests restent dans le dépôt mais ne sont pas embarqués dans l'installateur.

## Installateur (étape 11)
- Configuration : clé `build` de `package.json` (electron-builder, cible NSIS). Sortie dans `dist/`, ignoré par Git.
- `files` limite le contenu à `src/`, `migrations/` et `package.json` : `tests/`, `docs/` et les outils de développement ne sont pas embarqués. Les sources C++ de better-sqlite3 et ses binaires d'autres systèmes en sont aussi exclus.
- `asarUnpack` sort better-sqlite3 de l'archive : le fichier natif ne peut pas se charger depuis un asar.
- `productName` est dans `build` seulement : le dossier de données reste dérivé de `name`.
- `appId` (`com.mylpyy.mongarage`) et `nsis.guid` sont fixes : ils identifient l'application pour les mises à jour.
- `deleteAppDataOnUninstall: false` : la désinstallation garde les données.
- Icône : `build/icon.png`.