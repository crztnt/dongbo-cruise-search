// 사용법: node scripts/collect-itineraries.mjs [--brands=hal,sbn,ponant,pg] [--budget-min=90]
// public/data/{brand}.json 의 상품마다 상세 페이지를 한 번만 읽어 public/data/itineraries/{brand}.json 에 저장한다.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { collectItineraries, productsFromData } from '../src/itinerary-collect.js';
import { localizeItinerary, itineraryFetchUrl, ITINERARY_VERSION } from '../src/itinerary.js';

const arg = (name, def) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1] ?? def;
const brands = arg('brands', 'hal,sbn,ponant,pg').split(',');
const budgetMs = Number(arg('budget-min', '90')) * 60_000;

const readJson = async (p, fallback) => { try { return JSON.parse(await readFile(p, 'utf8')); } catch { return fallback; } };

async function fetchHtml(url) {
  const res = await fetch(url, {
    headers: { 'user-agent': 'Mozilla/5.0 (compatible; DongboCruiseSchedule/1.0)', 'accept-language': 'en' },
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

await mkdir('public/data/itineraries', { recursive: true });
await Promise.all(brands.map(async (brand) => {
  const data = await readJson(`public/data/${brand}.json`, null);
  if (!data) { console.log(`${brand}: 수집 데이터 없음, 건너뜀`); return; }
  const file = `public/data/itineraries/${brand}.json`;
  const cache = (await readJson(file, { items: {} })).items;
  const out = await collectItineraries({
    brand, products: productsFromData(data), cache, fetchHtml, budgetMs, concurrency: 3, pauseMs: 200,
    isFresh: (it) => it?.v === ITINERARY_VERSION, fetchUrl: (p) => itineraryFetchUrl(brand, p.url),
  });
  // 한글 기항지 이름은 저장할 때마다 최신 사전으로 다시 붙인다(원문 port 는 그대로 보존).
  const items = Object.fromEntries(Object.entries(out.cache).map(([id, it]) => [id, localizeItinerary(it)]));
  await writeFile(file, JSON.stringify({ brand, generatedAt: new Date().toISOString(), items }));
  console.log(`${brand}: 새로 ${out.fetched}개, 실패 ${out.failed}개, 남음 ${out.remaining}개, 전체 ${Object.keys(out.cache).length}개`);
}));
