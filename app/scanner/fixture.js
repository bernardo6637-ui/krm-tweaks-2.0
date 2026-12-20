'use strict';
// Dados SIMULADOS, usados apenas fora do Windows (desenvolvimento e testes). Nunca aparecem no app instalado.
module.exports = {
  cpu: { name: 'AMD Ryzen 5 5500', manufacturer: 'AuthenticAMD', cores: 6, threads: 12, maxMhz: 3600, socket: 'AM4', l3Kb: 16384 },
  gpus: [
    { name: 'AMD Radeon RX 6600', vendor: 'Advanced Micro Devices, Inc.', vramBytes: 8589934592, adapterRam: 4293918720, driver: '31.0.21924.61', driverDate: '2025-08-12' },
    { name: 'Parsec Virtual Display Adapter', vendor: 'Parsec', adapterRam: 0, driver: '1.0' },
  ],
  ram: [
    { capacity: 17179869184, speed: 3200, configured: 3200, smbiosType: 26, maker: 'Kingston', part: 'KF432C16BB/16', slot: 'DIMM_A2' },
  ],
  os: { caption: 'Microsoft Windows 10 Pro', version: '10.0.19045', build: '19045', arch: '64 bits', bootEpoch: Math.floor(Date.now() / 1000) - 3 * 3600 - 420, totalKb: 16678912, freeKb: 6291456 },
  cs: { name: 'DESKTOP-KRM01', maker: 'Gigabyte Technology Co., Ltd.', model: 'B450M DS3H', pcType: 1 },
  board: { maker: 'Gigabyte Technology Co., Ltd.', product: 'B450M DS3H V2' },
  bios: { maker: 'American Megatrends Inc.', version: 'F62', date: '2023-04-18' },
  disks: [
    { name: 'WD Blue SN570 500GB', media: 'SSD', bus: 'NVMe', size: 500107862016, health: 'Healthy', status: 'OK' },
    { name: 'Seagate BarraCuda 1TB', media: 'HDD', bus: 'SATA', size: 1000204886016, health: 'Healthy', status: 'OK' },
  ],
  volumes: [
    { letter: 'C', label: 'Windows', size: 499000000000, free: 31000000000 },
    { letter: 'D', label: 'Jogos', size: 999000000000, free: 612000000000 },
  ],
};
