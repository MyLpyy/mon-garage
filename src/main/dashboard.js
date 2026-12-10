'use strict';

const due = require('./due');
const plansApi = require('./plans');

const NB_MOIS = 12;
const NB_TYPES_AFFICHES = 6;
const FILTRE = '(@id IS NULL OR vehicle_id = @id)';

const arrondi = (valeur) => Math.round((valeur || 0) * 100) / 100;

function validerFiltre(vehicleId) {
  if (vehicleId === null || vehicleId === undefined) return null;
  if (!Number.isInteger(vehicleId) || vehicleId < 1 || vehicleId > Number.MAX_SAFE_INTEGER) {
    throw new Error('Véhicule invalide');
  }
  return vehicleId;
}

// Liste des « AAAA-MM » des `nombre` derniers mois, le mois de `jour` compris, du plus ancien au plus récent.
function derniersMois(jour, nombre) {
  const [annee, mois] = jour.split('-').map(Number);
  return Array.from({ length: nombre }, (_, i) => {
    const date = new Date(Date.UTC(annee, mois - 1 - (nombre - 1 - i), 1));
    return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
  });
}

function getDashboard(db, vehicleId = null, jour = due.aujourdhui()) {
  due.parseIsoDate(jour, 'Date du jour');
  const filtre = validerFiltre(vehicleId);

  const vehicules = db
    .prepare('SELECT id, type, marque, modele FROM vehicles ORDER BY marque COLLATE NOCASE, modele COLLATE NOCASE, id')
    .all();
  if (filtre !== null && !vehicules.some((v) => v.id === filtre)) throw new Error('Véhicule introuvable');
  const cibles = filtre === null ? vehicules : vehicules.filter((v) => v.id === filtre);

  // Alertes : uniquement les entretiens prévus en retard
  const alertes = [];
  for (const vehicule of cibles) {
    for (const plan of plansApi.listPlansWithDue(db, vehicule.id, jour)) {
      if (plan.echeance.statut !== 'retard') continue;
      alertes.push({
        vehicle_id: vehicule.id,
        vehicule: `${vehicule.marque} ${vehicule.modele}`,
        plan_id: plan.id,
        tache: plan.tache,
        echeance: plan.echeance
      });
    }
  }
  alertes.sort((a, b) => due.comparerUrgence(a.echeance, b.echeance));

  // Coûts
  const global = db
    .prepare(`SELECT COALESCE(SUM(cout), 0) AS total, COUNT(*) AS nb FROM maintenance_logs WHERE ${FILTRE}`)
    .get({ id: filtre });

  const mois = derniersMois(jour, NB_MOIS);
  const lignesMois = db
    .prepare(
      `SELECT substr(date, 1, 7) AS mois, SUM(cout) AS total, COUNT(*) AS nb
       FROM maintenance_logs
       WHERE ${FILTRE} AND substr(date, 1, 7) BETWEEN @premier AND @dernier
       GROUP BY mois`
    )
    .all({ id: filtre, premier: mois[0], dernier: mois[mois.length - 1] });
  const parMois = mois.map((m) => {
    const ligne = lignesMois.find((l) => l.mois === m);
    return { mois: m, total: arrondi(ligne ? ligne.total : 0), nb: ligne ? ligne.nb : 0 };
  });

  const lignesTypes = db
    .prepare(
      `SELECT type, SUM(cout) AS total, COUNT(*) AS nb
       FROM maintenance_logs
       WHERE ${FILTRE}
       GROUP BY type
       ORDER BY total DESC, type`
    )
    .all({ id: filtre })
    .map((l) => ({ type: l.type, total: l.total, nb: l.nb }));
  const parType = lignesTypes.slice(0, NB_TYPES_AFFICHES).map((l) => ({ ...l, total: arrondi(l.total) }));
  const autres = lignesTypes.slice(NB_TYPES_AFFICHES);
  if (autres.length > 0) {
    parType.push({
      type: 'Autres',
      total: arrondi(autres.reduce((somme, l) => somme + l.total, 0)),
      nb: autres.reduce((somme, l) => somme + l.nb, 0)
    });
  }

  return {
    jour,
    vehicule_id: filtre,
    vehicules: vehicules.map((v) => ({ id: v.id, type: v.type, nom: `${v.marque} ${v.modele}` })),
    alertes: { total: alertes.length, liste: alertes },
    totaux: {
      cout_total: arrondi(global.total),
      cout_12_mois: arrondi(parMois.reduce((somme, m) => somme + m.total, 0)),
      nb_entretiens: global.nb,
      nb_vehicules: cibles.length
    },
    par_mois: parMois,
    par_type: parType
  };
}

module.exports = { getDashboard, derniersMois };
