'use strict';

const { contextBridge, ipcRenderer } = require('electron');

const call = (channel, ...args) => ipcRenderer.invoke(channel, ...args);

contextBridge.exposeInMainWorld('api', {
  getVersion: () => call('app:get-version'),
  getDbStatus: () => call('db:get-status'),
  openExternal: (url) => {
    if (typeof url !== 'string') return Promise.resolve({ ok: false, error: 'URL invalide' });
    return call('shell:open-external', url);
  },
  vehicles: {
    getSpecSchema: () => call('vehicles:get-spec-schema'),
    list: () => call('vehicles:list'),
    get: (id) => call('vehicles:get', id),
    create: (input) => call('vehicles:create', input),
    update: (id, input) => call('vehicles:update', id, input),
    remove: (id) => call('vehicles:remove', id),
    pickPhoto: () => call('vehicles:pick-photo'),
    discardPhoto: (photoPath) => call('vehicles:discard-photo', photoPath)
  }
});