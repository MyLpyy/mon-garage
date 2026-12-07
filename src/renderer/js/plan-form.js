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

  const numberOrNull = (input) => (Number.isNaN(input.valueAsNumber) ? null : input.valueAsNumber);

  MG.openPlanForm = function openPlanForm({ vehicle, plan }) {
    return new Promise((resolve) => {
      const dialog = document.getElementById('dialog-form');
      const editing = Boolean(plan);
      let saved = null;

      const erreur = h('p', { class: 'erreur', role: 'alert', hidden: true });
      const showError = (message) => {
        erreur.textContent = message;
        erreur.hidden = false;
      };

      const tache = h('input', { type: 'text', maxlength: 80, required: true, placeholder: 'Ex. Vidange et filtre à huile' });
      const intervalleKm = h('input', { type: 'number', min: 1, max: 1000000, step: 1 });
      const intervalleMois = h('input', { type: 'number', min: 1, max: 600, step: 1 });
      const derniereDate = h('input', { type: 'date' });
      const dernierKm = h('input', { type: 'number', min: 0, max: 10000000, step: 1 });

      tache.value = editing ? plan.tache : '';
      intervalleKm.value = editing && plan.intervalle_km !== null ? plan.intervalle_km : '';
      intervalleMois.value = editing && plan.intervalle_mois !== null ? plan.intervalle_mois : '';
      derniereDate.value = editing && plan.derniere_date ? plan.derniere_date : '';
      dernierKm.value = editing && plan.dernier_km !== null ? plan.dernier_km : '';

      const submitButton = h('button', { type: 'submit', class: 'btn btn-primaire', text: editing ? 'Enregistrer' : 'Ajouter' });
      const cancelButton = h('button', {
        type: 'button',
        class: 'btn btn-secondaire',
        text: 'Annuler',
        onclick: () => dialog.close()
      });

      const form = h(
        'form',
        { class: 'formulaire', novalidate: true },
        h('h2', { text: editing ? "Modifier l'entretien prévu" : 'Ajouter un entretien prévu' }),
        h('p', { class: 'muted', text: `${vehicle.marque} ${vehicle.modele}` }),
        erreur,
        field('Tâche', tache, 'pleine-largeur'),
        h('h3', { text: 'Intervalle (au moins un des deux)' }),
        h('div', { class: 'grille-champs' }, field('Tous les (km)', intervalleKm), field('Tous les (mois)', intervalleMois)),
        h('h3', { text: 'Dernier entretien' }),
        h('div', { class: 'grille-champs' }, field('Date', derniereDate), field('Kilométrage (km)', dernierKm)),
        h('p', { class: 'muted', text: "L'échéance arrive dès que l'un des deux intervalles est atteint." }),
        h('div', { class: 'actions' }, cancelButton, submitButton)
      );

      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        erreur.hidden = true;

        const payload = {
          tache: tache.value,
          intervalle_km: numberOrNull(intervalleKm),
          intervalle_mois: numberOrNull(intervalleMois),
          derniere_date: derniereDate.value || null,
          dernier_km: numberOrNull(dernierKm)
        };

        submitButton.disabled = true;
        const res = editing
          ? await window.api.plans.update(plan.id, payload)
          : await window.api.plans.create(vehicle.id, payload);
        submitButton.disabled = false;

        if (!res.ok) return showError(res.error);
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
      tache.focus();
    });
  };
})();