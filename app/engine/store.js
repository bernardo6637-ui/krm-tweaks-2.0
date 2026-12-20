'use strict';
// Histórico persistente (JSON). Escrita atômica: grava num arquivo temporário e renomeia,
// para que uma queda de energia nunca corrompa as informações de desfazer.
const fs = require('node:fs');
const path = require('node:path');

function createStore(file) {
  let items = [], nextId = 1;
  try {
    if (fs.existsSync(file)) {
      const d = JSON.parse(fs.readFileSync(file, 'utf8'));
      items = Array.isArray(d.items) ? d.items : []; nextId = d.nextId || items.reduce((m, x) => Math.max(m, x.id), 0) + 1;
    }
  } catch {
    try { fs.renameSync(file, `${file}.corrompido-${Date.now()}`); } catch {}   // preserva o arquivo ruim em vez de apagar
    items = []; nextId = 1;
  }
  function save() {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ version: 1, nextId, items }, null, 1));
    fs.renameSync(tmp, file);
  }
  return {
    add(e) { const entry = { id: nextId++, ...e }; items.push(entry); save(); return entry; },
    update(id, patch) { const e = items.find((x) => x.id === id); if (!e) return null; Object.assign(e, patch); save(); return e; },
    get: (id) => items.find((x) => x.id === id) || null,
    list: () => [...items].reverse(),
  };
}
module.exports = { createStore };
