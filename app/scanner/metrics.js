'use strict';
// Métricas em tempo real: CPU e RAM via Node; GPU via nvidia-smi (se houver) ou contadores do Windows.
const os = require('node:os');
const { spawn } = require('node:child_process');
const { findNvidiaSmi, run, psArgs, scriptPath, IS_WIN } = require('./index');

function cpuTimes() {
  let idle = 0, total = 0;
  for (const c of os.cpus()) { for (const k in c.times) total += c.times[k]; idle += c.times.idle; }
  return { idle, total };
}

function startMetrics(emit) {
  let stopped = false, prev = cpuTimes(), live = {}, nv = null, ps = null, timer = null;
  const history = [];

  if (IS_WIN) {
    ps = spawn('powershell.exe', psArgs(scriptPath('live.ps1')), { windowsHide: true });
    let buf = '';
    ps.stdout.on('data', (d) => {
      buf += d.toString('utf8');
      let i; while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        try { live = JSON.parse(line); } catch {}
      }
    });
    ps.on('error', () => {});
  }
  findNvidiaSmi().then((p) => { nv = p; });

  async function nvidiaSample() {
    if (!nv) return null;
    try {
      const out = await run(nv, ['--query-gpu=utilization.gpu,temperature.gpu,clocks.gr,memory.used,memory.total,power.draw', '--format=csv,noheader,nounits'], 3000);
      const [util, temp, clock, used, total, power] = out.trim().split('\n')[0].split(',').map((s) => parseFloat(s));
      return { util, temp, clockMhz: clock, vramUsed: used * 1048576, vramTotal: total * 1048576, powerW: isNaN(power) ? null : power, source: 'nvidia-smi' };
    } catch { return null; }
  }

  async function tick() {
    if (stopped) return;
    const cur = cpuTimes();
    const dTotal = cur.total - prev.total, dIdle = cur.idle - prev.idle; prev = cur;
    const cpu = dTotal > 0 ? Math.round((1 - dIdle / dTotal) * 1000) / 10 : 0;
    const total = os.totalmem(), free = os.freemem();
    let gpu = await nvidiaSample();
    if (!gpu && live.gpu != null) gpu = { util: live.gpu, temp: null, clockMhz: null, source: 'windows-counters' };
    const sample = {
      t: Date.now(), cpu: { usage: cpu, mhz: live.cpuMhz || null, tempC: null },
      ram: { totalBytes: total, usedBytes: total - free, usagePct: Math.round(((total - free) / total) * 1000) / 10 },
      gpu,
    };
    history.push(sample); if (history.length > 120) history.shift();
    emit(sample);
    timer = setTimeout(tick, 1000);
  }
  timer = setTimeout(tick, 500);

  return () => { stopped = true; clearTimeout(timer); if (ps) { try { ps.kill(); } catch {} } };
}
module.exports = { startMetrics };
