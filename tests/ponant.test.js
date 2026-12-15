import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parsePonantHits, buildPonantRequest, createPonantAdapter } from '../src/adapters/ponant.js';

const load = (n) => JSON.parse(fs.readFileSync(new URL(`./fixtures/${n}.json`, import.meta.url), 'utf8'));
const ponant = load('ponant');
const pg = load('pg');
const NOW = '2026-12-14T00:00:00Z';
const noFilter = { months: [], region: null, ship: null, brands: ['ponant', 'pg'], nights: null };
const clone = (x) => JSON.parse(JSON.stringify(x));
// 두 사이트의 결과가 한 응답에 섞여 있는 상황(선박으로만 구분)
const mixed = { products: [...ponant.response.products, ...pg.response.products] };

test('ponant results never contain Paul Gauguin sailings', () => {
  assert.ok(mixed.products.some((p) => p.ship.includes('Paul Gauguin')));
  const results = parsePonantHits('ponant', mixed, noFilter, NOW);
  assert.ok(results.length > 0);
  assert.ok(results.every((r) => !r.ship.includes('Paul Gauguin')));
});

test('pg results contain only Paul Gauguin sailings', () => {
  const results = parsePonantHits('pg', mixed, noFilter, NOW);
  assert.ok(results.length > 0);
  assert.ok(results.every((r) => r.ship.includes('Paul Gauguin')));
});

test('the same sailing is never in both brands', () => {
  const a = parsePonantHits('ponant', mixed, noFilter, NOW).map((r) => r.id);
  const b = parsePonantHits('pg', mixed, noFilter, NOW).map((r) => r.id);
  assert.deepEqual(a.filter((id) => b.includes(id)), []);
});

test('prices are AUD numbers taken from the sale price', () => {
  const [first] = parsePonantHits('ponant', ponant.response, noFilter, NOW);
  assert.equal(first.name, 'Caribbean Flavours');
  assert.equal(first.currency, 'AUD');
  assert.equal(first.departures[0].date, '2026-12-16');
  assert.equal(first.departures[0].price, 8370, '목록의 2인 객실가(16,740)를 2인 1실 1인 요금으로 환산');
  assert.match(first.departures[0].url, /^https:\/\/au\.ponant\.com\/.*eg161226/, '출발일별 상세 주소');
  assert.equal(first.nights, 7);
  assert.equal(first.embark, 'Fort-de-France (Martinique)');
  assert.match(first.url, /^https:\/\/au\.ponant\.com\//);
  assert.equal(first.fetchedAt, NOW);
});

test('other departures are merged and sorted', () => {
  const body = clone(ponant.response);
  const p = body.products.find((x) => x.hasOtherDates && x.otherDates.length);
  const results = parsePonantHits('ponant', { products: [p] }, noFilter, NOW);
  assert.equal(results[0].departures.length, 1 + p.otherDates.length);
  const dates = results[0].departures.map((d) => d.date);
  assert.deepEqual(dates, [...dates].sort());
});

test('missing price becomes null with a note', () => {
  const body = clone(ponant.response);
  body.products[0].price = '';
  const [first] = parsePonantHits('ponant', { products: [body.products[0]] }, noFilter, NOW);
  assert.equal(first.departures[0].price, null);
  assert.equal(first.priceNote, '요금 확인 필요');
});

test('nights bucket filter', () => {
  const results = parsePonantHits('ponant', ponant.response, { ...noFilter, nights: 'N8_10' }, NOW);
  assert.ok(results.length > 0);
  assert.ok(results.every((r) => r.nights >= 8 && r.nights <= 10));
});

test('month filter keeps only departures in the chosen months', () => {
  const body = { products: ponant.response.products };
  const month = body.products[0].dates.start.slice(0, 7);
  const results = parsePonantHits('ponant', body, { ...noFilter, months: [month] }, NOW);
  assert.ok(results.length > 0);
  for (const r of results) for (const d of r.departures) assert.equal(d.date.slice(0, 7), month);
});

test('buildPonantRequest maps conditions onto filters', () => {
  const req = buildPonantRequest('ponant', { ...noFilter, months: ['2027-03', '2027-04'], nights: 'N11_13', region: 'caribbean' }, 2);
  assert.equal(req.page, 2);
  assert.equal(req.prediggoApiRegion, 'aud_au_en_au_AU');
  assert.deepEqual(req.filters.periode, ['2027_03', '2027_04']);
  assert.deepEqual(req.filters['pred-facet-length'], ['11_to_13_nights']);
  assert.deepEqual(req.filters['pred-facet-destination'], ['CARAIBES']);
  assert.deepEqual(req.filters.stock, ['true']);
});

test('buildPonantRequest selects the Paul Gauguin ship for pg and excludes it for ponant', () => {
  assert.deepEqual(buildPonantRequest('pg', noFilter, 1).filters.cruise_name_ship, ['PGC_PG']);
  const ships = buildPonantRequest('ponant', noFilter, 1).filters.cruise_name_ship;
  assert.ok(ships.length > 5 && !ships.includes('PGC_PG'));
  assert.deepEqual(buildPonantRequest('ponant', { ...noFilter, ship: "L'Austral" }, 1).filters.cruise_name_ship, ['SISTERSHIP_AU']);
});

test('unsupported reports ships that belong to the other brand', () => {
  const deps = { fetchHits: async () => ({ products: [] }) };
  assert.deepEqual(createPonantAdapter('pg', deps).unsupported({ ...noFilter, ship: "L'Austral" }), ['선박']);
  assert.deepEqual(createPonantAdapter('pg', deps).unsupported({ ...noFilter, ship: 'Le Paul Gauguin' }), []);
  assert.deepEqual(createPonantAdapter('ponant', deps).unsupported({ ...noFilter, ship: 'Le Paul Gauguin' }), ['선박']);
  assert.deepEqual(createPonantAdapter('ponant', deps).unsupported(noFilter), []);
});

test('adapter parses what fetchHits returns', async () => {
  const adapter = createPonantAdapter('pg', { fetchHits: async () => pg.response });
  const results = await adapter.search(noFilter, { signal: new AbortController().signal });
  assert.equal(adapter.brand, 'pg');
  assert.ok(results.length > 0 && results.every((r) => r.brand === 'pg' && r.currency === 'AUD'));
});

// otherDates 는 같은 일정의 다른 출발일이며 선박이 다를 수 있다.
const other = (date, ship, extra = {}) => ({ sku: 'X' + date, data: { departure_date: `${date} 00:00:00`, price: 1000, stock: 5, cruise_name_ship: ship, ...extra } });
function austral(otherDates) {
  const p = clone(ponant.response.products[0]);
  Object.assign(p, { ship: "L'Austral", sku: 'AUSTRAL1', price: '900.00', duration: '10', dates: { start: '2027-01-05 00:00:00', end: '2027-01-15 00:00:00' }, hasOtherDates: true, otherDates });
  return { products: [p] };
}
const dates = (r) => r.departures.map((d) => d.date);

test('selecting a ship drops other-date departures that sail on a different ship', () => {
  const body = austral([other('2027-02-01', "Sisterships_L'Austral"), other('2027-03-01', 'Sisterships_Le Boréal')]);
  const [r] = parsePonantHits('ponant', body, { ...noFilter, ship: "L'Austral" }, NOW);
  assert.deepEqual(dates(r), ['2027-01-05', '2027-02-01']);
});

test('without a ship filter a departure on another ship is labelled with that ship', () => {
  const body = austral([other('2027-02-01', "Sisterships_L'Austral"), other('2027-03-01', 'Sisterships_Le Boréal')]);
  const [r] = parsePonantHits('ponant', body, noFilter, NOW);
  assert.deepEqual(dates(r), ['2027-01-05', '2027-02-01', '2027-03-01']);
  assert.equal(r.departures[0].ship, undefined);
  assert.equal(r.departures[1].ship, undefined);
  assert.equal(r.departures[2].ship, 'Le Boréal');
});

test('paul gauguin other-dates never leak into ponant, and ponant other-dates never into pg', () => {
  const body = austral([other('2027-02-01', 'Paul Gauguin Cruises_Le Paul Gauguin')]);
  const [r] = parsePonantHits('ponant', body, noFilter, NOW);
  assert.deepEqual(dates(r), ['2027-01-05']);
  const pgBody = austral([other('2027-02-01', 'Paul Gauguin Cruises_Le Paul Gauguin')]);
  pgBody.products[0].ship = 'Le Paul Gauguin';
  const [g] = parsePonantHits('pg', pgBody, noFilter, NOW);
  assert.deepEqual(dates(g), ['2027-01-05', '2027-02-01']);
});

test('other-dates with no stock are skipped', () => {
  const body = austral([other('2027-02-01', "Sisterships_L'Austral", { stock: 0 }), other('2027-03-01', "Sisterships_L'Austral", { stock: 3 })]);
  const [r] = parsePonantHits('ponant', body, noFilter, NOW);
  assert.deepEqual(dates(r), ['2027-01-05', '2027-03-01']);
});

test('adapter flags truncated results', async () => {
  const adapter = createPonantAdapter('pg', { fetchHits: async () => ({ ...pg.response, truncated: true }) });
  assert.equal((await adapter.search(noFilter, { signal: new AbortController().signal })).truncated, true);
});
