'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const express = require('express');
const rateLimit = require('express-rate-limit');
const { openDb, tx } = require('./db');
const S = require('./security');

const VERSION = '1.0.0';
const DAY = 86400000;
const TOKEN_TTL = 12 * 3600 * 1000;
const USER_RE = /^[a-zA-Z0-9_.-]{3,24}$/;

function loadSecret(dataDir) {
  if (process.env.KRM_SECRET && process.env.KRM_SECRET.length >= 32) return process.env.KRM_SECRET;
  const f = path.join(dataDir, 'server.secret');
  if (fs.existsSync(f)) return fs.readFileSync(f, 'utf8').trim();
  const s = crypto.randomBytes(48).toString('hex');
  fs.writeFileSync(f, s, { mode: 0o600 });
  return s;
}

async function createApp(opts = {}) {
  const dataDir = opts.dataDir || process.env.KRM_DATA_DIR || path.join(__dirname, 'data');
  fs.mkdirSync(dataDir, { recursive: true });
  const secret = loadSecret(dataDir);
  const db = openDb(path.join(dataDir, 'krm.sqlite'));
  const log = opts.silent ? () => {} : console.log;

  // ---- conta admin inicial: a senha vem do ambiente, nunca do código ----
  const adminUser = opts.adminUser || process.env.KRM_ADMIN_USER || 'krm';
  const hasAdmin = db.prepare("SELECT 1 FROM users WHERE role='admin' LIMIT 1").get();
  if (!hasAdmin) {
    let pw = opts.adminPassword || process.env.KRM_ADMIN_PASSWORD;
    let generated = false;
    if (!pw) { pw = crypto.randomBytes(12).toString('base64url'); generated = true; }
    db.prepare("INSERT INTO users (username, pass_hash, role, created_at) VALUES (?,?, 'admin', ?)")
      .run(adminUser, await S.hashPassword(pw), Date.now());
    log(`[krm] Conta admin "${adminUser}" criada.`);
    if (generated) log(`[krm] KRM_ADMIN_PASSWORD não definida. Senha gerada (mostrada só agora): ${pw}`);
  }

  const audit = (actor, action, target, ip, detail) =>
    db.prepare('INSERT INTO audit (ts, actor, action, target, ip, detail) VALUES (?,?,?,?,?,?)')
      .run(Date.now(), actor || null, action, target == null ? null : String(target), ip || null, detail ? JSON.stringify(detail) : null);

  // ---- proteção contra tentativas de senha (por usuário+IP) ----
  const fails = new Map();
  const LOCK_AFTER = 5, LOCK_MS = 15 * 60 * 1000;
  const failKey = (u, ip) => `${String(u).toLowerCase()}|${ip}`;
  const isLocked = (k) => { const f = fails.get(k); return f && f.count >= LOCK_AFTER && Date.now() < f.until; };
  const addFail = (k) => {
    let f = fails.get(k) || { count: 0, until: 0 };
    if (Date.now() > f.until) f = { count: 0, until: 0 }; // janela anterior já expirou
    f.count++; f.until = Date.now() + LOCK_MS; fails.set(k, f);
  };

  const app = express();
  if (process.env.KRM_TRUST_PROXY) app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '32kb' }));
  app.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

  const limiter = (max) => rateLimit({
    windowMs: 15 * 60 * 1000, max: opts.noRateLimit ? 100000 : max, standardHeaders: true, legacyHeaders: false,
    message: { error: 'rate_limited', message: 'Muitas tentativas. Aguarde alguns minutos.' },
  });

  const err = (res, status, code, message) => res.status(status).json({ error: code, message });
  const publicUser = (u) => ({
    id: u.id, username: u.username, role: u.role, status: u.status,
    licenseExpiresAt: u.license_expires_at, createdAt: u.created_at, lastLoginAt: u.last_login_at,
  });
  const licenseExpired = (u) => u.role !== 'admin' && u.license_expires_at != null && u.license_expires_at < Date.now();
  const issue = (u) => S.signToken({ uid: u.id, tv: u.token_version, exp: Date.now() + TOKEN_TTL }, secret);

  // ---- autenticação em toda requisição protegida ----
  function auth(req, res, next) {
    const m = /^Bearer (.+)$/.exec(req.get('authorization') || '');
    const p = m && S.verifyToken(m[1], secret);
    if (!p) return err(res, 401, 'unauthorized', 'Sessão inválida ou expirada. Entre novamente.');
    const u = db.prepare('SELECT * FROM users WHERE id=?').get(p.uid);
    if (!u || u.token_version !== p.tv) return err(res, 401, 'unauthorized', 'Sessão inválida ou expirada. Entre novamente.');
    if (u.status === 'blocked') return err(res, 403, 'blocked', 'Esta conta está bloqueada. Fale com o suporte.');
    if (licenseExpired(u)) return err(res, 403, 'license_expired', 'Sua licença expirou. Ative uma nova key.');
    req.user = u; next();
  }
  const adminOnly = (req, res, next) =>
    req.user.role === 'admin' ? next() : err(res, 403, 'forbidden', 'Acesso restrito ao administrador.');

  const validHwid = (h) => typeof h === 'string' && /^[a-zA-Z0-9_-]{8,128}$/.test(h);

  app.get('/api/health', (req, res) => res.json({ ok: true, version: VERSION, time: Date.now() }));

  // ---- cadastro: exige key válida, validada aqui no servidor ----
  app.post('/api/auth/register', limiter(10), async (req, res) => {
    const { username, password, key, hwid } = req.body || {};
    if (!USER_RE.test(username || '')) return err(res, 400, 'invalid_username', 'Usuário: 3 a 24 caracteres (letras, números, ponto, hífen e _).');
    if (typeof password !== 'string' || password.length < 8 || password.length > 128) return err(res, 400, 'invalid_password', 'A senha deve ter entre 8 e 128 caracteres.');
    if (!validHwid(hwid)) return err(res, 400, 'invalid_hwid', 'Não foi possível identificar este computador.');
    if (!key || typeof key !== 'string') return err(res, 400, 'invalid_key', 'Informe a License Key.');
    const passHash = await S.hashPassword(password);
    const keyHash = S.hashKey(key, secret);
    try {
      const user = tx(db, () => {
        const k = db.prepare('SELECT * FROM keys WHERE key_hash=?').get(keyHash);
        const now = Date.now();
        if (!k || k.status !== 'active' || k.uses >= k.max_uses || (k.redeem_by != null && k.redeem_by < now))
          throw Object.assign(new Error('key'), { code: 'invalid_key' });
        if (db.prepare('SELECT 1 FROM users WHERE username=?').get(username))
          throw Object.assign(new Error('dup'), { code: 'username_taken' });
        const exp = k.duration_days == null ? null : now + k.duration_days * DAY;
        const r = db.prepare('INSERT INTO users (username, pass_hash, hwid, license_expires_at, key_id, created_at, last_login_at) VALUES (?,?,?,?,?,?,?)')
          .run(username, passHash, hwid, exp, k.id, now, now);
        db.prepare('UPDATE keys SET uses = uses + 1 WHERE id=?').run(k.id);
        db.prepare('INSERT INTO activations (key_id, user_id, hwid, ip, ts) VALUES (?,?,?,?,?)').run(k.id, r.lastInsertRowid, hwid, req.ip, now);
        return db.prepare('SELECT * FROM users WHERE id=?').get(r.lastInsertRowid);
      });
      audit(username, 'register', username, req.ip);
      res.status(201).json({ token: issue(user), user: publicUser(user) });
    } catch (e) {
      if (e.code === 'invalid_key') { audit(username, 'register_failed', 'invalid_key', req.ip); return err(res, 400, 'invalid_key', 'Key inválida, expirada, revogada ou já utilizada.'); }
      if (e.code === 'username_taken') return err(res, 409, 'username_taken', 'Este nome de usuário já está em uso.');
      console.error(e); return err(res, 500, 'server_error', 'Erro interno. Tente novamente.');
    }
  });

  app.post('/api/auth/login', limiter(30), async (req, res) => {
    const { username, password, hwid } = req.body || {};
    if (typeof username !== 'string' || typeof password !== 'string') return err(res, 400, 'invalid_request', 'Informe usuário e senha.');
    if (!validHwid(hwid)) return err(res, 400, 'invalid_hwid', 'Não foi possível identificar este computador.');
    const fk = failKey(username, req.ip);
    if (isLocked(fk)) return err(res, 429, 'locked', 'Muitas tentativas erradas. Aguarde 15 minutos.');
    const u = db.prepare('SELECT * FROM users WHERE username=?').get(username);
    // Mesmo com usuário inexistente, gasta o tempo do scrypt (evita enumerar usuários por tempo de resposta).
    const ok = await S.verifyPassword(password, u ? u.pass_hash : 'scrypt$32768$8$1$AAAAAAAAAAAAAAAAAAAAAA==$' + 'A'.repeat(86) + '==');
    if (!u || !ok) { addFail(fk); audit(username, 'login_failed', username, req.ip); return err(res, 401, 'bad_credentials', 'Usuário ou senha incorretos.'); }
    fails.delete(fk);
    if (u.status === 'blocked') return err(res, 403, 'blocked', 'Esta conta está bloqueada. Fale com o suporte.');
    if (licenseExpired(u)) return err(res, 403, 'license_expired', 'Sua licença expirou. Ative uma nova key.');
    if (u.role !== 'admin') {
      if (!u.hwid) db.prepare('UPDATE users SET hwid=? WHERE id=?').run(hwid, u.id);
      else if (u.hwid !== hwid) { audit(u.username, 'login_hwid_mismatch', u.username, req.ip); return err(res, 403, 'hwid_mismatch', 'Esta conta está vinculada a outro computador. Peça ao suporte para liberar.'); }
    }
    db.prepare('UPDATE users SET last_login_at=? WHERE id=?').run(Date.now(), u.id);
    audit(u.username, 'login', u.username, req.ip);
    res.json({ token: issue(u), user: publicUser({ ...u, last_login_at: Date.now() }) });
  });

  app.get('/api/auth/me', auth, (req, res) => res.json({ user: publicUser(req.user) }));

  app.post('/api/auth/logout', auth, (req, res) => {
    db.prepare('UPDATE users SET token_version = token_version + 1 WHERE id=?').run(req.user.id);
    res.json({ ok: true });
  });

  app.post('/api/auth/change-password', limiter(10), auth, async (req, res) => {
    const { current, next } = req.body || {};
    if (!(await S.verifyPassword(String(current || ''), req.user.pass_hash))) return err(res, 400, 'bad_credentials', 'Senha atual incorreta.');
    if (typeof next !== 'string' || next.length < 8 || next.length > 128) return err(res, 400, 'invalid_password', 'A nova senha deve ter entre 8 e 128 caracteres.');
    db.prepare('UPDATE users SET pass_hash=?, token_version = token_version + 1 WHERE id=?').run(await S.hashPassword(next), req.user.id);
    audit(req.user.username, 'change_password', req.user.username, req.ip);
    const u = db.prepare('SELECT * FROM users WHERE id=?').get(req.user.id);
    res.json({ token: issue(u), user: publicUser(u) });
  });

  // ================= ADMIN =================
  const admin = express.Router();
  app.use('/api/admin', auth, adminOnly, admin);

  admin.post('/keys', (req, res) => {
    let { count = 1, durationDays = null, maxUses = 1, redeemByDays = null, note = '' } = req.body || {};
    count = Math.floor(+count); maxUses = Math.floor(+maxUses);
    if (!(count >= 1 && count <= 100)) return err(res, 400, 'invalid', 'Quantidade: de 1 a 100 keys por vez.');
    if (!(maxUses >= 1 && maxUses <= 1000)) return err(res, 400, 'invalid', 'Usos máximos: de 1 a 1000 (1 = uso único).');
    if (durationDays != null && !(Number.isInteger(+durationDays) && +durationDays >= 1 && +durationDays <= 36500)) return err(res, 400, 'invalid', 'Validade inválida. Use dias (1 a 36500) ou vitalícia.');
    if (redeemByDays != null && !(Number.isInteger(+redeemByDays) && +redeemByDays >= 1)) return err(res, 400, 'invalid', 'Prazo de ativação inválido.');
    const now = Date.now(), out = [];
    tx(db, () => {
      for (let i = 0; i < count; i++) {
        const key = S.generateKey();
        const r = db.prepare('INSERT INTO keys (key_hash, key_hint, duration_days, max_uses, redeem_by, note, created_by, created_at) VALUES (?,?,?,?,?,?,?,?)')
          .run(S.hashKey(key, secret), key.slice(-4), durationDays == null ? null : +durationDays, maxUses,
            redeemByDays == null ? null : now + redeemByDays * DAY, String(note).slice(0, 120), req.user.id, now);
        out.push({ id: Number(r.lastInsertRowid), key });
      }
    });
    audit(req.user.username, 'keys_created', count, req.ip, { durationDays, maxUses });
    res.status(201).json({ keys: out, notice: 'Copie agora: por segurança as keys completas não ficam guardadas no servidor.' });
  });

  admin.get('/keys', (req, res) => {
    const rows = db.prepare(`SELECT k.id, k.key_hint, k.duration_days, k.max_uses, k.uses, k.status, k.redeem_by, k.note, k.created_at,
        (SELECT username FROM users WHERE id=k.created_by) AS created_by
      FROM keys k ORDER BY k.id DESC LIMIT 500`).all();
    res.json({ keys: rows });
  });

  admin.post('/keys/:id/revoke', (req, res) => {
    const r = db.prepare("UPDATE keys SET status='revoked' WHERE id=?").run(+req.params.id);
    if (!r.changes) return err(res, 404, 'not_found', 'Key não encontrada.');
    audit(req.user.username, 'key_revoked', req.params.id, req.ip);
    res.json({ ok: true });
  });

  admin.get('/users', (req, res) => {
    const rows = db.prepare(`SELECT u.id, u.username, u.role, u.status, u.hwid, u.license_expires_at, u.created_at, u.last_login_at,
        (SELECT key_hint FROM keys WHERE id=u.key_id) AS key_hint
      FROM users u ORDER BY u.id DESC LIMIT 1000`).all();
    res.json({ users: rows.map((u) => ({ ...u, hwid: u.hwid ? u.hwid.slice(0, 8) + '…' : null, hasHwid: !!u.hwid })) });
  });

  const target = (req, res) => {
    const u = db.prepare('SELECT * FROM users WHERE id=?').get(+req.params.id);
    if (!u) { err(res, 404, 'not_found', 'Usuário não encontrado.'); return null; }
    if (u.role === 'admin') { err(res, 403, 'forbidden', 'Contas de administrador não podem ser alteradas por aqui.'); return null; }
    return u;
  };
  const userAction = (name, fn) => admin.post(`/users/:id/${name}`, async (req, res) => {
    try {
      const u = target(req, res); if (!u) return;
      const extra = await fn(u, req, res); if (res.headersSent) return;
      audit(req.user.username, `user_${name}`, u.username, req.ip, extra && extra.days ? extra : undefined);
      res.json({ ok: true });
    } catch (e) { console.error(e); if (!res.headersSent) err(res, 500, 'server_error', 'Erro interno.'); }
  });
  userAction('block', (u) => db.prepare("UPDATE users SET status='blocked', token_version = token_version + 1 WHERE id=?").run(u.id));
  userAction('unblock', (u) => db.prepare("UPDATE users SET status='active' WHERE id=?").run(u.id));
  userAction('reset-hwid', (u) => db.prepare('UPDATE users SET hwid=NULL WHERE id=?').run(u.id));
  userAction('extend', (u, req, res) => {
    const d = Math.floor(+req.body.days);
    if (!(d >= 1 && d <= 36500)) return err(res, 400, 'invalid', 'Informe de 1 a 36500 dias.');
    const base = Math.max(u.license_expires_at || 0, Date.now());
    if (u.license_expires_at == null) return err(res, 400, 'invalid', 'Esta licença já é vitalícia.');
    db.prepare('UPDATE users SET license_expires_at=? WHERE id=?').run(base + d * DAY, u.id);
    return { days: d };
  });
  userAction('set-password', async (u, req, res) => {
    const pw = req.body.password;
    if (typeof pw !== 'string' || pw.length < 8 || pw.length > 128) return err(res, 400, 'invalid_password', 'A senha deve ter entre 8 e 128 caracteres.');
    db.prepare('UPDATE users SET pass_hash=?, token_version = token_version + 1 WHERE id=?').run(await S.hashPassword(pw), u.id);
  });
  userAction('delete', (u) => { db.prepare('DELETE FROM users WHERE id=?').run(u.id); });

  admin.get('/activations', (req, res) => {
    const rows = db.prepare(`SELECT a.id, a.ts, a.ip, substr(a.hwid,1,8) AS hwid, u.username, k.key_hint
      FROM activations a JOIN users u ON u.id=a.user_id JOIN keys k ON k.id=a.key_id ORDER BY a.id DESC LIMIT 500`).all();
    res.json({ activations: rows });
  });
  admin.get('/audit', (req, res) => {
    res.json({ audit: db.prepare('SELECT id, ts, actor, action, target, ip FROM audit ORDER BY id DESC LIMIT 300').all() });
  });

  app.use('/api', (req, res) => err(res, 404, 'not_found', 'Rota não encontrada.'));
  app.use((e, req, res, next) => { // eslint-disable-line
    if (e.type === 'entity.parse.failed') return err(res, 400, 'invalid_json', 'Requisição inválida.');
    console.error(e); err(res, 500, 'server_error', 'Erro interno.');
  });

  return { app, db, secret };
}

if (require.main === module) {
  createApp().then(({ app }) => {
    const port = +process.env.PORT || 3000;
    app.listen(port, process.env.HOST || '0.0.0.0', () => console.log(`[krm] Servidor de licenças v${VERSION} na porta ${port}`));
  });
}
module.exports = { createApp };
