'use strict';

(function () {
  const { h } = MG;

  function field(label, control, extraClass) {
    return h(
      'label',
      { class: `champ ${extraClass || ''}`.trim() },
      h('span', { class: 'champ-label', text: label }),
      control
    );
  }

  function selectFrom(options, value) {
    const select = h(
      'select',
      {},
      options.map((o) => h('option', { value: String(o.value), text: o.label }))
    );
    select.value = String(value);
    return select;
  }

  const numberOrNull = (input) => (Number.isNaN(input.valueAsNumber) ? null : input.valueAsNumber);

  function openForm({ titre, sousTitre, contenu, submitLabel, collect, save, focusElement }) {
    return new Promise((resolve) => {
      const dialog = document.getElementById('dialog-form');
      let saved = null;

      const erreur = h('p', { class: 'erreur', role: 'alert', hidden: true });
      const submit = h('button', { type: 'submit', class: 'btn btn-primaire', text: submitLabel });
      const cancel = h('button', {
        type: 'button',
        class: 'btn btn-secondaire',
        text: 'Annuler',
        onclick: () => dialog.close()
      });

      const form = h(
        'form',
        { class: 'formulaire', novalidate: true },
        h('h2', { text: titre }),
        sousTitre ? h('p', { class: 'muted', text: sousTitre }) : null,
        erreur,
        contenu,
        h('div', { class: 'actions' }, cancel, submit)
      );

      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        erreur.hidden = true;
        submit.disabled = true;
        const res = await save(collect());
        submit.disabled = false;
        if (!res.ok) {
          erreur.textContent = res.error;
          erreur.hidden = false;
          return;
        }
        saved = res.data;
        dialog.close();
      });

      dialog.addEventListener(
        'close',
        () => {
          dialog.replaceChildren();
          resolve(saved);
        },
        { once: true }
      );

      dialog.replaceChildren(form);
      dialog.showModal();
      if (focusElement) focusElement.focus();
    });
  }

  MG.openGoalForm = function openGoalForm({ vehicle, goal }) {
    const editing = Boolean(goal);
    const titre = h('input', { type: 'text', maxlength: 100, required: true, placeholder: 'Ex. Échappement complet' });
    const statut = selectFrom(MG.OBJECTIF_STATUTS, editing ? goal.statut : 'idee');
    const priorite = selectFrom(MG.PRIORITES, editing ? goal.priorite : 2);
    const budget = h('input', { type: 'number', min: 0, step: '0.01' });
    const notes = h('textarea', { maxlength: 2000 });

    titre.value = editing ? goal.titre : '';
    budget.value = editing && goal.budget !== null ? goal.budget : '';
    notes.value = editing && goal.notes ? goal.notes : '';

    return openForm({
      titre: editing ? "Modifier l'objectif" : 'Ajouter un objectif',
      sousTitre: `${vehicle.marque} ${vehicle.modele}`,
      submitLabel: editing ? 'Enregistrer' : 'Ajouter',
      focusElement: titre,
      contenu: [
        field('Titre', titre, 'pleine-largeur'),
        h(
          'div',
          { class: 'grille-champs' },
          field('Statut', statut),
          field('Priorité', priorite),
          field('Budget (€)', budget)
        ),
        field('Notes', notes, 'pleine-largeur')
      ],
      collect: () => ({
        titre: titre.value,
        statut: statut.value,
        priorite: Number.parseInt(priorite.value, 10),
        budget: numberOrNull(budget),
        notes: notes.value
      }),
      save: (payload) =>
        editing ? window.api.goals.update(goal.id, payload) : window.api.goals.create(vehicle.id, payload)
    });
  };

  MG.openPartForm = function openPartForm({ goal, part }) {
    const editing = Boolean(part);
    const nom = h('input', { type: 'text', maxlength: 100, required: true, placeholder: 'Ex. Silencieux' });
    const reference = h('input', { type: 'text', maxlength: 60 });
    const url = h('input', { type: 'text', maxlength: 2048, placeholder: 'https://…' });
    const prix = h('input', { type: 'number', min: 0, step: '0.01' });
    const boutique = h('input', { type: 'text', maxlength: 60 });
    const statut = selectFrom(MG.PIECE_STATUTS, editing ? part.statut : 'a_acheter');
    const notes = h('textarea', { maxlength: 1000 });

    nom.value = editing ? part.nom : '';
    reference.value = editing && part.reference ? part.reference : '';
    url.value = editing && part.url ? part.url : '';
    prix.value = editing && part.prix !== null ? part.prix : '';
    boutique.value = editing && part.boutique ? part.boutique : '';
    notes.value = editing && part.notes ? part.notes : '';

    return openForm({
      titre: editing ? 'Modifier la pièce' : 'Ajouter une pièce',
      sousTitre: goal.titre,
      submitLabel: editing ? 'Enregistrer' : 'Ajouter',
      focusElement: nom,
      contenu: [
        h('div', { class: 'grille-champs' }, field('Nom', nom), field('Référence', reference)),
        field('Lien (http ou https)', url, 'pleine-largeur'),
        h(
          'div',
          { class: 'grille-champs' },
          field('Prix (€)', prix),
          field('Boutique', boutique),
          field('Statut', statut)
        ),
        field('Notes', notes, 'pleine-largeur')
      ],
      collect: () => ({
        nom: nom.value,
        reference: reference.value,
        url: url.value,
        prix: numberOrNull(prix),
        boutique: boutique.value,
        statut: statut.value,
        notes: notes.value
      }),
      save: (payload) =>
        editing ? window.api.parts.update(part.id, payload) : window.api.parts.create(goal.id, payload)
    });
  };
})();