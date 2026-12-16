import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeResults, filterResults, tagRegions, embarkCity } from '../src/snapshot.js';

const r = (id, o = {}) => ({ brand: 'hal', id, name: id, ship: '로테르담', shipKey: 'Rotterdam', embark: 'a', disembark: 'b', nights: 10, currency: 'USD', priceNote: null, url: 'https://x.test/' + id, fetchedAt: '2026-12-14T00:00:00Z', regions: [], departures: [{ date: '2027-03-05', price: 1 }], ...o });
const q = (o = {}) => ({ months: [], region: null, nights: null, ship: null, ...o });

test('mergeResults joins the same itinerary found in different months', () => {
  const merged = mergeResults([r('A', { departures: [{ date: '2027-04-01', price: 2 }] }), r('A', { departures: [{ date: '2027-03-05', price: 1 }, { date: '2027-04-01', price: 2 }] }), r('B')]);
  assert.equal(merged.length, 2);
  assert.deepEqual(merged.find((x) => x.id === 'A').departures.map((d) => d.date), ['2027-03-05', '2027-04-01']);
});

test('filterResults keeps only departures in the chosen months and drops empty cards', () => {
  const list = [r('A', { departures: [{ date: '2027-03-05', price: 1 }, { date: '2027-05-01', price: 2 }] }), r('B', { departures: [{ date: '2027-06-01', price: 3 }] })];
  const out = filterResults(list, q({ months: ['2027-03', '2027-05'] }));
  assert.equal(out.length, 1);
  assert.deepEqual(out[0].departures.map((d) => d.date), ['2027-03-05', '2027-05-01']);
  assert.equal(filterResults(list, q()).length, 2);
});

test('filterResults applies region, nights and ship', () => {
  const list = [r('A', { regions: ['caribbean'], nights: 9 }), r('B', { regions: ['alaska'], nights: 12, shipKey: 'Eurodam' })];
  assert.deepEqual(filterResults(list, q({ region: 'caribbean' })).map((x) => x.id), ['A']);
  assert.deepEqual(filterResults(list, q({ nights: 'N11_13' })).map((x) => x.id), ['B']);
  assert.deepEqual(filterResults(list, q({ ship: 'Eurodam' })).map((x) => x.id), ['B']);
});

test('ship filter also matches departures that sail on another ship and then shows only those', () => {
  const list = [r('A', { shipKey: 'Austral', departures: [{ date: '2027-03-05', price: 1 }, { date: '2027-04-05', price: 2, shipKey: 'Boreal', ship: '르 보레알' }] })];
  const out = filterResults(list, q({ ship: 'Boreal' }));
  assert.equal(out.length, 1);
  assert.deepEqual(out[0].departures.map((d) => d.date), ['2027-04-05']);
});

test('tagRegions marks each itinerary with every region query that returned it', () => {
  const full = [r('A'), r('B'), r('C')];
  const tagged = tagRegions(full, { caribbean: [r('A')], europe: [r('A'), r('B')] });
  assert.deepEqual(tagged.map((x) => x.regions), [['caribbean', 'europe'], ['europe'], []]);
});

test('embarkCity: 쉼표·괄호 앞의 도시 이름만 뽑는다', () => {
  assert.equal(embarkCity('다윈, 호주'), '다윈');
  assert.equal(embarkCity('다윈(호주)'), '다윈');
  assert.equal(embarkCity('Fort Lauderdale, Florida, US'), 'Fort Lauderdale');
  assert.equal(embarkCity('부에노스아이레스'), '부에노스아이레스');
  assert.equal(embarkCity(' 도버(런던), 영국 '), '도버');
  assert.equal(embarkCity(''), '');
});

test('filterResults applies the embark city, whatever the spelling variant', () => {
  const list = [r('A', { embark: '마이애미, 플로리다' }), r('B', { embark: '다윈, 호주' }), r('C', { embark: '다윈(호주)' })];
  assert.deepEqual(filterResults(list, q({ embark: '다윈' })).map((x) => x.id), ['B', 'C']);
  assert.equal(filterResults(list, q({ embark: null })).length, 3);
  assert.equal(filterResults(list, q({ embark: '없는 항구' })).length, 0);
});

import { embarkCitiesInRegion } from '../src/snapshot.js';

const prod = (embark, regions) => ({ id: embark + regions.join(), embark, regions });
const brandData = (...results) => ({ months: { '2027-01': { ok: true, results: results.slice(0, 2) }, '2027-02': { ok: true, results: results.slice(2) } } });

test('지역별 출발지: 그 지역에 속한 상품의 출발 도시만 모아 가나다순으로 준다(월·선사가 달라도 합친다)', () => {
  const hal = brandData(prod('마이애미(미국)', ['caribbean']), prod('시애틀(미국)', ['alaska']), prod('포트로더데일, 플로리다(미국)', ['caribbean', 'panama-canal']));
  const sbn = brandData(prod('나소(바하마)', ['caribbean']), prod('바르셀로나(스페인)', ['mediterranean']));
  assert.deepEqual(embarkCitiesInRegion([hal, sbn], 'caribbean'), ['나소', '마이애미', '포트로더데일']);
  assert.deepEqual(embarkCitiesInRegion([hal, sbn], 'alaska'), ['시애틀']);
});

test('지역별 출발지: 지역이 비어 있으면 null(제한 없음), 해당 상품이 없으면 빈 목록', () => {
  const hal = brandData(prod('마이애미(미국)', ['caribbean']));
  assert.equal(embarkCitiesInRegion([hal], ''), null);
  assert.equal(embarkCitiesInRegion([hal], null), null);
  assert.deepEqual(embarkCitiesInRegion([hal], 'arctic'), []);
});

test('지역별 출발지: 지역 정보가 없는 상품이나 비어 있는 데이터는 건너뛴다', () => {
  const data = brandData({ id: 'x', embark: '도쿄(일본)' }, prod('고베(일본)', ['asia']));
  assert.deepEqual(embarkCitiesInRegion([data, null, {}], 'asia'), ['고베']);
});

test('출발지 여러 곳: 고른 도시 중 하나라도 맞으면 보여 주고, 빈 목록은 전체, 문자열 하나도 그대로 동작한다', () => {
  const dep = [{ date: '2027-01-05', price: 1 }];
  const list = [
    { id: 'a', embark: '마이애미(미국)', nights: 7, departures: dep },
    { id: 'b', embark: '나소, 바하마', nights: 7, departures: dep },
    { id: 'c', embark: '시애틀(미국)', nights: 7, departures: dep },
  ];
  const q = (embark) => ({ months: [], region: null, nights: null, ship: null, embark });
  assert.deepEqual(filterResults(list, q(['마이애미', '나소'])).map((r) => r.id), ['a', 'b']);
  assert.deepEqual(filterResults(list, q(['시애틀'])).map((r) => r.id), ['c']);
  assert.deepEqual(filterResults(list, q([])).map((r) => r.id), ['a', 'b', 'c']);
  assert.deepEqual(filterResults(list, q(null)).map((r) => r.id), ['a', 'b', 'c']);
  assert.deepEqual(filterResults(list, q('나소')).map((r) => r.id), ['b']);
});

import { shipsForSelection } from '../src/snapshot.js';

const sp = (embark, regions, shipKey, deps) => ({ id: embark + regions + shipKey, embark, regions, shipKey, departures: deps ?? [{ date: '2027-01-05' }] });
const shipData = (...results) => ({ months: { '2027-01': { ok: true, results } } });

test('선박: 지역과 출발지가 모두 맞는 항차를 운항하는 선박만 나온다', () => {
  const d = shipData(
    sp('마이애미(미국)', ['caribbean'], 'A'),
    sp('마이애미(미국)', ['panama-canal'], 'B'),
    sp('나소(바하마)', ['caribbean'], 'C'),
    sp('시애틀(미국)', ['alaska'], 'D'),
  );
  assert.deepEqual([...shipsForSelection([d], { region: 'caribbean', embarks: ['마이애미'] })], ['A']);
  assert.deepEqual([...shipsForSelection([d], { region: 'caribbean', embarks: ['마이애미', '나소'] })].sort(), ['A', 'C']);
  assert.deepEqual([...shipsForSelection([d], { region: 'caribbean', embarks: [] })].sort(), ['A', 'C']);
  assert.deepEqual([...shipsForSelection([d], { region: '', embarks: ['마이애미'] })].sort(), ['A', 'B']);
});

test('선박: 조건이 없으면 null(제한 없음), 맞는 항차가 없으면 빈 집합, 출발일별 선박 표기도 읽는다', () => {
  const d = shipData(sp('마이애미(미국)', ['caribbean'], undefined, [{ date: '2027-01-05', shipKey: 'X' }, { date: '2027-01-12', shipKey: 'Y' }]));
  assert.equal(shipsForSelection([d], { region: '', embarks: [] }), null);
  assert.equal(shipsForSelection([d], { region: null, embarks: undefined }), null);
  assert.deepEqual([...shipsForSelection([d], { region: 'caribbean', embarks: [] })].sort(), ['X', 'Y']);
  assert.equal(shipsForSelection([d], { region: 'arctic', embarks: [] }).size, 0);
  assert.equal(shipsForSelection([null, {}], { region: 'arctic', embarks: [] }).size, 0);
});

test('선박: 선택한 출발 월에 실제 출발일이 있는 선박만 나온다(지역·출발지와 함께 적용)', () => {
  const d = shipData(
    sp('마이애미(미국)', ['caribbean'], 'A', [{ date: '2027-01-05' }, { date: '2027-03-02' }]),
    sp('마이애미(미국)', ['caribbean'], 'B', [{ date: '2027-02-09' }]),
    sp('시애틀(미국)', ['alaska'], 'C', [{ date: '2027-01-20' }]),
    sp('마이애미(미국)', ['caribbean'], undefined, [{ date: '2027-03-15', shipKey: 'D' }, { date: '2027-04-01', shipKey: 'E' }]),
  );
  const ships = (sel) => [...shipsForSelection([d], sel)].sort();
  assert.deepEqual(ships({ months: ['2027-01'] }), ['A', 'C']);
  assert.deepEqual(ships({ months: ['2027-02', '2027-03'] }), ['A', 'B', 'D']);
  assert.deepEqual(ships({ months: ['2027-03'], region: 'caribbean', embarks: ['마이애미'] }), ['A', 'D']);
  assert.deepEqual(ships({ months: ['2027-01'], region: 'alaska' }), ['C']);
  assert.deepEqual(ships({ months: ['2027-05'] }), []);
  assert.equal(shipsForSelection([d], { months: [], region: '', embarks: [] }), null);
});

test('선박: 박수 조건도 적용한다(1~7박 / 8~10박 ...)', () => {
  const nightsRow = (shipKey, nights) => ({ id: shipKey + nights, embark: '밴쿠버(캐나다)', regions: ['alaska'], shipKey, nights, departures: [{ date: '2027-05-08' }] });
  const d = shipData(nightsRow('A', 7), nightsRow('B', 10), nightsRow('C', 14));
  const ships = (sel) => [...shipsForSelection([d], { region: 'alaska', ...sel })].sort();
  assert.deepEqual(ships({ nights: 'N1_7' }), ['A']);
  assert.deepEqual(ships({ nights: 'N8_10' }), ['B']);
  assert.deepEqual(ships({ nights: 'N14_PLUS' }), ['C']);
  assert.deepEqual(ships({ nights: '' }), ['A', 'B', 'C']);
  assert.deepEqual([...shipsForSelection([d], { nights: 'N1_7' })], ['A']);
  assert.equal(shipsForSelection([d], { nights: '' }), null);
});
