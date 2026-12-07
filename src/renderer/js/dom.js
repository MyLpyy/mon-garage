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