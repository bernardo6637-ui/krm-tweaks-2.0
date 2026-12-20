'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { createEngine, startupHint } = require('./engine');
const { createStore } = require('./store');
const cleanup = require('./cleanup');
const { HP_GUID } = require('./tweaks');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'krm-eng-'));
const rm = (d) => { try { fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); } catch {} };
const K = (p, n) => `${p}|${n}`.toLowerCase();

function fakeReg(opts = {}) {
  const m = new Map();
  const r = {
    m, put(p, n, type, data) { m.set(K(p, n), { path: p, name: n, type, data }); },
    async get(p, n) { const v = m.get(K(p, n)); return v ? { exists: true, type: v.type, data: v.data } : { exists: false }; },
    async set(p, n, type, data) { if (opts.failSetAt != null && ++r.sets === opts.failSetAt) throw new Error('acesso negado'); if (!opts.ignoreWrites) m.set(K(p, n), { path: p, name: n, type, data }); },
    async del(p, n) { m.delete(K(p, n)); },
    async list(p) { return [...m.values()].filter((v) => v.path.toLowerCase() === p.toLowerCase()).map(({ name, type, data }) => ({ name, type, data })); },
    sets: 0,
  };
  return r;
}
function fakePower(active = '381b4222-f694-41f0-9685-ff5bb260df2e', schemes = [active]) {
  const p = { active, schemes: [...schemes], dups: 0,
    async getActive() { return p.active; }, async list() { return p.schemes.map((g) => ({ guid: g, name: g })); },
    async setActive(g) { p.active = g; }, async duplicate() { p.dups++; const g = 'aaaaaaaa-1111-2222-3333-444444444444'; p.schemes.push(g); return g; } };
  return p;
}
function mk(opts = {}) {
  const dir = tmp(); const reg = opts.reg || fakeReg(); const power = opts.power || fakePower();
  const store = createStore(path.join(dir, 'h.json'));
  const eng = createEngine({ reg, power, store, isAdmin: async () => !!opts.admin, restorePoint: opts.restorePoint, tempDir: opts.tempDir });
  return { dir, reg, power, store, eng };
}
const GB = 'HKCU\\Software\\Microsoft\\GameBar';

test('aplica um ajuste, guarda o original e desfaz', async () => {
  const t = mk(); t.reg.put(GB, 'AutoGameModeEnabled', 'REG_DWORD', 0);
  const r = await t.eng.applyTweak('game-mode');
  assert.equal((await t.reg.get(GB, 'AutoGameModeEnabled')).data, 1);
  assert.equal(t.eng.history()[0].status, 'applied');
  await t.eng.revert(r.entry.id);
  assert.equal((await t.reg.get(GB, 'AutoGameModeEnabled')).data, 0);
  assert.equal(t.eng.history()[0].status, 'reverted'); rm(t.dir);
});

test('se o valor não existia, desfazer apaga o valor criado', async () => {
  const t = mk(); const r = await t.eng.applyTweak('game-mode');
  assert.equal((await t.reg.get(GB, 'AutoGameModeEnabled')).exists, true);
  await t.eng.revert(r.entry.id);
  assert.equal((await t.reg.get(GB, 'AutoGameModeEnabled')).exists, false); rm(t.dir);
});

test('aplicar duas vezes não duplica nem sobrescreve o backup', async () => {
  const t = mk(); t.reg.put(GB, 'AutoGameModeEnabled', 'REG_DWORD', 0);
  await t.eng.applyTweak('game-mode'); const again = await t.eng.applyTweak('game-mode');
  assert.equal(again.already, true); assert.equal(t.eng.history().length, 1);
  const list = await t.eng.listTweaks(); assert.equal(list.find((x) => x.id === 'game-mode').applied, true); rm(t.dir);
});

test('falha no meio do ajuste: tudo volta ao que era e nada é registrado', async () => {
  const reg = fakeReg({ failSetAt: 2 }); const t = mk({ reg });
  const P = 'HKCU\\System\\GameConfigStore'; reg.put(P, 'GameDVR_Enabled', 'REG_DWORD', 1);
  await assert.rejects(t.eng.applyTweak('game-dvr'), /Não foi possível aplicar/);
  assert.equal((await reg.get(P, 'GameDVR_Enabled')).data, 1, 'o primeiro valor deve ter voltado');
  assert.equal(t.eng.history().length, 0); rm(t.dir);
});

test('se o Windows ignora a escrita, o ajuste é recusado e nada é mantido', async () => {
  const t = mk({ reg: fakeReg({ ignoreWrites: true }) });
  await assert.rejects(t.eng.applyTweak('game-mode'), /não aceitou/);
  assert.equal(t.eng.history().length, 0); rm(t.dir);
});

test('recusa mexer em valor de tipo que não sabe restaurar', async () => {
  const t = mk(); t.reg.put(GB, 'AutoGameModeEnabled', 'REG_MULTI_SZ', 'x');
  await assert.rejects(t.eng.applyTweak('game-mode'), /não consegue restaurar/);
  assert.equal((await t.reg.get(GB, 'AutoGameModeEnabled')).data, 'x'); rm(t.dir);
});

test('plano de energia: troca, restaura o anterior e cria o plano se faltar', async () => {
  const t = mk({ power: fakePower('381b4222-f694-41f0-9685-ff5bb260df2e', ['381b4222-f694-41f0-9685-ff5bb260df2e', HP_GUID]) });
  const r = await t.eng.applyTweak('power-plan'); assert.equal(t.power.active, HP_GUID);
  await t.eng.revert(r.entry.id); assert.equal(t.power.active, '381b4222-f694-41f0-9685-ff5bb260df2e');
  const t2 = mk(); const r2 = await t2.eng.applyTweak('power-plan');
  assert.equal(t2.power.dups, 1); assert.equal(t2.power.active, 'aaaaaaaa-1111-2222-3333-444444444444');
  assert.equal((await t2.eng.listTweaks()).find((x) => x.id === 'power-plan').applied, true);
  await t2.eng.revert(r2.entry.id); assert.equal(t2.power.active, '381b4222-f694-41f0-9685-ff5bb260df2e'); rm(t.dir); rm(t2.dir);
});

test('histórico persiste entre execuções', async () => {
  const t = mk(); await t.eng.applyTweak('game-mode');
  const again = createStore(path.join(t.dir, 'h.json')); assert.equal(again.list().length, 1);
  assert.ok(again.list()[0].undo.length === 1); rm(t.dir);
});

test('arquivo de histórico corrompido é preservado, não apagado', () => {
  const d = tmp(); const f = path.join(d, 'h.json'); fs.writeFileSync(f, '{quebrado');
  const s = createStore(f); assert.equal(s.list().length, 0);
  assert.ok(fs.readdirSync(d).some((n) => n.includes('corrompido'))); rm(d);
});

test('ponto de restauração: só tenta uma vez e só como administrador', async () => {
  let calls = 0; const t = mk({ admin: true, restorePoint: async () => { calls++; return 'requested'; } });
  const a = await t.eng.applyTweak('game-mode'); await t.eng.applyTweak('transparency');
  assert.equal(a.restorePoint, 'requested'); assert.equal(calls, 1);
  const t2 = mk({ admin: false }); assert.equal((await t2.eng.applyTweak('game-mode')).restorePoint, 'not_admin'); rm(t.dir); rm(t2.dir);
});

test('inicialização: lista, desativa, reativa e desfaz; itens do sistema não são alteráveis', async () => {
  const t = mk(); const RUN = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';
  t.reg.put(RUN, 'Discord', 'REG_SZ', 'C:\\Discord\\Update.exe --processStart Discord.exe');
  t.reg.put('HKLM\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', 'RtkAudUService', 'REG_SZ', 'C:\\Realtek\\a.exe');
  let l = await t.eng.startupList();
  const d = l.find((x) => x.name === 'Discord'), s = l.find((x) => x.name === 'RtkAudUService');
  assert.equal(d.enabled, true); assert.equal(d.hint.level, 'suggest'); assert.equal(s.canToggle, false); assert.equal(s.hint.level, 'protect');
  const r = await t.eng.startupSet('Discord', false);
  l = await t.eng.startupList(); assert.equal(l.find((x) => x.name === 'Discord').enabled, false);
  assert.equal((await t.eng.startupSet('Discord', false)).already, true);
  await t.eng.revert(r.entry.id); l = await t.eng.startupList(); assert.equal(l.find((x) => x.name === 'Discord').enabled, true);
  await assert.rejects(t.eng.startupSet('RtkAudUService', false), /seu usuário/); rm(t.dir);
});

test('dicas: não sugere desativar segurança nem driver', () => {
  assert.equal(startupHint('SecurityHealth', 'C:\\Windows\\System32\\SecurityHealthSystray.exe').level, 'protect');
  assert.equal(startupHint('Spotify', 'C:\\Spotify.exe').level, 'suggest');
  assert.equal(startupHint('MeuApp', 'C:\\x.exe').level, 'none');
});

test('limpeza: remove só arquivos antigos dentro da pasta temporária', async () => {
  const root = tmp(); const tdir = path.join(root, 'Temp'); fs.mkdirSync(path.join(tdir, 'sub'), { recursive: true });
  const old = path.join(tdir, 'sub', 'velho.tmp'), young = path.join(tdir, 'novo.tmp'), outside = path.join(root, 'documento.txt');
  for (const f of [old, young, outside]) fs.writeFileSync(f, 'x'.repeat(100));
  const past = new Date(Date.now() - 3 * 86400000); fs.utimesSync(old, past, past);
  const t = mk({ tempDir: tdir });
  const s = await t.eng.cleanupScan(); assert.deepEqual(s, { files: 1, bytes: 100 });
  const r = await t.eng.cleanupRun(); assert.equal(r.removed, 1);
  assert.ok(!fs.existsSync(old)); assert.ok(fs.existsSync(young)); assert.ok(fs.existsSync(outside));
  assert.ok(!fs.existsSync(path.join(tdir, 'sub')), 'pasta vazia é removida');
  assert.equal(t.eng.history()[0].type, 'cleanup'); rm(root); rm(t.dir);
});

test('limpeza: recusa pastas que não são temporárias e não segue links', async () => {
  await assert.rejects(cleanup.scan(path.join(os.homedir(), 'Documents')), /não permitida/);
  const root = tmp(); const tdir = path.join(root, 'Temp'); const target = path.join(root, 'alvo'); fs.mkdirSync(tdir); fs.mkdirSync(target);
  const keep = path.join(target, 'importante.txt'); fs.writeFileSync(keep, 'dados'); const past = new Date(Date.now() - 5 * 86400000); fs.utimesSync(keep, past, past);
  try { fs.symlinkSync(target, path.join(tdir, 'atalho'), 'dir'); } catch { rm(root); return; }   // Windows sem privilégio de link: pula
  await cleanup.run(tdir); assert.ok(fs.existsSync(keep), 'conteúdo apontado por link não pode ser apagado'); rm(root);
});
