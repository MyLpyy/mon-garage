'use strict';

(function () {
  const { h, formatKm, formatDate } = MG;
  const TYPE_LABEL = { moto: 'Moto', voiture: 'Voiture' };
  const TYPE_ICON = { moto: '🏍️', voiture: '🚗' };
  const NB_CRANS = 12;
  let schema = null;

  function showMessage(text) {
    const box = document.getElementById('message');
    box.textContent = text || '';
    box.hidden = !text;
  }

  function confirmDialog({ titre, message, action }) {
    return new Promise((resolve) => {
      const dialog = document.getElementById('dialog-confirm');
      let result = false;
      const button = (text, cssClass, value) =>
        h('button', {
          type: 'button',
          class: `btn ${cssClass}`,
          text,
          onclick: () => {
            result = value;
            dialog.close();
          }
        });

      dialog.replaceChildren(
        h(
          'div',
          { class: 'formulaire' },
          h('h2', { text: titre }),
          h('p', { text: message }),
          h('div', { class: 'actions' }, button('Annuler', 'btn-secondaire', false), button(action, 'btn-danger', true))
        )
      );
      dialog.addEventListener(
        'close',
        () => {
          dialog.replaceChildren();
          resolve(result);
        },
        { once: true }
      );
      dialog.showModal();
    });
  }

  function donnee(label, value) {
    return h('div', {}, h('p', { class: 'etiquette', text: label }), h('p', { class: 'donnee-valeur', text: value }));
  }

  function openFromCard(event, vehicle) {
    if (event.target.closest('button')) return;
    MG.fiche.open(vehicle.id);
  }

  function vehicleCard(vehicle) {
    const nom = `${vehicle.marque} ${vehicle.modele}`;
    const suivi = vehicle.suivi || { statut: 'inconnu', prochain: null };
    const prochain = suivi.prochain;

    const pleins =
      prochain && typeof prochain.fraction === 'number'
        ? Math.max(0, Math.min(NB_CRANS, Math.round((1 - prochain.fraction) * NB_CRANS)))
        : 0;
    const crans = Array.from({ length: NB_CRANS }, (_, i) => h('span', { class: i < pleins ? 'cran plein' : 'cran' }));

    const photo = h(
      'div',
      { class: 'carte-photo' },
      vehicle.thumbnail
        ? h('img', { src: vehicle.thumbnail, alt: nom })
        : h('span', { 'aria-hidden': 'true', text: TYPE_ICON[vehicle.type] }),
      h('div', { class: 'carte-degrade' }),
      h(
        'div',
        { class: 'carte-titres' },
        h('p', { class: 'etiquette accent-texte', text: `${TYPE_LABEL[vehicle.type]} · ${vehicle.annee}` }),
        h('h3', { class: 'carte-titre', text: nom })
      )
    );

    return h(
      'article',
      { class: 'carte', onclick: (event) => openFromCard(event, vehicle) },
      h(
        'div',
        { class: 'carte-interne' },
        photo,
        h(
          'div',
          { class: 'carte-donnees' },
          donnee('Km', formatKm(vehicle.km_actuel)),
          donnee('Année', String(vehicle.annee)),
          donnee('Type', TYPE_LABEL[vehicle.type])
        ),
        h(
          'div',
          { class: 'jauge', 'data-statut': suivi.statut },
          h(
            'div',
            { class: 'jauge-ligne' },
            h('span', { class: 'etiquette', text: 'Entretien' }),
            h('span', {
              class: `badge ${MG.STATUT_CLASSE[suivi.statut] || ''}`.trim(),
              text: MG.STATUT_LABEL[suivi.statut] || 'Non suivi'
            })
          ),
          h('div', { class: 'crans' }, crans)
        ),
        h(
          'dl',
          { class: 'carte-meta' },
          h('dt', { text: 'Dernier entretien' }),
          h('dd', { text: formatDate(vehicle.dernier_entretien ? vehicle.dernier_entretien.date : null) }),
          h('dt', { text: 'Prochain entretien' }),
          h('dd', { text: prochain ? `${prochain.tache} · ${MG.decrireCritere(prochain)}` : '—' })
        ),
        h(
          'div',
          { class: 'carte-actions' },
          h('button', {
            type: 'button',
            class: 'btn btn-primaire btn-petit',
            text: 'Ouvrir',
            onclick: () => MG.fiche.open(vehicle.id)
          }),
          h('button', { type: 'button', class: 'btn btn-contour btn-petit', text: 'Modifier', onclick: () => edit(vehicle) }),
          h('button', { type: 'button', class: 'btn btn-discret btn-petit', text: 'Supprimer', onclick: () => remove(vehicle) })
        )
      )
    );
  }

  function addSlot() {
    return h(
      'button',
      { type: 'button', class: 'carte-ajout', onclick: add },
      h('span', { 'aria-hidden': 'true', text: '+' }),
      h('span', { text: 'Nouveau véhicule' })
    );
  }

  async function refresh() {
    const res = await window.api.vehicles.list();
    if (!res.ok) {
      showMessage(res.error);
      return;
    }
    MG.updateStats(res.data);
    const grid = document.getElementById('garage');
    const items = res.data.map(vehicleCard);
    if (items.length === 0) {
      items.push(h('p', { class: 'vide', text: 'Aucun véhicule pour le moment. Ajoute ta première moto ou voiture.' }));
    }
    items.push(addSlot());
    grid.replaceChildren(...items);
    await MG.dashboard.renderSummary();
  }

  async function add() {
    showMessage('');
    const saved = await MG.openVehicleForm({ schema });
    if (saved) await refresh();
  }

  async function edit(vehicle) {
    showMessage('');
    const saved = await MG.openVehicleForm({ vehicle, schema });
    if (saved) await refresh();
  }

  async function remove(vehicle) {
    showMessage('');
    const confirmed = await confirmDialog({
      titre: 'Supprimer ce véhicule ?',
      message: `« ${vehicle.marque} ${vehicle.modele} » sera supprimé avec son historique, ses entretiens prévus et ses objectifs. Cette action est définitive.`,
      action: 'Supprimer'
    });
    if (!confirmed) return;
    const res = await window.api.vehicles.remove(vehicle.id);
    if (!res.ok) showMessage(res.error);
    await refresh();
  }

  MG.confirmDialog = confirmDialog;

  MG.garage = {
    refresh,
    showMessage,
    init(specSchema) {
      schema = specSchema;
      document.getElementById('btn-ajouter').addEventListener('click', add);
      return refresh();
    }
  };
})();