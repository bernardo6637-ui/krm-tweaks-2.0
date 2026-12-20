import { h, icon, clear, fmtBytes, toast, confirmRich, confirmDialog } from './ui.js';
import { engine, unsupportedBanner } from './tweaks.js';

export function winpage(el) {
  let tab = 'clean'; const body = h('div');
  const defs = [['clean', 'Limpeza'], ['startup', 'Inicialização']];
  const btns = defs.map(([id, l]) => h('button', { type: 'button', text: l, onclick: () => { tab = id; draw(); } }));
  async function draw() {
    btns.forEach((b, i) => (b.className = defs[i][0] === tab ? 'on' : ''));
    clear(body).append(tab === 'clean' ? cleanView() : await startupView(draw));
  }
  el.append(h('div', { class: 'page' }, h('header', {}, h('div', {}, h('h1', { text: 'Windows Tweaks' }), h('p', { text: 'Limpeza e inicialização do Windows. O app nunca mexe em serviços essenciais nem no antivírus.' }))),
    h('div', { class: 'tabs', style: { maxWidth: '340px' } }, ...btns), body));
  draw();
}

function cleanView() {
  const out = h('div'); const scanBtn = h('button', { class: 'btn' }, icon('refresh'), 'Analisar'); const runBtn = h('button', { class: 'btn primary', disabled: true, text: 'Limpar agora' });
  let found = null;
  scanBtn.addEventListener('click', async () => {
    scanBtn.disabled = true; clear(out).append(h('span', { class: 'muted', text: 'Analisando…' }));
    const r = await engine('cleanup.scan'); scanBtn.disabled = false;
    if (!r.ok) { clear(out).append(r.unsupported ? unsupportedBanner() : h('div', { class: 'err', text: r.message })); return; }
    found = r.data; runBtn.disabled = found.files === 0;
    clear(out).append(h('div', { class: 'stat' }, h('div', {}, h('b', { text: fmtBytes(found.bytes) }), h('span', { text: 'podem ser liberados' })), h('div', {}, h('b', { text: String(found.files) }), h('span', { text: 'arquivos temporários antigos' }))),
      found.files === 0 ? h('p', { class: 'muted', text: 'Nada a limpar agora.' }) : null);
  });
  runBtn.addEventListener('click', async () => {
    if (!(await confirmRich({ title: 'Apagar arquivos temporários?', danger: true, confirmLabel: 'Apagar',
      text: `${found.files} arquivo(s), cerca de ${fmtBytes(found.bytes)}.`,
      items: ['Só a pasta Temp do seu usuário', 'Só arquivos com mais de 24 horas', 'Arquivos em uso são ignorados', 'Documentos, Downloads e Área de Trabalho não são tocados'],
      note: 'Esta ação não pode ser desfeita: os arquivos são apagados de vez, não vão para a Lixeira. Arquivos temporários são recriados pelos programas quando precisam.' }))) return;
    runBtn.disabled = true; const r = await engine('cleanup.run');
    if (r.ok) { toast(`${fmtBytes(r.data.bytes)} liberados (${r.data.removed} arquivos${r.data.skipped ? `, ${r.data.skipped} ignorados` : ''}).`, 'ok'); clear(out).append(h('p', { class: 'muted', text: 'Limpeza concluída. Clique em Analisar para conferir.' })); }
    else toast(r.message, 'error');
  });
  return h('div', { class: 'card' }, h('h3', {}, icon('trash'), 'Arquivos temporários'),
    h('p', { class: 'muted', style: { marginBottom: '14px' }, text: 'Remove sobras de instalações e programas da pasta Temp do seu usuário. Nada além disso.' }), out,
    h('div', { style: { display: 'flex', gap: '8px', marginTop: '8px' } }, scanBtn, runBtn));
}

async function startupView(refresh) {
  const r = await engine('startup.list');
  if (!r.ok) return h('div', {}, r.unsupported ? unsupportedBanner() : null, r.unsupported ? null : h('div', { class: 'err', text: r.message }));
  const rows = r.data.map((it) => h('tr', {},
    h('td', {}, h('b', { text: it.name }), h('div', { class: 'cmd', title: it.command, text: it.command }), h('div', { class: 'hint', style: { marginTop: '3px' }, text: it.hint.text })),
    h('td', { text: it.scope === 'user' ? 'Seu usuário' : 'Sistema' }),
    h('td', {}, h('span', { class: `badge ${it.enabled ? 'ok' : ''}`, text: it.enabled ? 'Ativo' : 'Desativado' }), ' ', it.hint.level === 'protect' ? h('span', { class: 'badge warn', text: 'Mantenha' }) : it.hint.level === 'suggest' ? h('span', { class: 'badge suspect', text: 'Sugestão' }) : null),
    h('td', {}, it.canToggle ? h('button', { class: 'btn sm', text: it.enabled ? 'Desativar' : 'Reativar', onclick: async () => {
      if (it.enabled && !(await confirmDialog({ title: `Desativar ${it.name} na inicialização?`, text: 'O programa continua instalado e você pode abri-lo normalmente. Ele só deixa de abrir sozinho ao ligar o PC. Dá para reativar aqui a qualquer momento.', confirmLabel: 'Desativar' }))) return;
      const x = await engine('startup.set', { name: it.name, enabled: !it.enabled }); x.ok ? toast(it.enabled ? 'Desativado na inicialização.' : 'Reativado na inicialização.', 'ok') : toast(x.message, 'error'); refresh();
    } }) : h('span', { class: 'hint', text: 'Requer administrador' }))));
  return h('div', { class: 'card' }, h('h3', {}, icon('bolt'), `Programas que abrem com o Windows (${rows.length})`),
    h('div', { class: 'tablewrap' }, h('table', { class: 'tbl' }, h('thead', {}, h('tr', {}, ['Programa', 'Origem', 'Estado', ''].map((x) => h('th', { text: x })))),
      h('tbody', {}, rows.length ? rows : h('tr', {}, h('td', { colspan: 4, class: 'muted', text: 'Nenhum programa encontrado nas chaves de inicialização.' }))))),
    h('p', { class: 'hint', style: { marginTop: '12px' }, text: 'Programas da pasta "Inicializar" e tarefas agendadas ainda não aparecem aqui. Itens do sistema só podem ser alterados como administrador, o que esta versão não faz.' }));
}
