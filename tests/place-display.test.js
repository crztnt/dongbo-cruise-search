import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { placeLabel } from '../public/place-display.js';
import { renderCard } from '../public/render.js';
import { JSDOM } from 'jsdom';

test('placeLabel: 도시명과 국가명만 "도시, 국가" 로 보여 준다(지역·보조 도시 이름은 뺀다)', () => {
  assert.equal(placeLabel('포트로더데일, 플로리다(미국)'), '포트로더데일, 미국');
  assert.equal(placeLabel('시드니(호주)'), '시드니, 호주');
  assert.equal(placeLabel('케이프타운, 남아프리카공화국'), '케이프타운, 남아프리카공화국');
  assert.equal(placeLabel('산안토니오(산티아고), 칠레'), '산안토니오, 칠레');
  assert.equal(placeLabel('사우샘프턴(런던)(영국)'), '사우샘프턴, 영국');
  assert.equal(placeLabel('리스(에든버러), 스코틀랜드(영국)'), '리스, 영국');
  assert.equal(placeLabel('프랑스령 폴리네시아'), '프랑스령 폴리네시아');
});

test('placeLabel: 국가 없이 지역만 있는 경우(플로리다·알래스카)는 미국으로, 도시만 있는 경우는 도시 사전으로 국가를 붙인다', () => {
  assert.equal(placeLabel('마이애미, 플로리다'), '마이애미, 미국');
  assert.equal(placeLabel('페어뱅크스, 알래스카'), '페어뱅크스, 미국');
  assert.equal(placeLabel('런던'), '런던, 영국');
  assert.equal(placeLabel('빅토리아'), '빅토리아, 세이셸');
  assert.equal(placeLabel('부산'), '부산, 대한민국');
  assert.equal(placeLabel('싱가포르'), '싱가포르', '도시와 국가가 같으면 한 번만');
  assert.equal(placeLabel('모르는도시'), '모르는도시', '모르면 도시명만(국가를 지어내지 않는다)');
  assert.equal(placeLabel(''), '');
  assert.equal(placeLabel(undefined), '');
});

test('placeLabel: 국가 없이 "파페에테" 만 수집돼도 국가를 붙인다', () => {
  assert.equal(placeLabel('파페에테'), '파페에테, 프랑스령 폴리네시아');
});

test('placeLabel: 수집된 모든 출발·도착지가 괄호 없이 "도시, 국가" (또는 싱가포르) 로 나온다', (t) => {
  const all = new Set();
  for (const b of ['hal', 'sbn', 'ponant', 'pg']) {
    const d = JSON.parse(fs.readFileSync(new URL(`../public/data/${b}.json`, import.meta.url), 'utf8'));
    for (const m of Object.values(d.months)) for (const r of m.results) for (const k of ['embark', 'disembark']) if (r[k]) all.add(r[k]);
  }
  assert.ok(all.size > 100);
  const bad = [];
  const unknown = []; // 국가 사전에 없는 새 도시: 도시명만 보이므로 배포를 막지 않고 경고만 남긴다
  for (const v of all) {
    const out = placeLabel(v);
    const parts = out.split(', ');
    if (/[()]/.test(out) || /플로리다|알래스카/.test(out) || parts.length > 2) bad.push(`${v} -> ${out}`);
    else if (parts.length === 1 && out !== '싱가포르') unknown.push(out);
  }
  assert.deepEqual(bad, []);
  if (unknown.length) {
    t.diagnostic(`국가를 모르는 도시: ${unknown.join(', ')}`);
    console.log(`::warning::public/place-display.js 의 CITY_COUNTRY 에 추가해 주세요: ${unknown.join(', ')}`);
  }
});

test('renderCard: 카드의 출발→도착 줄은 도시와 국가만 보여 준다', () => {
  const doc = new JSDOM('<!doctype html><body></body>').window.document;
  const card = renderCard({ brand: 'hal', id: '1', name: 'x', ship: '유로담', nights: 7, embark: '포트로더데일, 플로리다(미국)', disembark: '나소', departures: [], currency: 'USD', url: 'https://example.com/' }, doc);
  assert.equal(card.querySelector('.card-route').textContent, '포트로더데일, 미국 → 나소, 바하마');
});
