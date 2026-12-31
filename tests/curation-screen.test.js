import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { JSDOM } from 'jsdom';
import * as core from '../src/curation.js';
import { mountCuration } from '../public/curation.js';

const item = (brand, id, nights, regions, date) =>
  ({ brand, id, name: id, ship: 'S', embark: '시애틀', disembark: '시애틀', nights, regions, currency: 'USD', url: 'https://example.com/' + id, departures: [{ date, price: 1000 }] });
const DATA = {
  hal: [item('hal', 'a', 7, ['alaska'], '2027-07-01'), item('hal', 'b', 9, ['northern-europe'], '2027-08-02')],
  sbn: [item('sbn', 'c', 138, ['alaska'], '2027-07-05'), item('sbn', 'e', 10, ['arctic'], '2027-08-10')],
  disney: [item('disney', 'd', 4, ['caribbean'], '2027-08-20'), { ...item('disney', 'd', 4, ['caribbean'], '2027-09-20'), fareAsOf: '2026-12-28' }],
};
const options = {
  regions: [{ key: 'alaska', ko: '알래스카' }, { key: 'northern-europe', ko: '북유럽' }, { key: 'arctic', ko: '북극' }, { key: 'caribbean', ko: '카리브해' }],
  nights: [{ key: 'N1_7', ko: '1~7박' }, { key: 'N8_10', ko: '8~10박' }, { key: 'N14_PLUS', ko: '14박 이상' }],
  brands: [{ id: 'hal', label: '홀랜드' }, { id: 'sbn', label: '씨번' }, { id: 'disney', label: '디즈니크루즈라인' }],
};

// 디즈니 상품을 늘려 시기·지역·기간을 모두 고를 수 있게 한다
const FAMILY = { disney: [item('disney', 'p', 4, ['caribbean'], '2027-05-10'), item('disney', 'q', 9, ['caribbean'], '2027-08-22'), item('disney', 'r', 7, ['alaska'], '2027-08-24')] };

async function setup(months = ['2027-07', '2027-08'], extra = {}) {
  const dom = new JSDOM('<!doctype html><div id="c"></div>');
  const root = dom.window.document.querySelector('#c');
  let searches = 0;
  const scrolled = [];
  dom.window.Element.prototype.scrollIntoView = function into(opts) { scrolled.push([this.className, this.parentElement.textContent, opts.block]); };
  mountCuration(root, {
    core, onSearch: () => { searches += 1; }, options, months, now: new Date('2026-12-24'),
    loadPackages: async () => extra.packages ?? null,
    loadBrand: async (id) => ({ months: { m: { results: [...DATA[id], ...(extra[id] ?? [])] } } }),
  });
  const tick = () => new Promise((r) => setTimeout(r, 0));
  // 고를 답이 하나뿐이면 묻지 않고 채운다. 이미 채워진 답과 그 뒤의 '다음'은 누를 것이 없다.
  let skipped = false;
  const filled = (t) => { const was = skipped; skipped = [...root.querySelectorAll('.cur-trail span')].some((x) => x.textContent.includes(t)); return skipped || (t === '다음' && was); };
  const click = async (text) => {
    const b = [...root.querySelectorAll('button')].find((x) => x.textContent.startsWith(text));
    if (!b && filled(text)) return;
    assert.ok(b, `버튼 없음: ${text}`);
    b.click(); await tick();
  };
  // 카테고리 설명 안의 선택하기를 누른다
  const pick = async (name) => {
    const tier = [...root.querySelectorAll('.cur-tier')].find((x) => x.querySelector('h3').textContent === name);
    assert.ok(tier?.querySelector('.cur-pick'), `선택하기 없음: ${name}`);
    tier.querySelector('.cur-pick').click(); await tick();
  };
  // 달력에서 달을 누르고 다음으로 넘어간다
  const month = async (...names) => {
    for (const b of root.querySelectorAll('.cur-month[aria-pressed="true"]')) b.click();
    for (const n of names) await click(n);
    await click('다음');
  };
  return { scrolled, root, click, pick, month, text: () => root.textContent, searches: () => searches };
}

test('예 → 월 → 지역 → 기간 → 정리 → 선사 가이드 → 결과', async () => {
  const s = await setup();
  assert.match(s.text(), /여행 일정이 정해져 있나요/);
  await s.click('예');
  const cells = [...s.root.querySelectorAll('.cur-month')];
  assert.equal(cells.length, 12, '항차가 있는 해의 열두 달을 펼친다');
  assert.deepEqual(cells.filter((b) => !b.disabled).map((b) => b.textContent), ['7월', '8월']);
  assert.match(s.text(), /2027년/);
  assert.equal([...s.root.querySelectorAll('button')].find((b) => b.textContent === '다음').disabled, true);
  await s.month('7월');
  assert.match(s.text(), /크루즈 여행 기간은 얼마나/);
  assert.deepEqual([...s.root.querySelectorAll('.cur-trail span')].map((x) => x.textContent), ['2027년 7월', '알래스카'], '그 달의 지역이 하나뿐이면 묻지 않고 채운다');
  await s.click('알래스카');
  await s.click('다음');
  assert.equal([...s.root.querySelectorAll('button')].find((b) => b.textContent.startsWith('8~10박')).disabled, true);
  await s.click('1~7박');
  assert.match(s.text(), /2027년 7월에 출발하는 알래스카 지역의 1~7박 여행/);
  await s.click('큐레이션 계속하기');
  assert.match(s.text(), /선사 선택 가이드 라인/);
  assert.match(s.text(), /최장 139일/);
  await s.pick('프리미엄');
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

test('아니오 → 테마 → 계절과 그 계절의 운항 지역 → 박수 → 결과', async () => {
  const s = await setup(['2027-05', '2027-07', '2027-08'], { hal: [item('hal', 'spring', 7, ['alaska'], '2027-05-05'), item('hal', 'spring2', 7, ['alaska'], '2027-05-15'), item('hal', 'long', 9, ['alaska'], '2027-07-20')] });
  await s.click('아니오');
  assert.match(s.text(), /이번 여행의 테마는 어떻게 되나요\?/);
  assert.deepEqual(labels(s, '.cur-theme strong'), ['부모님 동반 3대 가족 여행', '크루즈 허니문', '미성년 자녀 동반 가족 여행', '은퇴 기념 여행', '친구들의 즐거운 여행']);
  await s.click('부모님 동반 3대 가족 여행');
  assert.match(s.text(), /예상 여행 시기는 언제인가요\?/);
  assert.deepEqual(labels(s, '.cur-season strong'), ['봄', '여름', '가을', '겨울']);
  assert.deepEqual(labels(s, '.cur-season:not(:disabled) strong'), ['봄', '여름'], '항차가 있는 계절만');
  assert.match(s.root.querySelector('[data-season="summer"]').textContent, /7월 첫째 주~9월 둘째 주/);
  assert.deepEqual(labels(s, '.cur-chip'), [], '계절 화면에는 지역이 없다');
  await s.click('여름');
  assert.match(s.root.querySelector('.cur-title').textContent, /^여행하기 원하시는 지역은 어디일까요\?$/);
  assert.equal(s.root.querySelector('.cur-season'), null, '계절을 누르면 다음 페이지로 넘어간다');
  assert.deepEqual(labels(s, '.cur-chip'), ['알래스카', '북유럽', '북극']);
  const next = () => [...s.root.querySelectorAll('button')].find((b) => b.textContent === '다음');
  assert.equal(next().disabled, true);
  await s.click('알래스카');
  assert.equal(next().disabled, false);
  await s.click('다음');
  assert.match(s.root.querySelector('.cur-title').textContent, /^크루즈 일정은 어느 정도를 선호하시나요\?$/);
  assert.deepEqual(labels(s, '.cur-chip'), ['1~7박추천', '8~10박', '14박 이상'], '추천 선사의 상품으로 센다. 검색 조건의 박수를 보여 주고 추천 기간을 표시한다');
  await s.click('1~7박');
  assert.match(s.root.querySelector('.cur-title').textContent, /고객님께 맞는 크루즈 일정입니다/, '하나를 누르면 바로 결과가 나온다');
  assert.match(s.root.querySelector('.cur-match').textContent, /^선택하신 조건\(여름, .+, 1~7박\)에 맞는 일정입니다\.$/);
  assert.deepEqual(labels(s, '.cur-trail span').slice(0, 4), ['부모님 동반 3대 가족 여행', '여름', '알래스카', '1~7박']);
  assert.deepEqual(labels(s, '.cur > .cur-title + .cur-match + .cur-row button'), ['검색 조건 직접 설정하기', '조건 수정하기']);
  await s.click('검색 조건 직접 설정하기');
  assert.equal(s.searches(), 1);
  assert.deepEqual(labels(s, '.brand h2'), ['홀랜드'], '추천 선사 가운데 상품이 있는 선사만');
  assert.deepEqual(labels(s, 'article.card h3'), ['a']);
});

test('지역 페이지는 추천 지역을 먼저, 그 밖의 운항 지역을 다음에 보여 주고 여러 개를 고를 수 있다', async () => {
  const s = await setup();
  await s.click('아니오'); await s.click('크루즈 허니문'); await s.click('여름');
  const groups = [...s.root.querySelectorAll('.cur-sail-group')].map((g) => [g.querySelector('h3').textContent, [...g.querySelectorAll('.cur-chip')].map((b) => b.textContent)]);
  assert.deepEqual(groups, [['여름 추천 지역', ['북유럽']], ['그 밖의 여름 운항 지역', ['알래스카', '북극', '카리브해']]]);
  await s.click('알래스카'); await s.click('북유럽'); await s.click('다음');
  assert.deepEqual(labels(s, '.cur-chip'), ['1~7박추천', '8~10박추천', '14박 이상']);
  await s.click('8~10박');
  assert.deepEqual(labels(s, 'article.card h3'), ['b']);
});

test('지역 페이지에서 이전을 누르면 계절을 다시 고를 수 있다', async () => {
  const s = await setup();
  await s.click('아니오'); await s.click('크루즈 허니문'); await s.click('여름'); await s.click('이전');
  assert.match(s.text(), /예상 여행 시기는 언제인가요/);
});

test('결과에서 조건을 수정하면 다시 결과로 돌아온다', async () => {
  const s = await setup();
  await s.click('아니오'); await s.click('크루즈 허니문'); await s.click('여름'); await s.click('알래스카'); await s.click('다음'); await s.click('1~7박');
  await s.click('조건 수정하기'); await s.click('지역 수정');
  await s.click('알래스카'); await s.click('북유럽'); await s.click('다음');
  assert.match(s.text(), /선택하셨던 기간에는 상품이 없어/);
  await s.click('8~10박'); await s.click('수정 완료');
  assert.deepEqual(labels(s, 'article.card h3'), ['b']);
});

test('추천 선사가 가지 않는 지역을 고르면 다른 선사의 상품을 안내와 함께 보여 준다', async () => {
  const s = await setup();
  await s.click('아니오'); await s.click('부모님 동반 3대 가족 여행'); await s.click('여름'); await s.click('북극'); await s.click('다음'); await s.click('8~10박');
  assert.match(s.text(), /추천 선사에는 이 지역 상품이 없어 다른 선사의 상품을 보여 드립니다/);
  assert.deepEqual(labels(s, '.brand h2'), ['씨번']);
});

test('디즈니는 허니문에는 나오고 은퇴·친구·3대 가족 여행에는 나오지 않는다', async () => {
  const s = await setup();
  const regionsOf = async (theme) => { await s.click(theme); await s.click('여름'); const out = labels(s, '.cur-chip'); await s.click('이전'); await s.click('테마 다시'); return out; };
  await s.click('아니오');
  assert.ok((await regionsOf('크루즈 허니문')).includes('카리브해'));
  for (const t of ['은퇴 기념 여행', '친구들의 즐거운 여행', '부모님 동반']) assert.ok(!(await regionsOf(t)).some((x) => x.startsWith('카리브해')), t);
});

test('달마다 지역 표시가 다른 상품도 조건 검색과 같은 지역으로 센다', async () => {
  const s = await setup();
  await s.click('아니오'); await s.click('크루즈 허니문'); await s.click('여름');
  assert.ok(labels(s, '.cur-chip').includes('카리브해'));
  assert.match(fs.readFileSync(new URL('../public/curation.js', import.meta.url), 'utf8'), /core\.mergeResults\(/, '합치는 방법을 따로 두지 않는다');
});

test('지역 질문: 추천 지역, 그 밖의 지역, 이동 버튼을 다른 모양으로 나눈다', async () => {
  const s = await setup();
  await s.click('아니오'); await s.click('크루즈 허니문'); await s.click('여름');
  const groups = [...s.root.querySelectorAll('.cur-sail-group')];
  assert.deepEqual(groups.map((g) => [g.dataset.kind, g.querySelector('h3').textContent]), [['best', '여름 추천 지역'], ['rest', '그 밖의 여름 운항 지역']]);
  assert.deepEqual(groups.map((g) => g.querySelector('p').textContent), ['크루즈 허니문에 어울리는 지역입니다.', '테마 추천에는 들지 않지만 여름에 출발하는 일정이 있는 지역입니다.']);
  assert.deepEqual(labels(s, '.cur-nav > button'), ['이전', '다음']);
  assert.equal(s.root.querySelectorAll('.cur-nav .cur-chip, .cur-sail .cur-btn').length, 0, '고르는 버튼과 이동 버튼을 섞지 않는다');
  assert.doesNotMatch(s.text(), /다른 지역 직접 조회하기/, '아래의 "검색 조건 직접 설정하기"와 같은 일을 하므로 두지 않는다');
});

test('추천 기간이 없는 테마는 추천 표시 없이 기간을 묻고, 처음으로 돌아가면 테마가 지워진다', async () => {
  const s = await setup(undefined, { hal: [item('hal', 'n', 7, ['northern-europe'], '2027-08-09')] });
  await s.click('아니오'); await s.click('은퇴 기념 여행'); await s.click('여름');
  assert.deepEqual(labels(s, '.cur-chip'), ['북유럽', '알래스카', '북극']);
  await s.click('북유럽'); await s.click('다음');
  assert.match(s.text(), /크루즈 일정은 어느 정도를 선호하시나요/);
  await s.click('처음으로'); await s.click('예');
  assert.equal(s.root.querySelector('.cur-trail'), null);
});

test('미성년 자녀 동반 테마는 디즈니를 추천하고 시기·지역·기간을 물은 뒤 일정을 보여 준다', async () => {
  const s = await setup(['2027-05', '2027-07', '2027-08'], FAMILY);
  await s.click('아니오'); await s.click('미성년 자녀 동반 가족 여행');
  assert.match(s.root.querySelector('.cur-title').textContent, /예상 여행 시기는/);
  assert.match(s.text(), /디즈니크루즈라인을 추천해 드립니다/);
  assert.equal(s.root.querySelector('article.card'), null);
  await s.click('여름');
  assert.match(s.root.querySelector('.cur-title').textContent, /여행하기 원하시는 지역은/);
  assert.deepEqual(labels(s, '.cur-chip'), ['카리브해', '알래스카'], '디즈니가 가는 지역만 묻는다');
  await s.click('카리브해'); await s.click('다음');
  assert.match(s.root.querySelector('.cur-title').textContent, /어느 정도를 선호하시나요/);
  [...s.root.querySelectorAll('.cur-chip')].find((b) => !b.disabled).click();
  assert.deepEqual([...s.root.querySelectorAll('article.card h3')].map((h) => h.textContent), ['d']);
  assert.match(s.text(), /2026\.12\.28 기준/, '달마다 나뉜 자료를 합쳐도 요금 기준일이 남는다');
  await s.click('검색 조건 직접 설정하기');
  assert.equal(s.searches(), 1);
  await s.click('조건 수정하기'); await s.click('여행 시기 수정'); await s.click('테마 다시 고르기');
  assert.match(s.text(), /이번 여행의 테마는/);
  await s.click('은퇴 기념 여행');
  assert.doesNotMatch(s.text(), /디즈니/, '다른 테마로 바꾸면 디즈니 추천이 풀린다');
});

test('결과 맨 위의 두 버튼과 아니오 화면에서 조건 검색 화면으로 넘어간다', async () => {
  const s = await setup();
  await s.click('예'); await s.month('7월'); await s.click('알래스카'); await s.click('다음'); await s.click('1~7박');
  await s.click('큐레이션 계속하기'); await s.pick('프리미엄');
  const first = s.root.querySelector('.cur > .cur-title + .cur-match + .cur-row');
  assert.deepEqual([...first.querySelectorAll('button')].map((b) => b.textContent), ['다른 선사로 찾아볼까요?', '다른 조건으로 찾아볼까요?']);
  await s.click('다른 선사로');
  await s.click('다른 조건으로');
  assert.equal(s.searches(), 2);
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
  await s.pick('프리미엄'); noInput();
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

test('결과: 조건에 맞는 추천 패키지를 맨 앞에 함께 보여 준다', async () => {
  const pack = (id, group, line, date) => ({ id, group, line, date, title: `상품${id} 8박10일`, price: 1, url: 'https://cruisetravel.imweb.me/shop_view/?idx=1' });
  const packages = { items: [pack(1, 'alaska', '홀랜드 아메리카', '2027-07-02'), pack(2, 'northern-europe', 'MSC', '2027-07-09'), pack(3, 'alaska', '홀랜드 아메리카', '2027-08-27')] };
  const s = await setup(undefined, { packages });
  await s.click('예');
  await s.month('7월');
  await s.click('알래스카');
  await s.click('다음');
  await s.click('1~7박');
  await s.click('큐레이션 계속하기');
  await s.pick('프리미엄');
  const sections = [...s.root.querySelectorAll('section.brand')];
  assert.equal(sections[0].querySelector('h2').textContent, '2027 추천 패키지');
  assert.deepEqual([...sections[0].querySelectorAll('.card-title')].map((x) => x.textContent), ['상품1 8박10일']);
  assert.ok(sections.length > 1);
});

test('카테고리마다 설명, 요약표, 포함 선사, 선택하기가 한 카드에 있고 누르면 바로 일정이 나온다', async () => {
  const s = await setup();
  await s.click('예'); await s.month('7월'); await s.click('알래스카'); await s.click('다음'); await s.click('1~7박');
  await s.click('큐레이션 계속하기');
  const tiers = [...s.root.querySelectorAll('.cur-tier')];
  assert.deepEqual(tiers.map((t) => t.querySelector('h3').textContent), ['컨템포러리', '프리미엄', '럭셔리', '울트라 럭셔리']);
  for (const t of tiers) assert.deepEqual([...t.querySelectorAll('dl dt')].map((x) => x.textContent), ['서비스', '선박', '다이닝·음료', '일정', '추천']);
  assert.equal(s.root.querySelector('.cur-card'), null, '요약표를 따로 두지 않는다');
  assert.ok(![...s.root.querySelectorAll('button')].some((b) => b.textContent === '선사 선택하기'));
  const [contemporary, premium, , ultra] = tiers;
  assert.equal(contemporary.querySelector('.cur-pick'), null, '맞는 MSC 상품이 없으면 고를 수 없다');
  assert.match(contemporary.querySelector('.cur-guide').textContent, /비교를 위한 안내.*선택하신 조건에는 상품이 없습니다/);
  assert.equal(premium.querySelector('.cur-pick').textContent, '선택하기');
  assert.equal(premium.querySelector('.cur-pick').getAttribute('aria-label'), '프리미엄 선택하기');
  assert.match(premium.querySelector('.cur-lines').textContent, /홀랜드.*1인 \$1,000부터/);
  assert.equal(ultra.querySelector('.cur-pick'), null, '상품이 없는 카테고리는 고를 수 없다');
  assert.match(ultra.textContent, /선택하신 조건에는 상품이 없습니다/);
  await s.pick('프리미엄');
  assert.ok(s.root.querySelectorAll('article.card').length);
});

test('컨템포러리: 조건에 맞는 MSC 패키지가 있으면 고를 수 있고, 다른 카테고리에는 MSC 가 섞이지 않는다', async () => {
  const pack = (id, line, date) => ({ id, group: 'alaska', line, date, title: `상품${id} 7박9일`, price: 1, url: 'https://cruisetravel.imweb.me/shop_view/?idx=1' });
  const packages = { items: [pack(1, 'MSC', '2027-07-02'), pack(2, '홀랜드 아메리카', '2027-07-09'), pack(3, 'MSC', '2027-08-09')] };
  const go = async (name) => {
    const s = await setup(undefined, { packages });
    await s.click('예'); await s.month('7월'); await s.click('알래스카'); await s.click('다음'); await s.click('1~7박');
    await s.click('큐레이션 계속하기');
    if (name === '컨템포러리') assert.match(s.root.querySelector('.cur-tier .cur-lines').textContent, /MSC크루즈.*추천 패키지 1개/);
    await s.pick(name);
    return s;
  };
  const titles = (s) => [...s.root.querySelectorAll('.pack .card-title')].map((x) => x.textContent);
  const msc = await go('컨템포러리');
  assert.deepEqual(titles(msc), ['상품1 7박9일']);
  assert.deepEqual([...msc.root.querySelectorAll('section.brand h2')].map((x) => x.textContent), ['2027 추천 패키지']);
  assert.match(msc.root.querySelector('.cur-trail').textContent, /MSC크루즈/);
  assert.deepEqual(titles(await go('프리미엄')), ['상품2 7박9일']);
});
