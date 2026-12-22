import test from 'node:test';
import assert from 'node:assert/strict';
import { validateReservation, sailingFromQuery, reserveUrl, MAX_PASSENGERS, normalizeReservation } from '../public/reserve-core.js';
import { validateReservation as serverValidate } from '../functions/cruise-reserve/index.js';

const TODAY = new Date('2026-12-22T00:00:00Z');
const good = () => ({
  applicantName: '홍길동', applicantPhone: '010-1234-5678', applicantEmail: 'hong@example.com', consent: true, website: '',
  passengers: [{ passportName: 'HONG GILDONG', gender: 'M', birthDate: '1980-05-17' }],
});

test('validateReservation: 필수 항목을 모두 채우면 통과한다', () => {
  assert.deepEqual(validateReservation(good(), TODAY), { ok: true, errors: {} });
});

const CASES = [
  ['신청자 성명 비어 있음', (d) => { d.applicantName = '  '; }, 'applicantName'],
  ['연락처 형식 오류', (d) => { d.applicantPhone = '12345'; }, 'applicantPhone'],
  ['이메일 형식 오류', (d) => { d.applicantEmail = 'hong@'; }, 'applicantEmail'],
  ['개인정보 동의 안 함', (d) => { d.consent = false; }, 'consent'],
  ['승객 0명', (d) => { d.passengers = []; }, 'passengers'],
  ['승객 너무 많음', (d) => { d.passengers = Array.from({ length: MAX_PASSENGERS + 1 }, () => good().passengers[0]); }, 'passengers'],
  ['여권 영문 성명에 한글', (d) => { d.passengers[0].passportName = '홍길동'; }, 'passengers.0.passportName'],
  ['여권 영문 성명이 한 글자', (d) => { d.passengers[0].passportName = 'H'; }, 'passengers.0.passportName'],
  ['성별 미선택', (d) => { d.passengers[0].gender = ''; }, 'passengers.0.gender'],
  ['생년월일 형식 오류', (d) => { d.passengers[0].birthDate = '1980/05/17'; }, 'passengers.0.birthDate'],
  ['없는 날짜', (d) => { d.passengers[0].birthDate = '1980-02-31'; }, 'passengers.0.birthDate'],
  ['미래 생년월일', (d) => { d.passengers[0].birthDate = '2030-01-01'; }, 'passengers.0.birthDate'],
  ['너무 오래된 생년월일', (d) => { d.passengers[0].birthDate = '1850-01-01'; }, 'passengers.0.birthDate'],
];

for (const [name, mutate, field] of CASES) {
  test(`validateReservation(클라이언트·서버 동일): ${name} → ${field} 오류`, () => {
    const d = good(); mutate(d);
    const c = validateReservation(d, TODAY);
    assert.equal(c.ok, false);
    assert.ok(field in c.errors, JSON.stringify(c.errors));
    const s = serverValidate(d, TODAY);
    assert.equal(s.ok, false);
    assert.ok(field in s.errors, '서버: ' + JSON.stringify(s.errors));
  });
}

test('validateReservation: 승객 여러 명이면 몇 번째 승객 오류인지 알려 준다', () => {
  const d = good(); d.passengers.push({ passportName: 'KIM', gender: 'F', birthDate: '' });
  const r = validateReservation(d, TODAY);
  assert.deepEqual(Object.keys(r.errors), ['passengers.1.passportName', 'passengers.1.birthDate'].filter((k) => k in r.errors));
  assert.ok('passengers.1.birthDate' in r.errors);
});

test('normalizeReservation: 공백 정리, 영문 성명은 대문자로, 입력 안 한 여분 필드는 버린다', () => {
  const n = normalizeReservation({ ...good(), applicantName: '  홍길동 ', passengers: [{ passportName: ' hong   gildong ', gender: 'M', birthDate: '1980-05-17', extra: 'x' }], junk: 1 });
  assert.equal(n.applicantName, '홍길동');
  assert.deepEqual(n.passengers[0], { passportName: 'HONG GILDONG', gender: 'M', birthDate: '1980-05-17' });
  assert.equal('junk' in n, false);
});

test('sailingFromQuery / reserveUrl: 선택한 출발일 정보가 주소 파라미터로 오가고, 길이는 제한된다', () => {
  const url = reserveUrl({ brand: 'pg', name: 'Society Islands & The Tuamotus', nights: 11, ship: '폴 고갱', embark: '파페에테, 프랑스령 폴리네시아', disembark: '파페에테', currency: 'AUD', url: 'https://x.example/a' }, { date: '2027-07-24', price: 13130 });
  assert.match(url, /^reserve\.html\?/);
  const s = sailingFromQuery(new URL('https://h/' + url).search);
  assert.equal(s.name, 'Society Islands & The Tuamotus');
  assert.equal(s.date, '2027-07-24');
  assert.equal(s.price, '13130');
  assert.equal(s.currency, 'AUD');
  assert.equal(s.nights, '11');
  const long = sailingFromQuery('?name=' + 'a'.repeat(500));
  assert.equal(long.name.length, 200);
  assert.equal(sailingFromQuery('').name, '');
  assert.equal(sailingFromQuery('?date=2027-13-99').date, '', '날짜 형식이 아니면 버린다');
});

test('reserveUrl: 요금이 없는 출발일도 버튼을 만들 수 있다', () => {
  const url = reserveUrl({ brand: 'hal', name: 'x', currency: 'USD' }, { date: '2027-01-01', price: null });
  assert.equal(sailingFromQuery(new URL('https://h/' + url).search).price, '');
});
