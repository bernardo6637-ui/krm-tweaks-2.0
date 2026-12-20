'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { createApp } = require('../index');

let server, base, db, dir;
const ADMIN_PW = 'senha-de-teste-123';
const HW_A = 'hwid-aaaaaaaaaaaa', HW_B = 'hwid-bbbbbbbbbbbb';

async function call(method, url, body, token) {
  const r = await fetch(base + url, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, data: await r.json().catch(() => ({})) };
}
let adminToken;
async function newKey(opts = {}) {
  const r = await call('POST', '/api/admin/keys', opts, adminToken);
  assert.equal(r.status, 201); return r.data.keys[0].key;
}

before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'krm-'));
  const created = await createApp({ dataDir: dir, adminUser: 'krm', adminPassword: ADMIN_PW, silent: true, noRateLimit: true });
  db = created.db;
  await new Promise((ok) => { server = created.app.listen(0, '127.0.0.1', ok); });
  base = `http://127.0.0.1:${server.address().port}`;
  const r = await call('POST', '/api/auth/login', { username: 'krm', password: ADMIN_PW, hwid: HW_A });
  adminToken = r.data.token;
});
after(() => {
  server.close();
  try { db.close(); } catch {}   // no Windows, um arquivo aberto não pode ser apagado
  try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); } catch {}
});

test('admin inicial entra e a senha nunca fica em texto puro no banco', async () => {
  assert.ok(adminToken);
  const row = db.prepare("SELECT pass_hash FROM users WHERE username='krm'").get();
  assert.ok(row.pass_hash.startsWith('scrypt$'));
  assert.ok(!row.pass_hash.includes(ADMIN_PW));
});

test('cadastro sem key válida é recusado', async () => {
  const r = await call('POST', '/api/auth/register', { username: 'joao', password: 'abcdefgh1', key: 'KRM-AAAA-BBBB-CCCC-DDDD', hwid: HW_A });
  assert.equal(r.status, 400); assert.equal(r.data.error, 'invalid_key');
});

test('usuário comum não acessa rotas administrativas', async () => {
  const key = await newKey();
  const reg = await call('POST', '/api/auth/register', { username: 'maria', password: 'abcdefgh1', key, hwid: HW_A });
  assert.equal(reg.status, 201);
  const r = await call('GET', '/api/admin/users', null, reg.data.token);
  assert.equal(r.status, 403);
  assert.equal((await call('GET', '/api/admin/users')).status, 401);
});

test('key de uso único não pode ser reutilizada', async () => {
  const key = await newKey({ maxUses: 1 });
  assert.equal((await call('POST', '/api/auth/register', { username: 'u_um', password: 'abcdefgh1', key, hwid: HW_A })).status, 201);
  const again = await call('POST', '/api/auth/register', { username: 'u_dois', password: 'abcdefgh1', key, hwid: HW_B });
  assert.equal(again.status, 400); assert.equal(again.data.error, 'invalid_key');
});

test('cadastros simultâneos com a mesma key: só um vence', async () => {
  const key = await newKey({ maxUses: 1 });
  const rs = await Promise.all([1, 2, 3, 4].map((i) => call('POST', '/api/auth/register', { username: `race${i}`, password: 'abcdefgh1', key, hwid: HW_A })));
  assert.equal(rs.filter((r) => r.status === 201).length, 1);
});

test('key de múltiplos usos respeita o limite', async () => {
  const key = await newKey({ maxUses: 2 });
  const s = [];
  for (const n of ['mul1', 'mul2', 'mul3']) s.push((await call('POST', '/api/auth/register', { username: n, password: 'abcdefgh1', key, hwid: HW_A })).status);
  assert.deepEqual(s, [201, 201, 400]);
});

test('key revogada não ativa conta', async () => {
  const r = await call('POST', '/api/admin/keys', {}, adminToken);
  const { id, key } = r.data.keys[0];
  assert.equal((await call('POST', `/api/admin/keys/${id}/revoke`, null, adminToken)).status, 200);
  assert.equal((await call('POST', '/api/auth/register', { username: 'rev', password: 'abcdefgh1', key, hwid: HW_A })).status, 400);
});

test('key é aceita com formatação diferente (minúsculas, sem hífens)', async () => {
  const key = await newKey();
  const loose = key.toLowerCase().replaceAll('-', ' ');
  assert.equal((await call('POST', '/api/auth/register', { username: 'fmt', password: 'abcdefgh1', key: loose, hwid: HW_A })).status, 201);
});

test('a key completa não é guardada no banco', async () => {
  const key = await newKey();
  const rows = JSON.stringify(db.prepare('SELECT * FROM keys').all());
  assert.ok(!rows.includes(key));
});

test('usuário duplicado é recusado sem consumir a key', async () => {
  const key = await newKey();
  const r = await call('POST', '/api/auth/register', { username: 'MARIA', password: 'abcdefgh1', key, hwid: HW_A });
  assert.equal(r.status, 409);
  assert.equal((await call('POST', '/api/auth/register', { username: 'maria2', password: 'abcdefgh1', key, hwid: HW_A })).status, 201);
});

test('login: senha errada, bloqueio por tentativas e HWID', async () => {
  assert.equal((await call('POST', '/api/auth/login', { username: 'maria', password: 'errada123', hwid: HW_A })).status, 401);
  assert.equal((await call('POST', '/api/auth/login', { username: 'maria', password: 'abcdefgh1', hwid: HW_A })).status, 200);
  const other = await call('POST', '/api/auth/login', { username: 'maria', password: 'abcdefgh1', hwid: HW_B });
  assert.equal(other.status, 403); assert.equal(other.data.error, 'hwid_mismatch');
  for (let i = 0; i < 5; i++) await call('POST', '/api/auth/login', { username: 'u_um', password: 'x'.repeat(9), hwid: HW_A });
  const locked = await call('POST', '/api/auth/login', { username: 'u_um', password: 'abcdefgh1', hwid: HW_A });
  assert.equal(locked.status, 429);
});

test('admin bloqueia, desbloqueia e libera HWID; sessão cai na hora', async () => {
  const users = (await call('GET', '/api/admin/users', null, adminToken)).data.users;
  const maria = users.find((u) => u.username === 'maria');
  const login = await call('POST', '/api/auth/login', { username: 'maria', password: 'abcdefgh1', hwid: HW_A });
  assert.equal((await call('GET', '/api/auth/me', null, login.data.token)).status, 200);
  await call('POST', `/api/admin/users/${maria.id}/block`, null, adminToken);
  assert.equal((await call('GET', '/api/auth/me', null, login.data.token)).status, 401); // bloquear derruba a sessão
  assert.equal((await call('POST', '/api/auth/login', { username: 'maria', password: 'abcdefgh1', hwid: HW_A })).data.error, 'blocked');
  await call('POST', `/api/admin/users/${maria.id}/unblock`, null, adminToken);
  await call('POST', `/api/admin/users/${maria.id}/reset-hwid`, null, adminToken);
  assert.equal((await call('POST', '/api/auth/login', { username: 'maria', password: 'abcdefgh1', hwid: HW_B })).status, 200);
});

test('licença com validade expira e pode ser estendida pelo admin', async () => {
  const key = await newKey({ durationDays: 1 });
  const reg = await call('POST', '/api/auth/register', { username: 'temp', password: 'abcdefgh1', key, hwid: HW_A });
  assert.ok(reg.data.user.licenseExpiresAt > Date.now());
  db.prepare("UPDATE users SET license_expires_at=? WHERE username='temp'").run(Date.now() - 1000);
  assert.equal((await call('GET', '/api/auth/me', null, reg.data.token)).data.error, 'license_expired');
  const id = reg.data.user.id;
  await call('POST', `/api/admin/users/${id}/extend`, { days: 30 }, adminToken);
  assert.equal((await call('POST', '/api/auth/login', { username: 'temp', password: 'abcdefgh1', hwid: HW_A })).status, 200);
});

test('key com prazo de ativação vencido é recusada', async () => {
  const r = await call('POST', '/api/admin/keys', { redeemByDays: 1 }, adminToken);
  db.prepare('UPDATE keys SET redeem_by=? WHERE id=?').run(Date.now() - 1, r.data.keys[0].id);
  assert.equal((await call('POST', '/api/auth/register', { username: 'late', password: 'abcdefgh1', key: r.data.keys[0].key, hwid: HW_A })).status, 400);
});

test('troca de senha invalida a sessão antiga; admin não é alterável', async () => {
  const login = await call('POST', '/api/auth/login', { username: 'fmt', password: 'abcdefgh1', hwid: HW_A });
  const ch = await call('POST', '/api/auth/change-password', { current: 'abcdefgh1', next: 'nova-senha-99' }, login.data.token);
  assert.equal(ch.status, 200);
  assert.equal((await call('GET', '/api/auth/me', null, login.data.token)).status, 401);
  const adminRow = db.prepare("SELECT id FROM users WHERE role='admin'").get();
  assert.equal((await call('POST', `/api/admin/users/${adminRow.id}/block`, null, adminToken)).status, 403);
});

test('histórico de ativações e auditoria registram os eventos', async () => {
  const a = (await call('GET', '/api/admin/activations', null, adminToken)).data.activations;
  assert.ok(a.length >= 5 && a[0].username && a[0].key_hint);
  const au = (await call('GET', '/api/admin/audit', null, adminToken)).data.audit;
  assert.ok(au.some((x) => x.action === 'keys_created') && au.some((x) => x.action === 'user_block'));
});
