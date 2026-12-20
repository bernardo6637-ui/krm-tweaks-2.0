export const state = {
  user: null, hw: null, hwError: null, machineId: null, serverUrl: '', info: null,
  samples: [],        // últimas amostras de métricas (60 s)
  lastMetrics: null, bootNotice: null,
};
export const MAX_SAMPLES = 60;
export async function api(method, path, body, opts) { return window.krm.api(method, path, body, opts); }
