import test from 'node:test';
import assert from 'node:assert/strict';
import { KOREA, koreaEmbarks, tagKorea, withKorea } from '../public/korea.js';
import { filterResults } from '../src/snapshot.js';

test('국내출발: 한국 항구에서 떠나는 일정만 이 지역에 든다', () => {
  const sail = (id, embark, regions) => ({ id, embark, regions, nights: 3, departures: [{ date: '2027-05-17' }] });
  const data = tagKorea({ months: { '2027-05': { results: [sail('a', '부산, 대한민국', ['asia']), sail('b', '도쿄, 일본', ['asia']), sail('c', '인천(대한민국)')] } } });
  tagKorea(data);
  const found = filterResults(data.months['2027-05'].results, { months: [], region: KOREA.key, nights: null, ship: null });
  assert.deepEqual(found.map((r) => [r.id, r.regions]), [['a', ['asia', 'korea']], ['c', ['korea']]]);
  assert.deepEqual(tagKorea({ months: ['2027-05'] }), { months: ['2027-05'] }, '다른 자료는 건드리지 않는다');
});

test('국내출발: 지역 맨 앞에 보이고, 한국에서 출발하지 않는 선사만 고르면 빠진다', () => {
  const brands = [{ id: 'hal', embarks: ['시애틀'] }, { id: 'ponant', embarks: ['부산', '니스'] }];
  const keys = (ids) => withKorea([{ key: 'asia' }], brands, ids).map((r) => r.key);
  assert.deepEqual(keys(['hal', 'ponant']), ['korea', 'asia']);
  assert.deepEqual(keys(['ponant']), ['korea', 'asia']);
  assert.deepEqual(keys(['hal']), ['asia']);
});

test('국내출발: 출발지에는 인천과 부산이 늘 나온다', () => {
  assert.deepEqual(koreaEmbarks(['부산']), [{ label: '국내출발', cities: ['인천', '부산'] }]);
  assert.deepEqual(koreaEmbarks(['부산', '제주'])[0].cities, ['인천', '부산', '제주']);
});
