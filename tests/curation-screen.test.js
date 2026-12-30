import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import * as core from '../src/curation.js';
import { mountCuration } from '../public/curation.js';

const item = (brand, id, nights, regions, date) =>
  ({ brand, id, name: id, ship: 'S', embark: '시애틀', disembark: '시애틀', nights, regions, currency: 'USD', url: 'https://example.com/' + id, departures: [{ date, price: 1000 }] });
const DATA = {
  hal: [item('hal', 'a', 7, ['alaska'], '2027-07-01'), item('hal', 'b', 9, ['northern-europe'], '2027-08-02')],
  sbn: [item('sbn', 'c', 138, ['alaska'], '2027-07-05')],
};
const options = {
  regions: [{ key: 'alaska', ko: '알래스카' }, { key: 'northern-europe', ko: '북유럽' }],
  nights: [{ key: 'N1_7', ko: '1~7박' }, { key: 'N8_10', ko: '8~10박' }, { key: 'N14_PLUS', ko: '14박 이상' }],
  brands: [{ id: 'hal', label: '홀랜드' }, { id: 'sbn', label: '씨번' }],
};

async function setup(months = ['2027-07', '2027-08']) {
  const dom = new JSDOM('<!doctype html><div id="c"></div>');
  const root = dom.window.document.querySelector('#c');
  let searches = 0;
  const scrolled = [];
  dom.window.Element.prototype.scrollIntoView = function into(opts) { scrolled.push([this.className, this.parentElement.textContent, opts.block]); };
  mountCuration(root, {
    core, onSearch: () => { searches += 1; }, options, months, now: new Date('2026-12-24'),
    loadBrand: async (id) => ({ months: { m: { results: DATA[id] } } }),
  });
  const tick = () => new Promise((r) => setTimeout(r, 0));
  const click = async (text) => {
    const b = [...root.querySelectorAll('button')].find((x) => x.textContent.startsWith(text));
    assert.ok(b, `버튼 없음: ${text}`);
    b.click(); await tick();
  };
  // 달력에서 달을 누르고 다음으로 넘어간다
  const month = async (...names) => {
    for (const b of root.querySelectorAll('.cur-month[aria-pressed="true"]')) b.click();
    for (const n of names) await click(n);
    await click('다음');
  };
  return { scrolled, root, click, month, text: () => root.textContent, searches: () => searches };
}

test('예 → 월 → 지역 → 기간 → 정리 → 꿀팁 → 선사 → 결과', async () => {
  const s = await setup();
  assert.match(s.text(), /여행 일정이 정해져 있나요/);
  await s.click('예');
  const cells = [...s.root.querySelectorAll('.cur-month')];
  assert.equal(cells.length, 12, '항차가 있는 해의 열두 달을 펼친다');
  assert.deepEqual(cells.filter((b) => !b.disabled).map((b) => b.textContent), ['7월', '8월']);
  assert.match(s.text(), /2027년/);
  assert.equal([...s.root.querySelectorAll('button')].find((b) => b.textContent === '다음').disabled, true);
  await s.month('7월');
  assert.match(s.text(), /2027년 7월에는 이런 지역의 상품이 선택 가능합니다/);
  assert.doesNotMatch(s.text(), /북유럽/, '그 달에 없는 지역은 보이지 않는다');
  await s.click('알래스카');
  await s.click('다음');
  assert.equal([...s.root.querySelectorAll('button')].find((b) => b.textContent.startsWith('8~10박')).disabled, true);
  await s.click('1~7박');
  assert.match(s.text(), /2027년 7월에 출발하는 알래스카 지역의 1~7박 여행/);
  await s.click('큐레이션 계속하기');
  assert.match(s.text(), /동보항공 크루즈 TMI가 드리는 크루즈 여행 선택 꿀팁/);
  assert.match(s.text(), /최장 139일/);
  assert.equal(s.root.querySelectorAll('.cur-card').length, 3);
  await s.click('선사 선택하기');
  assert.ok(![...s.root.querySelectorAll('button')].some((b) => b.textContent.startsWith('씨번')), '조건에 상품이 없는 선사는 숨긴다');
  await s.click('홀랜드');
  await s.click('결과 보기');
  assert.equal(s.root.querySelectorAll('article.card').length, 1);
});

test('조건 수정에서 달을 바꾸면 맞지 않는 지역을 다시 묻는다', async () => {
  const s = await setup();
  await s.click('예'); await s.month('7월'); await s.click('알래스카'); await s.click('다음'); await s.click('1~7박');
  await s.click('조건 수정하기');
  await s.click('출발 월 수정');
  await s.month('8월');
  assert.match(s.text(), /다시 골라 주세요/);
  await s.click('북유럽'); await s.click('다음'); await s.click('8~10박');
  await s.click('수정 완료');
  assert.match(s.text(), /2027년 8월에 출발하는 북유럽 지역의 8~10박 여행/);
});

const labels = (s, sel) => [...s.root.querySelectorAll(sel)].map((b) => b.textContent);

test('아니오 → 테마 → 계절과 그 계절의 운항 지역 → (정해진 기간은 묻지 않음) → 정리 → 선사 → 결과', async () => {
  const s = await setup();
  await s.click('아니오');
  assert.match(s.text(), /이번 여행의 테마는 어떻게 되나요\?/);
  assert.deepEqual(labels(s, '.cur-theme strong'), ['부모님 동반 3대 가족 여행', '크루즈 허니문', '미성년 자녀 동반 가족 여행', '은퇴 기념 여행', '친구들의 즐거운 여행']);
  await s.click('부모님 동반 3대 가족 여행');
  assert.match(s.text(), /예상 여행 시기는 언제인가요\?/);
  assert.deepEqual(labels(s, '.cur-season strong'), ['봄', '여름', '가을', '겨울']);
  assert.deepEqual(labels(s, '.cur-season:not(:disabled) strong'), ['여름'], '항차가 있는 계절만');
  assert.match(s.root.querySelector('[data-season="summer"]').textContent, /7월 첫째 주~9월 둘째 주/);
  assert.deepEqual(labels(s, '.cur-chip'), [], '계절을 고르기 전에는 지역이 없다');
  await s.click('여름');
  assert.deepEqual(labels(s, '.cur-chip'), ['알래스카 1']);
  const next = () => [...s.root.querySelectorAll('button')].find((b) => b.textContent === '다음');
  assert.equal(next().disabled, true);
  await s.click('알래스카');
  assert.equal(next().disabled, false);
  await s.click('다음');
  assert.match(s.text(), /여름에 출발하는 알래스카 지역의 7박 여행/);
  assert.deepEqual(labels(s, '.cur-trail span').slice(0, 2), ['부모님 동반 3대 가족 여행', '여름']);
  await s.click('큐레이션 계속하기'); await s.click('선사 선택하기');
  assert.equal([...s.root.querySelectorAll('button.cur-brand')].find((b) => /홀랜드/.test(b.textContent)).querySelector('.cur-badge').textContent, '추천');
  await s.click('홀랜드'); await s.click('결과 보기');
  assert.equal(s.root.querySelectorAll('article.card').length, 1);
});

test('계절을 고르면 추천 지역을 먼저, 그 밖의 운항 지역을 다음에 보여 주고, 계절을 끄면 지역도 사라진다', async () => {
  const s = await setup();
  await s.click('아니오'); await s.click('크루즈 허니문'); await s.click('여름');
  const groups = [...s.root.querySelectorAll('.cur-sail-group')].map((g) => [g.querySelector('h3').textContent, [...g.querySelectorAll('.cur-chip')].map((b) => b.textContent)]);
  assert.deepEqual(groups, [['추천 지역', ['북유럽 1']], ['그 밖의 운항 지역', ['알래스카 1']]]);
  await s.click('알래스카'); await s.click('여름');
  assert.deepEqual(labels(s, '.cur-chip'), []);
  await s.click('여름');
  assert.equal(s.root.querySelector('.cur-chip[aria-pressed="true"]'), null);
});

test('추천은 추천일 뿐: 기간을 바꿀 수 있고, 추천이 아닌 선사도 고를 수 있다', async () => {
  const s = await setup();
  await s.click('아니오'); await s.click('부모님 동반 3대 가족 여행'); await s.click('여름'); await s.click('알래스카'); await s.click('다음');
  await s.click('조건 수정하기'); await s.click('기간 수정');
  await s.click('14박 이상'); await s.click('수정 완료');
  await s.click('큐레이션 계속하기'); await s.click('선사 선택하기');
  const sbn = [...s.root.querySelectorAll('button.cur-brand')].find((b) => /씨번/.test(b.textContent));
  assert.equal(sbn.querySelector('.cur-badge'), null);
  await s.click('씨번'); await s.click('결과 보기');
  assert.equal(s.root.querySelectorAll('article.card').length, 1);
});

test('기간이 열린 테마는 기간을 묻고, 처음으로 돌아가면 테마가 지워진다', async () => {
  const s = await setup();
  await s.click('아니오'); await s.click('은퇴 기념 여행'); await s.click('여름');
  assert.deepEqual(labels(s, '.cur-chip'), ['알래스카 2', '북유럽 1']);
  await s.click('북유럽'); await s.click('다음');
  assert.match(s.text(), /여행 기간은 얼마나/);
  await s.click('처음으로'); await s.click('예');
  assert.equal(s.root.querySelector('.cur-trail'), null);
});

test('미성년 자녀 동반 테마는 시기·지역을 묻지 않고 디즈니 크루즈 라인을 바로 보여 준다', async () => {
  const s = await setup();
  await s.click('아니오'); await s.click('미성년 자녀 동반 가족 여행');
  assert.match(s.root.querySelector('.cur-title').textContent, /디즈니 크루즈 라인을 추천해 드립니다/);
  assert.match(s.root.querySelector('a.cur-brand').textContent, /디즈니 크루즈 라인.*추천/);
  assert.equal(s.root.querySelector('.cur-season, .cur-chip'), null);
  await s.click('다른 선사 직접 조회하기');
  assert.equal(s.searches(), 1);
  await s.click('테마 다시 고르기');
  assert.match(s.text(), /이번 여행의 테마는/);
});

test('결과 맨 위의 두 버튼과 아니오 화면에서 조건 검색 화면으로 넘어간다', async () => {
  const s = await setup();
  await s.click('예'); await s.month('7월'); await s.click('알래스카'); await s.click('다음'); await s.click('1~7박');
  await s.click('큐레이션 계속하기'); await s.click('선사 선택하기'); await s.click('홀랜드'); await s.click('결과 보기');
  const first = s.root.querySelector('.cur > .cur-title + .cur-row');
  assert.deepEqual([...first.querySelectorAll('button')].map((b) => b.textContent), ['다른 선사로 찾아볼까요?', '다른 조건으로 찾아볼까요?']);
  await s.click('다른 선사로');
  await s.click('다른 조건으로');
  assert.equal(s.searches(), 2);
  const no = await setup();
  await no.click('아니오'); await no.click('크루즈 허니문');
  await no.click('다른 지역 직접 조회하기');
  assert.equal(no.searches(), 1);
});

test('글로 적는 칸 없이 모두 눌러서 답한다', async () => {
  const s = await setup();
  const noInput = () => assert.equal(s.root.querySelector('input'), null, s.text().slice(0, 40));
  noInput();
  await s.click('예');
  noInput();
  await s.month('7월'); noInput();
  await s.click('알래스카'); await s.click('다음'); noInput();
  await s.click('1~7박'); noInput();
  assert.deepEqual([...s.root.querySelectorAll('.cur-trail span')].map((x) => x.textContent), ['2027년 7월', '알래스카', '1~7박']);
  await s.click('큐레이션 계속하기'); noInput();
  await s.click('선사 선택하기'); noInput();
  await s.click('홀랜드'); await s.click('결과 보기'); noInput();
});

test('달력은 2027년부터 2029년까지만 해마다 나란히 보여 준다', async () => {
  const s = await setup(['2026-12', '2027-07', '2028-03', '2029-11', '2030-01']);
  await s.click('예');
  assert.deepEqual([...s.root.querySelectorAll('.cur-years > .cur-year > h3')].map((h) => h.textContent), ['2027년', '2028년', '2029년']);
  assert.equal(s.root.querySelectorAll('.cur-month:not(:disabled)').length, 3);
});

test('다음 질문으로 넘어가면 질문 제목이 보이도록 올려 주고, 처음 열 때는 화면을 움직이지 않는다', async () => {
  const s = await setup();
  assert.deepEqual(s.scrolled, []);
  await s.click('예');
  // 바깥(아임웹) 페이지에는 scroll-margin 이 전해지지 않아, 제목보다 위에 둔 표시점으로 올린다
  assert.deepEqual(s.scrolled, [['cur-anchor', '여행 출발일에 해당하는 월은 언제인가요?', 'nearest']]);
  await s.click('7월');
  assert.equal(s.scrolled.length, 1, '같은 질문 안에서 고를 때는 움직이지 않는다');
});

test('디즈니 크루즈 라인은 프리미엄에 안내 카드로만 보이고, 고르는 대신 공식 사이트로 연결한다', async () => {
  const s = await setup();
  await s.click('예'); await s.month('7월'); await s.click('알래스카'); await s.click('다음'); await s.click('1~7박');
  await s.click('큐레이션 계속하기'); await s.click('선사 선택하기');
  const a = s.root.querySelector('.cur-tier[data-tier="premium"] a.cur-brand');
  assert.ok(a);
  assert.match(a.textContent, /디즈니 크루즈 라인.*일정 조회 준비 중/);
  assert.match(a.href, /^https:\/\/disneycruise\.disney\.go\.com\//);
  assert.equal(a.target, '_blank');
  assert.equal(a.rel, 'noopener');
  assert.equal([...s.root.querySelectorAll('button')].find((b) => b.textContent === '결과 보기').disabled, true);
});
