// 공용 타입과 상수 (JSDoc)

/** 실시간 조회 대상 선사 */
export const BRANDS = ['hal', 'sbn', 'ponant', 'pg'];

/** 링크 안내만 하는 선사 */
export const LINKOUT_BRANDS = ['msc', 'disney', 'explora'];

/**
 * @typedef {'hal'|'sbn'|'ponant'|'pg'} BrandId
 * @typedef {'N1_7'|'N8_10'|'N11_13'|'N14_PLUS'} NightsBucket
 * @typedef {{ months: string[], region: string|null, ship: string|null, brands: BrandId[], nights: NightsBucket|null }} SearchQuery
 * @typedef {{ date: string, price: number|null, ship?: string }} Departure // ship: 카드의 선박과 다를 때만
 * @typedef {{
 *   brand: BrandId, id: string, name: string, ship: string,
 *   embark: string, disembark: string, nights: number,
 *   departures: Departure[], currency: 'USD'|'AUD',
 *   priceNote: string|null, url: string, fetchedAt: string
 * }} CruiseResult
 * @typedef {{
 *   brand: BrandId, label: string,
 *   search(query: SearchQuery, ctx: { signal: AbortSignal }): Promise<CruiseResult[]>,
 *   unsupported(query: SearchQuery): string[]
 * }} Adapter
 * @typedef {{
 *   brand: string, status: 'ok'|'empty'|'error'|'timeout'|'unsupported'|'linkout',
 *   results?: CruiseResult[], link?: string, notice?: string
 * }} BrandEvent
 */
