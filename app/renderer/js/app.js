import { h, icon, clear, $ } from './ui.js';
import { state, api } from './state.js';
import { runSplash } from './splash.js';

const root = $('#app');
const pills = { cpu: h('b', { text: '—' }), gpu: h('b', { text: '—' }), ram: h('b', { text: '—' }) };
const pillBox = h('div', { class: 'pills', style: { display: 'none' } }, ...['cpu', 'gpu', 'ram'].map((k) => h('div', { class: 'pill' }, k.toUpperCase(), pills[k])));
const wb = (name, fn, cls = '') => h('button', { class: `wbtn ${cls}`, 'aria-label': name, onclick: fn }, icon(name === 'Minimizar' ? 'min' : name === 'Maximizar' ? 'max' : 'close'));
root.append(h('div', { class: 'titlebar' }, h('div', { class: 'ttl' }, h('img', { src: 'assets/logo-sm.webp', alt: '' }), 'KRM TWEAKS'),
  h('div', { class: 'tb-right' }, pillBox, wb('Minimizar', () => window.krm.win.minimize()), wb('Maximizar', () => window.krm.win.toggleMaximize()), wb('Fechar', () => window.krm.win.close(), 'x'))));
const view = h('div', { style: { flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 } }); root.append(view);

let offMetrics = null;
function startLive() {
  pillBox.style.display = 'flex';
  offMetrics = window.krm.hw.onMetrics((s) => {
    state.lastMetrics = s; state.samples.push(s); if (state.samples.length > 60) state.samples.shift();
    pills.cpu.textContent = `${Math.round(s.cpu.usage)}%`; pills.ram.textContent = `${Math.round(s.ram.usagePct)}%`; pills.gpu.textContent = s.gpu ? `${Math.round(s.gpu.util)}%` : '—';
    document.dispatchEvent(new CustomEvent('krm:metrics', { detail: s }));
  });
  window.krm.hw.startMetrics();
}
function stopLive() { pillBox.style.display = 'none'; if (offMetrics) offMetrics(); offMetrics = null; window.krm.hw.stopMetrics(); state.samples = []; state.lastMetrics = null; }

let cleanupShell = null;
async function enter() {
  const { showShell } = await import('./shell.js');
  startLive(); cleanupShell = showShell(view, { logout });
}
async function logout() {
  if (cleanupShell) cleanupShell(); cleanupShell = null; stopLive();
  await api('POST', '/api/auth/logout'); state.user = null; await window.krm.api('GET', '/api/health');
  const { showAuth } = await import('./auth.js'); showAuth(view, enter);
}
async function boot() {
  await runSplash(view);
  if (state.user) return enter();
  const { showAuth } = await import('./auth.js'); showAuth(view, enter);
}
boot();
