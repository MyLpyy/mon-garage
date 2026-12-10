'use strict';

const assert = require('node:assert/strict');
const { openDatabase, createVehicle } = require('../src/main/db');
const logsApi = require('../src/main/logs');
const goalsApi = require('../src/main/goals');
const plansApi = require('../src/main/plans');
const report = require('../src/main/vehicle-report');

const JOUR = '2026-04-01';
const db = openDatabase(':memory:');
const moto = createVehicle(db, {
  type: 'moto',
  marque: 'Ducati',
  modele: 'Monster 695',
  annee: 2007,
  km_actuel: 12000,
  notes: 'Remarque privée',
  specs: { cylindree: 695, transmission: 'chaine' }
});

// Historique : une entrée rattachée au suivi, une libre, une avec un texte piégé pour Excel
const plan = plansApi.listPlansWithDue(db, moto.id, JOUR)[0];
const fait = plansApi.markDone(db, plan.id, { date: '2026-03-10', km: 12500, cout: 54.9 });
logsApi.createLog(db, moto.id, {
  date: '2026-01-05',
  km: 12000,
  type: 'Pneus avant/arrière',
  cout: 310,
  realise_par: 'atelier',
  notes: 'Remarque'
});
logsApi.createLog(db, moto.id, { date: '2026-02-01', km: 12100, type: '=HYPERLINK("x")', cout: 0 });

// Pièces jointes et documents
const addFile = (logId, nom, uuidChar) =>
  db
    .prepare('INSERT INTO attachments (vehicle_id, log_id, type, chemin, nom_original) VALUES (?, ?, ?, ?, ?)')
    .run(
      moto.id,
      logId,
      'pdf',
      `attachments/${moto.id}/${uuidChar.repeat(8)}-aaaa-aaaa-aaaa-${uuidChar.repeat(12)}.pdf`,
      nom
    );
addFile(fait.log.id, 'Facture: huile?.pdf', 'a');
addFile(fait.log.id, 'Facture: huile?.pdf', 'b');
addFile(null, 'manuel.pdf', 'c');

// Objectifs : seuls les montés ou partiellement montés sortent
const g1 = goalsApi.createGoal(db, moto.id, { titre: 'Échappement', statut: 'monte', budget: 600 });
goalsApi.createPart(db, g1.id, {
  nom: 'Silencieux',
  reference: 'S-100',
  prix: 450,
  statut: 'monte',
  url: 'https://exemple.fr/x'
});
goalsApi.createPart(db, g1.id, { nom: 'Joint', prix: 20 });
const g2 = goalsApi.createGoal(db, moto.id, { titre: 'Poignées', statut: 'commande' });
goalsApi.createPart(db, g2.id, { nom: 'Poignées chauffantes', prix: 95, statut: 'monte' });
const g3 = goalsApi.createGoal(db, moto.id, { titre: 'Idée vague', statut: 'idee' });
goalsApi.createPart(db, g3.id, { nom: 'Pièce idée', prix: 10 });
const g4 = goalsApi.createGoal(db, moto.id, { titre: 'Top case', statut: 'commande' });
goalsApi.createPart(db, g4.id, { nom: 'Top case reçu', prix: 120, statut: 'recu' });

const r = report.buildReport(db, moto.id, JOUR);

// Véhicule
assert.equal(r.vehicle.notes, 'Remarque privée');
assert.deepEqual(
  r.vehicle.specs.find((s) => s.label === 'Transmission'),
  { label: 'Transmission', value: 'Chaîne' }
);
assert.equal(r.dossier, 'Ducati Monster 695 - export 2026-04-01');

// Historique complet, plus récent d'abord
assert.equal(r.historique.nb, 3);
assert.equal(r.historique.cout_total, 364.9);
assert.deepEqual(
  r.historique.entrees.map((e) => e.date),
  ['2026-03-10', '2026-02-01', '2026-01-05']
);
assert.equal(r.historique.entrees[0].suivi, true);
assert.equal(r.historique.entrees[1].suivi, false);

// Fichiers : noms sûrs et sans doublon
const cibles = r.fichiers.map((f) => f.cible);
assert.equal(new Set(cibles.map((c) => c.toLowerCase())).size, cibles.length);
const piecesLog = r.historique.entrees[0].fichiers;
assert.equal(piecesLog.length, 2);
for (const cible of piecesLog) {
  assert.ok(cible.startsWith('pieces-jointes/2026-03-10_'), cible);
  assert.ok(cible.endsWith('.pdf'), cible);
  assert.ok(!/[:?]/.test(cible), cible);
}
assert.ok(piecesLog.some((c) => c.includes(' (2)')));
assert.deepEqual(
  r.documents.map((d) => d.fichier),
  ['documents/manuel.pdf']
);

// Objectifs : montés uniquement, sans budget ni lien
const titres = r.accessoires.map((a) => a.titre).sort();
assert.deepEqual(titres, ['Poignées', 'Échappement'].sort());
const echappement = r.accessoires.find((a) => a.titre === 'Échappement');
assert.deepEqual(
  echappement.pieces.map((p) => p.nom),
  ['Silencieux']
);
assert.deepEqual(Object.keys(echappement.pieces[0]).sort(), ['date_montage', 'nom', 'prix', 'reference']);
assert.ok(!('budget' in echappement));

// Échéances : seules les tâches suivies
assert.equal(r.echeances.length, 1);
assert.equal(r.echeances[0].tache, plan.tache);
assert.ok(['OK', 'Bientôt', 'En retard'].includes(r.echeances[0].statut_label));
assert.ok(r.echeances[0].texte.length > 0);

// CSV
const csv = report.toCsv(r.historique.entrees);
assert.notEqual(csv[0], '\uFEFF');
const lignes = csv.trimEnd().split('\r\n');
assert.equal(lignes.length, 4);
assert.ok(lignes[0].startsWith('Date;Kilométrage;Type;'));
assert.ok(csv.includes('"\'=HYPERLINK(""x"")"'), 'protection contre les formules');
assert.ok(csv.includes('54,90'));
assert.ok(csv.includes('310,00'));
assert.ok(csv.includes('Atelier'));
assert.equal(csv.split(';Oui;').length - 1, 1);

// Noms de fichiers
assert.equal(report.safeFileName('a<b>:c"d/e\\f|g?h*i'), 'a_b__c_d_e_f_g_h_i');
assert.equal(report.safeFileName('CON'), '_CON');
assert.equal(report.safeFileName('..'), 'fichier');
assert.equal(report.safeFileName('nom. '), 'nom');
assert.equal(report.safeFileName('x'.repeat(200)).length, 80);
assert.equal(report.dateFr('2026-03-10'), '10/03/2026');

assert.throws(() => report.buildReport(db, 9999, JOUR), /introuvable/);

db.close();
console.log('OK : tests de vehicle-report passent');
