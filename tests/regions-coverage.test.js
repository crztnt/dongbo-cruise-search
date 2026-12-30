import test from 'node:test';
import assert from 'node:assert/strict';
import { REGIONS } from '../src/conditions.js';
import { CARNIVAL } from '../src/adapters/carnival.js';
import { PONANT_REGION_CODES, buildPonantRequest } from '../src/adapters/ponant.js';
import { supportedRegionKeys } from '../src/region-support.js';
import { DERIVED_REGIONS } from '../src/us-west.js';

const keys = REGIONS.map((r) => r.key);
const q = (region) => ({ months: [], region, nights: null, ship: null });

test('지역: 각 선사의 고유 지역(북극·대서양·아프리카/중동·캐나다·파나마·세계일주)이 공통 지역에 들어 있다', () => {
  for (const k of ['arctic', 'atlantic', 'africa-mideast', 'canada-new-england', 'panama-canal', 'world-special']) {
    assert.ok(keys.includes(k), k);
  }
  assert.equal(new Set(keys).size, keys.length, '중복 키 없음');
});

test('지역: 선사별 매핑의 키는 모두 정의된 지역이다(오타 방지)', () => {
  for (const id of ['hal', 'sbn']) for (const k of Object.keys(CARNIVAL[id].regions)) assert.ok(keys.includes(k), `${id}:${k}`);
  for (const k of Object.keys(PONANT_REGION_CODES)) assert.ok(keys.includes(k), `ponant:${k}`);
});

test('지역: 정의된 모든 지역을 최소 한 선사가 지원한다(빈 선택지 없음)', () => {
  const supported = new Set([...Object.keys(CARNIVAL.hal.regions), ...Object.keys(CARNIVAL.sbn.regions), ...Object.keys(PONANT_REGION_CODES), ...DERIVED_REGIONS]);
  for (const k of keys) assert.ok(supported.has(k), k);
});

test('지역: 선사가 지원하지 않는 지역은 조회하지 않는다(필터 없이 전체가 잡히는 사고 방지)', () => {
  assert.deepEqual(supportedRegionKeys('hal').includes('arctic'), false);
  assert.ok(supportedRegionKeys('hal').includes('canada-new-england'));
  assert.ok(supportedRegionKeys('ponant').includes('arctic'));
  assert.ok(supportedRegionKeys('pg').includes('south-pacific'));
});

test('포낭: 새 지역이 포낭 사이트의 destination 코드로 전달된다', () => {
  assert.deepEqual(buildPonantRequest('ponant', q('arctic')).filters['pred-facet-destination'], ['ARCTIQUE']);
  assert.deepEqual(buildPonantRequest('ponant', q('africa-mideast')).filters['pred-facet-destination'].sort(), ['AFRIQUE_AUSTRALE', 'MAGHREB_MO', 'OCEAN_INDIEN']);
  assert.deepEqual(buildPonantRequest('ponant', q('atlantic')).filters['pred-facet-destination'].sort(), ['ILES_ATLANTIQUE', 'RIVAGES_ATLANTIQUES', 'TRANSAT']);
});

test('홀랜드·씨번: 기타에 묶여 있던 고유 지역이 각자 코드로 전달된다', () => {
  assert.deepEqual(CARNIVAL.hal.regions['canada-new-england'], ['N']);
  assert.deepEqual(CARNIVAL.hal.regions['world-special'], ['W']);
  assert.deepEqual(CARNIVAL.sbn.regions.arctic.sort(), ['ER', 'Y']);
  assert.deepEqual(CARNIVAL.sbn.regions.atlantic, ['ET']);
  assert.deepEqual(CARNIVAL.sbn.regions['africa-mideast'], ['I']);
});

test('씨번 탐험(Expedition) 항해는 "탐험 항해" 지역으로 따로 조회된다', () => {
  assert.ok(REGIONS.some((r) => r.key === 'expedition' && r.ko === '탐험 항해'));
  assert.deepEqual(CARNIVAL.sbn.regions.expedition, ['D']);
  assert.ok(!(CARNIVAL.sbn.regions.other ?? []).includes('D'), '기타에 중복으로 남기지 않는다');
});
