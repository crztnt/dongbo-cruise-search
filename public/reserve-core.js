// 예약 신청 화면용 순수 함수: 입력 검사, 선택한 일정을 주소로 주고받기.
// 검사 규칙은 접수 함수(functions/cruise-reserve/index.js)와 같다. 서버에서도 다시 검사한다.

export const MAX_PASSENGERS = 8;
const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

/** 숫자만 입력한 국내 전화번호에 하이픈을 넣는다(010-0000-0000). 국제번호 등 다른 표기는 그대로 둔다. */
export function formatPhone(s) {
  const v = String(s ?? '').trim();
  if (!/^0[0-9-]*$/.test(v)) return v;
  const d = v.replace(/-/g, '');
  const seoul = d.startsWith('02');
  if (d.length > (seoul ? 10 : 11)) return v;
  const head = seoul ? 2 : 3;
  if (d.length <= head) return d;
  const rest = d.slice(head);
  const four = d.startsWith('010') || rest.length >= 8; // 가운데 자리가 4자리인 번호
  const mid = four ? 4 : 3;
  if (rest.length <= (d.startsWith('010') ? 4 : 3)) return `${d.slice(0, head)}-${rest}`;
  return `${d.slice(0, head)}-${rest.slice(0, mid)}-${rest.slice(mid)}`;
}

// 8자리 숫자, 2000-03-31, 2000.3.31, 2000년 3월 31일 등 "연·월·일"이 다 있는 표기를 나눈다
function birthParts(v) {
  return /^(\d{4})(\d{2})(\d{2})$/.exec(v) || /^(\d{4})\s*[-./년 ]\s*(\d{1,2})\s*[-./월 ]\s*(\d{1,2})\s*일?$/.exec(v);
}

/** 생년월일 표시: "YYYY년 MM월 DD일". 덜 입력한 값은 그대로 둔다. */
export function formatBirth(s) {
  const v = String(s ?? '').trim();
  const m = birthParts(v);
  return m ? `${m[1]}년 ${m[2].padStart(2, '0')}월 ${m[3].padStart(2, '0')}일` : v;
}

/** 접수·검사에 쓰는 YYYY-MM-DD. 알 수 없는 값은 그대로 돌려 검사에서 걸리게 한다. */
export function birthToIso(s) {
  const v = String(s ?? '').trim();
  const m = birthParts(v);
  return m ? `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` : v;
}

function realDate(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3] ? d : null;
}

/** 생년월일 칸 하나만 바로 검사한다. 비어 있으면(아직 안 씀) 알리지 않는다. */
export function birthError(value, today = new Date()) {
  const v = String(value ?? '').trim();
  if (!v) return '';
  const bd = realDate(birthToIso(v));
  const t = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  return !bd || bd.getUTCFullYear() < 1900 || bd.getTime() > t ? '생년월일이 올바르지 않습니다. 숫자 8자리로 다시 입력해 주세요. 예: 19800517' : '';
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
      if (!bd || bd.getUTCFullYear() < 1900 || bd.getTime() > t) errors[`passengers.${i}.birthDate`] = '생년월일을 숫자 8자리로 입력해 주세요. 예: 19800517';
    });
  }
  return { ok: Object.keys(errors).length === 0, errors };
}

const lim = (s, n = 200) => clean(s).slice(0, n);
const FIELDS = ['brand', 'name', 'date', 'nights', 'ship', 'embark', 'disembark', 'price', 'currency', 'url'];

/** 카드의 상품·출발일을 예약 신청 페이지 주소(상대 경로)로 만든다. */
export function reserveUrl(r, dep) {
  const q = new URLSearchParams();
  const v = {
    brand: r.brand, name: r.name, date: dep.date, nights: r.nights, ship: dep.ship || r.ship, embark: r.embark, disembark: r.disembark,
    price: dep.price === null || dep.price === undefined ? '' : String(dep.price), currency: r.currency, url: dep.url || r.url,
  };
  for (const k of FIELDS) if (v[k] !== undefined && v[k] !== null && v[k] !== '') q.set(k, lim(v[k], 300));
  return `reserve.html?${q}`;
}

/** 예약 신청 페이지 주소의 파라미터를 읽어 안전한 값만 돌려준다. */
export function sailingFromQuery(search) {
  const q = new URLSearchParams(search);
  const g = (k, n = 200) => lim(q.get(k), n);
  const date = g('date', 10);
  const url = g('url', 300);
  const price = g('price', 12);
  const currency = g('currency', 3);
  return {
    brand: /^[a-z]{1,30}$/.test(g('brand', 30)) ? g('brand', 30) : '',
    name: g('name'),
    date: realDate(date) ? date : '',
    nights: /^\d{1,3}$/.test(g('nights', 4)) ? g('nights', 4) : '',
    ship: g('ship'), embark: g('embark'), disembark: g('disembark'),
    price: /^\d{1,9}$/.test(price) ? price : '',
    currency: /^[A-Z]{3}$/.test(currency) ? currency : '',
    url: /^https?:\/\//.test(url) ? url : '',
  };
}
