import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseCarnivalDocs } from '../src/adapters/carnival.js';

const load = (n) => JSON.parse(fs.readFileSync(new URL(`./fixtures/${n}.json`, import.meta.url), 'utf8'));
const hal = load('hal');
const sbn = load('sbn');
const NOW = '2026-12-14T00:00:00Z';
const noFilter = { months: [], region: null, ship: null, brands: ['hal', 'sbn'], nights: null };
const clone = (x) => JSON.parse(JSON.stringify(x));

test('hal uses BASEPRICE (NHA), never the RESTRICTED price', () => {
  const [first] = parseCarnivalDocs('hal', hal.response.docs, noFilter, NOW, hal.expanded);
  assert.equal(first.name, '10-Day Classic Denali D7L');
  assert.equal(first.departures[0].date, '2028-05-25');
  assert.equal(first.departures[0].price, 2864);
  assert.notEqual(first.departures[0].price, 2724);
  assert.equal(first.currency, 'USD');
  assert.equal(first.priceNote, null);
});

test('hal strips #@# codes from ship and port names', () => {
  const results = parseCarnivalDocs('hal', hal.response.docs, noFilter, NOW, hal.expanded);
  for (const r of results) {
    for (const v of [r.ship, r.embark, r.disembark]) assert.ok(!v.includes('#@#'), v);
  }
  assert.equal(results[0].ship, 'Eurodam');
  assert.equal(results[0].embark, 'Fairbanks, Alaska');
});

test('hal merges expanded departures with the head sailing', () => {
  const results = parseCarnivalDocs('hal', hal.response.docs, noFilter, NOW, hal.expanded);
  const grouped = results.find((r) => r.id === 'A8N07BD0C');
  assert.equal(grouped.departures.length, 9);
  const dates = grouped.departures.map((d) => d.date);
  assert.deepEqual(dates, [...dates].sort());
  assert.equal(new Set(dates).size, dates.length);
});

test('sbn uses FLEXIBLE price only when the fare code is NH1', () => {
  const [first] = parseCarnivalDocs('sbn', sbn.response.docs, noFilter, NOW);
  assert.equal(sbn.response.docs[0].fare_USD_FLEXIBLE, 'NH1');
  assert.equal(first.departures[0].price, sbn.response.docs[0].price_USD_FLEXIBLE);
  assert.equal(first.departures[0].price, 11999);
  assert.equal(first.priceNote, null);
});

test('unexpected fare code yields price null and a note, not another rate type', () => {
  const docs = clone(hal.response.docs);
  docs[0].fare_USD_BASEPRICE = 'XXX';
  const [first] = parseCarnivalDocs('hal', docs, noFilter, NOW, {});
  assert.equal(first.departures[0].price, null);
  assert.equal(first.priceNote, '요금 확인 필요');
  const sdocs = clone(sbn.response.docs);
  delete sdocs[0].price_USD_FLEXIBLE;
  const [s] = parseCarnivalDocs('sbn', sdocs, noFilter, NOW);
  assert.equal(s.departures[0].price, null);
  assert.equal(s.priceNote, '요금 확인 필요');
});

test('hal accepts the NH family (NHA, NH1, NH2) on BASEPRICE and rejects restricted codes', () => {
  for (const code of ['NHA', 'NH1', 'NH2']) {
    const docs = clone(hal.response.docs).slice(0, 1);
    docs[0].fare_USD_BASEPRICE = code;
    assert.equal(parseCarnivalDocs('hal', docs, noFilter, NOW, {})[0].departures[0].price, 2864, code);
  }
  for (const code of ['QAA', 'QA1', 'QJ1', 'N23']) {
    const docs = clone(hal.response.docs).slice(0, 1);
    docs[0].fare_USD_BASEPRICE = code;
    assert.equal(parseCarnivalDocs('hal', docs, noFilter, NOW, {})[0].departures[0].price, null, code);
  }
});

test('sbn accepts FLEXIBLE prices with fare code NN1 (user ruling)', () => {
  const docs = clone(sbn.response.docs).slice(0, 1);
  docs[0].fare_USD_FLEXIBLE = 'NN1';
  const [r] = parseCarnivalDocs('sbn', docs, noFilter, NOW);
  assert.equal(r.departures[0].price, docs[0].price_USD_FLEXIBLE);
});

test('sbn rejects FLEXIBLE prices whose fare code is neither NH1 nor NN1', () => {
  const docs = clone(sbn.response.docs).slice(0, 1);
  docs[0].fare_USD_FLEXIBLE = 'QA1';
  const [r] = parseCarnivalDocs('sbn', docs, noFilter, NOW);
  assert.equal(r.departures[0].price, null);
  assert.equal(r.priceNote, '요금 확인 필요');
});

test('sold out sailings are excluded', () => {
  const docs = clone(hal.response.docs);
  docs[0].soldOut = true;
  const results = parseCarnivalDocs('hal', docs, noFilter, NOW, {});
  assert.ok(!results.some((r) => r.id === docs[0].itineraryId));
});

test('nights bucket filter drops other durations', () => {
  const all = parseCarnivalDocs('sbn', sbn.response.docs, noFilter, NOW);
  assert.ok(all.some((r) => r.nights >= 14));
  const bucket = parseCarnivalDocs('sbn', sbn.response.docs, { ...noFilter, nights: 'N8_10' }, NOW);
  assert.ok(bucket.every((r) => r.nights >= 8 && r.nights <= 10));
  const long = parseCarnivalDocs('sbn', sbn.response.docs, { ...noFilter, nights: 'N14_PLUS' }, NOW);
  assert.ok(long.length > 0 && long.every((r) => r.nights >= 14));
});

test('month filter keeps only departures in the chosen months', () => {
  const results = parseCarnivalDocs('hal', hal.response.docs, { ...noFilter, months: ['2028-06'] }, NOW, hal.expanded);
  assert.ok(results.length > 0);
  for (const r of results) for (const d of r.departures) assert.match(d.date, /^2028-06-/);
});

test('dates are the UTC calendar date regardless of local timezone', () => {
  const prev = process.env.TZ;
  process.env.TZ = 'Asia/Seoul';
  try {
    const docs = clone(hal.response.docs).slice(0, 1);
    docs[0].departDate = '2028-05-25T00:00:00Z';
    assert.equal(parseCarnivalDocs('hal', docs, noFilter, NOW, {})[0].departures[0].date, '2028-05-25');
  } finally {
    if (prev === undefined) delete process.env.TZ; else process.env.TZ = prev;
  }
});

test('result carries an official url and fetchedAt', () => {
  const [h] = parseCarnivalDocs('hal', hal.response.docs, noFilter, NOW, {});
  const [s] = parseCarnivalDocs('sbn', sbn.response.docs, noFilter, NOW);
  assert.match(h.url, /^https:\/\/www\.hollandamerica\.com\//);
  assert.match(s.url, /^https:\/\/www\.seabourn\.com\//);
  assert.equal(h.fetchedAt, NOW);
});

test('zero or negative prices are placeholders, not prices', () => {
  for (const bad of [0, -1]) {
    const hdocs = clone(hal.response.docs).slice(0, 1);
    hdocs[0].price_USD_BASEPRICE = bad;
    assert.equal(parseCarnivalDocs('hal', hdocs, noFilter, NOW, {})[0].departures[0].price, null);
    const sdocs = clone(sbn.response.docs).slice(0, 1);
    sdocs[0].price_USD_FLEXIBLE = bad;
    assert.equal(parseCarnivalDocs('sbn', sdocs, noFilter, NOW)[0].departures[0].price, null);
  }
});
