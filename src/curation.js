// 큐레이션 질문의 조건 계산. 화면(public/curation.js)과 분리해 두고, 브라우저에서도 그대로 쓴다.
import { nightsInBucket } from './conditions.js';

const pad = (n) => String(n).padStart(2, '0');

/** "2027년 7월, 8월" 같은 입력을 'YYYY-MM' 목록으로 읽는다. 연도가 없으면 앞에 적은 연도, 그것도 없으면 가장 가까운 달. */
export function parseMonths(text, { now = new Date(), available = [] } = {}) {
  const thisYear = now.getFullYear();
  const nowKey = `${thisYear}-${pad(now.getMonth() + 1)}`;
  const tokens = String(text)
    .replace(/(내년|올해)\s*/g, (m, w) => `${w === '내년' ? thisYear + 1 : thisYear}년`)
    .replace(/(\d{2,4})\s*년\s*(\d{1,2})\s*월?/g, ' $1.$2 ')
    .split(/[,、/]|\s+|그리고|와|과/)
    .filter(Boolean);
  const months = new Set();
  const outOfRange = new Set();
  const invalid = [];
  let year = null;
  for (const token of tokens) {
    const full = token.match(/^(\d{2}|\d{4})[.\-](\d{1,2})월?$/) ?? token.match(/^(\d{4})(\d{2})$/);
    const only = full ? null : token.match(/^(\d{1,2})월?$/);
    const month = Number(full?.[2] ?? only?.[1]);
    if (!month || month > 12) { invalid.push(token); continue; }
    if (full) year = Number(full[1]) < 100 ? 2000 + Number(full[1]) : Number(full[1]);
    let y = year;
    if (!y) y = `${thisYear}-${pad(month)}` < nowKey ? thisYear + 1 : thisYear;
    const key = `${y}-${pad(month)}`;
    (available.includes(key) ? months : outOfRange).add(key);
  }
  return { months: [...months].sort(), invalid, outOfRange: [...outOfRange].sort() };
}

/** 고른 조건에 맞는 일정. 출발일은 고른 달만 남긴다. 지역·선사는 하나라도 맞으면 포함한다. */
export function matching(results, { months = [], regions = [], nights = null, brands = [] } = {}) {
  const out = [];
  for (const r of results) {
    if (brands.length && !brands.includes(r.brand)) continue;
    if (regions.length && !regions.some((k) => r.regions?.includes(k))) continue;
    if (!nightsInBucket(r.nights, nights)) continue;
    const departures = r.departures.filter((d) => !months.length || months.some((m) => d.date.startsWith(m)));
    if (departures.length) out.push({ ...r, departures });
  }
  return out;
}

export function regionOptions(results, months, defs) {
  const found = matching(results, { months });
  return defs
    .map((d) => ({ ...d, count: found.filter((r) => r.regions?.includes(d.key)).length }))
    .filter((d) => d.count)
    .sort((a, b) => b.count - a.count);
}

export function nightsOptions(results, sel, buckets) {
  const found = matching(results, { months: sel.months, regions: sel.regions });
  return buckets.map((b) => ({ ...b, count: found.filter((r) => nightsInBucket(r.nights, b.key)).length }));
}

export function brandSummaries(results, sel) {
  const out = {};
  for (const r of matching(results, { months: sel.months, regions: sel.regions, nights: sel.nights })) {
    const s = (out[r.brand] ??= { count: 0, minPrice: null, currency: r.currency });
    s.count += 1;
    for (const d of r.departures) {
      if (typeof d.price === 'number' && (s.minPrice === null || d.price < s.minPrice)) s.minPrice = d.price;
    }
  }
  return out;
}

export function maxNights(results, brand) {
  return results.reduce((max, r) => (r.brand === brand && r.nights > max ? r.nights : max), 0);
}
