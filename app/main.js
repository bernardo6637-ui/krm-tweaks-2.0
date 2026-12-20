'use strict';
const { app, BrowserWindow, ipcMain, safeStorage, net, shell, protocol } = require('electron');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
const fs = require('node:fs');
const { scan, machineId } = require('./scanner');
const { startMetrics } = require('./scanner/metrics');
const { createEngine, TWEAKS } = require('./engine/engine');
const { createStore } = require('./engine/store');

if (!app.requestSingleInstanceLock()) app.quit();

// A interface é servida por um protocolo próprio (krm://app/...): permite módulos ES e uma CSP estrita.
protocol.registerSchemesAsPrivileged([{ scheme: 'krm', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
const RENDERER_DIR = path.join(__dirname, 'renderer');

const userFile = (n) => path.join(app.getPath('userData'), n);
const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };

let win, stopMetrics = null, token = null;

// ---------- configuração (URL do servidor de licenças) ----------
function config() {
  const def = readJson(path.join(__dirname, 'config.default.json'), { serverUrl: 'http://localhost:3000' });
  const user = readJson(userFile('config.json'), {});
  return { serverUrl: process.env.KRM_SERVER_URL || user.serverUrl || def.serverUrl };
}
function validServerUrl(u) { try { const p = new URL(u); return p.protocol === 'https:' || p.protocol === 'http:'; } catch { return false; } }

// ---------- sessão: token criptografado com o cofre do Windows (DPAPI) ----------
function loadToken() {
  if (token) return token;
  try {
    const f = userFile('session.bin');
    if (fs.existsSync(f) && safeStorage.isEncryptionAvailable()) token = safeStorage.decryptString(fs.readFileSync(f));
  } catch { token = null; }
  return token;
}
function saveToken(t, persist) {
  token = t;
  const f = userFile('session.bin');
  try {
    if (t && persist && safeStorage.isEncryptionAvailable()) fs.writeFileSync(f, safeStorage.encryptString(t), { mode: 0o600 });
    else if (fs.existsSync(f)) fs.unlinkSync(f);
  } catch {}
}

async function apiRequest({ method = 'GET', path: p, body, opts = {} }) {
  if (typeof p !== 'string' || !p.startsWith('/api/')) return { status: 0, data: { error: 'bad_path', message: 'Rota inválida.' } };
  const base = config().serverUrl.replace(/\/+$/, '');
  const headers = { 'content-type': 'application/json' };
  const t = loadToken(); if (t) headers.authorization = `Bearer ${t}`;
  try {
    const res = await net.fetch(base + p, { method, headers, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(12000) });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.token) { saveToken(data.token, !!opts.remember); delete data.token; }   // o token nunca chega à interface
    if (res.status === 401 && t) saveToken(null, false);
    if (p === '/api/auth/logout') saveToken(null, false);
    return { status: res.status, data };
  } catch (e) {
    return { status: 0, data: { error: 'network', message: `Não foi possível falar com o servidor de licenças (${base}).` } };
  }
}

// ---------- motor de ajustes (somente Windows) ----------
let engine = null;
function getEngine() {
  if (!engine) {
    const w = require('./engine/windows');
    engine = createEngine({ reg: w.reg, power: w.power, isAdmin: w.isAdmin, restorePoint: w.restorePoint, store: createStore(userFile('krm-historico.json')) });
  }
  return engine;
}
const METHODS = {
  'tweaks.list': (e) => e.listTweaks(),
  'tweaks.apply': (e, id) => { if (!Object.hasOwn(TWEAKS, id)) throw Object.assign(new Error('Ajuste desconhecido.'), { user: true }); return e.applyTweak(id); },
  'history.list': (e) => e.history(),
  'history.revert': (e, id) => e.revert(Number(id)),
  'cleanup.scan': (e) => e.cleanupScan(),
  'cleanup.run': (e) => e.cleanupRun(),
  'startup.list': (e) => e.startupList(),
  'startup.set': (e, a) => e.startupSet(String(a && a.name), !!(a && a.enabled)),
};
async function engineInvoke(method, arg) {
  if (!Object.hasOwn(METHODS, method)) return { ok: false, message: 'Operação inválida.' };
  if (process.platform !== 'win32') return { ok: false, unsupported: true, message: 'Os ajustes só funcionam no Windows.' };
  try { return { ok: true, data: await METHODS[method](getEngine(), arg) }; }
  catch (e) { return { ok: false, message: e.user ? e.message : `Erro inesperado: ${e.message}` }; }
}

function createWindow() {
  win = new BrowserWindow({
    width: 1280, height: 800, minWidth: 1020, minHeight: 660, frame: false, backgroundColor: '#060506', show: false,
    icon: path.join(__dirname, '..', 'build', 'icon.png'), title: 'KRM TWEAKS',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false },
  });
  win.once('ready-to-show', () => win.show());
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.session.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
  win.loadURL('krm://app/index.html');
}

app.whenReady().then(() => {
  protocol.handle('krm', (req) => {
    const rel = decodeURIComponent(new URL(req.url).pathname);
    const full = path.normalize(path.join(RENDERER_DIR, rel === '/' ? 'index.html' : rel));
    if (!full.startsWith(RENDERER_DIR + path.sep)) return new Response('Proibido', { status: 403 });   // bloqueia ../
    return net.fetch(pathToFileURL(full).toString());
  });
  ipcMain.handle('win:min', () => win.minimize());
  ipcMain.handle('win:max', () => (win.isMaximized() ? win.unmaximize() : win.maximize()));
  ipcMain.handle('win:close', () => win.close());
  ipcMain.handle('cfg:get', () => config());
  ipcMain.handle('cfg:setServer', (_e, url) => {
    if (!validServerUrl(url)) return { ok: false, message: 'Endereço inválido. Use http:// ou https://.' };
    fs.writeFileSync(userFile('config.json'), JSON.stringify({ ...readJson(userFile('config.json'), {}), serverUrl: url.replace(/\/+$/, '') }));
    return { ok: true };
  });
  ipcMain.handle('api:request', (_e, req) => apiRequest(req || {}));
  ipcMain.handle('session:has', () => !!loadToken());
  ipcMain.handle('hw:id', () => machineId());
  ipcMain.handle('hw:scan', async () => { try { return { ok: true, data: await scan() }; } catch (e) { return { ok: false, message: String(e.message || e) }; } });
  ipcMain.handle('metrics:start', () => { if (!stopMetrics) stopMetrics = startMetrics((s) => { if (win && !win.isDestroyed()) win.webContents.send('metrics', s); }); });
  ipcMain.handle('metrics:stop', () => { if (stopMetrics) { stopMetrics(); stopMetrics = null; } });
  ipcMain.handle('engine:invoke', (_e, method, arg) => engineInvoke(method, arg));
  ipcMain.handle('app:info', () => ({ version: app.getVersion(), platform: process.platform, electron: process.versions.electron }));
  createWindow();
});
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.on('before-quit', () => { if (stopMetrics) stopMetrics(); });
app.on('window-all-closed', () => app.quit());
