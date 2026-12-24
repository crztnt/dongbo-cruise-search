import test from 'node:test';
import assert from 'node:assert/strict';
import { handleRequest } from '../functions/cruise-reserve/index.js';

const ORIGIN = 'https://crztnt.github.io';
const body = () => ({
  applicantName: '홍길동', applicantPhone: '010-1234-5678', applicantEmail: 'hong@example.com', consent: true, website: '',
  sailing: { brand: 'pg', name: 'Society Islands & The Tuamotus', date: '2027-07-24', nights: '11', ship: '폴 고갱', embark: '파페에테', disembark: '파페에테', price: '13130', currency: 'AUD', url: 'https://x.example/a' },
  passengers: [{ passportName: 'hong gildong', gender: 'M', birthDate: '1980-05-17' }, { passportName: 'KIM/YOUNGHEE', gender: 'F', birthDate: '1982-11-03' }],
});
const req = (b, { origin = ORIGIN, method = 'POST', ip = '1.1.1.1', raw } = {}) => new Request('https://fn.example/cruise-reserve', {
  method, headers: { 'content-type': 'application/json', ...(origin ? { origin } : {}), 'x-forwarded-for': ip }, body: method === 'POST' ? (raw ?? JSON.stringify(b)) : undefined,
});
const env = (o = {}) => ({ RESEND_API_KEY: 're_test', ...o });
const okFetch = () => { const calls = []; const f = async (url, init) => { calls.push({ url, init }); return new Response(JSON.stringify({ id: 'abc' }), { status: 200 }); }; f.calls = calls; return f; };
const now = () => new Date('2026-12-22T01:02:03Z');

test('접수: 검증을 통과하면 Resend 로 crz@dongboairgroup.co.kr 에 메일을 보내고 접수번호를 돌려준다', async () => {
  const f = okFetch();
  const res = await handleRequest(req(body()), env(), { fetchImpl: f, now });
  assert.equal(res.status, 200);
  const j = await res.json();
  assert.equal(j.ok, true);
  assert.match(j.requestNo, /^CR-261222-[A-Z0-9]{4}$/);
  assert.equal(f.calls.length, 1);
  assert.equal(f.calls[0].url, 'https://api.resend.com/emails');
  assert.equal(f.calls[0].init.headers.Authorization, 'Bearer re_test');
  const sent = JSON.parse(f.calls[0].init.body);
  assert.deepEqual(sent.to, ['crz@dongboairgroup.co.kr']);
  assert.match(sent.from, /onboarding@resend\.dev/);
  assert.equal(sent.reply_to, 'hong@example.com');
  assert.match(sent.subject, /^\[크루즈 예약 신청\] 홍길동 \/ Society Islands & The Tuamotus \/ 2027\.07\.24$/);
  for (const t of ['홍길동', '010-1234-5678', 'hong@example.com', 'HONG GILDONG', 'KIM/YOUNGHEE', '남', '여', '1980-05-17', '1982-11-03', 'Society Islands & The Tuamotus', '2027.07.24', j.requestNo]) {
    assert.ok(sent.text.includes(t), '본문에 ' + t);
  }
});

test('접수: MAIL_FROM·NOTIFY_TO 비밀값이 있으면 그 값을 쓴다', async () => {
  const f = okFetch();
  await handleRequest(req(body()), env({ MAIL_FROM: 'Dongbo <no-reply@dongboairgroup.co.kr>', NOTIFY_TO: 'a@x.com, b@x.com' }), { fetchImpl: f, now });
  const sent = JSON.parse(f.calls[0].init.body);
  assert.equal(sent.from, 'Dongbo <no-reply@dongboairgroup.co.kr>');
  assert.deepEqual(sent.to, ['a@x.com', 'b@x.com']);
});

test('접수: HTML 본문은 입력값을 이스케이프하고, 제목에는 줄바꿈이 들어가지 않는다', async () => {
  const f = okFetch();
  const b = body(); b.applicantName = '<script>alert(1)</script>\r\nBcc: x@evil.com';
  const res = await handleRequest(req(b), env(), { fetchImpl: f, now });
  assert.equal(res.status, 200);
  const sent = JSON.parse(f.calls[0].init.body);
  assert.ok(!sent.html.includes('<script>'));
  assert.ok(sent.html.includes('&lt;script&gt;'));
  assert.ok(!/[\r\n]/.test(sent.subject));
});

test('접수: 입력이 잘못되면 400 과 필드별 오류를 주고 메일은 보내지 않는다', async () => {
  const f = okFetch();
  const b = body(); b.applicantEmail = 'bad'; b.passengers[0].birthDate = '';
  const res = await handleRequest(req(b), env(), { fetchImpl: f, now });
  assert.equal(res.status, 400);
  const j = await res.json();
  assert.ok('applicantEmail' in j.errors && 'passengers.0.birthDate' in j.errors);
  assert.equal(f.calls.length, 0);
});

test('접수: 숨은 입력칸(website)이 채워져 있으면 봇으로 보고 성공처럼 응답하되 메일은 보내지 않는다', async () => {
  const f = okFetch();
  const b = body(); b.website = 'http://spam';
  const res = await handleRequest(req(b), env(), { fetchImpl: f, now });
  assert.equal(res.status, 200);
  assert.equal(f.calls.length, 0);
});

test('접수: 허용하지 않은 출처이거나 출처가 없으면 403', async () => {
  const f = okFetch();
  assert.equal((await handleRequest(req(body(), { origin: 'https://evil.example' }), env(), { fetchImpl: f, now })).status, 403);
  assert.equal((await handleRequest(req(body(), { origin: '' }), env(), { fetchImpl: f, now })).status, 403);
  assert.equal(f.calls.length, 0);
});

test('접수: 아임웹 주소와 GitHub Pages 주소는 허용하고, CORS 사전 요청(OPTIONS)에 답한다', async () => {
  const f = okFetch();
  const pre = await handleRequest(req(null, { method: 'OPTIONS' }), env(), { fetchImpl: f, now });
  assert.equal(pre.status, 204);
  assert.equal(pre.headers.get('access-control-allow-origin'), ORIGIN);
  assert.match(pre.headers.get('access-control-allow-methods'), /POST/);
  const imweb = await handleRequest(req(body(), { origin: 'https://cruisetravel.imweb.me', ip: '2.2.2.2' }), env(), { fetchImpl: f, now });
  assert.equal(imweb.status, 200);
  assert.equal(imweb.headers.get('access-control-allow-origin'), 'https://cruisetravel.imweb.me');
});

test('접수: 메일 발송 비밀값이 없으면 503, Resend 가 실패하면 502 (신청이 접수된 것처럼 보이지 않게)', async () => {
  assert.equal((await handleRequest(req(body()), {}, { fetchImpl: okFetch(), now })).status, 503);
  const bad = async () => new Response('{"message":"x"}', { status: 403 });
  const res = await handleRequest(req(body(), { ip: '3.3.3.3' }), env(), { fetchImpl: bad, now });
  assert.equal(res.status, 502);
  assert.equal((await res.json()).ok, false);
  const boom = async () => { throw new Error('network'); };
  assert.equal((await handleRequest(req(body(), { ip: '3.3.3.4' }), env(), { fetchImpl: boom, now })).status, 502);
});

test('접수: JSON 이 아니거나 너무 크면 400/413', async () => {
  assert.equal((await handleRequest(req(null, { raw: 'not json', ip: '4.4.4.1' }), env(), { fetchImpl: okFetch(), now })).status, 400);
  const huge = JSON.stringify({ ...body(), pad: 'x'.repeat(30000) });
  assert.equal((await handleRequest(req(null, { raw: huge, ip: '4.4.4.2' }), env(), { fetchImpl: okFetch(), now })).status, 413);
});

test('접수: 같은 IP 가 10분에 5번을 넘기면 429', async () => {
  const f = okFetch(); const e = env();
  const codes = [];
  for (let i = 0; i < 7; i++) codes.push((await handleRequest(req(body(), { ip: '9.9.9.9' }), e, { fetchImpl: f, now })).status);
  assert.deepEqual(codes, [200, 200, 200, 200, 200, 429, 429]);
});

test('접수: 개인정보(여권 이름·생년월일)를 로그로 남기지 않는다', async () => {
  const logs = []; const orig = { log: console.log, error: console.error, warn: console.warn };
  console.log = console.error = console.warn = (...a) => logs.push(a.join(' '));
  try {
    const bad = async () => new Response('{"message":"HONG GILDONG 1980-05-17"}', { status: 403 });
    await handleRequest(req(body(), { ip: '5.5.5.5' }), env(), { fetchImpl: bad, now });
  } finally { Object.assign(console, orig); }
  assert.ok(!logs.join('\n').match(/HONG|1980|010-1234|hong@example/), logs.join('\n'));
});

test('접수: 객실 수·객실 타입(선택)은 메일에 담고, 비었거나 이상한 값은 "선택 안 함"', async () => {
  const f = okFetch();
  const res = await handleRequest(req({ ...body(), rooms: '2', roomType: 'balcony' }, { ip: '6.6.6.1' }), env(), { fetchImpl: f, now });
  assert.equal(res.status, 200);
  const text = JSON.parse(f.calls[0].init.body).text;
  assert.ok(text.includes('객실 수: 2실'), text);
  assert.ok(text.includes('객실 타입: 발코니'), text);
  const f2 = okFetch();
  const res2 = await handleRequest(req({ ...body(), rooms: '99', roomType: '<b>' }, { ip: '6.6.6.2' }), env(), { fetchImpl: f2, now });
  assert.equal(res2.status, 200, '선택 항목이라 접수를 막지 않는다');
  const sent = JSON.parse(f2.calls[0].init.body);
  assert.ok(sent.text.includes('객실 수: 선택 안 함') && sent.text.includes('객실 타입: 선택 안 함'));
  assert.ok(!sent.html.includes('<b>'));
});
