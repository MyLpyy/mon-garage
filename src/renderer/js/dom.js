'use strict';

window.MG = window.MG || {};

// Crée un élément DOM sans jamais interpréter de HTML (texte toujours via textContent).
MG.h = function h(tag, attrs, ...children) {
  const element = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs || {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'class') element.className = value;
    else if (key === 'text') element.textContent = value;
    else if (key.startsWith('on') && typeof value === 'function') {
      element.addEventListener(key.slice(2).toLowerCase(), value);
    } else if (value === true) element.setAttribute(key, '');
    else element.setAttribute(key, String(value));
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue;
    element.append(child.nodeType ? child : document.createTextNode(String(child)));
  }
  return element;
};

MG.formatKm = function formatKm(value) {
  return `${new Intl.NumberFormat('fr-FR').format(value)} km`;
};

// Met à jour les compteurs de l'en-tête.
MG.updateStats = function updateStats(vehicles) {
  const set = (id, value) => {
    const element = document.getElementById(id);
    if (element) element.textContent = String(value);
  };
  const total = vehicles.length;
  set('stat-total', total);
  set('stat-motos', vehicles.filter((v) => v.type === 'moto').length);
  set('stat-voitures', vehicles.filter((v) => v.type === 'voiture').length);
  set('entete-resume', `Atelier · ${total} véhicule${total > 1 ? 's' : ''}`);
};

MG.formatDate = function formatDate(iso) {
  if (!iso) return '—';
  const [year, month, day] = String(iso).split('-').map(Number);
  if (!year || !month || !day) return '—';
  return new Date(year, month - 1, day).toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });
};

MG.formatEuro = function formatEuro(value) {
  return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(value || 0);
};

MG.formatNombre = function formatNombre(value) {
  return new Intl.NumberFormat('fr-FR').format(value);
};

MG.STATUT_LABEL = { ok: 'OK', bientot: 'Bientôt', retard: 'En retard', inconnu: 'Non suivi' };
MG.STATUT_CLASSE = { ok: 'badge-ok', bientot: 'badge-bientot', retard: 'badge-retard', inconnu: '' };

MG.resteKm = function resteKm(reste) {
  if (reste === 0) return 'échéance atteinte';
  if (reste > 0) return `${MG.formatNombre(reste)} km restants`;
  return `${MG.formatNombre(-reste)} km de dépassement`;
};

MG.resteJours = function resteJours(jours) {
  if (jours === 0) return "échéance aujourd'hui";
  if (jours > 0) return `${jours} jour${jours > 1 ? 's' : ''} restant${jours > 1 ? 's' : ''}`;
  return `${-jours} jour${-jours > 1 ? 's' : ''} de retard`;
};

// Décrit le critère retenu d'une échéance (km ou temps).
MG.decrireCritere = function decrireCritere(echeance) {
  if (echeance.critere === 'km') return MG.resteKm(echeance.reste_km);
  if (echeance.critere === 'temps') return MG.resteJours(echeance.reste_jours);
  return '—';
};

MG.OBJECTIF_STATUTS = [
  { value: 'idee', label: 'Idée' },
  { value: 'a_acheter', label: 'À acheter' },
  { value: 'commande', label: 'Commandé' },
  { value: 'monte', label: 'Monté' }
];

MG.PIECE_STATUTS = [
  { value: 'a_acheter', label: 'À acheter' },
  { value: 'commande', label: 'Commandée' },
  { value: 'recu', label: 'Reçue' },
  { value: 'monte', label: 'Montée' }
];

MG.PRIORITES = [
  { value: 1, label: 'Haute' },
  { value: 2, label: 'Normale' },
  { value: 3, label: 'Basse' }
];

MG.libelle = function libelle(liste, value) {
  const trouve = liste.find((element) => element.value === value);
  return trouve ? trouve.label : String(value);
};

MG.hoteDe = function hoteDe(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
};

(function () {
  const { h } = MG;

  // Champ de formulaire : libellé + contrôle.
  MG.field = function field(label, control, extraClass) {
    return h(
      'label',
      { class: `champ ${extraClass || ''}`.trim() },
      h('span', { class: 'champ-label', text: label }),
      control
    );
  };

  MG.numberOrNull = (input) => (Number.isNaN(input.valueAsNumber) ? null : input.valueAsNumber);
  MG.pluriel = (n, mot) => `${n} ${mot}${n > 1 ? 's' : ''}`;
  MG.TYPE_LABEL = { moto: 'Moto', voiture: 'Voiture' };
  MG.TYPE_ICON = { moto: '🏍️', voiture: '🚗' };

  // Met en évidence l'entrée active du menu latéral.
  MG.marquerMenu = function marquerMenu(actif) {
    const entrees = [
      ['nav-garage', 'garage'],
      ['nav-dashboard', 'dashboard'],
      ['nav-sauvegarde', 'sauvegarde']
    ];
    for (const [id, nom] of entrees) {
      const bouton = document.getElementById(id);
      bouton.classList.toggle('actif', nom === actif);
      if (nom === actif) bouton.setAttribute('aria-current', 'page');
      else bouton.removeAttribute('aria-current');
    }
  };

  // Fenêtre de confirmation : renvoie true si l'utilisateur confirme.
  MG.confirmDialog = function confirmDialog({ titre, message, action }) {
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
  };

  // Fenêtre d'information avec un bouton OK.
  MG.afficherInfo = function afficherInfo(titre, paragraphes, avertissements) {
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
                h(
                  'ul',
                  { class: 'export-avertissements' },
                  avertissements.map((a) => h('li', { text: a }))
                )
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
  };
})();
