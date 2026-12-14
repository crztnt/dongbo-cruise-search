import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildCarnivalFq, buildCarnivalUrl, createCarnivalAdapter } from '../src/adapters/carnival.js';

const load = (n) => JSON.parse(fs.readFileSync(new URL(`./fixtures/${n}.json`, import.meta.url), 'utf8'));
const base = { months: [], region: null, ship: null, brands: ['hal', 'sbn'], nights: null };

test('buildCarnivalFq always limits to future departures', () => {
  assert.ok(buildCarnivalFq('hal', base).includes('departDate:[NOW/DAY+1DAY TO *]'));
});

test('buildCarnivalFq turns months into departDate ranges', () => {
  const fq = buildCarnivalFq('hal', { ...base, months: ['2027-03', '2027-12'] }).join(' ');
  assert.ok(fq.includes('[2027-03-01T00:00:00Z TO 2027-04-01T00:00:00Z}'));
  assert.ok(fq.includes('[2027-12-01T00:00:00Z TO 2028-01-01T00:00:00Z}'));
});

test('buildCarnivalFq turns night buckets into duration ranges', () => {
  assert.ok(buildCarnivalFq('hal', { ...base, nights: 'N11_13' }).includes('duration:[11 TO 13]'));
  assert.ok(buildCarnivalFq('hal', { ...base, nights: 'N14_PLUS' }).includes('duration:[14 TO *]'));
  assert.ok(buildCarnivalFq('sbn', { ...base, nights: 'N1_7' }).includes('duration:[1 TO 7]'));
});

test('buildCarnivalFq maps ship names to ship ids per brand', () => {
  assert.ok(buildCarnivalFq('hal', { ...base, ship: 'Eurodam' }).includes('shipId:ED'));
  assert.ok(buildCarnivalFq('sbn', { ...base, ship: 'Seabourn Quest' }).includes('shipId:SQ'));
});

test('buildCarnivalFq maps regions to destination codes', () => {
  assert.ok(buildCarnivalFq('hal', { ...base, region: 'alaska' }).includes('destinationIds:(A)'));
  assert.ok(buildCarnivalFq('sbn', { ...base, region: 'mediterranean' }).includes('destinationIds:(EM)'));
});

test('buildCarnivalUrl targets the brand search endpoint with paging', () => {
  const u = buildCarnivalUrl('hal', base, 40, 20);
  assert.ok(u.startsWith('https://www.hollandamerica.com/search/halcruisesearch?'));
  assert.ok(u.includes('start=40') && u.includes('rows=20'));
  assert.ok(buildCarnivalUrl('sbn', base, 0, 20).startsWith('https://www.seabourn.com/search/sbncruisesearch?'));
});

test('unsupported reports a ship that does not belong to the brand', () => {
  const hal = createCarnivalAdapter('hal', { fetchDocs: async () => ({ docs: [], expanded: {} }) });
  assert.deepEqual(hal.unsupported({ ...base, ship: 'Eurodam' }), []);
  assert.deepEqual(hal.unsupported({ ...base, ship: 'Seabourn Quest' }), ['선박']);
  assert.deepEqual(hal.unsupported(base), []);
});

test('adapter parses what fetchDocs returns', async () => {
  const hal = load('hal');
  const adapter = createCarnivalAdapter('hal', { fetchDocs: async () => ({ docs: hal.response.docs, expanded: hal.expanded }) });
  const results = await adapter.search(base, { signal: new AbortController().signal });
  assert.equal(adapter.brand, 'hal');
  assert.ok(results.length > 0);
  assert.equal(results[0].departures[0].price, 2864);
});

test('adapter passes brand, query and signal to fetchDocs', async () => {
  let seen;
  const adapter = createCarnivalAdapter('sbn', { fetchDocs: async (brand, query, signal) => { seen = { brand, query, signal }; return { docs: [], expanded: {} }; } });
  const ac = new AbortController();
  const q = { ...base, months: ['2027-03'] };
  assert.equal((await adapter.search(q, { signal: ac.signal })).length, 0);
  assert.equal(seen.brand, 'sbn');
  assert.deepEqual(seen.query, q);
  assert.equal(seen.signal, ac.signal);
});

test('requests are sorted by departure date so broad searches show the earliest sailings', () => {
  assert.ok(buildCarnivalUrl('hal', base, 0, 20).includes('sort=departDate%20asc'));
});

test('adapter flags truncated results when fetchDocs says more exist', async () => {
  const hal = load('hal');
  const adapter = createCarnivalAdapter('hal', { fetchDocs: async () => ({ docs: hal.response.docs, expanded: hal.expanded, truncated: true }) });
  const results = await adapter.search(base, { signal: new AbortController().signal });
  assert.equal(results.truncated, true);
  const whole = createCarnivalAdapter('hal', { fetchDocs: async () => ({ docs: hal.response.docs, expanded: hal.expanded, truncated: false }) });
  assert.equal((await whole.search(base, { signal: new AbortController().signal })).truncated, false);
});
