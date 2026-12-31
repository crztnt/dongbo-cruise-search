import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PACKAGE_GROUP, packageConditions, stillFits } from '../public/packages.js';
import { REGIONS } from '../src/conditions.js';

const css = fs.readFileSync(new URL('../public/styles.css', import.meta.url), 'utf8');
const months = ['2026-12', '2027-01', '2027-06', '2028-01'];
const pick = (label) => PACKAGE_GROUP.items.find((p) => p.label === label);

test('2027 추천 패키지: 알래스카·북유럽·타히티·국내출발 순서로 보여 준다', () => {
  assert.equal(PACKAGE_GROUP.label, '2027 추천 패키지');
  assert.deepEqual(PACKAGE_GROUP.items.map((p) => p.label), ['알래스카', '북유럽', '타히티', '국내출발']);
  for (const p of PACKAGE_GROUP.items) if (p.region) assert.ok(REGIONS.some((r) => r.key === p.region), p.region);
});

test('2027 추천 패키지: 고르면 2027년 출발과 그 지역(국내출발은 한국 출발지)을 조건으로 채운다', () => {
  assert.deepEqual(packageConditions(pick('알래스카'), months), { region: 'alaska', months: ['2027-01', '2027-06'], embarks: [] });
  const korea = packageConditions(pick('국내출발'), months);
  assert.equal(korea.region, '');
  assert.ok(korea.embarks.includes('부산'));
  assert.deepEqual(packageConditions(null, months), { region: '', months: [], embarks: [] });
});

test('2027 추천 패키지: 2027년 안에서 달을 줄이면 선택이 남고, 지역이나 해를 바꾸면 풀린다', () => {
  const now = { region: 'alaska', months: ['2027-06'], embarks: [] };
  assert.ok(stillFits(pick('알래스카'), now));
  assert.ok(!stillFits(pick('알래스카'), { ...now, region: 'asia' }));
  assert.ok(!stillFits(pick('알래스카'), { ...now, months: [] }));
  assert.ok(!stillFits(pick('알래스카'), { ...now, months: ['2027-06', '2028-01'] }));
  assert.ok(stillFits(pick('국내출발'), { region: '', months: ['2027-06'], embarks: ['부산'] }));
  assert.ok(!stillFits(pick('국내출발'), { region: '', months: ['2027-06'], embarks: [] }));
  assert.ok(!stillFits(pick('국내출발'), { region: '', months: ['2027-06'], embarks: ['부산', '도쿄'] }));
});

test('2027 추천 패키지: 등급들과 다른 색·아이콘을 쓰고 흰 글자가 읽힌다', () => {
  const rule = (k) => new RegExp(`\\.tier\\[data-tier="${k}"\\]\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? '';
  const mine = rule(PACKAGE_GROUP.key);
  const base = /--tier:\s*(#[0-9a-f]{6})/.exec(mine)[1];
  const emblem = /--emblem:\s*(url\([^;]*\));/.exec(mine)[1];
  for (const k of ['premium', 'luxury', 'ultra']) { assert.ok(!rule(k).includes(base)); assert.ok(!rule(k).includes(emblem)); }
  const c = [1, 3, 5].map((i) => parseInt(base.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  assert.ok(1.05 / (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2] + 0.05) >= 4.5);
});
