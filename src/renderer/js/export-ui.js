'use strict';

(function () {
    const { h } = MG;

    function afficherInfo(titre, paragraphes, avertissements) {
        return new Promise((resolve) => {
            const dialog = document.getElementById('dialog-confirm');
            dialog.replaceChildren(
                h(
                    'div',
                    { class: 'formulaire' },
                    h('h2', { text: titre }),
                    paragraphes.map((texte) => h('p', { class: 'notes-texte', text: texte })),
                    avertissements.length > 0
                        ? h(
                            'div',
                            {},
                            h('p', { text: "Certains fichiers n'ont pas pu être copiés :" }),
                            h('ul', { class: 'export-avertissements' }, avertissements.map((a) => h('li', { text: a })))
                        )
                        : null,
                    h(
                        'div',
                        { class: 'actions' },
                        h('button', { type: 'button', class: 'btn btn-primaire', text: 'OK', onclick: () => dialog.close() })
                    )
                )
            );
            dialog.addEventListener('close', () => resolve(), { once: true });
            dialog.showModal();
        });
    }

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
            await afficherInfo(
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
    MG.afficherInfo = afficherInfo;
})();