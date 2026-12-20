import { h, icon, clear, fmtBytes, fmtGB, fmtUptime, toast } from './ui.js';
import { state } from './state.js';
import { lineChart, gaugeSvg } from './charts.js';
import { evaluate, score, verdict } from './alerts.js';

const COLORS = { cpu: '#ff2d3d', gpu: '#ff7a1a', ram: '#cfd3d9' };
const SEV_LABEL = { crit: 'Crítico', warn: 'Atenção', info: 'Informativo' };
const SEV_BADGE = { crit: 'crit', warn: 'warn', info: 'suspect' };

export function dashboard(el, { go, rerender }) {
  const hw = state.hw;
  if (!hw) {
    el.append(h('div', { class: 'page' }, h('header', {}, h('div', {}, h('h1', { text: 'Início' }))),
      h('div', { class: 'card' }, h('h3', {}, icon('alert'), 'Não foi possível ler o hardware'),
        h('p', { class: 'muted', text: state.hwError || 'O scanner não retornou dados.' }),
        h('div', { style: { marginTop: '14px' } }, h('button', { class: 'btn primary', text: 'Tentar de novo', onclick: () => rescan(rerender, null) })))));
    return () => {};
  }

  const gauge = gaugeSvg(); const gVal = h('b', { text: '0' });
  const headline = h('div', { class: 'status' }); const sub = h('span');
  const alertBox = h('div', { class: 'alerts' });
  const alertCount = h('span', { class: 'badge' });
  let sig = '';

  function refreshAlerts() {
    const al = evaluate(hw, state.samples), sc = score(al);
    const s = al.map((a) => a.id).join('|') + sc; if (s === sig) return; sig = s;
    gauge.set(sc); gVal.textContent = String(sc);
    clear(headline).append(h('span', { class: `badge ${sc >= 90 ? 'ok' : sc >= 70 ? 'warn' : 'crit'}`, text: sc >= 90 ? 'Saudável' : sc >= 70 ? 'Atenção' : 'Problemas' }), verdict(sc));
    const conf = al.filter((a) => a.certainty === 'confirmado').length, sus = al.length - conf;
    sub.textContent = al.length ? `${conf} confirmado${conf === 1 ? '' : 's'} e ${sus} suspeita${sus === 1 ? '' : 's'} nas verificações atuais.` : 'Nenhum problema encontrado nas verificações atuais.';
    alertCount.textContent = String(al.length);
    clear(alertBox);
    if (!al.length) alertBox.append(h('div', { class: 'empty', text: 'Nenhum alerta. Seu PC passou em todas as verificações desta versão.' }));
    for (const a of al.sort((x, y) => ['crit', 'warn', 'info'].indexOf(x.sev) - ['crit', 'warn', 'info'].indexOf(y.sev)))
      alertBox.append(h('div', { class: `alert ${a.sev}` }, h('div', {}, h('b', { text: a.title }), h('p', { text: a.explain }), h('div', { class: 'adv', text: a.advice })),
        h('div', { class: 'bs' }, h('span', { class: `badge ${SEV_BADGE[a.sev]}`, text: SEV_LABEL[a.sev] }), h('span', { class: `badge ${a.certainty === 'confirmado' ? 'ok' : 'suspect'}`, text: a.certainty === 'confirmado' ? 'Confirmado' : 'Suspeita' }), h('span', { class: 'muted', style: { fontSize: '12px' }, text: a.component }))));
  }

  // ---- tiles ao vivo ----
  const tile = (key, label, ic) => {
    const big = h('div', { class: 'big' }), tsub = h('div', { class: 'sub' }), cv = h('canvas');
    return { key, big, tsub, cv, el: h('div', { class: 'card tile' }, h('div', { class: 'top' }, h('span', { text: label }), icon(ic)), big, tsub, cv) };
  };
  const tCpu = tile('cpu', 'Processador', 'cpu'), tGpu = tile('gpu', 'Placa de vídeo', 'gpu'), tRam = tile('ram', 'Memória RAM', 'ram'), tTmp = tile('tmp', 'Temperatura', 'pulse');
  const chart = h('canvas'); const hist = { cpu: [], gpu: [], ram: [] };
  const setBig = (t, v, unit = '%') => { clear(t.big); t.big.append(v == null ? '—' : String(Math.round(v)), v == null ? '' : h('small', { text: unit })); };

  function onMetrics(s) {
    if (!s) return;
    hist.cpu.push(s.cpu.usage); hist.ram.push(s.ram.usagePct); hist.gpu.push(s.gpu ? s.gpu.util : null);
    for (const k in hist) if (hist[k].length > 60) hist[k].shift();
    setBig(tCpu, s.cpu.usage); tCpu.tsub.textContent = s.cpu.mhz ? `${s.cpu.mhz} MHz · ${hw.cpu.threads || '?'} threads` : `${hw.cpu.cores || '?'} núcleos · ${hw.cpu.threads || '?'} threads`;
    setBig(tGpu, s.gpu ? s.gpu.util : null);
    tGpu.tsub.textContent = s.gpu ? (s.gpu.clockMhz ? `${s.gpu.clockMhz} MHz` : 'Uso do 3D') + (s.gpu.vramUsed ? ` · VRAM ${fmtGB(s.gpu.vramUsed)}` : '') : 'Sem leitura de uso nesta GPU';
    setBig(tRam, s.ram.usagePct); tRam.tsub.textContent = `${fmtGB(s.ram.usedBytes)} de ${fmtGB(s.ram.totalBytes)}`;
    const gt = s.gpu && s.gpu.temp != null && !isNaN(s.gpu.temp) ? s.gpu.temp : null;
    setBig(tTmp, gt, '°C'); tTmp.tsub.textContent = gt != null ? 'GPU · CPU requer sensor (Fase 3)' : 'Leitura de temperatura chega na Fase 3';
    draw();
  }
  function draw() {
    lineChart(tCpu.cv, [{ data: hist.cpu, color: COLORS.cpu }], { grid: false });
    lineChart(tGpu.cv, [{ data: hist.gpu, color: COLORS.gpu }], { grid: false });
    lineChart(tRam.cv, [{ data: hist.ram, color: COLORS.ram }], { grid: false });
    lineChart(chart, [{ data: hist.ram, color: COLORS.ram }, { data: hist.gpu, color: COLORS.gpu }, { data: hist.cpu, color: COLORS.cpu }]);
  }
  for (const s of state.samples) { hist.cpu.push(s.cpu.usage); hist.ram.push(s.ram.usagePct); hist.gpu.push(s.gpu ? s.gpu.util : null); }
  const handler = (e) => onMetrics(e.detail); document.addEventListener('krm:metrics', handler);
  const timer = setInterval(refreshAlerts, 5000);

  const first = state.user.username;
  const rescanBtn = h('button', { class: 'btn primary', onclick: () => rescan(rerender, rescanBtn) }, icon('refresh'), 'Reanalisar PC');
  const hero = h('div', { class: 'hero card' },
    h('div', { class: 'gauge' }, gauge.svg, h('div', { class: 'val' }, gVal, h('span', { text: 'saúde do sistema' }))),
    h('div', {}, h('h1', { text: `Olá, ${first}` }), h('div', { class: 'machine', text: `${hw.computerName} · ${hw.os.name}${hw.os.build ? ' (build ' + hw.os.build + ')' : ''}` }), headline, h('p', { class: 'muted', style: { marginBottom: '16px' } }, sub),
      h('div', { class: 'actions' }, rescanBtn, h('button', { class: 'btn', text: 'Ver alertas', onclick: () => alertsCard.scrollIntoView({ behavior: 'smooth', block: 'start' }) }), h('button', { class: 'btn', text: 'Diagnóstico completo', onclick: () => go('diagnostic') }))));

  const alertsCard = h('div', { class: 'card' }, h('h3', {}, icon('alert'), 'Alertas do sistema ', alertCount), alertBox);
  const chartCard = h('div', { class: 'card chartcard', style: { marginTop: '14px' } }, h('h3', {}, icon('pulse'), 'Monitor em tempo real (60 s)'), chart,
    h('div', { class: 'legend' }, ...[['cpu', 'CPU'], ['gpu', 'GPU'], ['ram', 'RAM']].map(([k, l]) => h('span', {}, h('i', { style: { background: COLORS[k] } }), l))));

  const SHORT = [['games', 'Jogos', 'gamepad'], ['diagnostic', 'O que está travando?', 'pulse'], ['windows', 'Windows Tweaks', 'windows'], ['upgrade', 'PC Upgrade', 'upgrade'], ['network', 'Rede', 'wifi'], ['fps', 'FPS Monitor', 'chart']];

  el.append(h('div', { class: 'page' },
    hw.simulated ? h('div', { class: 'simbanner', text: 'Modo de desenvolvimento: os dados de hardware abaixo são simulados. No Windows o app lê o seu PC de verdade.' }) : null,
    hero, h('div', { class: 'tiles' }, tCpu.el, tGpu.el, tRam.el, tTmp.el), chartCard,
    h('div', { style: { marginTop: '14px' } }, alertsCard),
    h('div', { class: 'section-title', text: 'Seu hardware' }), hardwareCards(hw),
    h('div', { class: 'section-title', text: 'Atalhos' }),
    h('div', { class: 'shortcuts' }, SHORT.map(([id, l, ic]) => h('button', { class: 'shortcut', onclick: () => go(id) }, icon(ic), l)))));

  refreshAlerts(); if (state.lastMetrics) onMetrics(state.lastMetrics); else draw();
  requestAnimationFrame(draw);
  return () => { document.removeEventListener('krm:metrics', handler); clearInterval(timer); };
}

async function rescan(rerender, btn) {
  if (btn) { btn.disabled = true; btn.lastChild.textContent = 'Analisando…'; }
  const r = await window.krm.hw.scan();
  if (r.ok) { state.hw = r.data; state.hwError = null; toast('Análise atualizada.', 'ok'); } else { state.hwError = r.message; toast('Falha ao ler o hardware.', 'error'); }
  rerender();
}

const kv = (rows) => h('dl', { class: 'kv' }, rows.filter(Boolean).flatMap(([k, v]) => [h('dt', { text: k }), h('dd', {}, v == null || v === '' ? '—' : v)]));
function hardwareCards(hw) {
  const g = hw.primaryGpu, cpu = hw.cpu, r = hw.ram, b = hw.board;
  const gpuRows = hw.gpus.length ? [...hw.gpus].sort((a) => (a === g ? -1 : 1)).flatMap((x, i) => [
    i ? ['', h('hr', { style: { border: 0, borderTop: '1px solid var(--line)', margin: '4px 0' } })] : null,
    ['Modelo', x.name], ['Fabricante', x.vendor], ['VRAM', x.vramBytes ? fmtGB(x.vramBytes) + (x.vramApprox ? ' (pode ser maior)' : '') : '—'], ['Driver', x.driver ? `${x.driver}${x.driverDate ? ' · ' + x.driverDate : ''}` : '—']]) : [['Placa de vídeo', 'Não detectada']];
  return h('div', { class: 'hwgrid' },
    h('div', { class: 'card' }, h('h3', {}, icon('cpu'), 'Processador'), kv([['Modelo', cpu.name], ['Fabricante', cpu.vendor], ['Núcleos / threads', `${cpu.cores ?? '?'} / ${cpu.threads ?? '?'}`], ['Frequência máx.', cpu.maxMhz ? `${(cpu.maxMhz / 1000).toFixed(2)} GHz` : '—'], ['Soquete', cpu.socket], ['Cache L3', cpu.l3Mb ? cpu.l3Mb + ' MB' : '—']])),
    h('div', { class: 'card' }, h('h3', {}, icon('gpu'), 'Placa de vídeo'), kv(gpuRows)),
    h('div', { class: 'card' }, h('h3', {}, icon('ram'), 'Memória RAM'), kv([['Capacidade', fmtGB(r.totalBytes)], ['Tipo', r.type], ['Frequência', r.speedMhz ? `${r.speedMhz} MHz${r.ratedMhz && r.ratedMhz !== r.speedMhz ? ' (nominal ' + r.ratedMhz + ')' : ''}` : '—'], ['Pentes', String(r.modules.length || '—')], ['Marca', [...new Set(r.modules.map((m) => m.maker).filter(Boolean))].join(', ')]])),
    h('div', { class: 'card' }, h('h3', {}, icon('server'), 'Placa-mãe e BIOS'), kv([['Fabricante', b.vendor], ['Modelo', b.model], ['Chipset', b.chipset ? `${b.chipset} (inferido do modelo)` : 'Não identificado'], ['BIOS', b.biosVersion], ['Data da BIOS', b.biosDate], ['Fabricante da BIOS', b.biosVendor]])),
    h('div', { class: 'card' }, h('h3', {}, icon('hdd'), 'Armazenamento'),
      hw.disks.map((d) => h('div', { class: 'disk' }, h('span', {}, h('span', { class: `badge ${d.kind === 'HDD' ? '' : 'red'}`, text: d.kind }), ' ', d.name), h('span', { class: 'muted', text: `${fmtBytes(d.sizeBytes, 0)}${d.health ? ' · ' + (d.health === 'Healthy' ? 'Saudável' : d.health) : ''}` }))),
      hw.volumes.map((v) => h('div', { style: { marginTop: '10px', fontSize: '13px' } }, h('div', { style: { display: 'flex', justifyContent: 'space-between' } }, h('span', { text: `${v.letter}:${v.label ? ' ' + v.label : ''}` }), h('span', { class: 'muted', text: `${fmtGB(v.freeBytes)} livres de ${fmtGB(v.sizeBytes)}` })), h('div', { class: 'meter' }, h('i', { style: { width: `${Math.round(((v.sizeBytes - v.freeBytes) / v.sizeBytes) * 100)}%` } }))))),
    h('div', { class: 'card' }, h('h3', {}, icon('windows'), 'Sistema operacional'), kv([['Windows', hw.os.name], ['Edição', hw.os.caption], ['Build', hw.os.build], ['Arquitetura', hw.os.arch], ['Ligado há', fmtUptime(hw.os.bootAt)], ['Computador', hw.machine ? [hw.machine.maker, hw.machine.model].filter(Boolean).join(' ') : hw.computerName]])));
}
