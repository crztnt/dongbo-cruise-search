import { nightsInBucket } from './conditions.js';

/** 같은 일정(brand+id)이 월별 조회에서 여러 번 나오면 출발일을 합친다. 브라우저에서도 쓰므로 DOM·Node 전용 API 없음. */
export function mergeResults(list) {
  const map = new Map();
  for (const r of list) {
    // 포낭은 다른 항로나 반대 방향의 상품에 같은 코드를 쓰기도 한다
    const key = [r.brand, r.id, r.nights, embarkCity(r.embark)].join(':');
    const prev = map.get(key);
    if (!prev) { map.set(key, { ...r, departures: [...r.departures] }); continue; }
    // 같은 상품을 달마다 다른 배가 운항하기도 한다. 카드에 적힌 배와 다르면 출발일에 배를 적어 둔다.
    const other = r.shipKey !== prev.shipKey;
    const seen = new Set(prev.departures.map((d) => `${d.date}|${d.shipKey ?? prev.shipKey}`));
    for (const d of r.departures) {
      if (!seen.has(`${d.date}|${d.shipKey ?? r.shipKey}`)) prev.departures.push(other && !d.shipKey ? { ...d, ship: r.ship, shipKey: r.shipKey } : d);
    }
    if (r.fareAsOf) prev.fareAsOf ??= r.fareAsOf;
    prev.regions = [...new Set([...(prev.regions ?? []), ...(r.regions ?? [])])];
  }
  for (const r of map.values()) r.departures.sort((a, b) => a.date.localeCompare(b.date));
  return [...map.values()];
}

/** 상품 코드로 찾은 운항일정이 이 상품의 것인가. 같은 코드를 쓰는 다른 항로(길이가 다름)와 반대 방향의 일정을 걸러 낸다. */
export function itineraryFits(it, r) {
  const stops = it?.stops ?? [];
  if (!stops.length) return true;
  const from = embarkCity(r.embark);
  const city = (s) => embarkCity(s.portKo ?? s.port);
  if (city(stops[0]) === from) return true;
  return city(stops.at(-1)) !== from && Math.abs(stops.at(-1).offset - r.nights) <= 3;
}

/**
 * 수집된 결과를 화면 조건으로 거른다.
 * @param {any[]} results
 * @param {{ months: string[], region: string|null, nights: string|null, ship: string|null }} query
 */
/** 출발지 이름에서 도시만 뽑는다('다윈, 호주'·'다윈(호주)' -> '다윈'). 같은 도시의 표기 차이를 하나로 묶는 데 쓴다. */
export function embarkCity(name) {
  return String(name ?? '').split(/[,(]/)[0].trim();
}

export function filterResults(results, query) {
  const out = [];
  for (const r of results) {
    if (query.region && !(r.regions ?? []).includes(query.region)) continue;
    if (!nightsInBucket(r.nights, query.nights)) continue;
    const want = [query.embark].flat().filter(Boolean); // 문자열 하나도, 여러 곳(배열)도 받는다. 비어 있으면 전체
    if (want.length && !want.includes(embarkCity(r.embark))) continue;
    const departures = r.departures.filter((d) => {
      if (query.months.length && !query.months.some((m) => d.date.startsWith(m))) return false;
      if (query.ship && (d.shipKey ?? r.shipKey) !== query.ship) return false;
      return true;
    });
    if (departures.length) out.push({ ...r, departures });
  }
  return out;
}

/** 전체 조회 결과에 "어느 지역 조회에서 나왔는지"를 붙인다. */
export function tagRegions(full, byRegion) {
  const ids = Object.fromEntries(Object.entries(byRegion).map(([k, list]) => [k, new Set(list.map((x) => x.id))]));
  return full.map((r) => ({ ...r, regions: Object.keys(ids).filter((k) => ids[k].has(r.id)) }));
}

/**
 * 선택한 지역에 속한 상품의 출발 도시만 모은다(가나다순). 지역이 비어 있으면 null = 제한 없음.
 * @param {object[]} dataList 선사별 수집 데이터(public/data/{brand}.json)
 * @param {string|null} region
 */
export function embarkCitiesInRegion(dataList, region) {
  if (!region) return null;
  const set = new Set();
  for (const data of dataList) {
    for (const m of Object.values(data?.months ?? {})) {
      for (const r of m.results ?? []) {
        if (!(r.regions ?? []).includes(region) || typeof r.embark !== 'string') continue;
        const c = embarkCity(r.embark);
        if (c) set.add(c);
      }
    }
  }
  return [...set].sort((a, b) => a.localeCompare(b, 'ko'));
}

/**
 * 선택한 지역·출발지·출발 월에 해당하는 항차를 운항하는 선박 키 집합. 아무것도 고르지 않았다면 null = 제한 없음.
 * 상품의 shipKey 와 출발일별 shipKey 를 모두 읽는다.
 * @param {object[]} dataList 선사별 수집 데이터
 * @param {{region?: string|null, embarks?: string[], months?: string[], nights?: string|null}} sel
 */
export function shipsForSelection(dataList, { region, embarks, months, nights } = {}) {
  const want = (embarks ?? []).filter(Boolean);
  const wantMonths = (months ?? []).filter(Boolean);
  if (!region && !want.length && !wantMonths.length && !nights) return null;
  const set = new Set();
  for (const data of dataList) {
    for (const m of Object.values(data?.months ?? {})) {
      for (const r of m.results ?? []) {
        if (region && !(r.regions ?? []).includes(region)) continue;
        if (want.length && !want.includes(embarkCity(r.embark))) continue;
        if (!nightsInBucket(r.nights, nights || null)) continue;
        // 출발일마다 선박을 본다. 고른 월이 있으면 그 달에 출발하는 날짜만 센다.
        for (const d of r.departures ?? []) {
          if (wantMonths.length && !wantMonths.some((m) => String(d.date).startsWith(m))) continue;
          const ship = d.shipKey ?? r.shipKey;
          if (ship) set.add(ship);
        }
      }
    }
  }
  return set;
}
