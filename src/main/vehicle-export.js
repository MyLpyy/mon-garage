'use strict';

const { app, BrowserWindow, dialog, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const attachments = require('./attachments');
const files = require('./files');
const { buildReport, toCsv } = require('./vehicle-report');
const { buildReportHtml } = require('./report-html');

const FOOTER =
    '<div style="width:100%;font-size:8px;text-align:center;color:#777;"><span class="pageNumber"></span> / <span class="totalPages"></span></div>';

function createUniqueFolder(parent, name) {
    for (let n = 1; n < 100; n += 1) {
        const candidate = path.join(parent, n === 1 ? name : `${name} (${n})`);
        try {
            fs.mkdirSync(candidate);
            return candidate;
        } catch (err) {
            if (err.code !== 'EEXIST') throw err;
        }
    }
    throw new Error("Impossible de créer le dossier d'export");
}

async function renderPdf(html, outPath) {
    const tmpFile = path.join(app.getPath('temp'), `mon-garage-${crypto.randomUUID()}.html`);
    fs.writeFileSync(tmpFile, html, 'utf8');
    const win = new BrowserWindow({
        show: false,
        webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, javascript: false, webSecurity: true }
    });
    try {
        win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
        win.webContents.on('will-navigate', (event) => event.preventDefault());
        await win.loadFile(tmpFile);
        const pdf = await win.webContents.printToPDF({
            pageSize: 'A4',
            printBackground: true,
            displayHeaderFooter: true,
            headerTemplate: '<span></span>',
            footerTemplate: FOOTER,
            margins: { top: 0.6, bottom: 0.7, left: 0.6, right: 0.6 }
        });
        fs.writeFileSync(outPath, pdf);
    } finally {
        if (!win.isDestroyed()) win.destroy();
        fs.rmSync(tmpFile, { force: true });
    }
}

function copyOne(cible, item) {
    const source = attachments.absolutePath(item.source);
    const dest = path.join(cible, ...item.cible.split('/'));
    if (!dest.startsWith(cible + path.sep)) throw new Error('chemin refusé');
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(source, dest, fs.constants.COPYFILE_EXCL);
}

async function exportVehicle(parentWindow, db, vehicleId) {
    const report = buildReport(db, vehicleId);

    const choix = await dialog.showOpenDialog(parentWindow, {
        title: "Choisir le dossier où créer l'export",
        properties: ['openDirectory', 'createDirectory']
    });
    if (choix.canceled || choix.filePaths.length === 0) return { canceled: true };

    const cible = createUniqueFolder(choix.filePaths[0], report.dossier);
    const avertissements = [];
    let copies = 0;

    try {
        fs.writeFileSync(path.join(cible, 'historique.csv'), `\uFEFF${toCsv(report.historique.entrees)}`, 'utf8');

        for (const item of report.fichiers) {
            try {
                copyOne(cible, item);
                copies += 1;
            } catch (err) {
                avertissements.push(`${item.cible} : ${err.code === 'ENOENT' ? 'fichier introuvable sur le disque' : err.message}`);
            }
        }

        const photo = report.vehicle.photo_path ? files.getThumbnail(report.vehicle.photo_path) : null;
        await renderPdf(buildReportHtml(report, photo), path.join(cible, 'rapport.pdf'));
    } catch (err) {
        fs.rmSync(cible, { recursive: true, force: true });
        throw err;
    }

    shell.showItemInFolder(path.join(cible, 'rapport.pdf'));
    return { canceled: false, dossier: cible, nb_fichiers: copies, avertissements };
}

module.exports = { exportVehicle, createUniqueFolder };