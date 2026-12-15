import { toKo } from './ko.js';

// 상품 상세 페이지에서 지도 이미지와 일정표(기항지)를 읽는다. 순수 함수: HTML 문자열 -> 데이터.
// 반환: { mapUrl: string|null, stops: [{ day, port, arrive?, depart?, text? }] } 또는 null(읽을 수 없음)

/** 저장 형식 버전. 올리면 수집기가 예전 형식의 캐시를 다시 받는다. */
export const ITINERARY_VERSION = 2;

const CARNIVAL_MAPS = {
  hal: (id) => `https://www.hollandamerica.com/content/dam/hal/maps/${id}/${id}_tablet_2x.jpg`,
  sbn: (id) => `https://www.seabourn.com/content/dam/sbn/maps/${id}/${id}_tablet_2x.jpg`,
};

const isHttps = (u) => (typeof u === 'string' && /^https:\/\//i.test(u) ? u : null);

const MONTHS = { Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5, Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11 };
/** 'Jan 02, 2027' -> UTC 자정의 밀리초(해석 실패 시 null) */
function usDate(text) {
  const m = /^([A-Z][a-z]{2}) (\d{1,2}), (\d{4})$/.exec(String(text ?? '').trim());
  return m && m[1] in MONTHS ? Date.UTC(+m[3], MONTHS[m[1]], +m[2]) : null;
}
const clockOrNull = (t) => (/^\d{1,2}:\d{2}$/.test(String(t ?? '').trim()) ? String(t).trim().padStart(5, '0') : null);

function parseCarnival(brand, text, id) {
  let json;
  try { json = JSON.parse(text); } catch { return null; }
  const items = json?.itineraryListItems;
  if (!Array.isArray(items) || !items.length) return null;
  const base = usDate(items[0]?.itineraryDate?.[0]);
  if (base === null) return null;
  const stops = [];
  for (const it of items) {
    const port = String(it?.title ?? '').trim();
    const dates = (it?.itineraryDate ?? []).map(usDate).filter((d) => d !== null);
    if (!port || !dates.length) continue;
    const offset = Math.round((dates[0] - base) / 86400000);
    const end = Math.round((dates[dates.length - 1] - base) / 86400000);
    const stop = { offset, port, arrive: clockOrNull(it.arrivalTime), depart: clockOrNull(it.departTime) };
    if (end > offset) stop.offsetEnd = end;
    stops.push(stop);
  }
  if (!stops.length) return null;
  return { v: ITINERARY_VERSION, mapUrl: /^[A-Za-z0-9]+$/.test(id) ? CARNIVAL_MAPS[brand](id) : null, stops };
}

/** Next.js 페이지에 들어 있는 스트리밍 데이터 조각을 이어 붙인다. */
function nextPayload(html) {
  return [...html.matchAll(/self\.__next_f\.push\(\[1,"([\s\S]*?)"\]\)<\/script>/g)]
    .map((m) => { try { return JSON.parse(`"${m[1]}"`); } catch { return ''; } })
    .join('');
}

/** payload 안에서 key 뒤에 오는 첫 번째 JSON 배열을 괄호 짝을 맞춰 잘라 낸다. */
function arrayAfter(payload, key) {
  const at = payload.indexOf(key);
  if (at < 0) return null;
  const start = at + key.length - 1;
  let depth = 0;
  let inStr = false;
  for (let i = start; i < payload.length; i++) {
    const ch = payload[i];
    if (inStr) {
      if (ch === '\\') i++;
      else if (ch === '"') inStr = false;
    } else if (ch === '"') inStr = true;
    else if (ch === '[') depth++;
    else if (ch === ']' && --depth === 0) {
      try { return JSON.parse(payload.slice(start, i + 1)); } catch { return null; }
    }
  }
  return null;
}

const ENTITIES = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&nbsp;': ' ' };
function plainText(html) {
  return String(html ?? '')
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, '')
    .replace(/<[^>]*>/g, '')
    .replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (e) => ENTITIES[e])
    .replace(/\s+/g, ' ')
    .trim();
}

const dayStart = (s) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
const clock = (s) => (s ? String(s).slice(11, 16) : null);

function parsePonant(html) {
  const payload = nextPayload(html);
  const raw = arrayAfter(payload, '"stopovers":[');
  if (!Array.isArray(raw) || !raw.length) return null;
  const first = raw[0].departure_date ?? raw[0].arrival_date;
  const base = first ? dayStart(first) : null;
  const stops = raw.map((s) => {
    const when = s.arrival_date ?? s.departure_date;
    return {
      offset: base !== null && when ? Math.round((dayStart(when) - base) / 86400000) : null,
      port: String(s.port_name ?? '').trim(),
      arrive: clock(s.arrival_date),
      depart: clock(s.departure_date),
      text: plainText(s.description),
    };
  }).filter((s) => s.port);
  if (!stops.length) return null;

  let mapUrl = null;
  const at = payload.indexOf('"code_type":"CROISIERE_CARTE"');
  if (at > 0) {
    const objStart = payload.lastIndexOf('{', at);
    const m = payload.slice(objStart, at).match(/"url":"([^"]+)"/);
    mapUrl = isHttps(m?.[1]);
  }
  return { v: ITINERARY_VERSION, mapUrl, stops };
}

/** 기항지에 한글 이름(portKo)을 붙인다. 사전에 없으면 붙이지 않고 영어 원문만 쓴다. */
export function localizeItinerary(it) {
  if (!it) return it;
  return {
    ...it,
    stops: it.stops.map((s) => {
      const ko = toKo('port', s.port);
      return ko !== s.port ? { ...s, portKo: ko } : { ...s };
    }),
  };
}

/** @param {'hal'|'sbn'|'ponant'|'pg'} brand */
export function parseItinerary(brand, html, id) {
  if (typeof html !== 'string') return null;
  if (brand === 'hal' || brand === 'sbn') return parseCarnival(brand, html, id);
  if (brand === 'ponant' || brand === 'pg') return parsePonant(html);
  return null;
}

/** 일정 데이터를 받을 주소. HAL·SBN 은 일정 JSON, 포낭 계열은 상세 페이지. 모르는 형식이면 null. */
export function itineraryFetchUrl(brand, url) {
  if (brand === 'hal' || brand === 'sbn') {
    const m = /^(https:\/\/[^/]+)\/en\/find-a-cruise\/([a-z0-9]+)\/([a-z0-9]+)\/?$/i.exec(String(url ?? ''));
    return m ? `${m[1]}/bin/carnival/${brand}/global/en/find-a-cruise/${m[2]}/${m[3]}/itinerarylistview.v2.json` : null;
  }
  return url ?? null;
}
