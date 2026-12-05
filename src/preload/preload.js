'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  getVersion: () => ipcRenderer.invoke('app:get-version'),
  openExternal: (url) => {
    if (typeof url !== 'string') return Promise.resolve({ ok: false, error: 'URL invalide' });
    return ipcRenderer.invoke('shell:open-external', url);
  }
});