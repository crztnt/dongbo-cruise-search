// 큐레이션 질문의 조건 계산. 화면(public/curation.js)과 분리해 두고, 브라우저에서도 그대로 쓴다.
import { nightsInBucket } from './conditions.js';

export { mergeResults } from './snapshot.js';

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

/** 추천 기간(박수 범위)에 드는가. span.except 의 지역은 그 지역만의 범위를 쓴다. */
function inSpan(r, regions, span) {
  if (!span) return true;
  const keys = (r.regions ?? []).filter((k) => !regions.length || regions.includes(k));
  return (keys.length ? keys : [null]).some((k) => {
    const { min, max } = span.except?.[k] ?? span;
    return r.nights >= min && r.nights <= max;
  });
}

/** 출발일이 'MM-DD' 구간 [시작, 끝] 에 드는가. 시작이 끝보다 늦으면 해를 넘기는 구간(겨울)이다. */
export function inRange(date, [from, to]) {
  const day = date.slice(5, 10);
  return from <= to ? day >= from && day <= to : day >= from || day <= to;
}

/** 고른 조건에 맞는 일정. 출발일은 고른 달만 남긴다. 지역·선사는 하나라도 맞으면 포함한다. */
export function matching(results, { months = [], regions = [], nights = null, brands = [], span = null, ranges = [] } = {}) {
  const out = [];
  for (const r of results) {
    if (brands.length && !brands.includes(r.brand)) continue;
    if (regions.length && !regions.some((k) => r.regions?.includes(k))) continue;
    if (!nightsInBucket(r.nights, nights) || !inSpan(r, regions, span)) continue;
    const departures = r.departures.filter((d) => !months.length || months.some((m) => d.date.startsWith(m)))
      .filter((d) => !ranges.length || ranges.some((x) => inRange(d.date, x)));
    if (departures.length) out.push({ ...r, departures });
  }
  return out;
}

/** 박수 범위가 보기 하나에 모두 들어가는가 */
export function bucketHolds(key, { min, max }) {
  return nightsInBucket(min, key) && nightsInBucket(Math.min(max, 999), key);
}

export function regionOptions(results, sel, defs) {
  const found = matching(results, { ...sel, regions: [] });
  return defs
    .map((d) => ({ ...d, count: matching(found, { ...sel, regions: [d.key] }).length }))
    .filter((d) => d.count)
    .sort((a, b) => b.count - a.count);
}

export function nightsOptions(results, sel, buckets) {
  const found = matching(results, { months: sel.months, regions: sel.regions, ranges: sel.ranges, brands: sel.pool });
  return buckets.map((b) => ({ ...b, count: found.filter((r) => nightsInBucket(r.nights, b.key)).length }));
}

export function brandSummaries(results, sel) {
  const out = {};
  for (const r of matching(results, { months: sel.months, regions: sel.regions, nights: sel.nights, span: sel.span, ranges: sel.ranges })) {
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
