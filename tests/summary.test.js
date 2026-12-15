import test from 'node:test';
import assert from 'node:assert/strict';
import { selectionSummary } from '../public/summary.js';

test('선택 요약: 없으면 전체, 하나면 이름, 여러 개면 "이름 외 N개"', () => {
  assert.equal(selectionSummary([]), '전체');
  assert.equal(selectionSummary(['마이애미']), '마이애미');
  assert.equal(selectionSummary(['마이애미', '나소', '시애틀']), '마이애미 외 2개');
});
