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

test('아니오는 준비 중 안내를 보여 주고 처음으로 돌아갈 수 있다', async () => {
  const s = await setup();
  await s.click('아니오');
  assert.match(s.text(), /준비 중/);
  await s.click('처음으로');
  assert.match(s.text(), /여행 일정이 정해져 있나요/);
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
  await no.click('아니오');
  await no.click('조건 검색으로 찾기');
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
