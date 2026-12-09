'use strict';

const assert = require('node:assert/strict');
const { buildReportHtml } = require('../src/main/report-html');

const report = {
    genere_le: '2026-04-01',
    dossier: 'x',
    vehicle: {
        id: 1,
        type: 'moto',
        marque: '<b>Ducati</b>',
        modele: 'Monster',
        annee: 2007,
        km_actuel: 12500,
        notes: '<script>alert(1)</script>',
        photo_path: null,
        specs: [{ label: 'Cylindrée', value: '695 cm³' }]
    },
    historique: {
        nb: 1,
        cout_total: 54.9,
        entrees: [
            {
                id: 1,
                date: '2026-03-10',
                km: 12500,
                type: 'Vidange <img src=x onerror=alert(1)>',
                description: 'Huile',
                pieces_utilisees: null,
                cout: 54.9,
                realise_par: 'atelier',
                suivi: true,
                notes: null,
                fichiers: ['pieces-jointes/2026-03-10_Vidange_facture.pdf']
            }
        ]
    },
    accessoires: [{ titre: 'Échappement', pieces: [{ nom: 'Silencieux', reference: 'S-100', prix: 450, date_montage: '2026-04-02' }] }],
    echeances: [{ tache: 'Vidange', statut: 'ok', statut_label: 'OK', texte: 'à 15 000 km' }],
    documents: [{ nom: 'manuel.pdf', date_ajout: '2026-03-01', fichier: 'documents/manuel.pdf' }],
    fichiers: []
};

const html = buildReportHtml(report, null);
assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
assert.ok(html.includes('&lt;b&gt;Ducati&lt;/b&gt;'));
assert.ok(!html.includes('<script'));
assert.ok(!html.includes('<img src'));
assert.ok(!html.includes('<img class="photo"'));
assert.ok(html.includes('Silencieux'));
assert.ok(html.includes('manuel.pdf'));
assert.ok(html.includes('Atelier'));

assert.ok(!buildReportHtml(report, 'javascript:alert(1)').includes('<img class="photo"'));
assert.ok(!buildReportHtml(report, 'data:image/jpeg;base64,AA"onerror="x').includes('<img class="photo"'));
assert.ok(buildReportHtml(report, 'data:image/jpeg;base64,AAAA').includes('<img class="photo"'));

const videReport = { ...report, historique: { nb: 0, cout_total: 0, entrees: [] }, accessoires: [], echeances: [], documents: [] };
const videHtml = buildReportHtml(videReport, null);
for (const texte of ['Aucun entretien', 'Aucun accessoire', 'Aucune échéance', 'Aucun document']) {
    assert.ok(videHtml.includes(texte), texte);
}

console.log('OK : tests de report-html passent');