'use strict';
const os = require('node:os');
const cleanup = require('./cleanup');
const { TWEAKS, HP_GUID, ULT_GUID } = require('./tweaks');

const SUPPORTED = new Set(['REG_DWORD', 'REG_SZ', 'REG_BINARY', 'REG_EXPAND_SZ']);
const STARTUP_APPROVED = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run';
const RUN_KEYS = [
  { path: 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', scope: 'user', approved: STARTUP_APPROVED },
  { path: 'HKLM\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', scope: 'system', approved: 'HKLM\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run' },
  { path: 'HKLM\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Run', scope: 'system', approved: 'HKLM\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run32' },
];
const ENABLED_BIN = '020000000000000000000000', DISABLED_BIN = '030000000000000000000000';

const userError = (m) => Object.assign(new Error(m), { user: true });
const same = (a, b) => (typeof a === 'string' && typeof b === 'string' ? a.toLowerCase() === b.toLowerCase() : a === b);

// Dicas para a lista de inicialização. São SUGESTÕES: o app nunca desativa nada sozinho.
const PROTECT = /(defender|security|antivir|avast|avg|kaspersky|norton|mcafee|bitdefender|eset|malwarebytes|windows ?security|sihost|ctfmon|realtek|audio|nvidia|amd|radeon|rtkaud)/i;
const LAUNCHERS = /(discord|spotify|steam|epic ?games|onedrive|teams|skype|adobe|battle\.?net|origin|ubisoft|uplay|ea ?desktop|riot|gog|googledrive|dropbox|zoom|whatsapp|telegram)/i;
function startupHint(name, cmd) {
  const s = `${name} ${cmd}`;
  if (PROTECT.test(s)) return { level: 'protect', text: 'Parece ligado à segurança, ao áudio ou ao driver de vídeo. Não recomendamos desativar.' };
  if (LAUNCHERS.test(s)) return { level: 'suggest', text: 'Programa que costuma abrir junto com o Windows e pesa na inicialização. Desative se você não precisa dele logo ao ligar o PC.' };
  return { level: 'none', text: 'Sem recomendação. Desative só se você reconhece o programa e sabe que não precisa dele.' };
}

function createEngine({ reg, power, store, isAdmin = async () => false, restorePoint = async () => 'unsupported', tempDir = os.tmpdir(), now = Date.now }) {
  let chain = Promise.resolve(), restoreTried = false;
  const serial = (fn) => { const p = chain.then(() => fn()); chain = p.catch(() => {}); return p; };

  // ---- passos: snapshot (estado original) → escrita → verificação → desfazer ----
  async function snapshot(step) {
    if (step.kind === 'reg') {
      const cur = await reg.get(step.path, step.name);
      if (cur.exists && !SUPPORTED.has(cur.type)) throw userError(`O valor ${step.name} tem um tipo (${cur.type}) que o KRM TWEAKS não consegue restaurar com segurança. Nada foi alterado.`);
      return { kind: 'reg', path: step.path, name: step.name, existed: !!cur.exists, type: cur.type || null, data: cur.exists ? cur.data : null };
    }
    return { kind: 'power', guid: await power.getActive() };
  }
  async function write(step) {
    if (step.kind === 'reg') { await reg.set(step.path, step.name, step.type, step.value); return null; }
    let guid = step.guid; const schemes = await power.list();
    if (!schemes.some((s) => s.guid === guid)) {
      const ult = schemes.find((s) => s.guid === ULT_GUID); if (ult) guid = ult.guid; else guid = await power.duplicate(step.guid);
    }
    await power.setActive(guid);
    return guid !== step.guid ? { createdGuid: guid } : null;
  }
  async function verify(step, extras = {}) {
    if (step.kind === 'reg') { const c = await reg.get(step.path, step.name); return c.exists && same(c.data, step.value); }
    const active = await power.getActive();
    return [HP_GUID, ULT_GUID, extras.createdGuid].filter(Boolean).some((g) => same(g, active));
  }
  async function undo(op) {
    if (op.kind === 'reg') return op.existed ? reg.set(op.path, op.name, op.type, op.data) : reg.del(op.path, op.name);
    if (op.guid) return power.setActive(op.guid);
  }

  async function applySteps({ type, tweakId, title, steps, meta }) {
    const undoOps = [], extras = {};
    try {
      for (const step of steps) {
        undoOps.push(await snapshot(step));
        Object.assign(extras, (await write(step)) || {});
        if (!(await verify(step, extras))) throw userError('O Windows não aceitou a alteração. Nada foi mantido.');
      }
    } catch (e) {
      for (const op of [...undoOps].reverse()) { try { await undo(op); } catch {} }   // desfaz o que já tinha sido feito
      throw e.user ? e : userError(`Não foi possível aplicar: ${e.message}`);
    }
    return store.add({ type, tweakId, title, ts: now(), status: 'applied', undo: undoOps, extras, meta: meta || null });
  }

  async function lastApplied(tweakId) { return store.list().find((e) => e.tweakId === tweakId && e.status === 'applied') || null; }
  async function isApplied(def, tweakId) {
    const last = await lastApplied(tweakId);
    for (const s of def.steps) if (!(await verify(s, (last && last.extras) || {}))) return false;
    return true;
  }

  const api = {
    listTweaks: () => serial(async () => {
      const out = [];
      for (const [id, def] of Object.entries(TWEAKS)) {
        let applied = null; try { applied = await isApplied(def, id); } catch {}
        const { steps, ...pub } = def; out.push({ id, ...pub, applied, entryId: (await lastApplied(id))?.id || null });
      }
      return out;
    }),

    applyTweak: (id) => serial(async () => {
      const def = TWEAKS[id]; if (!def) throw userError('Ajuste desconhecido.');
      if (await isApplied(def, id)) return { already: true };
      let rp = 'skipped';
      if (!restoreTried) { restoreTried = true; rp = (await isAdmin()) ? await restorePoint().catch(() => 'failed') : 'not_admin'; }
      const entry = await applySteps({ type: 'tweak', tweakId: id, title: def.title, steps: def.steps });
      return { entry, restorePoint: rp };
    }),

    revert: (entryId) => serial(async () => {
      const e = store.get(entryId); if (!e) throw userError('Registro não encontrado.');
      if (e.status !== 'applied' || !e.undo) throw userError('Este registro não pode ser desfeito.');
      try { for (const op of [...e.undo].reverse()) await undo(op); }
      catch (err) { throw userError(`Não foi possível desfazer por completo: ${err.message}. O registro foi mantido para você tentar de novo.`); }
      store.update(e.id, { status: 'reverted', revertedAt: now() });
      return { ok: true };
    }),

    history: () => store.list().map(({ undo: u, extras, ...rest }) => ({ ...rest, undoable: rest.status === 'applied' && !!u })),

    cleanupScan: () => cleanup.scan(tempDir),
    cleanupRun: () => serial(async () => {
      const r = await cleanup.run(tempDir);
      store.add({ type: 'cleanup', title: `Limpeza de temporários: ${r.removed} arquivo(s) removido(s)`, ts: now(), status: 'info', meta: r });
      return r;
    }),

    startupList: () => serial(async () => {
      const items = [];
      for (const k of RUN_KEYS) {
        let values = []; try { values = await reg.list(k.path); } catch {}
        let approved = []; try { approved = await reg.list(k.approved); } catch {}
        for (const v of values) {
          if (!SUPPORTED.has(v.type) || v.type === 'REG_BINARY') continue;
          const a = approved.find((x) => x.name.toLowerCase() === v.name.toLowerCase());
          const first = a && a.type === 'REG_BINARY' && a.data ? parseInt(a.data.slice(0, 2), 16) : 2;
          items.push({ name: v.name, command: String(v.data), scope: k.scope, enabled: first % 2 === 0, canToggle: k.scope === 'user', hint: startupHint(v.name, String(v.data)) });
        }
      }
      return items;
    }),
    startupSet: (name, enabled) => serial(async () => {
      if (typeof name !== 'string' || !name) throw userError('Programa inválido.');
      const found = await reg.list(RUN_KEYS[0].path);
      if (!found.some((v) => v.name === name)) throw userError('Só programas do seu usuário podem ser alterados aqui.');
      const cur = await reg.get(STARTUP_APPROVED, name);
      const wasEnabled = !(cur.exists && cur.type === 'REG_BINARY' && parseInt(String(cur.data).slice(0, 2), 16) % 2 === 1);
      if (wasEnabled === !!enabled) return { already: true };
      const entry = await applySteps({ type: 'startup', tweakId: `startup:${name}`, title: `Inicialização: ${enabled ? 'reativou' : 'desativou'} ${name}`,
        steps: [{ kind: 'reg', path: STARTUP_APPROVED, name, type: 'REG_BINARY', value: enabled ? ENABLED_BIN : DISABLED_BIN }] });
      return { entry };
    }),
  };
  return api;
}
module.exports = { createEngine, startupHint, TWEAKS };
