import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseCabinPrices, enrichPonantPrices } from '../src/ponant-cabins.js';

const real = fs.readFileSync(new URL('./fixtures/ponant-detail-pg.html', import.meta.url), 'utf8');

// 객실 카드: 매진 배지는 해당 객실 사진 바로 앞에 붙는다.
const cabin = (name, price, sold = false) =>
  `${sold ? '<span>Sold out</span>' : ''}<img alt="Carousel cabins: ${name}" role="presentation"><p>${name}</p><p>From</p><span>AU$${price.toLocaleString('en-US')}</span><span>/person*</span><a>Book now</a>`;
const page = (...cards) => `<html><section id="staterooms-and-suites" data-component="pdp_cabins">${cards.join('')}</section></html>`;

test('실제 포낭 상세 페이지: 객실 6종을 읽고, 매진 3종을 빼면 최저 예약 가능 객실은 1인 14,250', () => {
  const r = parseCabinPrices(real);
  assert.equal(r.cabins.length, 6);
  assert.deepEqual(r.cabins.map((c) => c.soldOut), [false, false, false, true, true, true]);
  assert.equal(r.cabins[0].name, 'Window or Porthole Stateroom');
  assert.equal(r.cabins[0].price, 14250);
  assert.equal(r.lowestAvailable, 14250);
});

test('가장 싼 객실이 매진이면 그 다음으로 싼 예약 가능 객실을 최저가로 본다', () => {
  const r = parseCabinPrices(page(cabin('A', 1000, true), cabin('B', 3000), cabin('C', 2000)));
  assert.equal(r.lowestAvailable, 2000);
});

test('모든 객실이 매진이면 최저가는 null', () => {
  const r = parseCabinPrices(page(cabin('A', 1000, true), cabin('B', 3000, true)));
  assert.equal(r.lowestAvailable, null);
  assert.equal(r.cabins.length, 2);
});

test('객실 구역이 없는 페이지는 null(실패로 취급)', () => {
  assert.equal(parseCabinPrices('<html><body>nothing</body></html>'), null);
});

const dataWith = (deps) => ({ months: { '2027-01': { ok: true, results: [{ id: 'P1', currency: 'AUD', priceNote: null, departures: deps }] } } });

test('수집 보강: 출발일마다 상세 페이지의 최저 예약 가능 객실 1인 요금으로 바꾼다', async () => {
  const data = dataWith([{ date: '2027-01-05', price: 5000, url: 'https://x/a' }, { date: '2027-01-19', price: 5000, url: 'https://x/b' }]);
  const pages = { 'https://x/a': page(cabin('S', 4000, true), cabin('T', 4500)), 'https://x/b': page(cabin('S', 4100)) };
  const out = await enrichPonantPrices(data, { fetchHtml: async (u) => pages[u] });
  const deps = data.months['2027-01'].results[0].departures;
  assert.deepEqual(deps.map((d) => d.price), [4500, 4100]);
  assert.equal(out.updated, 2);
  assert.equal(out.failed, 0);
});

test('수집 보강: 가져오기 실패한 출발일은 기존(목록 기준 1인) 요금을 그대로 둔다', async () => {
  const data = dataWith([{ date: '2027-01-05', price: 5000, url: 'https://x/a' }, { date: '2027-01-19', price: 6000, url: 'https://x/b' }]);
  const out = await enrichPonantPrices(data, { fetchHtml: async (u) => { if (u.endsWith('/a')) throw new Error('HTTP 500'); return page(cabin('S', 5900)); } });
  assert.deepEqual(data.months['2027-01'].results[0].departures.map((d) => d.price), [5000, 5900]);
  assert.equal(out.failed, 1);
});

test('수집 보강: 예약 가능한 객실이 없으면 요금 null 과 안내 문구', async () => {
  const data = dataWith([{ date: '2027-01-05', price: 5000, url: 'https://x/a' }]);
  await enrichPonantPrices(data, { fetchHtml: async () => page(cabin('S', 4000, true)) });
  const r = data.months['2027-01'].results[0];
  assert.equal(r.departures[0].price, null);
  assert.equal(r.priceNote, '요금 확인 필요');
});

test('수집 보강: 주소가 없는 출발일은 건드리지 않는다', async () => {
  const data = dataWith([{ date: '2027-01-05', price: 5000 }]);
  let calls = 0;
  await enrichPonantPrices(data, { fetchHtml: async () => { calls++; return ''; } });
  assert.equal(calls, 0);
  assert.equal(data.months['2027-01'].results[0].departures[0].price, 5000);
});

test('수집 보강: 일시적으로 실패한 페이지는 다시 시도해서 읽는다(최대 3번)', async () => {
  const data = dataWith([{ date: '2027-01-05', price: 5000, url: 'https://x/a' }]);
  let calls = 0;
  const out = await enrichPonantPrices(data, {
    retryDelayMs: 0,
    fetchHtml: async () => { if (++calls < 3) throw new Error('HTTP 429'); return page(cabin('S', 4200)); },
  });
  assert.equal(calls, 3);
  assert.equal(data.months['2027-01'].results[0].departures[0].price, 4200);
  assert.equal(out.failed, 0);
});

test('수집 보강: 3번 모두 실패하면 포기하고 기존 요금을 유지한다', async () => {
  const data = dataWith([{ date: '2027-01-05', price: 5000, url: 'https://x/a' }]);
  let calls = 0;
  const out = await enrichPonantPrices(data, { retryDelayMs: 0, fetchHtml: async () => { calls++; throw new Error('HTTP 503'); } });
  assert.equal(calls, 3);
  assert.equal(out.failed, 1);
  assert.equal(data.months['2027-01'].results[0].departures[0].price, 5000);
});
