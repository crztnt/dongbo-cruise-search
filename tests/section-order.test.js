import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { JSDOM } from 'jsdom';
import { orderSections } from '../public/section-order.js';

const build = (spec) => {
  const doc = new JSDOM('<!doctype html><body><div id="r"></div></body>').window.document;
  const r = doc.getElementById('r');
  for (const [name, empty] of spec) {
    const s = doc.createElement('section');
    s.className = 'brand';
    s.dataset.name = name;
    if (empty) s.dataset.empty = '1';
    r.appendChild(s);
  }
  return r;
};
const names = (r) => [...r.children].map((s) => s.dataset.name);

test('결과가 있는(또는 조회 중인) 선사가 위, 결과가 없는 선사는 아래로 가고 각 묶음 안의 순서는 유지된다', () => {
  const r = build([['hal', true], ['sbn', false], ['ponant', true], ['pg', false]]);
  orderSections(r);
  assert.deepEqual(names(r), ['sbn', 'pg', 'hal', 'ponant']);
});

test('모두 결과가 있거나 모두 없으면 순서를 바꾸지 않는다', () => {
  const a = build([['hal', false], ['sbn', false]]); orderSections(a); assert.deepEqual(names(a), ['hal', 'sbn']);
  const b = build([['hal', true], ['sbn', true]]); orderSections(b); assert.deepEqual(names(b), ['hal', 'sbn']);
});

test('앱: 선사별 조회가 끝날 때마다 결과 없는 선사를 아래로 정렬한다', () => {
  const app = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  assert.match(app, /import \{ orderSections \} from '\.\/section-order\.js'/);
  assert.match(app, /dataset\.empty/);
  assert.match(app, /orderSections\(results\)/);
});
