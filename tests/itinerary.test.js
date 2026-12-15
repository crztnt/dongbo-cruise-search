import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseItinerary, localizeItinerary, itineraryFetchUrl, ITINERARY_VERSION } from '../src/itinerary.js';

const row = (title, dates, arrivalTime = '', departTime = '') => ({ title, itineraryDate: dates, arrivalTime, departTime });
const carnivalJson = (items) => JSON.stringify({ itineraryListItems: items });

test('HAL: 지도 주소는 상품 코드로 만들고, 기항지는 일차(offset)·입출항 시각과 함께 읽는다', () => {
  const it = parseItinerary('hal', carnivalJson([
    row('Fort Lauderdale, Florida, US', ['Jan 02, 2027'], '', '16:00'),
    row('RelaxAway Half Moon Cay, Bahamas', ['Jan 03, 2027'], '09:00', '17:00'),
  ]), 'C7W10A');
  assert.equal(it.v, ITINERARY_VERSION);
  assert.equal(it.mapUrl, 'https://www.hollandamerica.com/content/dam/hal/maps/C7W10A/C7W10A_tablet_2x.jpg');
  assert.deepEqual(it.stops, [
    { offset: 0, port: 'Fort Lauderdale, Florida, US', arrive: null, depart: '16:00' },
    { offset: 1, port: 'RelaxAway Half Moon Cay, Bahamas', arrive: '09:00', depart: '17:00' },
  ]);
});

test('SBN: 해상 항해일 범위는 offset~offsetEnd 로, 이름 끝 공백은 지운다', () => {
  const it = parseItinerary('sbn', carnivalJson([
    row('Singapore', ['Dec 21, 2026'], '', '21:00'),
    row('Days at Sea\r\n', ['Dec 22, 2026', 'Dec 23, 2026']),
    row('Bangkok, Thailand', ['Dec 24, 2026'], '07:00', ''),
  ]), 'O6I14D');
  assert.equal(it.mapUrl, 'https://www.seabourn.com/content/dam/sbn/maps/O6I14D/O6I14D_tablet_2x.jpg');
  assert.deepEqual(it.stops[1], { offset: 1, offsetEnd: 2, port: 'Days at Sea', arrive: null, depart: null });
  assert.equal(it.stops[2].offset, 3);
});

test('Carnival: 월 말일을 넘어가는 날짜도 일수 차이로 계산한다', () => {
  const it = parseItinerary('hal', carnivalJson([row('A', ['Dec 30, 2026']), row('B', ['Jan 02, 2027'])]), 'X1');
  assert.equal(it.stops[1].offset, 3);
});

test('Carnival: 상품 코드에 이상한 문자가 있으면 지도 주소를 만들지 않는다', () => {
  assert.equal(parseItinerary('hal', carnivalJson([row('A', ['Jan 02, 2027'])]), '../x?y').mapUrl, null);
});

test('Carnival: 읽을 수 없거나 비어 있으면 null', () => {
  assert.equal(parseItinerary('hal', '<html></html>', 'C7W10A'), null);
  assert.equal(parseItinerary('hal', carnivalJson([]), 'C7W10A'), null);
});

test('itineraryFetchUrl: HAL·SBN 은 일정 JSON 주소로, 포낭은 상세 페이지 그대로', () => {
  assert.equal(
    itineraryFetchUrl('hal', 'https://www.hollandamerica.com/en/find-a-cruise/c7w10a/y710'),
    'https://www.hollandamerica.com/bin/carnival/hal/global/en/find-a-cruise/c7w10a/y710/itinerarylistview.v2.json');
  assert.equal(
    itineraryFetchUrl('sbn', 'https://www.seabourn.com/en/find-a-cruise/o6i14d/7681'),
    'https://www.seabourn.com/bin/carnival/sbn/global/en/find-a-cruise/o6i14d/7681/itinerarylistview.v2.json');
  assert.equal(itineraryFetchUrl('ponant', 'https://au.ponant.com/x-eg1-10'), 'https://au.ponant.com/x-eg1-10');
  assert.equal(itineraryFetchUrl('hal', 'https://www.hollandamerica.com/other'), null);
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

test('Ponant: 지도 이미지와 일자별 기항지(일차, 도착·출발 시각, 설명)를 읽는다', () => {
  const it = parseItinerary('ponant', rscHtml(ponantPayload), 'EG161226');
  assert.equal(it.v, ITINERARY_VERSION);
  assert.equal(it.mapUrl, 'https://media.ponant.com/media/8350850.jpg');
  assert.equal(it.stops.length, 3);
  assert.deepEqual(it.stops[0], { offset: 0, port: 'Fort-de-France', arrive: null, depart: '21:30', text: 'Bay of Fort.' });
  assert.deepEqual(it.stops[1], { offset: 1, port: 'Antigua', arrive: '12:00', depart: '20:30', text: 'Beaches & forest.' });
  assert.equal(it.stops[2].offset, 7);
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

test('localizeItinerary: 사전에 있는 기항지에만 portKo 를 붙인다', () => {
  const it = localizeItinerary({ mapUrl: null, stops: [{ offset: 0, port: 'Miami, Florida, US' }, { offset: 1, port: 'Nowhereville' }] });
  assert.equal(it.stops[0].portKo, '마이애미, 플로리다');
  assert.equal('portKo' in it.stops[1], false);
});

test('localizeItinerary: 해상 항해일은 한글로 보여 준다', () => {
  const it = localizeItinerary({ mapUrl: null, stops: [{ offset: 1, port: 'Days at Sea' }] });
  assert.equal(it.stops[0].portKo, '해상 항해');
});
