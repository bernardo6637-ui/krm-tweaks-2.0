'use strict';
const { contextBridge, ipcRenderer } = require('electron');
const call = (ch, ...a) => ipcRenderer.invoke(ch, ...a);

// A interface só enxerga esta API mínima. Tokens de sessão ficam no processo principal.
contextBridge.exposeInMainWorld('krm', {
  win: { minimize: () => call('win:min'), toggleMaximize: () => call('win:max'), close: () => call('win:close') },
  config: { get: () => call('cfg:get'), setServerUrl: (u) => call('cfg:setServer', u) },
  api: (method, path, body, opts) => call('api:request', { method, path, body, opts }),
  hasSession: () => call('session:has'),
  hw: {
    machineId: () => call('hw:id'),
    scan: () => call('hw:scan'),
    startMetrics: () => call('metrics:start'),
    stopMetrics: () => call('metrics:stop'),
    onMetrics: (cb) => { const h = (_e, s) => cb(s); ipcRenderer.on('metrics', h); return () => ipcRenderer.removeListener('metrics', h); },
  },
  engine: (method, arg) => call('engine:invoke', method, arg),
  app: { info: () => call('app:info') },
});
