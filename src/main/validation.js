'use strict';

const MAX_ID = Number.MAX_SAFE_INTEGER;

function validateId(value, label) {
  if (!Number.isInteger(value) || value < 1 || value > MAX_ID) {
    throw new Error(`${label} invalide`);
  }
  return value;
}

function text(value, label, max, required) {
  if (value === undefined || value === null || value === '') {
    if (required) throw new Error(`${label} obligatoire`);
    return null;
  }
  if (typeof value !== 'string') throw new Error(`${label} invalide`);
  const clean = value.trim();
  if (clean === '') {
    if (required) throw new Error(`${label} obligatoire`);
    return null;
  }
  if (clean.length > max) throw new Error(`${label} trop long (${max} caractères maximum)`);
  return clean;
}

module.exports = { validateId, text };
