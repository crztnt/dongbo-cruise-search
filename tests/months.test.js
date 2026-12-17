import test from 'node:test';
import assert from 'node:assert/strict';
import { monthWindow, groupByYear, monthSummary } from '../public/months.js';

test('monthWindow: 이번 달부터 38개월을 YYYY-MM 값과 한글 라벨로 만든다', () => {
  const list = monthWindow(new Date(2026, 11, 15)); // 2026-12-15
  assert.equal(list.length, 38);
  assert.deepEqual(list[0], { value: '2026-12', label: '2026년 12월', year: 2026, month: 12 });
  assert.deepEqual(list[1], { value: '2027-01', label: '2027년 1월', year: 2027, month: 1 });
  assert.equal(list.at(-1).value, '2030-01');
});

test('groupByYear: 연도별 12칸 달력으로 묶고, 범위 밖의 달은 null 로 비워 둔다', () => {
  const years = groupByYear(monthWindow(new Date(2026, 11, 15)));
  assert.deepEqual(years.map((y) => y.year), [2026, 2027, 2028, 2029, 2030]);
  assert.ok(years.every((y) => y.slots.length === 12));
  assert.equal(years[0].slots.filter(Boolean).length, 1, '2026년은 12월만');
  assert.equal(years[0].slots[11].value, '2026-12');
  assert.equal(years[0].slots[0], null);
  assert.equal(years[1].slots.filter(Boolean).length, 12);
  assert.equal(years[2].slots.filter(Boolean).length, 12);
  assert.equal(years[4].slots.filter(Boolean).length, 1, '2030년은 1월만');
  assert.equal(years[4].slots[11], null);
});

test('monthSummary: 선택이 없으면 전체, 하나면 그 달, 여럿이면 가장 이른 달 외 N개', () => {
  assert.equal(monthSummary([]), '전체');
  assert.equal(monthSummary(['2027-03']), '2027.03');
  assert.equal(monthSummary(['2027-05', '2027-03', '2028-01']), '2027.03 외 2개');
});
