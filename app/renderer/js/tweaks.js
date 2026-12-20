import { h, icon, clear, fmtDate, toast, confirmRich, confirmDialog } from './ui.js';
import { state } from './state.js';

export async function engine(method, arg) { return window.krm.engine(method, arg); }
export function unsupportedBanner() { return h('div', { class: 'simbanner', text: 'Os ajustes só funcionam no Windows. Nesta máquina (modo de desenvolvimento) esta tela mostra dados de exemplo.' }); }

const RP = {
  requested: 'Ponto de restauração solicitado ao Windows.',
  not_admin: 'Sem ponto de restauração do Windows (só é possível abrindo o app como administrador). O Desfazer do KRM TWEAKS funciona normalmente.',
  failed: 'O Windows não criou o ponto de restauração. O Desfazer do KRM TWEAKS continua disponível.',
};

export function tweaks(el, { go }) {
  let tab = 'adjust'; const body = h('div');
  const defs = [['adjust', 'Ajustes recomendados'], ['history', 'Histórico']];
  const btns = defs.map(([id, l]) => h('button', { type: 'button', text: l, onclick: () => { tab = id; draw(); } }));
  async function draw() {
    btns.forEach((b, i) => (b.className = defs[i][0] === tab ? 'on' : ''));
    clear(body).append(h('div', { class: 'muted', text: 'Carregando…' }));
    clear(body).append(await (tab === 'adjust' ? adjustView(draw) : historyView(draw)));
  }
  el.append(h('div', { class: 'page' }, h('header', {}, h('div', {}, h('h1', { text: 'Otimizações' }), h('p', { text: 'Ajustes pequenos, explicados e 100% reversíveis. Nenhum promete ganho de FPS: o efeito depende do seu PC.' }))),
    h('div', { class: 'tabs', style: { maxWidth: '420px' } }, ...btns), body));
  draw();
}

async function adjustView(refresh) {
  const r = await engine('tweaks.list');
  if (!r.ok && !r.unsupported) return h('div', { class: 'err', text: r.message });
  const list = r.ok ? r.data : MOCK;
  const laptop = state.hw && state.hw.machine && state.hw.machine.isLaptop;
  const wrap = h('div', {}, r.unsupported ? unsupportedBanner() : null);
  for (const cat of [...new Set(list.map((t) => t.category))]) {
    wrap.append(h('div', { class: 'cat', text: cat }), h('div', { class: 'twgrid' }, list.filter((t) => t.category === cat).map((t) => card(t, laptop, refresh, !!r.unsupported))));
  }
  return wrap;
}

function card(t, laptop, refresh, disabled) {
  const status = t.applied === true ? h('span', { class: 'badge ok', text: 'Aplicado' }) : t.applied === false ? h('span', { class: 'badge', text: 'Não aplicado' }) : h('span', { class: 'badge warn', text: 'Não foi possível verificar' });
  const alreadyOn = t.applied === true && !t.entryId;
  const btn = h('button', { class: `btn sm ${t.applied ? '' : 'primary'}`, disabled, text: t.applied ? 'Desfazer' : 'Aplicar' });
  btn.addEventListener('click', async () => {
    btn.disabled = true;
    if (t.applied) {
      if (await confirmDialog({ title: `Desfazer "${t.title}"?`, text: 'O valor original que o KRM TWEAKS guardou será restaurado.', confirmLabel: 'Desfazer' })) {
        const x = await engine('history.revert', t.entryId); x.ok ? toast('Ajuste desfeito.', 'ok') : toast(x.message, 'error');
      }
    } else if (await confirmRich({ title: `Aplicar "${t.title}"?`, text: t.summary, items: t.changes, confirmLabel: 'Aplicar',
      note: 'O valor atual é guardado antes de qualquer mudança. Você pode desfazer aqui ou no Histórico, a qualquer momento.' })) {
      const x = await engine('tweaks.apply', t.id);
      if (x.ok) toast(x.data.already ? 'Este ajuste já estava aplicado.' : `Ajuste aplicado. ${RP[x.data.restorePoint] || ''}`.trim(), 'ok'); else toast(x.message, 'error');
    }
    refresh();
  });
  return h('div', { class: 'card tw' },
    h('div', { class: 'head' }, h('b', { text: t.title }), status), h('p', { text: t.summary }),
    h('div', { class: 'chips' }, h('span', { class: 'badge', text: `Risco ${t.risk.toLowerCase()}` }), h('span', { class: 'badge', text: `Efeito: ${t.takesEffect.toLowerCase()}` }),
      t.laptopWarning && laptop ? h('span', { class: 'badge warn', text: 'Notebook: reduz a bateria' }) : null),
    h('div', { class: 'foot' }, h('span', { class: 'hint', text: alreadyOn ? 'Já estava ativo no seu Windows.' : '' }), alreadyOn ? null : btn));
}

async function historyView(refresh) {
  const r = await engine('history.list');
  const rows = r.ok ? r.data : [];
  const stat = { applied: ['ok', 'Ativo'], reverted: ['', 'Desfeito'], info: ['suspect', 'Registro'] };
  return h('div', { class: 'card' }, h('h3', {}, icon('pulse'), 'Histórico de alterações'), r.unsupported ? unsupportedBanner() : null,
    h('div', { class: 'tablewrap' }, h('table', { class: 'tbl' }, h('thead', {}, h('tr', {}, ['Quando', 'O que foi feito', 'Estado', ''].map((x) => h('th', { text: x })))),
      h('tbody', {}, rows.length ? rows.map((e) => h('tr', {}, h('td', { text: fmtDate(e.ts) }), h('td', { text: e.title }), h('td', {}, h('span', { class: `badge ${stat[e.status][0]}`, text: stat[e.status][1] })),
        h('td', {}, e.undoable ? h('button', { class: 'btn sm', text: 'Desfazer', onclick: async () => {
          if (!(await confirmDialog({ title: 'Desfazer esta alteração?', text: e.title, confirmLabel: 'Desfazer' }))) return;
          const x = await engine('history.revert', e.id); x.ok ? toast('Alteração desfeita.', 'ok') : toast(x.message, 'error'); refresh();
        } }) : e.type === 'cleanup' ? h('span', { class: 'hint', text: 'Não reversível' }) : null)))
        : h('tr', {}, h('td', { colspan: 4, class: 'muted', text: 'Nenhuma alteração feita ainda. Tudo o que o app mudar no seu PC aparece aqui.' }))))));
}

// Dados de exemplo só para o modo de desenvolvimento fora do Windows.
const MOCK = [
  { id: 'game-mode', title: 'Ativar o Modo de Jogo do Windows', category: 'Jogos', risk: 'Baixo', takesEffect: 'Imediato', summary: 'Pede ao Windows que priorize o jogo em primeiro plano.', changes: [], applied: false, entryId: null },
];
