// 디즈니 객실 종류별 최저 요금: 팬 사이트 DCL Guide 의 공개 파일(CC BY 4.0, 출처 표시 조건, 주 1회 갱신)을 쓴다.
// 원본은 "2인 1실 총액, 세금·수수료 포함, 빈 값은 매진"이다. 화면에는 다른 선사와 같게 1인 요금(절반)으로 바꿔 보여 준다.
export const FARES_URL = 'https://dclguide.com/data/sailings.json';
export const CABINS = [['inside', '인사이드'], ['oceanview', '오션뷰'], ['verandah', '발코니'], ['concierge', '컨시어지']];

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** 원본 파일 -> { asOf, sailings: Map('선박|출발일' -> { nights, cabins }) }. 형식이 다르면 null. */
export function parseFares(json) {
  if (!Array.isArray(json?.sailings) || !DATE.test(json.updated ?? '')) return null;
  const sailings = new Map();
  for (const s of json.sailings) {
    if (typeof s?.ship !== 'string' || !DATE.test(s.sailDate ?? '')) continue;
    const cabins = {};
    for (const [key] of CABINS) {
      const v = s[key];
      if (v === null) cabins[key] = null; // 매진
      else if (typeof v === 'number' && v > 0 && v < 1_000_000) cabins[key] = Math.round(v / 2);
      // 그 밖의 값은 알 수 없는 것이라 매진으로 단정하지 않고 비워 둔다
    }
    sailings.set(`${s.ship}|${s.sailDate}`, { nights: s.nights, cabins });
  }
  return sailings.size ? { asOf: json.updated, sailings } : null;
}

/** 이전에 저장한 disney.json 에서 요금을 되살린다(요금 파일을 받지 못한 날에 쓴다). */
export function faresFromData(data) {
  const sailings = new Map();
  let asOf = null;
  for (const m of Object.values(data?.months ?? {})) {
    for (const r of m.results ?? []) {
      for (const d of r.departures ?? []) {
        if (!d.cabins || !r.fareAsOf) continue;
        asOf = r.fareAsOf;
        sailings.set(`${r.shipKey}|${d.date}`, { nights: r.nights, cabins: d.cabins });
      }
    }
  }
  return asOf ? { asOf, sailings } : null;
}

/** 일정 데이터에 요금을 붙인다. 선박·출발일·박수가 모두 같을 때만 붙이고, 없으면 요금은 null 그대로 둔다. */
export function applyFares(data, fares) {
  if (!fares) return { matched: 0, total: 0 };
  let matched = 0;
  let total = 0;
  for (const m of Object.values(data.months)) {
    for (const r of m.results) {
      for (const d of r.departures) {
        total++;
        const f = fares.sailings.get(`${r.shipKey}|${d.date}`);
        if (!f || f.nights !== r.nights || !Object.keys(f.cabins).length) continue;
        matched++;
        const open = Object.values(f.cabins).filter((v) => v !== null);
        d.cabins = f.cabins;
        d.price = open.length ? Math.min(...open) : null;
        r.fareAsOf = fares.asOf;
      }
    }
  }
  return { matched, total };
}

export async function fetchFares() {
  const res = await fetch(FARES_URL, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; DongboCruiseSchedule/1.0)' }, signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return parseFares(await res.json());
}
