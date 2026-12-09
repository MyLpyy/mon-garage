'use strict';

(function () {
  const { h, formatEuro, formatNombre } = MG;
  const SVG_NS = 'http://www.w3.org/2000/svg';
  let filtre = null;

  const vue = () => document.getElementById('vue-dashboard');
  const vueGarage = () => document.getElementById('vue-garage');
  const pluriel = (n, mot) => `${n} ${mot}${n > 1 ? 's' : ''}`;

  function svg(tag, attrs, ...children) {
    const element = document.createElementNS(SVG_NS, tag);
    for (const [key, value] of Object.entries(attrs || {})) {
      if (value === undefined || value === null || value === false) continue;
      if (key === 'text') element.textContent = value;
      else element.setAttribute(key, String(value));
    }
    for (const child of children.flat()) {
      if (child) element.append(child);
    }
    return element;
  }

  function marquerMenu(actif) {
    for (const [id, nom] of [['nav-garage', 'garage'], ['nav-dashboard', 'dashboard'], ['nav-sauvegarde', 'sauvegarde']]) {
      const bouton = document.getElementById(id);
      bouton.classList.toggle('actif', nom === actif);
      if (nom === actif) bouton.setAttribute('aria-current', 'page');
      else bouton.removeAttribute('aria-current');
    }
  }

  /* ---------- Alertes ---------- */

  async function ouvrirFiche(vehicleId) {
    if (isOpen()) masquer();
    await MG.fiche.open(vehicleId, 'entretien');
  }

  function bandeauAlertes(alertes, limite) {
    if (alertes.total === 0) {
      return h(
        'div',
        { class: 'alerte-bandeau ok' },
        h('p', { class: 'alerte-titre', text: 'Tout est à jour' }),
        h('p', { class: 'muted', text: 'Aucun entretien prévu en retard.' })
      );
    }
    const visibles = limite ? alertes.liste.slice(0, limite) : alertes.liste;
    const restantes = alertes.total - visibles.length;
    return h(
      'div',
      { class: 'alerte-bandeau retard' },
      h('p', { class: 'alerte-titre', text: `${pluriel(alertes.total, 'entretien')} en retard` }),
      h(
        'ul',
        { class: 'alerte-liste' },
        visibles.map((a) =>
          h(
            'li',
            {},
            h('span', {
              class: 'alerte-texte',
              text: `${a.vehicule} · ${a.tache} · ${MG.decrireCritere(a.echeance)}`
            }),
            h('button', {
              type: 'button',
              class: 'btn btn-contour btn-petit',
              text: 'Voir',
              onclick: () => ouvrirFiche(a.vehicle_id)
            })
          )
        )
      ),
      restantes > 0 ? h('p', { class: 'muted', text: `+ ${pluriel(restantes, 'autre')}` }) : null
    );
  }

  /* ---------- Résumé sur l'écran Garage ---------- */

  async function renderSummary() {
    const zone = document.getElementById('resume-dashboard');
    const res = await window.api.dashboard.get(null);
    if (!res.ok || res.data.totaux.nb_vehicules === 0) {
      zone.hidden = true;
      zone.replaceChildren();
      return;
    }
    const { alertes, totaux } = res.data;
    zone.hidden = false;
    zone.replaceChildren(
      bandeauAlertes(alertes, 2),
      tuile('Coût sur 12 mois', formatEuro(totaux.cout_12_mois), `${pluriel(totaux.nb_entretiens, 'entretien')} au total`),
      h('button', {
        type: 'button',
        class: 'btn btn-contour',
        text: 'Tableau de bord →',
        onclick: open
      })
    );
  }

  /* ---------- Éléments de la page ---------- */

  function tuile(label, valeur, detail) {
    return h(
      'article',
      { class: 'stat' },
      h('p', { class: 'etiquette', text: label }),
      h('p', { class: 'stat-valeur' }, h('span', { class: 'petit', text: valeur }), detail ? h('small', { text: detail }) : null)
    );
  }

  function libelleMois(mois) {
    const [annee, numero] = mois.split('-').map(Number);
    const date = new Date(annee, numero - 1, 1);
    return {
      court: date.toLocaleDateString('fr-FR', { month: 'short' }).replace('.', ''),
      long: date.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })
    };
  }

  function histogramme(parMois) {
    const LARGEUR_TOTALE = 600;
    const HAUTEUR_TOTALE = 220;
    const BASE = 180;
    const HAUTEUR_MAX = 140;
    const PAS = LARGEUR_TOTALE / parMois.length;
    const LARGEUR_BARRE = PAS - 14;
    const max = Math.max(...parMois.map((m) => m.total), 1);

    const enfants = [svg('line', { class: 'graph-axe', x1: 0, y1: BASE, x2: LARGEUR_TOTALE, y2: BASE })];
    parMois.forEach((m, i) => {
      const x = i * PAS + 7;
      const centre = x + LARGEUR_BARRE / 2;
      const hauteur = m.total > 0 ? Math.max(3, (m.total / max) * HAUTEUR_MAX) : 0;
      const { court, long } = libelleMois(m.mois);
      enfants.push(
        svg(
          'g',
          {},
          svg('title', { text: `${long} : ${formatEuro(m.total)} (${pluriel(m.nb, 'entretien')})` }),
          hauteur > 0
            ? svg('rect', {
              class: i === parMois.length - 1 ? 'graph-barre courant' : 'graph-barre',
              x,
              y: BASE - hauteur,
              width: LARGEUR_BARRE,
              height: hauteur
            })
            : null,
          m.total > 0
            ? svg('text', {
              class: 'graph-valeur',
              x: centre,
              y: BASE - hauteur - 6,
              'text-anchor': 'middle',
              text: formatNombre(Math.round(m.total))
            })
            : null,
          svg('text', { class: 'graph-texte', x: centre, y: BASE + 16, 'text-anchor': 'middle', text: court }),
          i === 0 || m.mois.endsWith('-01')
            ? svg('text', { class: 'graph-texte', x: centre, y: BASE + 30, 'text-anchor': 'middle', text: m.mois.slice(0, 4) })
            : null
        )
      );
    });

    return svg(
      'svg',
      {
        class: 'graph-svg',
        viewBox: `0 0 ${LARGEUR_TOTALE} ${HAUTEUR_TOTALE}`,
        role: 'img',
        'aria-label': "Coûts d'entretien par mois sur les 12 derniers mois"
      },
      enfants
    );
  }

  function barresTypes(parType) {
    const LARGEUR_TOTALE = 600;
    const LIGNE = 34;
    const X_DEBUT = 170;
    const X_FIN = 470;
    const max = Math.max(...parType.map((t) => t.total), 1);

    const enfants = [];
    parType.forEach((t, i) => {
      const largeur = Math.max(3, (t.total / max) * (X_FIN - X_DEBUT));
      const nom = t.type.length > 22 ? `${t.type.slice(0, 21)}…` : t.type;
      enfants.push(
        svg(
          'g',
          {},
          svg('title', { text: `${t.type} : ${formatEuro(t.total)} (${pluriel(t.nb, 'entretien')})` }),
          svg('text', { class: 'graph-texte', x: 0, y: i * LIGNE + 22, text: nom }),
          svg('rect', {
            class: t.type === 'Autres' ? 'graph-barre neutre' : 'graph-barre',
            x: X_DEBUT,
            y: i * LIGNE + 8,
            width: largeur,
            height: 18
          }),
          svg('text', { class: 'graph-valeur', x: X_DEBUT + largeur + 8, y: i * LIGNE + 22, text: formatEuro(t.total) })
        )
      );
    });

    return svg(
      'svg',
      {
        class: 'graph-svg',
        viewBox: `0 0 ${LARGEUR_TOTALE} ${parType.length * LIGNE + 8}`,
        role: 'img',
        'aria-label': "Répartition des coûts par type d'entretien"
      },
      enfants
    );
  }

  /* ---------- Page complète ---------- */

  function afficher(data, messageEl) {
    const { alertes, totaux } = data;
    const select = h(
      'select',
      {
        onchange: () => {
          filtre = select.value === '' ? null : Number(select.value);
          charger();
        }
      },
      h('option', { value: '', text: 'Tous les véhicules' }),
      data.vehicules.map((v) => h('option', { value: String(v.id), text: v.nom }))
    );
    select.value = filtre === null ? '' : String(filtre);

    const courant = data.vehicules.find((v) => v.id === filtre);
    const entete = h(
      'header',
      { class: 'entete' },
      h(
        'div',
        {},
        h('h1', { text: 'Tableau de bord' }),
        h('p', {
          class: 'etiquette accent-texte',
          text: courant ? courant.nom : `Atelier · ${pluriel(data.vehicules.length, 'véhicule')}`
        })
      ),
      h('label', { class: 'champ filtre-vehicule' }, h('span', { class: 'champ-label', text: 'Véhicule' }), select)
    );

    if (data.vehicules.length === 0) {
      vue().replaceChildren(entete, messageEl, h('p', { class: 'vide', text: 'Ajoute un véhicule pour voir ton tableau de bord.' }));
      return;
    }

    const tuiles = h(
      'section',
      { class: 'stats', 'aria-label': 'Chiffres clés' },
      tuile('Coût total', formatEuro(totaux.cout_total), 'historique complet'),
      tuile('12 mois', formatEuro(totaux.cout_12_mois), 'mois en cours compris'),
      tuile('Entretiens', String(totaux.nb_entretiens)),
      tuile('Véhicules', String(totaux.nb_vehicules))
    );

    const blocMois = h(
      'div',
      { class: 'bloc' },
      h('p', { class: 'etiquette', text: 'Coûts par mois · 12 derniers mois' }),
      totaux.cout_12_mois > 0
        ? histogramme(data.par_mois)
        : h('p', { class: 'muted', text: 'Aucun coût enregistré sur les 12 derniers mois.' })
    );
    const blocTypes = h(
      'div',
      { class: 'bloc' },
      h('p', { class: 'etiquette', text: "Par type d'entretien · historique complet" }),
      data.par_type.length > 0
        ? barresTypes(data.par_type)
        : h('p', { class: 'muted', text: 'Aucun entretien enregistré.' })
    );

    vue().replaceChildren(
      entete,
      messageEl,
      bandeauAlertes(alertes, 0),
      tuiles,
      h('div', { class: 'graphiques' }, blocMois, blocTypes)
    );
  }

  async function charger() {
    const messageEl = h('p', { class: 'message', role: 'alert', hidden: true });
    const res = await window.api.dashboard.get(filtre);
    if (!res.ok) {
      if (filtre !== null) {
        filtre = null;
        await charger();
        return;
      }
      messageEl.textContent = res.error;
      messageEl.hidden = false;
      vue().replaceChildren(messageEl);
      return;
    }
    afficher(res.data, messageEl);
  }

  /* ---------- Navigation ---------- */

  const isOpen = () => !vue().hidden;

  function masquer() {
    vue().hidden = true;
    vue().replaceChildren();
    marquerMenu('garage');
  }

  async function open() {
    if (MG.backup.isOpen()) MG.backup.hide();
    if (isOpen()) {
      await charger();
      return;
    }
    if (MG.fiche.isOpen()) await MG.fiche.close();
    vueGarage().hidden = true;
    vue().hidden = false;
    marquerMenu('dashboard');
    await charger();
  }

  async function close() {
    masquer();
    vueGarage().hidden = false;
    await MG.garage.refresh();
  }

  MG.dashboard = { open, close, isOpen, renderSummary };
})();