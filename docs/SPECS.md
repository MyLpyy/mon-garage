# Mon garage : Spécifications V1

## 1. Objectif
Application de bureau Windows, locale et hors-ligne, pour suivre l'entretien de motos et de voitures. Interface en français. Aucun backend, aucun compte, aucune synchronisation. Pas de mobile en V1.

## 2. Périmètre V1
- Garage : cartes de véhicules (photo, marque/modèle, km, dernier entretien, prochain entretien, badge OK / Bientôt / En retard). Ajout, modification, suppression avec confirmation. Un clic sur une carte ouvre la fiche du véhicule.
- Fiche véhicule à onglets : Résumé, Historique (filtrable), Suivi d'entretien, Objectifs et pièces, Documents.
- Alertes d'échéances et tableau de bord.
- Modèles d'entretien préremplis moto et voiture, modifiables.
- Extras : graphiques de coûts, export par véhicule (CSV, PDF et fichiers), sauvegarde et restauration complètes (dossier : base SQLite, photos et pièces jointes).

Hors périmètre V1 : mobile, synchronisation, comptes, immatriculation, VIN, page de réglages (les seuils d'alerte restent ceux par défaut) et réinitialisation des données.

## 3. Véhicules
Champs communs : marque, modèle, année, km actuel, photo, notes.
- Moto : cylindrée, transmission (chaîne, cardan, courroie), pas de chaîne, pneus avant/arrière, pressions, type d'huile, capacité d'huile, refroidissement.
- Voiture : motorisation (essence, diesel, hybride, électrique), boîte de vitesses, taille des pneus, pressions, type d'huile, capacité d'huile, type de filtre.
Les champs spécifiques sont stockés dans la colonne JSON `specs_json`, avec un formulaire différent par type.
Détail des champs spécifiques (stockés dans `specs_json`, tous facultatifs) :
- Moto : cylindrée (cm³), transmission (chaîne, cardan, courroie), pas de chaîne, pneu avant, pneu arrière, pression avant et arrière (bar), type d'huile, capacité d'huile (L), refroidissement (air, air/huile, liquide).
- Voiture : motorisation (essence, diesel, hybride, électrique), boîte (manuelle, automatique, robotisée), taille des pneus, pression avant et arrière (bar), type d'huile, capacité d'huile (L), type de filtre.
- La photo du véhicule est copiée dans `userData/photos/` sous un nom aléatoire (jpg, png, webp, 50 Mo maximum).
- Un véhicule dont aucune tâche n'a d'entrée d'historique rattachée affiche le badge neutre « Non suivi ».


## 4. Modèle de données (SQLite, migrations versionnées)
vehicles, maintenance_logs, maintenance_plans, goals, parts, attachments, settings, templates (détail dans ARCHITECTURE.md).
Règle : l'échéance est calculée dans le code, jamais stockée.
Conventions de données :
- Dates en texte ISO (AAAA-MM-JJ), montants en euros.
- `goals.priorite` : 1 (haute) à 3 (basse), 2 par défaut.
- Tâches créées depuis un modèle : « Non suivi » tant qu'aucune entrée d'historique ne leur est rattachée.
- Le type d'un véhicule (moto ou voiture) ne change pas après sa création.
- Valeurs des modèles d'entretien : génériques, à adapter au manuel du constructeur.


## 5. Calcul des échéances
reste_km = (dernier_km + intervalle_km) - km_actuel
reste_jours = (derniere_date + intervalle_mois) - aujourd'hui
Le calcul est une fonction pure (`src/main/due.js`), testée avec Jest. Rien n'est stocké : l'échéance est recalculée à chaque affichage.

Règles :
- Un seul intervalle suffit (km ou mois). Les deux peuvent être renseignés.
- Le dernier entretien d'une tâche (date et kilométrage) est lu dans l'entrée d'historique rattachée la plus récente. Sans entrée rattachée, aucun critère n'est calculable et le statut est « Non suivi ».
- Statuts par critère : En retard si le reste est inférieur ou égal à 0 ; Bientôt si le reste est inférieur ou égal au seuil d'alerte (1000 km et 30 jours par défaut, table `settings`) ; OK sinon. Le seuil est inclusif.
- L'échéance retenue est la plus grave (En retard, puis Bientôt, puis OK). À gravité égale, on retient le critère dont la part restante de l'intervalle est la plus faible.
- Fin de mois : 31 janvier + 1 mois donne le 28 février (29 en année bissextile).
- Refus : kilométrage négatif, intervalle nul ou négatif, date impossible, seuil négatif.
- Le statut d'un véhicule est le plus grave de ses tâches ; sa « prochaine échéance » est la tâche la plus urgente.
- « Marquer comme fait » crée une entrée d'historique rattachée à la tâche (type = nom de la tâche) et met à jour le kilométrage du véhicule s'il est dépassé.
- Un entretien saisi directement dans l'historique ne met pas à jour les tâches prévues : seul « Marquer comme fait » le fait.

## 5 bis. Historique d'entretien
- Une entrée : date, kilométrage, type (texte libre avec suggestions tirées du plan d'entretien et de l'historique), description, pièces utilisées, coût en euros, réalisé par (moi ou atelier), notes.
- Le kilométrage actuel du véhicule passe à celui de l'entrée si celui-ci est plus élevé ; il ne diminue jamais.
- Filtres : recherche texte (type, description, pièces, notes), type, réalisé par, période, tri par date.
- Le bilan affiche le nombre d'entrées et le coût total du résultat filtré.
- Supprimer une entrée supprime ses pièces jointes.


## 6. Fichiers joints
Dialogue natif de sélection, copie dans userData/attachments/<vehicle_id>/.
Formats : jpg, png, webp, pdf. Taille maximale : 50 Mo par fichier.
Noms nettoyés (protection contre le path traversal). Miniatures pour les photos. PDF ouverts avec l'application par défaut.

## 7. Sécurité
contextIsolation true, nodeIntegration false, preload.js exposant une API IPC minimale et validée, CSP stricte, liens externes via shell.openExternal limité à http/https. Aucun secret dans le dépôt.
Une seule instance de l'application peut tourner à la fois. Dans la version distribuée, les outils de développement et le rechargement de la page sont désactivés, et le menu se réduit à « Édition ».

## 7 bis. Objectifs et pièces
- Un objectif : titre, statut (idée, à acheter, commandé, monté), priorité (1 haute, 2 normale, 3 basse), budget facultatif, notes.
- Une pièce : nom, référence, lien, prix, boutique, statut (à acheter, commandée, reçue, montée), notes. Une pièce appartient à un objectif.
- Les liens sont acceptés uniquement en http ou https, puis ouverts dans le navigateur par défaut. Les autres schémas (javascript, file, ftp, data) sont refusés.
- Tri : par priorité, les objectifs montés en dernier.
- Totaux : budget total (somme des budgets), pièces chiffrées (somme des prix), à acheter (prix des pièces au statut « à acheter »), nombre d'objectifs en dépassement (pièces supérieures au budget).
- Supprimer un objectif supprime ses pièces ; supprimer un véhicule supprime ses objectifs.
- Une pièce au statut « montée » peut être ajoutée à l'historique : le formulaire d'entretien s'ouvre prérempli (type = titre de l'objectif, coût = prix de la pièce) et la pièce est liée à l'entrée créée, ce qui évite les doublons. Supprimer l'entrée détache la pièce sans changer son statut.

## 7 ter. Tableau de bord
- Un résumé sur l'écran Garage : alerte « X entretiens en retard » (ou « Tout est à jour »), coût sur 12 mois, avec un lien vers la page complète.
- Une page « Tableau de bord » dans le menu latéral, sous Garage, avec un filtre « Tous les véhicules » ou un véhicule précis.
- Alertes : uniquement les entretiens prévus au statut « en retard » (échéance dépassée ou atteinte). Les « bientôt » ne comptent pas.
- Chiffres : coût total, coût des 12 derniers mois (mois courant compris), nombre d'entretiens, nombre de véhicules.
- Graphiques en SVG, sans bibliothèque : coûts par mois sur 12 mois, et répartition par type d'entretien sur tout l'historique (6 types maximum, le reste regroupé sous « Autres »).
- Les entrées d'historique datées dans le futur ne comptent pas dans les 12 mois, mais comptent dans le total.

## 7 quater. Suivi d'entretien et historique
- Chaque tâche du suivi lit son dernier entretien dans l'historique, à partir de la dernière entrée **rattachée** à la tâche. Il n'y a plus de date ni de kilométrage saisis à la main sur la tâche.
- Seul « Marquer comme fait » rattache une entrée à une tâche. Les entrées ajoutées avec « Tâche spéciale » restent libres et ne comptent pour aucune tâche.
- Modifier ou supprimer une entrée rattachée recalcule la tâche. Sans entrée rattachée, la tâche est « Non suivi », sans date ni échéance.
- Supprimer une tâche détache ses entrées, qui restent dans l'historique.
- Pour déclarer un entretien ancien, on utilise « Marquer comme fait » avec une date passée.
- Le bouton « + Ajouter » de la fiche propose deux choix : « Suivi d'entretien » (ouvre l'onglet pour marquer une tâche comme faite) et « Tâche spéciale » (formulaire d'entretien libre, non rattaché). Les entrées rattachées portent le repère « Suivi » dans l'historique.

## 7 quinquies. Documents du véhicule
- L'onglet Documents contient deux sections : « Documents du véhicule » (fichiers rattachés au véhicule, sans entretien : factures, manuel, photos) et « Pièces des entretiens » (liste en lecture seule des pièces jointes des entrées d'historique, avec la date et le type de l'entrée).
- Formats et limites : jpg, png, webp, pdf ; 50 Mo par fichier ; 20 fichiers par ajout ; 100 documents par véhicule.
- Un document se supprime depuis l'onglet. Une pièce d'entretien se supprime depuis son entrée d'historique.
- Supprimer un véhicule supprime ses documents et leurs fichiers.

## 7 sexies. Export par véhicule (dossier de revente)
- Un bouton « Exporter » sur la fiche crée, dans un dossier choisi, un sous-dossier « Marque Modèle - export AAAA-MM-JJ ».
- Contenu : `historique.csv` (tout l'historique, sans filtre), `rapport.pdf`, `pieces-jointes/` (fichiers des entretiens, nommés date_type_nom) et `documents/`.
- Le rapport contient : la fiche (caractéristiques, kilométrage, notes du véhicule), l'historique complet avec son coût total, les accessoires et pièces montés, les prochaines échéances et la liste des documents.
- Exclus : objectifs non montés, pièces non montées (y compris « reçues »), budgets, liens et boutiques des pièces.
- Le CSV utilise « ; » comme séparateur et la virgule décimale, et neutralise les cellules commençant par =, +, - ou @.
- L'export est une archive : il n'est pas réimportable. La restauration passe par la sauvegarde globale.

## 7 septies. Sauvegarde et restauration
- Une page « Sauvegarde » (menu latéral) propose « Créer une sauvegarde » et « Restaurer une sauvegarde ».
- Une sauvegarde est un dossier « Mon garage - sauvegarde AAAA-MM-JJ » contenant `mon-garage.db` (copie cohérente de la base), `manifest.json` (date, version de l'application et de la base, nombres de véhicules, d'entretiens et de fichiers), `photos/` et `attachments/` (fichiers référencés par la base).
- La restauration remplace toutes les données actuelles, après confirmation. Une copie de sécurité automatique est d'abord créée dans `%APPDATA%\mon-garage\sauvegardes-auto\` (les 5 plus récentes sont conservées).
- Une sauvegarde faite avec une version plus ancienne est mise à niveau avant import. Une sauvegarde plus récente que l'application est refusée.
- Les données sont importées en une seule transaction : en cas d'erreur, rien n'est modifié. Les fichiers manquants dans la sauvegarde sont signalés.

## 8. Design
Thème « Télémétrie », inspiré d'un tableau de bord de moto de course (rouge, noir, blanc Ducati) :
- Fond noir mat `#0a0a0a`, surfaces `#141414`, contours `#262626`, texte clair, pas d'effet de verre.
- Rouge d'accent `#cb1517` (boutons, logo) ; rouge `#ff3b3f` pour les petits textes, barres actives et survols.
- Coins coupés en biseau (cartes, tuiles, boutons principaux), étiquettes monospace en capitales, titres en Bahnschrift (police Windows).
- Barre d'icônes fine à gauche, tuiles de statistiques, cartes avec photo fondue dans le noir, jauge segmentée d'entretien (12 crans) et badge OK / Bientôt / En retard.
- Variables CSS, interface adaptée à la taille de fenêtre, animations désactivées si l'utilisateur le demande.
- Thème clair : reporté après la V1 si le temps le permet.

## 9. Qualité
Jest pour le calcul des échéances, scripts de test Node (npm run test:db) pour la base et la logique métier, tests manuels guidés pour l'interface. Les tests restent dans le dépôt mais ne sont pas inclus dans l'installateur.
L'installateur est construit en local avec electron-builder.

## 9 bis. Installateur et mises à jour
- Installateur NSIS assisté, pour l'utilisateur courant (sans droits administrateur), avec choix du dossier d'installation. Il n'est pas signé : Windows peut afficher un avertissement au premier lancement.
- Les tests, la documentation et les outils de développement ne sont pas embarqués.
- Mise à jour manuelle : on lance l'installateur de la nouvelle version, qui remplace l'ancienne. Les données restent dans `%APPDATA%\mon-garage` ; la base d'une ancienne version est migrée au démarrage.
- La désinstallation ne supprime pas les données.
- Ne jamais changer : le champ `name` de `package.json` (dossier de données), l'`appId` et le GUID de l'installateur (reconnaissance des mises à jour).

## 10. Plan V1
| Étape | Contenu |
|---|---|
| 0 | Prérequis |
| 1 | Cadrage et dépôt |
| 2 | Squelette Electron sécurisé |
| 3 | SQLite et migrations |
| 4 | Page Garage |
| 5 | Fiche véhicule et historique |
| 6 | Suivi d'entretien et échéances |
| 7 | Objectifs et pièces |
| 8 | Alertes et tableau de bord |
| 9 | Export et sauvegarde |
| 10 | Tests et finitions |
| 11 | Build et release v1.0.0 |