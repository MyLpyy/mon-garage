'use strict';

const RANG = { inconnu: 0, ok: 1, bientot: 2, retard: 3 };
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const MS_PAR_JOUR = 86400000;
const SEUILS_PAR_DEFAUT = { km: 1000, jours: 30 };

function parseIsoDate(value, label) {
    if (typeof value !== 'string' || !DATE_PATTERN.test(value)) throw new Error(`${label} invalide`);
    const [year, month, day] = value.split('-').map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
        throw new Error(`${label} invalide`);
    }
    return date;
}

function toIso(date) {
    const pad = (n, length = 2) => String(n).padStart(length, '0');
    return `${pad(date.getUTCFullYear(), 4)}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

function aujourdhui(now = new Date()) {
    const pad = (n) => String(n).padStart(2, '0');
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function addMonths(date, months) {
    const day = date.getUTCDate();
    const target = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, 1));
    const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
    target.setUTCDate(Math.min(day, lastDay));
    return target;
}

function ajouterMois(isoDate, months) {
    return toIso(addMonths(parseIsoDate(isoDate, 'Date'), months));
}

function daysBetween(from, to) {
    return Math.round((to.getTime() - from.getTime()) / MS_PAR_JOUR);
}

function optionalInt(value, label, min) {
    if (value === null || value === undefined) return null;
    if (!Number.isInteger(value) || value < min) throw new Error(`${label} invalide`);
    return value;
}

function lireSeuils(seuils) {
    const km = seuils && seuils.km !== undefined ? seuils.km : SEUILS_PAR_DEFAUT.km;
    const jours = seuils && seuils.jours !== undefined ? seuils.jours : SEUILS_PAR_DEFAUT.jours;
    if (!Number.isInteger(km) || km < 0 || !Number.isInteger(jours) || jours < 0) {
        throw new Error("Seuils d'alerte invalides");
    }
    return { km, jours };
}

function statutDe(reste, seuil) {
    if (reste <= 0) return 'retard';
    if (reste <= seuil) return 'bientot';
    return 'ok';
}

function comparerCriteres(a, b) {
    return RANG[b.statut] - RANG[a.statut] || a.fraction - b.fraction;
}

/**
 * Calcule l'échéance d'une tâche d'entretien. Fonction pure : rien n'est stocké.
 * reste_km    = (dernier_km + intervalle_km) - km_actuel
 * reste_jours = (derniere_date + intervalle_mois) - aujourd'hui
 * L'échéance retenue est la plus grave, puis la plus proche (km OU temps).
 */
function computeDue({ plan, kmActuel, aujourdhui: jour, seuils }) {
    if (!plan || typeof plan !== 'object') throw new Error('Plan invalide');
    if (!Number.isInteger(kmActuel) || kmActuel < 0) throw new Error('Kilométrage actuel invalide');
    const today = parseIsoDate(jour, 'Date du jour');
    const limites = lireSeuils(seuils);

    const intervalleKm = optionalInt(plan.intervalle_km, 'Intervalle en km', 1);
    const intervalleMois = optionalInt(plan.intervalle_mois, 'Intervalle en mois', 1);
    if (intervalleKm === null && intervalleMois === null) {
        throw new Error('Au moins un intervalle est nécessaire');
    }
    const dernierKm = optionalInt(plan.dernier_km, 'Dernier kilométrage', 0);
    const derniereDate = plan.derniere_date ? parseIsoDate(plan.derniere_date, 'Dernière date') : null;

    let critereKm = null;
    if (intervalleKm !== null && dernierKm !== null) {
        const echeanceKm = dernierKm + intervalleKm;
        const reste = echeanceKm - kmActuel;
        critereKm = {
            critere: 'km',
            reste,
            fraction: reste / intervalleKm,
            statut: statutDe(reste, limites.km),
            echeance_km: echeanceKm
        };
    }

    let critereTemps = null;
    if (intervalleMois !== null && derniereDate !== null) {
        const echeance = addMonths(derniereDate, intervalleMois);
        const reste = daysBetween(today, echeance);
        const total = daysBetween(derniereDate, echeance);
        critereTemps = {
            critere: 'temps',
            reste,
            fraction: reste / total,
            statut: statutDe(reste, limites.jours),
            echeance_date: toIso(echeance)
        };
    }

    const criteres = [critereKm, critereTemps].filter(Boolean);
    const retenu = criteres.length > 0 ? criteres.sort(comparerCriteres)[0] : null;

    return {
        statut: retenu ? retenu.statut : 'inconnu',
        critere: retenu ? retenu.critere : null,
        fraction: retenu ? retenu.fraction : null,
        reste_km: critereKm ? critereKm.reste : null,
        reste_jours: critereTemps ? critereTemps.reste : null,
        echeance_km: critereKm ? critereKm.echeance_km : null,
        echeance_date: critereTemps ? critereTemps.echeance_date : null
    };
}

function comparerUrgence(a, b) {
    const fa = a.fraction === null || a.fraction === undefined ? Infinity : a.fraction;
    const fb = b.fraction === null || b.fraction === undefined ? Infinity : b.fraction;
    return RANG[b.statut] - RANG[a.statut] || fa - fb;
}

/**
 * Résume une liste [{ tache, echeance }] : statut le plus grave, prochaine tâche à faire, compteurs.
 */
function resumer(elements) {
    const liste = Array.isArray(elements) ? [...elements] : [];
    liste.sort((a, b) => comparerUrgence(a.echeance, b.echeance));
    const premier = liste[0];
    const calculables = liste.filter((e) => e.echeance.statut !== 'inconnu');
    return {
        statut: premier ? premier.echeance.statut : 'inconnu',
        prochain: premier && premier.echeance.statut !== 'inconnu' ? { tache: premier.tache, ...premier.echeance } : null,
        en_retard: calculables.filter((e) => e.echeance.statut === 'retard').length,
        bientot: calculables.filter((e) => e.echeance.statut === 'bientot').length
    };
}

module.exports = {
    SEUILS_PAR_DEFAUT,
    parseIsoDate,
    aujourdhui,
    ajouterMois,
    computeDue,
    comparerUrgence,
    resumer
};