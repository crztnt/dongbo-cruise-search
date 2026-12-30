// 디즈니 일정을 모아 public/data/disney.json 과 public/data/itineraries/disney.json 으로 저장한다.
// 아직 화면과 매일 자동 수집(scripts/collect.mjs)에는 연결하지 않았다.
//   node scripts/collect-disney.mjs [--cache=폴더]   (--cache: 이미 받은 페이지를 다시 받지 않는다)
import fs from 'node:fs';
import path from 'node:path';
import { buildDisneyData, buildDisneyItineraries, crawlDisney, fetchDisneyPage } from '../src/adapters/disney.js';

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

const now = new Date().toISOString();
const data = buildDisneyData(crawled, now);
fs.writeFileSync(path.join(DIR, 'disney.json'), JSON.stringify(data));
fs.writeFileSync(path.join(DIR, 'itineraries', 'disney.json'), JSON.stringify(buildDisneyItineraries(crawled, now)));

const sum = (k) => Object.values(data.coverage).reduce((n, c) => n + (c[k] ?? 0), 0);
console.log(`disney: ${Object.keys(data.months).length}개월, 항로 ${crawled.pages.length}개, 항차 ${sum('collected')}/${sum('listed')}, 읽지 못한 항로 ${crawled.unreadable.length}개${cacheDir ? `, 새로 받은 페이지 ${fetched}개` : ''}`);
for (const [ship, c] of Object.entries(data.coverage)) if (c.collected !== c.listed) console.log(`  ${ship}: 목록 ${c.listed}, 수집 ${c.collected}`);
