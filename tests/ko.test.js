import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { toKo, toKoPortLoose } from '../src/ko.js';
import { CARNIVAL } from '../src/adapters/carnival.js';
import { PONANT_SHIPS, PG_SHIP_NAME } from '../src/adapters/ponant.js';

const load = (n) => JSON.parse(fs.readFileSync(new URL(`./fixtures/${n}.json`, import.meta.url), 'utf8'));
const clean = (s) => String(s).split('#@#')[0].trim();
const hasHangul = (s) => /[가-힣]/.test(s);

test('toKo translates known ships', () => {
  assert.equal(toKo('ship', 'Eurodam'), '유로담');
  assert.equal(toKo('ship', 'Le Paul Gauguin'), '폴 고갱');
});

test('toKo returns the original text for unknown names', () => {
  assert.equal(toKo('ship', 'Some New Ship'), 'Some New Ship');
  assert.equal(toKo('port', 'Nowhere, Atlantis'), 'Nowhere, Atlantis');
});

test('toKo maps region keys to Korean labels', () => {
  assert.equal(toKo('region', 'alaska'), '알래스카');
});

test('every ship the adapters can filter on has a Korean name', () => {
  const names = [...Object.keys(CARNIVAL.hal.ships), ...Object.keys(CARNIVAL.sbn.ships), ...Object.keys(PONANT_SHIPS), PG_SHIP_NAME];
  for (const n of names) assert.ok(hasHangul(toKo('ship', n)), `ship missing: ${n}`);
});

test('every ship and port in the captured fixtures has a Korean name', () => {
  const ships = new Set();
  const ports = new Set();
  for (const n of ['hal', 'sbn']) {
    const j = load(n);
    for (const d of [...j.response.docs, ...Object.values(j.expanded).flatMap((e) => e.docs)]) {
      ships.add(clean(d.shipName)); ports.add(clean(d.embarkPortName)); ports.add(clean(d.disembarkPortName));
    }
  }
  for (const n of ['ponant', 'pg']) {
    for (const p of load(n).response.products) { ships.add(p.ship); ports.add(p.from); ports.add(p.to); }
  }
  for (const s of ships) assert.ok(hasHangul(toKo('ship', s)), `ship missing: ${s}`);
  for (const p of ports) assert.ok(hasHangul(toKo('port', p)), `port missing: ${p}`);
});

test('toKoPortLoose: 사전에 없는 표기여도 같은 도시가 사전에 있으면 한글 도시명으로 바꾼다', () => {
  assert.equal(toKoPortLoose('Barcelona (Spain)'), '바르셀로나');
  assert.equal(toKoPortLoose('Dubrovnik (Croatia)'), '두브로브니크');
});

test('toKoPortLoose: 정확히 일치하는 항목이 있으면 그걸 쓰고, 모르는 이름·이미 한글인 값은 그대로 둔다', () => {
  assert.equal(toKoPortLoose('Miami, Florida, US'), '마이애미, 플로리다');
  assert.equal(toKoPortLoose('Nowhereville (Nowhere)'), 'Nowhereville (Nowhere)');
  assert.equal(toKoPortLoose('시드니(호주)'), '시드니(호주)');
});

test('출발지 목록에 영어로 남던 도시도 원어 발음 기준 한글로 나온다', () => {
  const cases = {
    'Greenwich (London), England, United Kingdom': '그리니치(런던), 영국',
    'St Johns, Newfoundland, Canada': '세인트존스, 뉴펀들랜드(캐나다)',
    'Las Palmas de Gran Canaria, Canary Islands (Spain)': '라스팔마스데그란카나리아, 카나리아 제도(스페인)',
    'Vieux Fort (Saint Lucia)': '비외포르(세인트루시아)',
    'Walvis Bay (Namibia)': '월비스베이(나미비아)',
    'Longyearbyen, Spitsbergen (Norway)': '롱위에아르뷔엔, 스피츠베르겐(노르웨이)',
    'Saint Pierre Island, Saint Pierre and Miquelon (France)': '생피에르 섬, 생피에르미클롱(프랑스)',
    'Phuket (Thailand)': '푸껫(태국)',
    'La Romana (Dominican Republic)': '라로마나(도미니카 공화국)',
    'Leixões - Porto (Portugal)': '레이쇠스 - 포르투(포르투갈)',
  };
  for (const [en, ko] of Object.entries(cases)) assert.equal(toKoPortLoose(en), ko, en);
});

test('자주 나오는 기항지(일정표)도 한글 표기가 있다', () => {
  assert.ok(/[가-힣]/.test(toKo('port', 'RelaxAway Half Moon Cay, Bahamas')));
  assert.ok(/[가-힣]/.test(toKo('port', 'Grundarfjordur, Iceland')));
});

import { relocalizeData } from '../src/options.js';

test('홀랜드 선박명은 미국식 발음으로 쓴다(웨스터담 등)', () => {
  assert.equal(toKo('ship', 'Westerdam'), '웨스터담');
  assert.equal(toKo('ship', 'Nieuw Amsterdam'), '뉴 암스테르담');
  assert.equal(toKo('ship', 'Nieuw Statendam'), '뉴 스타텐담');
  assert.equal(toKo('ship', 'Zuiderdam'), '자이더담');
  for (const old of ['베스터담', '니우 암스테르담', '니우 스타텐담', '자위더담']) {
    assert.ok(!Object.values(JSON.parse(JSON.stringify({ a: ['Westerdam', 'Nieuw Amsterdam', 'Nieuw Statendam', 'Zuiderdam'].map((n) => toKo('ship', n)) }))).flat().includes(old), old);
  }
});

test('이미 저장된 데이터의 선박 표기도 shipKey 기준으로 최신 사전에 맞춘다', () => {
  const data = { months: { '2027-05': { results: [{ shipKey: 'Westerdam', ship: '베스터담', embark: '밴쿠버', departures: [{ date: '2027-05-09', shipKey: 'Nieuw Amsterdam', ship: '니우 암스테르담' }, { date: '2027-05-16' }] }] } } };
  relocalizeData(data);
  const r = data.months['2027-05'].results[0];
  assert.equal(r.ship, '웨스터담');
  assert.equal(r.departures[0].ship, '뉴 암스테르담');
  assert.equal(r.departures[1].ship, undefined);
});
