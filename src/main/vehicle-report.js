'use strict';

const path = require('path');
const dbApi = require('./db');
const logsApi = require('./logs');
const goalsApi = require('./goals');
const plansApi = require('./plans');
const documents = require('./documents');
const due = require('./due');
const { SPEC_FIELDS } = require('./specs');

const nombre = new Intl.NumberFormat('fr-FR');
const STATUT_LABEL = { ok: 'OK', bientot: 'Bientôt', retard: 'En retard' };
const CSV_COLUMNS = [
    'Date',
    'Kilométrage',
    'Type',
    'Description',
    'Pièces utilisées',
    'Coût (€)',
    'Réalisé par',
    'Suivi',
    'Notes',
    'Fichiers joints'
];

function round2(value) {
    return Math.round(value * 100) / 100;
}

function dateFr(iso) {
    if (!iso) return '';
    const [year, month, day] = String(iso).split('-');
    return year && month && day ? `${day}/${month}/${year}` : '';
}

/* ---------- Noms de fichiers ---------- */

function safeFileName(value, fallback = 'fichier', max = 80) {
    let name = String(value === undefined || value === null ? '' : value)
        .normalize('NFC')
        .replace(/[\u0000-\u001f\u007f<>:"/\\|?*]/g, '_')
        .replace(/\s+/g, ' ')
        .trim()
        .replace(/[. ]+$/, '');
    if (name.length > max) name = name.slice(0, max).replace(/[. ]+$/, '');
    if (name === '') return fallback;
    if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i.test(name)) name = `_${name}`;
    return name;
}

function exportFolderName(vehicle, jour) {
    return safeFileName(`${vehicle.marque} ${vehicle.modele} - export ${jour}`, 'export', 100);
}

function baseName(nomOriginal) {
    const ext = path.extname(nomOriginal);
    return ext ? nomOriginal.slice(0, -ext.length) : nomOriginal;
}

function uniqueTarget(used, folder, base, ext) {
    let candidate = `${folder}/${base}${ext}`;
    let n = 2;
    while (used.has(candidate.toLowerCase())) {
        candidate = `${folder}/${base} (${n})${ext}`;
        n += 1;
    }
    used.add(candidate.toLowerCase());
    return candidate;
}

function planFiles(entryRows, documentRows) {
    const used = new Set();
    const fichiers = [];
    const parLog = new Map();

    for (const row of entryRows) {
        const ext = path.posix.extname(row.chemin).toLowerCase();
        const base = safeFileName(`${row.log_date}_${row.log_type}_${baseName(row.nom_original)}`, 'fichier', 80);
        const cible = uniqueTarget(used, 'pieces-jointes', base, ext);
        fichiers.push({ source: row.chemin, cible });
        if (!parLog.has(row.log_id)) parLog.set(row.log_id, []);
        parLog.get(row.log_id).push(cible);
    }

    const docs = documentRows.map((row) => {
        const ext = path.posix.extname(row.chemin).toLowerCase();
        const base = safeFileName(baseName(row.nom_original), 'document', 80);
        const cible = uniqueTarget(used, 'documents', base, ext);
        fichiers.push({ source: row.chemin, cible });
        return { nom: row.nom_original, date_ajout: String(row.created_at || '').slice(0, 10), fichier: cible };
    });

    return { fichiers, parLog, docs };
}

/* ---------- Textes ---------- */

function formatSpec(def, value) {
    if (def.kind === 'enum') {
        const option = def.options.find((o) => o.value === value);
        return option ? option.label : String(value);
    }
    const base = typeof value === 'number' ? nombre.format(value) : String(value);
    return def.unit ? `${base} ${def.unit}` : base;
}

function describeSpecs(vehicle) {
    const defs = SPEC_FIELDS[vehicle.type] || [];
    return defs
        .filter((def) => vehicle.specs[def.key] !== undefined)
        .map((def) => ({ label: def.label, value: formatSpec(def, vehicle.specs[def.key]) }));
}

function resteKmTexte(reste) {
    if (reste === 0) return 'échéance atteinte';
    if (reste > 0) return `${nombre.format(reste)} km restants`;
    return `${nombre.format(-reste)} km de dépassement`;
}

function resteJoursTexte(jours) {
    if (jours === 0) return "échéance aujourd'hui";
    if (jours > 0) return `${jours} jour${jours > 1 ? 's' : ''} restant${jours > 1 ? 's' : ''}`;
    return `${-jours} jour${-jours > 1 ? 's' : ''} de retard`;
}

function echeanceTexte(echeance) {
    const parts = [];
    if (echeance.reste_km !== null) {
        parts.push(`à ${nombre.format(echeance.echeance_km)} km (${resteKmTexte(echeance.reste_km)})`);
    }
    if (echeance.reste_jours !== null) {
        parts.push(`le ${dateFr(echeance.echeance_date)} (${resteJoursTexte(echeance.reste_jours)})`);
    }
    return parts.join(' · ');
}

/* ---------- Rapport ---------- */

function buildAccessoires(db, vehicleId) {
    return goalsApi
        .listGoals(db, vehicleId)
        .map((goal) => ({ goal, montees: goal.pieces.filter((p) => p.statut === 'monte') }))
        .filter(({ goal, montees }) => goal.statut === 'monte' || montees.length > 0)
        .map(({ goal, montees }) => ({
            titre: goal.titre,
            pieces: montees.map((p) => ({
                nom: p.nom,
                reference: p.reference,
                prix: p.prix,
                date_montage: p.log_date || null
            }))
        }));
}

function buildEcheances(db, vehicleId, jour) {
    return plansApi
        .listPlansWithDue(db, vehicleId, jour)
        .filter((plan) => plan.echeance.statut !== 'inconnu')
        .map((plan) => ({
            tache: plan.tache,
            statut: plan.echeance.statut,
            statut_label: STATUT_LABEL[plan.echeance.statut],
            texte: echeanceTexte(plan.echeance)
        }));
}

function buildReport(db, vehicleId, jour = due.aujourdhui()) {
    const vehicle = dbApi.getVehicle(db, vehicleId);
    if (!vehicle) throw new Error('Véhicule introuvable');

    const logs = logsApi.listLogs(db, vehicle.id, { tri: 'recent' });
    const { fichiers, parLog, docs } = planFiles(
        documents.listEntryRows(db, vehicle.id),
        documents.listDocumentRows(db, vehicle.id)
    );

    const entrees = logs.map((log) => ({
        id: log.id,
        date: log.date,
        km: log.km,
        type: log.type,
        description: log.description,
        pieces_utilisees: log.pieces_utilisees,
        cout: log.cout,
        realise_par: log.realise_par,
        suivi: log.plan_id !== null && log.plan_id !== undefined,
        notes: log.notes,
        fichiers: parLog.get(log.id) || []
    }));

    return {
        genere_le: jour,
        dossier: exportFolderName(vehicle, jour),
        vehicle: {
            id: vehicle.id,
            type: vehicle.type,
            marque: vehicle.marque,
            modele: vehicle.modele,
            annee: vehicle.annee,
            km_actuel: vehicle.km_actuel,
            notes: vehicle.notes,
            photo_path: vehicle.photo_path,
            specs: describeSpecs(vehicle)
        },
        historique: {
            nb: entrees.length,
            cout_total: round2(entrees.reduce((sum, e) => sum + e.cout, 0)),
            entrees
        },
        accessoires: buildAccessoires(db, vehicle.id),
        echeances: buildEcheances(db, vehicle.id, jour),
        documents: docs,
        fichiers
    };
}

/* ---------- CSV (séparateur « ; », décimale « , », ouverture directe dans Excel) ---------- */

function csvCell(value) {
    let text = value === null || value === undefined ? '' : String(value);
    if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
    return /[";\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function toCsv(entrees) {
    const lignes = [CSV_COLUMNS.join(';')];
    for (const e of entrees) {
        lignes.push(
            [
                dateFr(e.date),
                e.km,
                e.type,
                e.description,
                e.pieces_utilisees,
                round2(e.cout).toFixed(2).replace('.', ','),
                e.realise_par === 'atelier' ? 'Atelier' : 'Propriétaire',
                e.suivi ? 'Oui' : 'Non',
                e.notes,
                e.fichiers.join(' | ')
            ]
                .map(csvCell)
                .join(';')
        );
    }
    return `${lignes.join('\r\n')}\r\n`;
}

module.exports = { buildReport, toCsv, safeFileName, exportFolderName, dateFr };