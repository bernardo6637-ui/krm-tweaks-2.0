'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { normalize, inferChipset } = require('./normalize');
const fixture = require('./fixture');

test('normaliza o hardware de exemplo', () => {
  const n = normalize(fixture, { simulated: true });
  assert.equal(n.cpu.vendor, 'AMD');
  assert.equal(n.cpu.threads, 12);
  assert.equal(n.gpus.length, 1, 'adaptador virtual deve ser ignorado');
  assert.equal(n.primaryGpu.vendor, 'AMD');
  assert.equal(n.primaryGpu.vramBytes, 8 * 1024 ** 3, 'VRAM vem do registro, não do AdapterRAM limitado a 4 GB');
  assert.equal(n.ram.type, 'DDR4');
  assert.equal(n.ram.totalBytes, 16 * 1024 ** 3);
  assert.equal(n.board.chipset, 'B450');
  assert.deepEqual(n.disks.map((d) => d.kind), ['NVMe', 'HDD']);
  assert.equal(n.os.name, 'Windows 10');
});
test('Windows 11 é detectado pelo build', () => {
  assert.equal(normalize({ ...fixture, os: { ...fixture.os, build: '22631' } }).os.name, 'Windows 11');
});
test('prefere GPU dedicada à integrada e usa VRAM da NVIDIA quando disponível', () => {
  const raw = { ...fixture, gpus: [
    { name: 'AMD Radeon(TM) Graphics', vendor: 'Advanced Micro Devices, Inc.', adapterRam: 536870912 },
    { name: 'NVIDIA GeForce RTX 3060', vendor: 'NVIDIA', adapterRam: 4293918720, driver: '32.0.15.6636' } ] };
  const n = normalize(raw, { nvidia: { vramBytes: 12 * 1024 ** 3, driver: '566.36' } });
  assert.equal(n.primaryGpu.name, 'NVIDIA GeForce RTX 3060');
  assert.equal(n.primaryGpu.vramBytes, 12 * 1024 ** 3);
  assert.equal(n.primaryGpu.driver, '566.36');
});
test('campos ausentes não quebram a normalização', () => {
  const n = normalize({});
  assert.equal(n.gpus.length, 0); assert.equal(n.primaryGpu, null); assert.equal(n.ram.totalBytes, 0);
});
test('chipset inferido do modelo da placa-mãe', () => {
  assert.equal(inferChipset('ROG STRIX B550-F GAMING'), 'B550');
  assert.equal(inferChipset('PRIME Z790-P'), 'Z790');
  assert.equal(inferChipset('Mancer B450M-DA'), 'B450');
  assert.equal(inferChipset('Modelo desconhecido'), null);
});
