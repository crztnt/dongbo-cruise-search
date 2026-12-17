import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { monthWindow } from '../public/months.js';

// 폴고갱은 2029년 12월 출발분까지 예약을 받는다(2026-12 기준 37개월 뒤). 수집 범위가 짧으면 뒤쪽 항차가 검색에서 빠진다.
const collect = fs.readFileSync(new URL('../scripts/collect.mjs', import.meta.url), 'utf8');
const collectMonths = Number(/arg\('months',\s*(\d+)\)/.exec(collect)[1]);

test('수집 범위: 2026-12 기준 2029-12 출발분(37개월 뒤)까지 포함한다', () => {
  assert.ok(collectMonths >= 38, `수집 개월 수 ${collectMonths}`);
});

test('수집 범위와 월 선택 창이 같은 길이다(선택할 수 있는 달은 모두 수집된다)', () => {
  assert.equal(monthWindow(new Date(2026, 11, 1)).length, collectMonths);
});

test('월 선택 창은 이번 달부터 시작한다', () => {
  const w = monthWindow(new Date(2026, 11, 17));
  assert.equal(w[0].value, '2026-12');
  assert.equal(w.at(-1).value, '2030-01');
});
