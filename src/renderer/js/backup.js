'use strict';

(function () {
  const { h } = MG;

  const vue = () => document.getElementById('vue-sauvegarde');
  const vueGarage = () => document.getElementById('vue-garage');
  const pluriel = (n, mot) => `${n} ${mot}${n > 1 ? 's' : ''}`;
  let messageEl = null;

  function marquerMenu(actif) {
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
  }

  function setMessage(text) {
    if (!messageEl) return;
    messageEl.textContent = text || '';
    messageEl.hidden = !text;
  }

  async function creer(bouton) {
    setMessage('');
    const libelle = bouton.textContent;
    bouton.disabled = true;
    bouton.textContent = 'Sauvegarde en cours…';
    try {
      const res = await window.api.backup.create();
      if (!res.ok) {
        setMessage(res.error);
        return;
      }
      if (res.data.canceled) return;
      const { dossier, manifest, nb_fichiers: nbFichiers, avertissements } = res.data;
      await MG.afficherInfo(
        'Sauvegarde créée',
        [
          `Dossier créé dans :\n${dossier}`,
          `${pluriel(manifest.nb_vehicules, 'véhicule')}, ${pluriel(manifest.nb_entretiens, 'entretien')} et ${pluriel(nbFichiers, 'fichier')} sauvegardés.`
        ],
        avertissements
      );
    } finally {
      bouton.disabled = false;
      bouton.textContent = libelle;
    }
  }

  async function restaurer(bouton) {
    setMessage('');
    const libelle = bouton.textContent;
    bouton.disabled = true;
    try {
      const pick = await window.api.backup.pick();
      if (!pick.ok) {
        setMessage(pick.error);
        return;
      }
      if (pick.data.canceled) return;

      const { token, manifest, nb_manquants: manquants } = pick.data;
      const quand = new Date(manifest.cree_le).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' });
      let message =
        `Sauvegarde du ${quand} (${pluriel(manifest.nb_vehicules, 'véhicule')}, ${pluriel(manifest.nb_entretiens, 'entretien')}, ` +
        `application ${manifest.app_version}). Toutes les données actuelles seront remplacées. ` +
        "Une copie de sécurité de l'état actuel est créée automatiquement avant.";
      if (manquants > 0) {
        message += ` Attention : ${pluriel(manquants, 'fichier')} de cette sauvegarde ${manquants > 1 ? 'sont introuvables' : 'est introuvable'}.`;
      }

      const confirme = await MG.confirmDialog({
        titre: 'Restaurer cette sauvegarde ?',
        message,
        action: 'Remplacer mes données'
      });
      if (!confirme) {
        await window.api.backup.discard(token);
        return;
      }

      bouton.textContent = 'Restauration en cours…';
      const res = await window.api.backup.restore(token);
      if (!res.ok) {
        setMessage(res.error);
        return;
      }
      const r = res.data;
      await MG.afficherInfo(
        'Restauration terminée',
        [
          `${pluriel(r.vehicules, 'véhicule')} et ${pluriel(r.entretiens, 'entretien')} restaurés, ${pluriel(r.nb_fichiers, 'fichier')} copiés.`,
          `Copie de sécurité de l'état précédent :\n${r.copie_securite}`
        ],
        r.avertissements
      );
      await window.api.backup.reload();
    } finally {
      bouton.disabled = false;
      bouton.textContent = libelle;
    }
  }

  function rendre() {
    messageEl = h('p', { class: 'message', role: 'alert', hidden: true });

    const boutonCreer = h('button', { type: 'button', class: 'btn btn-primaire', text: 'Créer une sauvegarde' });
    boutonCreer.addEventListener('click', () => creer(boutonCreer));
    const boutonRestaurer = h('button', { type: 'button', class: 'btn btn-contour', text: 'Restaurer une sauvegarde' });
    boutonRestaurer.addEventListener('click', () => restaurer(boutonRestaurer));

    vue().replaceChildren(
      h(
        'header',
        { class: 'entete' },
        h(
          'div',
          {},
          h('h1', { text: 'Sauvegarde' }),
          h('p', { class: 'etiquette accent-texte', text: 'Tes données restent sur cet ordinateur' })
        )
      ),
      messageEl,
      h(
        'div',
        { class: 'bloc sauvegarde-bloc' },
        h('p', { class: 'etiquette', text: 'Créer une sauvegarde' }),
        h('p', {
          text: 'Crée un dossier contenant toutes tes données (véhicules, historique, objectifs et pièces), tes photos et tes pièces jointes. Range-le sur un disque externe ou un autre emplacement sûr.'
        }),
        boutonCreer
      ),
      h(
        'div',
        { class: 'bloc sauvegarde-bloc' },
        h('p', { class: 'etiquette', text: 'Restaurer une sauvegarde' }),
        h('p', {
          text: "Remplace toutes les données actuelles par celles d'une sauvegarde. Une copie de sécurité de l'état actuel est faite automatiquement avant (les 5 dernières sont conservées)."
        }),
        boutonRestaurer
      ),
      h('p', { class: 'aide', text: 'Les sauvegardes ne sont pas chiffrées : elles contiennent tes notes et tes documents en clair.' })
    );
  }

  /* ---------- Navigation ---------- */

  const isOpen = () => !vue().hidden;

  function hide() {
    vue().hidden = true;
    vue().replaceChildren();
    marquerMenu('garage');
  }

  async function open() {
    if (isOpen()) return;
    if (MG.dashboard.isOpen()) await MG.dashboard.close();
    if (MG.fiche.isOpen()) await MG.fiche.close();
    vueGarage().hidden = true;
    vue().hidden = false;
    marquerMenu('sauvegarde');
    rendre();
  }

  async function close() {
    hide();
    vueGarage().hidden = false;
    await MG.garage.refresh();
  }

  MG.backup = { open, close, hide, isOpen };
})();