import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  DISNEY_SHIPS, buildDisneyData, createDisneyAdapter, crawlDisney, disneyRegions, isAllowedPath, parseDisneyItinerary, parseDisneyList,
} from '../src/adapters/disney.js';
import { toKo } from '../src/ko.js';

const load = (n) => fs.readFileSync(new URL(`./fixtures/${n}.html`, import.meta.url), 'utf8');
const NOW = '2026-12-30T00:00:00Z';
const PATH = '/en_US/co/disney-cruise-line/croc/355/itin-8e764d7e76ac3aaaaaaaaaaaaaaaaaaa';
const noFilter = { months: [], region: null, ship: null, brands: ['disney'], nights: null };

test('an itinerary page becomes one result in the shared shape', () => {
  const { result } = parseDisneyItinerary(load('disney-dream'), PATH, NOW);
  assert.equal(result.brand, 'disney');
  assert.equal(result.id, '355-8e764d7e76ac3aaaaaaaaaaaaaaaaaaa');
  assert.equal(result.ship, 'Disney Dream');
  assert.equal(result.nights, 3);
  assert.equal(result.embark, 'Port Canaveral');
  assert.equal(result.disembark, 'Port Canaveral');
  assert.equal(result.currency, 'USD');
  assert.equal(result.fetchedAt, NOW);
  assert.equal(result.departures[0].date, '2027-04-27');
  const dates = result.departures.map((d) => d.date);
  assert.deepEqual(dates, [...new Set(dates)].sort());
});

test('only the schedule is kept: no seller price anywhere in the result', () => {
  const { result } = parseDisneyItinerary(load('disney-believe'), PATH, NOW);
  assert.equal(result.departures[0].price, null);
  assert.deepEqual(result.departures, [{ date: '2027-12-18', price: null }]);
  assert.doesNotMatch(JSON.stringify(result), /36,?267/);
  assert.equal(result.priceNote, '요금 확인 필요');
});

test('the customer link is the official Disney list for that month', () => {
  const { result } = parseDisneyItinerary(load('disney-dream'), PATH, NOW);
  assert.match(result.url, /^https:\/\/disneycruise\.disney\.go\.com\/cruises-destinations\/list\/#april-2027/);
});

test('day-by-day stops keep times in 24h and leave unknown times null', () => {
  const dream = parseDisneyItinerary(load('disney-dream'), PATH, NOW).itinerary;
  assert.deepEqual(dream.stops, [
    { offset: 0, port: 'Port Canaveral', arrive: null, depart: '15:00' },
    { offset: 1, port: 'Nassau', arrive: '09:30', depart: '17:30' },
    { offset: 2, port: 'Castaway Cay', arrive: '08:00', depart: '16:45' },
    { offset: 3, port: 'Port Canaveral', arrive: '07:30', depart: null },
  ]);
  const believe = parseDisneyItinerary(load('disney-believe'), PATH, NOW).itinerary;
  assert.deepEqual(believe.stops[1], { offset: 1, port: 'At Sea', arrive: null, depart: null });
  assert.deepEqual(believe.stops[2], { offset: 2, port: 'Castaway Cay', arrive: null, depart: null });
});

test('an unreadable page is null, not an empty sailing', () => {
  assert.equal(parseDisneyItinerary('<html>Access Denied</html>', PATH, NOW), null);
});

test('list pages give the published total, month pages and itinerary pages', () => {
  const l = parseDisneyList(load('disney-ship'), 'believe');
  assert.equal(l.total, 29);
  assert.ok(l.months.length > 0 && l.months.every((u) => u.includes('/na/disney-believe/')));
  assert.ok(l.itineraries.length > 0 && l.itineraries.every((u) => /\/croc\/\d+\/itin-[0-9a-f]{32}$/.test(u)));
});

test('paths that robots.txt disallows are refused', () => {
  assert.equal(isAllowedPath(PATH), true);
  assert.equal(isAllowedPath('/en_US/co/disney-cruise-line/na/disney-dream/may'), true);
  assert.equal(isAllowedPath(`${PATH}/30889320`), false);
  assert.equal(isAllowedPath('/en_US/search/results?com=24'), false);
  assert.equal(isAllowedPath('/en_US/ecomm1/disney-cruise-line'), false);
});

test('the crawl stops at once when the site refuses', async () => {
  let calls = 0;
  await assert.rejects(crawlDisney({ fetchPage: async () => { calls++; throw new Error('HTTP 403'); }, pauseMs: 0 }), /403/);
  assert.equal(calls, 1);
});

test('fewer sailings than the published total is reported as truncated', () => {
  const page = parseDisneyItinerary(load('disney-believe'), PATH, NOW);
  const data = buildDisneyData({ pages: [page], totals: { 'Disney Believe': 29 } }, NOW);
  assert.equal(data.brand, 'disney');
  assert.deepEqual(data.coverage['Disney Believe'], { listed: 29, collected: 1 });
  assert.equal(data.months['2027-12'].truncated, true);
  const r = data.months['2027-12'].results[0];
  assert.equal(r.shipKey, 'Disney Believe');
  assert.equal(r.ship, toKo('ship', 'Disney Believe'));
  assert.deepEqual(r.regions, ['caribbean']);
});

test('regions come from the ports, not from the seller label', () => {
  assert.deepEqual(disneyRegions('Singapore', ['Singapore']), ['asia']);
  assert.deepEqual(disneyRegions('Vancouver', ['Juneau']), ['alaska']);
  assert.deepEqual(disneyRegions('San Diego', ['Ensenada']), ['us-west']);
  assert.deepEqual(disneyRegions('Nowhere', ['Atlantis']), []);
});

test('the adapter filters by month and ship', async () => {
  const page = parseDisneyItinerary(load('disney-dream'), PATH, NOW);
  const a = createDisneyAdapter({ crawl: async () => ({ pages: [page], totals: { 'Disney Dream': page.result.departures.length } }) });
  const ctx = { signal: new AbortController().signal };
  const got = await a.search({ ...noFilter, months: ['2027-04'] }, ctx);
  assert.ok(got.length === 1 && got[0].departures.every((d) => d.date.startsWith('2027-04')));
  assert.equal((await a.search({ ...noFilter, ship: 'Disney Wish' }, ctx)).length, 0);
});

test('every Disney ship has a Korean name', () => {
  for (const n of DISNEY_SHIPS) assert.match(toKo('ship', n), /[가-힣]/);
});

test('a removed itinerary (410) is skipped and listed, other pages are kept', async () => {
  const gone = [];
  const out = await crawlDisney({
    pauseMs: 0,
    fetchPage: async (p) => {
      if (p.endsWith('/na/disney-believe')) return load('disney-ship');
      if (p.includes('/na/')) return '<div>0 cruises</div>';
      if (p.includes('0bf0307d')) return load('disney-believe');
      gone.push(p);
      throw Object.assign(new Error('HTTP 410'), { status: 410 });
    },
  });
  assert.equal(out.pages.length, 1);
  assert.deepEqual(out.unreadable, gone);
  assert.ok(gone.length > 0);
});

test('two ships sharing one itinerary code stay separate products', () => {
  const hash = '8e764d7e76ac3aaaaaaaaaaaaaaaaaaa';
  const dream = parseDisneyItinerary(load('disney-dream'), PATH, NOW);
  const destiny = parseDisneyItinerary(load('disney-dream').replace('Disney Dream', 'Disney Destiny'), `/en_US/co/disney-cruise-line/croc/743/itin-${hash}`, NOW);
  const data = buildDisneyData({ pages: [dream, destiny], totals: {} }, NOW);
  assert.deepEqual(data.months['2027-04'].results.map((r) => r.shipKey).sort(), ['Disney Destiny', 'Disney Dream']);
});

test('European and repositioning sailings get a region', () => {
  assert.deepEqual(disneyRegions('Barcelona', ['Naples']), ['mediterranean']);
  assert.deepEqual(disneyRegions('Southampton', ['Vigo']), ['northern-europe']);
  assert.deepEqual(disneyRegions('Vancouver', ['Vancouver', 'At Sea', 'San Diego']), ['us-west']);
});

test('every port in the collected Disney itineraries has a Korean name', () => {
  const { items } = JSON.parse(fs.readFileSync(new URL('../public/data/itineraries/disney.json', import.meta.url), 'utf8'));
  const missing = new Set();
  for (const it of Object.values(items)) for (const s of it.stops) if (!/[가-힣]/.test(toKo('port', s.port))) missing.add(s.port);
  assert.deepEqual([...missing], []);
});

test('a cruise starting at the seller label "Saint Johns" really starts at San Juan', () => {
  const html = load('disney-dream').replaceAll('Port Canaveral', 'Saint Johns').replace('Nassau', 'Saint Johns');
  const { result, itinerary } = parseDisneyItinerary(html, PATH, NOW);
  assert.equal(result.embark, 'San Juan');
  assert.equal(result.disembark, 'San Juan');
  assert.deepEqual(itinerary.stops.map((s) => s.port), ['San Juan', 'Saint Johns', 'Castaway Cay', 'San Juan']);
  assert.match(toKo('port', 'Saint Johns'), /확인 필요/, '중간 기항지는 산후안인지 앤티가인지 알 수 없다');
});

test('a crossing between America and Europe is an Atlantic cruise', () => {
  assert.deepEqual(disneyRegions('Port Canaveral', ['Port Canaveral', 'At Sea', 'Gibraltar', 'Barcelona']), ['atlantic']);
});

test('periods the seller does not list are recorded per ship', () => {
  const page = parseDisneyItinerary(load('disney-dream'), PATH, NOW);
  const at = (...dates) => ({ ...page, result: { ...page.result, departures: dates.map((date) => ({ date, price: null })) } });
  const data = buildDisneyData({ pages: [at('2027-04-01', '2027-04-04', '2027-05-10')], totals: { 'Disney Dream': 3 } }, NOW);
  assert.deepEqual(data.gaps, [{ ship: 'Disney Dream', from: '2027-04-07', to: '2027-05-10', days: 33 }]);
});
