import test from 'node:test';
import assert from 'node:assert/strict';
import { collectBrand } from '../src/collect.js';

const res = (id, date) => Object.assign([], {});
const mk = (id, date) => ({ brand: 'hal', id, name: id, ship: 'Rotterdam', embark: 'a', disembark: 'b', nights: 7, currency: 'USD', priceNote: null, url: 'https://x.test', fetchedAt: 'now', departures: [{ date, price: 1 }] });
const adapter = (fn) => ({ brand: 'hal', unsupported: () => [], search: async (query) => fn(query) });
const NOW = '2026-12-14T00:00:00.000Z';
const opts = { months: ['2027-03', '2027-04'], regionKeys: ['caribbean', 'alaska'], prev: null, now: NOW };

test('collects each month, tags regions and localizes names', async () => {
  const a = adapter((q) => {
    if (q.region === 'caribbean') return [mk('A', q.months[0] + '-05')];
    if (q.region) return [];
    return [mk('A', q.months[0] + '-05'), mk('B', q.months[0] + '-06')];
  });
  const data = await collectBrand({ adapter: a, ...opts, retryDelayMs: 0 });
  assert.equal(data.brand, 'hal');
  assert.equal(data.generatedAt, NOW);
  const m = data.months['2027-03'];
  assert.equal(m.ok, true);
  const A = m.results.find((x) => x.id === 'A');
  assert.deepEqual(A.regions, ['caribbean']);
  assert.deepEqual(m.results.find((x) => x.id === 'B').regions, []);
  assert.equal(A.shipKey, 'Rotterdam');
  assert.equal(A.ship, '로테르담');
});

test('a failing month keeps the previous data and is marked stale', async () => {
  const prev = { months: { '2027-03': { ok: true, fetchedAt: 'old', results: [mk('OLD', '2027-03-01')] } } };
  const a = adapter((q) => { if (q.months[0] === '2027-03') throw new Error('blocked'); return [mk('N', '2027-04-02')]; });
  const data = await collectBrand({ adapter: a, ...opts, prev, retryDelayMs: 0 });
  assert.equal(data.months['2027-03'].ok, false);
  assert.equal(data.months['2027-03'].stale, true);
  assert.equal(data.months['2027-03'].results[0].id, 'OLD');
  assert.equal(data.months['2027-04'].ok, true);
});

test('a failing region query fails the whole month instead of saving wrong tags', async () => {
  const a = adapter((q) => { if (q.region === 'alaska') throw new Error('x'); return [mk('A', q.months[0] + '-05')]; });
  const data = await collectBrand({ adapter: a, ...opts, retryDelayMs: 0 });
  assert.equal(data.months['2027-03'].ok, false);
  assert.deepEqual(data.months['2027-03'].results, []);
});

test('a month that never succeeded and has no previous data is empty and not ok', async () => {
  const a = adapter(() => { throw new Error('blocked'); });
  const data = await collectBrand({ adapter: a, ...opts, retryDelayMs: 0 });
  assert.equal(data.months['2027-04'].ok, false);
  assert.equal(data.months['2027-04'].stale, undefined);
});
