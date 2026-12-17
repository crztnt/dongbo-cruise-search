import { nightsInBucket } from '../conditions.js';
import { getBrowser } from '../browser.js';

// au.ponant.com (아시아/호주 사이트, 요금 AUD). 폴고갱 항해도 같은 사이트에 있고 선박으로 구분한다.
const ORIGIN = 'https://au.ponant.com';
const API_REGION = 'aud_au_en_au_AU';
const PG_SHIP_CODE = 'PGC_PG';
export const PG_SHIP_NAME = 'Le Paul Gauguin';
const PRICE_NOTE = '요금 확인 필요';

// 선박 표시명 -> cruise_name_ship 필터 값 (2026-12-14 수집한 facets 기준)
export const PONANT_SHIPS = {
  'Le Lapérouse': 'EXPLORER_ER', 'Le Champlain': 'EXPLORER_EC', "Le Dumont d'Urville": 'EXPLORER_EU',
  'Le Boréal': 'SISTERSHIP_BO', "L'Austral": 'SISTERSHIP_AU', 'Le Bougainville': 'EXPLORER_EG',
  'Le Bellot': 'EXPLORER_EE', 'Le Soléal': 'SISTERSHIP_SO', 'Le Lyrial': 'SISTERSHIP_LY',
  'Le Commandant Charcot': 'POLAR_EXPLORER_CC', 'Le Jacques Cartier': 'EXPLORER_EX', 'Le Ponant': 'SAILING_SHIP_PO',
};

// 지역 키 -> pred-facet-destination 값. 알래스카는 사이트에 별도 항목이 없어 북미(AMERNORD)로 넓게 조회한다.
export const PONANT_REGION_CODES = {
  alaska: ['AMERNORD'], caribbean: ['CARAIBES'], mediterranean: ['EUSUDMED'], 'northern-europe': ['EUNORBAL'],
  atlantic: ['RIVAGES_ATLANTIQUES', 'ILES_ATLANTIQUE', 'TRANSAT'], arctic: ['ARCTIQUE'],
  'africa-mideast': ['OCEAN_INDIEN', 'MAGHREB_MO', 'AFRIQUE_AUSTRALE'],
  'south-pacific': ['ILES_PACIFIQUE'], antarctica: ['ANTARCTI'], asia: ['ASIE'], 'australia-nz': ['OCEANIE'],
  'latin-america': ['AMERIQUE_CENTRALE', 'AMERIQUE_SUD'],
  other: ['VGEMER'],
};
const REGION_CODES = PONANT_REGION_CODES;
const LENGTH_CODES = { N1_7: 'less_7_nights', N8_10: '8_to_10_nights', N11_13: '11_to_13_nights', N14_PLUS: 'more_14_nights' };

const isPg = (ship) => String(ship).includes('Paul Gauguin');
// 목록의 요금은 2인 객실 기준이라, 화면에는 2인 1실 기준 1인 요금(÷2)으로 보여 준다.
const toPrice = (v) => {
  const n = typeof v === 'number' ? v : parseFloat(v);
  return Number.isFinite(n) && n > 0 ? n / 2 : null;
};
const day = (s) => String(s).slice(0, 10);

/**
 * 검색 응답(products)을 표준 결과로 변환한다.
 * @param {'ponant'|'pg'} brand
 * @param {{products: object[]}} body
 * @param {import('../types.js').SearchQuery} query
 * @param {string} fetchedAt
 * @returns {import('../types.js').CruiseResult[]}
 */
export function parsePonantHits(brand, body, query, fetchedAt) {
  const results = [];
  const seen = new Set();
  for (const p of body.products ?? []) {
    if (brand === 'pg' ? !isPg(p.ship) : isPg(p.ship)) continue;
    const nights = Number(p.duration);
    if (!nightsInBucket(nights, query.nights)) continue;

    const all = [{ date: day(p.dates?.start), price: toPrice(p.price), url: p.itemUrl ? `${ORIGIN}${p.itemUrl}` : undefined }];
    for (const o of p.otherDates ?? []) {
      const d = o.data ?? {};
      if (!d.departure_date) continue;
      if (d.stock !== undefined && Number(d.stock) <= 0) continue; // 매진된 출발일
      // 다른 출발일은 다른 선박일 수 있다: 폴고갱 구분·선박 필터를 출발일마다 적용한다.
      const dShip = d.cruise_name_ship ? String(d.cruise_name_ship).split('_').pop() : p.ship;
      if (brand === 'pg' ? !isPg(dShip) : isPg(dShip)) continue;
      if (query.ship && dShip !== query.ship) continue;
      all.push({ date: day(d.departure_date), price: toPrice(d.price), url: d.itemUrl ? `${ORIGIN}${d.itemUrl}` : undefined, ...(dShip !== p.ship ? { ship: dShip } : {}) });
    }
    const byDate = new Map();
    for (const d of all) {
      if (query.months.length && !query.months.includes(d.date.slice(0, 7))) continue;
      if (!byDate.has(d.date)) byDate.set(d.date, d);
    }
    const departures = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
    if (!departures.length) continue;

    const id = p.sku;
    if (seen.has(id)) continue;
    seen.add(id);
    results.push({
      brand,
      id,
      name: p.name,
      ship: p.ship,
      embark: p.from,
      disembark: p.to,
      nights,
      departures,
      currency: 'AUD',
      priceNote: departures.some((d) => d.price === null) ? PRICE_NOTE : null,
      url: `${ORIGIN}${p.itemUrl}`,
      fetchedAt,
    });
  }
  return results;
}

/** 페이지 번호가 들어간 POST 본문을 만든다. */
export function buildPonantRequest(brand, query, page = 1) {
  const filters = { stock: ['true'] };
  if (query.months.length) filters.periode = query.months.map((m) => m.replace('-', '_'));
  if (query.nights) filters['pred-facet-length'] = [LENGTH_CODES[query.nights]];
  if (query.region && REGION_CODES[query.region]) filters['pred-facet-destination'] = REGION_CODES[query.region];
  if (brand === 'pg') {
    filters.cruise_name_ship = [PG_SHIP_CODE];
  } else {
    // 포낭 카드는 폴고갱 선박을 제외한다: 선택한 선박, 없으면 폴고갱을 뺀 모든 선박
    filters.cruise_name_ship = query.ship && PONANT_SHIPS[query.ship] ? [PONANT_SHIPS[query.ship]] : Object.values(PONANT_SHIPS);
  }
  return {
    page,
    filters,
    prediggoApiRegion: API_REGION,
    sortingCode: 'Date de départ',
    endpoint: 'simplePageContent',
    resultsPerPage: 12,
    pageId: 3,
  };
}

export const MAX_PAGES = 12; // 한 번에 12건 고정 -> 최대 144건

/** 기본 조회: au.ponant.com/cruises 를 열고 그 페이지 안에서 검색 API 를 호출한다(위장 없음). */
export async function fetchPonantHits(brand, query, signal) {
  const browser = await getBrowser();
  const ctx = await browser.newContext({ locale: 'en-AU', viewport: { width: 1366, height: 900 } });
  const onAbort = () => ctx.close().catch(() => {});
  signal?.addEventListener('abort', onAbort, { once: true });
  try {
    const page = await ctx.newPage();
    const resp = await page.goto(`${ORIGIN}/cruises`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    if (!resp || resp.status() >= 400) throw new Error(`blocked-or-unavailable:${resp?.status()}`);
    await page.waitForLoadState('load', { timeout: 15000 }).catch(() => {});

    const products = [];
    let truncated = false;
    for (let i = 1; i <= MAX_PAGES; i++) {
      const body = buildPonantRequest(brand, query, i);
      const json = await page.evaluate(async (b) => {
        const r = await fetch('/api/prediggo/search', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) });
        if (!r.ok) return { error: r.status };
        return r.json();
      }, body);
      if (json.error) throw new Error(`search-failed:${json.error}`);
      products.push(...(json.products ?? []));
      if (!(json.products ?? []).length) break; // 빈 쪽이면 더 없다(수집 범위 끝의 달이 '잘림'으로 표시되지 않게)
      if (i >= (json.totalPages ?? 1)) break;
      if (i === MAX_PAGES) truncated = true;
    }
    return { products, truncated };
  } finally {
    signal?.removeEventListener('abort', onAbort);
    await ctx.close().catch(() => {});
  }
}

/**
 * @param {'ponant'|'pg'} brand
 * @param {{ fetchHits?: typeof fetchPonantHits }} [deps]
 * @returns {import('../types.js').Adapter}
 */
export function createPonantAdapter(brand, deps = {}) {
  const fetchHits = deps.fetchHits ?? fetchPonantHits;
  return {
    brand,
    label: brand === 'ponant' ? '포낭' : '폴고갱크루즈',
    unsupported(query) {
      if (!query.ship) return [];
      const ok = brand === 'pg' ? query.ship === PG_SHIP_NAME : Boolean(PONANT_SHIPS[query.ship]);
      return ok ? [] : ['선박'];
    },
    async search(query, ctx) {
      const body = await fetchHits(brand, query, ctx.signal);
      return Object.assign(parsePonantHits(brand, body, query, new Date().toISOString()), { truncated: Boolean(body.truncated) });
    },
  };
}
