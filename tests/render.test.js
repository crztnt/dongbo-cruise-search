import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { renderCard, renderStatus, formatPrice, formatDate } from '../public/render.js';

const doc = new JSDOM('<!doctype html><body></body>').window.document;
const base = {
  brand: 'hal', id: '1', name: '10-Day Classic Denali', ship: '유로담', embark: '페어뱅크스', disembark: '밴쿠버', nights: 10,
  departures: [{ date: '2028-05-25', price: 2864 }, { date: '2028-06-08', price: null }], currency: 'USD', priceNote: '요금 확인 필요',
  url: 'https://www.hollandamerica.com/en/find-a-cruise/a/b', fetchedAt: '2026-12-14T00:00:00Z',
};

test('formatPrice shows currency-specific symbols', () => {
  assert.equal(formatPrice(2864, 'USD'), '$2,864');
  assert.equal(formatPrice(8370, 'AUD'), 'AU$8,370');
  assert.equal(formatPrice(null, 'USD'), '요금 확인 필요');
});

test('formatDate prints Korean dates without timezone shifts', () => {
  assert.equal(formatDate('2028-05-25'), '2028년 5월 25일');
  assert.equal(formatDate('2027-01-01'), '2027년 1월 1일');
});

test('renderCard escapes hostile text from other sites', () => {
  const card = renderCard({ ...base, name: '<img src=x onerror=alert(1)>', ship: '<script>alert(1)</script>' }, doc);
  assert.equal(card.querySelector('img'), null);
  assert.equal(card.querySelector('script'), null);
  assert.ok(card.textContent.includes('<img src=x onerror=alert(1)>'));
});

test('renderCard shows a price for each departure and a note when missing', () => {
  const card = renderCard(base, doc);
  const text = card.textContent;
  assert.ok(text.includes('$2,864'));
  assert.ok(text.includes('2028년 5월 25일'));
  assert.ok(text.includes('요금 확인 필요'));
  assert.ok(text.includes('10박'));
  assert.ok(text.includes('유로담'));
});

test('renderCard links to the official page safely', () => {
  const a = renderCard(base, doc).querySelector('a');
  assert.equal(a.getAttribute('href'), base.url);
  assert.equal(a.getAttribute('target'), '_blank');
  assert.match(a.getAttribute('rel'), /noopener/);
});

test('renderCard refuses non-https links', () => {
  const card = renderCard({ ...base, url: 'javascript:alert(1)' }, doc);
  assert.equal(card.querySelector('a'), null);
});

test('renderCard states that prices follow the official site and vary', () => {
  assert.match(renderCard(base, doc).textContent, /공식 사이트 기준/);
});

test('renderStatus covers each state with the right message and link', () => {
  const link = 'https://example.com/x';
  const t = (e) => renderStatus(e, doc);
  assert.match(t({ brand: 'hal', status: 'empty' }).textContent, /조건에 맞는 크루즈가 없습니다/);
  assert.match(t({ brand: 'hal', status: 'error', link }).textContent, /조회하지 못했습니다/);
  assert.equal(t({ brand: 'hal', status: 'error', link }).querySelector('a').getAttribute('href'), link);
  assert.match(t({ brand: 'hal', status: 'timeout', link }).textContent, /시간이 오래 걸려/);
  assert.match(t({ brand: 'hal', status: 'unsupported', link, notice: '이 선사는 선박을 지원하지 않아 제외했습니다' }).textContent, /지원하지 않아/);
  assert.match(t({ brand: 'msc', status: 'linkout', link }).textContent, /공식 사이트에서 직접 검색/);
  assert.match(t({ brand: 'hal', status: 'loading' }).textContent, /조회 중/);
});

test('renderStatus never turns a bad link into a clickable anchor', () => {
  assert.equal(renderStatus({ brand: 'msc', status: 'linkout', link: 'javascript:alert(1)' }, doc).querySelector('a'), null);
});

test('renderStatus partial tells the user results are incomplete and links to the official site', () => {
  const s = renderStatus({ brand: 'hal', status: 'partial', link: 'https://example.com/x' }, doc);
  assert.match(s.textContent, /일부만 표시/);
  assert.equal(s.querySelector('a').getAttribute('href'), 'https://example.com/x');
});

test('renderCard labels a departure that sails on another ship', () => {
  const card = renderCard({ ...base, departures: [{ date: '2028-05-25', price: 100 }, { date: '2028-06-08', price: 200, ship: '르 보레알' }] }, doc);
  assert.ok(card.textContent.includes('르 보레알'));
});
