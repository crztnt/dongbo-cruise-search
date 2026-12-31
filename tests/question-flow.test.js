import test from 'node:test';
import assert from 'node:assert/strict';
import { QUESTIONS, nextQuestion, worth } from '../public/question-flow.js';

const none = { path: null, theme: false, time: false, regions: false, nights: false, brand: false };
/** 답을 하나씩 채우며 끝까지 물었을 때의 질문 순서 */
function walk(start, choice) {
  const a = { ...none, ...start };
  const order = [];
  for (let q = nextQuestion(a); q; q = nextQuestion(a)) {
    assert.ok(order.length < QUESTIONS.length, `같은 질문을 되풀이한다: ${order}`);
    order.push(q);
    if (q === 'decided') a.path = choice;
    else if (q === 'month' || q === 'season') a.time = true;
    else a[q] = true;
  }
  return order;
}

test('여행 일정이 정해졌으면 달부터, 아니면 테마와 계절부터 묻는다', () => {
  assert.deepEqual(walk({}, 'month'), ['decided', 'month', 'regions', 'nights', 'brand']);
  assert.deepEqual(walk({}, 'theme'), ['decided', 'theme', 'season', 'regions', 'nights'], '테마가 선사를 추천하므로 선사는 묻지 않는다');
});

test('이미 답한 질문은 어느 갈래에서도 건너뛴다', () => {
  assert.deepEqual(walk({ regions: true }, 'month'), ['decided', 'month', 'nights', 'brand']);
  assert.deepEqual(walk({ regions: true, nights: true }, 'theme'), ['decided', 'theme', 'season']);
  assert.deepEqual(walk({ time: true }), ['regions', 'nights', 'brand']);
  assert.deepEqual(walk({ theme: true, brand: true }), ['season', 'regions', 'nights']);
  assert.deepEqual(walk({ path: 'theme', time: true }), ['theme', 'regions', 'nights'], '테마를 정할 수 없는 말은 테마부터');
  assert.deepEqual(walk({ path: 'season', regions: true }), ['season', 'nights', 'brand']);
  assert.deepEqual(walk({ time: true, regions: true, nights: true, brand: true }), []);
});

test('답이 어떤 조합이어도 필요한 기준이 모두 채워지고 같은 질문을 두 번 하지 않는다', () => {
  const keys = ['theme', 'time', 'regions', 'nights', 'brand'];
  for (let n = 0; n < 32; n += 1) for (const choice of ['month', 'theme']) {
    const start = Object.fromEntries(keys.map((k, i) => [k, Boolean(n & (1 << i))]));
    const order = walk(start, choice);
    assert.equal(new Set(order).size, order.length);
    for (const k of ['regions', 'nights']) assert.equal(order.includes(k), !start[k]);
    assert.equal(order.some((q) => q === 'month' || q === 'season'), !start.time);
  }
});

test('다음 질문은 정해진 순서가 아니라 남은 상품이 고르게 나뉘는 것으로 고른다', () => {
  assert.equal(worth([5, 0, 5]), 1);
  assert.equal(worth([9]), 0);
  assert.ok(worth(Array(18).fill(1).with(0, 40)) < worth([10, 12, 9, 8]), '보기가 많다고 먼저 묻지 않는다');
  const a = { ...none, path: 'theme', theme: true };
  assert.equal(nextQuestion(a, { season: [10, 10, 10, 10], regions: [40, 1], nights: [30, 10] }), 'season');
  assert.equal(nextQuestion(a, { season: [40, 1], regions: [10, 10, 10, 10], nights: [30, 10] }), 'regions');
  assert.equal(nextQuestion(a, { season: [40, 1], regions: [41], nights: [20, 20] }), 'nights');
  assert.equal(nextQuestion({ ...a, path: 'season', theme: false }, { season: [41], regions: [20, 20] }), 'season', '언제가 좋은지 물은 고객에게는 시기부터');
  assert.equal(nextQuestion({ ...none, time: true, focus: 'regions' }, { regions: [40, 1], nights: [20, 20] }), 'regions', '어느 지역이 좋은지 물은 고객에게는 지역부터');
  assert.equal(nextQuestion({ ...none, path: 'month' }, { regions: [20, 20] }), 'month', '일정이 정해진 고객에게는 달부터');
});
