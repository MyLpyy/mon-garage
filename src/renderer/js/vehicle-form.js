'use strict';

(function () {
  const { h } = MG;
  const TYPES = [
    { value: 'moto', label: 'Moto' },
    { value: 'voiture', label: 'Voiture' }
  ];

  function buildControl(def, value) {
    const id = `spec-${def.key}`;
    let input;
    if (def.kind === 'enum') {
      input = h(
        'select',
        { id },
        h('option', { value: '', text: '—' }),
        def.options.map((o) => h('option', { value: o.value, text: o.label }))
      );
    } else if (def.kind === 'text') {
      input = h('input', { type: 'text', id, maxlength: def.max });
    } else {
      input = h('input', {
        type: 'number',
        id,
        min: def.min,
        max: def.max,
        step: def.kind === 'int' ? '1' : '0.1'
      });
    }
    input.value = value === undefined || value === null ? '' : value;
    return input;
  }

  function readControl(def, input) {
    const raw = input.value.trim();
    if (raw === '') return undefined;
    if (def.kind === 'int') return Number.parseInt(raw, 10);
    if (def.kind === 'number') return Number.parseFloat(raw);
    return raw;
  }

  function field(labelText, control, extraClass) {
    return h(
      'label',
      { class: `champ ${extraClass || ''}`.trim() },
      h('span', { class: 'champ-label', text: labelText }),
      control
    );
  }

  MG.openVehicleForm = function openVehicleForm({ vehicle, schema }) {
    return new Promise((resolve) => {
      const dialog = document.getElementById('dialog-form');
      const editing = Boolean(vehicle);
      let type = editing ? vehicle.type : 'moto';
      let saved = null;
      let specControls = [];

      const photo = {
        original: vehicle ? vehicle.photo_path : null,
        current: vehicle ? vehicle.photo_path : null,
        preview: vehicle ? vehicle.thumbnail : null
      };

      const erreur = h('p', { class: 'erreur', role: 'alert', hidden: true });
      const showError = (message) => {
        erreur.textContent = message;
        erreur.hidden = false;
      };

      const marque = h('input', { type: 'text', maxlength: 60, required: true });
      const modele = h('input', { type: 'text', maxlength: 60, required: true });
      const annee = h('input', { type: 'number', min: 1885, max: 2100, step: 1, required: true });
      const km = h('input', { type: 'number', min: 0, max: 10000000, step: 1 });
      const notes = h('textarea', { maxlength: 5000 });
      marque.value = vehicle ? vehicle.marque : '';
      modele.value = vehicle ? vehicle.modele : '';
      annee.value = vehicle ? vehicle.annee : '';
      km.value = vehicle ? vehicle.km_actuel : '0';
      notes.value = vehicle && vehicle.notes ? vehicle.notes : '';

      const specsBox = h('div', { class: 'grille-champs' });
      const renderSpecs = () => {
        const defs = schema[type];
        const values = editing && vehicle.type === type ? vehicle.specs : {};
        specControls = defs.map((def) => ({ def, input: buildControl(def, values[def.key]) }));
        specsBox.replaceChildren(
          ...specControls.map(({ def, input }) =>
            field(def.unit ? `${def.label} (${def.unit})` : def.label, input)
          )
        );
      };

      const typeGroup = h(
        'div',
        { class: 'segment', role: 'radiogroup', 'aria-label': 'Type de véhicule' },
        TYPES.map((t) => {
          const radio = h('input', { type: 'radio', name: 'type', value: t.value, disabled: editing });
          radio.checked = t.value === type;
          radio.addEventListener('change', () => {
            type = t.value;
            renderSpecs();
          });
          return h('label', { class: 'segment-option' }, radio, h('span', { text: t.label }));
        })
      );

      const previewBox = h('div', { class: 'photo-apercu' });
      const removeButton = h('button', { type: 'button', class: 'btn btn-secondaire btn-petit', text: 'Retirer' });
      const updatePhotoUi = () => {
        if (photo.preview) {
          previewBox.replaceChildren(
            h('img', { src: photo.preview, alt: 'Aperçu de la photo', class: 'photo-apercu' })
          );
        } else {
          previewBox.replaceChildren(h('span', { text: 'Aucune photo' }));
        }
        removeButton.hidden = !photo.current;
      };

      const discardPending = async () => {
        if (photo.current && photo.current !== photo.original) {
          await window.api.vehicles.discardPhoto(photo.current);
        }
      };

      const pickButton = h('button', {
        type: 'button',
        class: 'btn btn-secondaire btn-petit',
        text: 'Choisir une photo',
        onclick: async () => {
          erreur.hidden = true;
          const res = await window.api.vehicles.pickPhoto();
          if (!res.ok) return showError(res.error);
          if (res.data.canceled) return;
          await discardPending();
          photo.current = res.data.photo_path;
          photo.preview = res.data.preview;
          updatePhotoUi();
        }
      });
      removeButton.addEventListener('click', async () => {
        await discardPending();
        photo.current = null;
        photo.preview = null;
        updatePhotoUi();
      });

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
        h('h2', { text: editing ? 'Modifier le véhicule' : 'Ajouter un véhicule' }),
        erreur,
        typeGroup,
        h(
          'div',
          { class: 'grille-champs' },
          field('Marque', marque),
          field('Modèle', modele),
          field('Année', annee),
          field('Kilométrage actuel (km)', km)
        ),
        h('div', { class: 'photo-bloc' }, previewBox, pickButton, removeButton),
        h('h3', { text: 'Caractéristiques' }),
        specsBox,
        field('Notes', notes, 'pleine-largeur'),
        h('div', { class: 'actions' }, cancelButton, submitButton)
      );

      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        erreur.hidden = true;

        const specs = {};
        for (const { def, input } of specControls) {
          const value = readControl(def, input);
          if (value !== undefined) specs[def.key] = value;
        }

        const payload = {
          type,
          marque: marque.value,
          modele: modele.value,
          annee: annee.valueAsNumber,
          km_actuel: Number.isNaN(km.valueAsNumber) ? 0 : km.valueAsNumber,
          photo_path: photo.current,
          notes: notes.value,
          specs
        };

        submitButton.disabled = true;
        const res = editing
          ? await window.api.vehicles.update(vehicle.id, payload)
          : await window.api.vehicles.create(payload);
        submitButton.disabled = false;

        if (!res.ok) return showError(res.error);
        saved = res.data;
        dialog.close();
      });

      dialog.addEventListener(
        'close',
        async () => {
          if (!saved) await discardPending();
          dialog.replaceChildren();
          resolve(saved);
        },
        { once: true }
      );

      renderSpecs();
      updatePhotoUi();
      dialog.replaceChildren(form);
      dialog.showModal();
      marque.focus();
    });
  };
})();