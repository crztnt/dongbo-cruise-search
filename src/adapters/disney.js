import { nightsInBucket } from '../conditions.js';
import { embarkRegion } from '../embark-regions.js';
import { localizeResult } from '../localize.js';
import { embarkCity, mergeResults } from '../snapshot.js';
import { toKoPortLoose } from '../ko.js';
import { ITINERARY_VERSION, localizeItinerary } from '../itinerary.js';
import { linkFor } from './linkout.js';

/** @typedef {[number, number]} LonLat */

// 디즈니 공식 사이트는 일반 브라우저 자동 접속을 403 으로 거절한다(2026-12-30 확인, 우회하지 않는다).
// 그래서 크루즈 판매처 taoticket.com 의 공개 항로 페이지에서 일정을 읽는다.
//  - robots.txt 가 막은 주소(검색 결과, 항차별 상세, 예약)는 열지 않는다.
//  - 운항 일정만 쓴다. 판매처 요금은 디즈니 공식 요금과 달라(대조 결과 대체로 더 높음) 읽지 않고 price 는 항상 null 이다.
const ORIGIN = 'https://www.taoticket.com';
const BASE = '/en_US/co/disney-cruise-line';
const PRICE_NOTE = '요금 확인 필요';
const USER_AGENT = 'Mozilla/5.0 (compatible; DongboCruiseSchedule/1.0)';

export const DISNEY_SHIPS = ['Adventure', 'Believe', 'Destiny', 'Dream', 'Fantasy', 'Magic', 'Treasure', 'Wish', 'Wonder'].map((n) => `Disney ${n}`);

const ITINERARY_PATH = /^\/en_US\/co\/disney-cruise-line\/croc\/(\d+)\/itin-([0-9a-f]{32})$/;
const LIST_PATH = /^\/en_US\/co\/disney-cruise-line\/na\/disney-[a-z]+(?:\/[a-z]+(?:-\d{4})?)?$/;

/** 읽어도 되는 주소(선박 목록, 선박·월별 목록, 항로)인지. 그 밖의 주소는 모두 거절한다. */
export const isAllowedPath = (path) => ITINERARY_PATH.test(path) || LIST_PATH.test(path);

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const ENTITIES = { '&amp;': '&', '&#039;': "'", '&#39;': "'", '&quot;': '"', '&nbsp;': ' ' };
const text = (html) => String(html ?? '').replace(/<[^>]*>/g, ' ').replace(/&(?:amp|#0?39|quot|nbsp);/g, (e) => ENTITIES[e]).replace(/\s+/g, ' ').trim();

/** 'Apr 27, 2027' 또는 'Tuesday, April 27, 2027' -> '2027-04-27' */
function isoDate(s) {
  const m = /([A-Z][a-z]{2})[a-z]* (\d{1,2}), (\d{4})/.exec(s);
  const i = m ? MONTHS.indexOf(m[1]) : -1;
  return i < 0 ? null : `${m[3]}-${String(i + 1).padStart(2, '0')}-${m[2].padStart(2, '0')}`;
}

/** '3:00 PM' -> '15:00'. 'not found' 같은 값은 null. */
function clock(s) {
  const m = /^(\d{1,2}):(\d{2}) ([AP])M$/.exec(String(s ?? '').trim());
  return m ? `${String((Number(m[1]) % 12) + (m[3] === 'P' ? 12 : 0)).padStart(2, '0')}:${m[2]}` : null;
}

const ALASKA = /Juneau|Skagway|Ketchikan|Sitka|Icy Strait|Glacier|Tracy Arm|Endicott|Hubbard|Alaska|Stikine/i;
const CARIBBEAN = /Castaway Cay|Lookout|Lighthouse Point|Nassau|Bahamas|Cozumel|Progreso|Costa Maya|Cayman|George Town|Falmouth|Thomas|Tortola|Maarten|Martin|Johns|Bridgetown|Castries|Dominica|Aruba|Oranjestad|Willemstad|Curacao|Bonaire|San Juan|Kitts|Basseterre|Lucia|Barbados|Antigua|Grenada|Roatan|Bermuda/i;
const US_WEST = /Ensenada|Catalina|Cabo San Lucas|San Diego|Mazatlan|Puerto Vallarta/i;
const US_WEST_EMBARK = /^(San Diego|Los Angeles|San Francisco)/;
const US_EAST_GULF_EMBARK = /^(Port Canaveral|Fort Lauderdale|Miami|Galveston|New Orleans|San Juan)/;
const HAWAII = /Honolulu|Hilo|Kahului|Nawiliwili|Hawaii/i;
const EUROPE = { '지중해(유럽)': 'mediterranean', '북·서유럽': 'northern-europe' };

/** 지역은 판매처 분류('North America' 등)가 아니라 출항지와 기항지로 정한다. 판단할 수 없으면 빈 배열. */
export function disneyRegions(embark, ports) {
  if (/^Singapore/.test(embark)) return ['asia'];
  if (ports.some((p) => ALASKA.test(p))) return ['alaska'];
  if (ports.some((p) => HAWAII.test(p))) return ['south-pacific'];
  const europeOf = (port) => EUROPE[embarkRegion(embarkCity(toKoPortLoose(port ?? '')))];
  const europe = europeOf(embark);
  if (!europe && europeOf(ports.at(-1))) return ['atlantic'];
  if (europe) return [europe];
  if ((US_WEST_EMBARK.test(embark) || ports.some((p) => US_WEST.test(p))) && !ports.some((p) => /Castaway|Nassau|Cozumel/i.test(p))) return ['us-west'];
  if (US_EAST_GULF_EMBARK.test(embark) || ports.some((p) => CARIBBEAN.test(p))) return ['caribbean'];
  return [];
}

// 판매처는 산후안(푸에르토리코) 출발을 'Saint Johns'(앤티가)로 잘못 적는다. 디즈니 발표 일정과 대조해 확인(2026-12-30).
// 중간 기항지는 실제 앤티가일 수도 있어 원문을 그대로 둔다.
const homePort = (port) => (port === 'Saint Johns' ? 'San Juan' : port);
const SAN_JUAN = [-66.11, 18.46];

/** 항로 페이지의 지도 자료에서 항구 좌표를 읽는다. { 항구 이름: [경도, 위도] } */
function portCoords(html) {
  const block = /const stops = \[([\s\S]*?)\];/.exec(html)?.[1] ?? '';
  const out = { 'San Juan': SAN_JUAN };
  for (const m of block.matchAll(/name: '((?:[^'\\]|\\.)*)'[\s\S]*?coords: \[(-?[\d.]+), (-?[\d.]+)\]/g)) {
    const name = m[1].replace(/\\u([0-9a-fA-F]{4})/g, (_, c) => String.fromCharCode(parseInt(c, 16))).replace(/\s+/g, ' ').trim();
    if (name && name !== 'San Juan') out[name] = [Number(m[2]), Number(m[3])];
  }
  return out;
}

// 판매처 자료에는 디즈니의 두 번째 전용 섬 '룩아웃 케이'가 없고, 들르는 날이 해상 항해로 적혀 있다.
// 디즈니 발표 일정과 183항차를 대조한 결과(2026-12-30) 기항지가 틀린 71항차가 모두 아래 조건에 걸렸다.
const LOOKOUT_CAY = [-76.15, 24.62];
const MAX_KNOTS = 22;
function seaMiles(a, b) {
  const rad = Math.PI / 180;
  const h = Math.sin(((b[1] - a[1]) * rad) / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(((b[0] - a[0]) * rad) / 2) ** 2;
  return 6880 * Math.asin(Math.sqrt(h));
}
const reachable = (a, b, days) => seaMiles(a, b) <= MAX_KNOTS * (days * 24 - 9); // 저녁 출항, 아침 입항

/**
 * 출발·도착항, 매일의 일정, 항구 좌표가 모두 확실한 항로인지. 아래는 화면에 내보내지 않는다.
 *  - 비어 있는 날이 있거나 도착일이 박수와 다르다
 *  - 산후안을 세인트존스로 잘못 적었을 수 있는 중간 기항지가 있다
 *  - 해상 항해라고 적힌 날에 룩아웃 케이를 들를 수 있는 거리다(실제로는 기항일일 수 있다)
 */
export function isCompleteRoute({ result, itinerary }) {
  const { stops } = itinerary;
  const calls = stops.filter((s) => s.port !== 'At Sea');
  if (stops[0].port !== result.embark || stops.at(-1).port !== result.disembark || stops.at(-1).offset !== result.nights) return false;
  const days = new Set(stops.map((s) => s.offset));
  for (let i = 0; i <= result.nights; i++) if (!days.has(i)) return false;
  if (calls.some((s) => !s.at || s.port === 'Saint Johns')) return false;
  return stops.every((s) => {
    if (s.port !== 'At Sea') return true;
    const before = calls.findLast((c) => c.offset < s.offset);
    const after = calls.find((c) => c.offset > s.offset);
    return !(reachable(before.at, LOOKOUT_CAY, s.offset - before.offset) && reachable(LOOKOUT_CAY, after.at, after.offset - s.offset));
  });
}

/**
 * 항로 페이지 하나를 표준 결과와 일정표로 바꾼다. 읽을 수 없는 페이지면 null.
 * @returns {{ result: import('../types.js').CruiseResult, itinerary: object } | null}
 */
export function parseDisneyItinerary(html, path, fetchedAt) {
  // 기항 순서가 같으면 배가 달라도 itin 코드가 같다: 선박 번호까지 붙여야 상품이 섞이지 않는다.
  const id = ITINERARY_PATH.exec(path)?.slice(1).join('-');
  const head = /<h1>\s*Disney Cruise Line\s*([^<]*?)\s*:\s*(\d+) nights from ([^<]*?)\s+with\s+(Disney \w+)/.exec(html);
  if (!id || !head) return null;
  const [, areaRaw, nights, embarkRaw, ship] = head;
  // 판매처의 넓은 분류(샌디에이고 출발을 'Central America' 로 적는 등)는 상품명에 쓰지 않는다
  const area = /America|Far East/.test(areaRaw) ? '' : text(areaRaw);
  const embark = homePort(text(embarkRaw));
  const disembark = homePort(text(/Landing:\s*<strong>([^<]*)/.exec(html)?.[1]));

  const list = /Cruise itinerary[\s\S]*?<\/ul>/.exec(html)?.[0] ?? '';
  let base = null;
  const stops = [];
  for (const [li] of list.matchAll(/<li role="tab"[\s\S]*?<\/li>/g)) {
    const date = isoDate(text(/<em>([\s\S]*?)<\/em>/.exec(li)?.[1]));
    const port = text(/itinerario-porto">([\s\S]*?)<\/div>/.exec(li)?.[1]);
    if (!date || !port) continue;
    base ??= date;
    const atSea = /itinerario-navigazione/.test(li) || /^navigation$/i.test(port);
    const span = text(/<\/em>\s*<span>([\s\S]*?)<\/span>/.exec(li)?.[1]);
    const cut = span.indexOf('-');
    stops.push({
      offset: Math.round((Date.parse(date) - Date.parse(base)) / 86400000),
      port: atSea ? 'At Sea' : port,
      arrive: atSea ? null : clock(cut < 0 ? span : span.slice(0, cut)),
      depart: atSea || cut < 0 ? null : clock(span.slice(cut + 1)),
    });
  }

  if (stops.length) for (const s of [stops[0], stops.at(-1)]) s.port = homePort(s.port);
  const coords = portCoords(html);
  for (const s of stops) if (coords[s.port]) s.at = coords[s.port];

  const byDate = new Map();
  const dates = /Choose a departure date[\s\S]*$/.exec(html)?.[0] ?? '';
  for (const m of dates.matchAll(/<button[^>]*croc\/[\s\S]*?<\/button>/g)) {
    const date = isoDate(text(/<span>([^<]*)/.exec(m[0])?.[1]));
    if (date && !byDate.has(date)) byDate.set(date, { date, price: null });
  }
  const departures = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
  if (!departures.length || !stops.length) return null;

  return {
    result: {
      brand: 'disney',
      id,
      name: `${nights}-Night ${area ? `${area} ` : ''}Cruise from ${embark}`,
      ship,
      embark,
      disembark,
      nights: Number(nights),
      departures,
      currency: 'USD',
      priceNote: PRICE_NOTE,
      url: linkFor('disney', { months: [departures[0].date.slice(0, 7)] }),
      sourceUrl: `${ORIGIN}${path}`,
      fetchedAt,
      regions: disneyRegions(embark, stops.map((s) => s.port)),
    },
    itinerary: { v: ITINERARY_VERSION, mapUrl: null, stops },
  };
}

/** 선박 목록 페이지에서 총 항차 수, 월별 목록 주소, 항로 주소를 읽는다. */
export function parseDisneyList(html, slug) {
  const uniq = (re) => [...new Set([...html.matchAll(re)].map((m) => m[1]))].filter(isAllowedPath);
  const total = /(\d+) cruises<\/div>/.exec(html)?.[1];
  return {
    total: total === undefined ? null : Number(total),
    months: uniq(new RegExp(`["'](${BASE}/na/disney-${slug}/[a-z0-9-]+)["']`, 'g')),
    itineraries: uniq(new RegExp(`(${BASE}/croc/\\d+/itin-[0-9a-f]{32})`, 'g')),
  };
}

/** 페이지 하나를 받는다(위장 없음). 주소가 허용 범위를 벗어나면 요청하지 않는다. */
export async function fetchDisneyPage(path, signal) {
  if (!isAllowedPath(path)) throw new Error(`disallowed-path:${path}`);
  const timeout = AbortSignal.timeout(30_000);
  const res = await fetch(ORIGIN + path, {
    headers: { 'user-agent': USER_AGENT, 'accept-language': 'en' },
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  });
  if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { status: res.status });
  return res.text();
}

/**
 * 선박 목록 -> 선박·월별 목록 -> 항로 순서로 한 번에 한 쪽씩 천천히 읽는다. 한 쪽이라도 거절되면 멈춘다.
 * @returns {Promise<{ pages: object[], totals: Record<string, number|null>, unreadable: string[] }>}
 */
export async function crawlDisney({ fetchPage = fetchDisneyPage, pauseMs = 2000, signal, now = () => new Date().toISOString() } = {}) {
  let first = true;
  const get = async (path) => {
    if (!first && pauseMs) await new Promise((r) => setTimeout(r, pauseMs));
    first = false;
    signal?.throwIfAborted();
    return fetchPage(path, signal);
  };
  const totals = {};
  const paths = new Set();
  for (const ship of DISNEY_SHIPS) {
    const slug = ship.split(' ')[1].toLowerCase();
    const list = parseDisneyList(await get(`${BASE}/na/disney-${slug}`), slug);
    totals[ship] = list.total;
    list.itineraries.forEach((p) => paths.add(p));
    for (const month of list.months) parseDisneyList(await get(month), slug).itineraries.forEach((p) => paths.add(p));
  }
  const pages = [];
  const unreadable = [];
  for (const path of paths) {
    let html = '';
    // 없어진 항로(404·410)만 건너뛴다. 거절(403·429)이나 서버 오류는 그대로 멈춘다.
    try { html = await get(path); } catch (e) { if (e.status !== 404 && e.status !== 410) throw e; }
    const page = parseDisneyItinerary(html, path, now());
    if (page) pages.push(page); else unreadable.push(path);
  }
  return { pages, totals, unreadable };
}

/** 선박별로 사이트에 적힌 총 항차 수와 실제로 읽은 수를 비교한다. */
function coverageOf({ pages, totals }) {
  const seen = {};
  for (const { result: r } of pages) for (const d of r.departures) (seen[r.ship] ??= new Set()).add(`${r.id}|${d.date}`);
  return Object.fromEntries(Object.entries(totals).map(([ship, listed]) => [ship, { listed, collected: seen[ship]?.size ?? 0 }]));
}
const isShort = (coverage, ship) => {
  const c = coverage[ship];
  return !c || c.listed === null || c.collected < c.listed;
};

/** 한 배의 항해와 다음 항해 사이가 2일 이상 비는 기간. 판매처에 없는 항차(매진·미취급)나 정비 기간이다. */
function scheduleGaps(pages) {
  const DAY = 86400000;
  const byShip = {};
  for (const { result: r } of pages) for (const d of r.departures) (byShip[r.ship] ??= []).push({ from: Date.parse(d.date), to: Date.parse(d.date) + r.nights * DAY });
  const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
  return Object.entries(byShip).flatMap(([ship, list]) => {
    list.sort((a, b) => a.from - b.from);
    return list.slice(1).flatMap((next, i) => {
      const days = Math.round((next.from - list[i].to) / DAY);
      return days >= 2 ? [{ ship, from: iso(list[i].to), to: iso(next.from), days }] : [];
    });
  });
}

function selectResults(pages, query) {
  const out = [];
  for (const { result: r } of pages) {
    if (query.ship && r.ship !== query.ship) continue;
    if (query.region && !r.regions.includes(query.region)) continue;
    if (!nightsInBucket(r.nights, query.nights)) continue;
    const departures = r.departures.filter((d) => !query.months.length || query.months.includes(d.date.slice(0, 7)));
    if (departures.length) out.push({ ...r, departures, url: linkFor('disney', { months: [departures[0].date.slice(0, 7)] }) });
  }
  return out;
}

/** public/data/{brand}.json 과 같은 모양(월별 결과)으로 만든다. pages 를 주면 그 항로만 싣고, 빠진 항로가 있는 달은 '일부만 표시'로 둔다. coverage(판매처 표시 수 대비)와 gaps(일정 공백)는 누락 확인용. */
export function buildDisneyData(crawled, generatedAt, pages = crawled.pages) {
  const coverage = coverageOf(crawled);
  const months = {};
  const monthsOf = (p) => p.result.departures.map((d) => d.date.slice(0, 7));
  const dropped = new Set(crawled.pages.filter((p) => !pages.includes(p)).flatMap(monthsOf));
  const keys = [...new Set(pages.flatMap(monthsOf))].sort();
  for (const month of keys) {
    const raw = selectResults(pages, { months: [month], region: null, ship: null, nights: null });
    months[month] = {
      ok: true, fetchedAt: generatedAt, truncated: dropped.has(month) || raw.some((r) => isShort(coverage, r.ship)),
      results: mergeResults(raw.map(localizeResult)),
    };
  }
  return { brand: 'disney', generatedAt, coverage, gaps: scheduleGaps(crawled.pages), months };
}

/** public/data/itineraries/{brand}.json 과 같은 모양의 일정표. */
export function buildDisneyItineraries(crawled, generatedAt) {
  return { brand: 'disney', generatedAt, items: Object.fromEntries(crawled.pages.map((p) => [p.result.id, localizeItinerary(p.itinerary)])) };
}

/**
 * @param {{ crawl?: typeof crawlDisney }} [deps]
 * @returns {import('../types.js').Adapter}
 */
export function createDisneyAdapter(deps = {}) {
  const crawl = deps.crawl ?? crawlDisney;
  let cached = null; // 월·지역별 조회마다 사이트를 다시 읽지 않는다
  return {
    brand: 'disney',
    label: '디즈니크루즈라인',
    unsupported: (query) => (query.ship && !DISNEY_SHIPS.includes(query.ship) ? ['선박'] : []),
    async search(query, ctx) {
      cached ??= crawl({ signal: ctx.signal }).catch((e) => { cached = null; throw e; });
      const crawled = await cached;
      const results = selectResults(crawled.pages, query);
      const coverage = coverageOf(crawled);
      return Object.assign(results, { truncated: results.some((r) => isShort(coverage, r.ship)) });
    },
  };
}
