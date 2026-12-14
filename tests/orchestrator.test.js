import test from 'node:test';
import assert from 'node:assert/strict';
import { createCache, queryKey, runSearch, createRuntime } from '../src/orchestrator.js';

const query = { months: ['2027-03'], region: null, ship: null, brands: ['hal', 'sbn'], nights: null };
const linkFor = (brand) => `https://example.com/${brand}`;
const result = (brand) => ({ brand, id: '1', name: 'x', ship: 's', embark: 'a', disembark: 'b', nights: 7, departures: [], currency: 'USD', priceNote: null, url: 'u', fetchedAt: 't' });

function adapter(brand, impl, unsupported = () => []) {
  const a = { brand, label: brand, calls: 0, unsupported, async search(q, ctx) { a.calls++; return impl(q, ctx); } };
  return a;
}
async function collect(q, adapters, opts) {
  const events = [];
  await runSearch(q, adapters, { cache: createCache(1000), linkFor, ...opts }, (e) => events.push(e));
  return events;
}
const by = (events, brand) => events.filter((e) => e.brand === brand);

test('slow adapter times out with a link while fast adapter still succeeds', async () => {
  const slow = adapter('hal', () => new Promise((r) => setTimeout(() => r([result('hal')]), 300)));
  const fast = adapter('sbn', async () => [result('sbn')]);
  const events = await collect(query, [slow, fast], { timeoutMs: 50 });
  assert.equal(by(events, 'hal')[0].status, 'timeout');
  assert.equal(by(events, 'hal')[0].link, 'https://example.com/hal');
  assert.equal(by(events, 'sbn')[0].status, 'ok');
  assert.equal(by(events, 'sbn')[0].results.length, 1);
});

test('throwing adapter becomes an error event with a link', async () => {
  const bad = adapter('hal', async () => { throw new Error('boom'); });
  const events = await collect(query, [bad], {});
  assert.equal(by(events, 'hal')[0].status, 'error');
  assert.equal(by(events, 'hal')[0].link, 'https://example.com/hal');
});

test('second identical search is served from cache', async () => {
  const a = adapter('hal', async () => [result('hal')]);
  const cache = createCache(1000);
  await collect(query, [a], { cache });
  const events = await collect(query, [a], { cache });
  assert.equal(a.calls, 1);
  assert.equal(by(events, 'hal')[0].status, 'ok');
});

test('cache entries expire after ttl', () => {
  let t = 0;
  const cache = createCache(100, () => t);
  cache.set('k', 1);
  t = 99; assert.equal(cache.get('k'), 1);
  t = 101; assert.equal(cache.get('k'), undefined);
});

test('empty result list becomes an empty event', async () => {
  const events = await collect(query, [adapter('hal', async () => [])], {});
  assert.equal(by(events, 'hal')[0].status, 'empty');
});

test('unsupported adapter is not searched and carries a notice', async () => {
  const a = adapter('hal', async () => [result('hal')], () => ['ship']);
  const events = await collect(query, [a], {});
  assert.equal(a.calls, 0);
  assert.equal(by(events, 'hal')[0].status, 'unsupported');
  assert.match(by(events, 'hal')[0].notice, /ship/);
});

test('msc, disney and explora always get linkout events', async () => {
  const events = await collect(query, [], {});
  for (const b of ['msc', 'disney', 'explora']) {
    assert.equal(by(events, b)[0].status, 'linkout');
    assert.equal(by(events, b)[0].link, `https://example.com/${b}`);
  }
});

test('failures and timeouts are not cached', async () => {
  let n = 0;
  const flaky = adapter('hal', async () => { n++; if (n === 1) throw new Error('x'); return [result('hal')]; });
  const cache = createCache(1000);
  await collect(query, [flaky], { cache });
  const events = await collect(query, [flaky], { cache });
  assert.equal(flaky.calls, 2);
  assert.equal(by(events, 'hal')[0].status, 'ok');
});

test('adapters not selected in query.brands are skipped', async () => {
  const a = adapter('pg', async () => [result('pg')]);
  const events = await collect(query, [a], {});
  assert.equal(a.calls, 0);
  assert.equal(by(events, 'pg').length, 0);
});

test('queryKey ignores month order', () => {
  const q2 = { ...query, months: ['2027-04', '2027-03'] };
  const q3 = { ...query, months: ['2027-03', '2027-04'] };
  assert.equal(queryKey(q2), queryKey(q3));
});

test('truncated results are passed on with a link to the official site', async () => {
  const a = adapter('hal', async () => Object.assign([result('hal')], { truncated: true }));
  const events = await collect(query, [a], {});
  const e = by(events, 'hal')[0];
  assert.equal(e.status, 'ok');
  assert.equal(e.truncated, true);
  assert.equal(e.link, 'https://example.com/hal');
});

test('at most maxPerBrand searches run at once for one brand', async () => {
  let active = 0, peak = 0;
  const a = adapter('hal', async () => { active++; peak = Math.max(peak, active); await new Promise((r) => setTimeout(r, 30)); active--; return [result('hal')]; });
  const runtime = createRuntime();
  const qs = ['2027-01', '2027-02', '2027-03', '2027-04'].map((m) => ({ ...query, months: [m] }));
  await Promise.all(qs.map((q) => collect(q, [a], { maxPerBrand: 2, runtime })));
  assert.equal(peak, 2);
  assert.equal(a.calls, 4);
});

test('identical in-flight searches share one upstream call', async () => {
  const a = adapter('hal', async () => { await new Promise((r) => setTimeout(r, 40)); return [result('hal')]; });
  const runtime = createRuntime();
  const [e1, e2] = await Promise.all([collect(query, [a], { runtime }), collect(query, [a], { runtime })]);
  assert.equal(a.calls, 1);
  assert.equal(by(e1, 'hal')[0].status, 'ok');
  assert.equal(by(e2, 'hal')[0].status, 'ok');
});
