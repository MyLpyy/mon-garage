'use strict';

const DEPOT_URL = 'https://github.com/Mylpyy/mon-garage';

async function init() {
  const version = await window.api.getVersion();
  document.getElementById('version').textContent = version;

  document.getElementById('btn-depot').addEventListener('click', () => {
    window.api.openExternal(DEPOT_URL);
  });
}

init().catch((err) => {
  console.error('Erreur au démarrage :', err);
});