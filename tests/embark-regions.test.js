import test from 'node:test';
import assert from 'node:assert/strict';
import { embarkRegion, groupEmbarks, REGION_LABELS } from '../src/embark-regions.js';

test('embarkRegion: 도시를 대륙·구역으로 분류한다', () => {
  assert.equal(embarkRegion('마이애미'), '북미');
  assert.equal(embarkRegion('포트로더데일'), '북미');
  assert.equal(embarkRegion('주노'), '알래스카');
  assert.equal(embarkRegion('나소'), '카리브해·중미');
  assert.equal(embarkRegion('부에노스아이레스'), '남미');
  assert.equal(embarkRegion('바르셀로나'), '지중해(유럽)');
  assert.equal(embarkRegion('사우샘프턴'), '북·서유럽');
  assert.equal(embarkRegion('도쿄'), '아시아');
  assert.equal(embarkRegion('시드니'), '오세아니아·남태평양');
  assert.equal(embarkRegion('케이프타운'), '중동·아프리카');
});

test('embarkRegion: 헷갈리기 쉬운 도시(이름은 유럽·미국 같지만 다른 대륙)를 바로잡는다', () => {
  assert.equal(embarkRegion('산안토니오'), '남미', '칠레의 산안토니오');
  assert.equal(embarkRegion('리처즈 베이'), '중동·아프리카');
  assert.equal(embarkRegion('베노아'), '아시아', '발리');
  assert.equal(embarkRegion('Greenwich'), '북·서유럽');
  assert.equal(embarkRegion('Walvis Bay'), '중동·아프리카');
});

test('embarkRegion: 목록에 없는 도시는 기타', () => {
  assert.equal(embarkRegion('없는도시'), '기타');
});

test('groupEmbarks: 구역 순서대로 묶고, 각 구역 안은 가나다순, 비어 있는 구역은 빼며, 기타는 맨 끝', () => {
  const groups = groupEmbarks(['시드니', '마이애미', '뉴욕', '없는도시', '도쿄', '고베']);
  assert.deepEqual(groups.map((g) => g.label), ['북미', '아시아', '오세아니아·남태평양', '기타']);
  assert.deepEqual(groups[0].cities, ['뉴욕', '마이애미']);
  assert.deepEqual(groups[1].cities, ['고베', '도쿄']);
  assert.deepEqual(groups.at(-1).cities, ['없는도시']);
});

test('groupEmbarks: 도시가 하나도 구역에서 빠지거나 중복되지 않는다', () => {
  const input = ['마이애미', '니스', '도쿄', '없는도시', '런던'];
  const out = groupEmbarks(input).flatMap((g) => g.cities);
  assert.deepEqual([...out].sort(), [...input].sort());
});

test('REGION_LABELS: 같은 이름의 구역이 두 번 나오지 않는다', () => {
  assert.equal(new Set(REGION_LABELS).size, REGION_LABELS.length);
});
