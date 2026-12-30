import test from 'node:test';
import assert from 'node:assert/strict';
import * as core from '../src/curation.js';
import { SEASONS } from '../public/curation-content.js';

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
  assert.deepEqual(core.regionOptions(results, { months: ['2027-07'] }, regions).map((x) => [x.key, x.count]), [['alaska', 2], ['northern-europe', 1], ['arctic', 1]]);
  assert.deepEqual(core.nightsOptions(results, { months: ['2027-07'], regions: ['alaska'] }, buckets).map((x) => x.count), [1, 1, 0, 0]);
  assert.deepEqual(core.brandSummaries(results, { months: ['2027-07', '2027-08'] }), {
    hal: { count: 2, minPrice: 900, currency: 'USD' },
    sbn: { count: 1, minPrice: 5000, currency: 'USD' },
    pg: { count: 1, minPrice: null, currency: 'AUD' },
  });
  assert.equal(core.maxNights(results, 'sbn'), 10);
});

test('테마의 추천 기간은 박수 범위로 거르고, 지역별 예외 기간을 따로 적용한다', () => {
  const list = [
    r('hal', 'a7', 7, ['alaska'], ['2027-07-01']), r('hal', 'a14', 14, ['alaska'], ['2027-07-01']),
    r('hal', 's14', 14, ['asia'], ['2027-07-01']), r('hal', 's5', 5, ['asia'], ['2027-07-01']),
  ];
  const span = { min: 7, max: 7, except: { asia: { min: 7, max: Infinity } } };
  const ids = (sel) => core.matching(list, { span, ...sel }).map((x) => x.id);
  assert.deepEqual(ids({ regions: ['alaska'] }), ['a7']);
  assert.deepEqual(ids({ regions: ['alaska', 'asia'] }), ['a7', 's14']);
  assert.deepEqual(ids({}), ['a7', 's14']);
  const defs = [{ key: 'alaska', ko: '알래스카' }, { key: 'asia', ko: '아시아' }];
  assert.deepEqual(core.regionOptions(list, { span }, defs).map((x) => x.count), [1, 1]);
  assert.equal(core.brandSummaries(list, { span, regions: ['asia'] }).hal.count, 1);
});

test('계절은 출발 날짜로 나눈다: 봄은 4월 마지막 주부터 6월 마지막 주까지, 네 계절이 한 해를 빠짐없이 한 번씩 덮는다', () => {
  const at = (date) => SEASONS.filter((x) => core.matching([r('hal', 'x', 7, ['alaska'], [date])], { ranges: [x.range] }).length).map((x) => x.key);
  assert.deepEqual(at('2027-04-21'), ['winter']);
  assert.deepEqual(at('2027-04-22'), ['spring']);
  assert.deepEqual(at('2028-06-30'), ['spring']);
  assert.deepEqual(at('2027-07-01'), ['summer']);
  assert.deepEqual(at('2027-09-14'), ['summer'], '여름은 9월 둘째 주까지');
  assert.deepEqual(at('2027-09-15'), ['autumn']);
  for (let d = new Date('2028-01-01'); d < new Date('2029-01-01'); d.setUTCDate(d.getUTCDate() + 1)) {
    const day = d.toISOString().slice(0, 10);
    assert.equal(at(day).length, 1, day);
  }
});
