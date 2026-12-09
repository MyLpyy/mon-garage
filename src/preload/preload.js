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
  },
  logs: {
    list: (vehicleId, filters) => call('logs:list', vehicleId, filters),
    summary: (vehicleId) => call('logs:summary', vehicleId),
    types: (vehicleId) => call('logs:types', vehicleId),
    create: (vehicleId, input) => call('logs:create', vehicleId, input),
    update: (logId, input) => call('logs:update', logId, input),
    remove: (logId) => call('logs:remove', logId)
  },
  plans: {
    list: (vehicleId) => call('plans:list', vehicleId),
    create: (vehicleId, input) => call('plans:create', vehicleId, input),
    update: (planId, input) => call('plans:update', planId, input),
    remove: (planId) => call('plans:remove', planId),
    markDone: (planId, input) => call('plans:mark-done', planId, input)
  },
  goals: {
    list: (vehicleId) => call('goals:list', vehicleId),
    create: (vehicleId, input) => call('goals:create', vehicleId, input),
    update: (goalId, input) => call('goals:update', goalId, input),
    remove: (goalId) => call('goals:remove', goalId)
  },
  parts: {
    create: (goalId, input) => call('parts:create', goalId, input),
    update: (partId, input) => call('parts:update', partId, input),
    remove: (partId) => call('parts:remove', partId),
    addToHistory: (partId, input) => call('parts:add-to-history', partId, input)
  },
  dashboard: {
    get: (vehicleId) => call('dashboard:get', vehicleId === undefined ? null : vehicleId)
  },
  attachments: {
    stage: () => call('attachments:stage'),
    discard: (tokens) => call('attachments:discard', tokens),
    open: (id) => call('attachments:open', id)
  },
  documents: {
    list: (vehicleId) => call('documents:list', vehicleId),
    add: (vehicleId) => call('documents:add', vehicleId),
    remove: (id) => call('documents:remove', id)
  },
  exporter: {
    vehicle: (vehicleId) => call('export:vehicle', vehicleId)
  },
  backup: {
    create: () => call('backup:create'),
    pick: () => call('backup:pick'),
    restore: (token) => call('backup:restore', token),
    discard: (token) => call('backup:discard', token),
    reload: () => call('backup:reload')
  }
});