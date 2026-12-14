import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { toKo } from '../src/ko.js';
import { CARNIVAL } from '../src/adapters/carnival.js';
import { PONANT_SHIPS, PG_SHIP_NAME } from '../src/adapters/ponant.js';

const load = (n) => JSON.parse(fs.readFileSync(new URL(`./fixtures/${n}.json`, import.meta.url), 'utf8'));
const clean = (s) => String(s).split('#@#')[0].trim();
const hasHangul = (s) => /[가-힣]/.test(s);

test('toKo translates known ships', () => {
  assert.equal(toKo('ship', 'Eurodam'), '유로담');
  assert.equal(toKo('ship', 'Le Paul Gauguin'), '폴 고갱');
});

test('toKo returns the original text for unknown names', () => {
  assert.equal(toKo('ship', 'Some New Ship'), 'Some New Ship');
  assert.equal(toKo('port', 'Nowhere, Atlantis'), 'Nowhere, Atlantis');
});

test('toKo maps region keys to Korean labels', () => {
  assert.equal(toKo('region', 'alaska'), '알래스카');
});

test('every ship the adapters can filter on has a Korean name', () => {
  const names = [...Object.keys(CARNIVAL.hal.ships), ...Object.keys(CARNIVAL.sbn.ships), ...Object.keys(PONANT_SHIPS), PG_SHIP_NAME];
  for (const n of names) assert.ok(hasHangul(toKo('ship', n)), `ship missing: ${n}`);
});

test('every ship and port in the captured fixtures has a Korean name', () => {
  const ships = new Set();
  const ports = new Set();
  for (const n of ['hal', 'sbn']) {
    const j = load(n);
    for (const d of [...j.response.docs, ...Object.values(j.expanded).flatMap((e) => e.docs)]) {
      ships.add(clean(d.shipName)); ports.add(clean(d.embarkPortName)); ports.add(clean(d.disembarkPortName));
    }
  }
  for (const n of ['ponant', 'pg']) {
    for (const p of load(n).response.products) { ships.add(p.ship); ports.add(p.from); ports.add(p.to); }
  }
  for (const s of ships) assert.ok(hasHangul(toKo('ship', s)), `ship missing: ${s}`);
  for (const p of ports) assert.ok(hasHangul(toKo('port', p)), `port missing: ${p}`);
});
