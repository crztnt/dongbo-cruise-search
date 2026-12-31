import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { JSDOM } from 'jsdom';
import { PACKAGE_GROUP, matchPackages, packageChoice, packagePorts, packagesFor, packageSection, renderPackage } from '../public/packages.js';
import { parsePackages, parseRoute } from '../src/packages.js';
import * as core from '../src/curation.js';

const css = fs.readFileSync(new URL('../public/styles.css', import.meta.url), 'utf8');
const item = (idx, title, price = 1000, extra = '') => `<div class="shop-item" data-product-properties='{&quot;idx&quot;:${idx},&quot;name&quot;:&quot;PON&quot;,&quot;price&quot;:${price},&quot;image_url&quot;:&quot;https:\\/\\/cdn.example\\/${idx}.png&quot;}'><a href="/shop_view/?idx=${idx}"><h2 style="x">${title}</h2><p>${price}</p>${extra}</a><h2>${title}</h2></div>`;
const page = `<nav>북유럽 피오르 크루즈</nav><h3>KOREA <b>DEPARTURE</b> CRUISES</h3><p>2027년 부산 승선</p>${item(121, '[5월 17일 포낭] 크루즈 + (C) 대만여행 &amp; 트래킹')}
<h3>ALASKA CRUISES</h3><p>2028년 대한항공</p>${item(65, '[5월 14일 출발] 2027 밴쿠버 알래스카크루즈')}${item(64, '[5월 7일 출발] 2027 밴쿠버 알래스카크루즈', 0, '<div class="prod_icon">SOLD OUT</div>')}
<h3>NORTHERN EUROPE CRUISES</h3>${item(72, '[5월 28일 출발] 2027 북유럽크루즈')}${item(62, '[12월 3일 출발] 2027 럭셔리 타히티')}${item(62, '[12월 3일 출발] 2027 럭셔리 타히티')}`;

test('추천 패키지: 알래스카·북유럽·타히티·국내출발 순서로 보여 준다', () => {
  assert.equal(PACKAGE_GROUP.label, '2027 추천 패키지');
  assert.deepEqual(PACKAGE_GROUP.items.map((p) => p.label), ['알래스카', '북유럽', '타히티', '국내출발']);
});

test('추천 패키지: 쇼핑몰 목록을 지역별로 나누고 출발일 순서로 읽는다', () => {
  const list = parsePackages(page);
  assert.deepEqual(list.map((i) => [i.id, i.group, i.date]), [
    [64, 'alaska', '2027-05-07'], [65, 'alaska', '2027-05-14'], [121, 'korea', '2027-05-17'], [72, 'northern-europe', '2027-05-28'], [62, 'tahiti', '2027-12-03'],
  ]);
  const korea = list.find((i) => i.id === 121);
  assert.equal(korea.title, '[5월 17일 포낭] 크루즈 + (C) 대만여행 & 트래킹');
  assert.equal(korea.price, 1000);
  assert.equal(korea.url, 'https://cruisetravel.imweb.me/shop_view/?idx=121');
  assert.equal(korea.soldOut, false);
  assert.equal(list[0].price, null, '요금이 0이면 짐작하지 않는다');
  assert.equal(list[0].soldOut, true);
  assert.deepEqual(parsePackages('<p>점검 중</p>'), []);
});

test('추천 패키지: 상세 페이지에서 운항 지역을 읽는다', () => {
  assert.equal(parseRoute('<b>상품 운항 지역</b> <span>부산출발_대만</span><b>상품기획/운영</b>'), '부산 출발 · 대만');
  assert.equal(parseRoute('<p>없음</p>'), null);
});

test('추천 패키지: 이미 출발한 상품과 2027년이 아닌 상품은 숨긴다', () => {
  const data = { items: [{ id: 1, group: 'alaska', date: '2027-05-07' }, { id: 2, group: 'alaska', date: '2027-06-04' }, { id: 3, group: 'alaska', date: '2028-06-04' }, { id: 4, group: 'korea', date: '2027-06-20' }, { id: 5, group: 'alaska', date: null }] };
  assert.deepEqual(packagesFor(data, 'alaska', '2027-05-08').map((i) => i.id), [2, 5]);
  assert.deepEqual(packagesFor(null, 'alaska', '2027-05-08'), []);
});

test('추천 패키지: 카드는 상품명·요금을 보여 주고 쇼핑몰 상품 페이지로 간다', () => {
  const { document } = new JSDOM('').window;
  const p = { ...parsePackages(page)[2], route: '부산 출발 · 대만', price: 2690000 };
  const card = renderPackage(p, document);
  const a = card.querySelector('a');
  assert.equal(a.href, p.url);
  assert.equal(a.target, '_blank');
  assert.match(card.textContent, /2,690,000원/);
  assert.match(card.textContent, /포낭 · 부산 출발 · 대만/);
  assert.match(renderPackage({ ...p, price: null }, document).textContent, /요금 문의/);
  assert.match(renderPackage({ ...p, soldOut: true }, document).textContent, /판매 마감/);
});

test('추천 패키지: 패키지와 선사 버튼은 함께 눌려 있지 않는다', () => {
  const box = (name, value, on) => `<input type="checkbox" name="${name}" value="${value}"${on ? ' checked' : ''}>`;
  const { document } = new JSDOM(`<form>${box('brands', 'hal', true)}${box('brands', 'sbn', true)}${box('brands', 'pg', false)}${box('package', 'alaska')}${box('package', 'tahiti')}</form>`).window;
  const form = document.querySelector('form');
  const on = () => [...form.querySelectorAll('input:checked')].map((i) => i.value);
  const get = (v) => form.querySelector(`[value="${v}"]`);
  const choice = packageChoice(form);
  const press = (v) => { get(v).checked = !get(v).checked; };

  press('alaska'); choice.enter(get('alaska'));
  assert.deepEqual(on(), ['alaska'], '선사는 모두 꺼진다');
  press('tahiti'); choice.enter(get('tahiti'));
  assert.deepEqual(on(), ['tahiti'], '패키지는 하나만');
  assert.equal(choice.leave(), true);
  assert.deepEqual(on(), ['hal', 'sbn'], '다른 조건으로 돌아가면 고르기 전 선사가 되살아난다');
  assert.equal(choice.leave(), false, '패키지를 보고 있지 않으면 아무것도 바꾸지 않는다');

  press('alaska'); choice.enter(get('alaska'));
  press('pg'); choice.leave({ keepBrands: true });
  assert.deepEqual(on(), ['pg'], '선사를 누르면 그 선사만 켜진다');
});

const SHOP_DATA = { items: [
  { id: 64, group: 'alaska', title: '[5월 7일 출발] 2027 밴쿠버 직항 8박10일', line: '홀랜드 아메리카', date: '2027-05-07', route: '알래스카' },
  { id: 121, group: 'korea', title: '[5월 17일 포낭] 크루즈 3박4일', line: '포낭', date: '2027-05-17', route: '부산 출발 · 대만' },
  { id: 125, group: 'korea', title: '[6월 20일 MSC] 크루즈 3박4일', line: 'MSC', date: '2027-06-20', route: '인천 출발 · 대만' },
  { id: 62, group: 'tahiti', title: '[12월 3일 출발] 2027 타히티 9박 11일', line: '폴 고갱 크루즈', date: '2027-12-03', route: '타히티' },
] };
const match = (q) => matchPackages(SHOP_DATA, q, '2026-12-31', core).map((i) => i.id);

test('추천 패키지: 출발 월·선사·지역이 맞는 상품만 다른 검색 결과에 함께 나온다', () => {
  assert.deepEqual(match({}), [64, 121, 125, 62], '조건이 없으면 모두');
  assert.deepEqual(match({ months: ['2027-05'] }), [64, 121]);
  assert.deepEqual(match({ months: ['2028-05'] }), []);
  assert.deepEqual(match({ ranges: [['12-01', '02-28']] }), [62], '계절');
  assert.deepEqual(match({ brands: ['hal', 'pg'] }), [64, 62]);
  assert.deepEqual(match({ brands: ['ponant'] }), [121], '선사를 고르면 목록에 없는 선사(MSC)는 빠진다');
  assert.deepEqual(match({ brands: ['disney'] }), []);
  assert.deepEqual(match({ regions: ['alaska'] }), [64]);
  assert.deepEqual(match({ regions: ['south-pacific'] }), [62]);
  assert.deepEqual(match({ regions: ['asia'] }), [121, 125], '국내출발 상품은 아시아');
  assert.deepEqual(match({ regions: ['korea'] }), [121, 125]);
  assert.deepEqual(match({ regions: ['korea'], embarks: ['인천'] }), [125]);
  assert.deepEqual(match({ regions: ['korea'], embarks: ['부산'] }), [121]);
  assert.deepEqual(match({ regions: ['alaska'], months: ['2027-06'] }), []);
});

test('추천 패키지: 기간이 맞지 않거나, 상품에서 확인할 수 없는 조건이 있으면 넣지 않는다', () => {
  assert.deepEqual(match({ nights: 'N1_7' }), [64, 121, 125, 62], '항공이 든 8박 10일·9박 11일은 7박 크루즈이기도 하다');
  assert.deepEqual(match({ nights: 'N8_10' }), [64, 62]);
  assert.deepEqual(match({ embarks: ['부산'] }), [121]);
  assert.deepEqual(match({ embarks: ['시애틀'] }), []);
  assert.deepEqual(match({ unknown: true }), []);
  assert.deepEqual(match({ places: ['타히티'] }), [62], '들르는 곳이 상품에 적혀 있으면 맞는 상품이다');
  assert.deepEqual(match({ places: ['케치칸'] }), []);
  assert.deepEqual(match({ places: ['대만', '케치칸'] }), []);
  assert.deepEqual(match({ places: ['대만', '케치칸'], anyPlace: true }), [121, 125]);
});

test('추천 패키지: 결과 맨 앞 구역은 첫 줄만 보이고 나머지는 눌러서 편다', () => {
  const { document } = new JSDOM('').window;
  const { section, fit } = packageSection(SHOP_DATA.items, document);
  document.body.append(section);
  fit();
  const visible = () => [...section.querySelectorAll('.pack')].filter((c) => !c.hidden).length;
  assert.equal(section.querySelector('h2').textContent, '2027 추천 패키지');
  assert.equal(visible(), 2);
  const more = section.querySelector('.load-more');
  assert.equal(more.textContent, '추천 패키지 2개 더 보기');
  more.click();
  assert.equal(visible(), 4);
  assert.equal(section.querySelector('.load-more'), null);
});

test('추천 패키지: 저장된 자료의 상품은 모두 아는 지역이고 쇼핑몰 주소를 가진다', () => {
  const data = JSON.parse(fs.readFileSync(new URL('../public/data/packages.json', import.meta.url), 'utf8'));
  for (const i of data.items) assert.ok(PACKAGE_GROUP.items.some((g) => g.id === i.group) && i.title && i.url.startsWith('https://cruisetravel.imweb.me/shop_view/'));
});

test('2027 추천 패키지: 등급들과 다른 색·아이콘을 쓰고 흰 글자가 읽힌다', () => {
  const rule = (k) => new RegExp(`\\.tier\\[data-tier="${k}"\\]\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? '';
  const mine = rule(PACKAGE_GROUP.key);
  const base = /--tier:\s*(#[0-9a-f]{6})/.exec(mine)[1];
  const emblem = /--emblem:\s*(url\([^;]*\));/.exec(mine)[1];
  for (const k of ['premium', 'luxury', 'ultra']) { assert.ok(!rule(k).includes(base)); assert.ok(!rule(k).includes(emblem)); }
  const c = [1, 3, 5].map((i) => parseInt(base.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  assert.ok(1.05 / (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2] + 0.05) >= 4.5);
});

test('기간: 크루즈 일정과 패키지 전체 일정 어느 쪽으로 찾아도 나온다', () => {
  const sale = (id, group, line, date, title) => ({ id, group, line, date, title, route: null });
  const data = { items: [
    sale(1, 'alaska', '홀랜드 아메리카', '2027-06-10', '알래스카 크루즈 8박10일'), // 크루즈는 7박8일
    sale(2, 'korea', 'MSC', '2027-06-20', '[6월 20일 MSC] 갓성비 크루즈 3박4일 (크루즈 ONLY)'),
    sale(3, 'korea', '포낭', '2027-05-17', '[5월 17일 포낭] 럭셔리 크루즈 3박4일 + (B) 대만여행 1박2일'), // 모두 4박5일
  ] };
  const ids = (q) => matchPackages(data, q, '2026-12-31', core).map((i) => i.id);
  const alaska = { regions: ['alaska'], brands: ['hal', 'disney'] };
  assert.deepEqual(ids({ ...alaska, nights: 'N1_7' }), [1]);
  assert.deepEqual(ids({ ...alaska, nights: 'N8_10' }), [1]);
  assert.deepEqual(ids({ regions: ['korea'], nights: 'N1_7' }), [2, 3]);
  assert.deepEqual(ids({ regions: ['korea'], nights: 'N8_10' }), []);
});

test('출발지: 항공이 든 상품은 인천과 현지 승선 도시 어느 쪽으로 찾아도 나오고, 인천에서 배가 떠나는 상품이 먼저다', () => {
  const sale = (id, group, line, title, route) => ({ id, group, line, date: '2027-06-10', title, route });
  const data = { items: [
    sale(1, 'alaska', '홀랜드 아메리카', '2027 캐나다 밴쿠버 직항 8박10일 프리미엄 알래스카크루즈 패키지', '알래스카'),
    sale(2, 'korea', 'MSC', '갓성비 크루즈 3박4일', '인천 출발 · 대만'), sale(3, 'korea', '포낭', '럭셔리 크루즈 3박4일', '부산 출발 · 대만'),
  ] };
  const ids = (q) => matchPackages(data, q, '2026-12-31', core).map((i) => i.id);
  assert.deepEqual(ids({ embarks: ['밴쿠버'] }), [1]);
  assert.deepEqual(ids({ embarks: ['인천'] }), [2, 1]);
  assert.deepEqual(ids({ embarks: ['인천'], regions: ['korea'] }), [2]);
  assert.deepEqual(ids({ embarks: ['인천'], regions: ['alaska'] }), [1]);
  assert.deepEqual(ids({ embarks: ['부산'] }), [3]);
  assert.deepEqual(data.items.map(packagePorts), [['밴쿠버', '인천'], ['인천'], ['부산']]);
});

test('북유럽(MSC)과 타히티 상품도 크루즈·패키지 기간과 인천·현지 출발지로 모두 찾는다', () => {
  const data = { items: [
    { id: 1, group: 'northern-europe', line: 'MSC', date: '2027-07-09', title: '2027 덴마크 코펜하겐 직항 8박11일 북유럽크루즈 패키지', route: '북유럽' },
    { id: 2, group: 'tahiti', line: '폴 고갱', date: '2027-12-03', title: '2027 럭셔리 타히티 9박 11일 크루즈 패키지', route: '프렌치 폴리네시아 타히티' },
  ] };
  const ids = (q) => matchPackages(data, q, '2026-12-31', core).map((i) => i.id);
  for (const nights of ['N1_7', 'N8_10']) assert.deepEqual(ids({ nights }), [1, 2], nights);
  assert.deepEqual(ids({ embarks: ['코펜하겐'] }), [1]);
  assert.deepEqual(ids({ embarks: ['파페에테'] }), [2]);
  assert.deepEqual(ids({ embarks: ['인천'] }), [1, 2]);
  assert.deepEqual(ids({ brands: ['msc'] }), [1]);
});
