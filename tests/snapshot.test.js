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
