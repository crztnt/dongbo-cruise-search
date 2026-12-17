import test from 'node:test';
import assert from 'node:assert/strict';
import { MAX_PAGES as CARNIVAL_PAGES } from '../src/adapters/carnival.js';
import { MAX_PAGES as PONANT_PAGES } from '../src/adapters/ponant.js';

// 홀랜드아메리카는 성수기(2027-05·07, 2028-05~08)에 월 100건을 넘겨 5쪽(100건)에서 잘렸다.
test('홀랜드·씨번 조회: 월 200건 넘는 달까지 모두 읽는다(20건씩 20쪽)', () => {
  assert.ok(CARNIVAL_PAGES * 20 >= 400);
});

test('포낭·폴고갱 조회: 한 달 최대 144건까지 읽는다(12건씩 12쪽)', () => {
  assert.ok(PONANT_PAGES * 12 >= 144);
});
