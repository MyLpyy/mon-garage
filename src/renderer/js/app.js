'use strict';

async function init() {
  const version = await window.api.getVersion();
  document.getElementById('version').textContent = version;

  const schema = await window.api.vehicles.getSpecSchema();
  if (!schema.ok) throw new Error(schema.error);

  MG.fiche.init(schema.data);
  await MG.garage.init(schema.data);

  document.getElementById('nav-garage').addEventListener('click', () => {
    if (MG.dashboard.isOpen()) MG.dashboard.close();
    else if (MG.backup.isOpen()) MG.backup.close();
    else if (MG.fiche.isOpen()) MG.fiche.close();
  });

  document.getElementById('nav-dashboard').addEventListener('click', () => MG.dashboard.open());
  document.getElementById('nav-sauvegarde').addEventListener('click', () => MG.backup.open());
}

init().catch((err) => {
  console.error('Erreur au démarrage :', err);
  const box = document.getElementById('message');
  box.textContent = `Erreur au démarrage : ${err.message}`;
  box.hidden = false;
});
