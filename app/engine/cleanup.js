'use strict';
// Limpeza de temporários. Só atua dentro de uma pasta temporária, só em arquivos antigos e nunca segue links simbólicos.
const fs = require('node:fs/promises');
const path = require('node:path');

const MAX_ENTRIES = 300000;
function guard(dir) {
  const r = path.resolve(dir);
  if (!/(^|[\\/])(temp|tmp)$/i.test(r)) throw Object.assign(new Error('Pasta não permitida para limpeza.'), { user: true });
  return r;
}

async function walk(dir, visit, state) {
  let entries; try { entries = await fs.readdir(dir, { withFileTypes: true }); } catch { return; }
  for (const e of entries) {
    if (state.seen++ > MAX_ENTRIES) return;
    const p = path.join(dir, e.name);
    if (e.isSymbolicLink()) continue;                 // nunca entra em atalhos/junções
    if (e.isDirectory()) { await walk(p, visit, state); await visit({ dir: p, isDir: true }); }
    else await visit({ file: p, isDir: false });
  }
}

async function scan(dir, { olderThanMs = 86400000, now = Date.now() } = {}) {
  const root = guard(dir); let files = 0, bytes = 0;
  await walk(root, async (it) => {
    if (it.isDir) return;
    try { const st = await fs.lstat(it.file); if (st.isFile() && now - st.mtimeMs > olderThanMs) { files++; bytes += st.size; } } catch {}
  }, { seen: 0 });
  return { files, bytes };
}

async function run(dir, { olderThanMs = 86400000, now = Date.now() } = {}) {
  const root = guard(dir); let removed = 0, bytes = 0, skipped = 0;
  await walk(root, async (it) => {
    if (it.isDir) { try { await fs.rmdir(it.dir); } catch {} return; }   // só remove pastas que ficaram vazias
    try {
      const st = await fs.lstat(it.file);
      if (!st.isFile() || now - st.mtimeMs <= olderThanMs) return;
      await fs.rm(it.file, { force: false }); removed++; bytes += st.size;
    } catch { skipped++; }                                               // arquivo em uso ou sem permissão
  }, { seen: 0 });
  return { removed, bytes, skipped };
}
module.exports = { scan, run };
