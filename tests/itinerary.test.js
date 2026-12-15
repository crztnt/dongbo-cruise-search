import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseItinerary } from '../src/itinerary.js';

const ld = (ports) => JSON.stringify({
  '@type': 'TouristTrip',
  itinerary: { '@type': 'ItemList', itemListElement: ports.map((name, i) => ({ '@type': 'ListItem', position: i + 1, item: { '@type': 'Place', name } })) },
});
const carnivalHtml = (ports) => `<html><head><script type="application/ld+json">${ld(ports)}</script></head><body></body></html>`;

test('HAL: 지도 주소는 상품 코드로 만들고 기항지는 JSON-LD 순서대로 읽는다', () => {
  const it = parseItinerary('hal', carnivalHtml(['Fort Lauderdale, Florida, US', 'Cozumel, Mexico']), 'C7W10A');
  assert.equal(it.mapUrl, 'https://www.hollandamerica.com/content/dam/hal/maps/C7W10A/C7W10A_tablet_2x.jpg');
  assert.deepEqual(it.stops, [
    { day: null, port: 'Fort Lauderdale, Florida, US' },
    { day: null, port: 'Cozumel, Mexico' },
  ]);
});

test('SBN: seabourn.com 의 지도 주소를 쓴다', () => {
  const it = parseItinerary('sbn', carnivalHtml(['Bangkok, Thailand']), 'O6I14D');
  assert.equal(it.mapUrl, 'https://www.seabourn.com/content/dam/sbn/maps/O6I14D/O6I14D_tablet_2x.jpg');
});

test('Carnival: 상품 코드에 이상한 문자가 있으면 지도 주소를 만들지 않는다', () => {
  const it = parseItinerary('hal', carnivalHtml(['A']), '../x?y');
  assert.equal(it.mapUrl, null);
});

test('Carnival: JSON-LD 가 없으면 null', () => {
  assert.equal(parseItinerary('hal', '<html></html>', 'C7W10A'), null);
});

const rscHtml = (payload) => {
  const chunk = JSON.stringify(payload).slice(1, -1);
  return `<html><script>self.__next_f.push([1,"${chunk}"])</script></html>`;
};
const ponantPayload = `x{"images":[{"url":"https://media.ponant.com/media/1.jpg","code_type":"PRINCIPALE"},{"id":9,"url":"https://media.ponant.com/media/8350850.jpg","name":"map.jpg","type":"Croisière : Carte","order":"14","code_type":"CROISIERE_CARTE","copyright":null}],"stopovers":[`
  + `{"order":0,"port_name":"Fort-de-France","description":"<p>Bay of <strong>Fort</strong>.</p>","arrival_date":null,"departure_date":"2026-12-16 21:30:00","is_embarkment":true},`
  + `{"order":1,"port_name":"Antigua","description":"<p>Beaches &amp; forest.</p>","arrival_date":"2026-12-17 12:00:00","departure_date":"2026-12-17 20:30:00","is_embarkment":false},`
  + `{"order":2,"port_name":"Fort-de-France","description":"","arrival_date":"2026-12-23 07:00:00","departure_date":null,"is_disembarkment":true}`
  + `],"other":1}`;

test('Ponant: 지도 이미지와 일자별 기항지(도착·출발 시각, 설명)를 읽는다', () => {
  const it = parseItinerary('ponant', rscHtml(ponantPayload), 'EG161226');
  assert.equal(it.mapUrl, 'https://media.ponant.com/media/8350850.jpg');
  assert.equal(it.stops.length, 3);
  assert.deepEqual(it.stops[0], { day: 1, port: 'Fort-de-France', arrive: null, depart: '21:30', text: 'Bay of Fort.' });
  assert.deepEqual(it.stops[1], { day: 2, port: 'Antigua', arrive: '12:00', depart: '20:30', text: 'Beaches & forest.' });
  assert.equal(it.stops[2].day, 8);
  assert.equal(it.stops[2].depart, null);
  assert.equal(it.stops[2].text, '');
});

test('Ponant: 설명의 HTML 태그는 제거해 글자만 남긴다', () => {
  const it = parseItinerary('pg', rscHtml(ponantPayload.replace('Bay of <strong>Fort</strong>.', '<script>alert(1)</script>Hi')), 'EG1');
  assert.ok(!it.stops[0].text.includes('<'));
});

test('Ponant: stopovers 가 없으면 null', () => {
  assert.equal(parseItinerary('ponant', rscHtml('{"a":1}'), 'EG1'), null);
});

test('Ponant: 지도 이미지가 https 가 아니면 버린다', () => {
  const bad = ponantPayload.replace('https://media.ponant.com/media/8350850.jpg', 'javascript:alert(1)');
  assert.equal(parseItinerary('ponant', rscHtml(bad), 'EG1').mapUrl, null);
});

import { localizeItinerary } from '../src/itinerary.js';

test('localizeItinerary: 사전에 있는 기항지에만 portKo 를 붙인다', () => {
  const it = localizeItinerary({ mapUrl: null, stops: [{ day: null, port: 'Miami, Florida, US' }, { day: null, port: 'Nowhereville' }] });
  assert.equal(it.stops[0].portKo, '마이애미, 플로리다');
  assert.equal('portKo' in it.stops[1], false);
});
