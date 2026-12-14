import { LINKOUT_BRANDS } from './types.js';
export { createCache } from './cache.js';

/** 브랜드를 제외한 검색 조건을 정규화한 캐시 키 */
export function queryKey(query) {
  return JSON.stringify({
    months: [...query.months].sort(),
    region: query.region,
    ship: query.ship,
    nights: query.nights,
  });
}

async function runOne(adapter, query, opts, emit) {
  const link = opts.linkFor(adapter.brand, query);
  const missing = adapter.unsupported(query);
  if (missing.length) {
    emit({ brand: adapter.brand, status: 'unsupported', link, notice: `이 선사는 다음 조건을 지원하지 않아 제외했습니다: ${missing.join(', ')}` });
    return;
  }

  const key = `${adapter.brand}:${queryKey(query)}`;
  const cached = opts.cache.get(key);
  if (cached) {
    emit({ brand: adapter.brand, status: cached.length ? 'ok' : 'empty', results: cached });
    return;
  }

  const controller = new AbortController();
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(Object.assign(new Error('timeout'), { code: 'timeout' }));
    }, opts.timeoutMs ?? 20000);
  });

  try {
    const results = await Promise.race([adapter.search(query, { signal: controller.signal }), timeout]);
    opts.cache.set(key, results);
    emit({ brand: adapter.brand, status: results.length ? 'ok' : 'empty', results });
  } catch (err) {
    emit({ brand: adapter.brand, status: err.code === 'timeout' ? 'timeout' : 'error', link });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * 선사별로 독립 실행하고 끝나는 대로 emit 한다.
 * @param {import('./types.js').SearchQuery} query
 * @param {import('./types.js').Adapter[]} adapters
 * @param {{ timeoutMs?: number, cache: { get(k: string): any, set(k: string, v: any): void }, linkFor: (brand: string, query: any) => string }} opts
 * @param {(e: import('./types.js').BrandEvent) => void} emit
 */
export async function runSearch(query, adapters, opts, emit) {
  for (const brand of LINKOUT_BRANDS) {
    emit({ brand, status: 'linkout', link: opts.linkFor(brand, query) });
  }
  const selected = adapters.filter((a) => query.brands.includes(a.brand));
  await Promise.all(selected.map((a) => runOne(a, query, opts, emit)));
}
