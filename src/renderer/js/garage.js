'use strict';

(function () {
  const { h, formatKm } = MG;
  const TYPE_LABEL = { moto: 'Moto', voiture: 'Voiture' };
  const TYPE_ICON = { moto: '🏍️', voiture: '🚗' };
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

  function vehicleCard(vehicle) {
    const photo = vehicle.thumbnail
      ? h('img', { src: vehicle.thumbnail, alt: `${vehicle.marque} ${vehicle.modele}` })
      : h('span', { 'aria-hidden': 'true', text: TYPE_ICON[vehicle.type] });

    return h(
      'article',
      { class: 'carte' },
      h('div', { class: 'carte-photo' }, photo),
      h(
        'div',
        { class: 'carte-corps' },
        h('h3', { class: 'carte-titre', text: `${vehicle.marque} ${vehicle.modele}` }),
        h('p', { class: 'muted', text: `${TYPE_LABEL[vehicle.type]} · ${vehicle.annee}` }),
        h(
          'dl',
          {},
          h('dt', { text: 'Kilométrage' }),
          h('dd', { text: formatKm(vehicle.km_actuel) }),
          h('dt', { text: 'Dernier entretien' }),
          h('dd', { text: '—' }),
          h('dt', { text: 'Prochain entretien' }),
          h('dd', { text: '—' })
        ),
        h('span', { class: 'badge badge-neutre', text: 'Non suivi' })
      ),
      h(
        'div',
        { class: 'carte-actions' },
        h('button', { type: 'button', class: 'btn btn-secondaire btn-petit', text: 'Modifier', onclick: () => edit(vehicle) }),
        h('button', { type: 'button', class: 'btn btn-secondaire btn-petit', text: 'Supprimer', onclick: () => remove(vehicle) })
      )
    );
  }

  async function refresh() {
    const res = await window.api.vehicles.list();
    if (!res.ok) {
      showMessage(res.error);
      return;
    }
    const grid = document.getElementById('garage');
    if (res.data.length === 0) {
      grid.replaceChildren(
        h('p', { class: 'vide', text: 'Aucun véhicule pour le moment. Ajoute ta première moto ou voiture.' })
      );
      return;
    }
    grid.replaceChildren(...res.data.map(vehicleCard));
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

  MG.garage = {
    init(specSchema) {
      schema = specSchema;
      document.getElementById('btn-ajouter').addEventListener('click', add);
      return refresh();
    }
  };
})();