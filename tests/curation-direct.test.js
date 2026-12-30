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
  assert.match(read('curation.js'), /다른 선사로 찾아볼까요\?', \(\) => onSearch\(\{ without: \['brands'\] \}\)/);
  assert.match(read('curation.js'), /다른 지역 직접 조회하기', \(\) => onSearch\(\{ without: \['regions'\] \}\)/);
  assert.match(read('app.js'), /조건은 이 화면에서 고를 수 없습니다/);
  assert.match(read('app.js'), /\$\('#direct-search'\)\.addEventListener\('click', openSearch\)/);
});
