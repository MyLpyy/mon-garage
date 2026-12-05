'use strict';

const { app, dialog, nativeImage } = require('electron');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { isValidPhotoPath } = require('./specs');

const MAX_PHOTO_BYTES = 50 * 1024 * 1024;
const PHOTO_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp'];
const thumbnailCache = new Map();

function photosDir() {
  return path.join(app.getPath('userData'), 'photos');
}

function absolutePhotoPath(relativePath) {
  if (!isValidPhotoPath(relativePath)) throw new Error('Chemin de photo invalide');
  return path.join(app.getPath('userData'), ...relativePath.split('/'));
}

function looksLikeImage(filePath) {
  const fd = fs.openSync(filePath, 'r');
  try {
    const header = Buffer.alloc(12);
    fs.readSync(fd, header, 0, 12, 0);
    const isJpeg = header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff;
    const isPng = header.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    const isWebp = header.toString('ascii', 0, 4) === 'RIFF' && header.toString('ascii', 8, 12) === 'WEBP';
    return isJpeg || isPng || isWebp;
  } finally {
    fs.closeSync(fd);
  }
}

function getThumbnail(relativePath) {
  try {
    const absolute = absolutePhotoPath(relativePath);
    const mtime = fs.statSync(absolute).mtimeMs;
    const cached = thumbnailCache.get(relativePath);
    if (cached && cached.mtime === mtime) return cached.dataUrl;

    const image = nativeImage.createFromPath(absolute);
    if (image.isEmpty()) return null;
    const resized = image.resize({ width: 480, quality: 'good' });
    const dataUrl = `data:image/jpeg;base64,${resized.toJPEG(80).toString('base64')}`;
    thumbnailCache.set(relativePath, { mtime, dataUrl });
    return dataUrl;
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
  if (!looksLikeImage(source)) throw new Error("Le fichier n'est pas une image valide");

  fs.mkdirSync(photosDir(), { recursive: true });
  const fileName = `${crypto.randomUUID()}${extension === '.jpeg' ? '.jpg' : extension}`;
  fs.copyFileSync(source, path.join(photosDir(), fileName), fs.constants.COPYFILE_EXCL);

  const photoPath = `photos/${fileName}`;
  return { canceled: false, photo_path: photoPath, preview: getThumbnail(photoPath) };
}

function deletePhotoFile(relativePath) {
  if (!isValidPhotoPath(relativePath)) return;
  thumbnailCache.delete(relativePath);
  try {
    fs.unlinkSync(absolutePhotoPath(relativePath));
  } catch (err) {
    if (err.code !== 'ENOENT') console.error('Suppression de photo impossible :', err.message);
  }
}

module.exports = { pickVehiclePhoto, getThumbnail, deletePhotoFile };