import test from 'node:test';
import assert from 'node:assert/strict';
import { embarkPorts, relocalizeData } from '../src/options.js';

const data = (rows) => ({ months: { '2027-01': { results: rows.slice(0, 2).map((embark) => ({ embark })) }, '2027-02': { results: rows.slice(2).map((embark) => ({ embark })) } } });

test('embarkPorts: 도시 이름 기준으로 중복 없이 한글(가나다) 먼저, 영어(ABC) 나중 순으로 모은다', () => {
  assert.deepEqual(embarkPorts(data(['시드니(호주)', 'Barcelona, Spain', '시드니, 호주', '마이애미, 플로리다'])),
    ['마이애미', '시드니', 'Barcelona']);
});

test('embarkPorts: 비어 있거나 이상한 값은 건너뛴다', () => {
  assert.deepEqual(embarkPorts({ months: { a: { results: [{ embark: '' }, {}, { embark: 'A, X' }] } } }), ['A']);
  assert.deepEqual(embarkPorts(null), []);
});

test('relocalizeData: 사전에 새로 생긴 항구는 한글로 바꾸고 이미 한글인 값은 그대로 둔다', () => {
  const d = { months: { m: { results: [{ embark: 'Miami, Florida, US', disembark: '시드니(호주)' }] } } };
  relocalizeData(d);
  assert.equal(d.months.m.results[0].embark, '마이애미, 플로리다');
  assert.equal(d.months.m.results[0].disembark, '시드니(호주)');
});

test('relocalizeData: 사전에 없는 표기도 도시 단위로 한글로 바꾼다', () => {
  const d = { months: { m: { results: [{ embark: 'Barcelona (Spain)', disembark: 'Nowhereville (X)' }] } } };
  relocalizeData(d);
  assert.equal(d.months.m.results[0].embark, '바르셀로나');
  assert.equal(d.months.m.results[0].disembark, 'Nowhereville (X)');
});

import { regionKeysInData, shipsInData } from '../src/options.js';
import { regionsForBrands } from '../public/brand-options.js';

const sample = {
  months: {
    '2027-01': { ok: true, results: [{ regions: ['caribbean'], shipKey: 'A', departures: [{ date: '2027-01-02' }] }] },
    '2027-02': { ok: true, results: [{ regions: ['alaska', 'caribbean'], departures: [{ date: '2027-02-02', shipKey: 'B' }] }, { departures: [] }] },
  },
};

test('수집 데이터에 실제로 나온 지역 키만 모은다(중복 없이)', () => {
  assert.deepEqual(regionKeysInData(sample).sort(), ['alaska', 'caribbean']);
  assert.deepEqual(regionKeysInData({}), []);
});

test('선박 목록은 수집 데이터에 실제 운항 기록이 있는 선박만 남긴다(상품·출발일 어느 쪽 표기든)', () => {
  const ships = [{ name: 'A' }, { name: 'B' }, { name: 'C' }];
  assert.deepEqual(shipsInData(sample, ships).map((s) => s.name), ['A', 'B']);
});

test('선사를 고르면 그 선사들이 운항하는 지역만 목록에 남는다(고른 순서와 무관, 지역 정의 순서 유지)', () => {
  const regions = [{ key: 'alaska' }, { key: 'caribbean' }, { key: 'arctic' }];
  const brands = [{ id: 'hal', regions: ['alaska', 'caribbean'] }, { id: 'sbn', regions: ['arctic'] }, { id: 'pg' }];
  assert.deepEqual(regionsForBrands(regions, brands, ['hal']).map((r) => r.key), ['alaska', 'caribbean']);
  assert.deepEqual(regionsForBrands(regions, brands, ['sbn', 'hal']).map((r) => r.key), ['alaska', 'caribbean', 'arctic']);
  assert.deepEqual(regionsForBrands(regions, brands, []).map((r) => r.key), []);
  // 지역 정보가 없는 선사(예전 데이터)는 제한하지 않고 전부 보여 준다
  assert.deepEqual(regionsForBrands(regions, brands, ['pg']).map((r) => r.key), ['alaska', 'caribbean', 'arctic']);
});
