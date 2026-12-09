'use strict';

(function () {
    const { h, formatDate } = MG;

    function jour(createdAt) {
        return formatDate(String(createdAt || '').slice(0, 10));
    }

    function apercu(item) {
        return item.thumbnail
            ? h('img', { src: item.thumbnail, alt: '' })
            : h('span', { class: 'piece-icone', text: item.type === 'pdf' ? 'PDF' : 'IMG' });
    }

    function groupesParEntree(liste) {
        const groupes = [];
        for (const item of liste) {
            let groupe = groupes[groupes.length - 1];
            if (!groupe || groupe.log_id !== item.log_id) {
                groupe = { log_id: item.log_id, date: item.log_date, type: item.log_type, items: [] };
                groupes.push(groupe);
            }
            groupe.items.push(item);
        }
        return groupes;
    }

    async function renderDocuments(container, vehicle, setMessage) {
        async function ouvrir(item) {
            const res = await window.api.attachments.open(item.id);
            if (!res.ok) setMessage(res.error);
        }

        async function ajouter(bouton) {
            bouton.disabled = true;
            try {
                const res = await window.api.documents.add(vehicle.id);
                if (!res.ok) {
                    setMessage(res.error);
                    return;
                }
                const { canceled, ajoutes, errors } = res.data;
                if (canceled) return;
                setMessage(errors.length ? `${ajoutes} document(s) ajouté(s). Refusé(s) : ${errors.join(' ; ')}` : '');
                await charger();
            } finally {
                bouton.disabled = false;
            }
        }

        async function supprimer(item) {
            setMessage('');
            const confirme = await MG.confirmDialog({
                titre: 'Supprimer ce document ?',
                message: `« ${item.nom_original} » sera supprimé définitivement de l'ordinateur.`,
                action: 'Supprimer'
            });
            if (!confirme) return;
            const res = await window.api.documents.remove(item.id);
            if (!res.ok) setMessage(res.error);
            else if (!res.data) setMessage('Document introuvable.');
            await charger();
        }

        function ligneDocument(item) {
            return h(
                'div',
                { class: 'fichier' },
                apercu(item),
                h('span', { class: 'piece-nom', title: item.nom_original, text: item.nom_original }),
                h('span', { class: 'etiquette', text: jour(item.created_at) }),
                h('button', { type: 'button', class: 'btn btn-petit', text: 'Ouvrir', onclick: () => ouvrir(item) }),
                h('button', { type: 'button', class: 'btn btn-petit btn-discret', text: 'Supprimer', onclick: () => supprimer(item) })
            );
        }

        function pieceEntretien(item) {
            return h(
                'button',
                { type: 'button', class: 'piece', title: `Ouvrir ${item.nom_original}`, onclick: () => ouvrir(item) },
                apercu(item),
                h('span', { class: 'piece-nom', text: item.nom_original })
            );
        }

        async function charger() {
            const res = await window.api.documents.list(vehicle.id);
            if (!res.ok) {
                setMessage(res.error);
                return;
            }
            const { documents, entretiens } = res.data;

            const boutonAjout = h('button', { type: 'button', class: 'btn btn-primaire btn-petit', text: '+ Ajouter des documents' });
            boutonAjout.addEventListener('click', () => ajouter(boutonAjout));

            const blocDocuments = h(
                'div',
                { class: 'bloc' },
                h(
                    'div',
                    { class: 'bloc-entete' },
                    h('p', { class: 'etiquette', text: `Documents du véhicule · ${documents.length}` }),
                    boutonAjout
                ),
                documents.length === 0
                    ? h('p', { class: 'aide documents-liste', text: 'Aucun document. Ajoute une facture, le manuel ou des photos (jpg, png, webp, pdf).' })
                    : h('div', { class: 'fichiers documents-liste' }, documents.map(ligneDocument))
            );

            const blocEntretiens = h(
                'div',
                { class: 'bloc' },
                h('p', { class: 'etiquette', text: `Pièces des entretiens · ${entretiens.length}` }),
                entretiens.length === 0
                    ? h('p', { class: 'aide documents-liste', text: "Aucune pièce jointe dans l'historique. Elles se gèrent depuis chaque entrée d'entretien." })
                    : h(
                          'div',
                          { class: 'documents-groupes' },
                          groupesParEntree(entretiens).map((groupe) =>
                              h(
                                  'div',
                                  { class: 'documents-groupe' },
                                  h('p', { class: 'documents-groupe-titre', text: `${formatDate(groupe.date)} · ${groupe.type}` }),
                                  h('div', { class: 'pieces-jointes' }, groupe.items.map(pieceEntretien))
                              )
                          )
                      )
            );

            container.replaceChildren(blocDocuments, blocEntretiens);
        }

        await charger();
    }

    MG.renderDocuments = renderDocuments;
})();