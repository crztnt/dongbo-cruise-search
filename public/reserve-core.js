// 예약 신청 화면용 순수 함수: 입력 검사, 선택한 일정을 주소로 주고받기.
// 검사 규칙은 접수 함수(functions/cruise-reserve/index.js)와 같다. 서버에서도 다시 검사한다.

export const MAX_PASSENGERS = 8;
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
