// 고객이 문장으로 적은 질문에서 검색 조건을 읽고(interpret), 수집한 일정에서 맞는 상품을 고른다(recommend).
// 외부로 질문을 보내지 않고 브라우저 안에서만 계산한다. 나중에 언어 모델을 붙일 때는 interpret 의 결과 모양만 맞추면 된다.
import { embarkCity } from './snapshot.js';

const pad = (n) => String(n).padStart(2, '0');
const uniq = (list) => [...new Set(list)];

/* ── 기항지 색인 ── */
const NOT_PLACE = /해상|항해|크루징|경관|통과|진입|출구|일차|기항|운하|국립공원|\d/;
// 일상 낱말과 같아서 질문을 오해하게 만드는 지명
const COMMON_WORDS = new Set(['코스', '테마', '오다', '일식', '신구', '세트', '모지', '하기', '나인', '포구', '이든', '알타', '에피', '크리스마스', '구 트루크', '프린세스', '빅토리아 항']);

/** 'X, Y(Z)' 같은 항구 이름을 도시·지방·나라 이름으로 나눈다. */
function placeTerms(port) {
  if (NOT_PLACE.test(port)) return [];
  return port.split(/[,()/·]/).map((t) => t.trim().replace(/\s*섬$/, ''))
    .filter((t) => /^[가-힣\s]+$/.test(t) && (t.length > 1 || t === '괌') && !COMMON_WORDS.has(t));
}

/** 선사별 일정표에서 지명 → 상품 번호 목록을 만든다. ids 는 '선사:상품' */
export function buildSearchIndex(byBrand) {
  const ids = [];
  const places = {};
  const cities = {}; // 나라·지방 → 그 안의 도시(출발지는 도시 이름만 적힌 경우가 많다)
  for (const [brand, items] of Object.entries(byBrand)) {
    for (const [id, it] of Object.entries(items ?? {})) {
      const n = ids.push(`${brand}:${id}`) - 1;
      for (const s of it.stops ?? []) {
        const [city, ...outer] = placeTerms(s.portKo ?? '');
        for (const o of outer) if (o !== city) (cities[o] ??= new Set()).add(city);
      }
      for (const t of new Set((it.stops ?? []).flatMap((s) => placeTerms(s.portKo ?? '')))) (places[t] ??= []).push(n);
    }
  }
  return { ids, places, cities: Object.fromEntries(Object.entries(cities).map(([k, v]) => [k, [...v]])) };
}

/* ── 낱말 사전 ── */
const REGION_WORDS = [
  ['세계일주', ['world-special']], ['세계 일주', ['world-special']], ['월드크루즈', ['world-special']],
  ['캐나다 뉴잉글랜드', ['canada-new-england']], ['뉴잉글랜드', ['canada-new-england']], ['캐나다 동부', ['canada-new-england']], ['단풍', ['canada-new-england']],
  ['멕시코 리비에라', ['us-west']], ['미국 서부', ['us-west']], ['미서부', ['us-west']], ['캘리포니아', ['us-west']],
  ['북유럽', ['northern-europe']], ['서유럽', ['northern-europe']], ['남유럽', ['mediterranean']], ['지중해', ['mediterranean']], ['유럽', ['mediterranean', 'northern-europe']],
  ['발트해', ['northern-europe']], ['피오르드', ['northern-europe']], ['피오르', ['northern-europe']],
  ['알래스카', ['alaska']], ['알라스카', ['alaska']], ['카리브해', ['caribbean']], ['카리브', ['caribbean']], ['캐리비안', ['caribbean']],
  ['파나마 운하', ['panama-canal']], ['파나마', ['panama-canal']],
  ['대서양', ['atlantic']], ['북극곰', ['arctic']], ['북극', ['arctic']], ['남극', ['antarctica']], ['펭귄', ['antarctica']], ['극지방', ['arctic', 'antarctica']], ['극지', ['arctic', 'antarctica']],
  ['아프리카', ['africa-mideast']], ['중동', ['africa-mideast']], ['인도양', ['africa-mideast']],
  ['동남아시아', ['asia']], ['동남아', ['asia']], ['아시아', ['asia']],
  ['타히티', ['south-pacific']], ['보라보라', ['south-pacific']], ['남태평양', ['south-pacific']],
  ['호주', ['australia-nz']], ['오스트레일리아', ['australia-nz']], ['뉴질랜드', ['australia-nz']], ['오세아니아', ['australia-nz']],
  ['중남미', ['latin-america']], ['남미', ['latin-america']], ['중미', ['latin-america']],
  ['탐험', ['expedition']], ['빙하', ['alaska', 'antarctica']], ['휴양지', ['caribbean', 'south-pacific']], ['따뜻한', ['caribbean', 'south-pacific']],
];
const PLACE_ALIASES = { 한국: '대한민국', 국내: '대한민국', 우리나라: '대한민국', 터키: '튀르키예', 베니스: '베네치아', 타이완: '대만', 산토리나: '산토리니', 플로렌스: '피렌체', 부산: '부산', 인천: '인천' };
const BRAND_WORDS = [
  ['홀랜드', 'hal'], ['hollandamerica', 'hal'], ['씨번', 'sbn'], ['시번', 'sbn'], ['시본', 'sbn'], ['seabourn', 'sbn'],
  ['포낭', 'ponant'], ['포난', 'ponant'], ['ponant', 'ponant'], ['폴 고갱', 'pg'], ['폴고갱', 'pg'], ['gauguin', 'pg'], ['디즈니', 'disney'], ['disney', 'disney'], ['미키마우스', 'disney'],
];
const TIER_WORDS = [
  [/울트라\s*럭셔리|초호화|최고급/, ['ultra']], [/올\s*인클루시브|주류\s*포함/, ['luxury']], [/럭셔리|고급스/, ['luxury']], [/프리미엄/, ['premium']], [/미식|파인\s*다이닝/, ['luxury', 'ultra']],
];
const THEME_WORDS = [
  ['honeymoon', /허니문|신혼|결혼\s*여행/],
  ['three-generations', /부모님|효도|3대(?!\s*명)|삼대|칠순|팔순|환갑|시부모|장인|장모/],
  ['with-children', /아이(?!슬)|자녀|아기|아들|딸|초등|중학생|유치원|어린이|어링이|손주|키즈/],
  ['three-generations', /어머니|아버지|엄마|아빠/],
  ['retirement', /은퇴|퇴직|정년/],
  ['friends', /친구|동창|모임|동호회/],
  // 이름을 말하지 않아도 가장 가까운 테마로 본다
  ['three-generations', /가족/],
  ['honeymoon', /커플|연인|결혼\s*기념/],
];
// 한 테마로 정할 수 없는 말: 두 테마를 함께 추천하고 고객이 고르게 한다
const MAYBE_WORDS = [[['honeymoon', 'retirement'], /부부|남편|아내|와이프/]];
// 바로 뒤에 붙을 수 있는 말. 두 글자 지명은 이 말이 뒤따르거나 낱말이 끝날 때만 지명으로 본다.
const TAIL = '(?=$|[\\s,.?!~·/]|에|로|의|을|를|은|는|이|가|도|만|과|와|랑|하고|나|부터|까지|행|항|발|여행|크루즈|일정|출발|들르|가는)';
const rx = (word, tail = '') => new RegExp(word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s*') + tail, 'i');

/* ── 질문 읽기 ── */
/**
 * @param {string} text 고객이 적은 문장
 * @param {{now:Date, months:string[], index:object, regions:object[], brands:object[], seasons:object[], themes:object[], tiers:object[]}} ctx
 */
export function interpret(text, ctx) {
  const q = {
    text: String(text ?? '').trim().slice(0, 200), months: [], ranges: [], nights: null, regions: [], places: [], anyPlace: false, embark: [],
    brands: [], without: [], ships: [], price: null, discount: false, sort: 'date', theme: null, maybe: [], asks: [], notes: [], labels: {}, soft: [], empty: false,
  };
  let rest = ` ${q.text.replace(/[“”"'‘’]/g, ' ')} `;
  // 읽은 말은 지워서 뒤의 사전이 같은 말을 다시 읽지 않게 한다
  const take = (re) => { const m = rest.match(re); if (m) rest = rest.replace(re, ' '); return m; };

  readTime(q, take, ctx);
  readNights(q, take);
  readPrice(q, take);

  if (/언제|몇\s*월|시기/.test(rest)) q.asks.push('when');
  if (/(어느|어떤|무슨)\s*(선사|크루즈\s*회사|배)|선사(는|가|를)?\s*(어디|추천|뭐)/.test(rest)) q.asks.push('which');
  if (/어디(?!\s*(?:선사|크루즈))|어느\s*(지역|나라|곳)|(좋은|갈\s*만한|추천할?)\s*(지역|곳|여행지|데)|(지역|여행지)\s*추천/.test(rest.replace(/선사(는|가|를)?\s*어디/, ''))) q.asks.push('where');

  if (take(/할인|특가|세일|프로모션/)) { q.discount = true; q.labels.discount = '할인 상품'; }
  if (take(/저렴|가성비|싼\s|싸게|싸고|최저가|가격순|알뜰/)) { q.sort = 'price'; q.labels.sort = '요금 낮은 순'; }

  // 선박(도시와 이름이 같은 배는 "호"를 붙였을 때만)
  const cities = new Set(Object.keys(ctx.index.places));
  for (const s of ctx.brands.flatMap((b) => b.ships ?? []).sort((a, b) => (b.ko ?? '').length - (a.ko ?? '').length)) {
    if (!s.ko) continue;
    if (take(rx(s.ko, cities.has(s.ko) ? '\\s*호' : '(\\s*호)?')) || take(rx(s.name))) q.ships.push(s.ko);
  }

  readEmbark(q, take, ctx);
  for (const [word, id] of BRAND_WORDS) if (ctx.brands.some((b) => b.id === id) && take(rx(word))) q.brands.push(id);
  const tierKeys = TIER_WORDS.filter(([re]) => take(re)).flatMap(([, keys]) => keys);
  const byTier = !q.brands.length && tierKeys.length > 0;
  if (byTier) q.brands = brandsOf(tierKeys, ctx);

  for (const [key, re] of THEME_WORDS) if (!q.theme && take(re)) q.theme = key;
  for (const [keys, re] of MAYBE_WORDS) if (!q.theme && take(re)) q.maybe = keys;
  if (take(/오로라/)) { q.regions.push('northern-europe', 'arctic'); if (!hasTime(q)) setRange(q, ['09-15', '03-31'], '9월 중순~3월'); }
  if (take(/벚꽃/)) { q.regions.push('asia'); if (!hasTime(q)) setRange(q, ['03-20', '04-20'], '3월 말~4월 중순'); }
  for (const [word, keys] of REGION_WORDS) if (take(rx(word))) q.regions.push(...keys);
  q.regions = uniq(q.regions);
  readPlaces(q, take, ctx);

  // 테마에서 뺀 선사는 고객이 선사 이름을 직접 말했을 때만 보여 준다
  const without = ctx.themes.find((t) => t.key === q.theme)?.without ?? [];
  if (byTier || !q.brands.length) { q.without = without; q.brands = q.brands.filter((id) => !without.includes(id)); }

  if (q.brands.length) q.labels.brands = uniq(q.brands).map((id) => ctx.brands.find((b) => b.id === id)?.label ?? id).join(', ');
  if (q.ships.length) q.labels.ships = q.ships.join(', ');
  q.brands = uniq(q.brands);
  applyTheme(q, ctx);
  nameRegions(q, ctx);
  q.empty = !q.asks.length && !Object.keys(q.labels).length;
  return q;
}

function nameRegions(q, ctx) {
  if (q.regions.length) q.labels.regions = q.regions.map((k) => ctx.regions.find((r) => r.key === k)?.ko ?? k).join(', ');
}

const hasTime = (q) => q.months.length > 0 || q.ranges.length > 0;
function setRange(q, range, label) { q.ranges.push(range); q.labels.time = [q.labels.time, label].filter(Boolean).join(', '); }
const brandsOf = (keys, ctx) => ctx.tiers.filter((t) => keys.includes(t.key)).flatMap((t) => t.brands).filter((id) => ctx.brands.some((b) => b.id === id));

function readTime(q, take, ctx) {
  const thisYear = ctx.now.getUTCFullYear();
  const nowKey = ctx.now.toISOString().slice(0, 7);
  const open = ctx.months.filter((m) => m >= nowKey);
  const shift = (n) => { const d = new Date(Date.UTC(thisYear, ctx.now.getUTCMonth() + n, 1)); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`; };
  const labels = [];

  if (take(/이번\s*달/)) { q.months.push(shift(0)); labels.push('이번 달'); }
  if (take(/다음\s*달/)) { q.months.push(shift(1)); labels.push('다음 달'); }

  const years = [];
  const addYear = (y) => { if (!years.includes(y)) years.push(y); };
  if (take(/내후년/)) addYear(thisYear + 2);
  if (take(/내년/)) addYear(thisYear + 1);
  if (take(/올해|금년/)) addYear(thisYear);
  for (let m; (m = take(/(20\d{2})\s*(?:년|[.\-/]\s*(?=\d))/) ?? take(/(?:^|\s)(\d{2})\s*년(?!\s*(?:차|만|전|후))/));) addYear(Number(m[1]) < 100 ? 2000 + Number(m[1]) : Number(m[1]));

  const nums = [];
  for (let m; (m = take(/(\d{1,2})\s*월?\s*(?:~|-|부터|에서)\s*(\d{1,2})\s*월(?:\s*(?:까지|사이))?/));) {
    const [a, b] = [Number(m[1]), Number(m[2])];
    if (a < 1 || a > 12 || b < 1 || b > 12) continue;
    for (let i = a; ; i = (i % 12) + 1) { nums.push(i); if (i === b) break; }
    labels.push(`${a}~${b}월`);
  }
  for (let m; (m = take(/(\d{1,2})\s*월\s*(초순?|중순|말|하순)?/));) {
    const n = Number(m[1]);
    if (n < 1 || n > 12) continue;
    if (m[2]) {
      const [a, b] = m[2].startsWith('초') ? ['01', '10'] : m[2] === '중순' ? ['11', '20'] : ['21', '31'];
      q.ranges.push([`${pad(n)}-${a}`, `${pad(n)}-${b}`]);
    } else nums.push(n);
    labels.push(`${n}월${m[2] ? ` ${m[2]}` : ''}`);
  }
  if (take(/상반기/)) { nums.push(1, 2, 3, 4, 5, 6); labels.push('상반기'); }
  if (take(/하반기/)) { nums.push(7, 8, 9, 10, 11, 12); labels.push('하반기'); }

  const special = [[/크리스마스|성탄절?|연말/, ['12-15', '12-31'], '연말'], [/여름\s*(?:방학|휴가)/, ['07-15', '08-31'], '여름 휴가철'], [/겨울\s*방학/, ['12-20', '02-28'], '겨울 방학']];
  for (const [re, range, label] of special) if (take(re)) { q.ranges.push(range); labels.push(label); }
  for (const s of ctx.seasons) {
    if (take(new RegExp(`(?<![가-힣])${s.name}(?=$|[\\s,.?!~/]|에|철|의|이|은|에는|여행|크루즈|휴가)`))) { q.ranges.push(s.range); labels.push(s.name); }
  }

  if (years.length || nums.length) {
    q.months.push(...open.filter((m) => (!years.length || years.includes(Number(m.slice(0, 4)))) && (!nums.length || nums.includes(Number(m.slice(5))))));
    // 이미 지난 달이나 자료가 없는 해를 물으면 다른 시기의 상품을 답으로 내지 않는다
    if (!q.months.length) q.months.push('none');
  }
  // "6월과 7월 초"처럼 달과 날짜 구간이 섞이면 달을 구간으로 바꿔 함께 본다
  if (nums.length && q.ranges.length) {
    for (const n of uniq(nums)) q.ranges.push([`${pad(n)}-01`, `${pad(n)}-31`]);
    q.months = years.length ? open.filter((m) => years.includes(Number(m.slice(0, 4)))) : [];
  }
  const text = [years.map((y) => `${y}년`).join(', '), labels.join(', ')].filter(Boolean).join(' ');
  if (text) q.labels.time = text;
}

function readNights(q, take) {
  const set = (min, max, label) => { q.nights = { min, max }; q.labels.nights = label; };
  let m;
  if ((m = take(/(\d{1,3})\s*박?\s*(?:~|-|에서|부터)\s*(\d{1,3})\s*박/))) set(Number(m[1]), Number(m[2]), `${m[1]}~${m[2]}박`);
  else if ((m = take(/(\d{1,3})\s*박(?:\s*\d{1,3}\s*일)?\s*(이상|이하|이내|미만|넘는|초과)?/))) {
    const n = Number(m[1]);
    if (/이상|넘는|초과/.test(m[2] ?? '')) set(m[2] === '이상' ? n : n + 1, Infinity, `${n}박 ${m[2]}`);
    else if (m[2]) set(1, m[2] === '미만' ? n - 1 : n, `${n}박 ${m[2]}`);
    else set(n, n, `${n}박`);
  } else if (take(/일주일|1주일?(?!년)|한\s*주/)) set(6, 8, '일주일 정도');
  else if ((m = take(/([2-4])\s*주(?!년)(?:일|간)?|이주일|보름/))) { const n = m[1] ? Number(m[1]) * 7 : 14; set(n - 1, n + 1, `${n}박 안팎`); }
  else if (take(/열흘/)) set(9, 11, '열흘 정도');
  else if (take(/한\s*달(?!\s*(?:전|후|뒤))/)) set(25, 35, '한 달 정도');
  else if (take(/짧은|짧게|단기/)) set(1, 5, '5박 이하');
  else if (take(/긴\s|길게|장기|장거리/)) set(14, Infinity, '14박 이상');
}

function readPrice(q, take) {
  const m = take(/(?:\$|usd)\s*([\d,]+)\s*(?:이하|이내|미만|안쪽|정도|까지)?/i) ?? take(/([\d,]+)\s*(천|만)?\s*(?:달러|불(?![가-힣])|usd)\s*(?:이하|이내|미만|안쪽|정도|까지)?/i);
  if (m) {
    const n = Number(m[1].replaceAll(',', '')) * (m[2] === '천' ? 1000 : m[2] === '만' ? 10000 : 1);
    if (n) { q.price = { max: n, currency: 'USD' }; q.labels.price = `1인 $${n.toLocaleString('en-US')} 이하`; }
  } else if (take(/[\d,]+\s*(?:백|천)?\s*만\s*원?\s*(?:이하|이내|미만|대|정도|으로)?|[\d,]{5,}\s*원/)) {
    q.notes.push('요금이 달러(USD·AUD)로 되어 있어 원화 예산은 적용하지 않았습니다. "3,000달러 이하"처럼 적으시면 걸러 드립니다.');
  }
}

function readEmbark(q, take, ctx) {
  const words = uniq([...Object.keys(ctx.index.places), ...Object.keys(PLACE_ALIASES), '알래스카', '미국', '호주', '유럽']).sort((a, b) => b.length - a.length);
  for (const w of words) {
    if (take(new RegExp(`(?<![가-힣])${w.replace(/\s+/g, '\\s*')}\\s*(?:항)?\\s*(?:에서|서)?\\s*(?:출발|출항|승선|타는|탑승|발(?=\\s))`))) q.embark.push(PLACE_ALIASES[w] ?? w);
  }
  // "국내 크루즈"는 한국에서 떠나는 상품을 찾는 말이다
  if (!q.embark.length && take(/(?<![가-힣])국내\s*(?=크루즈|여행(?!사)|상품|패키지|일정)/)) q.embark.push('대한민국');
  if (q.embark.length) q.labels.embark = `${q.embark.map((x) => (x === '대한민국' ? '국내' : x)).join(', ')} 출발`;
}

function readPlaces(q, take, ctx) {
  const words = uniq([...Object.keys(ctx.index.places), ...Object.keys(PLACE_ALIASES)]).sort((a, b) => b.length - a.length);
  const found = [];
  for (const w of words) {
    const at = q.text.indexOf(w);
    const m = take(new RegExp(`(?<![가-힣])${w.replace(/\s+/g, '\\s*')}${w.length < 3 ? TAIL : ''}(이나|나(?=\\s))?`));
    if (!m) continue;
    if (m[1]) q.anyPlace = true;
    const name = PLACE_ALIASES[w] ?? w;
    if (ctx.index.places[name]) found.push([at, name]);
  }
  q.places = uniq(found.sort((a, b) => a[0] - b[0]).map(([, name]) => name));
  if (/또는|혹은|아니면/.test(q.text)) q.anyPlace = true;
  if (q.places.length) q.labels.places = `${q.places.join(q.anyPlace ? ' 또는 ' : ', ')} 방문`;
}

/** 테마의 추천 조건은 고객이 직접 말하지 않은 항목만 채운다. */
function applyTheme(q, ctx) {
  const t = ctx.themes.find((x) => x.key === q.theme);
  if (!t) {
    const both = ctx.themes.filter((x) => q.maybe.includes(x.key));
    if (!both.length) return;
    q.labels.theme = both.map((x) => x.name).join(' 또는 ');
    if (!q.brands.length && !q.ships.length) { q.brands = brandsOf(both.flatMap((x) => x.tiers), ctx); q.soft.push('brands'); }
    return;
  }
  q.labels.theme = t.name;
  const place = q.regions.length || q.places.length || q.embark.length;
  if (!q.brands.length && !q.ships.length) { q.brands = t.brand ? [t.brand] : brandsOf(t.tiers, ctx).filter((id) => !q.without.includes(id)); q.soft.push('brands'); }
  if (!place && t.regions && !q.asks.includes('where')) { q.themeRegions = t.regions; q.soft.push('themeRegions'); }
  if (!q.nights && t.span) { q.nights = { min: t.span.min, max: t.span.max }; q.soft.push('nights'); }
}

/* ── 상품 고르기 ── */
const inRange = (date, [from, to]) => { const d = date.slice(5, 10); return from <= to ? d >= from && d <= to : d >= from || d <= to; };
const hasTerm = (port, term) => String(port ?? '').split(/[,()/·]/).some((x) => x.trim().replace(/\s*섬$/, '') === term) || embarkCity(port) === term;

/** 읽은 조건에 모두 맞는 일정. 출발일도 맞는 날만 남긴다. */
export function filterSailings(results, q, ctx) {
  const sets = q.places.map((p) => new Set((ctx.index.places[p] ?? []).map((n) => ctx.index.ids[n])));
  const today = ctx.now.toISOString().slice(0, 10);
  const out = [];
  for (const r of results) {
    if (q.brands.length ? !q.brands.includes(r.brand) : q.without?.includes(r.brand)) continue;
    const regions = q.regions.length ? q.regions : q.themeRegions ?? [];
    if (regions.length && !regions.some((k) => r.regions?.includes(k))) continue;
    if (q.nights && (r.nights < q.nights.min || r.nights > q.nights.max)) continue;
    if (q.embark.length && !q.embark.some((t) => hasTerm(r.embark, t) || ctx.index.cities[t]?.includes(embarkCity(r.embark)))) continue;
    const key = `${r.brand}:${r.id}`;
    if (sets.length && !(q.anyPlace ? sets.some((s) => s.has(key)) : sets.every((s) => s.has(key)))) continue;
    if (q.price && r.currency !== q.price.currency) continue;
    const departures = r.departures.filter((d) => d.date >= today
      && (!q.months.length || q.months.includes(d.date.slice(0, 7)))
      && (!q.ranges.length || q.ranges.some((x) => inRange(d.date, x)))
      && (!q.ships.length || q.ships.includes(d.ship || r.ship))
      && (!q.price || (typeof d.price === 'number' && d.price <= q.price.max))
      && (!q.discount || d.discount));
    if (departures.length) out.push({ ...r, departures });
  }
  const low = (r) => Math.min(...r.departures.map((d) => (typeof d.price === 'number' ? d.price : Infinity)));
  // 요금은 선사마다 통화가 달라 같은 선사 안에서만 견준다(화면은 선사별로 나눠 보여 준다)
  const first = (r) => r.departures.reduce((a, d) => (d.date < a ? d.date : a), '9999');
  return q.sort === 'price'
    ? out.sort((a, b) => (a.brand === b.brand ? low(a) - low(b) : 0))
    : out.sort((a, b) => first(a).localeCompare(first(b)));
}

// 꼭 맞는 일정이 없을 때 푸는 순서. 지역·기항지·출발지는 묻지 않은 곳을 답하게 되므로 풀지 않는다.
const RELAX = [
  ['nights', (q) => ({ nights: null })], ['discount', () => ({ discount: false })], ['price', () => ({ price: null })],
  ['brands', () => ({ brands: [] })], ['time', () => ({ months: [], ranges: [] })],
];

/** 맞는 일정을 찾고, 없으면 조건을 하나씩(그래도 없으면 차례로 겹쳐) 풀어 본다. dropped: 푼 조건의 이름 */
export function recommend(results, q, ctx) {
  const exact = filterSailings(results, q, ctx);
  if (exact.length) return { list: exact, dropped: [], query: q };
  const active = RELAX.filter(([k]) => (k === 'time' ? hasTime(q) : k === 'brands' ? q.brands.length : q[k]));
  const name = (k) => (q.soft.includes(k) ? null : q.labels[k]);
  const attempt = (steps) => {
    const query = Object.assign({ ...q }, ...steps.map(([, off]) => off(q)));
    const list = filterSailings(results, query, ctx);
    return list.length ? { list, dropped: steps.map(([k]) => name(k)).filter(Boolean), query } : null;
  };
  for (const step of active) { const hit = attempt([step]); if (hit) return hit; }
  for (let i = 2; i <= active.length; i += 1) { const hit = attempt(active.slice(0, i)); if (hit) return hit; }
  return { list: [], dropped: [], query: q };
}
