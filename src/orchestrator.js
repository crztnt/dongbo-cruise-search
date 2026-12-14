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

/** 동시에 최대 max 개만 실행하고 나머지는 줄을 세운다. */
function createLimiter(max) {
  let active = 0;
  const queue = [];
  const next = () => {
    if (active >= max || !queue.length) return;
    active++;
    const { fn, resolve, reject } = queue.shift();
    fn().then(resolve, reject).finally(() => { active--; next(); });
  };
  return (fn) => new Promise((resolve, reject) => { queue.push({ fn, resolve, reject }); next(); });
}

/**
 * 서버 전체가 공유하는 실행 상태: 선사별 동시 조회 제한, 같은 조건의 진행 중 조회 공유.
 * (createApp 에서 한 번 만들어 모든 요청에 넘긴다)
 */
export function createRuntime() {
  return { inflight: new Map(), limiters: new Map() };
}

function timeoutError() {
  return Object.assign(new Error('timeout'), { code: 'timeout' });
}

/** 선사 사이트로 나가는 조회는 선사별 제한을 거치고, 같은 조건이 이미 진행 중이면 그 결과를 같이 받는다. */
function startUpstream(adapter, query, opts, key, runtime) {
  const existing = runtime.inflight.get(key);
  if (existing) return existing;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 20000);
  if (!runtime.limiters.has(adapter.brand)) runtime.limiters.set(adapter.brand, createLimiter(opts.maxPerBrand ?? 2));
  const limit = runtime.limiters.get(adapter.brand);

  const p = limit(async () => {
    if (controller.signal.aborted) throw timeoutError(); // 줄을 서는 동안 시간이 지났으면 시작하지 않는다
    return adapter.search(query, { signal: controller.signal });
  }).finally(() => {
    clearTimeout(timer);
    runtime.inflight.delete(key);
  });
  runtime.inflight.set(key, p);
  // 성공한 결과는 기다리던 요청이 시간 초과로 떠났어도 캐시에 남긴다. 실패는 캐시하지 않는다.
  p.then((results) => opts.cache.set(key, results), () => {});
  return p;
}

async function runOne(adapter, query, opts, runtime, emit) {
  const link = opts.linkFor(adapter.brand, query);
  const missing = adapter.unsupported(query);
  if (missing.length) {
    emit({ brand: adapter.brand, status: 'unsupported', link, notice: `이 선사는 다음 조건을 지원하지 않아 제외했습니다: ${missing.join(', ')}` });
    return;
  }

  const finish = (results) => {
    const event = { brand: adapter.brand, status: results.length ? 'ok' : 'empty', results };
    if (results.truncated) Object.assign(event, { truncated: true, link });
    emit(event);
  };

  const key = `${adapter.brand}:${queryKey(query)}`;
  const cached = opts.cache.get(key);
  if (cached) {
    finish(cached);
    return;
  }

  let timer;
  const waiterTimeout = new Promise((_, reject) => { timer = setTimeout(() => reject(timeoutError()), opts.timeoutMs ?? 20000); });
  try {
    finish(await Promise.race([startUpstream(adapter, query, opts, key, runtime), waiterTimeout]));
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
 * @param {{ timeoutMs?: number, maxPerBrand?: number, runtime?: ReturnType<typeof createRuntime>, cache: { get(k: string): any, set(k: string, v: any): void }, linkFor: (brand: string, query: any) => string }} opts
 * @param {(e: import('./types.js').BrandEvent) => void} emit
 */
export async function runSearch(query, adapters, opts, emit) {
  const runtime = opts.runtime ?? createRuntime();
  for (const brand of LINKOUT_BRANDS) {
    emit({ brand, status: 'linkout', link: opts.linkFor(brand, query) });
  }
  const selected = adapters.filter((a) => query.brands.includes(a.brand));
  await Promise.all(selected.map((a) => runOne(a, query, opts, runtime, emit)));
}
