'use strict';
// Adaptadores reais do Windows (usados pelo app instalado). O motor em engine.js é testado com versões falsas destes.
const path = require('node:path');
const { execFile } = require('node:child_process');

const script = (n) => path.join(__dirname, n).replace('app.asar', 'app.asar.unpacked');
function run(cmd, args, timeout = 20000) {
  return new Promise((resolve, reject) => execFile(cmd, args, { windowsHide: true, timeout, encoding: 'utf8', maxBuffer: 4 * 1024 * 1024 },
    (e, stdout, stderr) => (e ? reject(Object.assign(e, { stdout, stderr })) : resolve(stdout))));
}
async function ps(op) {
  const b64 = Buffer.from(JSON.stringify(op), 'utf8').toString('base64');
  const out = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script('reg.ps1'), b64]);
  const i = out.indexOf('{'); if (i < 0) throw new Error('Resposta inválida do Windows.');
  const r = JSON.parse(out.slice(i)); if (!r.ok) throw new Error(r.error || 'Falha no registro.'); return r;
}

const reg = {
  async get(p, n) { const r = await ps({ op: 'get', path: p, name: n }); return r.exists ? { exists: true, type: r.type, data: r.data } : { exists: false }; },
  async set(p, n, type, value) { await ps({ op: 'set', path: p, name: n, type, value }); },
  async del(p, n) { await ps({ op: 'del', path: p, name: n }); },
  async list(p) { return (await ps({ op: 'list', path: p })).items || []; },
};

const GUID = /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/i;
const power = {
  async getActive() { const m = GUID.exec(await run('powercfg.exe', ['/getactivescheme'])); if (!m) throw new Error('Não foi possível ler o plano de energia atual.'); return m[0].toLowerCase(); },
  async list() { return (await run('powercfg.exe', ['/list'])).split(/\r?\n/).map((l) => { const m = GUID.exec(l); return m ? { guid: m[0].toLowerCase(), name: l } : null; }).filter(Boolean); },
  async setActive(g) { await run('powercfg.exe', ['/setactive', g]); },
  async duplicate(g) { const m = GUID.exec(await run('powercfg.exe', ['/duplicatescheme', g])); if (!m) throw new Error('Não foi possível criar o plano Alto desempenho neste PC.'); return m[0].toLowerCase(); },
};

// Administrador = nível de integridade "Alto" (S-1-16-12288).
async function isAdmin() { try { return (await run('whoami.exe', ['/groups'])).includes('S-1-16-12288'); } catch { return false; } }
// O Windows costuma limitar a 1 ponto a cada 24 h; nesse caso ele apenas avisa e não cria outro.
async function restorePoint() {
  await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', "Checkpoint-Computer -Description 'KRM TWEAKS' -RestorePointType 'MODIFY_SETTINGS'"], 90000);
  return 'requested';
}
module.exports = { reg, power, isAdmin, restorePoint };
