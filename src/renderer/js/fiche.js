'use strict';

(function () {
    const { h, formatKm, formatDate, formatEuro } = MG;
    const TYPE_LABEL = { moto: 'Moto', voiture: 'Voiture' };
    const TYPE_ICON = { moto: '🏍️', voiture: '🚗' };
    const PAR_LABEL = { moi: 'Fait par moi', atelier: 'Atelier' };
    const ONGLETS = [
        { id: 'resume', label: 'Résumé' },
        { id: 'historique', label: 'Historique' },
        { id: 'entretien', label: 'Suivi d\'entretien' },
        { id: 'objectifs', label: 'Objectifs et pièces' },
        { id: 'documents', label: 'Documents' }
    ];
    const ONGLETS_A_VENIR = [];

    let schema = null;
    let vehicle = null;
    let onglet = 'resume';
    let filters = defaultFilters();
    let messageEl = null;
    let timer = null;

    const vue = () => document.getElementById('vue-fiche');

    function defaultFilters() {
        return { q: '', type: '', realise_par: '', date_min: '', date_max: '', tri: 'recent' };
    }

    function hasFilters() {
        return Boolean(filters.q || filters.type || filters.realise_par || filters.date_min || filters.date_max);
    }

    function setMessage(text) {
        if (!messageEl) return;
        messageEl.textContent = text || '';
        messageEl.hidden = !text;
    }

    function specValue(def, value) {
        if (def.kind === 'enum') {
            const option = def.options.find((o) => o.value === value);
            return option ? option.label : String(value);
        }
        const base = typeof value === 'number' ? new Intl.NumberFormat('fr-FR').format(value) : String(value);
        return def.unit ? `${base} ${def.unit}` : base;
    }

    async function refreshVehicle() {
        const res = await window.api.vehicles.get(vehicle.id);
        if (res.ok && res.data) vehicle = res.data;
    }

    /* ---------- Rendu général ---------- */

    async function render() {
        messageEl = h('p', { class: 'message', role: 'alert', hidden: true });

        const entete = h(
            'header',
            { class: 'fiche-entete' },
            h('button', { type: 'button', class: 'btn btn-discret btn-petit', text: '← Garage', onclick: close }),
            h(
                'div',
                { class: 'fiche-titre' },
                h('p', { class: 'etiquette accent-texte', text: `${TYPE_LABEL[vehicle.type]} · ${vehicle.annee}` }),
                h('h1', { text: `${vehicle.marque} ${vehicle.modele}` })
            ),
            h('button', {
                type: 'button',
                class: 'btn btn-secondaire',
                text: 'Exporter',
                title: 'Créer un dossier de revente : historique CSV, rapport PDF et fichiers',
                onclick: (event) => MG.exporterVehicule(vehicle, setMessage, event.currentTarget)
            }),
            h('button', { type: 'button', class: 'btn btn-primaire', text: '+ Ajouter', onclick: openChoixAjout })
        );

        const tabs = h(
            'div',
            { class: 'onglets', role: 'tablist' },
            ONGLETS.map((t) =>
                h('button', {
                    type: 'button',
                    role: 'tab',
                    class: `onglet${t.id === onglet ? ' actif' : ''}`,
                    'aria-selected': String(t.id === onglet),
                    text: t.label,
                    onclick: () => {
                        onglet = t.id;
                        render();
                    }
                })
            ),
            ONGLETS_A_VENIR.map((label) =>
                h('button', {
                    type: 'button',
                    class: 'onglet',
                    disabled: true,
                    title: 'Disponible dans une prochaine étape',
                    text: label
                })
            )
        );

        const contenu = h('section', { class: 'onglet-contenu', role: 'tabpanel' });
        vue().replaceChildren(entete, messageEl, tabs, contenu);

        if (onglet === 'resume') await renderResume(contenu);
        else if (onglet === 'entretien') await renderPlans(contenu);
        else if (onglet === 'objectifs') await renderObjectifs(contenu);
        else if (onglet === 'documents') await MG.renderDocuments(contenu, vehicle, setMessage);
        else await renderHistorique(contenu);
    }

    /* ---------- Onglet Résumé ---------- */

    async function renderResume(container) {
        const res = await window.api.logs.summary(vehicle.id);
        if (!res.ok) {
            setMessage(res.error);
            return;
        }
        const summary = res.data;

        const tuile = (label, valeur, detail, petit) =>
            h(
                'article',
                { class: 'stat' },
                h('p', { class: 'etiquette', text: label }),
                h(
                    'p',
                    { class: 'stat-valeur' },
                    h('span', { class: petit ? 'petit' : '', text: valeur }),
                    detail ? h('small', { text: detail }) : null
                )
            );

        const tuiles = h(
            'section',
            { class: 'stats' },
            tuile('Kilométrage', formatKm(vehicle.km_actuel), null, true),
            tuile('Entretiens', String(summary.nb), 'enregistrés', false),
            tuile('Coût total', formatEuro(summary.cout_total), null, true),
            tuile(
                'Dernier entretien',
                summary.dernier ? formatDate(summary.dernier.date) : '—',
                summary.dernier ? summary.dernier.type : null,
                true
            )
        );

        const photo = h(
            'div',
            { class: 'bloc resume-photo' },
            vehicle.thumbnail
                ? h('img', { src: vehicle.thumbnail, alt: `${vehicle.marque} ${vehicle.modele}` })
                : h('span', { 'aria-hidden': 'true', text: TYPE_ICON[vehicle.type] })
        );

        const defs = schema[vehicle.type].filter((d) => vehicle.specs[d.key] !== undefined);
        const specs = defs.length
            ? h(
                'dl',
                { class: 'specs' },
                defs.flatMap((d) => [h('dt', { text: d.label }), h('dd', { text: specValue(d, vehicle.specs[d.key]) })])
            )
            : h('p', { class: 'muted', text: 'Aucune caractéristique renseignée.' });

        const caracteristiques = h(
            'div',
            { class: 'bloc' },
            h(
                'div',
                { class: 'bloc-entete' },
                h('p', { class: 'etiquette', text: 'Caractéristiques' }),
                h('button', {
                    type: 'button',
                    class: 'btn btn-contour btn-petit',
                    text: 'Modifier le véhicule',
                    onclick: editVehicle
                })
            ),
            specs
        );

        const blocs = [tuiles, h('div', { class: 'resume-grille' }, photo, caracteristiques)];
        if (vehicle.notes) {
            blocs.push(
                h(
                    'div',
                    { class: 'bloc' },
                    h('p', { class: 'etiquette', text: 'Notes' }),
                    h('p', { class: 'notes-texte', text: vehicle.notes })
                )
            );
        }
        container.replaceChildren(...blocs);
    }

    async function editVehicle() {
        setMessage('');
        const saved = await MG.openVehicleForm({ vehicle, schema });
        if (saved) {
            vehicle = saved;
            await render();
        }
    }

    /* ---------- Onglet Historique ---------- */

    function logEntry(log) {
        const pieces = log.attachments.map((a) =>
            h(
                'button',
                {
                    type: 'button',
                    class: 'piece',
                    title: `Ouvrir ${a.nom_original}`,
                    onclick: async () => {
                        const res = await window.api.attachments.open(a.id);
                        if (!res.ok) setMessage(res.error);
                    }
                },
                a.thumbnail
                    ? h('img', { src: a.thumbnail, alt: '' })
                    : h('span', { class: 'piece-icone', text: a.type === 'pdf' ? 'PDF' : 'IMG' }),
                h('span', { class: 'piece-nom', text: a.nom_original })
            )
        );

        const meta = [];
        if (log.pieces_utilisees) meta.push(h('dt', { text: 'Pièces' }), h('dd', { text: log.pieces_utilisees }));
        if (log.notes) meta.push(h('dt', { text: 'Notes' }), h('dd', { text: log.notes }));

        return h(
            'article',
            { class: 'entree' },
            h(
                'div',
                {},
                h('p', { class: 'entree-jour', text: formatDate(log.date) }),
                h('p', { class: 'etiquette', text: formatKm(log.km) })
            ),
            h(
                'div',
                { class: 'entree-corps' },
                h('h3', { text: log.type }),
                log.description ? h('p', { class: 'muted notes-texte', text: log.description }) : null,
                meta.length ? h('dl', { class: 'carte-meta' }, meta) : null,
                pieces.length ? h('div', { class: 'pieces-jointes' }, pieces) : null
            ),
            h(
                'div',
                { class: 'entree-cote' },
                h('p', { class: 'entree-cout', text: formatEuro(log.cout) }),
                h('span', { class: 'badge', text: PAR_LABEL[log.realise_par] }),
                log.plan_id ? h('span', { class: 'badge badge-suivi', text: 'Suivi', title: "Rattaché à une tâche du suivi d'entretien" }) : null,
                h(
                    'div',
                    { class: 'actions-ligne' },
                    h('button', {
                        type: 'button',
                        class: 'btn btn-contour btn-petit',
                        text: 'Modifier',
                        onclick: () => openLogForm(log)
                    }),
                    h('button', {
                        type: 'button',
                        class: 'btn btn-discret btn-petit',
                        text: 'Supprimer',
                        onclick: () => removeLog(log)
                    })
                )
            )
        );
    }

    async function renderHistorique(container) {
        const typesRes = await window.api.logs.types(vehicle.id);
        const utilises = typesRes.ok ? typesRes.data.utilises : [];

        const control = (label, element) =>
            h('label', { class: 'champ' }, h('span', { class: 'champ-label', text: label }), element);

        const q = h('input', { type: 'search', maxlength: 100, placeholder: 'Rechercher…' });
        const type = h(
            'select',
            {},
            h('option', { value: '', text: 'Tous les types' }),
            utilises.map((t) => h('option', { value: t, text: t }))
        );
        const par = h(
            'select',
            {},
            h('option', { value: '', text: 'Tous' }),
            h('option', { value: 'moi', text: 'Fait par moi' }),
            h('option', { value: 'atelier', text: 'Atelier' })
        );
        const dmin = h('input', { type: 'date' });
        const dmax = h('input', { type: 'date' });
        const tri = h(
            'select',
            {},
            h('option', { value: 'recent', text: "Plus récents d'abord" }),
            h('option', { value: 'ancien', text: "Plus anciens d'abord" })
        );
        q.value = filters.q;
        type.value = filters.type;
        par.value = filters.realise_par;
        dmin.value = filters.date_min;
        dmax.value = filters.date_max;
        tri.value = filters.tri;

        const reset = h('button', {
            type: 'button',
            class: 'btn btn-secondaire btn-petit',
            text: 'Réinitialiser',
            onclick: () => {
                filters = defaultFilters();
                render();
            }
        });

        const bilan = h('p', { class: 'etiquette bilan' });
        const liste = h('div', { class: 'liste-entrees' });

        async function charger() {
            const res = await window.api.logs.list(vehicle.id, filters);
            if (!res.ok) {
                setMessage(res.error);
                return;
            }
            setMessage('');
            const logs = res.data;
            const total = Math.round(logs.reduce((sum, l) => sum + l.cout, 0) * 100) / 100;
            bilan.textContent = `${logs.length} entretien${logs.length > 1 ? 's' : ''} · ${formatEuro(total)}${hasFilters() ? ' (filtré)' : ''
                }`;
            if (logs.length === 0) {
                liste.replaceChildren(
                    h('p', {
                        class: 'vide',
                        text: hasFilters()
                            ? 'Aucun entretien ne correspond à ces filtres.'
                            : 'Aucun entretien enregistré. Ajoute le premier avec « + Ajouter ».'
                    })
                );
            } else {
                liste.replaceChildren(...logs.map(logEntry));
            }
        }

        q.addEventListener('input', () => {
            filters.q = q.value;
            clearTimeout(timer);
            timer = setTimeout(charger, 250);
        });
        const onChange = (key, element) =>
            element.addEventListener('change', () => {
                filters[key] = element.value;
                charger();
            });
        onChange('type', type);
        onChange('realise_par', par);
        onChange('date_min', dmin);
        onChange('date_max', dmax);
        onChange('tri', tri);

        container.replaceChildren(
            h(
                'div',
                { class: 'filtres' },
                control('Recherche', q),
                control('Type', type),
                control('Réalisé par', par),
                control('Du', dmin),
                control('Au', dmax),
                control('Tri', tri),
                reset
            ),
            bilan,
            liste
        );
        await charger();
    }

    async function openLogForm(log) {
        setMessage('');
        const types = await window.api.logs.types(vehicle.id);
        const saved = await MG.openLogForm({
            vehicle,
            log,
            suggestions: types.ok ? types.data.suggestions : []
        });
        if (!saved) return;
        onglet = 'historique';
        await refreshVehicle();
        await render();
        if (saved.avertissement) setMessage(saved.avertissement);
    }

    async function removeLog(log) {
        setMessage('');
        const confirmed = await MG.confirmDialog({
            titre: 'Supprimer cet entretien ?',
            message: `« ${log.type} » du ${formatDate(log.date)} et ses pièces jointes seront supprimés définitivement.`,
            action: 'Supprimer'
        });
        if (!confirmed) return;
        const res = await window.api.logs.remove(log.id);
        if (!res.ok) {
            setMessage(res.error);
            return;
        }
        await refreshVehicle();
        await render();
    }

    /* ---------- Onglet Entretien prévu ---------- */

    function intervalleTexte(plan) {
        const parts = [];
        if (plan.intervalle_km) parts.push(`${MG.formatNombre(plan.intervalle_km)} km`);
        if (plan.intervalle_mois) parts.push(`${plan.intervalle_mois} mois`);
        return `Tous les ${parts.join(' ou ')}`;
    }

    function dernierTexte(plan) {
        if (!plan.derniere_date) return 'Non suivi : aucun entretien rattaché';
        return `Dernier entretien : ${formatDate(plan.derniere_date)} · ${formatKm(plan.dernier_km)}`;
    }

    function planCard(plan) {
        const e = plan.echeance;
        const lignes = [];
        if (e.reste_km !== null) {
            lignes.push(
                h('p', {
                    class: `echeance-ligne${e.critere === 'km' ? ' retenu' : ''}`,
                    text: `Km : échéance à ${MG.formatNombre(e.echeance_km)} km · ${MG.resteKm(e.reste_km)}`
                })
            );
        }
        if (e.reste_jours !== null) {
            lignes.push(
                h('p', {
                    class: `echeance-ligne${e.critere === 'temps' ? ' retenu' : ''}`,
                    text: `Date : échéance le ${formatDate(e.echeance_date)} · ${MG.resteJours(e.reste_jours)}`
                })
            );
        }
        if (lignes.length === 0) {
            lignes.push(
                h('p', {
                    class: 'echeance-ligne',
                    text: e.erreur
                        ? `Données invalides : ${e.erreur}`
                        : 'Aucun entretien rattaché : utilise « Marquer comme fait » pour activer le suivi.'
                })
            );
        }

        return h(
            'article',
            { class: 'plan', 'data-statut': e.statut },
            h(
                'div',
                {},
                h('h3', { text: plan.tache }),
                h('p', { class: 'muted', text: intervalleTexte(plan) }),
                h('p', { class: 'muted', text: dernierTexte(plan) }),
                lignes
            ),
            h(
                'div',
                { class: 'plan-cote' },
                h('span', { class: `badge ${MG.STATUT_CLASSE[e.statut]}`.trim(), text: MG.STATUT_LABEL[e.statut] }),
                h(
                    'div',
                    { class: 'actions-ligne' },
                    h('button', {
                        type: 'button',
                        class: 'btn btn-primaire btn-petit',
                        text: 'Marquer comme fait',
                        onclick: () => markDone(plan)
                    }),
                    h('button', {
                        type: 'button',
                        class: 'btn btn-contour btn-petit',
                        text: 'Modifier',
                        onclick: () => openPlanForm(plan)
                    }),
                    h('button', {
                        type: 'button',
                        class: 'btn btn-discret btn-petit',
                        text: 'Supprimer',
                        onclick: () => removePlan(plan)
                    })
                )
            )
        );
    }

    async function renderPlans(container) {
        const res = await window.api.plans.list(vehicle.id);
        if (!res.ok) {
            setMessage(res.error);
            return;
        }
        const plans = res.data;
        const aSaisir = plans.some((p) => p.echeance.statut === 'inconnu');

        container.replaceChildren(
            h(
                'div',
                { class: 'bloc-entete' },
                h('p', { class: 'etiquette', text: `${plans.length} tâche${plans.length > 1 ? 's' : ''} d'entretien` }),
                h('button', {
                    type: 'button',
                    class: 'btn btn-contour btn-petit',
                    text: '+ Ajouter une tâche',
                    onclick: () => openPlanForm(null)
                })
            ),
            aSaisir
                ? h('p', {
                    class: 'aide',
                    text: "Pour activer le suivi d'une tâche, utilise « Marquer comme fait » (avec une date passée pour un entretien déjà réalisé)."
                })
                : null,
            h(
                'div',
                { class: 'liste-entrees' },
                plans.length ? plans.map(planCard) : h('p', { class: 'vide', text: 'Aucune tâche prévue.' })
            )
        );
    }
    function openChoixAjout() {
        setMessage('');
        const dialog = document.getElementById('dialog-confirm');
        let choix = null;

        const option = (titre, detail, valeur) =>
            h(
                'button',
                {
                    type: 'button',
                    class: 'choix-ajout',
                    onclick: () => {
                        choix = valeur;
                        dialog.close();
                    }
                },
                h('span', { class: 'choix-titre', text: titre }),
                h('span', { class: 'muted', text: detail })
            );

        dialog.replaceChildren(
            h(
                'div',
                { class: 'formulaire' },
                h('h2', { text: 'Ajouter' }),
                option("Suivi d'entretien", 'Choisir une tâche à marquer comme faite', 'suivi'),
                option('Tâche spéciale', "Entretien libre ajouté à l'historique", 'special'),
                h(
                    'div',
                    { class: 'actions' },
                    h('button', { type: 'button', class: 'btn btn-secondaire', text: 'Annuler', onclick: () => dialog.close() })
                )
            )
        );

        dialog.addEventListener(
            'close',
            async () => {
                dialog.replaceChildren();
                if (choix === 'suivi') {
                    onglet = 'entretien';
                    await render();
                } else if (choix === 'special') {
                    await openLogForm(null);
                }
            },
            { once: true }
        );
        dialog.showModal();
    }

    async function openPlanForm(plan) {
        setMessage('');
        const saved = await MG.openPlanForm({ vehicle, plan });
        if (saved) await render();
    }

    async function markDone(plan) {
        setMessage('');
        const saved = await MG.openLogForm({ vehicle, log: null, suggestions: [], plan });
        if (!saved) return;
        await refreshVehicle();
        await render();
        if (saved.avertissement) setMessage(saved.avertissement);
    }

    async function removePlan(plan) {
        setMessage('');
        const confirmed = await MG.confirmDialog({
            titre: 'Supprimer cette tâche ?',
            message: `« ${plan.tache} » sera retirée du suivi d'entretien. Les entrées rattachées restent dans l'historique.`,
            action: 'Supprimer'
        });
        if (!confirmed) return;
        const res = await window.api.plans.remove(plan.id);
        if (!res.ok) {
            setMessage(res.error);
            return;
        }
        await render();
    }

    /* ---------- Onglet Objectifs et pièces ---------- */

    async function openLink(url) {
        const res = await window.api.openExternal(url);
        if (!res.ok) setMessage(res.error);
    }

    async function openPartToHistory(goal, part) {
        setMessage('');
        const pieces = part.reference ? `${part.nom} (réf. ${part.reference})` : part.nom;
        const saved = await MG.openLogForm({
            vehicle,
            log: null,
            suggestions: [goal.titre],
            preset: {
                partId: part.id,
                type: goal.titre.slice(0, 80),
                description: `Montage : ${part.nom}`,
                pieces_utilisees: pieces,
                cout: part.prix
            }
        });
        if (!saved) return;
        await refreshVehicle();
        await render();
        if (saved.avertissement) setMessage(saved.avertissement);
    }

    function partRow(part, goal) {
        const details = [part.reference ? `Réf. ${part.reference}` : null, part.boutique || null]
            .filter(Boolean)
            .join(' · ');

        const lien = part.url
            ? h('a', {
                href: part.url,
                class: 'lien',
                title: part.url,
                rel: 'noopener noreferrer',
                onclick: (event) => {
                    event.preventDefault();
                    openLink(part.url);
                },
                text: `↗ ${MG.hoteDe(part.url)}`
            })
            : null;

        let historique = null;
        if (part.log_id) {
            historique = h('p', { class: 'etiquette accent-texte', text: `Historique · ${formatDate(part.log_date)}` });
        } else if (part.statut === 'monte') {
            historique = h('button', {
                type: 'button',
                class: 'btn btn-primaire btn-petit',
                text: "Ajouter à l'historique",
                onclick: () => openPartToHistory(goal, part)
            });
        }

        return h(
            'div',
            { class: 'piece-ligne' },
            h(
                'div',
                { class: 'piece-infos' },
                h('p', { class: 'piece-titre', text: part.nom }),
                details ? h('p', { class: 'muted', text: details }) : null,
                part.notes ? h('p', { class: 'muted notes-texte', text: part.notes }) : null
            ),
            h('p', { class: 'piece-prix', text: part.prix === null ? '—' : formatEuro(part.prix) }),
            h(
                'div',
                { class: 'piece-etat' },
                h('span', {
                    class: `badge badge-st-${part.statut}`,
                    text: MG.libelle(MG.PIECE_STATUTS, part.statut)
                }),
                lien,
                historique
            ),
            h(
                'div',
                { class: 'actions-ligne' },
                h('button', {
                    type: 'button',
                    class: 'btn btn-contour btn-petit',
                    text: 'Modifier',
                    onclick: () => openPartForm(null, part)
                }),
                h('button', {
                    type: 'button',
                    class: 'btn btn-discret btn-petit',
                    text: 'Supprimer',
                    onclick: () => removePart(part)
                })
            )
        );
    }

    function goalCard(goal) {
        const budget = [goal.budget !== null ? `Budget ${formatEuro(goal.budget)}` : 'Sans budget'];
        budget.push(`Pièces ${formatEuro(goal.pieces_total)}`);
        if (goal.budget !== null) {
            budget.push(
                goal.reste_budget >= 0
                    ? `Reste ${formatEuro(goal.reste_budget)}`
                    : `Dépassement ${formatEuro(-goal.reste_budget)}`
            );
        }

        return h(
            'article',
            { class: 'objectif', 'data-priorite': String(goal.priorite), 'data-statut': goal.statut },
            h(
                'div',
                { class: 'objectif-entete' },
                h(
                    'div',
                    {},
                    h('h3', { text: goal.titre }),
                    h(
                        'div',
                        { class: 'badges' },
                        h('span', {
                            class: `badge badge-st-${goal.statut}`,
                            text: MG.libelle(MG.OBJECTIF_STATUTS, goal.statut)
                        }),
                        h('span', {
                            class: 'badge',
                            text: `Priorité ${MG.libelle(MG.PRIORITES, goal.priorite).toLowerCase()}`
                        })
                    ),
                    h('p', { class: `budget-ligne${goal.depasse ? ' depasse' : ''}`, text: budget.join(' · ') }),
                    goal.notes ? h('p', { class: 'muted notes-texte', text: goal.notes }) : null
                )
            ),
            goal.pieces.length
                ? h('div', { class: 'pieces-liste' }, goal.pieces.map((p) => partRow(p, goal)))
                : h('p', { class: 'muted objectif-vide', text: 'Aucune pièce pour cet objectif.' }),
            h(
                'div',
                { class: 'objectif-pied' },
                h('button', {
                    type: 'button',
                    class: 'btn btn-primaire btn-petit',
                    text: '+ Pièce',
                    onclick: () => openPartForm(goal, null)
                }),
                h('button', {
                    type: 'button',
                    class: 'btn btn-contour btn-petit',
                    text: "Modifier l'objectif",
                    onclick: () => openGoalForm(goal)
                }),
                h('button', {
                    type: 'button',
                    class: 'btn btn-discret btn-petit',
                    text: "Supprimer l'objectif",
                    onclick: () => removeGoal(goal)
                })
            )
        );
    }

    async function renderObjectifs(container) {
        const res = await window.api.goals.list(vehicle.id);
        if (!res.ok) {
            setMessage(res.error);
            return;
        }
        const { goals, totaux } = res.data;

        const tuile = (label, valeur, detail) =>
            h(
                'article',
                { class: 'stat' },
                h('p', { class: 'etiquette', text: label }),
                h(
                    'p',
                    { class: 'stat-valeur' },
                    h('span', { class: 'petit', text: valeur }),
                    detail ? h('small', { text: detail }) : null
                )
            );

        container.replaceChildren(
            h(
                'section',
                { class: 'stats' },
                tuile('Budget total', formatEuro(totaux.budget_total), `${totaux.nb_objectifs} objectif${totaux.nb_objectifs > 1 ? 's' : ''}`),
                tuile('Pièces chiffrées', formatEuro(totaux.pieces_total)),
                tuile('À acheter', formatEuro(totaux.a_acheter_total)),
                tuile('Dépassements', String(totaux.depasse), totaux.depasse > 0 ? 'budget dépassé' : 'aucun')
            ),
            h(
                'div',
                { class: 'bloc-entete' },
                h('p', { class: 'etiquette', text: 'Objectifs' }),
                h('button', {
                    type: 'button',
                    class: 'btn btn-contour btn-petit',
                    text: '+ Ajouter un objectif',
                    onclick: () => openGoalForm(null)
                })
            ),
            h(
                'div',
                { class: 'liste-entrees' },
                goals.length
                    ? goals.map(goalCard)
                    : h('p', { class: 'vide', text: 'Aucun objectif. Ajoute une idée de modification ou de pièce à acheter.' })
            )
        );
    }

    async function openGoalForm(goal) {
        setMessage('');
        const saved = await MG.openGoalForm({ vehicle, goal });
        if (saved) await render();
    }

    async function openPartForm(goal, part) {
        setMessage('');
        let parent = goal;
        if (!parent && part) {
            const res = await window.api.goals.list(vehicle.id);
            if (res.ok) parent = res.data.goals.find((g) => g.id === part.goal_id);
        }
        if (!parent) {
            setMessage('Objectif introuvable');
            return;
        }
        const saved = await MG.openPartForm({ goal: parent, part });
        if (saved) await render();
    }

    async function removeGoal(goal) {
        setMessage('');
        const n = goal.pieces.length;
        const confirmed = await MG.confirmDialog({
            titre: "Supprimer cet objectif ?",
            message: `« ${goal.titre} »${n ? ` et ${n} pièce${n > 1 ? 's' : ''}` : ''} seront supprimés définitivement.`,
            action: 'Supprimer'
        });
        if (!confirmed) return;
        const res = await window.api.goals.remove(goal.id);
        if (!res.ok) {
            setMessage(res.error);
            return;
        }
        await render();
    }

    async function removePart(part) {
        setMessage('');
        const confirmed = await MG.confirmDialog({
            titre: 'Supprimer cette pièce ?',
            message: `« ${part.nom} » sera supprimée définitivement.`,
            action: 'Supprimer'
        });
        if (!confirmed) return;
        const res = await window.api.parts.remove(part.id);
        if (!res.ok) {
            setMessage(res.error);
            return;
        }
        await render();
    }

    /* ---------- Ouverture et fermeture ---------- */

    async function open(id, tab) {
        const res = await window.api.vehicles.get(id);
        if (!res.ok || !res.data) {
            MG.garage.showMessage(res.error || 'Véhicule introuvable');
            return;
        }
        vehicle = res.data;
        onglet = tab || 'resume';
        filters = defaultFilters();
        document.getElementById('vue-garage').hidden = true;
        vue().hidden = false;
        await render();
    }

    async function close() {
        vue().hidden = true;
        vue().replaceChildren();
        document.getElementById('vue-garage').hidden = false;
        vehicle = null;
        await MG.garage.refresh();
    }

    MG.fiche = {
        init(specSchema) {
            schema = specSchema;
        },
        open,
        close,
        isOpen: () => !vue().hidden
    };
})();