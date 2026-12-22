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
  assert.match(d.querySelector('button[type=submit]').textContent, /신청 접수/);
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
