// Gráficos em canvas (sem bibliotecas): linhas com área e o dial do "KRM Score".
export function lineChart(canvas, series, { max = 100, grid = true, fill = true, points = 60 } = {}) {
  const dpr = window.devicePixelRatio || 1, w = canvas.clientWidth, hgt = canvas.clientHeight;
  if (!w || !hgt) return;
  if (canvas.width !== w * dpr || canvas.height !== hgt * dpr) { canvas.width = w * dpr; canvas.height = hgt * dpr; }
  const c = canvas.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, hgt);
  const pad = grid ? 4 : 2, H = hgt - pad * 2;
  if (grid) {
    c.strokeStyle = 'rgba(255,255,255,.06)'; c.lineWidth = 1;
    for (let i = 0; i <= 4; i++) { const y = pad + (H * i) / 4; c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); }
  }
  const step = w / (points - 1);
  for (const s of series) {
    const d = s.data.slice(-points); if (d.length < 2) continue;
    const off = points - d.length;
    const xy = d.map((v, i) => [(i + off) * step, pad + H - (Math.min(Math.max(v ?? 0, 0), max) / max) * H]);
    c.beginPath(); xy.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    if (fill) {
      const g = c.createLinearGradient(0, 0, 0, hgt); g.addColorStop(0, s.color + '55'); g.addColorStop(1, s.color + '00');
      c.save(); c.lineTo(xy[xy.length - 1][0], hgt); c.lineTo(xy[0][0], hgt); c.closePath(); c.fillStyle = g; c.fill(); c.restore();
      c.beginPath(); xy.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    }
    c.strokeStyle = s.color; c.lineWidth = 2; c.lineJoin = 'round'; c.shadowColor = s.color; c.shadowBlur = 8; c.stroke(); c.shadowBlur = 0;
  }
}

const NS = 'http://www.w3.org/2000/svg';
// Dial de 270° com marcações que acendem de vermelho a laranja e agulha com brilho (herdado do velocímetro da logo).
export function gaugeSvg() {
  const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', '0 0 240 240');
  const mk = (n, a, p) => { const e = document.createElementNS(NS, n); for (const k in a) e.setAttribute(k, a[k]); (p || svg).append(e); return e; };
  const defs = mk('defs', {});
  const gl = mk('filter', { id: 'glow', x: '-50%', y: '-50%', width: '200%', height: '200%' }, defs); mk('feGaussianBlur', { stdDeviation: '3', result: 'b' }, gl);
  const mg = mk('feMerge', {}, gl); mk('feMergeNode', { in: 'b' }, mg); mk('feMergeNode', { in: 'SourceGraphic' }, mg);
  const N = 45, ticks = [];
  for (let i = 0; i < N; i++) {
    const a = ((-135 + (270 * i) / (N - 1)) - 90) * (Math.PI / 180), long = i % 5 === 0;
    const r1 = 112, r2 = long ? 92 : 100;
    ticks.push(mk('line', { x1: 120 + r1 * Math.cos(a), y1: 120 + r1 * Math.sin(a), x2: 120 + r2 * Math.cos(a), y2: 120 + r2 * Math.sin(a),
      stroke: '#2a1a1d', 'stroke-width': long ? 4 : 2.5, 'stroke-linecap': 'round' }));
  }
  mk('circle', { cx: 120, cy: 120, r: 78, fill: '#0a0708', stroke: '#2a1a1d' });
  const needle = mk('g', { class: 'needle', style: 'transform:rotate(-135deg)' });
  mk('polygon', { points: '117,120 120,34 123,120', fill: '#ff2d3d', filter: 'url(#glow)' }, needle);
  mk('circle', { cx: 120, cy: 120, r: 9, fill: '#140e10', stroke: '#ff2d3d', 'stroke-width': 2 });
  return {
    svg,
    set(score) {
      const lit = Math.round((score / 100) * (N - 1));
      ticks.forEach((t, i) => {
        const k = i / (N - 1);
        t.setAttribute('stroke', i <= lit ? (k > .66 ? '#ff7a1a' : k > .33 ? '#ff4a2a' : '#e8101f') : '#2a1a1d');
        if (i <= lit) t.setAttribute('filter', 'url(#glow)'); else t.removeAttribute('filter');
      });
      needle.style.transform = `rotate(${-135 + 270 * (score / 100)}deg)`;
    },
  };
}
