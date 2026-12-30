import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { JSDOM } from 'jsdom';
import { buildDisneyData, isCompleteRoute, parseDisneyItinerary } from '../src/adapters/disney.js';
import { applyFares, faresFromData, parseFares } from '../src/disney-fares.js';
import { withDisney } from '../src/options.js';
import { routeMapSvg } from '../src/route-map.js';
import { mergeResults } from '../src/snapshot.js';
import { renderCard } from '../public/render.js';

const read = (p) => JSON.parse(fs.readFileSync(new URL(`../public/data/${p}`, import.meta.url), 'utf8'));
const AT = { 'Port Canaveral': [-80.61, 28.41], Nassau: [-77.35, 25.08], 'Castaway Cay': [-77.53, 26.08], 'San Diego': [-117.16, 32.72], Ensenada: [-116.62, 31.87], Singapore: [103.86, 1.29], 'Saint Johns': [-61.85, 17.12], 'Tortola Island': [-64.63, 18.43] };
const route = (...ports) => ({
  result: { ship: 'Disney Dream', embark: ports[0], disembark: ports.at(-1), nights: ports.length - 1 },
  itinerary: { stops: ports.map((port, offset) => ({ offset, port, ...(AT[port] ? { at: AT[port] } : {}) })) },
});

test('기항지가 모두 확실한 항로만 남긴다', () => {
  assert.equal(isCompleteRoute(route('Port Canaveral', 'Nassau', 'Castaway Cay', 'Port Canaveral')), true);
  assert.equal(isCompleteRoute(route('San Diego', 'At Sea', 'Ensenada', 'San Diego')), true);
  assert.equal(isCompleteRoute(route('Singapore', 'At Sea', 'At Sea', 'Singapore')), true, '원래 기항 없이 도는 항해');
});

test('해상일에 룩아웃 케이를 들를 수 있는 항로는 뺀다(자료에 그 섬이 없다)', () => {
  assert.equal(isCompleteRoute(route('Port Canaveral', 'At Sea', 'At Sea', 'Castaway Cay', 'Port Canaveral')), false);
  assert.equal(isCompleteRoute(route('Port Canaveral', 'Castaway Cay', 'At Sea', 'Nassau', 'At Sea', 'Port Canaveral')), false);
});

test('빈 날, 다른 도착일, 좌표 없는 항구, 이름이 불확실한 기항지가 있으면 뺀다', () => {
  const gap = route('San Diego', 'At Sea', 'Ensenada', 'San Diego');
  gap.itinerary.stops.splice(1, 1);
  assert.equal(isCompleteRoute(gap), false);
  const short = route('San Diego', 'Ensenada', 'San Diego');
  short.result.nights = 3;
  assert.equal(isCompleteRoute(short), false);
  assert.equal(isCompleteRoute(route('San Diego', 'Atlantis', 'San Diego')), false);
  assert.equal(isCompleteRoute(route('Port Canaveral', 'At Sea', 'At Sea', 'Tortola Island', 'Saint Johns', 'At Sea', 'Castaway Cay', 'Port Canaveral')), false);
});

test('항로 페이지의 지도 자료에서 항구 좌표를 읽는다', () => {
  const html = fs.readFileSync(new URL('./fixtures/disney-dream.html', import.meta.url), 'utf8')
    + "<script>const stops = [ { n: 1, name: 'Port\\u0020Canaveral', country: 'United\\u0020States', coords: [-80.609398, 28.4084] }, { n: 2, name: 'Nassau', country: 'Bahamas', coords: [-77.35, 25.0833] }, ];</script>";
  const { stops } = parseDisneyItinerary(html, `/en_US/co/disney-cruise-line/croc/355/itin-${'a'.repeat(32)}`, 'x').itinerary;
  assert.deepEqual(stops[0].at, [-80.609398, 28.4084]);
  assert.deepEqual(stops[1].at, [-77.35, 25.0833]);
  assert.equal(stops[2].at, undefined);
});

test('상품명에 판매처의 잘못된 넓은 지역 분류를 쓰지 않는다', () => {
  const html = fs.readFileSync(new URL('./fixtures/disney-dream.html', import.meta.url), 'utf8').replace(/(Disney Cruise Line\s+)[^<:]*?(\s*:\s*\d+ nights from)/, '$1Central America$2');
  const { name } = parseDisneyItinerary(html, `/en_US/co/disney-cruise-line/croc/355/itin-${'a'.repeat(32)}`, 'x').result;
  assert.equal(name, '3-Night Cruise from Port Canaveral');
});

test('뺀 항로가 있는 달은 일부만 표시한다고 알린다', () => {
  const page = (id, date) => ({ result: { brand: 'disney', id, name: id, ship: 'Disney Dream', embark: 'Port Canaveral', disembark: 'Port Canaveral', nights: 3, departures: [{ date, price: null }], regions: [] }, itinerary: { stops: [] } });
  const a = page('a', '2027-01-04');
  const pages = [a, page('b', '2027-01-08'), page('c', '2027-02-01')];
  const data = buildDisneyData({ pages, totals: { 'Disney Dream': 3 } }, 'now', [a, pages[2]]);
  assert.deepEqual(data.months['2027-01'].results.map((r) => r.id), ['a']);
  assert.equal(data.months['2027-01'].truncated, true);
  assert.equal(data.months['2027-02'].truncated, false);
});

const SOURCE = {
  updated: '2026-12-28',
  sailings: [
    { sailDate: '2027-02-12', ship: 'Disney Wonder', nights: 3, inside: 1548, oceanview: 1794, verandah: 2124, concierge: null },
    { sailDate: '2027-02-19', ship: 'Disney Wonder', nights: 4, inside: 1000 },
  ],
};
const sample = () => ({ months: { '2027-02': { results: [{ shipKey: 'Disney Wonder', nights: 3, departures: [{ date: '2027-02-12', price: null }, { date: '2027-02-19', price: null }] }] } } });

test('요금: 2인 총액을 1인 요금으로 바꾸고 빈 값은 매진으로 둔다', () => {
  const data = sample();
  assert.deepEqual(applyFares(data, parseFares(SOURCE)), { matched: 1, total: 2 });
  const [r] = data.months['2027-02'].results;
  assert.deepEqual(r.departures[0], { date: '2027-02-12', price: 774, cabins: { inside: 774, oceanview: 897, verandah: 1062, concierge: null } });
  assert.deepEqual(r.departures[1], { date: '2027-02-19', price: null }, '박수가 다르면 다른 항차로 보고 붙이지 않는다');
  assert.equal(r.fareAsOf, '2026-12-28');
});

test('요금: 없는 칸이나 이상한 값은 매진으로 단정하지 않는다', () => {
  const f = parseFares({ updated: '2026-12-28', sailings: [{ sailDate: '2027-02-12', ship: 'Disney Wonder', nights: 3, inside: 'sold', verandah: -1, concierge: null }] });
  assert.deepEqual(f.sailings.get('Disney Wonder|2027-02-12').cabins, { concierge: null });
  assert.equal(parseFares({ error: 'x' }), null);
});

test('요금 파일을 받지 못하면 이전에 저장한 요금을 기준일과 함께 되살린다', () => {
  const old = sample();
  applyFares(old, parseFares(SOURCE));
  const next = sample();
  applyFares(next, faresFromData(old));
  assert.deepEqual(next, old);
  assert.equal(faresFromData(sample()), null);
});

test('선택 목록에 디즈니를 한 번만 넣고 링크 안내 목록에서는 뺀다', () => {
  const data = { months: { a: { results: [{ shipKey: 'Disney Wonder', embark: '샌디에이고', regions: ['alaska'], departures: [] }] } } };
  const base = { brands: [{ id: 'hal' }], linkout: [{ id: 'msc' }, { id: 'disney' }] };
  const o = withDisney(withDisney(base, data), data);
  assert.deepEqual(o.brands.map((b) => b.id), ['hal', 'disney']);
  assert.deepEqual(o.brands[1].ships, [{ name: 'Disney Wonder', ko: '디즈니 원더' }]);
  assert.deepEqual(o.linkout.map((b) => b.id), ['msc']);
  assert.equal(withDisney(base, null), base);
});

test('지도: 기항지를 순서대로 그리고, 좌표가 없으면 그리지 않는다', () => {
  const svg = routeMapSvg(route('San Diego', 'At Sea', 'Ensenada', 'San Diego').itinerary.stops);
  assert.match(svg, /^<svg /);
  assert.match(svg, />1<\/text>/);
  assert.match(svg, /stroke-dasharray/);
  assert.equal(routeMapSvg([{ port: 'Atlantis' }]), null);
  const evil = routeMapSvg([{ port: '<script>', at: [0, 0] }]);
  assert.doesNotMatch(evil, /<script/);
});

test('카드: 객실 종류별 요금, 매진, 기준일, 출처를 보여 준다', async () => {
  const doc = new JSDOM('<!doctype html><body></body>').window.document;
  const r = { brand: 'disney', id: 'x', name: 'n', ship: '디즈니 원더', nights: 3, embark: '샌디에이고', disembark: '샌디에이고', currency: 'USD', url: 'https://example.com/', fareAsOf: '2026-12-28', departures: [{ date: '2027-02-12', price: 774, cabins: { inside: 774, oceanview: 897, verandah: 1062, concierge: null } }, { date: '2027-02-19', price: null, cabins: { inside: null } }, { date: '2027-02-26', price: null }] };
  const card = renderCard(r, doc, { loadItinerary: async () => ({ mapUrl: 'data/maps/disney/ab12.svg', stops: [{ offset: 0, port: 'San Diego' }] }) });
  await new Promise((res) => setTimeout(res, 20));
  const li = [...card.querySelectorAll('.departure')];
  assert.deepEqual([...li[0].querySelectorAll('.cabin-fare')].map((x) => x.textContent), ['인사이드$774', '오션뷰$897', '발코니$1,062', '컨시어지매진']);
  assert.equal(li[0].querySelector('.dep-price').textContent, '$774부터');
  assert.equal(li[1].querySelector('.dep-price').textContent, '전 객실 매진');
  assert.equal(li[2].querySelector('.cabin-fares'), null);
  assert.equal(li[2].querySelector('.dep-price').textContent, '요금 확인 필요');
  assert.match(card.textContent, /2026\.12\.28 기준/);
  assert.ok(card.querySelector('a[href="https://dclguide.com/press"]'));
  assert.ok(card.querySelector('a[href="https://creativecommons.org/licenses/by/4.0/"]'));
  assert.equal(card.querySelector('.card-map img').getAttribute('src'), 'data/maps/disney/ab12.svg');
  card.querySelector('.itin-toggle').click();
  await new Promise((res) => setTimeout(res, 20));
  assert.match(card.querySelector('.itinerary-body').textContent, /해외 판매처의 공개 자료 기준/);
  assert.doesNotMatch(card.textContent, /공식 사이트 기준/);
});

test('지도 주소: 우리 지도 폴더 밖의 상대 주소는 쓰지 않는다', async () => {
  const doc = new JSDOM('<!doctype html><body></body>').window.document;
  for (const mapUrl of ['data/maps/../x.svg', 'javascript:alert(1)', '/etc/x.svg']) {
    const card = renderCard({ brand: 'disney', id: 'x', name: 'n', ship: 's', nights: 3, embark: 'a', disembark: 'a', currency: 'USD', departures: [] }, doc, { loadItinerary: async () => ({ mapUrl, stops: [] }) });
    await new Promise((res) => setTimeout(res, 10));
    assert.equal(card.querySelector('.card-map'), null, mapUrl);
  }
});

test('저장된 디즈니 자료: 모든 항차에 완전한 일정과 지도 파일이 있다', () => {
  const data = read('disney.json');
  const { items } = read('itineraries/disney.json');
  const results = Object.values(data.months).flatMap((m) => m.results);
  assert.ok(results.length);
  for (const r of results) {
    const it = items[r.id];
    assert.ok(it, r.id);
    assert.equal(it.stops[0].portKo, r.embark);
    assert.equal(it.stops.at(-1).portKo, r.disembark);
    assert.equal(it.stops.at(-1).offset, r.nights);
    assert.ok(it.stops.every((s) => s.portKo && !/확인 필요/.test(s.portKo)), r.id);
    assert.ok(fs.existsSync(new URL(`../public/${it.mapUrl}`, import.meta.url)), it.mapUrl);
  }
  assert.ok(read('options.json').brands.some((b) => b.id === 'disney'));
});

test('요금이 없는 디즈니 카드: 공식 사이트 요금이라고 적지 않는다', () => {
  const doc = new JSDOM('<!doctype html><body></body>').window.document;
  const card = renderCard({ brand: 'disney', id: 'x', name: 'n', ship: 's', nights: 3, embark: 'a', disembark: 'a', currency: 'USD', departures: [{ date: '2026-12-31', price: null }] }, doc);
  assert.doesNotMatch(card.textContent, /공식 사이트 기준/);
  assert.match(card.textContent, /요금 자료가 없/);
});

test('달을 합칠 때 첫 달에 요금이 없어도 요금 기준일을 잃지 않는다', () => {
  const a = { brand: 'disney', id: 'x', departures: [{ date: '2026-12-31', price: null }] };
  const b = { brand: 'disney', id: 'x', fareAsOf: '2026-12-28', departures: [{ date: '2027-01-07', price: 500, cabins: { inside: 500 } }] };
  for (const list of [[a, b], [b, a]]) assert.equal(mergeResults(list)[0].fareAsOf, '2026-12-28');
  assert.equal('fareAsOf' in mergeResults([a])[0], false);
});
