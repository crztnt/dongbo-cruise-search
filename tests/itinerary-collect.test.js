import { test } from 'node:test';
import assert from 'node:assert/strict';
import { collectItineraries } from '../src/itinerary-collect.js';

const product = (id) => ({ id, url: `https://example.com/${id}` });
const ok = { mapUrl: null, stops: [{ day: null, port: 'A' }] };

test('이미 받은 상품은 다시 받지 않고 새 상품만 받는다', async () => {
  const calls = [];
  const out = await collectItineraries({
    brand: 'hal',
    products: [product('A'), product('B')],
    cache: { A: ok },
    fetchHtml: async (u) => { calls.push(u); return 'html'; },
    parse: () => ok,
  });
  assert.deepEqual(calls, ['https://example.com/B']);
  assert.deepEqual(Object.keys(out.cache).sort(), ['A', 'B']);
  assert.equal(out.fetched, 1);
});

test('지금 판매 목록에 없는 상품의 캐시는 지운다', async () => {
  const out = await collectItineraries({
    brand: 'hal', products: [product('A')], cache: { A: ok, GONE: ok },
    fetchHtml: async () => 'x', parse: () => ok,
  });
  assert.deepEqual(Object.keys(out.cache), ['A']);
});

test('한 상품이 실패해도 나머지는 계속하고 실패는 캐시에 넣지 않는다', async () => {
  const out = await collectItineraries({
    brand: 'hal', products: [product('A'), product('B')], cache: {},
    fetchHtml: async (u) => { if (u.endsWith('A')) throw new Error('boom'); return 'x'; },
    parse: () => ok,
  });
  assert.deepEqual(Object.keys(out.cache), ['B']);
  assert.equal(out.failed, 1);
});

test('읽을 수 없는 페이지(parse가 null)는 캐시에 넣지 않는다', async () => {
  const out = await collectItineraries({
    brand: 'hal', products: [product('A')], cache: {},
    fetchHtml: async () => 'x', parse: () => null,
  });
  assert.deepEqual(out.cache, {});
  assert.equal(out.failed, 1);
});

test('시간 예산이 끝나면 멈추고 남은 개수를 알려 준다', async () => {
  let t = 0;
  const out = await collectItineraries({
    brand: 'hal', products: [product('A'), product('B'), product('C')], cache: {},
    fetchHtml: async () => { t += 10; return 'x'; }, parse: () => ok,
    budgetMs: 15, now: () => t, concurrency: 1,
  });
  assert.equal(out.fetched, 2);
  assert.equal(out.remaining, 1);
});

test('isFresh 가 false 인 오래된 형식의 캐시는 다시 받는다', async () => {
  const calls = [];
  const out = await collectItineraries({
    brand: 'hal', products: [product('A'), product('B')],
    cache: { A: { v: 1, stops: [] }, B: { v: 2, stops: [] } },
    isFresh: (it) => it.v === 2,
    fetchHtml: async (u) => { calls.push(u); return 'x'; }, parse: () => ({ v: 2, stops: [{}] }),
  });
  assert.deepEqual(calls, ['https://example.com/A']);
  assert.equal(out.cache.A.v, 2);
});

test('fetchUrl 이 null 이면 받지 않고 실패로 센다', async () => {
  const out = await collectItineraries({
    brand: 'hal', products: [product('A')], cache: {}, fetchUrl: () => null,
    fetchHtml: async () => { throw new Error('should not fetch'); }, parse: () => ok,
  });
  assert.equal(out.failed, 1);
});
