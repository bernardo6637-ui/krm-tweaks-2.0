import { h, icon, clear, toast } from './ui.js';
import { state, api } from './state.js';

export function settings(el) {
  const url = h('input', { class: 'input', value: state.serverUrl, 'aria-label': 'Servidor' }), out = h('div', { style: { marginTop: '10px' } });
  const test = async () => {
    const t0 = performance.now(); const r = await window.krm.api('GET', '/api/health');
    clear(out).append(h('span', { class: `badge ${r.status === 200 ? 'ok' : 'crit'}`, text: r.status === 200 ? `Conectado · ${Math.round(performance.now() - t0)} ms · servidor v${r.data.version}` : 'Sem conexão' }));
  };
  const save = async () => {
    const r = await window.krm.config.setServerUrl(url.value.trim());
    if (!r.ok) return toast(r.message, 'error');
    state.serverUrl = url.value.trim().replace(/\/+$/, ''); toast('Servidor salvo. Ele passa a valer após reiniciar o app.', 'ok');
  };
  el.append(h('div', { class: 'page' }, h('header', {}, h('div', {}, h('h1', { text: 'Configurações' }), h('p', { text: 'Preferências do aplicativo.' }))),
    h('div', { class: 'cols' },
      h('div', { class: 'card' }, h('h3', {}, icon('server'), 'Servidor de licenças'), h('div', { class: 'field' }, h('label', { text: 'Endereço' }), url,
        h('span', { class: 'hint', text: 'Em produção use sempre https://. Conexões http:// só são seguras em rede local.' })),
        h('div', { style: { display: 'flex', gap: '8px' } }, h('button', { class: 'btn', text: 'Testar conexão', onclick: test }), h('button', { class: 'btn primary', text: 'Salvar', onclick: save })), out),
      h('div', { class: 'card' }, h('h3', {}, icon('shield'), 'Sobre'), h('dl', { class: 'kv' }, ...[['Versão', state.info.version], ['Plataforma', state.info.platform], ['Electron', state.info.electron], ['Modo', state.hw && state.hw.simulated ? 'Desenvolvimento (hardware simulado)' : 'Produção']].flatMap(([k, v]) => [h('dt', { text: k }), h('dd', { text: v })])),
        h('p', { class: 'hint', style: { marginTop: '14px' }, text: 'Esta versão apenas lê o hardware e não altera nada no sistema.' })))));
}
