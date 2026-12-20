'use strict';
// Converte a saída bruta do PowerShell em um objeto estável para a interface.
const arr = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);
const GB = 1024 ** 3;

const RAM_TYPES = { 20: 'DDR', 21: 'DDR2', 24: 'DDR3', 26: 'DDR4', 27: 'LPDDR', 28: 'LPDDR2', 29: 'LPDDR3', 30: 'LPDDR4', 34: 'DDR5', 35: 'LPDDR5' };

function cpuVendor(m = '', name = '') {
  const s = `${m} ${name}`.toLowerCase();
  if (s.includes('amd') || s.includes('ryzen') || s.includes('athlon')) return 'AMD';
  if (s.includes('intel')) return 'Intel';
  return m || 'Desconhecido';
}
function gpuVendor(v = '', name = '') {
  const s = `${v} ${name}`.toLowerCase();
  if (s.includes('nvidia') || /\b(geforce|rtx|gtx|quadro)\b/.test(s)) return 'NVIDIA';
  if (s.includes('advanced micro') || s.includes('amd') || s.includes('radeon')) return 'AMD';
  if (s.includes('intel')) return 'Intel';
  return v || 'Desconhecido';
}
const VIRTUAL_GPU = /(basic display|basic render|parsec|virtual|remote|meta|indirect|displaylink|citrix)/i;
const INTEGRATED_GPU = /(radeon\(tm\) graphics|radeon graphics|vega \d+ graphics|uhd graphics|iris|intel\(r\) hd|hd graphics)/i;

// O modelo da placa-mãe costuma conter o chipset (ex.: "B450M-DA" -> B450). É inferência, não leitura direta.
const CHIPSET_RE = /\b(A320|B350|X370|B450|X470|A520|B550|X570|A620|B650E?|X670E?|X870E?|B850|H81|H110|H310|B360|B365|H370|Z370|Z390|H410|B460|H470|Z490|H510|B560|H570|Z590|H610|B660|H670|Z690|B760|H770|Z790|B860|Z890)/i;
function inferChipset(product = '') {
  const m = CHIPSET_RE.exec(String(product).toUpperCase());
  return m ? m[1].toUpperCase() : null;
}

function diskKind(d) {
  const bus = String(d.bus || '').toLowerCase(), media = String(d.media || '').toUpperCase();
  if (bus === 'nvme') return 'NVMe';
  if (media === 'SSD') return 'SSD';
  if (media === 'HDD') return 'HDD';
  return 'Desconhecido';
}

function normalize(raw, extra = {}) {
  const cpuR = raw.cpu || {};
  const gpuList = arr(raw.gpus).filter((g) => g.name && !VIRTUAL_GPU.test(g.name)).map((g) => {
    const vendor = gpuVendor(g.vendor, g.name);
    const nv = extra.nvidia && vendor === 'NVIDIA' ? extra.nvidia : null;
    const vramBytes = (nv && nv.vramBytes) || g.vramBytes || g.adapterRam || null;
    return {
      name: g.name, vendor, integrated: INTEGRATED_GPU.test(g.name),
      vramBytes, vramApprox: !(nv && nv.vramBytes) && !g.vramBytes,   // AdapterRAM trava em 4 GB
      driver: (nv && nv.driver) || g.driver || null, driverDate: g.driverDate || null,
    };
  });
  const primary = [...gpuList].sort((a, b) => (a.integrated - b.integrated) || ((b.vramBytes || 0) - (a.vramBytes || 0)))[0] || null;

  const mods = arr(raw.ram);
  const totalBytes = mods.reduce((s, m) => s + (m.capacity || 0), 0) || (raw.os ? raw.os.totalKb * 1024 : 0);
  const speedRated = Math.max(0, ...mods.map((m) => m.speed || 0));
  const speedNow = Math.max(0, ...mods.map((m) => m.configured || 0));
  const typeCode = (mods[0] || {}).smbiosType;

  const o = raw.os || {};
  const build = parseInt(o.build, 10) || 0;
  const winName = build >= 22000 ? 'Windows 11' : build ? 'Windows 10' : 'Windows';
  const caption = String(o.caption || '').replace(/^Microsoft\s+/i, '');

  const bb = raw.board || {}, bios = raw.bios || {};
  const disks = arr(raw.disks).map((d) => ({ name: d.name, kind: diskKind(d), sizeBytes: d.size, health: d.health || null, status: d.status ? String(d.status) : null }));

  return {
    scannedAt: Date.now(),
    simulated: !!extra.simulated,
    computerName: (raw.cs && raw.cs.name) || extra.hostname || 'PC',
    machine: raw.cs ? { maker: raw.cs.maker, model: raw.cs.model, isLaptop: raw.cs.pcType === 2 } : null,
    cpu: {
      vendor: cpuVendor(cpuR.manufacturer, cpuR.name), name: String(cpuR.name || 'Desconhecido').replace(/\s+/g, ' ').trim(),
      cores: cpuR.cores || null, threads: cpuR.threads || null, maxMhz: cpuR.maxMhz || null, socket: cpuR.socket || null,
      l3Mb: cpuR.l3Kb ? Math.round(cpuR.l3Kb / 1024) : null,
    },
    gpus: gpuList, primaryGpu: primary,
    ram: {
      totalBytes, freeBytes: o.freeKb ? o.freeKb * 1024 : null, speedMhz: speedNow || speedRated || null, ratedMhz: speedRated || null,
      type: RAM_TYPES[typeCode] || null, modules: mods.map((m) => ({ capacity: m.capacity, maker: m.maker, part: m.part, slot: m.slot })),
    },
    board: {
      vendor: bb.maker || null, model: bb.product || null, chipset: inferChipset(bb.product), chipsetInferred: true,
      biosVendor: bios.maker || null, biosVersion: bios.version || null, biosDate: bios.date || null,
    },
    disks,
    volumes: arr(raw.volumes).map((v) => ({ letter: v.letter, label: v.label, sizeBytes: v.size, freeBytes: v.free })),
    os: {
      name: winName, caption, build: o.build || null, version: o.version || null, arch: o.arch || null,
      bootAt: o.bootEpoch ? o.bootEpoch * 1000 : null,
    },
  };
}

module.exports = { normalize, inferChipset, GB };
