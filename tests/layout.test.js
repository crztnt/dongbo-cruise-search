import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { JSDOM } from 'jsdom';

const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const css = fs.readFileSync(new URL('../public/styles.css', import.meta.url), 'utf8');
const doc = new JSDOM(html).window.document;

test('조회 조건 폼은 왼쪽 패널(.sidebar)에 있다', () => {
  const side = doc.querySelector('.layout > aside.sidebar');
  assert.ok(side, '.layout 안에 aside.sidebar 가 있어야 한다');
  assert.ok(side.querySelector('#search-form'));
  assert.equal(side.querySelector('#results'), null, '결과는 왼쪽 패널 밖');
});

test('메시지와 결과는 가운데 영역(.content)에 있고 패널 다음에 온다', () => {
  const layout = doc.querySelector('.layout');
  const kids = [...layout.children].map((c) => c.className);
  assert.deepEqual(kids, ['sidebar', 'content']);
  const content = layout.querySelector('.content');
  assert.ok(content.querySelector('#results'));
  assert.ok(content.querySelector('#message'));
});

test('넓은 화면(900px 이상)에서는 2열 그리드, 좁은 화면에서는 위아래로 쌓인다', () => {
  assert.match(css, /@media \(min-width:900px\)[\s\S]*?\.layout\s*\{[^}]*grid-template-columns/);
  const base = css.slice(0, css.indexOf('@media'));
  assert.doesNotMatch(base, /\.layout\s*\{[^}]*grid-template-columns/, '기본(좁은 화면)에는 열 분할이 없어야 한다');
});

test('왼쪽 패널 안의 선택 항목은 한 줄에 하나씩 쌓는다(넓은 화면에서도 4열로 나누지 않는다)', () => {
  const wide = css.slice(css.indexOf('@media (min-width:900px)'));
  assert.doesNotMatch(wide.slice(0, wide.indexOf('}\n') + 2), /\.row\s*\{[^}]*repeat\(4/);
});

test('결과 영역(.content) 안에 초기화 버튼이 있고 처음에는 숨겨져 있다', () => {
  const bar = doc.querySelector('.content #result-bar');
  assert.ok(bar, '#result-bar');
  assert.ok(bar.hidden);
  const btn = bar.querySelector('button#reset');
  assert.equal(btn.type, 'button');
  assert.match(btn.textContent, /초기화/);
});
