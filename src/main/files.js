'use strict';

const { app, dialog } = require('electron');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { isValidPhotoPath } = require('./specs');
const { hasImageSignature, createThumbnailer } = require('./image-utils');

const MAX_PHOTO_BYTES = 50 * 1024 * 1024;
const PHOTO_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp'];
const thumbnails = createThumbnailer({ width: 480, quality: 80 });

function photosDir() {
  return path.join(app.getPath('userData'), 'photos');
}

function absolutePhotoPath(relativePath) {
  if (!isValidPhotoPath(relativePath)) throw new Error('Chemin de photo invalide');
  return path.join(app.getPath('userData'), ...relativePath.split('/'));
}

function getThumbnail(relativePath) {
  try {
    return thumbnails.get(relativePath, absolutePhotoPath(relativePath));
  } catch {
    return null;
  }
}

async function pickVehiclePhoto(parentWindow) {
  const result = await dialog.showOpenDialog(parentWindow, {
    title: 'Choisir une photo',
    properties: ['openFile'],
    filters: [{ name: 'Images (jpg, png, webp)', extensions: ['jpg', 'jpeg', 'png', 'webp'] }]
  });
  if (result.canceled || result.filePaths.length === 0) return { canceled: true };

  const source = result.filePaths[0];
  const extension = path.extname(source).toLowerCase();
  if (!PHOTO_EXTENSIONS.includes(extension)) throw new Error('Format non pris en charge (jpg, png, webp)');

  const stats = fs.statSync(source);
  if (!stats.isFile()) throw new Error('Fichier invalide');
  if (stats.size > MAX_PHOTO_BYTES) throw new Error('Fichier trop volumineux (50 Mo maximum)');
  if (!hasImageSignature(source)) throw new Error("Le fichier n'est pas une image valide");

  fs.mkdirSync(photosDir(), { recursive: true });
  const fileName = `${crypto.randomUUID()}${extension === '.jpeg' ? '.jpg' : extension}`;
  fs.copyFileSync(source, path.join(photosDir(), fileName), fs.constants.COPYFILE_EXCL);

  const photoPath = `photos/${fileName}`;
  return { canceled: false, photo_path: photoPath, preview: getThumbnail(photoPath) };
}

function deletePhotoFile(relativePath) {
  if (!isValidPhotoPath(relativePath)) return;
  thumbnails.forget(relativePath);
  try {
    fs.unlinkSync(absolutePhotoPath(relativePath));
  } catch (err) {
    if (err.code !== 'ENOENT') console.error('Suppression de photo impossible :', err.message);
  }
}

module.exports = { pickVehiclePhoto, getThumbnail, deletePhotoFile };
