import { nightsInBucket } from '../conditions.js';

// 선사별 사이트와 가격 규칙 (설계 문서 "요금 유형 선택")
//  - 홀랜드아메리카: BASEPRICE 유형, 요금 코드 NHA
//  - 씨번: FLEXIBLE 유형, 요금 코드 NH1
//  환불 불가 RESTRICTED(QA 계열)는 사용하지 않는다.
export const CARNIVAL = {
  hal: { origin: 'https://www.hollandamerica.com', priceField: 'price_USD_BASEPRICE', fareField: 'fare_USD_BASEPRICE', fareCode: 'NHA' },
  sbn: { origin: 'https://www.seabourn.com', priceField: 'price_USD_FLEXIBLE', fareField: 'fare_USD_FLEXIBLE', fareCode: 'NH1' },
};

const PRICE_NOTE = '요금 확인 필요';

/** "Eurodam#@#ED" -> "Eurodam" */
const clean = (s) => String(s ?? '').split('#@#')[0].trim();

/** 가격이 규칙(요금 코드 일치, 숫자)을 만족하면 숫자, 아니면 null. 다른 유형으로 대체하지 않는다. */
function priceOf(cfg, doc) {
  const price = doc[cfg.priceField];
  if (doc[cfg.fareField] !== cfg.fareCode) return null;
  return typeof price === 'number' && Number.isFinite(price) ? price : null;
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
