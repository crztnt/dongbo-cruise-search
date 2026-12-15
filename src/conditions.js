import { BRANDS } from './types.js';

const BUCKETS = {
  N1_7: [1, 7],
  N8_10: [8, 10],
  N11_13: [11, 13],
  N14_PLUS: [14, Infinity],
};

export const NIGHTS_BUCKETS = [
  { key: 'N1_7', ko: '1~7박' },
  { key: 'N8_10', ko: '8~10박' },
  { key: 'N11_13', ko: '11~13박' },
  { key: 'N14_PLUS', ko: '14박 이상' },
];

export const REGIONS = [
  { key: 'alaska', ko: '알래스카' },
  { key: 'caribbean', ko: '카리브해' },
  { key: 'mediterranean', ko: '지중해' },
  { key: 'northern-europe', ko: '북유럽' },
  { key: 'south-pacific', ko: '남태평양·타히티' },
  { key: 'antarctica', ko: '남극' },
  { key: 'asia', ko: '아시아' },
  { key: 'australia-nz', ko: '호주·뉴질랜드' },
  { key: 'latin-america', ko: '중남미' },
  { key: 'other', ko: '기타' },
];

/** @param {number} nights @param {string|null} bucket */
export function nightsInBucket(nights, bucket) {
  if (bucket == null) return true;
  const range = BUCKETS[bucket];
  if (!range) return false;
  return nights >= range[0] && nights <= range[1];
}

/** @param {string} s */
export function isValidMonth(s) {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(s);
}

const list = (v) => (v ? v.split(',').map((x) => x.trim()).filter(Boolean) : []);

/** @param {URLSearchParams} params @returns {import('./types.js').SearchQuery} */
export function parseQuery(params) {
  const months = list(params.get('months'));
  if (!months.every(isValidMonth)) throw new Error('invalid-query');

  const nights = params.get('nights') || null;
  if (nights !== null && !(nights in BUCKETS)) throw new Error('invalid-query');

  const region = params.get('region') || null;
  if (region !== null && !REGIONS.some((r) => r.key === region)) throw new Error('invalid-query');

  const brandList = list(params.get('brands'));
  if (!brandList.every((b) => BRANDS.includes(b))) throw new Error('invalid-query');

  return {
    months,
    region,
    ship: params.get('ship') || null,
    embark: params.get('embark') || null,
    brands: brandList.length ? brandList : [...BRANDS],
    nights,
  };
}
