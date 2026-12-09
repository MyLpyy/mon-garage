'use strict';

const { dateFr } = require('./vehicle-report');

const nombre = new Intl.NumberFormat('fr-FR');
const euro = (value) => new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(value || 0);
const TYPE_LABEL = { moto: 'Moto', voiture: 'Voiture' };
const PHOTO_PATTERN = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/;

function esc(value) {
    return String(value === undefined || value === null ? '' : value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

const vide = (texte) => `<p class="vide">${esc(texte)}</p>`;
const section = (titre, contenu) => `<section><h2>${esc(titre)}</h2>${contenu}</section>`;

function ficheHtml(vehicle) {
    const lignes = [
        ['Type', TYPE_LABEL[vehicle.type] || vehicle.type],
        ['Année', vehicle.annee],
        ['Kilométrage', `${nombre.format(vehicle.km_actuel)} km`],
        ...vehicle.specs.map((s) => [s.label, s.value])
    ];
    const liste = `<dl class="specs">${lignes.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>`;
    const notes = vehicle.notes ? `<h3>Notes du propriétaire</h3><p class="notes">${esc(vehicle.notes)}</p>` : '';
    return liste + notes;
}

function historiqueHtml(historique) {
    if (historique.entrees.length === 0) return vide("Aucun entretien enregistré.");
    const lignes = historique.entrees.map((e) => {
        const details = [e.description, e.pieces_utilisees ? `Pièces : ${e.pieces_utilisees}` : '', e.notes ? `Notes : ${e.notes}` : '']
            .filter(Boolean)
            .map(esc)
            .join('<br>');
        const fichiers = e.fichiers.length
            ? `<div class="petit">Fichiers : ${e.fichiers.map((f) => esc(f.split('/').pop())).join(', ')}</div>`
            : '';
        return `<tr>
<td>${esc(dateFr(e.date))}</td>
<td class="num">${esc(nombre.format(e.km))} km</td>
<td><strong>${esc(e.type)}</strong>${e.suivi ? ' <span class="tag">Suivi</span>' : ''}${details ? `<div>${details}</div>` : ''}${fichiers}</td>
<td>${e.realise_par === 'atelier' ? 'Atelier' : 'Propriétaire'}</td>
<td class="num">${esc(euro(e.cout))}</td>
</tr>`;
    });
    return `<table>
<thead><tr><th>Date</th><th>Km</th><th>Entretien</th><th>Réalisé par</th><th>Coût</th></tr></thead>
<tbody>${lignes.join('\n')}
<tr class="total"><td colspan="4">${esc(String(historique.nb))} entrée(s) · coût total</td><td class="num">${esc(euro(historique.cout_total))}</td></tr>
</tbody></table>`;
}

function accessoiresHtml(accessoires) {
    if (accessoires.length === 0) return vide('Aucun accessoire ou pièce montée enregistré.');
    const items = accessoires.map((a) => {
        const pieces = a.pieces
            .map((p) => {
                const infos = [
                    p.reference ? `réf. ${p.reference}` : '',
                    p.prix !== null && p.prix !== undefined ? euro(p.prix) : '',
                    p.date_montage ? `monté le ${dateFr(p.date_montage)}` : ''
                ]
                    .filter(Boolean)
                    .join(' · ');
                return `<li>${esc(p.nom)}${infos ? ` <span class="petit">(${esc(infos)})</span>` : ''}</li>`;
            })
            .join('');
        return `<li><strong>${esc(a.titre)}</strong>${pieces ? `<ul>${pieces}</ul>` : ''}</li>`;
    });
    return `<ul class="accessoires">${items.join('')}</ul>`;
}

function echeancesHtml(echeances) {
    if (echeances.length === 0) return vide("Aucune échéance suivie pour l'instant.");
    const lignes = echeances.map(
        (e) =>
            `<tr><td>${esc(e.tache)}</td><td class="st-${esc(e.statut)}"><strong>${esc(e.statut_label)}</strong></td><td>${esc(e.texte)}</td></tr>`
    );
    return `<table><thead><tr><th>Tâche</th><th>Statut</th><th>Échéance</th></tr></thead><tbody>${lignes.join('')}</tbody></table>`;
}

function documentsHtml(docs) {
    if (docs.length === 0) return vide('Aucun document.');
    return `<ul>${docs.map((d) => `<li>${esc(d.nom)} <span class="petit">(ajouté le ${esc(dateFr(d.date_ajout))})</span></li>`).join('')}</ul>`;
}

const STYLE = `
@page { size: A4; }
* { box-sizing: border-box; }
body { margin: 0; font-family: "Segoe UI", Arial, sans-serif; font-size: 10.5pt; color: #1a1a1a; }
header.entete { display: flex; gap: 16pt; align-items: center; border-bottom: 3pt solid #cb1517; padding-bottom: 10pt; margin-bottom: 8pt; }
.photo { width: 150pt; height: 94pt; object-fit: cover; }
h1 { margin: 0; font-size: 22pt; text-transform: uppercase; letter-spacing: 0.04em; }
.sous-titre { margin: 0 0 4pt; color: #cb1517; font-size: 9pt; letter-spacing: 0.14em; text-transform: uppercase; }
h2 { margin: 16pt 0 6pt; padding-left: 6pt; border-left: 3pt solid #cb1517; font-size: 12pt; text-transform: uppercase; letter-spacing: 0.08em; break-after: avoid; }
h3 { margin: 10pt 0 4pt; font-size: 10pt; color: #555; }
dl.specs { display: grid; grid-template-columns: 150pt 1fr; gap: 2pt 10pt; margin: 0; }
dt { color: #555; }
dd { margin: 0; font-weight: 600; }
table { width: 100%; border-collapse: collapse; }
th { padding: 3pt 4pt; text-align: left; font-size: 8.5pt; text-transform: uppercase; letter-spacing: 0.06em; color: #555; border-bottom: 1pt solid #999; }
td { padding: 4pt; vertical-align: top; border-bottom: 0.5pt solid #ddd; }
thead { display: table-header-group; }
tr { break-inside: avoid; }
.num { text-align: right; white-space: nowrap; }
.petit { font-size: 8.5pt; color: #555; }
.tag { padding: 0 4pt; font-size: 7.5pt; text-transform: uppercase; color: #fff; background: #cb1517; }
.notes { margin: 0; padding: 6pt 8pt; white-space: pre-wrap; border: 0.5pt solid #ccc; }
.vide { margin: 0; color: #777; font-style: italic; }
.total td { font-weight: 700; border-top: 1pt solid #999; }
.st-ok { color: #1f7a4a; }
.st-bientot { color: #b36b00; }
.st-retard { color: #c62828; }
ul { margin: 0; padding-left: 16pt; }
ul.accessoires > li { margin-bottom: 4pt; }
footer { margin-top: 18pt; padding-top: 4pt; font-size: 8.5pt; color: #777; border-top: 0.5pt solid #ccc; }
`;

function buildReportHtml(report, photoDataUrl) {
    const v = report.vehicle;
    const photo =
        typeof photoDataUrl === 'string' && PHOTO_PATTERN.test(photoDataUrl)
            ? `<img class="photo" src="${photoDataUrl}" alt="">`
            : '';
    return `<!DOCTYPE html>
<html lang="fr"><head><meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">
<title>${esc(`${v.marque} ${v.modele}`)}</title>
<style>${STYLE}</style></head><body>
<header class="entete">${photo}<div>
<p class="sous-titre">${esc(TYPE_LABEL[v.type] || v.type)} · ${esc(v.annee)} · Dossier d'entretien</p>
<h1>${esc(`${v.marque} ${v.modele}`)}</h1></div></header>
${section('Fiche du véhicule', ficheHtml(v))}
${section("Historique d'entretien", historiqueHtml(report.historique))}
${section('Accessoires et pièces montés', accessoiresHtml(report.accessoires))}
${section('Prochaines échéances', echeancesHtml(report.echeances))}
${section('Documents du véhicule', documentsHtml(report.documents))}
<footer>Document généré par Mon garage le ${esc(dateFr(report.genere_le))}.</footer>
</body></html>`;
}

module.exports = { buildReportHtml, esc };