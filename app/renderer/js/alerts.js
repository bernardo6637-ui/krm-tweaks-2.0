// Verificações da Fase 1. Cada alerta diz se é CONFIRMADO (medido) ou SUSPEITA (indício que precisa ser verificado).
import { fmtGB } from './ui.js';

export function evaluate(hw, samples) {
  const out = [];
  if (!hw) return out;
  const recent = samples.slice(-10);
  const avg = (f) => (recent.length ? recent.reduce((s, x) => s + (f(x) || 0), 0) / recent.length : null);

  const ramPct = avg((s) => s.ram.usagePct);
  if (ramPct != null && ramPct >= 90) out.push({ id: 'ram-high', sev: 'crit', certainty: 'confirmado', component: 'Memória RAM',
    title: `RAM em ${Math.round(ramPct)}% de uso`, explain: 'Com a memória quase cheia o Windows passa a usar o disco como memória (paginação), o que causa travadas.',
    advice: 'Feche programas pesados. A lista de aplicativos que mais consomem chega na Fase 2.' });
  else if (ramPct != null && ramPct >= 80) out.push({ id: 'ram-warn', sev: 'warn', certainty: 'confirmado', component: 'Memória RAM',
    title: `RAM em ${Math.round(ramPct)}% de uso`, explain: 'Pouca folga de memória para abrir um jogo junto com outros programas.', advice: 'Evite deixar navegador e launchers abertos durante o jogo.' });

  const totalGb = hw.ram.totalBytes / 1024 ** 3;
  if (totalGb && totalGb < 8) out.push({ id: 'ram-small', sev: 'warn', certainty: 'confirmado', component: 'Memória RAM',
    title: `Apenas ${fmtGB(hw.ram.totalBytes)} de RAM`, explain: 'Jogos atuais e o próprio Windows pedem 8 GB ou mais para rodar sem travar.', advice: 'Um upgrade de memória é o ganho mais direto neste PC.' });

  if (hw.ram.modules.length === 1 && !(hw.machine && hw.machine.isLaptop) && totalGb >= 4) out.push({ id: 'ram-single', sev: 'info', certainty: 'suspeita', component: 'Memória RAM',
    title: 'Memória provavelmente em canal único', explain: 'Há apenas 1 pente detectado. Em PCs de mesa, dois pentes iguais (canal duplo) costumam dar mais desempenho em jogos, principalmente com CPU e vídeo integrado AMD.',
    advice: 'Confirme quantos slots a placa-mãe tem. Se houver slot livre, adicionar um pente igual pode ajudar.' });

  if (hw.ram.ratedMhz && hw.ram.speedMhz && hw.ram.speedMhz < hw.ram.ratedMhz) out.push({ id: 'ram-speed', sev: 'info', certainty: 'suspeita', component: 'Memória RAM',
    title: `Memória a ${hw.ram.speedMhz} MHz, nominal ${hw.ram.ratedMhz} MHz`, explain: 'O pente pode estar rodando abaixo da velocidade anunciada, o que acontece quando o XMP/EXPO está desligado na BIOS.',
    advice: 'A verificação completa de XMP/EXPO e o passo a passo seguro chegam na Fase 3 (BIOS Tweaks). A BIOS nunca é alterada automaticamente.' });

  for (const v of hw.volumes) {
    if (!v.sizeBytes) continue;
    const free = v.freeBytes / v.sizeBytes;
    if (free < 0.05) out.push({ id: `disk-${v.letter}`, sev: 'crit', certainty: 'confirmado', component: `Disco ${v.letter}:`,
      title: `${v.letter}: com apenas ${Math.round(free * 100)}% livre (${fmtGB(v.freeBytes)})`, explain: 'Pouco espaço livre deixa o Windows e os jogos lentos e impede atualizações.', advice: 'Libere espaço desinstalando o que não usa. A limpeza guiada chega na Fase 2.' });
    else if (free < 0.15) out.push({ id: `disk-${v.letter}`, sev: 'warn', certainty: 'confirmado', component: `Disco ${v.letter}:`,
      title: `${v.letter}: com ${Math.round(free * 100)}% livre (${fmtGB(v.freeBytes)})`, explain: 'Menos de 15% livre já pode reduzir o desempenho, principalmente em SSD.', advice: 'Planeje liberar espaço em breve.' });
  }
  for (const d of hw.disks) {
    if (d.health && d.health !== 'Healthy') out.push({ id: `health-${d.name}`, sev: 'crit', certainty: 'confirmado', component: `${d.kind} ${d.name}`,
      title: `Disco reporta estado "${d.health}"`, explain: 'O próprio Windows indica que este disco não está saudável. Há risco de perda de dados.', advice: 'Faça backup dos arquivos importantes agora e considere trocar o disco.' });
  }
  const gpu = hw.primaryGpu;
  if (gpu && gpu.integrated && hw.gpus.length === 1 && !(hw.machine && hw.machine.isLaptop)) out.push({ id: 'gpu-igpu', sev: 'info', certainty: 'confirmado', component: 'Placa de vídeo',
    title: 'Somente vídeo integrado detectado', explain: 'Nenhuma placa de vídeo dedicada foi encontrada. Jogos 3D modernos ficam limitados.', advice: 'Se você tem uma placa dedicada, confira se o monitor está ligado nela e se o driver está instalado.' });
  return out;
}

export function score(alerts) {
  let s = 100;
  for (const a of alerts) {
    const base = a.sev === 'crit' ? 25 : a.sev === 'warn' ? 10 : 4;
    s -= a.certainty === 'confirmado' ? base : Math.ceil(base / 2);
  }
  return Math.max(0, s);
}
export const verdict = (s) => (s >= 90 ? 'Seu PC está saudável' : s >= 70 ? 'Seu PC está bom, com pontos de atenção' : s >= 40 ? 'Seu PC tem problemas a resolver' : 'Seu PC precisa de atenção urgente');
