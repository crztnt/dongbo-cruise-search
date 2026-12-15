import { toKo } from './ko.js';

// 상품 상세 페이지에서 지도 이미지와 일정표(기항지)를 읽는다. 순수 함수: HTML 문자열 -> 데이터.
// 반환: { mapUrl: string|null, stops: [{ day, port, arrive?, depart?, text? }] } 또는 null(읽을 수 없음)

const CARNIVAL_MAPS = {
  hal: (id) => `https://www.hollandamerica.com/content/dam/hal/maps/${id}/${id}_tablet_2x.jpg`,
  sbn: (id) => `https://www.seabourn.com/content/dam/sbn/maps/${id}/${id}_tablet_2x.jpg`,
};

const isHttps = (u) => (typeof u === 'string' && /^https:\/\//i.test(u) ? u : null);

function parseCarnival(brand, html, id) {
  const scripts = [...html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)];
  for (const m of scripts) {
    let json;
    try { json = JSON.parse(m[1]); } catch { continue; }
    const items = json?.itinerary?.itemListElement;
    if (!Array.isArray(items) || !items.length) continue;
    const stops = items
      .map((e) => ({ day: null, port: String(e?.item?.name ?? '').trim() }))
      .filter((s) => s.port);
    if (!stops.length) continue;
    const mapUrl = /^[A-Za-z0-9]+$/.test(id) ? CARNIVAL_MAPS[brand](id) : null;
    return { mapUrl, stops };
  }
  return null;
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
      day: base !== null && when ? Math.round((dayStart(when) - base) / 86400000) + 1 : null,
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
  return { mapUrl, stops };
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
