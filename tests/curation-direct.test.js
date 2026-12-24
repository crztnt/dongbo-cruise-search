import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { JSDOM } from 'jsdom';

const read = (f) => fs.readFileSync(new URL(`../public/${f}`, import.meta.url), 'utf8');

test('큐레이션 화면 아래의 "검색 조건 직접 설정하기"는 조건 검색 화면을 연다', () => {
  const { document } = new JSDOM(read('index.html')).window;
  const button = document.querySelector('#curation > #curation-body ~ #direct-search');
  assert.equal(button?.textContent, '검색 조건 직접 설정하기');
  assert.equal(button.type, 'button');
  assert.match(read('app.js'), /\$\('#direct-search'\)\.addEventListener\('click', openSearch\)/);
});
