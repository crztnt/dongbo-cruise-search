import test from 'node:test';
import assert from 'node:assert/strict';
import { tagUsWest } from '../src/us-west.js';
import { REGIONS } from '../src/conditions.js';

const r = (name, embark, disembark, regions) => ({ name, embark, disembark, regions });
const SD = '샌디에이고, 캘리포니아(미국)', VAN = '밴쿠버, 브리티시컬럼비아(캐나다)', SEA = '시애틀, 워싱턴(미국)';
const tags = (x) => tagUsWest(x).regions;

test('미서부 지역이 검색 조건에 있다', () => assert.equal(REGIONS.find((x) => x.key === 'us-west')?.ko, '미서부'));

test('멕시코 리비에라·바하·캘리포니아 연안 항차는 미서부가 되고 중남미·기타에서는 빠진다', () => {
  assert.deepEqual(tags(r('7-DAY MEXICAN RIVIERA', SD, SD, ['latin-america'])), ['us-west']);
  assert.deepEqual(tags(r('4-DAY PACIFIC COASTAL CRUISE', VAN, SD, ['other'])), ['us-west']);
  assert.deepEqual(tags(r('7-DAY WINE COUNTRY & PACIFIC NORTHWEST', SD, SD, ['other'])), ['us-west']);
  const cabo = '카보산루카스(멕시코)';
  assert.deepEqual(tags(r('Baja and the Sea of Cortez: In Search of the Great Whales', cabo, cabo, ['alaska'])), ['us-west']);
});

test('알래스카·하와이·파나마·장거리 남미, 서부 밖 항구의 항차는 그대로 둔다', () => {
  for (const x of [
    r('7-DAY ALASKA EXPLORER', SEA, SEA, ['alaska']),
    r('28-DAY MEXICO RIVIERA, PACIFIC COASTAL & CIRCLE HAWAII', SD, VAN, ['south-pacific']),
    r('16-DAY PANAMA CANAL', SD, '포트로더데일, 플로리다(미국)', ['panama-canal', 'latin-america']),
    r('21-DAY INCA COAST DISCOVERY SEGMENT', SD, '산안토니오(칠레)', ['latin-america']),
    r('Pacific Coast of Costa Rica', '푼타레나스(코스타리카)', '푼타레나스(코스타리카)', ['latin-america']),
  ]) assert.equal(tagUsWest(x), x, x.name);
});
