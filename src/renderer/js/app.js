'use strict';

async function init() {
  const version = await window.api.getVersion();
  document.getElementById('version').textContent = version;

  const schema = await window.api.vehicles.getSpecSchema();
  if (!schema.ok) throw new Error(schema.error);

  await MG.garage.init(schema.data);
}

init().catch((err) => {
  console.error('Erreur au démarrage :', err);
  const box = document.getElementById('message');
  box.textContent = `Erreur au démarrage : ${err.message}`;
  box.hidden = false;
});