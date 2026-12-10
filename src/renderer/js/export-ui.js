'use strict';

(function () {
    async function exporterVehicule(vehicle, setMessage, bouton) {
        setMessage('');
        const libelle = bouton.textContent;
        bouton.disabled = true;
        bouton.textContent = 'Export en cours…';
        try {
            const res = await window.api.exporter.vehicle(vehicle.id);
            if (!res.ok) {
                setMessage(res.error);
                return;
            }
            if (res.data.canceled) return;
            const { dossier, nb_fichiers: nbFichiers, avertissements } = res.data;
            await MG.afficherInfo(
                'Export terminé',
                [
                    `Le dossier de revente a été créé dans :\n${dossier}`,
                    `${nbFichiers} fichier(s) copié(s), avec l'historique (CSV) et le rapport (PDF).`
                ],
                avertissements
            );
        } finally {
            bouton.disabled = false;
            bouton.textContent = libelle;
        }
    }

    MG.exporterVehicule = exporterVehicule;
})();