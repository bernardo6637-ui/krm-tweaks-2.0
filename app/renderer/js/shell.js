import { h, icon, clear } from './ui.js';
import { state } from './state.js';
import { dashboard } from './dashboard.js';
import { account } from './account.js';
import { settings } from './settings.js';
import { admin } from './admin.js';
import { soon } from './soon.js';
import { tweaks } from './tweaks.js';
import { winpage } from './winpage.js';

const NAV = [
  [null, [['home', 'Início', 'home'], ['games', 'Jogos', 'gamepad'], ['tweaks', 'Otimizações', 'bolt'], ['diagnostic', 'Diagnóstico', 'pulse'], ['upgrade', 'PC Upgrade', 'upgrade']]],
  ['Hardware', [['amd', 'AMD Tweaks', 'cpu', 'AMD'], ['nvidia', 'NVIDIA Tweaks', 'gpu', 'NVIDIA'], ['cpu', 'CPU Tweaks', 'cpu'], ['bios', 'BIOS Tweaks', 'server'], ['windows', 'Windows Tweaks', 'windows'], ['ram', 'RAM Tweaks', 'ram'], ['ssd', 'SSD Tweaks', 'hdd'], ['network', 'Network Tweaks', 'wifi']]],
  ['Ferramentas', [['debloat', 'Debloat', 'trash'], ['fps', 'FPS Monitor', 'chart']]],
  ['Conta', [['settings', 'Configurações', 'sliders'], ['account', 'Minha conta', 'user']]],
];
const READY = new Set(['home', 'tweaks', 'windows', 'settings', 'account', 'admin']);

export function showShell(root, { logout }) {
  let current = null, cleanup = null;
  const main = h('div', { class: 'main' }); const links = {};
  const hw = state.hw;
  const detected = (vendor) => hw && ((vendor === 'AMD' && (hw.cpu.vendor === 'AMD' || (hw.primaryGpu && hw.primaryGpu.vendor === 'AMD'))) || (vendor === 'NVIDIA' && hw.gpus.some((g) => g.vendor === 'NVIDIA')));
  const items = NAV.map(([group, list]) => [group, list.concat(group === 'Conta' && state.user.role === 'admin' ? [['admin', 'Painel admin', 'shield']] : [])]);

  const nav = h('nav', { class: 'nav', 'aria-label': 'Navegação principal' }, items.map(([group, list]) => [group ? h('h4', { text: group }) : null, list.map(([id, label, ic, vendor]) => {
    const tag = vendor ? (detected(vendor) ? h('span', { class: 'tag det', text: 'detectado' }) : h('span', { class: 'tag', text: 'ausente' })) : null;
    return (links[id] = h('a', { role: 'link', tabindex: 0, class: READY.has(id) ? '' : 'off', onclick: () => go(id), onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') go(id); } }, icon(ic), label, tag));
  })]));

  function go(id) {
    if (cleanup) { cleanup(); cleanup = null; }
    current = id; for (const k in links) links[k].classList.toggle('on', k === id);
    clear(main); main.scrollTop = 0;
    const ctx = { go, logout, rerender: () => go(current) };
    const r = id === 'home' ? dashboard(main, ctx) : id === 'account' ? account(main, ctx) : id === 'settings' ? settings(main, ctx) : id === 'admin' ? admin(main, ctx) : id === 'tweaks' ? tweaks(main, ctx) : id === 'windows' ? winpage(main, ctx) : soon(main, id, ctx);
    cleanup = typeof r === 'function' ? r : null;
  }

  clear(root).append(h('div', { class: 'shell' },
    h('aside', { class: 'side' },
      h('div', { class: 'brand' }, h('img', { src: 'assets/logo-sm.webp', alt: '' }), h('div', {}, h('b', {}, 'KRM ', h('span', { text: 'TWEAKS' })), h('small', { text: `v${state.info.version}` }))),
      nav, h('div', { class: 'me' }, h('div', { class: 'av', text: state.user.username[0].toUpperCase() }), h('div', {}, state.user.username, h('small', { text: state.user.role === 'admin' ? 'Administrador' : 'Licença ativa' })))),
    main));
  go('home');
  return () => { if (cleanup) cleanup(); };
}
