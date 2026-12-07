'use strict';

(function () {
    // Par défaut la barre est dépliée ; on ne mémorise que le choix « repliée ».
    const CLE = 'mg.rail.replie';
    const rail = document.getElementById('rail');
    const bouton = document.getElementById('rail-toggle');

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

    function appliquer(deplie) {
        rail.dataset.etat = deplie ? 'deplie' : 'replie';
        bouton.setAttribute('aria-expanded', String(deplie));
        bouton.title = deplie ? 'Réduire le menu (Ctrl+B)' : 'Développer le menu (Ctrl+B)';
    }

    function basculer() {
        const deplie = rail.dataset.etat !== 'deplie';
        appliquer(deplie);
        memoriser(!deplie);
    }

    appliquer(!estReplie());
    requestAnimationFrame(() => rail.classList.remove('sans-anim'));

    bouton.addEventListener('click', basculer);
    document.addEventListener('keydown', (event) => {
        if (event.ctrlKey && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 'b') {
            event.preventDefault();
            basculer();
        }
    });
})();