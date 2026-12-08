'use strict';

(function () {
    // Par défaut la barre est dépliée ; on ne mémorise que le choix « repliée ».
    const CLE = 'mg.rail.replie';
    // Même valeur que le @media (max-width: 900px) de style.css
    const LARGEUR_MAX_ETROIT = 900;

    const rail = document.getElementById('rail');
    const bouton = document.getElementById('rail-toggle');
    const etroit = window.matchMedia(`(max-width: ${LARGEUR_MAX_ETROIT}px)`);

    function estReplie() {
        try {
            return localStorage.getItem(CLE) === '1';
        } catch {
            return false;
        }
    }

    function memoriser(replie) {
        try {
            localStorage.setItem(CLE, replie ? '1' : '0');
        } catch {
            // Stockage indisponible : l'état ne sera simplement pas mémorisé.
        }
    }

    const estDeplie = () => rail.dataset.etat === 'deplie';

    function appliquer(deplie) {
        rail.dataset.etat = deplie ? 'deplie' : 'replie';
        bouton.setAttribute('aria-expanded', String(deplie));
        bouton.title = deplie ? 'Réduire le menu (Ctrl+B)' : 'Développer le menu (Ctrl+B)';
    }

    function basculer() {
        const deplie = !estDeplie();
        appliquer(deplie);
        // En fenêtre étroite, l'ouverture est temporaire : on ne la mémorise pas.
        if (!etroit.matches) memoriser(!deplie);
    }

    // Fenêtre étroite : toujours repliée. Fenêtre large : préférence mémorisée.
    function ajuster() {
        appliquer(etroit.matches ? false : !estReplie());
    }

    ajuster();
    requestAnimationFrame(() => rail.classList.remove('sans-anim'));

    etroit.addEventListener('change', ajuster);
    bouton.addEventListener('click', basculer);

    // Fenêtre étroite : un clic hors de la barre ou sur une entrée du menu la referme.
    document.addEventListener('click', (event) => {
        if (etroit.matches && estDeplie() && !rail.contains(event.target)) appliquer(false);
    });
    rail.addEventListener('click', (event) => {
        if (etroit.matches && event.target.closest('.rail-item')) appliquer(false);
    });

    document.addEventListener('keydown', (event) => {
        if (event.ctrlKey && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 'b') {
            event.preventDefault();
            basculer();
        } else if (event.key === 'Escape' && etroit.matches && estDeplie()) {
            appliquer(false);
        }
    });
})();