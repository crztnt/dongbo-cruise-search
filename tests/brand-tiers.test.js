import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { MSC, groupBrandsByTier } from '../public/brand-tiers.js';

const brands = [
  { id: 'hal', label: '홀랜드아메리카라인' },
  { id: 'sbn', label: '씨번' },
  { id: 'ponant', label: '포낭' },
  { id: 'pg', label: '폴고갱크루즈' },
];

test('선사 카테고리: 프리미엄=홀랜드아메리카, 럭셔리=포낭·폴고갱, 울트라럭셔리=씨번 (이 순서로)', () => {
  const g = groupBrandsByTier(brands);
  assert.deepEqual(g.map((x) => x.label), ['프리미엄', '럭셔리', '울트라럭셔리']);
  assert.deepEqual(g[0].brands.map((b) => b.id), ['hal']);
  assert.deepEqual(g[1].brands.map((b) => b.id), ['ponant', 'pg']);
  assert.deepEqual(g[2].brands.map((b) => b.id), ['sbn']);
});

test('선사 카테고리: 해당 선사가 없는 카테고리는 숨기고, 입력 순서가 달라도 카테고리 안 순서는 정해진 대로', () => {
  const g = groupBrandsByTier([brands[3], brands[2]]);
  assert.deepEqual(g.map((x) => x.label), ['럭셔리']);
  assert.deepEqual(g[0].brands.map((b) => b.id), ['ponant', 'pg']);
});

test('선사 카테고리: 분류에 없는 새 선사는 기타 카테고리로 맨 끝에 보여 사라지지 않는다', () => {
  const g = groupBrandsByTier([...brands, { id: 'new', label: '신규' }]);
  assert.equal(g.at(-1).label, '기타');
  assert.deepEqual(g.at(-1).brands.map((b) => b.id), ['new']);
  assert.equal(g.flatMap((x) => x.brands).length, 5);
});

test('선사 카테고리: 화면 색을 정하는 key(premium/luxury/ultra)를 함께 돌려준다', () => {
  const g = groupBrandsByTier(brands);
  assert.deepEqual(g.map((x) => x.key), ['premium', 'luxury', 'ultra']);
  assert.equal(groupBrandsByTier([...brands, { id: 'new', label: '신규' }]).at(-1).key, 'other');
});

import { tierKeyOf } from '../public/brand-tiers.js';

test('tierKeyOf: 선사 id 로 등급 키를 돌려주고, 분류에 없으면 null', () => {
  assert.equal(tierKeyOf('hal'), 'premium');
  assert.equal(tierKeyOf('ponant'), 'luxury');
  assert.equal(tierKeyOf('pg'), 'luxury');
  assert.equal(tierKeyOf('sbn'), 'ultra');
  assert.equal(tierKeyOf('nope'), null);
});

test('선사 카테고리: 컨템포러리(MSC)가 맨 위에 있고 색과 문장이 있다', () => {
  const g = groupBrandsByTier([...brands, MSC]);
  assert.deepEqual([g[0].label, g[0].key, g[0].brands.map((b) => b.label)], ['컨템포러리', 'contemporary', ['MSC크루즈']]);
  const css = fs.readFileSync(new URL('../public/styles.css', import.meta.url), 'utf8');
  assert.match(css, /\.tier\[data-tier="contemporary"\] \{ --tier:#[0-9a-f]{6}; --tier-soft:#[0-9a-f]{6}; --emblem:url/);
});
