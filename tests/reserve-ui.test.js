import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { JSDOM } from 'jsdom';
import { renderCard } from '../public/render.js';
import { sailingFromQuery } from '../public/reserve-core.js';

const doc = new JSDOM('<!doctype html><body></body>').window.document;
const base = {
  brand: 'pg', id: '1', name: 'Society Islands & The Tuamotus', ship: '폴 고갱', embark: '파페에테', disembark: '파페에테', nights: 11, currency: 'AUD',
  departures: [{ date: '2027-07-24', price: 13130 }, { date: '2027-09-25', price: null }], url: 'https://x.example/a', fetchedAt: '2026-12-22T00:00:00Z',
};

test('카드: 각 출발일 줄의 요금 뒤에 "예약하기" 링크가 있고, 그 출발일 정보를 예약 신청 페이지로 넘긴다', () => {
  const card = renderCard(base, doc);
  const rows = [...card.querySelectorAll('.departures .departure')];
  assert.equal(rows.length, 2);
  rows.forEach((row) => {
    const kids = [...row.children].map((c) => c.className.split(' ')[0]);
    assert.deepEqual(kids, ['dep-date', 'dep-price', 'dep-reserve'], '요금 바로 뒤에 예약하기');
  });
  const a = rows[0].querySelector('a.dep-reserve');
  assert.equal(a.textContent, '예약하기');
  const s = sailingFromQuery(new URL(a.getAttribute('href'), 'https://h/').search);
  assert.equal(s.date, '2027-07-24');
  assert.equal(s.price, '13130');
  assert.equal(s.name, 'Society Islands & The Tuamotus');
  assert.match(a.getAttribute('aria-label'), /2027.*예약하기|예약하기.*2027/);
  const noPrice = rows[1].querySelector('a.dep-reserve');
  assert.ok(noPrice, '요금이 없는 출발일도 예약 신청은 할 수 있다');
  assert.equal(sailingFromQuery(new URL(noPrice.getAttribute('href'), 'https://h/').search).price, '');
});

test('카드: 임베드 모드에서는 예약 신청 주소에도 embed=1 을 붙여 같은 모양으로 열린다', () => {
  const d = new JSDOM('<!doctype html><body class="embed"></body>').window.document;
  const a = renderCard(base, d).querySelector('a.dep-reserve');
  assert.equal(new URL(a.getAttribute('href'), 'https://h/').searchParams.get('embed'), '1');
  const plain = renderCard(base, doc).querySelector('a.dep-reserve');
  assert.equal(new URL(plain.getAttribute('href'), 'https://h/').searchParams.has('embed'), false);
});

const page = fs.readFileSync(new URL('../public/reserve.html', import.meta.url), 'utf8');
const css = fs.readFileSync(new URL('../public/reserve.css', import.meta.url), 'utf8');

test('예약 신청 페이지: 필수 입력 항목 6가지와 동의·접수 버튼이 있다', () => {
  const d = new JSDOM(page).window.document;
  for (const [sel, label] of [
    ['#applicantName', /신청자 성명/], ['#applicantPhone', /신청자 연락처/], ['#applicantEmail', /신청자 이메일/],
  ]) {
    const el = d.querySelector(sel);
    assert.ok(el && el.required, sel + ' 필수');
    assert.match(d.querySelector(`label[for="${el.id}"]`).textContent, label);
  }
  assert.equal(d.querySelector('#applicantPhone').getAttribute('inputmode'), 'tel');
  assert.equal(d.querySelector('#applicantEmail').type, 'email');
  assert.ok(d.querySelector('template#passenger-tpl'), '승객 입력 한 묶음 템플릿');
  const tpl = d.querySelector('template#passenger-tpl').content;
  assert.match(tpl.textContent, /탑승 승객 여권 영문 성명/);
  assert.match(tpl.textContent, /탑승 승객 성별/);
  assert.match(tpl.textContent, /탑승 승객 생년월일/);
  assert.equal(tpl.querySelectorAll('input[type=radio]').length, 2);
  assert.ok(d.querySelector('#add-passenger'));
  assert.ok(d.querySelector('#consent'));
  assert.match(d.querySelector('#reserve-form button[type=submit]').textContent, /신청 접수/);
  assert.ok(d.querySelector('input[name=website]'), '봇 걸러내는 숨은 칸');
  assert.ok(d.querySelector('#sailing-summary'));
  assert.match(page, /여권번호|결제/, '여권번호·결제 정보는 받지 않는다는 안내');
  assert.ok(d.querySelector('script[src="embed.js"]') && d.querySelector('script[type=module][src="reserve.js"]'));
});

test('예약 신청 페이지: 스타일이 있고, 모바일에서 한 줄에 넘치지 않는다', () => {
  assert.match(css, /\.dep-reserve\b/);
  assert.match(css, /\.reserve-form\b/);
  assert.match(css, /\.pax-card\b/);
  assert.match(css, /@media \(max-width:\s*720px\)[\s\S]*\.pax-grid/);
});

test('두 페이지 모두 reserve.css 를 불러온다', () => {
  for (const f of ['index.html', 'reserve.html']) assert.match(fs.readFileSync(new URL('../public/' + f, import.meta.url), 'utf8'), /href="reserve\.css"/);
});

test('예약 신청 스크립트: 접수 주소는 Supabase cruise-reserve 함수이고, 접수 성공 전에는 완료 화면을 보여 주지 않는다', () => {
  const js = fs.readFileSync(new URL('../public/reserve.js', import.meta.url), 'utf8');
  assert.match(js, /functions\/v1\/cruise-reserve/);
  assert.match(js, /fetch\(/);
  assert.match(js, /res\.ok|\.ok\b/);
});

test('성별 선택: "남/여" 는 동그라미와 글자가 한 줄에 놓이고(.field label 규칙에 덮이지 않게), 입력칸과 같은 높이를 쓴다', () => {
  const dom = new JSDOM(page);
  const d = dom.window.document;
  const style = d.createElement('style'); style.textContent = css; d.head.append(style);
  d.querySelector('form').append(d.querySelector('template#passenger-tpl').content.cloneNode(true));
  for (const el of d.querySelectorAll('form .radio')) {
    const s = dom.window.getComputedStyle(el);
    assert.match(s.display, /^(inline-)?flex$/); // 부모가 flex 라 inline-flex 는 flex 로 계산된다
    assert.equal(s.flexDirection, 'row');
    assert.equal(s.marginBottom, '0px');
    assert.equal(s.minHeight, '48px');
  }
});

test('생년월일: 숫자 8자리를 치면 "YYYY년 MM월 DD일" 로 바꾸고, 접수할 때는 YYYY-MM-DD 로 보낸다', async () => {
  const { formatBirth, birthToIso } = await import('../public/reserve-core.js');
  for (const v of ['20000331', '2000-03-31', '2000.03.31', '2000/03/31', '2000년 3월 31일', '2000년 03월 31']) assert.equal(formatBirth(v), '2000년 03월 31일', v);
  for (const v of ['', '2000', '200003', '2000년 03월', '000331', 'abc']) assert.equal(formatBirth(v), v, '덜 입력했거나 알 수 없는 값은 그대로: ' + v);
  assert.equal(birthToIso('2000년 03월 31일'), '2000-03-31');
  assert.equal(birthToIso('20000331'), '2000-03-31');
  assert.equal(birthToIso('000331'), '000331', '모르는 값은 그대로 보내 검사에서 걸리게');
  const js = fs.readFileSync(new URL('../public/reserve.js', import.meta.url), 'utf8');
  assert.match(js, /birth\.addEventListener\('input'/);
  assert.match(js, /birthToIso\(/);
  assert.match(js, /\^\\d\{8\}\$/, '치는 중 자동 변환은 숫자 8자리일 때만(지우기가 막히지 않게)');
  const tpl = new JSDOM(page).window.document.querySelector('template#passenger-tpl').content;
  assert.ok(Number(tpl.querySelector('[data-f=birthDate]').getAttribute('maxlength')) >= 14);
});

test('연락처: 숫자만 입력하면 010-0000-0000 형식으로 바꾼다(국제번호 등 다른 입력은 그대로)', async () => {
  const { formatPhone } = await import('../public/reserve-core.js');
  assert.equal(formatPhone('01011112323'), '010-1111-2323');
  assert.equal(formatPhone('010'), '010');
  assert.equal(formatPhone('0101111'), '010-1111');
  assert.equal(formatPhone('010111123'), '010-1111-23');
  assert.equal(formatPhone('010-1111-2323'), '010-1111-2323');
  assert.equal(formatPhone('010-1111-232'), '010-1111-232', '지우는 중에도 자연스럽게');
  assert.equal(formatPhone('0212345678'), '02-1234-5678');
  assert.equal(formatPhone('021234567'), '02-123-4567');
  assert.equal(formatPhone('0311234567'), '031-123-4567');
  assert.equal(formatPhone('+82 10 1111 2323'), '+82 10 1111 2323');
  assert.equal(formatPhone('010111123234444'), '010111123234444', '너무 긴 값은 건드리지 않고 검사에서 걸리게');
  assert.match(fs.readFileSync(new URL('../public/reserve.js', import.meta.url), 'utf8'), /formatPhone\(/);
});

test('생년월일: 칸 아래에 "생년월일 8자리" 부가 설명이 있고 입력칸에 연결된다', () => {
  const tpl = new JSDOM(page).window.document.querySelector('template#passenger-tpl').content;
  const hint = tpl.querySelector('.field-hint');
  assert.ok(hint);
  assert.match(hint.textContent, /생년월일 8자리/);
  assert.match(fs.readFileSync(new URL('../public/reserve.js', import.meta.url), 'utf8'), /aria-describedby/);
});

test('객실: 객실 수·객실 타입 선택칸이 있고 필수가 아니다', () => {
  const d = new JSDOM(page).window.document;
  for (const [id, label] of [['rooms', /객실 수/], ['roomType', /객실 타입/]]) {
    const el = d.querySelector('select#' + id);
    assert.ok(el, id);
    assert.equal(el.required, false);
    assert.equal(el.options[0].value, '', '처음에는 선택 안 함');
    assert.match(d.querySelector(`label[for="${id}"]`).textContent, label);
  }
  assert.equal(d.querySelectorAll('select#rooms option').length, 9);
  assert.deepEqual([...d.querySelectorAll('select#roomType option')].map((o) => o.value), ['', 'inside', 'oceanview', 'balcony', 'suite']);
  const js = fs.readFileSync(new URL('../public/reserve.js', import.meta.url), 'utf8');
  assert.match(js, /rooms: f\.rooms\.value/);
  assert.match(js, /roomType: f\.roomType\.value/);
  assert.deepEqual([...d.querySelectorAll('select#roomType option')].slice(1).map((o) => o.textContent.trim()), ['인사이드', '오션뷰', '발코니', '스위트']);
  assert.doesNotMatch(js, /option\[value=inside\]/, '네 가지를 모든 선사에 그대로 보여 준다');
});

test('객실: 섹션에 최종 요금 변동 안내 문구가 있다', () => {
  const d = new JSDOM(page).window.document;
  const sec = d.querySelector('#h-room').closest('section');
  assert.match(sec.textContent, /최종 요금은 객실 타입 \/ 객실 수 확정 요건에 따라 변경됩니다/);
});

test('생년월일: 없는 날짜(99월 99일)나 덜 입력한 값은 바로 알려 주고, 올바르거나 비어 있으면 알림이 없다', async () => {
  const { birthError } = await import('../public/reserve-core.js');
  const today = new Date('2026-12-24T00:00:00Z');
  for (const v of ['1999년 99월 99일', '19999999', '2001년 02월 29일', '2030년 01월 01일', '1850년 01월 01일', '199905']) assert.match(birthError(v, today), /생년월일/, v);
  for (const v of ['', '2000년 03월 31일', '20000229', '1980-05-17']) assert.equal(birthError(v, today), '', v);
  assert.match(fs.readFileSync(new URL('../public/reserve.js', import.meta.url), 'utf8'), /birthError\(/);
});

test('생년월일: 칸이 "YYYY년 MM월 DD일" 전체를 담을 만큼 넓다', () => {
  assert.match(css, /\.pax-grid\s*\{[^}]*minmax\(12em/);
});
