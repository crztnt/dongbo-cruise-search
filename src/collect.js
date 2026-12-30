import { mergeResults, tagRegions } from './snapshot.js';
import { localizeResult } from './localize.js';
import { splitEurope } from './europe-split.js';
import { tagUsWest } from './us-west.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function withRetry(fn, tries, delayMs) {
  let last;
  for (let i = 0; i < tries; i++) {
    try { return await fn(); } catch (e) { last = e; if (i < tries - 1) await sleep(delayMs); }
  }
  throw last;
}

/**
 * 한 선사의 월별 전체 일정을 수집한다. 월마다 "전체" 조회 1회 + 지역별 조회로 지역 태그를 붙인다.
 * 어느 조회든 실패하면 그 월은 저장하지 않고, 이전 수집분이 있으면 그대로 두고 stale 로 표시한다.
 */
export async function collectBrand({ adapter, months, regionKeys, prev, now, signal = new AbortController().signal, tries = 2, retryDelayMs = 2000, pauseMs = 0 }) {
  const base = { region: null, ship: null, nights: null, brands: [adapter.brand] };
  const data = { brand: adapter.brand, generatedAt: now, months: {} };

  for (const month of months) {
    try {
      const search = (region) => withRetry(() => adapter.search({ ...base, months: [month], region }, { signal }), tries, retryDelayMs);
      const full = await search(null);
      const byRegion = {};
      for (const key of regionKeys) { if (pauseMs) await sleep(pauseMs); byRegion[key] = await search(key); }
      const results = mergeResults(tagRegions(full, byRegion).map(localizeResult)).map(splitEurope).map(tagUsWest);
      data.months[month] = { ok: true, fetchedAt: now, truncated: Boolean(full.truncated), results };
    } catch {
      const old = prev?.months?.[month];
      data.months[month] = old?.results?.length
        ? { ok: false, stale: true, fetchedAt: old.fetchedAt, truncated: Boolean(old.truncated), results: old.results }
        : { ok: false, fetchedAt: null, truncated: false, results: [] };
    }
    if (pauseMs) await sleep(pauseMs);
  }
  return data;
}
