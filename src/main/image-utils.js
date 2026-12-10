'use strict';

const { nativeImage } = require('electron');
const fs = require('fs');

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function readHeader(filePath, length = 12) {
  const fd = fs.openSync(filePath, 'r');
  try {
    const header = Buffer.alloc(length);
    fs.readSync(fd, header, 0, length, 0);
    return header;
  } finally {
    fs.closeSync(fd);
  }
}

function hasImageSignature(filePath) {
  const header = readHeader(filePath);
  const isJpeg = header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff;
  const isPng = header.subarray(0, 8).equals(PNG_SIGNATURE);
  const isWebp = header.toString('ascii', 0, 4) === 'RIFF' && header.toString('ascii', 8, 12) === 'WEBP';
  return isJpeg || isPng || isWebp;
}

function hasPdfSignature(filePath) {
  return readHeader(filePath).toString('ascii', 0, 4) === '%PDF';
}

// Miniatures JPEG en data URL ; le cache se renouvelle quand le fichier change.
function createThumbnailer({ width, quality }) {
  const cache = new Map();
  return {
    get(key, absolutePath) {
      try {
        const mtime = fs.statSync(absolutePath).mtimeMs;
        const cached = cache.get(key);
        if (cached && cached.mtime === mtime) return cached.dataUrl;
        const image = nativeImage.createFromPath(absolutePath);
        if (image.isEmpty()) return null;
        const resized = image.resize({ width, quality: 'good' });
        const dataUrl = `data:image/jpeg;base64,${resized.toJPEG(quality).toString('base64')}`;
        cache.set(key, { mtime, dataUrl });
        return dataUrl;
      } catch {
        return null;
      }
    },
    forget(key) {
      cache.delete(key);
    }
  };
}

module.exports = { hasImageSignature, hasPdfSignature, createThumbnailer };
