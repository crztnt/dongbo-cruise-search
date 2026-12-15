import { parseItinerary } from './itinerary.js';

/**
 * 상품별 일정표를 모은다. 이미 캐시에 있는 상품은 건너뛰고, 판매 목록에서 사라진 상품은 캐시에서 뺀다.
 * 실패한 상품은 캐시에 넣지 않아 다음 실행 때 다시 시도한다.
 * @param {{brand:string, products:{id:string,url:string}[], cache:Record<string,object>,
 *   fetchHtml:(url:string)=>Promise<string>, parse?:Function, budgetMs?:number,
 *   now?:()=>number, concurrency?:number, pauseMs?:number}} o
 */
export async function collectItineraries({
  brand, products, cache, fetchHtml, parse = (html, id) => parseItinerary(brand, html, id),
  budgetMs = Infinity, now = Date.now, concurrency = 3, pauseMs = 0,
  isFresh = () => true, fetchUrl = (p) => p.url,
}) {
  const live = new Set(products.map((p) => p.id));
  const next = Object.fromEntries(Object.entries(cache).filter(([id]) => live.has(id)));
  const todo = products.filter((p) => !(p.id in next) || !isFresh(next[p.id]));
  const deadline = now() + budgetMs;
  let fetched = 0;
  let failed = 0;
  let idx = 0;

  async function worker() {
    while (idx < todo.length && now() < deadline) {
      const p = todo[idx++];
      try {
        const url = fetchUrl(p);
        if (!url) { failed++; continue; }
        const data = parse(await fetchHtml(url), p.id);
        if (data) { next[p.id] = data; fetched++; } else failed++;
      } catch {
        failed++;
      }
      if (pauseMs) await new Promise((r) => setTimeout(r, pauseMs));
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, concurrency) }, worker));
  return { cache: next, fetched, failed, remaining: Math.max(0, todo.length - idx) };
}

/** 수집 결과 파일(여러 달)에서 상품 id -> 상세 주소를 한 번씩만 뽑는다. */
export function productsFromData(data) {
  const seen = new Map();
  for (const m of Object.values(data?.months ?? {})) {
    for (const r of m.results ?? []) if (r.id && r.url && !seen.has(r.id)) seen.set(r.id, { id: r.id, url: r.url });
  }
  return [...seen.values()];
}
