import { nightsInBucket } from '../conditions.js';
import { getBrowser } from '../browser.js';

// 선사별 사이트와 가격 규칙 (설계 문서 "요금 유형 선택")
//  - 홀랜드아메리카: BASEPRICE 유형. 실제 전체 집계(2026-12-14)에서 요금 코드가 NH1 1,001건 / NHA 990건 / NH2 9건이라 NH 계열 3개를 허용
//  - 씨번: FLEXIBLE 유형, 요금 코드 NH1·NN1 허용(그 외는 "요금 확인 필요")
//  환불 불가 RESTRICTED(QA/QJ 계열)는 사용하지 않는다.
const FL = 'cruiseId,itineraryId,embarkPortCode,disembarkPortCode,shipId,shipVersion,shipName,tourId,name,entityId,embarkPortName,disembarkPortName,contentPath,soldOut,meta,arrivalDate,cruiseType,departDate,duration,destinationIds,excursionParentIds,price_USD_*,launch_price_USD_*,fare_USD_*,roomCategoryId_USD_*,taxesAndFeesCombined_USD_*,taxExpenses_USD_*';

// 선박명 -> shipId, 지역 키 -> destinationIds (2026-12-14 수집한 facets 기준)
// 홀랜드는 유럽이 한 묶음(E)이라 지중해·북유럽 모두 E 로 넓게 조회한다.
export const CARNIVAL = {
  hal: {
    origin: 'https://www.hollandamerica.com', endpoint: '/search/halcruisesearch', collapse: 'itineraryId', extra: [],
    priceField: 'price_USD_BASEPRICE', fareField: 'fare_USD_BASEPRICE', fareCodes: ['NHA', 'NH1', 'NH2'],
    ships: { 'Nieuw Amsterdam': 'NA', Eurodam: 'ED', Oosterdam: 'OS', Westerdam: 'WE', Koningsdam: 'KO', Zaandam: 'AA', 'Nieuw Statendam': 'NS', Rotterdam: 'RN', Zuiderdam: 'UU', Noordam: 'NO', Volendam: 'VO' },
    regions: {
      alaska: ['A'], 'canada-new-england': ['N'], caribbean: ['C'], 'panama-canal': ['T'], mediterranean: ['E'], 'northern-europe': ['E'],
      'south-pacific': ['H', 'P'], antarctica: ['S'], asia: ['O'], 'australia-nz': ['P'], 'latin-america': ['S', 'M', 'T'],
      'world-special': ['W'], other: ['L'],
    },
  },
  sbn: {
    origin: 'https://www.seabourn.com', endpoint: '/search/sbncruisesearch', collapse: 'entityId', extra: ['soldOut=false'],
    priceField: 'price_USD_FLEXIBLE', fareField: 'fare_USD_FLEXIBLE', fareCodes: ['NH1', 'NN1'],
    ships: { 'Seabourn Ovation': 'SV', 'Seabourn Venture': 'VN', 'Seabourn Quest': 'SQ', 'Seabourn Encore': 'SE', 'Seabourn Pursuit': 'PS' },
    regions: {
      alaska: ['A'], 'canada-new-england': ['N'], caribbean: ['C'], 'panama-canal': ['T'], mediterranean: ['EM'], 'northern-europe': ['EN'],
      atlantic: ['ET'], arctic: ['ER', 'Y'], 'africa-mideast': ['I'], 'south-pacific': ['P'], antarctica: ['S'], asia: ['O'],
      'australia-nz': ['P'], 'latin-america': ['S', 'Z'], expedition: ['D'], 'world-special': ['W', 'J', 'X'],
    },
  },
};

const PRICE_NOTE = '요금 확인 필요';

/** "Eurodam#@#ED" -> "Eurodam" */
const clean = (s) => String(s ?? '').split('#@#')[0].trim();

/** 가격이 규칙(요금 코드 일치, 숫자)을 만족하면 숫자, 아니면 null. 다른 유형으로 대체하지 않는다. */
function priceOf(cfg, doc) {
  const price = doc[cfg.priceField];
  if (!cfg.fareCodes.includes(doc[cfg.fareField])) return null;
  return typeof price === 'number' && Number.isFinite(price) && price > 0 ? price : null;
}

/**
 * 검색 응답의 docs 를 표준 결과로 변환한다.
 * @param {'hal'|'sbn'} brand
 * @param {object[]} docs response.docs
 * @param {import('../types.js').SearchQuery} query
 * @param {string} fetchedAt
 * @param {Record<string, {docs: object[]}>} [expanded] 같은 itineraryId 의 다른 출발일(홀랜드)
 * @returns {import('../types.js').CruiseResult[]}
 */
export function parseCarnivalDocs(brand, docs, query, fetchedAt, expanded = {}) {
  const cfg = CARNIVAL[brand];
  const groups = new Map();

  for (const doc of docs) {
    const sailings = [doc, ...(expanded[doc.itineraryId]?.docs ?? [])];
    const g = groups.get(doc.itineraryId) ?? { head: doc, sailings: [] };
    g.sailings.push(...sailings);
    groups.set(doc.itineraryId, g);
  }

  const results = [];
  for (const [itineraryId, { head, sailings }] of groups) {
    if (!nightsInBucket(Number(head.duration), query.nights)) continue;

    const seen = new Set();
    const departures = [];
    for (const s of sailings) {
      if (s.soldOut === true) continue;
      const key = s.cruiseId ?? s.entityId;
      if (seen.has(key)) continue;
      seen.add(key);
      const date = String(s.departDate).slice(0, 10); // UTC 날짜 고정(시간대 변환 없음)
      if (query.months.length && !query.months.includes(date.slice(0, 7))) continue;
      departures.push({ date, price: priceOf(cfg, s) });
    }
    if (!departures.length) continue;
    departures.sort((a, b) => a.date.localeCompare(b.date));

    results.push({
      brand,
      id: itineraryId,
      name: head.name,
      ship: clean(head.shipName),
      embark: clean(head.embarkPortName),
      disembark: clean(head.disembarkPortName),
      nights: Number(head.duration),
      departures,
      currency: 'USD',
      priceNote: departures.some((d) => d.price === null) ? PRICE_NOTE : null,
      url: `${cfg.origin}/en${head.contentPath}`,
      fetchedAt,
    });
  }
  return results;
}

const DURATION = { N1_7: '[1 TO 7]', N8_10: '[8 TO 10]', N11_13: '[11 TO 13]', N14_PLUS: '[14 TO *]' };

function monthRange(ym) {
  const [y, m] = ym.split('-').map(Number);
  const ny = m === 12 ? y + 1 : y;
  const nm = m === 12 ? 1 : m + 1;
  const p = (n) => String(n).padStart(2, '0');
  return `[${y}-${p(m)}-01T00:00:00Z TO ${ny}-${p(nm)}-01T00:00:00Z}`;
}

/** 검색 조건을 Solr fq 목록으로 변환한다. */
export function buildCarnivalFq(brand, query) {
  const cfg = CARNIVAL[brand];
  const fq = ['departDate:[NOW/DAY+1DAY TO *]'];
  if (query.months.length) fq.push(`departDate:(${query.months.map(monthRange).join(' OR ')})`);
  if (query.nights) fq.push(`duration:${DURATION[query.nights]}`);
  if (query.ship && cfg.ships[query.ship]) fq.push(`shipId:${cfg.ships[query.ship]}`);
  if (query.region && cfg.regions[query.region]) fq.push(`destinationIds:(${cfg.regions[query.region].join(' OR ')})`);
  return fq;
}

/** 선사 사이트의 검색 주소 (페이지 안에서 같은 출처로 호출한다). */
export function buildCarnivalUrl(brand, query, start, rows) {
  const cfg = CARNIVAL[brand];
  const parts = [`start=${start}`, `rows=${rows}`, 'country=global', 'language=en', 'sort=departDate%20asc'];
  for (const f of buildCarnivalFq(brand, query)) parts.push(`fq=${encodeURIComponent(f)}`);
  parts.push(...cfg.extra);
  parts.push(`fq=${encodeURIComponent(`{!tag=collapse}{!collapse field=${cfg.collapse}}`)}`);
  parts.push('expand=true', 'expand.rows=50', `fl=${encodeURIComponent(FL)}`);
  return `${cfg.origin}${cfg.endpoint}?${parts.join('&')}`;
}

const PAGE_ROWS = 20;
// 20건씩 20쪽 = 월 최대 400건. 성수기 달은 100건을 넘기므로 5쪽에서 끊으면 뒤쪽 항차가 빠진다.
export const MAX_PAGES = 20;

/**
 * 기본 조회: Playwright 로 공식 검색 페이지를 열고, 그 페이지 안에서 같은 출처의 검색 주소를 호출한다.
 * (헤더·지문 위장 없음. 차단되면 예외 -> 오케스트레이터가 링크 카드로 전환)
 */
export async function fetchCarnivalDocs(brand, query, signal) {
  const cfg = CARNIVAL[brand];
  const browser = await getBrowser();
  const ctx = await browser.newContext({ locale: 'en-US', viewport: { width: 1366, height: 900 } });
  const onAbort = () => ctx.close().catch(() => {});
  signal?.addEventListener('abort', onAbort, { once: true });
  try {
    const page = await ctx.newPage();
    const resp = await page.goto(`${cfg.origin}/en/find-a-cruise`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    if (!resp || resp.status() >= 400) throw new Error(`blocked-or-unavailable:${resp?.status()}`);
    await page.waitForLoadState('load', { timeout: 15000 }).catch(() => {});

    const docs = [];
    const expanded = {};
    let truncated = false;
    for (let i = 0; i < MAX_PAGES; i++) {
      const url = buildCarnivalUrl(brand, query, i * PAGE_ROWS, PAGE_ROWS);
      const body = await page.evaluate(async (u) => {
        const r = await fetch(u, { headers: { accept: 'application/json' } });
        if (!r.ok) return { error: r.status };
        return r.json();
      }, url);
      if (body.error) throw new Error(`search-failed:${body.error}`);
      docs.push(...body.response.docs);
      Object.assign(expanded, body.expanded ?? {});
      if (docs.length >= body.response.numFound || body.response.docs.length === 0) break;
      if (i === MAX_PAGES - 1) truncated = true;
    }
    return { docs, expanded, truncated };
  } finally {
    signal?.removeEventListener('abort', onAbort);
    await ctx.close().catch(() => {});
  }
}

/**
 * @param {'hal'|'sbn'} brand
 * @param {{ fetchDocs?: typeof fetchCarnivalDocs }} [deps]
 * @returns {import('../types.js').Adapter}
 */
export function createCarnivalAdapter(brand, deps = {}) {
  const cfg = CARNIVAL[brand];
  const fetchDocs = deps.fetchDocs ?? fetchCarnivalDocs;
  return {
    brand,
    label: brand === 'hal' ? '홀랜드아메리카라인' : '씨번',
    unsupported(query) {
      const missing = [];
      if (query.ship && !cfg.ships[query.ship]) missing.push('선박');
      return missing;
    },
    async search(query, ctx) {
      const { docs, expanded, truncated } = await fetchDocs(brand, query, ctx.signal);
      return Object.assign(parseCarnivalDocs(brand, docs, query, new Date().toISOString(), expanded), { truncated: Boolean(truncated) });
    },
  };
}
