import test from 'node:test';
import assert from 'node:assert/strict';
import * as core from '../src/curation.js';

const now = new Date('2026-12-24T00:00:00Z');
const available = ['2026-12', '2027-01', '2027-07', '2027-08', '2028-07'];
const parse = (t) => core.parseMonths(t, { now, available });

test('월 입력을 여러 형식으로 읽는다', () => {
  for (const t of ['2027년 7월', '2027.07', '2027-7', '202707', '7월', '7', '내년 7월', '27년 7월']) {
    assert.deepEqual(parse(t).months, ['2027-07'], t);
  }
  assert.deepEqual(parse('2027년 7월, 8월').months, ['2027-07', '2027-08']);
  assert.deepEqual(parse('7월 8월').months, ['2027-07', '2027-08']);
  assert.deepEqual(parse('12월').months, ['2026-12']);
  assert.deepEqual(parse('2028년 7월').months, ['2028-07']);
});

test('읽지 못하는 입력과 수집 범위 밖의 달을 알려 준다', () => {
  assert.deepEqual(parse('여름쯤'), { months: [], invalid: ['여름쯤'], outOfRange: [] });
  assert.deepEqual(parse('13월').invalid, ['13월']);
  assert.deepEqual(parse('2030년 1월'), { months: [], invalid: [], outOfRange: ['2030-01'] });
  assert.deepEqual(parse(''), { months: [], invalid: [], outOfRange: [] });
});

const r = (brand, id, nights, regions, dates, price = 1000, currency = 'USD') =>
  ({ brand, id, nights, regions, currency, departures: dates.map((date) => ({ date, price })) });
const results = [
  r('hal', 'a', 7, ['alaska'], ['2027-07-01', '2027-08-01'], 900),
  r('hal', 'b', 14, ['northern-europe'], ['2027-07-10'], 2000),
  r('sbn', 'c', 10, ['alaska', 'arctic'], ['2027-07-05'], 5000),
  r('pg', 'd', 7, ['south-pacific'], ['2027-08-05'], null, 'AUD'),
];
const regions = [{ key: 'alaska', ko: '알래스카' }, { key: 'northern-europe', ko: '북유럽' }, { key: 'arctic', ko: '북극' }, { key: 'south-pacific', ko: '남태평양' }];
const buckets = [{ key: 'N1_7', ko: '1~7박' }, { key: 'N8_10', ko: '8~10박' }, { key: 'N11_13', ko: '11~13박' }, { key: 'N14_PLUS', ko: '14박 이상' }];

test('조건에 맞는 일정만 남기고 출발일도 그 달로 좁힌다. 지역은 하나라도 맞으면 된다', () => {
  const out = core.matching(results, { months: ['2027-07'], regions: ['alaska', 'northern-europe'] });
  assert.deepEqual(out.map((x) => x.id), ['a', 'b', 'c']);
  assert.deepEqual(out[0].departures.map((d) => d.date), ['2027-07-01']);
  assert.deepEqual(core.matching(results, { months: ['2027-07'], nights: 'N8_10' }).map((x) => x.id), ['c']);
  assert.deepEqual(core.matching(results, { months: ['2027-07'], brands: ['sbn'] }).map((x) => x.id), ['c']);
});

test('지역·기간·선사별 건수와 최저 요금을 계산한다', () => {
  assert.deepEqual(core.regionOptions(results, ['2027-07'], regions).map((x) => [x.key, x.count]), [['alaska', 2], ['northern-europe', 1], ['arctic', 1]]);
  assert.deepEqual(core.nightsOptions(results, { months: ['2027-07'], regions: ['alaska'] }, buckets).map((x) => x.count), [1, 1, 0, 0]);
  assert.deepEqual(core.brandSummaries(results, { months: ['2027-07', '2027-08'] }), {
    hal: { count: 2, minPrice: 900, currency: 'USD' },
    sbn: { count: 1, minPrice: 5000, currency: 'USD' },
    pg: { count: 1, minPrice: null, currency: 'AUD' },
  });
  assert.equal(core.maxNights(results, 'sbn'), 10);
});
