import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { JSDOM } from 'jsdom';
import * as core from '../src/curation.js';
import * as ai from '../src/ai-search.js';
import { mountCuration } from '../public/curation.js';
import { mountAiSearch } from '../public/ai-panel.js';

const item = (brand, id, nights, regions, date, price = 1000) =>
  ({ brand, id, name: id, ship: 'S', embark: '시애틀', disembark: '시애틀', nights, regions, currency: 'USD', url: 'https://example.com/' + id, departures: [{ date, price }] });
const DATA = {
  hal: [item('hal', 'a', 7, ['alaska'], '2027-07-01'), item('hal', 'b', 9, ['northern-europe'], '2027-08-02'), item('hal', 'june', 7, ['alaska'], '2027-06-10'), item('hal', 'x', 7, ['northern-europe'], '2027-06-12')],
  sbn: [item('sbn', 'c', 10, ['arctic'], '2027-08-10')],
  disney: [item('disney', 'd', 4, ['caribbean'], '2027-08-20'), item('disney', 'e', 7, ['alaska'], '2027-05-20')],
};
const options = {
  regions: [{ key: 'alaska', ko: '알래스카' }, { key: 'northern-europe', ko: '북유럽' }, { key: 'arctic', ko: '북극' }, { key: 'caribbean', ko: '카리브해' }],
  nights: [{ key: 'N1_7', ko: '1~7박' }, { key: 'N8_10', ko: '8~10박' }, { key: 'N14_PLUS', ko: '14박 이상' }],
  brands: [{ id: 'hal', label: '홀랜드', ships: [] }, { id: 'sbn', label: '씨번', ships: [] }, { id: 'disney', label: '디즈니크루즈라인', ships: [] }],
};

async function setup() {
  const dom = new JSDOM('<!doctype html><form id="f"><input id="i"><button>검색</button></form><div id="a" hidden></div><div id="c"></div>');
  const doc = dom.window.document;
  const $ = (s) => doc.querySelector(s);
  const months = ['2027-05', '2027-06', '2027-07', '2027-08'];
  const now = new Date('2026-12-30T00:00:00Z');
  let panel = null;
  let homes = 0;
  const curation = mountCuration($('#c'), { core, onSearch() {}, onStep: () => panel?.stepped(), onHome: () => { homes += 1; }, options, months, now, loadBrand: async (id) => ({ months: { m: { results: DATA[id] } } }) });
  const index = ai.buildSearchIndex({ hal: { a: { stops: [{ portKo: '주노, 알래스카(미국)' }] } } });
  panel = mountAiSearch({ form: $('#f'), input: $('#i'), answer: $('#a'), core: ai, regionOptions: core.regionOptions, options, months, now, curation, loadIndex: async () => index, onOpen() {} });
  const tick = () => new Promise((r) => setTimeout(r, 5));
  const ask = async (t) => { $('#i').value = t; $('#f').dispatchEvent(new dom.window.Event('submit', { cancelable: true, bubbles: true })); await tick(); };
  const click = async (t) => { const b = [...doc.querySelectorAll('button')].find((x) => x.textContent.startsWith(t)); assert.ok(b, `버튼 없음: ${t}`); b.click(); await tick(); };
  const labels = (s) => [...doc.querySelectorAll(s)].map((x) => x.textContent);
  return { curation, homes: () => homes, $, ask, click, labels, title: () => $('#c .cur-title').textContent, answer: () => $('#a').textContent };
}

test('"6월에 크루즈 여행을 가려고해": 6월 추천 결과를 보여 주고 지역 질문으로 바로 간다', async () => {
  const s = await setup();
  await s.ask('6월에 크루즈 여행을 가려고해');
  assert.equal(s.$('#a h2').textContent, '추천 결과');
  assert.deepEqual(s.labels('#a .ai-points span'), ['6월']);
  assert.deepEqual(s.labels('#a .ai-row strong'), ['june', 'x']);
  assert.match(s.title(), /^6월에는 이런 지역의 상품이 선택 가능합니다/);
  await s.click('알래스카');
  await s.click('다음');
  assert.match(s.title(), /여행 기간은 얼마나/);
  assert.equal(s.$('#a').hidden, true, '다음 단계로 가면 추천 결과를 접는다');
  await s.click('1~7박');
  assert.match(s.$('#c').textContent, /6월에 출발하는 알래스카 지역의 1~7박 여행/);
});

test('"여름에 가면 좋은 지역은 어디야?": 지역을 답하고 여름의 지역 선택 단계로 간다', async () => {
  const s = await setup();
  await s.ask('여름에 가면 좋은 지역은 어디야?');
  assert.match(s.answer(), /추천 지역/);
  assert.match(s.answer(), /알래스카(?! ?\d)/);
  assert.match(s.title(), /여행하기 원하시는 지역은 어디일까요/);
  assert.deepEqual(s.labels('#c .cur-trail span'), ['여름']);
  await s.click('북극'); await s.click('다음'); await s.click('8~10박');
  assert.deepEqual(s.labels('#c article.card h3'), ['c']);
  assert.doesNotMatch(s.$('#c').textContent, /추천 선사에는/, '테마를 고르지 않았으면 추천 선사를 말하지 않는다');
});

test('아이들과 가족여행: 가까운 테마로 보고 디즈니의 선사와 지역을 함께 답한다', async () => {
  const s = await setup();
  await s.ask('아이들 데리고 가족끼리 크루즈 여행을 하려고해 어떤 선사가 좋아 또는 어느지역이 좋아?');
  assert.deepEqual(s.labels('#a .ai-points span'), ['미성년 자녀 동반 가족 여행']);
  assert.match(s.answer(), /추천 선사.*디즈니크루즈라인/);
  assert.match(s.answer(), /추천 지역.*카리브해(?! ?\d)/);
  assert.match(s.title(), /디즈니크루즈라인을 추천해 드립니다/);
  assert.equal(s.labels('#a .ai-row').length, 0, '아래에 전체 결과가 나오면 같은 목록을 두 번 보이지 않는다');
  assert.equal(s.labels('#c article.card').length, 2);
});

test('테마만 말하면 계절 질문으로, 지역만 말하면 첫 질문에서 답을 기억한 채 이어 간다', async () => {
  const s = await setup();
  await s.ask('부모님 모시고 갈 만한 크루즈');
  assert.match(s.title(), /예상 여행 시기는 언제인가요/);
  await s.ask('알래스카 7박');
  assert.match(s.title(), /여행 일정이 정해져 있나요/);
  await s.click('아니오'); await s.click('크루즈 허니문'); await s.click('여름');
  assert.match(s.title(), /고객님께 맞는 크루즈 일정/, '이미 말한 지역과 기간은 다시 묻지 않는다');
  assert.deepEqual(s.labels('#c article.card h3'), ['a']);
});

test('부부: 추천 결과와 함께 테마 질문으로 가고 허니문과 은퇴 여행을 앞에 추천한다', async () => {
  const s = await setup();
  await s.ask('부부가 여름에 갈만한 크루즈');
  assert.equal(s.$('#a').hidden, false);
  assert.match(s.title(), /이번 여행의 테마는/);
  assert.deepEqual(s.labels('#c .cur-theme strong').slice(0, 2), ['크루즈 허니문추천', '은퇴 기념 여행추천']);
  assert.equal(s.labels('#c .cur-theme').length, 5, '다른 테마도 고를 수 있다');
  await s.click('은퇴 기념 여행');
  assert.match(s.title(), /여행하기 원하시는 지역은/, '말한 계절은 다시 묻지 않는다');
});

test('언제 가는 게 좋은지 물으면 계절별 일정을 답하고 계절 질문으로 간다', async () => {
  const s = await setup();
  await s.ask('알래스카는 언제 가는게 좋아?');
  assert.match(s.answer(), /추천 시기.*봄, 여름(?! ?\d)/);
  assert.match(s.title(), /예상 여행 시기는 언제인가요/);
  await s.click('여름');
  assert.match(s.title(), /어느 정도를 선호하시나요/);
});

test('모두 말하면 결과로 바로 가고, 없는 조건은 풀었다고 알린다', async () => {
  const s = await setup();
  await s.ask('6월 알래스카 홀랜드 7박');
  assert.deepEqual(s.labels('#c article.card h3'), ['june']);
  await s.ask('7박 북극');
  assert.match(s.answer(), /7박 조건에 맞는 일정이 없어/);
});

test('읽지 못한 질문은 예시로 안내하고 첫 질문부터 시작한다. "처음으로"는 질문을 잊는다', async () => {
  const s = await setup();
  await s.ask('여름');
  await s.ask('안녕하세요');
  assert.match(s.answer(), /예:/);
  assert.match(s.title(), /여행 일정이 정해져 있나요/);
  await s.ask('6월 홀랜드');
  await s.click('처음으로');
  assert.equal(s.homes(), 1, '질문 창만 있는 첫 화면으로 돌아간다');
  await s.click('아니오'); await s.click('크루즈 허니문'); await s.click('여름');
  assert.ok(s.labels('#c .cur-chip').some((t) => t.startsWith('북극')), '모든 선사로 돌아간다');
});

test('첫 화면에는 질문 창만 있고, 질문을 보내면 창이 위로 올라간다', () => {
  const doc = new JSDOM(fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8')).window.document;
  assert.ok(doc.querySelector('#curation.home #ai-home #ai-form'));
  assert.ok(doc.querySelector('main > #ai-top'));
  const css = fs.readFileSync(new URL('../public/ai-search.css', import.meta.url), 'utf8');
  assert.match(css, /#curation\.home #curation-body[^{]*\{ display:none; \}/);
});

test('조건 검색으로 넘어갈 때 질문에서 말한 조건과 지금까지 고른 답을 그대로 넘긴다', async () => {
  const s = await setup();
  const none = { months: [], regions: [], nights: null, brands: [], ships: [], embarks: [], left: [] };
  assert.deepEqual(s.curation.conditions(), none);
  await s.ask('6월에 알래스카 홀랜드 7박');
  assert.deepEqual(s.curation.conditions(), { ...none, months: ['2027-06'], regions: ['alaska'], nights: 'N1_7', brands: ['hal'] });
  await s.ask('여름에 가면 좋은 지역은 어디야?');
  assert.deepEqual(s.curation.conditions().months, ['2027-07', '2027-08'], '계절은 그 계절의 달로 바꾼다');
  await s.click('북극');
  assert.deepEqual(s.curation.conditions().regions, [], '다음을 누르기 전에는 고른 것이 아니다');
  await s.click('다음');
  assert.deepEqual(s.curation.conditions().regions, ['arctic']);
  await s.ask('은퇴 여행');
  assert.deepEqual(s.curation.conditions().brands, ['hal'], '테마의 추천 선사(은퇴 여행은 디즈니 제외)');
  assert.deepEqual(s.curation.conditions(['brands']).brands, [], '다른 선사를 찾을 때는 지금 선사를 넘기지 않는다');
  await s.ask('시애틀 출발 주노 1000달러 이하');
  const c = s.curation.conditions();
  assert.deepEqual(c.left, ['1인 $1,000 이하', '주노 방문'], '조건 검색에 없는 항목은 이름을 알려 준다');
  await s.ask('6월');
  await s.click('처음으로');
  assert.deepEqual(s.curation.conditions(), none);
});

test('화면을 옮길 때 검색창을 가운데로 맞춘다(맨 위에 맞추면 아임웹 상단 메뉴가 가린다)', () => {
  const read = (f) => fs.readFileSync(new URL(`../public/${f}`, import.meta.url), 'utf8');
  assert.match(read('app.js'), /\$\('#ai-form'\)\.scrollIntoView\(\{ block: 'center' \}\)/);
  assert.match(read('ai-panel.js'), /form\.scrollIntoView\?\.\(\{ block: 'center' \}\)/);
});

test('검색창은 모든 페이지 위에 있다', () => {
  for (const f of ['index', 'reserve']) {
    const doc = new JSDOM(fs.readFileSync(new URL(`../public/${f}.html`, import.meta.url), 'utf8')).window.document;
    assert.ok(doc.querySelector('#ai-form #ai-input'), f);
    assert.match(doc.querySelector('#ai-form').textContent, /AI 검색/);
  }
});
