import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { renderCard, renderStatus, formatPrice, formatDate } from '../public/render.js';

const doc = new JSDOM('<!doctype html><body></body>').window.document;
const base = {
  brand: 'hal', id: '1', name: '10-Day Classic Denali', ship: '유로담', embark: '페어뱅크스', disembark: '밴쿠버', nights: 10,
  departures: [{ date: '2028-05-25', price: 2864 }, { date: '2028-06-08', price: null }], currency: 'USD', priceNote: '요금 확인 필요',
  url: 'https://www.hollandamerica.com/en/find-a-cruise/a/b', fetchedAt: '2026-12-14T00:00:00Z',
};

test('formatPrice shows currency-specific symbols', () => {
  assert.equal(formatPrice(2864, 'USD'), '$2,864');
  assert.equal(formatPrice(8370, 'AUD'), 'AU$8,370');
  assert.equal(formatPrice(null, 'USD'), '요금 확인 필요');
});

test('formatDate prints Korean dates without timezone shifts', () => {
  assert.equal(formatDate('2028-05-25'), '2028.05.25');
  assert.equal(formatDate('2027-01-01'), '2027.01.01');
});

test('renderCard escapes hostile text from other sites', () => {
  const card = renderCard({ ...base, name: '<img src=x onerror=alert(1)>', ship: '<script>alert(1)</script>' }, doc);
  assert.equal(card.querySelector('img'), null);
  assert.equal(card.querySelector('script'), null);
  assert.ok(card.textContent.includes('<img src=x onerror=alert(1)>'));
});

test('renderCard shows a price for each departure and a note when missing', () => {
  const card = renderCard(base, doc);
  const text = card.textContent;
  assert.ok(text.includes('$2,864'));
  assert.ok(text.includes('2028.05.25'));
  assert.ok(text.includes('요금 확인 필요'));
  assert.ok(text.includes('10박'));
  assert.ok(text.includes('유로담'));
});

test('renderCard links to the official page safely', () => {
  const a = renderCard(base, doc).querySelector('a.official-link');
  assert.equal(a.getAttribute('href'), base.url);
  assert.equal(a.getAttribute('target'), '_blank');
  assert.match(a.getAttribute('rel'), /noopener/);
});

test('renderCard refuses non-https links', () => {
  const card = renderCard({ ...base, url: 'javascript:alert(1)' }, doc);
  assert.equal(card.querySelector('a.official-link'), null);
});

test('renderCard states that prices follow the official site and vary', () => {
  assert.match(renderCard(base, doc).textContent, /공식 사이트 기준/);
});

test('renderStatus covers each state with the right message and link', () => {
  const link = 'https://example.com/x';
  const t = (e) => renderStatus(e, doc);
  assert.match(t({ brand: 'hal', status: 'empty' }).textContent, /조건에 맞는 크루즈가 없습니다/);
  assert.match(t({ brand: 'hal', status: 'error', link }).textContent, /조회하지 못했습니다/);
  assert.equal(t({ brand: 'hal', status: 'error', link }).querySelector('a').getAttribute('href'), link);
  assert.match(t({ brand: 'hal', status: 'timeout', link }).textContent, /시간이 오래 걸려/);
  assert.match(t({ brand: 'hal', status: 'unsupported', link, notice: '이 선사는 선박을 지원하지 않아 제외했습니다' }).textContent, /지원하지 않아/);
  assert.match(t({ brand: 'msc', status: 'linkout', link }).textContent, /공식 사이트에서 직접 검색/);
  assert.match(t({ brand: 'hal', status: 'loading' }).textContent, /조회 중/);
});

test('renderStatus never turns a bad link into a clickable anchor', () => {
  assert.equal(renderStatus({ brand: 'msc', status: 'linkout', link: 'javascript:alert(1)' }, doc).querySelector('a'), null);
});

test('renderStatus partial tells the user results are incomplete and links to the official site', () => {
  const s = renderStatus({ brand: 'hal', status: 'partial', link: 'https://example.com/x' }, doc);
  assert.match(s.textContent, /일부만 표시/);
  assert.equal(s.querySelector('a').getAttribute('href'), 'https://example.com/x');
});

test('renderCard labels a departure that sails on another ship', () => {
  const card = renderCard({ ...base, departures: [{ date: '2028-05-25', price: 100 }, { date: '2028-06-08', price: 200, ship: '르 보레알' }] }, doc);
  assert.ok(card.textContent.includes('르 보레알'));
});

import { renderItinerary } from '../public/render.js';

test('renderItinerary: 기항지는 한글과 영어를 함께 보여 주고 지도는 https 만 쓴다', () => {
  const box = renderItinerary({
    mapUrl: 'https://example.com/map.jpg',
    stops: [{ offset: 0, port: 'Miami, Florida, US', portKo: '마이애미, 플로리다', arrive: null, depart: '17:00', text: 'Hello' }, { offset: 1, port: 'Cozumel, Mexico' }],
  }, doc);
  assert.equal(box.querySelector('img').getAttribute('src'), 'https://example.com/map.jpg');
  const items = box.querySelectorAll('li');
  assert.equal(items.length, 2);
  assert.ok(items[0].textContent.includes('마이애미, 플로리다'));
  assert.ok(items[0].textContent.includes('Miami, Florida, US'));
  assert.ok(items[0].textContent.includes('1일차'));
  assert.ok(items[0].textContent.includes('17:00'));
  assert.ok(items[1].textContent.includes('Cozumel, Mexico'));
});

test('renderItinerary: 외부 글은 HTML 로 해석하지 않고 http 지도는 그리지 않는다', () => {
  const box = renderItinerary({ mapUrl: 'http://example.com/map.jpg', stops: [{ offset: 1, port: '<b>x</b>', text: '<img src=x onerror=1>' }] }, doc);
  assert.equal(box.querySelector('img'), null);
  assert.equal(box.querySelector('b'), null);
  assert.ok(box.textContent.includes('<img src=x onerror=1>'));
});

test('renderItinerary: 데이터가 없으면 안내 문구', () => {
  assert.ok(renderItinerary(null, doc).textContent.includes('공식 사이트'));
});

test('renderItinerary: 출발일을 주면 기항지마다 날짜와 입출항 시각을 보여 준다', () => {
  const box = renderItinerary({
    mapUrl: null,
    stops: [
      { offset: 0, port: 'Miami', depart: '17:00' },
      { offset: 1, offsetEnd: 2, port: 'Days at Sea', portKo: '해상 항해' },
      { offset: 3, port: 'Cozumel', arrive: '08:00', depart: '16:30' },
    ],
  }, doc, { startDate: '2027-01-30' });
  const items = box.querySelectorAll('li');
  assert.ok(items[0].textContent.includes('1일차'));
  assert.ok(items[0].textContent.includes('2027.01.30'));
  assert.ok(items[0].textContent.includes('출발 17:00'));
  assert.ok(items[1].textContent.includes('2~3일차'));
  assert.ok(items[1].textContent.includes('2027.01.31~2027.02.01'));
  assert.ok(items[2].textContent.includes('4일차'));
  assert.ok(items[2].textContent.includes('2027.02.02'));
  assert.ok(items[2].textContent.includes('도착 08:00'));
});

test('renderItinerary: 출발일 선택 목록은 없다', () => {
  const box = renderItinerary({ mapUrl: null, stops: [{ offset: 0, port: 'A' }] }, doc, { startDate: '2027-01-02' });
  assert.equal(box.querySelector('select'), null);
});

test('renderCard: 제목 바로 아래에 일정·지도 박스가 있고, 그 아래에 전체 출발일과 요금이 이어진다', () => {
  const card = renderCard(base, doc, { loadItinerary: async () => null });
  const kids = [...card.children].map((c) => c.className);
  const box = kids.indexOf('itin-box');
  assert.ok(box > kids.indexOf('card-title'), '제목보다 아래');
  assert.ok(box < kids.indexOf('dep-box'), '출발일/요금 박스보다 위');
  assert.equal(card.querySelectorAll('li.departure').length, 2);
  assert.equal(card.querySelector('li.departure button'), null, '출발일 줄은 단순 표시');
  assert.ok(card.querySelector('.itin-toggle').textContent.includes('상세 운항일정 보기'));
});

test('renderCard: 박스를 누르면 일정·지도가 펼쳐지고 다시 누르면 접히며 일정은 한 번만 불러온다', async () => {
  let calls = 0;
  const card = renderCard(base, doc, { loadItinerary: async () => { calls++; return { mapUrl: null, stops: [{ offset: 0, port: 'A' }, { offset: 2, port: 'B' }] }; } });
  const btn = card.querySelector('button.itin-toggle');
  const panel = card.querySelector('.itinerary-body');
  assert.equal(btn.getAttribute('aria-expanded'), 'false');
  assert.equal(panel.hidden, true);

  btn.click();
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(btn.getAttribute('aria-expanded'), 'true');
  assert.equal(panel.hidden, false);
  assert.equal(panel.querySelector('select'), null, '출발일 선택 목록 없음');
  assert.ok(panel.textContent.includes('3일차'));
  assert.equal(panel.querySelector('.itin-date'), null, '출발일이 여러 개면 날짜 대신 일차만');

  btn.click();
  assert.equal(btn.getAttribute('aria-expanded'), 'false');
  assert.equal(panel.hidden, true);

  btn.click();
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(panel.hidden, false);
  assert.equal(calls, 1);
});

test('renderCard: 출발일이 하나뿐인 카드는 그 출발일 기준 날짜를 보여 준다', async () => {
  const card = renderCard({ ...base, departures: [{ date: '2028-05-25', price: 2864 }] }, doc,
    { loadItinerary: async () => ({ mapUrl: null, stops: [{ offset: 0, port: 'A' }, { offset: 2, port: 'B' }] }) });
  card.querySelector('button.itin-toggle').click();
  await new Promise((r) => setTimeout(r, 10));
  const dates = [...card.querySelectorAll('.itin-date')].map((e) => e.textContent);
  assert.deepEqual(dates, ['2028.05.25', '2028.05.27']);
});

test('renderCard: 일정을 못 불러오면 안내하고 다시 열면 재시도한다', async () => {
  let n = 0;
  const card = renderCard(base, doc, { loadItinerary: async () => { n++; if (n === 1) throw new Error('x'); return { mapUrl: null, stops: [{ offset: 0, port: 'A' }] }; } });
  const btn = card.querySelector('button.itin-toggle');
  const panel = card.querySelector('.itinerary-body');
  btn.click(); await new Promise((r) => setTimeout(r, 10));
  assert.ok(panel.textContent.includes('가져오지 못했습니다'));
  btn.click(); btn.click(); await new Promise((r) => setTimeout(r, 10));
  assert.ok(panel.textContent.includes('A'));
});

test('renderCard: 일정 불러오기 함수가 없으면 박스가 없다', () => {
  const card = renderCard(base, doc);
  assert.equal(card.querySelector('.itin-toggle'), null);
  assert.equal(card.querySelector('.itin-box'), null);
  assert.equal(card.querySelector('.card-map'), null);
});

test('renderCard: 출발일/요금은 접힌 박스로 묶여 있고, 누르면 펼쳐지고 다시 누르면 접힌다', () => {
  const card = renderCard(base, doc, { loadItinerary: async () => null });
  const box = card.querySelector('.dep-box');
  assert.ok(box, '.dep-box');
  const toggle = box.querySelector('.dep-toggle');
  const panel = box.querySelector('.dep-body');
  assert.match(toggle.textContent, /출발일\/요금 확인하기/);
  assert.match(card.querySelector('.dep-toggle-label').textContent, /확인하기$/, '항차 개수는 적지 않는다');
  assert.equal(toggle.getAttribute('aria-expanded'), 'false');
  assert.equal(panel.hidden, true);
  assert.equal(panel.querySelectorAll('li.departure').length, 2, '목록은 패널 안에 있다');
  toggle.click();
  assert.equal(panel.hidden, false);
  assert.equal(toggle.getAttribute('aria-expanded'), 'true');
  assert.ok(box.classList.contains('open'));
  toggle.click();
  assert.equal(panel.hidden, true);
  assert.equal(toggle.getAttribute('aria-expanded'), 'false');
});

test('renderCard: 일정 불러오기 기능이 없어도 출발일/요금 박스는 나온다', () => {
  const card = renderCard(base, doc);
  assert.ok(card.querySelector('.dep-box .dep-toggle'));
  assert.equal(card.querySelector('.itin-box'), null);
});

const withMap = (mapUrl) => ({ loadItinerary: async () => ({ mapUrl, stops: [{ offset: 0, port: 'A' }] }) });
const tick = () => new Promise((r) => setTimeout(r, 10));

test('renderCard: 지도는 누르지 않아도 상품명(제목·정보) 바로 아래에 자동으로 표시된다', async () => {
  const card = renderCard(base, doc, withMap('https://example.com/map.jpg'));
  await tick();
  const kids = [...card.children].map((c) => c.className);
  assert.ok(kids.indexOf('card-map') > kids.indexOf('card-route'), '경로 정보 아래');
  assert.ok(kids.indexOf('card-map') < kids.indexOf('itin-box'), '일정 토글 위');
  const img = card.querySelector('.card-map img');
  assert.equal(img.getAttribute('src'), 'https://example.com/map.jpg');
  assert.equal(img.getAttribute('loading'), 'lazy');
});

test('renderCard: 지도가 없거나 https 가 아니면 지도 영역에 이미지를 넣지 않는다', async () => {
  for (const url of [null, 'http://example.com/map.jpg']) {
    const card = renderCard(base, doc, withMap(url));
    await tick();
    assert.equal(card.querySelector('.card-map img'), null);
  }
});

test('renderCard: 상세 운항일정 안에는 지도를 다시 넣지 않는다(위에 이미 표시)', async () => {
  const card = renderCard(base, doc, withMap('https://example.com/map.jpg'));
  card.querySelector('.itin-toggle').click();
  await tick();
  assert.equal(card.querySelectorAll('img').length, 1);
  assert.equal(card.querySelector('.itinerary-body img'), null);
});

test('카드 안내문: 모든 선사 요금은 2인 1실 기준 1인 요금', () => {
  for (const brand of ['hal', 'sbn', 'ponant', 'pg']) {
    const t = renderCard({ ...base, brand }, doc).querySelector('.card-note').textContent;
    assert.match(t, /2인 1실 기준 1인 요금/, brand);
  }
});

test('카드 안내문: 포낭·폴고갱은 예약 가능한 객실 중 최저 요금이라고 알려 준다', () => {
  for (const brand of ['ponant', 'pg']) {
    assert.match(renderCard({ ...base, brand, currency: 'AUD' }, doc).querySelector('.card-note').textContent, /예약 가능한 객실 중 최저/, brand);
  }
  assert.doesNotMatch(renderCard({ ...base, brand: 'hal' }, doc).querySelector('.card-note').textContent, /예약 가능한 객실 중 최저/);
});

import { formatStamp } from '../public/render.js';

test('formatStamp: ISO 시각을 YYYY.MM.DD HH:MM 으로 줄여 보여 준다', () => {
  assert.equal(formatStamp('2026-12-15T07:54:42.728Z'), '2026.12.15 07:54');
  assert.equal(formatStamp(''), '');
  assert.equal(formatStamp(undefined), '');
});

test('renderCard: 조회 시각도 YYYY.MM.DD 형식이다', () => {
  const card = renderCard({ ...base, fetchedAt: '2026-12-15T07:54:42.728Z' }, doc);
  assert.equal(card.querySelector('.card-time').textContent, '조회 시각 2026.12.15 07:54 (UTC)');
});

import { formatDateWithDay } from '../public/render.js';

test('formatDateWithDay: 날짜 옆에 요일(일·월·화·수·목·금·토)을 붙인다', () => {
  assert.equal(formatDateWithDay('2028-05-25'), '2028.05.25 (목)');
  assert.equal(formatDateWithDay('2027-01-01'), '2027.01.01 (금)');
  assert.equal(formatDateWithDay('2027-05-08'), '2027.05.08 (토)');
  assert.equal(formatDateWithDay('2027-05-09'), '2027.05.09 (일)');
  assert.equal(formatDateWithDay('2027-05-10'), '2027.05.10 (월)');
  assert.equal(formatDateWithDay('2024-02-29'), '2024.02.29 (목)');
});

test('renderCard: 출발일 줄에 요일이 함께 나오고 선박명도 유지된다', () => {
  const card = renderCard({ ...base, departures: [{ date: '2027-05-08', price: 1000, ship: '코닝스담' }, { date: '2027-05-15', price: 1200 }] }, doc);
  const dates = [...card.querySelectorAll('.dep-date')].map((e) => e.textContent);
  assert.equal(dates[0], '2027.05.08 (토) · 코닝스담');
  assert.equal(dates[1], '2027.05.15 (토)');
});

test('renderCard: 선사 등급을 data-tier 로 달아 CSS 가 등급별 위쪽 띠를 칠할 수 있다', () => {
  assert.equal(renderCard({ ...base, brand: 'hal' }, doc).dataset.tier, 'premium');
  assert.equal(renderCard({ ...base, brand: 'ponant' }, doc).dataset.tier, 'luxury');
  assert.equal(renderCard({ ...base, brand: 'sbn' }, doc).dataset.tier, 'ultra');
  assert.equal(renderCard({ ...base, brand: 'zzz' }, doc).dataset.tier, undefined);
});

test('안내문: 최저 요금까지만 안내하고 할인 기능 설명은 화면에 쓰지 않으며, 할인이 있는 출발일에는 할인가와 배지가 실제로 표시된다', () => {
  const none = renderCard({ ...base, brand: 'ponant', currency: 'AUD', departures: [{ date: '2027-07-24', price: 13130 }] }, doc);
  const noteText = none.querySelector('.card-note').textContent;
  assert.match(noteText, /예약 가능한 객실 중 최저 요금입니다\./);
  assert.doesNotMatch(noteText, /할인|EB|붙입니다/);
  const withDc = renderCard({ ...base, brand: 'ponant', currency: 'AUD', departures: [{ date: '2027-07-24', price: 10000, discount: { kind: 'EB', pct: 25, original: 13333 } }] }, doc);
  assert.doesNotMatch(withDc.querySelector('.card-note').textContent, /할인|EB|붙입니다/);
  assert.equal(withDc.querySelector('.dep-discount').textContent, 'EB 25%');
  assert.match(withDc.querySelector('.dep-price').textContent, /10,000/);
});
