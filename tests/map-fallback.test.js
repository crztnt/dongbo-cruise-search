import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { renderCard } from '../public/render.js';

const doc = () => new JSDOM('<!doctype html><body></body>').window.document;
const r = { brand: 'hal', id: 'M7S07E', name: '7-DAY BAJA PENINSULA', ship: '코닝스담', nights: 7, embark: '샌디에이고', disembark: '샌디에이고', departures: [], currency: 'USD', url: 'https://example.com/' };
const tick = () => new Promise((res) => setTimeout(res, 20));

test('항해 지도: 공식 사이트에 지도 그림이 없어 불러오지 못하면, 깨진 그림 대신 지도 칸을 없앤다', async () => {
  const d = doc();
  const card = renderCard(r, d, { loadItinerary: async () => ({ mapUrl: 'https://example.com/missing.jpg', stops: [] }) });
  await tick();
  const img = card.querySelector('img.itin-map');
  assert.ok(img, '처음에는 지도를 시도한다');
  img.dispatchEvent(new d.defaultView.Event('error'));
  assert.equal(card.querySelector('img.itin-map'), null);
  assert.equal(card.querySelector('.card-map'), null, '빈 칸도 남기지 않는다');
  assert.ok(card.querySelector('.itin-toggle'), '상세 일정 버튼은 그대로');
});

test('항해 지도: 지도 주소가 없으면 빈 칸을 만들지 않고, 있으면 그대로 보여 준다', async () => {
  const none = renderCard(r, doc(), { loadItinerary: async () => ({ mapUrl: null, stops: [] }) });
  const ok = renderCard(r, doc(), { loadItinerary: async () => ({ mapUrl: 'https://example.com/m.jpg', stops: [] }) });
  await tick();
  assert.equal(none.querySelector('.card-map'), null);
  assert.equal(ok.querySelector('.card-map img.itin-map').getAttribute('src'), 'https://example.com/m.jpg');
});
