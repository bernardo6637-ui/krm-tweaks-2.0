import { h, icon, sleep, clear, fmtGB } from './ui.js';
import { state, api } from './state.js';

const STEPS = [
  ['server', 'Conectando ao servidor de licenças'],
  ['license', 'Verificando a licença'],
  ['modules', 'Iniciando os módulos'],
  ['machine', 'Identificando o computador'],
  ['hardware', 'Lendo o hardware (somente leitura)'],
  ['ui', 'Preparando a interface'],
];

export async function runSplash(root) {
  const cfg = await window.krm.config.get();
  state.serverUrl = cfg.serverUrl;
  state.info = await window.krm.app.info();

  const pct = h('div', { class: 'pct' }, '0', h('small', { text: '%' }));
  const bar = h('i'); const lis = {};
  const list = h('ul', { class: 'steps' }, STEPS.map(([id, label]) => (lis[id] = h('li', {}, h('span', { class: 'dot' }), label))));
  const detected = h('div', { class: 'detected' });
  const failBox = h('div', { class: 'bootfail' });
  const view = h('div', { class: 'splash' },
    h('div', { class: 'logo-stage' }, h('div', { class: 'ring' }), h('img', { src: 'assets/logo.webp', alt: 'KRM TWEAKS' }), h('div', { class: 'scan' })),
    h('div', { class: 'boot' }, h('h1', { text: 'INICIALIZANDO' }), pct, h('div', { class: 'bar' }, bar), list, detected, failBox));
  clear(root).append(view);

  let done = 0;
  const setPct = (p) => { pct.firstChild.textContent = String(Math.round(p)); bar.style.width = `${p}%`; };
  const mark = (id, cls) => { lis[id].className = cls; if (cls === 'done') lis[id].firstChild.replaceChildren(icon('check')); };

  async function step(id, fn) {
    mark(id, 'run'); const t0 = Date.now();
    const r = await fn();
    await sleep(Math.max(0, 380 - (Date.now() - t0)));     // tempo mínimo só para a etapa ser legível
    mark(id, r === false ? 'fail' : 'done');
    done++; setPct((done / STEPS.length) * 100);
    return r;
  }

  for (;;) {
    // ---- 1. servidor ----
    const ok = await step('server', async () => (await api('GET', '/api/health')).status === 200);
    if (ok) break;
    done = 0; setPct(0);
    const urlInput = h('input', { class: 'input', value: state.serverUrl, 'aria-label': 'Endereço do servidor' });
    const msg = h('div', { class: 'err', text: `Não foi possível conectar a ${state.serverUrl}. Verifique sua internet ou o endereço do servidor.` });
    const decision = await new Promise((resolve) => {
      clear(failBox).append(msg, h('div', { class: 'field' }, h('label', { text: 'Endereço do servidor de licenças' }), urlInput),
        h('div', { class: 'row' }, h('button', { class: 'btn primary', text: 'Salvar e tentar de novo', onclick: async () => {
          const r = await window.krm.config.setServerUrl(urlInput.value.trim());
          if (!r.ok) { msg.textContent = r.message; return; } state.serverUrl = urlInput.value.trim().replace(/\/+$/, ''); resolve(true);
        } }), h('button', { class: 'btn', text: 'Tentar de novo', onclick: () => resolve(true) })));
    });
    clear(failBox); for (const id in lis) lis[id].className = '';
    void decision;
  }

  // ---- 2. licença / sessão ----
  state.bootNotice = null;
  await step('license', async () => {
    if (!(await window.krm.hasSession())) return true;
    const r = await api('GET', '/api/auth/me');
    if (r.status === 200) state.user = r.data.user;
    else if (r.data && ['blocked', 'license_expired'].includes(r.data.error)) state.bootNotice = r.data.message;
    return true;
  });
  // ---- 3. módulos ----
  await step('modules', async () => { await Promise.all(['./shell.js', './auth.js', './dashboard.js'].map((m) => import(m))); });
  // ---- 4. identificação do computador ----
  await step('machine', async () => { state.machineId = await window.krm.hw.machineId(); });
  // ---- 5. hardware ----
  await step('hardware', async () => {
    const r = await window.krm.hw.scan();
    if (r.ok) { state.hw = r.data; showDetected(detected, r.data); return true; }
    state.hwError = r.message; return false;
  });
  await step('ui', async () => { await sleep(500); });
  view.classList.add('out'); await sleep(480);
}

function showDetected(box, hw) {
  const g = hw.primaryGpu;
  clear(box).append(
    h('div', {}, h('span', { text: 'Processador' }), hw.cpu.name),
    h('div', {}, h('span', { text: 'Placa de vídeo' }), g ? g.name : 'Não detectada'),
    h('div', {}, h('span', { text: 'Memória' }), `${fmtGB(hw.ram.totalBytes)} ${hw.ram.type || ''}`.trim()));
  box.classList.add('show');
}
