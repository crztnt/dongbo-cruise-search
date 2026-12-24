import test from 'node:test';
import assert from 'node:assert/strict';
import { splitEurope } from '../src/europe-split.js';
import { collectBrand } from '../src/collect.js';

const BOTH = ['mediterranean', 'northern-europe'];
const split = (embark, disembark, regions = BOTH) => splitEurope({ embark, disembark, regions }).regions;

test('지중해 항구 출항은 지중해만 남긴다', () => {
  for (const e of ['바르셀로나(스페인)', '치비타베키아(로마), 이탈리아', '트리에스테(베네치아), 이탈리아', '피레우스(아테네), 그리스', '이스탄불, 튀르키예']) {
    assert.deepEqual(split(e, '로테르담(네덜란드)'), ['mediterranean'], e);
  }
});

test('북·서유럽 항구 출항은 북유럽만 남긴다(리스본 포함)', () => {
  for (const e of ['로테르담(네덜란드)', '도버(런던), 영국', '암스테르담(네덜란드)', '레이캬비크, 아이슬란드', '리스본, 포르투갈']) {
    assert.deepEqual(split(e, '바르셀로나(스페인)'), ['northern-europe'], e);
  }
});

test('유럽 밖 출항(대서양 횡단)은 도착 항구로 나눈다', () => {
  assert.deepEqual(split('포트로더데일, 플로리다(미국)', '치비타베키아(로마), 이탈리아'), ['mediterranean']);
  assert.deepEqual(split('마이애미, 플로리다', '암스테르담(네덜란드)'), ['northern-europe']);
});

test('출항·도착 모두 유럽이 아니면 판단하지 않고 둘 다 둔다', () => {
  assert.deepEqual(split('뉴욕, 뉴욕(미국)', '뉴욕, 뉴욕(미국)'), BOTH);
});

test('한쪽 태그만 있거나 유럽이 아니면 건드리지 않고, 다른 지역 태그는 보존한다', () => {
  assert.deepEqual(split('로테르담(네덜란드)', null, ['mediterranean']), ['mediterranean']);
  assert.deepEqual(split('바르셀로나(스페인)', null, [...BOTH, 'atlantic']), ['mediterranean', 'atlantic']);
  assert.equal(splitEurope({ embark: '바르셀로나' }).regions, undefined);
});

test('수집 결과에도 분리 규칙이 적용된다', async () => {
  const item = { brand: 'hal', id: 'X', name: 'X', embark: 'Barcelona, Spain', disembark: 'Barcelona, Spain', departures: [{ date: '2027-07-01' }] };
  const adapter = { brand: 'hal', search: async () => Object.assign([{ ...item }], { truncated: false }) };
  const data = await collectBrand({ adapter, months: ['2027-07'], regionKeys: BOTH, now: '2026-12-24T00:00:00Z' });
  assert.deepEqual(data.months['2027-07'].results[0].regions, ['mediterranean']);
});
