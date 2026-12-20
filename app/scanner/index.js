'use strict';
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFile } = require('node:child_process');
const { normalize } = require('./normalize');
const fixture = require('./fixture');

const IS_WIN = process.platform === 'win32';
// Dentro do instalador, os .ps1 ficam fora do .asar (asarUnpack).
const scriptPath = (name) => path.join(__dirname, name).replace('app.asar', 'app.asar.unpacked');

function run(cmd, args, timeout = 30000) {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { timeout, windowsHide: true, maxBuffer: 8 * 1024 * 1024, encoding: 'utf8' },
      (e, stdout, stderr) => (e ? reject(Object.assign(e, { stderr })) : resolve(stdout)));
  });
}
const psArgs = (file) => ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', file];

// nvidia-smi só existe com driver NVIDIA; é a fonte mais confiável de VRAM, driver e temperatura.
let nvidiaPath;
async function findNvidiaSmi() {
  if (nvidiaPath !== undefined) return nvidiaPath;
  const candidates = IS_WIN
    ? ['nvidia-smi', 'C:\\Windows\\System32\\nvidia-smi.exe', 'C:\\Program Files\\NVIDIA Corporation\\NVSMI\\nvidia-smi.exe']
    : ['nvidia-smi'];
  for (const c of candidates) {
    try { await run(c, ['-L'], 4000); nvidiaPath = c; return c; } catch {}
  }
  nvidiaPath = null; return null;
}
async function nvidiaInfo() {
  const exe = await findNvidiaSmi(); if (!exe) return null;
  try {
    const out = await run(exe, ['--query-gpu=name,driver_version,memory.total', '--format=csv,noheader,nounits'], 8000);
    const [name, driver, mem] = out.trim().split('\n')[0].split(',').map((s) => s.trim());
    return { name, driver, vramBytes: Math.round(parseFloat(mem) * 1024 * 1024) };
  } catch { return null; }
}

async function scan() {
  if (!IS_WIN) return normalize(fixture, { simulated: true, hostname: os.hostname() });
  const out = await run('powershell.exe', psArgs(scriptPath('scan.ps1')), 60000);
  const start = out.indexOf('{');
  if (start < 0) throw new Error('O scanner não retornou dados.');
  const raw = JSON.parse(out.slice(start));
  return normalize(raw, { nvidia: await nvidiaInfo(), hostname: os.hostname() });
}

// ID estável do computador: hash do MachineGuid do Windows (não expõe o GUID original).
async function machineId() {
  let base = null;
  if (IS_WIN) {
    try {
      const out = await run('reg.exe', ['query', 'HKLM\\SOFTWARE\\Microsoft\\Cryptography', '/v', 'MachineGuid'], 8000);
      const m = /MachineGuid\s+REG_SZ\s+([0-9a-fA-F-]{16,})/.exec(out); if (m) base = m[1];
    } catch {}
  }
  if (!base) base = `dev-${os.hostname()}-${os.userInfo().username}`;
  return crypto.createHash('sha256').update(`krm-tweaks|${base}`).digest('hex').slice(0, 40);
}

module.exports = { scan, machineId, findNvidiaSmi, run, psArgs, scriptPath, IS_WIN };
