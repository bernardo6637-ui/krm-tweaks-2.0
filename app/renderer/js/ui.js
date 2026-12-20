// Utilitários de interface. Todo conteúdo dinâmico entra via textContent (nunca innerHTML), evitando XSS.
const ICONS = {
  home: 'M3 11l9-8 9 8M5 10v10h14V10', gamepad: 'M6 11h4M8 9v4M15 12h.01M18 10h.01M7 6h10a4 4 0 014 4v4a3 3 0 01-5.2 2l-1.6-2H9.8l-1.6 2A3 3 0 013 14v-4a4 4 0 014-4z',
  bolt: 'M13 2L4 14h7l-1 8 9-12h-7z', pulse: 'M3 12h4l3-8 4 16 3-8h4', upgrade: 'M12 19V5M5 12l7-7 7 7M5 21h14',
  cpu: 'M9 3v3M15 3v3M9 18v3M15 18v3M3 9h3M3 15h3M18 9h3M18 15h3M7 6h10a1 1 0 011 1v10a1 1 0 01-1 1H7a1 1 0 01-1-1V7a1 1 0 011-1zM10 10h4v4h-4z',
  gpu: 'M3 5h18v11H3zM8 20h8M12 16v4', ram: 'M3 8h18v7H3zM7 8v7M11 8v7M15 8v7M19 8v7M6 18v2M10 18v2M14 18v2M18 18v2',
  hdd: 'M4 6h16v12H4zM4 14h16M8 17h.01M11 17h.01', wifi: 'M2 9a15 15 0 0120 0M5 12.5a10 10 0 0114 0M8.5 16a5 5 0 017 0M12 19.5h.01',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3', sliders: 'M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M14 4v4M8 10v4M16 16v4',
  user: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21a8 8 0 0116 0', shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z',
  windows: 'M3 5l8-1v8H3zM13 4l8-1v9h-8zM3 14h8v7l-8-1zM13 14h8v8l-8-1z', chart: 'M4 20V10M10 20V4M16 20v-8M22 20H2',
  key: 'M14 10a4 4 0 11-3.5 6H8v-2H6v-2l4.6-4.6A4 4 0 0114 10zM17 8h.01', copy: 'M9 9h11v11H9zM5 15V4h11',
  refresh: 'M20 11a8 8 0 10-2 6M20 5v6h-6', check: 'M5 12l5 5L20 7', alert: 'M12 3l10 18H2zM12 10v5M12 18h.01',
  min: 'M5 12h14', max: 'M6 6h12v12H6z', close: 'M6 6l12 12M18 6L6 18', logout: 'M9 4H5v16h4M16 8l4 4-4 4M20 12H9',
  lock: 'M6 11h12v9H6zM8 11V8a4 4 0 018 0v3', server: 'M4 5h16v6H4zM4 13h16v6H4zM8 8h.01M8 16h.01',
};
export function icon(name) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'i'); s.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', ICONS[name] || ICONS.check);
  s.appendChild(p); return s;
}
export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat(Infinity)) if (k != null && k !== false) el.append(k.nodeType ? k : document.createTextNode(String(k)));
  return el;
}
export const $ = (s, r = document) => r.querySelector(s);
export const clear = (el) => { while (el.firstChild) el.removeChild(el.firstChild); return el; };
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function fmtBytes(b, d = 1) {
  if (b == null || isNaN(b)) return '—';
  const u = ['B', 'KB', 'MB', 'GB', 'TB']; let i = 0, n = b;
  while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
  return `${n.toFixed(i >= 3 ? d : 0)} ${u[i]}`.replace('.0 ', ' ');
}
export const fmtGB = (b) => (b == null ? '—' : `${Math.round((b / 1024 ** 3) * 10) / 10} GB`.replace('.0 ', ' '));
export const fmtDate = (ts) => (ts ? new Date(ts).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—');
export function fmtUptime(ms) {
  if (!ms) return '—'; const m = Math.floor((Date.now() - ms) / 60000);
  const d = Math.floor(m / 1440), hh = Math.floor((m % 1440) / 60), mm = m % 60;
  return d ? `${d}d ${hh}h` : hh ? `${hh}h ${mm}min` : `${mm}min`;
}
export function daysLeft(ts) { return ts == null ? null : Math.ceil((ts - Date.now()) / 86400000); }

export function toast(msg, type = '') {
  const t = h('div', { class: `toast ${type}`, role: 'status', text: msg });
  $('#toasts').append(t); setTimeout(() => t.remove(), type === 'error' ? 6000 : 3500);
}

export function openModal(content) {
  const ov = h('div', { class: 'overlay' }, h('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true' }, content));
  const close = () => ov.remove();
  ov.addEventListener('mousedown', (e) => { if (e.target === ov) close(); });
  ov.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  document.body.append(ov); const f = ov.querySelector('input,button'); if (f) f.focus();
  return close;
}
export function confirmDialog({ title, text, confirmLabel = 'Confirmar', danger = false }) {
  return new Promise((resolve) => {
    let close;
    const done = (v) => { close(); resolve(v); };
    close = openModal([
      h('h2', { text: title }), h('p', { text }),
      h('div', { class: 'row' },
        h('button', { class: 'btn', onclick: () => done(false), text: 'Cancelar' }),
        h('button', { class: `btn ${danger ? 'danger' : 'primary'}`, onclick: () => done(true), text: confirmLabel })),
    ]);
  });
}
export function promptDialog({ title, text, label, type = 'text', confirmLabel = 'Salvar', value = '' }) {
  return new Promise((resolve) => {
    let close;
    const input = h('input', { class: 'input', type, value, 'aria-label': label });
    const done = (v) => { close(); resolve(v); };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') done(input.value); });
    close = openModal([h('h2', { text: title }), text ? h('p', { text }) : null, h('div', { class: 'field' }, h('label', { text: label }), input),
      h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => done(null), text: 'Cancelar' }), h('button', { class: 'btn primary', onclick: () => done(input.value), text: confirmLabel }))]);
  });
}

// Confirmação com lista do que vai mudar (usada antes de qualquer alteração no sistema).
export function confirmRich({ title, text, items = [], note, confirmLabel = 'Confirmar', danger = false }) {
  return new Promise((resolve) => {
    let close; const done = (v) => { close(); resolve(v); };
    close = openModal([
      h('h2', { text: title }), text ? h('p', { text }) : null,
      items.length ? h('div', { class: 'keylist' }, items.map((t) => h('code', { style: { fontSize: '12.5px', letterSpacing: 0, fontWeight: 500 }, text: t }))) : null,
      note ? h('p', { class: 'hint', text: note }) : null,
      h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => done(false), text: 'Cancelar' }), h('button', { class: `btn ${danger ? 'danger' : 'primary'}`, onclick: () => done(true), text: confirmLabel })),
    ]);
  });
}
