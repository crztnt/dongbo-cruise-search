// 디즈니 일정을 모아 public/data/disney.json 과 public/data/itineraries/disney.json 으로 저장한다.
// 기항지가 확실한 항차만 남기고, 항해 지도(public/data/maps/disney)와 객실별 최저 요금을 붙인다.
// 실패하면 기존 파일을 그대로 둔다. scripts/collect.mjs 다음에 실행한다(options.json·manifest.json 의 디즈니 항목을 갱신).
//   node scripts/collect-disney.mjs [--cache=폴더]   (--cache: 이미 받은 페이지를 다시 받지 않는다)
import fs from 'node:fs';
import path from 'node:path';
import { buildDisneyData, buildDisneyItineraries, crawlDisney, fetchDisneyPage, isCompleteRoute } from '../src/adapters/disney.js';
import { applyFares, faresFromData, fetchFares } from '../src/disney-fares.js';
import { withDisney } from '../src/options.js';
import { routeMapSvg } from '../src/route-map.js';

const cacheDir = process.argv.find((a) => a.startsWith('--cache='))?.slice('--cache='.length);
const DIR = path.join(import.meta.dirname, '..', 'public', 'data');
let fetched = 0;

async function cachedPage(p, signal) {
  const file = path.join(cacheDir, `${p.split('/disney-cruise-line/')[1].replaceAll('/', '_')}.html`);
  if (fs.existsSync(file)) return fs.readFileSync(file, 'utf8');
  fetched++;
  const html = await fetchDisneyPage(p, signal);
  fs.writeFileSync(file, html);
  await new Promise((r) => setTimeout(r, 2000));
  return html;
}

if (cacheDir) fs.mkdirSync(cacheDir, { recursive: true });
const crawled = await crawlDisney(cacheDir ? { fetchPage: cachedPage, pauseMs: 0 } : {});
if (!crawled.pages.length) throw new Error('수집된 항로가 없어 기존 파일을 그대로 둡니다');

const readJson = (f) => { try { return JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8')); } catch { return null; } };
const sailings = (d) => Object.values(d?.months ?? {}).reduce((n, m) => n + m.results.reduce((k, r) => k + r.departures.length, 0), 0);
const now = new Date().toISOString();
const prev = readJson('disney.json');
const kept = { ...crawled, pages: crawled.pages.filter(isCompleteRoute) };
const data = buildDisneyData(crawled, now, kept.pages);
const itineraries = buildDisneyItineraries(kept, now);
// 사이트 모양이 바뀌어 대부분을 읽지 못한 날에는 기존 자료를 지키고 멈춘다
if (sailings(data) < sailings(prev) / 2) throw new Error(`항차가 ${sailings(prev)}개에서 ${sailings(data)}개로 줄어 기존 파일을 그대로 둡니다`);

const mapDir = path.join(DIR, 'maps', 'disney');
const maps = new Map();
for (const [id, it] of Object.entries(itineraries.items)) {
  const name = `${id.split('-')[1]}.svg`;
  if (!maps.has(name)) maps.set(name, routeMapSvg(it.stops));
  it.mapUrl = `data/maps/disney/${name}`;
}
fs.rmSync(mapDir, { recursive: true, force: true });
fs.mkdirSync(mapDir, { recursive: true });
for (const [name, svg] of maps) fs.writeFileSync(path.join(mapDir, name), svg);

const fares = (await fetchFares().catch((e) => { console.log(`요금 파일을 받지 못해 이전 요금을 씁니다: ${e.message}`); return null; })) ?? faresFromData(prev);
const priced = applyFares(data, fares);

fs.writeFileSync(path.join(DIR, 'disney.json'), JSON.stringify(data));
fs.writeFileSync(path.join(DIR, 'itineraries', 'disney.json'), JSON.stringify(itineraries));
const options = readJson('options.json');
if (options) fs.writeFileSync(path.join(DIR, 'options.json'), JSON.stringify(withDisney(options, data)));
const manifest = readJson('manifest.json');
if (manifest) {
  const months = Object.values(data.months);
  manifest.brands.disney = { generatedAt: now, okMonths: months.length, failedMonths: 0, results: months.reduce((n, m) => n + m.results.length, 0) };
  fs.writeFileSync(path.join(DIR, 'manifest.json'), JSON.stringify(manifest, null, 1));
}

const sum = (k) => Object.values(data.coverage).reduce((n, c) => n + (c[k] ?? 0), 0);
console.log(`disney: ${Object.keys(data.months).length}개월, 항로 ${crawled.pages.length}개, 항차 ${sum('collected')}/${sum('listed')}, 읽지 못한 항로 ${crawled.unreadable.length}개${cacheDir ? `, 새로 받은 페이지 ${fetched}개` : ''}`);
console.log(`  화면에 내보내는 항차 ${sailings(data)}개(기항지가 확실한 것만), 지도 ${maps.size}장, 요금 ${priced.matched}/${priced.total} (${fares?.asOf ?? '없음'} 기준)`);
for (const [ship, c] of Object.entries(data.coverage)) if (c.collected !== c.listed) console.log(`  ${ship}: 목록 ${c.listed}, 수집 ${c.collected}`);
