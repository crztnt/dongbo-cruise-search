// @ts-nocheck
// 크루즈 예약 신청 접수 함수 (Supabase Edge Function, 파일 하나로 배포).
//
// 브라우저(검색 사이트의 예약 신청 페이지)가 JSON 으로 보낸 신청 내용을 검사한 뒤,
// Resend 로 crz@dongboairgroup.co.kr 에 메일로 전달한다. 데이터베이스에는 저장하지 않는다.
//
// 비밀값(Edge Functions > Secrets):
//   RESEND_API_KEY  (필수)  이미 파트너 API 작업 때 등록해 둔 값을 그대로 쓴다.
//   NOTIFY_TO       (선택)  받는 주소. 쉼표로 여러 개. 기본 crz@dongboairgroup.co.kr
//   MAIL_FROM       (선택)  보내는 주소. 기본 "Dongbo Cruise <onboarding@resend.dev>"
//   ALLOWED_ORIGINS (선택)  허용할 사이트 주소를 쉼표로 추가
//
// 배포할 때 "Verify JWT" 는 끈다(방문자가 로그인 없이 호출하는 공개 접수 창구이므로).
// 대신 사이트 주소 확인(Origin), 숨은 입력칸, IP 당 횟수 제한, 입력 크기 제한으로 남용을 막는다.

const DEFAULT_TO = 'crz@dongboairgroup.co.kr';
const DEFAULT_FROM = 'Dongbo Cruise <onboarding@resend.dev>';
const BASE_ORIGINS = ['https://crztnt.github.io', 'https://cruisetravel.imweb.me'];
const MAX_BODY = 16000;
const MAX_PASSENGERS = 8;
const RATE_LIMIT = 5;
const RATE_WINDOW_MS = 10 * 60 * 1000;

// ---------- 입력 검사 (public/reserve-core.js 와 같은 규칙) ----------
const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

function realDate(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3] ? d : null;
}

export function normalizeReservation(d) {
  const x = d && typeof d === 'object' ? d : {};
  return {
    applicantName: clean(x.applicantName),
    applicantPhone: clean(x.applicantPhone),
    applicantEmail: clean(x.applicantEmail),
    consent: x.consent === true,
    rooms: /^[1-8]$/.test(clean(x.rooms)) ? clean(x.rooms) : '', // 선택 항목
    roomType: ['inside', 'oceanview', 'balcony', 'suite'].includes(x.roomType) ? x.roomType : '',
    passengers: (Array.isArray(x.passengers) ? x.passengers : []).map((p) => ({
      passportName: clean(p?.passportName).toUpperCase(),
      gender: p?.gender === 'M' || p?.gender === 'F' ? p.gender : '',
      birthDate: clean(p?.birthDate),
    })),
  };
}

export function validateReservation(data, today = new Date()) {
  const n = normalizeReservation(data);
  const errors = {};
  if (!n.applicantName) errors.applicantName = '신청자 성명을 입력해 주세요.';
  else if (n.applicantName.length > 60) errors.applicantName = '신청자 성명이 너무 깁니다.';
  const digits = n.applicantPhone.replace(/\D/g, '');
  if (!/^[0-9+\-() ]+$/.test(n.applicantPhone) || digits.length < 8 || digits.length > 15) errors.applicantPhone = '연락처를 숫자로 정확히 입력해 주세요. 예: 010-1234-5678';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(n.applicantEmail) || n.applicantEmail.length > 120) errors.applicantEmail = '이메일 주소를 정확히 입력해 주세요.';
  if (!n.consent) errors.consent = '개인정보 수집·이용에 동의해 주세요.';
  if (n.passengers.length < 1 || n.passengers.length > MAX_PASSENGERS) errors.passengers = `탑승 승객은 1명 이상 ${MAX_PASSENGERS}명 이하로 입력해 주세요.`;
  const t = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  if (!errors.passengers) {
    n.passengers.forEach((p, i) => {
      if (!/^[A-Z][A-Z .'\-\/]*$/.test(p.passportName) || p.passportName.replace(/[^A-Z]/g, '').length < 2 || p.passportName.length > 60) errors[`passengers.${i}.passportName`] = '여권에 적힌 영문 성명을 입력해 주세요. 예: HONG GILDONG';
      if (!p.gender) errors[`passengers.${i}.gender`] = '성별을 선택해 주세요.';
      const bd = realDate(p.birthDate);
      if (!bd || bd.getUTCFullYear() < 1900 || bd.getTime() > t) errors[`passengers.${i}.birthDate`] = '생년월일을 올바르게 입력해 주세요. 예: 1980-05-17';
    });
  }
  return { ok: Object.keys(errors).length === 0, errors };
}

// ---------- 접수 ----------
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const lim = (s, n = 200) => clean(s).slice(0, n);
const dotted = (d) => (/^\d{4}-\d{2}-\d{2}$/.test(d) ? d.replace(/-/g, '.') : d);
const GENDER = { M: '남', F: '여' };
const ROOM_TYPE = { inside: '인사이드', oceanview: '오션뷰', balcony: '발코니', suite: '스위트' };

function sailingOf(s) {
  const x = s && typeof s === 'object' ? s : {};
  const url = lim(x.url, 300);
  return {
    brand: lim(x.brand, 30), name: lim(x.name), date: lim(x.date, 10), nights: lim(x.nights, 4), ship: lim(x.ship), embark: lim(x.embark), disembark: lim(x.disembark),
    price: /^\d{1,9}$/.test(clean(x.price)) ? clean(x.price) : '', currency: /^[A-Z]{3}$/.test(clean(x.currency)) ? clean(x.currency) : '', url: /^https?:\/\//.test(url) ? url : '',
  };
}

function requestNo(now) {
  const kst = new Date(now.getTime() + 9 * 3600 * 1000).toISOString().slice(2, 10).replace(/-/g, '');
  const a = new Uint8Array(4); crypto.getRandomValues(a);
  const ch = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return `CR-${kst}-${[...a].map((b) => ch[b % ch.length]).join('')}`;
}

function buildMail(no, app, passengers, s, now) {
  const price = s.price ? `${s.currency === 'AUD' ? 'AU$' : '$'}${Number(s.price).toLocaleString('en-US')}` : '요금 확인 필요';
  const rows = [
    ['접수번호', no], ['접수 시각(KST)', new Date(now.getTime() + 9 * 3600 * 1000).toISOString().slice(0, 16).replace('T', ' ')],
    ['신청자 성명', app.applicantName], ['신청자 연락처', app.applicantPhone], ['신청자 이메일', app.applicantEmail],
  ];
  const sail = [
    ['선사', s.brand], ['상품', s.name], ['출발일', dotted(s.date)], ['박수', s.nights ? `${s.nights}박` : ''], ['선박', s.ship],
    ['출발지', s.embark], ['도착지', s.disembark], ['표시 요금(2인 1실 기준 1인)', price], ['공식 사이트', s.url],
  ].filter(([, v]) => v);
  const room = [['객실 수', app.rooms ? `${app.rooms}실` : '선택 안 함'], ['객실 타입', ROOM_TYPE[app.roomType] || '선택 안 함']];
  const pax = passengers.map((p, i) => [`승객 ${i + 1}`, `${p.passportName} / ${GENDER[p.gender]} / ${p.birthDate}`]);
  const txt = (title, r) => `■ ${title}\n${r.map(([k, v]) => `${k}: ${v}`).join('\n')}`;
  const text = [txt('신청자', rows), txt('선택한 일정', sail), txt('객실', room), txt(`탑승 승객 (${passengers.length}명)`, pax)].join('\n\n');
  const tbl = (title, r) => `<h3 style="margin:18px 0 6px;font-size:15px">${esc(title)}</h3><table style="border-collapse:collapse;font-size:14px">${r.map(([k, v]) => `<tr><td style="padding:4px 14px 4px 0;color:#666;white-space:nowrap;vertical-align:top">${esc(k)}</td><td style="padding:4px 0">${esc(v)}</td></tr>`).join('')}</table>`;
  const html = `<div style="font-family:Segoe UI,Malgun Gothic,sans-serif;color:#14181d"><h2 style="margin:0 0 4px">크루즈 예약 신청 ${esc(no)}</h2>${tbl('신청자', rows)}${tbl('선택한 일정', sail)}${tbl('객실', room)}${tbl(`탑승 승객 (${passengers.length}명)`, pax)}<p style="color:#666;font-size:12px;margin-top:20px">결제 정보·여권번호는 받지 않습니다. 신청 접수는 예약 확정이 아니며, 고객에게 연락해 진행합니다.</p></div>`;
  return { text, html };
}

const hits = new Map(); // ip -> 최근 접수 시각들 (인스턴스 메모리, 남용 방지용 간이 제한)
function limited(ip, nowMs) {
  const list = (hits.get(ip) ?? []).filter((t) => nowMs - t < RATE_WINDOW_MS);
  if (list.length >= RATE_LIMIT) { hits.set(ip, list); return true; }
  list.push(nowMs); hits.set(ip, list);
  if (hits.size > 5000) for (const [k, v] of hits) if (!v.some((t) => nowMs - t < RATE_WINDOW_MS)) hits.delete(k);
  return false;
}

export async function handleRequest(req, env = {}, { fetchImpl = fetch, now = () => new Date() } = {}) {
  const origin = req.headers.get('origin') ?? '';
  const allowed = [...BASE_ORIGINS, ...String(env.ALLOWED_ORIGINS ?? '').split(',').map((x) => x.trim()).filter(Boolean)];
  const cors = allowed.includes(origin)
    ? { 'access-control-allow-origin': origin, 'access-control-allow-methods': 'POST, OPTIONS', 'access-control-allow-headers': 'content-type', 'access-control-max-age': '600', vary: 'Origin' }
    : { vary: 'Origin' };
  const reply = (status, body) => new Response(body === null ? null : JSON.stringify(body), { status, headers: { ...(body === null ? {} : { 'content-type': 'application/json; charset=utf-8' }), 'cache-control': 'no-store', ...cors } });

  if (!allowed.includes(origin)) return reply(403, { ok: false, error: 'forbidden' });
  if (req.method === 'OPTIONS') return reply(204, null);
  if (req.method !== 'POST') return reply(405, { ok: false, error: 'method' });

  const raw = await req.text();
  if (raw.length > MAX_BODY) return reply(413, { ok: false, error: 'too_large' });
  let data;
  try { data = JSON.parse(raw); } catch { return reply(400, { ok: false, error: 'bad_json' }); }
  if (!data || typeof data !== 'object') return reply(400, { ok: false, error: 'bad_json' });

  if (clean(data.website)) return reply(200, { ok: true, requestNo: requestNo(now()) }); // 봇: 숨은 칸이 채워짐 → 성공처럼 답하고 보내지 않는다

  const when = now();
  const v = validateReservation(data, when);
  if (!v.ok) return reply(400, { ok: false, error: 'invalid', errors: v.errors });
  const sailing = sailingOf(data.sailing);
  if (!sailing.name || !/^\d{4}-\d{2}-\d{2}$/.test(sailing.date)) return reply(400, { ok: false, error: 'invalid', errors: { sailing: '선택한 일정 정보가 없습니다. 검색 화면에서 다시 선택해 주세요.' } });

  if (!env.RESEND_API_KEY) { console.error('RESEND_API_KEY missing'); return reply(503, { ok: false, error: 'mail_not_configured' }); }
  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'unknown';
  if (limited(ip, when.getTime())) return reply(429, { ok: false, error: 'rate_limited' });

  const n = normalizeReservation(data);
  const no = requestNo(when);
  const { text, html } = buildMail(no, n, n.passengers, sailing, when);
  const to = String(env.NOTIFY_TO ?? '').split(',').map((x) => x.trim()).filter(Boolean);
  const payload = {
    from: env.MAIL_FROM || DEFAULT_FROM, to: to.length ? to : [DEFAULT_TO], reply_to: n.applicantEmail,
    subject: `[크루즈 예약 신청] ${n.applicantName} / ${sailing.name} / ${dotted(sailing.date)}`.replace(/[\r\n]+/g, ' ').slice(0, 200), text, html,
  };
  try {
    const res = await fetchImpl('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    if (!res.ok) { console.error('resend status', res.status); return reply(502, { ok: false, error: 'mail_failed' }); } // 본문(개인정보 포함 가능)은 기록하지 않는다
  } catch {
    console.error('resend network error');
    return reply(502, { ok: false, error: 'mail_failed' });
  }
  return reply(200, { ok: true, requestNo: no });
}

if (typeof Deno !== 'undefined' && Deno.serve) {
  Deno.serve((req) => handleRequest(req, Deno.env.toObject()));
}
