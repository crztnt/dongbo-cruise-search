// 실제 공식 사이트 응답을 tests/fixtures/ 에 저장한다. (기본 Playwright, 탐지 회피 설정 없음)
import fs from 'node:fs';
import { getBrowser, closeBrowser } from '../src/browser.js';

const OUT = 'tests/fixtures';
fs.mkdirSync(OUT, { recursive: true });
const save = (name, data) => fs.writeFileSync(`${OUT}/${name}.json`, JSON.stringify(data, null, 1));
const browser = await getBrowser();

async function captureCarnival(name, pageUrl, pathMatch) {
  const ctx = await browser.newContext({ locale: 'en-US', viewport: { width: 1366, height: 900 } });
  const page = await ctx.newPage();
  let hit = null;
  page.on('response', async (r) => {
    if (!hit && r.url().includes(pathMatch)) hit = { url: r.url(), status: r.status(), body: await r.json().catch(() => null) };
  });
  await page.goto(pageUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(12000);
  await ctx.close();
  if (!hit || hit.status !== 200 || !hit.body) throw new Error(`${name}: no search response (status ${hit?.status})`);
  const docs = hit.body.response.docs.slice(0, 8);
  const keep = new Set(docs.map((d) => d.itineraryId));
  const expanded = Object.fromEntries(Object.entries(hit.body.expanded || {}).filter(([k]) => keep.has(k) || true).slice(0, 8));
  save(name, { requestUrl: hit.url, numFound: hit.body.response.numFound, facets: hit.body.facets, response: { docs }, expanded });
  console.log(name, 'ok', docs.length, 'docs of', hit.body.response.numFound);
}

async function capturePonant() {
  const ctx = await browser.newContext({ locale: 'en-AU', viewport: { width: 1366, height: 900 } });
  const page = await ctx.newPage();
  await page.goto('https://au.ponant.com/cruises', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(6000);
  const call = (filters) => page.evaluate(async (filters) => {
    const body = { page: 1, filters: { stock: ['true'], ...filters }, prediggoApiRegion: 'aud_au_en_au_AU', sortingCode: 'MY_SELECTION', endpoint: 'simplePageContent', resultsPerPage: 12, pageId: 3 };
    const r = await fetch('/api/prediggo/search', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    return { request: body, status: r.status, response: await r.json() };
  }, filters);
  const strip = (x) => ({ request: x.request, response: { ...x.response, facets: x.response.facets.filter((f) => ['pred-facet-destination', 'periode', 'pred-facet-length', 'cruise_name_ship'].includes(f.attributeName)), products: x.response.products.slice(0, 12).map(({ trackingCode, description, imageUrl, imageMapUrl, ...p }) => p) } });
  const all = await call({});
  const pg = await call({ cruise_name_ship: ['PGC_PG'] });
  await ctx.close();
  if (all.status !== 200 || pg.status !== 200) throw new Error('ponant: bad status');
  save('ponant', strip(all));
  save('pg', strip(pg));
  console.log('ponant ok', all.response.totalResults, '| pg ok', pg.response.totalResults);
}

try {
  await captureCarnival('hal', 'https://www.hollandamerica.com/en/find-a-cruise', '/search/halcruisesearch');
  await captureCarnival('sbn', 'https://www.seabourn.com/en/find-a-cruise', '/search/sbncruisesearch');
  await capturePonant();
} finally {
  await closeBrowser();
}
