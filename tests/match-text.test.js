import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { JSDOM } from 'jsdom';
import { matchText } from '../public/summary.js';

const read = (f) => fs.readFileSync(new URL(`../public/${f}`, import.meta.url), 'utf8');

test('결과가 어떤 조건에 맞춘 것인지 적는다', () => {
  assert.equal(matchText(['가을', '알래스카', '1~7박']), '선택하신 조건(가을, 알래스카, 1~7박)에 맞는 일정입니다.');
  assert.equal(matchText(['가을', '', null]), '선택하신 조건(가을)에 맞는 일정입니다.');
  assert.equal(matchText([]), '');
  assert.equal(matchText(['북극'], false), '선택하신 조건(북극)에 맞는 일정이 없습니다. 조건을 줄여 다시 검색해 주세요.');
});

test('조건 검색 결과 위에 조건 문장을 두고, 조건을 고르지 않았으면 전체라고 적는다', () => {
  const { document } = new JSDOM(read('index.html')).window;
  assert.ok(document.querySelector('#result-bar #result-terms'));
  assert.match(read('app.js'), /matchText\(terms/);
  assert.match(read('app.js'), /조건을 고르지 않아 모든 일정을 보여 드립니다/);
});

test('고객에게 보이는 문구는 "원하는" 대신 "원하시는"으로 높여 적는다', () => {
  for (const f of ['app.js', 'ai-panel.js', 'curation.js', 'curation-content.js', 'index.html', 'reserve.html']) assert.doesNotMatch(read(f), /원하는/, f);
});
