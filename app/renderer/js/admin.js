import { h, icon, clear, fmtDate, toast, openModal, confirmDialog, promptDialog } from './ui.js';
import { api } from './state.js';

const DURS = [['1', '1 dia'], ['7', '7 dias'], ['30', '30 dias'], ['90', '90 dias'], ['365', '1 ano'], ['', 'Vitalícia']];
const AUDIT = { login: 'Login', login_failed: 'Login recusado', register: 'Conta criada', register_failed: 'Cadastro recusado (key)', keys_created: 'Keys geradas', key_revoked: 'Key revogada', user_block: 'Usuário bloqueado', user_unblock: 'Usuário desbloqueado', 'user_reset-hwid': 'HWID liberado', user_extend: 'Licença estendida', 'user_set-password': 'Senha redefinida', user_delete: 'Usuário excluído', change_password: 'Senha alterada', login_hwid_mismatch: 'Login em outro PC (recusado)' };

export function admin(el) {
  const body = h('div'); let tab = 'keys';
  const tabs = h('div', { class: 'tabs', style: { maxWidth: '520px' } });
  const defs = [['keys', 'Keys'], ['users', 'Usuários'], ['history', 'Histórico']];
  const btns = defs.map(([id, l]) => h('button', { type: 'button', text: l, onclick: () => { tab = id; draw(); } }));
  tabs.append(...btns);
  const fail = (r) => toast(r.data.message || 'Falha na operação.', 'error');
  async function draw() {
    btns.forEach((b, i) => (b.className = defs[i][0] === tab ? 'on' : ''));
    clear(body).append(h('div', { class: 'muted', text: 'Carregando…' }));
    const view = await ({ keys: keysView, users: usersView, history: historyView }[tab])(draw);
    clear(body).append(view);
  }
  const fail2 = fail; void fail2;
  el.append(h('div', { class: 'page' }, h('header', {}, h('div', {}, h('h1', { text: 'Painel administrativo' }), h('p', { text: 'Keys, usuários e histórico. Todas as ações são validadas e registradas no servidor.' }))), tabs, body));
  draw();
}

const status = (k) => (k.status === 'revoked' ? h('span', { class: 'badge crit', text: 'Revogada' }) : k.uses >= k.max_uses ? h('span', { class: 'badge', text: 'Esgotada' }) : k.redeem_by && k.redeem_by < Date.now() ? h('span', { class: 'badge warn', text: 'Prazo vencido' }) : h('span', { class: 'badge ok', text: 'Ativa' }));
const table = (head, rows) => h('div', { class: 'tablewrap' }, h('table', { class: 'tbl' }, h('thead', {}, h('tr', {}, head.map((t) => h('th', { text: t })))), h('tbody', {}, rows.length ? rows : h('tr', {}, h('td', { colspan: head.length, class: 'muted', text: 'Nada por aqui ainda.' })))));

async function keysView(refresh) {
  const count = h('input', { class: 'input', type: 'number', min: 1, max: 100, value: 1, 'aria-label': 'Quantidade' });
  const dur = h('select', { class: 'input', 'aria-label': 'Validade' }, DURS.map(([v, l], i) => h('option', { value: v, text: l, selected: i === 2 })));
  const uses = h('input', { class: 'input', type: 'number', min: 1, max: 1000, value: 1, 'aria-label': 'Usos' });
  const note = h('input', { class: 'input', maxlength: 120, placeholder: 'Ex.: cliente João', 'aria-label': 'Observação' });
  const gen = h('button', { class: 'btn primary', onclick: async () => {
    gen.disabled = true;
    const r = await api('POST', '/api/admin/keys', { count: +count.value, durationDays: dur.value === '' ? null : +dur.value, maxUses: +uses.value, note: note.value });
    gen.disabled = false; if (r.status !== 201) return toast(r.data.message || 'Falha ao gerar.', 'error');
    const list = r.data.keys.map((k) => k.key); let close;
    close = openModal([h('h2', { text: `${list.length} key${list.length > 1 ? 's' : ''} gerada${list.length > 1 ? 's' : ''}` }), h('p', { text: r.data.notice }),
      h('div', { class: 'keylist' }, list.map((k) => h('code', { text: k }))),
      h('div', { class: 'row' }, h('button', { class: 'btn', onclick: async () => { await navigator.clipboard.writeText(list.join('\n')); toast('Copiado.', 'ok'); }, text: 'Copiar todas' }), h('button', { class: 'btn primary', text: 'Fechar', onclick: () => { close(); refresh(); } }))]);
  } }, icon('key'), 'Gerar');
  const r = await api('GET', '/api/admin/keys');
  const rows = (r.data.keys || []).map((k) => h('tr', {}, h('td', { class: 'num', text: `KRM-••••-••••-••••-${k.key_hint}` }), h('td', {}, status(k)), h('td', { text: `${k.uses}/${k.max_uses}${k.max_uses === 1 ? ' (uso único)' : ''}` }),
    h('td', { text: k.duration_days ? `${k.duration_days} dias` : 'Vitalícia' }), h('td', { text: k.note || '—' }), h('td', { text: fmtDate(k.created_at) }),
    h('td', {}, k.status === 'active' ? h('button', { class: 'btn sm danger', text: 'Revogar', onclick: async () => {
      if (!(await confirmDialog({ title: 'Revogar key?', text: 'Ela deixa de poder ser usada. Contas já criadas com ela continuam ativas.', confirmLabel: 'Revogar', danger: true }))) return;
      const x = await api('POST', `/api/admin/keys/${k.id}/revoke`); x.status === 200 ? (toast('Key revogada.', 'ok'), refresh()) : toast(x.data.message, 'error');
    } }) : null)));
  return h('div', {}, h('div', { class: 'card' }, h('h3', {}, icon('key'), 'Gerar novas keys'),
    h('div', { class: 'formrow' }, h('div', { class: 'field' }, h('label', { text: 'Quantidade' }), count), h('div', { class: 'field' }, h('label', { text: 'Validade após ativar' }), dur),
      h('div', { class: 'field' }, h('label', { text: 'Usos (1 = uso único)' }), uses), h('div', { class: 'field' }, h('label', { text: 'Observação' }), note), gen)),
    h('div', { class: 'card', style: { marginTop: '14px' } }, h('h3', { text: 'Keys geradas' }), table(['Key', 'Estado', 'Usos', 'Validade', 'Obs.', 'Criada em', ''], rows)));
}

async function usersView(refresh) {
  const r = await api('GET', '/api/admin/users');
  const act = async (u, name, body, okMsg) => { const x = await api('POST', `/api/admin/users/${u.id}/${name}`, body); x.status === 200 ? (toast(okMsg, 'ok'), refresh()) : toast(x.data.message || 'Falha.', 'error'); };
  const rows = (r.data.users || []).map((u) => h('tr', {},
    h('td', {}, h('b', { text: u.username }), ' ', u.role === 'admin' ? h('span', { class: 'badge red', text: 'admin' }) : null),
    h('td', {}, u.status === 'blocked' ? h('span', { class: 'badge crit', text: 'Bloqueado' }) : u.role !== 'admin' && u.license_expires_at && u.license_expires_at < Date.now() ? h('span', { class: 'badge warn', text: 'Expirada' }) : h('span', { class: 'badge ok', text: 'Ativo' })),
    h('td', { text: u.role === 'admin' ? '—' : u.license_expires_at ? fmtDate(u.license_expires_at) : 'Vitalícia' }), h('td', { class: 'num', text: u.hwid || '—' }), h('td', { text: fmtDate(u.last_login_at) }),
    h('td', {}, u.role === 'admin' ? null : h('div', { class: 'act' },
      u.status === 'blocked' ? h('button', { class: 'btn sm', text: 'Desbloquear', onclick: () => act(u, 'unblock', null, 'Usuário desbloqueado.') }) : h('button', { class: 'btn sm danger', text: 'Bloquear', onclick: async () => { if (await confirmDialog({ title: `Bloquear ${u.username}?`, text: 'A sessão atual cai na hora e ele não consegue entrar.', confirmLabel: 'Bloquear', danger: true })) act(u, 'block', null, 'Usuário bloqueado.'); } }),
      h('button', { class: 'btn sm', text: 'Liberar PC', onclick: () => act(u, 'reset-hwid', null, 'Vínculo com o PC removido.') }),
      h('button', { class: 'btn sm', text: '+30 dias', onclick: () => act(u, 'extend', { days: 30 }, 'Licença estendida.') }),
      h('button', { class: 'btn sm', text: 'Nova senha', onclick: async () => { const p = await promptDialog({ title: `Nova senha para ${u.username}`, label: 'Nova senha (mín. 8 caracteres)', type: 'password' }); if (p) act(u, 'set-password', { password: p }, 'Senha redefinida.'); } }),
      h('button', { class: 'btn sm danger', text: 'Excluir', onclick: async () => { if (await confirmDialog({ title: `Excluir ${u.username}?`, text: 'A conta é removida definitivamente.', confirmLabel: 'Excluir', danger: true })) act(u, 'delete', null, 'Usuário excluído.'); } })))));
  return h('div', { class: 'card' }, h('h3', {}, icon('user'), `Usuários (${rows.length})`), table(['Usuário', 'Estado', 'Licença até', 'PC', 'Último acesso', 'Ações'], rows));
}

async function historyView() {
  const [a, b] = await Promise.all([api('GET', '/api/admin/activations'), api('GET', '/api/admin/audit')]);
  return h('div', {}, h('div', { class: 'card' }, h('h3', { text: 'Ativações de keys' }),
    table(['Quando', 'Usuário', 'Key', 'PC', 'IP'], (a.data.activations || []).map((x) => h('tr', {}, h('td', { text: fmtDate(x.ts) }), h('td', { text: x.username }), h('td', { class: 'num', text: `…${x.key_hint}` }), h('td', { class: 'num', text: x.hwid ? x.hwid + '…' : '—' }), h('td', { text: x.ip || '—' }))))),
    h('div', { class: 'card', style: { marginTop: '14px' } }, h('h3', { text: 'Registro de eventos' }),
      table(['Quando', 'Evento', 'Ator', 'Alvo', 'IP'], (b.data.audit || []).map((x) => h('tr', {}, h('td', { text: fmtDate(x.ts) }), h('td', { text: AUDIT[x.action] || x.action }), h('td', { text: x.actor || '—' }), h('td', { text: x.target || '—' }), h('td', { text: x.ip || '—' }))))));
}
