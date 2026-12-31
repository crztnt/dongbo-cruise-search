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

// 디즈니 상품을 늘려 시기·지역·기간을 모두 고를 수 있게 한다
const FAMILY = { disney: [item('disney', 'p', 4, ['caribbean'], '2027-05-10'), item('disney', 'q', 9, ['caribbean'], '2027-08-22'), item('disney', 'r', 7, ['alaska'], '2027-08-24')] };

async function setup(extra = {}) {
  const dom = new JSDOM('<!doctype html><form id="f"><input id="i"><button>검색</button></form><div id="a" hidden></div><div id="c"></div>');
  const doc = dom.window.document;
  const $ = (s) => doc.querySelector(s);
  const months = ['2027-05', '2027-06', '2027-07', '2027-08'];
  const now = new Date('2026-12-30T00:00:00Z');
  let panel = null;
  let homes = 0;
  const curation = mountCuration($('#c'), { core, onSearch() {}, onStep: () => panel?.stepped(), onHome: () => { homes += 1; }, options, months, now, loadPackages: async () => extra.packages ?? null, loadBrand: async (id) => ({ months: { m: { results: [...DATA[id], ...(extra[id] ?? [])] } } }) });
  const index = ai.buildSearchIndex({ hal: { a: { stops: [{ portKo: '주노, 알래스카(미국)' }] } } });
  panel = mountAiSearch({ form: $('#f'), input: $('#i'), answer: $('#a'), core: ai, regionOptions: core.regionOptions, options, months, now, curation, loadIndex: async () => index, onOpen() {} });
  const tick = () => new Promise((r) => setTimeout(r, 5));
  const ask = async (t) => { $('#i').value = t; $('#f').dispatchEvent(new dom.window.Event('submit', { cancelable: true, bubbles: true })); await tick(); };
  // 고를 답이 하나뿐이면 묻지 않고 채운다. 이미 채워진 답과 그 뒤의 '다음'은 누를 것이 없다.
  let skipped = false;
  const filled = (t) => { const was = skipped; skipped = labels('#c .cur-trail span').some((x) => x.includes(t)); return skipped || (t === '다음' && was); };
  const click = async (t) => { const b = [...doc.querySelectorAll('button')].find((x) => x.textContent.startsWith(t)); if (!b && filled(t)) return; assert.ok(b, `버튼 없음: ${t}`); b.click(); await tick(); };
  const labels = (s) => [...doc.querySelectorAll(s)].map((x) => x.textContent);
  // 카테고리 설명 안의 선택하기를 누른다
  const pick = async (name) => {
    const tier = [...doc.querySelectorAll('.cur-tier')].find((x) => x.querySelector('h3').textContent === name);
    assert.ok(tier?.querySelector('.cur-pick'), `선택하기 없음: ${name}`);
    tier.querySelector('.cur-pick').click(); await tick();
  };
  return { curation, homes: () => homes, $, ask, click, pick, labels, title: () => $('#c .cur-title').textContent, answer: () => $('#a').textContent };
}

test('"6월에 크루즈 여행을 가려고해": 추천 일정 없이 지역 질문으로 바로 간다', async () => {
  const s = await setup();
  await s.ask('6월에 크루즈 여행을 가려고해');
  assert.equal(s.$('#a h2').textContent, '말씀하신 조건');
  assert.deepEqual(s.labels('#a .ai-points span'), ['6월']);
  assert.match(s.answer(), /조건에 맞는 상품 2건.*아래 질문에 답하시면/);
  assert.doesNotMatch(s.answer(), /june/, '추천 일정은 질문이 끝난 뒤에 보여 준다');
  assert.match(s.title(), /^6월에는 이런 지역의 상품이 선택 가능합니다/);
  await s.click('알래스카');
  await s.click('다음');
  assert.deepEqual(s.labels('#c .cur-trail span'), ['6월', '알래스카', '1~7박'], '기간이 하나뿐이면 묻지 않고 채운다');
  assert.equal(s.$('#a').hidden, true, '다음 단계로 가면 말한 조건을 접는다');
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
  assert.equal(s.labels('article.card').length, 0, '아직 고르지 않은 선사를 마저 묻는다');
  await s.click('조건 수정하기'); await s.click('수정 완료');
  await s.click('큐레이션 계속하기'); await s.pick('울트라 럭셔리');
  assert.deepEqual(s.labels('#c article.card h3'), ['c']);
  assert.doesNotMatch(s.$('#c').textContent, /추천 선사에는/, '테마를 고르지 않았으면 추천 선사를 말하지 않는다');
});

test('아이들과 가족여행: 디즈니의 선사와 지역을 답하고 시기 질문으로 간다', async () => {
  const s = await setup();
  await s.ask('아이들 데리고 가족끼리 크루즈 여행을 하려고해 어떤 선사가 좋아 또는 어느지역이 좋아?');
  assert.deepEqual(s.labels('#a .ai-points span'), ['미성년 자녀 동반 가족 여행']);
  assert.match(s.answer(), /추천 선사.*디즈니크루즈라인/);
  assert.match(s.answer(), /추천 지역.*카리브해(?! ?\d)/);
  assert.match(s.title(), /예상 여행 시기는 언제인가요/);
});

test('"어린이와 함께하는 크루즈 여행": 시기, 지역, 기간을 차례로 묻고 디즈니 일정만 보여 준다', async () => {
  for (const text of ['어린이와 함께하는 크루즈 여행', '어링이와 함께하는 크루즈 여행']) {
    const s = await setup(FAMILY);
    await s.ask(text);
    assert.equal(s.labels('article.card').length, 0, '질문 전에는 일정이 없다');
    assert.match(s.title(), /예상 여행 시기는 언제인가요/);
    assert.match(s.$('#c').textContent, /디즈니크루즈라인을 추천해 드립니다/);
    await s.click('여름');
    assert.match(s.title(), /여행하기 원하시는 지역은/);
    assert.deepEqual(s.labels('#c .cur-chip'), ['카리브해', '알래스카'], '디즈니가 가는 지역만 묻는다');
    await s.click('카리브해'); await s.click('다음');
    assert.match(s.title(), /어느 정도를 선호하시나요/);
    await s.click('1~7박');
    assert.deepEqual(s.labels('#c article.card h3'), ['d']);
    assert.deepEqual(s.curation.conditions().brands, ['disney']);
  }
});

test('질문 중에 미성년 자녀 테마를 골라도 이미 말한 시기 다음의 질문으로 간다', async () => {
  const s = await setup(FAMILY);
  await s.ask('부부가 여름에 갈만한 크루즈');
  await s.click('미성년 자녀 동반 가족 여행');
  assert.match(s.title(), /여행하기 원하시는 지역은/);
  assert.deepEqual(s.labels('#c .cur-chip'), ['카리브해', '알래스카']);
});

test('말한 지역에 디즈니가 가지 않으면 다른 선사로 질문을 이어 간다', async () => {
  const s = await setup();
  await s.ask('아이와 여름에 북극');
  assert.equal(s.labels('article.card').length, 0);
  assert.match(s.$('#c').textContent, /여름에 출발하는 북극 지역의 8~10박 여행/);
  await s.click('결과 보기');
  assert.deepEqual(s.labels('#c article.card h3'), ['c']);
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

test('부부: 말한 조건과 함께 테마 질문으로 가고 허니문과 은퇴 여행을 앞에 추천한다', async () => {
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
  assert.match(s.$('#c').textContent, /여름에 출발하는 알래스카 지역의 1~7박 여행/, '남은 기간이 하나뿐이면 묻지 않는다');
});

test('모두 말하면 조건을 확인한 뒤 결과를 보여 주고, 없는 조건은 풀었다고 알린다', async () => {
  const s = await setup();
  await s.ask('6월 알래스카 홀랜드 7박');
  assert.equal(s.labels('article.card').length, 0);
  assert.match(s.$('#c').textContent, /6월에 출발하는 알래스카 지역의 1~7박 여행/);
  assert.doesNotMatch(s.answer(), /아래 질문에 답하시면/, '남은 질문이 없다');
  await s.click('조건 수정하기'); await s.click('수정 완료');
  assert.deepEqual(s.labels('#c article.card h3'), ['june']);
  await s.ask('6월 알래스카 홀랜드 7박');
  await s.click('결과 보기');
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

test('AI 검색에서 말한 기준은 다시 묻지 않고, 남은 기준(시기, 지역, 기간, 선사)만 묻는다', async () => {
  const STEPS = [['시기', /여행 일정이 정해져|예상 여행 시기|출발일에 해당하는 월/], ['지역', /지역은 어디일까요|지역의 상품이 선택 가능/], ['기간', /기간은 얼마나|어느 정도를 선호/], ['선사', /선사 선택 가이드 라인/]];
  const cases = {
    '여름': ['지역', '기간', '선사'], '6월': ['지역', '기간', '선사'], '7월 알래스카': ['기간', '선사'], '여름 알래스카 7박': ['선사'], '여름 홀랜드': ['지역', '기간'],
    '알래스카': ['시기', '기간', '선사'], '알래스카 7박 홀랜드': ['시기'], '어린이와 여름': ['지역', '기간'], '어린이와 카리브해': ['시기', '기간'], '6월 알래스카 홀랜드 7박': [],
  };
  for (const [text, want] of Object.entries(cases)) {
    const s = await setup();
    const asked = new Set();
    const press = (sel) => { const b = [...s.$('#c').querySelectorAll(sel)].find((x) => !x.disabled); b?.click(); return b; };
    await s.ask(text);
    for (let i = 0; i < 15 && !s.labels('article.card').length; i += 1) {
      const step = STEPS.find(([, re]) => re.test(s.title()))?.[0];
      if (step) asked.add(step);
      if (/정해져/.test(s.title())) await s.click('예');
      else if (press('.cur-season')) { /* 고르면 바로 넘어간다 */ }
      else if (step === '기간') press('.cur-chip');
      else if (step) { press(step === '선사' ? '.cur-pick' : step === '시기' ? '.cur-month' : '.cur-chip'); if (step !== '선사') press('.cur-primary'); }
      else press('.cur-primary');
      await new Promise((r) => setTimeout(r, 5));
    }
    assert.ok(s.labels('article.card').length, `${text}: 끝에는 일정이 나온다`);
    assert.deepEqual([...asked].filter((x) => !want.includes(x)), [], `${text}: 말한 기준을 다시 묻지 않는다`);
    assert.equal(asked.has('선사'), want.includes('선사'), `${text}: 선사`);
    const c = s.curation.conditions();
    assert.ok(c.regions.length && c.nights && c.brands.length, `${text}: 묻지 않은 기준도 채워져 있다`);
  }
});

// 쇼핑몰 패키지: 부산(포낭)과 인천(MSC) 출발, 북유럽 MSC
const pack = (id, group, line, date, title, route = null) => ({ id, group, line, date, title, route, price: 1, url: 'https://cruisetravel.imweb.me/shop_view/?idx=1' });
const PACKS = { items: [
  pack(1, 'korea', '포낭', '2027-05-17', '포낭 3박4일', '부산 출발 · 대만'), pack(2, 'korea', 'MSC', '2027-06-20', '국내 MSC 3박4일', '인천 출발 · 대만'),
  pack(3, 'northern-europe', 'MSC', '2027-08-02', '북유럽 MSC 8박10일'), pack(4, 'alaska', '홀랜드 아메리카', '2027-06-10', '캐나다 밴쿠버 직항 8박10일 알래스카'),
] };
const BUSAN = { ...item('hal', 'busan', 9, ['northern-europe'], '2027-05-01'), embark: '부산, 대한민국' };
const packTitles = (s) => s.labels('#c .pack .card-title');

test('국내 출발을 찾으면 패키지를 맨 앞에 두고 한국 출발 일정과 함께 바로 보여 준다', async () => {
  for (const text of ['국내 출발 크루즈 여행', '국내출발', '한국에서 출발하는 크루즈', '국내 크루즈 여행']) {
    const s = await setup({ packages: PACKS, hal: [BUSAN] });
    await s.ask(text);
    assert.deepEqual(packTitles(s), ['포낭 3박4일', '국내 MSC 3박4일'], text);
    assert.equal(s.$('#c section.brand h2').textContent, '2027 추천 패키지');
    assert.ok(s.labels('#c article.card h3').includes('busan'), text);
    assert.match(s.answer(), /국내 출발/);
    assert.match(s.answer(), /추천 패키지 2개와 일정 1건/);
  }
});

test('국내 출발: 말한 출발지, 시기, 선사에 맞는 패키지만 보여 준다', async () => {
  const cases = { '인천 출발 크루즈': ['국내 MSC 3박4일', '캐나다 밴쿠버 직항 8박10일 알래스카'], '국내 출발 알래스카': ['캐나다 밴쿠버 직항 8박10일 알래스카'], '인천 출발 MSC': ['국내 MSC 3박4일'], '부산 출발': ['포낭 3박4일'], '한국에서 출발하는 크루즈 6월': ['국내 MSC 3박4일'], '국내 출발 포낭': ['포낭 3박4일'], '국내 출발 MSC': ['국내 MSC 3박4일'] };
  const ponant = options.brands.push({ id: 'ponant', label: '포낭', ships: [] });
  DATA.ponant = [];
  try {
    for (const [text, want] of Object.entries(cases)) {
      const s = await setup({ packages: PACKS, hal: [BUSAN] });
      await s.ask(text);
      assert.deepEqual(packTitles(s), want, text);
      assert.doesNotMatch(s.answer(), /없어|없습니다/, text);
    }
  } finally { options.brands.length = ponant - 1; delete DATA.ponant; }
});

test('국내 출발: 말한 시기에 아무것도 없으면 그 조건을 빼고 찾았다고 알린다', async () => {
  const s = await setup({ packages: PACKS, hal: [BUSAN] });
  await s.ask('국내 출발 8월');
  assert.match(s.answer(), /8월 조건에 맞는 상품이 없어/);
  assert.equal(packTitles(s).length, 2);
});

test('국내 출발에서 조건 검색 화면으로 가면 지역과 출발지를 넘긴다', async () => {
  const s = await setup({ packages: PACKS, hal: [BUSAN] });
  await s.ask('인천 출발 6월');
  const c = s.curation.conditions();
  assert.deepEqual([c.regions, c.embarks, c.months], [[], ['인천'], ['2027-06']]);
  await s.ask('국내 출발');
  assert.deepEqual([s.curation.conditions().regions, s.curation.conditions().embarks], [['korea'], []]);
});

test('MSC 는 일정 자료에 없는 선사지만 패키지를 찾아 준다', async () => {
  const s = await setup({ packages: PACKS });
  await s.ask('MSC 크루즈');
  assert.deepEqual(packTitles(s), ['국내 MSC 3박4일', '북유럽 MSC 8박10일']);
  await s.ask('컨템포러리 크루즈');
  assert.equal(packTitles(s).length, 2);
  await s.ask('엠에스씨 북유럽');
  assert.deepEqual(packTitles(s), ['북유럽 MSC 8박10일']);
});

test('테마로 찾으면 선사를 고른 것이 아니므로 시기와 지역이 맞는 패키지를 모두 보여 준다', async () => {
  const s = await setup({ packages: PACKS });
  await s.ask('8월 북유럽 신혼여행 9박');
  if (!s.labels('#c article.card').length) await s.click('결과 보기');
  assert.deepEqual(packTitles(s), ['북유럽 MSC 8박10일']);
});

test('저절로 채워진 기간은 패키지를 거르지 않는다', async () => {
  const long = { items: [pack(5, 'northern-europe', '홀랜드 아메리카', '2027-08-03', '긴 상품 14박16일')] };
  const s = await setup({ packages: long });
  await s.ask('8월 북유럽 홀랜드');
  if (!s.labels('#c article.card').length) await s.click('결과 보기');
  assert.deepEqual(packTitles(s), ['긴 상품 14박16일']);
});
