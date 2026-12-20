import { h, icon, clear } from './ui.js';
import { state, api } from './state.js';

export function showAuth(root, onAuthed) {
  let mode = 'login';
  const errBox = h('div');
  const mk = (id, label, type = 'text', extra = {}) => h('input', { class: `input ${extra.mono ? 'mono' : ''}`, id, type, 'aria-label': label, autocomplete: extra.auto || 'off', placeholder: extra.ph || '' });
  const user = mk('u', 'Usuário', 'text', { auto: 'username' }), pass = mk('p', 'Senha', 'password', { auto: 'current-password' });
  const pass2 = mk('p2', 'Repetir senha', 'password', { auto: 'new-password' }), key = mk('k', 'License Key', 'text', { mono: true, ph: 'KRM-XXXX-XXXX-XXXX-XXXX' });
  const remember = h('input', { type: 'checkbox', checked: true });
  const submit = h('button', { class: 'btn primary', style: { width: '100%', height: '44px' }, type: 'button' });
  const title = h('h2'), sub = h('p', { class: 'sub' });
  const fPass2 = field('Repetir senha', pass2), fKey = field('License Key', key, 'Cada key só pode ser usada uma vez e é validada no servidor.');
  const tabs = h('div', { class: 'tabs', role: 'tablist' });
  const tL = h('button', { type: 'button', role: 'tab', onclick: () => set('login'), text: 'Entrar' });
  const tR = h('button', { type: 'button', role: 'tab', onclick: () => set('register'), text: 'Criar conta' });
  tabs.append(tL, tR);

  function set(m) {
    mode = m; clear(errBox);
    tL.className = m === 'login' ? 'on' : ''; tR.className = m === 'register' ? 'on' : '';
    title.textContent = m === 'login' ? 'Bem-vindo de volta' : 'Ative sua licença';
    sub.textContent = m === 'login' ? 'Entre com sua conta para acessar o KRM TWEAKS.' : 'Você precisa de uma License Key válida para criar a conta.';
    fPass2.style.display = fKey.style.display = m === 'register' ? '' : 'none';
    submit.textContent = m === 'login' ? 'Entrar' : 'Criar conta e ativar';
    pass.autocomplete = m === 'login' ? 'current-password' : 'new-password';
  }
  const showErr = (t) => clear(errBox).append(h('div', { class: 'err', role: 'alert', text: t }));

  async function go() {
    clear(errBox);
    const u = user.value.trim(), p = pass.value;
    if (!u || !p) return showErr('Informe usuário e senha.');
    if (mode === 'register') {
      if (p !== pass2.value) return showErr('As senhas não conferem.');
      if (!key.value.trim()) return showErr('Informe a License Key.');
    }
    submit.disabled = true; const old = submit.textContent; submit.textContent = 'Aguarde…';
    const body = { username: u, password: p, hwid: state.machineId };
    if (mode === 'register') body.key = key.value.trim();
    const r = await api('POST', mode === 'login' ? '/api/auth/login' : '/api/auth/register', body, { remember: remember.checked });
    submit.disabled = false; submit.textContent = old;
    if (r.status === 200 || r.status === 201) { state.user = r.data.user; onAuthed(); }
    else showErr(r.data.message || 'Não foi possível concluir. Tente novamente.');
  }
  submit.addEventListener('click', go);
  root.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });

  clear(root).append(h('div', { class: 'auth' },
    h('div', { class: 'showcase' }, h('img', { src: 'assets/logo.webp', alt: 'KRM TWEAKS' }), h('p', { text: 'Otimização e diagnóstico para PC gamer' })),
    h('div', { class: 'panel' }, tabs, title, sub, errBox,
      field('Usuário', user), field('Senha', pass), fPass2, fKey,
      h('label', { class: 'check', style: { marginBottom: '16px' } }, remember, 'Manter conectado neste computador'),
      submit,
      h('div', { class: 'foot' }, h('span', { text: `PC: ${state.machineId.slice(0, 8)}…` }), h('span', { text: state.serverUrl })))));
  if (state.bootNotice) showErr(state.bootNotice);
  set('login'); user.focus();
}
function field(label, input, hint) {
  return h('div', { class: 'field' }, h('label', { for: input.id, text: label }), input, hint ? h('span', { class: 'hint', text: hint }) : null);
}
