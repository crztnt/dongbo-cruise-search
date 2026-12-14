import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/server.js';
import { createCache } from '../src/cache.js';

const result = (brand, over = {}) => ({
  brand, id: '1', name: 'x', ship: 'Eurodam', embark: 'Fairbanks, Alaska', disembark: 'Vancouver, B.C., CA', nights: 7,
  departures: [{ date: '2027-03-01', price: 100 }], currency: 'USD', priceNote: null, url: 'https://example.com', fetchedAt: 't', ...over,
});
const fake = (brand, impl) => ({ brand, label: brand, unsupported: () => [], search: impl });

async function withServer(adapters, fn) {
  const app = createApp({ adapters, cache: createCache(1000) });
  const server = await new Promise((r) => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
  try { return await fn(`http://127.0.0.1:${server.address().port}`); }
  finally { await new Promise((r) => server.close(r)); }
}

async function sse(url) {
  const res = await fetch(url);
  const text = await res.text();
  const events = [];
  let done = false;
  for (const block of text.split('\n\n')) {
    if (!block.trim()) continue;
    if (block.startsWith('event: done')) { done = true; continue; }
    const line = block.split('\n').find((l) => l.startsWith('data: '));
    if (line) events.push(JSON.parse(line.slice(6)));
  }
  return { res, events, done };
}

test('search streams brand events and ends with done, including three linkout brands', async () => {
  await withServer([fake('hal', async () => [result('hal')])], async (base) => {
    const { res, events, done } = await sse(`${base}/api/search?months=2027-03&brands=hal`);
    assert.match(res.headers.get('content-type'), /text\/event-stream/);
    assert.equal(done, true);
    assert.equal(events.find((e) => e.brand === 'hal').status, 'ok');
    for (const b of ['msc', 'disney', 'explora']) assert.equal(events.find((e) => e.brand === b).status, 'linkout');
  });
});

test('invalid conditions return 400', async () => {
  await withServer([], async (base) => {
    assert.equal((await fetch(`${base}/api/search?nights=XX`)).status, 400);
    assert.equal((await fetch(`${base}/api/search?months=2027-99`)).status, 400);
  });
});

test('ship, port names are translated to Korean on the server', async () => {
  await withServer([fake('hal', async () => [result('hal')])], async (base) => {
    const { events } = await sse(`${base}/api/search?brands=hal`);
    const r = events.find((e) => e.brand === 'hal').results[0];
    assert.equal(r.ship, '유로담');
    assert.equal(r.embark, '페어뱅크스, 알래스카');
  });
});

test('one failing adapter does not stop the response', async () => {
  const adapters = [fake('hal', async () => { throw new Error('boom'); }), fake('sbn', async () => [result('sbn')])];
  await withServer(adapters, async (base) => {
    const { events, done } = await sse(`${base}/api/search?brands=hal,sbn`);
    assert.equal(done, true);
    assert.equal(events.find((e) => e.brand === 'hal').status, 'error');
    assert.equal(events.find((e) => e.brand === 'sbn').status, 'ok');
  });
});

test('options endpoint lists regions, night buckets and ships per brand in Korean', async () => {
  await withServer([], async (base) => {
    const o = await (await fetch(`${base}/api/options`)).json();
    assert.ok(o.regions.some((r) => r.key === 'alaska' && r.ko === '알래스카'));
    assert.deepEqual(o.nights.map((n) => n.key), ['N1_7', 'N8_10', 'N11_13', 'N14_PLUS']);
    const hal = o.brands.find((b) => b.id === 'hal');
    assert.ok(hal.ships.some((s) => s.name === 'Eurodam' && s.ko === '유로담'));
    assert.ok(o.brands.find((b) => b.id === 'pg').ships.some((s) => s.name === 'Le Paul Gauguin'));
    assert.deepEqual(o.linkout.map((b) => b.id), ['msc', 'disney', 'explora']);
  });
});

test('static index page is served', async () => {
  await withServer([], async (base) => {
    const res = await fetch(`${base}/`);
    assert.equal(res.status, 200);
  });
});

test('ships labelled on individual departures are translated too', async () => {
  const r = result('hal', { departures: [{ date: '2027-03-01', price: 1, ship: 'Le Boréal' }] });
  await withServer([fake('hal', async () => [r])], async (base) => {
    const { events } = await sse(`${base}/api/search?brands=hal`);
    assert.equal(events.find((e) => e.brand === 'hal').results[0].departures[0].ship, '르 보레알');
  });
});

test('truncated flag reaches the client', async () => {
  await withServer([fake('hal', async () => Object.assign([result('hal')], { truncated: true }))], async (base) => {
    const { events } = await sse(`${base}/api/search?brands=hal`);
    assert.equal(events.find((e) => e.brand === 'hal').truncated, true);
  });
});
