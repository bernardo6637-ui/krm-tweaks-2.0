import { h, icon, clear, fmtDate, daysLeft, toast } from './ui.js';
import { state, api } from './state.js';

export function account(el, { logout }) {
  const u = state.user, left = daysLeft(u.licenseExpiresAt);
  const lic = u.role === 'admin' ? 'Administrador (sem expiração)' : u.licenseExpiresAt == null ? 'Vitalícia' : `Expira em ${fmtDate(u.licenseExpiresAt)} (${left} dia${left === 1 ? '' : 's'})`;
  const cur = h('input', { class: 'input', type: 'password', autocomplete: 'current-password' }), n1 = h('input', { class: 'input', type: 'password', autocomplete: 'new-password' }), n2 = h('input', { class: 'input', type: 'password', autocomplete: 'new-password' });
  const msg = h('div'); const btn = h('button', { class: 'btn primary', text: 'Alterar senha' });
  btn.addEventListener('click', async () => {
    clear(msg);
    if (n1.value !== n2.value) return clear(msg).append(h('div', { class: 'err', text: 'As novas senhas não conferem.' }));
    btn.disabled = true; const r = await api('POST', '/api/auth/change-password', { current: cur.value, next: n1.value }, { remember: true }); btn.disabled = false;
    if (r.status === 200) { toast('Senha alterada.', 'ok'); cur.value = n1.value = n2.value = ''; }
    else clear(msg).append(h('div', { class: 'err', text: r.data.message || 'Não foi possível alterar a senha.' }));
  });
  const f = (l, i) => h('div', { class: 'field' }, h('label', { text: l }), i);
  el.append(h('div', { class: 'page' }, h('header', {}, h('div', {}, h('h1', { text: 'Minha conta' }), h('p', { text: 'Dados da sua conta e da licença.' }))),
    h('div', { class: 'cols' },
      h('div', { class: 'card' }, h('h3', {}, icon('user'), 'Conta'),
        h('dl', { class: 'kv' }, ...[['Usuário', u.username], ['Tipo', u.role === 'admin' ? 'Administrador' : 'Cliente'], ['Licença', lic], ['Conta criada em', fmtDate(u.createdAt)], ['Último acesso', fmtDate(u.lastLoginAt)], ['ID deste PC', state.machineId.slice(0, 12) + '…']].flatMap(([k, v]) => [h('dt', { text: k }), h('dd', { text: v })])),
        h('div', { style: { marginTop: '18px' } }, h('button', { class: 'btn danger', onclick: logout }, icon('logout'), 'Sair da conta'))),
      h('div', { class: 'card' }, h('h3', {}, icon('lock'), 'Alterar senha'), msg, f('Senha atual', cur), f('Nova senha (mín. 8 caracteres)', n1), f('Repetir nova senha', n2), btn))));
}
