import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { appendPaged } from '../public/paging.js';

const doc = () => new JSDOM('<!doctype html><body><div id="c"></div></body>').window.document;

test('appendPaged: 첫 묶음만 그리고, "더 보기" 버튼이 나머지를 이어서 그린다', () => {
  const d = doc(); const c = d.getElementById('c');
  const items = Array.from({ length: 50 }, (_, i) => i);
  const frag = d.createDocumentFragment();
  appendPaged(frag, items, (n) => { const e = d.createElement('div'); e.className = 'item'; e.textContent = n; return e; }, { pageSize: 20, doc: d });
  c.appendChild(frag);
  assert.equal(c.querySelectorAll('.item').length, 20);
  const btn = c.querySelector('.load-more');
  assert.equal(btn.textContent, '더 보기', '남은 개수는 적지 않는다');
  btn.click();
  assert.equal(c.querySelectorAll('.item').length, 40);
  assert.equal(c.querySelector('.load-more').textContent, '더 보기');
  c.querySelector('.load-more').click();
  assert.equal(c.querySelectorAll('.item').length, 50);
  assert.equal(c.querySelector('.load-more'), null, '다 그리면 버튼이 사라진다');
  assert.deepEqual([...c.querySelectorAll('.item')].map((e) => e.textContent), items.map(String), '순서 유지');
});

test('appendPaged: 한 묶음 이하면 버튼을 만들지 않는다', () => {
  const d = doc(); const c = d.getElementById('c');
  appendPaged(c, [1, 2, 3], (n) => { const e = d.createElement('i'); e.textContent = n; return e; }, { pageSize: 20, doc: d });
  assert.equal(c.querySelectorAll('i').length, 3);
  assert.equal(c.querySelector('.load-more'), null);
});

test('요금·일정 접이식 막대: 아이콘으로 서로 구분된다(기본 접힘은 그대로)', async () => {
  const fs = await import('node:fs');
  const css = fs.readFileSync(new URL('../public/styles.css', import.meta.url), 'utf8');
  assert.match(css, /\.itin-toggle-label::before[^{]*\{[^}]*url\(/);
  assert.match(css, /\.dep-toggle-label::before[^{]*\{[^}]*url\(/);
  assert.match(css, /\.dep-box\s*\{[^}]*border:\s*1\.5px solid var\(--edge\)/);
});
