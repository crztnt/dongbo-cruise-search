import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { JSDOM } from 'jsdom';
import { parseCabinPrices, enrichPonantPrices } from '../src/ponant-cabins.js';
import { renderCard } from '../public/render.js';

// 얼리 부킹 보너스(EB)·스페셜 오퍼: 정상가가 아니라 할인가를 요금으로 쓰고, 할인율을 함께 보여 준다.
const realEb = fs.readFileSync(new URL('./fixtures/ponant-detail-pg-eb.html', import.meta.url), 'utf8');
const real = fs.readFileSync(new URL('./fixtures/ponant-detail-pg.html', import.meta.url), 'utf8');

const cabin = (name, price, sold = false) =>
  `${sold ? '<span>Sold out</span>' : ''}<img alt="Carousel cabins: ${name}" role="presentation"><p>${name}</p><p>From</p><span>AU$${price.toLocaleString('en-US')}</span><span>/person*</span><a>Book now</a>`;
// 할인 객실: 배지("-30% Early Booking Bonus")는 사진 앞, 요금 자리에는 "Original price: 정상가 할인가" 순서로 나온다.
const ebCabin = (name, original, price, pct = 30, kind = 'Early Booking Bonus', sold = false) =>
  `<span>-${pct}% ${kind}</span>${sold ? '<span>Sold out</span>' : ''}<img alt="Carousel cabins: ${name}" role="presentation"><p>${name}</p><p>From</p><span>Original price:</span><s>AU$${original.toLocaleString('en-US')}</s><span>AU$${price.toLocaleString('en-US')}</span><span>/person*</span><a>Book now</a>`;
const page = (...cards) => `<html><section id="staterooms-and-suites" data-component="pdp_cabins">${cards.join('')}</section></html>`;
const dataWith = (deps) => ({ months: { '2027-01': { ok: true, results: [{ id: 'P1', currency: 'AUD', priceNote: null, departures: deps }] } } });

test('실제 EB 상세 페이지: 정상가(9,860)가 아니라 할인가(7,080)를 읽고 -30% 얼리 부킹으로 표시한다', () => {
  const r = parseCabinPrices(realEb);
  assert.equal(r.cabins.length, 6);
  assert.equal(r.cabins[0].price, 7080);
  assert.deepEqual(r.cabins[0].discount, { pct: 30, kind: 'EB', original: 9860 });
  assert.equal(r.cabins[5].price, 35480, '할인 없는 객실은 그대로');
  assert.equal(r.cabins[5].discount, null);
  assert.equal(r.lowestAvailable, 7080);
  assert.deepEqual(r.lowestDiscount, { pct: 30, kind: 'EB', original: 9860 });
});

test('EB 가 아닌 평범한 페이지는 lowestDiscount 가 null', () => {
  assert.equal(parseCabinPrices(real).lowestDiscount, null);
});

test('최저가 객실에 할인이 없고 더 비싼 객실만 할인이면 할인 표시는 붙이지 않는다', () => {
  const r = parseCabinPrices(page(cabin('A', 1000), ebCabin('B', 5000, 3500)));
  assert.equal(r.lowestAvailable, 1000);
  assert.equal(r.lowestDiscount, null);
});

test('매진된 할인 객실은 최저가로 치지 않는다', () => {
  const r = parseCabinPrices(page(ebCabin('A', 2000, 1400, 30, 'Early Booking Bonus', true), ebCabin('B', 3000, 2250, 25)));
  assert.equal(r.lowestAvailable, 2250);
  assert.deepEqual(r.lowestDiscount, { pct: 25, kind: 'EB', original: 3000 });
});

test('스페셜 오퍼는 kind SP 로 구분한다', () => {
  const r = parseCabinPrices(page(ebCabin('A', 2000, 1800, 10, 'Special Offer')));
  assert.deepEqual(r.lowestDiscount, { pct: 10, kind: 'SP', original: 2000 });
});

test('수집 보강: 할인가를 요금으로 쓰고 discount 정보를 출발일에 붙이며, 할인이 사라지면 지운다', async () => {
  const data = dataWith([{ date: '2027-01-05', price: 5000, url: 'https://x/a', discount: { pct: 10, kind: 'EB', original: 1 } }, { date: '2027-01-19', price: 5000, url: 'https://x/b' }]);
  const pages = { 'https://x/a': page(cabin('S', 4000)), 'https://x/b': page(ebCabin('S', 4000, 3000, 25)) };
  await enrichPonantPrices(data, { fetchHtml: async (u) => pages[u] });
  const [a, b] = data.months['2027-01'].results[0].departures;
  assert.equal(a.price, 4000);
  assert.equal('discount' in a, false, '이전에 붙었던 할인 표시는 지운다');
  assert.equal(b.price, 3000);
  assert.deepEqual(b.discount, { pct: 25, kind: 'EB', original: 4000 });
});

test('renderCard: 할인가는 요금 옆에 작은 "EB 25%" 배지와 정상가 안내를 붙이고, 할인이 없으면 배지가 없다', () => {
  const doc = new JSDOM('<!doctype html><body></body>').window.document;
  const base = { brand: 'pg', id: '1', name: 'x', ship: '폴 고갱', nights: 10, embark: '파페에테', disembark: '파페에테', currency: 'AUD', url: 'https://example.com/' };
  const card = renderCard({ ...base, departures: [
    { date: '2027-01-19', price: 3000, discount: { pct: 25, kind: 'EB', original: 4000 } },
    { date: '2027-02-19', price: 5000 },
    { date: '2027-03-19', price: 2700, discount: { pct: 10, kind: 'SP', original: 3000 } },
  ] }, doc);
  const rows = [...card.querySelectorAll('.departure')];
  const badge = rows[0].querySelector('.dep-discount');
  assert.equal(badge.textContent, 'EB 25%');
  assert.match(badge.title, /얼리 부킹/);
  assert.match(badge.title, /4,000/);
  assert.equal(rows[1].querySelector('.dep-discount'), null);
  assert.equal(rows[2].querySelector('.dep-discount').textContent, '특가 10%');
  assert.doesNotMatch(card.querySelector('.card-note').textContent, /할인|붙입니다/, '기능 설명 문장은 화면에 쓰지 않는다');
});

test('화면 하단 안내에도 할인 기능 설명 문장은 쓰지 않는다(최저 요금 안내와 공식 사이트 확인 안내만)', async () => {
  const fs = await import('node:fs');
  const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  const foot = /<footer[\s\S]*?<\/footer>/.exec(html)[0];
  assert.doesNotMatch(foot, /얼리 부킹|할인율을 함께/);
  assert.match(foot, /최저 요금입니다/);
  assert.match(foot, /공식 사이트에서 확인/);
});
