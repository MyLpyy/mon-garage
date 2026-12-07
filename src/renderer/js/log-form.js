'use strict';

(function () {
    const { h } = MG;
    const MAX_FILES = 20;

    function todayIso() {
        const d = new Date();
        const p = (n) => String(n).padStart(2, '0');
        return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
    }

    function field(label, control, extraClass) {
        return h(
            'label',
            { class: `champ ${extraClass || ''}`.trim() },
            h('span', { class: 'champ-label', text: label }),
            control
        );
    }

    MG.openLogForm = function openLogForm({ vehicle, log, suggestions, plan, preset }) {
        return new Promise((resolve) => {
            const dialog = document.getElementById('dialog-form');
            const editing = Boolean(log);
            const staged = [];
            const removed = new Set();
            const existing = editing ? log.attachments.slice() : [];
            let saved = null;

            const erreur = h('p', { class: 'erreur', role: 'alert', hidden: true });
            const showError = (message) => {
                erreur.textContent = message;
                erreur.hidden = false;
            };

            const date = h('input', { type: 'date', required: true });
            const km = h('input', { type: 'number', min: 0, max: 10000000, step: 1, required: true });
            const type = h('input', {
                type: 'text',
                maxlength: 80,
                list: 'types-entretien',
                required: true,
                placeholder: 'Ex. Vidange et filtre à huile'
            });
            const datalist = h(
                'datalist',
                { id: 'types-entretien' },
                (suggestions || []).map((s) => h('option', { value: s }))
            );
            const cout = h('input', { type: 'number', min: 0, step: '0.01' });
            const par = h(
                'select',
                {},
                h('option', { value: 'moi', text: 'Moi' }),
                h('option', { value: 'atelier', text: 'Atelier' })
            );
            const description = h('textarea', { maxlength: 2000 });
            const pieces = h('input', {
                type: 'text',
                maxlength: 1000,
                placeholder: 'Ex. Filtre HF153, huile 10W-40'
            });
            const notes = h('textarea', { maxlength: 2000 });

            date.value = editing ? log.date : todayIso();
            km.value = editing ? log.km : vehicle.km_actuel;
            type.value = editing ? log.type : '';
            if (plan) {
                type.value = plan.tache;
                type.readOnly = true;
            }
            cout.value = editing ? log.cout : '';
            par.value = editing ? log.realise_par : 'moi';
            description.value = editing && log.description ? log.description : '';
            pieces.value = editing && log.pieces_utilisees ? log.pieces_utilisees : '';
            notes.value = editing && log.notes ? log.notes : '';

            if (preset) {
                type.value = preset.type || '';
                description.value = preset.description || '';
                pieces.value = preset.pieces_utilisees || '';
                cout.value = preset.cout === null || preset.cout === undefined ? '' : preset.cout;
            }

            /* Pièces jointes */
            const filesBox = h('div', { class: 'fichiers' });
            const addButton = h('button', {
                type: 'button',
                class: 'btn btn-secondaire btn-petit',
                text: 'Ajouter des photos / PDF'
            });

            const totalFiles = () => existing.filter((a) => !removed.has(a.id)).length + staged.length;

            const fileRow = (nom, kind, onRemove) =>
                h(
                    'div',
                    { class: 'fichier' },
                    h('span', { class: 'badge', text: kind === 'pdf' ? 'PDF' : 'Photo' }),
                    h('span', { class: 'piece-nom', text: nom, title: nom }),
                    h('button', { type: 'button', class: 'btn btn-discret btn-petit', text: 'Retirer', onclick: onRemove })
                );

            const renderFiles = () => {
                const rows = [];
                for (const a of existing.filter((x) => !removed.has(x.id))) {
                    rows.push(
                        fileRow(a.nom_original, a.type, () => {
                            removed.add(a.id);
                            renderFiles();
                        })
                    );
                }
                for (const f of staged) {
                    rows.push(
                        fileRow(f.nom, f.type, async () => {
                            await window.api.attachments.discard([f.token]);
                            staged.splice(staged.indexOf(f), 1);
                            renderFiles();
                        })
                    );
                }
                filesBox.replaceChildren(...(rows.length ? rows : [h('p', { class: 'muted', text: 'Aucune pièce jointe.' })]));
                addButton.disabled = totalFiles() >= MAX_FILES;
            };

            addButton.addEventListener('click', async () => {
                erreur.hidden = true;
                const res = await window.api.attachments.stage();
                if (!res.ok) return showError(res.error);
                for (const f of res.data.files) staged.push(f);
                if (res.data.errors.length > 0) showError(res.data.errors.join(' · '));
                renderFiles();
            });

            /* Boutons */
            const submitButton = h('button', {
                type: 'submit',
                class: 'btn btn-primaire',
                text: editing ? 'Enregistrer' : 'Ajouter'
            });
            const cancelButton = h('button', {
                type: 'button',
                class: 'btn btn-secondaire',
                text: 'Annuler',
                onclick: () => dialog.close()
            });

            const form = h(
                'form',
                { class: 'formulaire', novalidate: true },
                h('h2', {
                    text: plan
                        ? 'Marquer comme fait'
                        : preset
                            ? "Ajouter le montage à l'historique"
                            : editing
                                ? "Modifier l'entretien"
                                : 'Ajouter un entretien'
                }),
                h('p', { class: 'muted', text: `${vehicle.marque} ${vehicle.modele}` }),
                erreur,
                h(
                    'div',
                    { class: 'grille-champs' },
                    field('Date', date),
                    field('Kilométrage (km)', km),
                    field('Type', type),
                    field('Coût (€)', cout),
                    field('Réalisé par', par)
                ),
                datalist,
                field('Description', description, 'pleine-largeur'),
                field('Pièces utilisées', pieces, 'pleine-largeur'),
                field('Notes', notes, 'pleine-largeur'),
                h('h3', { text: 'Pièces jointes (photos, PDF)' }),
                filesBox,
                h('div', {}, addButton),
                h('div', { class: 'actions' }, cancelButton, submitButton)
            );

            form.addEventListener('submit', async (event) => {
                event.preventDefault();
                erreur.hidden = true;

                const payload = {
                    date: date.value,
                    km: km.valueAsNumber,
                    type: type.value,
                    description: description.value,
                    pieces_utilisees: pieces.value,
                    cout: Number.isNaN(cout.valueAsNumber) ? 0 : cout.valueAsNumber,
                    realise_par: par.value,
                    notes: notes.value,
                    attachment_tokens: staged.map((f) => f.token),
                    remove_attachment_ids: [...removed]
                };

                submitButton.disabled = true;
                
                let res;
                if (editing) res = await window.api.logs.update(log.id, payload);
                else if (plan) res = await window.api.plans.markDone(plan.id, payload);
                else if (preset && preset.partId) res = await window.api.parts.addToHistory(preset.partId, payload);
                else res = await window.api.logs.create(vehicle.id, payload);

                submitButton.disabled = false;

                if (!res.ok) return showError(res.error);
                saved = res.data;
                dialog.close();
            });

            dialog.addEventListener(
                'close',
                async () => {
                    if (!saved && staged.length > 0) {
                        await window.api.attachments.discard(staged.map((f) => f.token));
                    }
                    dialog.replaceChildren();
                    resolve(saved);
                },
                { once: true }
            );

            renderFiles();
            dialog.replaceChildren(form);
            dialog.showModal();
            type.focus();
        });
    };
})();