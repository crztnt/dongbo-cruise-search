// 4개 선사의 일정을 수집해 public/data/*.json 으로 저장한다. (GitHub Actions 에서 매일 실행)
//   node scripts/collect.mjs [--months=38] [--brands=hal,sbn]
import fs from 'node:fs';
import path from 'node:path';
import { collectBrand } from '../src/collect.js';
import { REGIONS, NIGHTS_BUCKETS } from '../src/conditions.js';
import { LINKOUT_BRANDS } from '../src/adapters/linkout.js';
import { CARNIVAL, createCarnivalAdapter } from '../src/adapters/carnival.js';
import { PONANT_SHIPS, PG_SHIP_NAME, createPonantAdapter } from '../src/adapters/ponant.js';
import { enrichPonantPrices } from '../src/ponant-cabins.js';
import { supportedRegionKeys } from '../src/region-support.js';
import { toKo } from '../src/ko.js';
import { embarkPorts, regionKeysInData, shipsInData, withDisney } from '../src/options.js';
import { closeBrowser } from '../src/browser.js';

const arg = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) ?? `--${k}=${d}`).split('=')[1];
const MONTHS = Number(arg('months', 38));
const BRAND_IDS = arg('brands', 'hal,sbn,ponant,pg').split(',');
const DIR = path.join(import.meta.dirname, '..', 'public', 'data');
fs.mkdirSync(DIR, { recursive: true });

const LABELS = { hal: '홀랜드아메리카라인', sbn: '씨번', ponant: '포낭', pg: '폴고갱크루즈', msc: 'MSC', disney: '디즈니크루즈라인', explora: '익스플로라저니스' };
const ADAPTERS = {
  hal: () => createCarnivalAdapter('hal'), sbn: () => createCarnivalAdapter('sbn'),
  ponant: () => createPonantAdapter('ponant'), pg: () => createPonantAdapter('pg'),
};
async function fetchHtml(url) {
  const res = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; DongboCruiseSchedule/1.0)', 'accept-language': 'en' }, signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}
const shipList = (names) => names.map((name) => ({ name, ko: toKo('ship', name) }));

function monthList() {
  const now = new Date();
  let y = now.getUTCFullYear(), m = now.getUTCMonth() + 1;
  return Array.from({ length: MONTHS }, () => {
    const v = `${y}-${String(m).padStart(2, '0')}`;
    if (++m > 12) { m = 1; y++; }
    return v;
  });
}

const readJson = (f) => { try { return JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8')); } catch { return null; } };
const months = monthList();
const now = new Date().toISOString();

const manifest = readJson('manifest.json') ?? { brands: {} };
const embarks = {};
const regionsOf = {};
const datas = {};
await Promise.all(BRAND_IDS.map(async (id) => {
  const data = await collectBrand({
    adapter: ADAPTERS[id](), months, regionKeys: REGIONS.map((r) => r.key).filter((k) => supportedRegionKeys(id).includes(k)), prev: readJson(`${id}.json`), now, pauseMs: 300,
  });
  if (id === 'ponant' || id === 'pg') {
    // 출발일마다 상세 페이지를 읽어 '예약 가능한 객실 중 최저 1인 요금'으로 바꾼다(실패하면 목록 기준 1인 요금 유지).
    const r = await enrichPonantPrices(data, { fetchHtml, concurrency: 3, pauseMs: 400 });
    console.log(`${id}: 객실 요금 ${r.updated}/${r.total} 갱신, 실패 ${r.failed}`);
  }
  fs.writeFileSync(path.join(DIR, `${id}.json`), JSON.stringify(data));
  embarks[id] = embarkPorts(data);
  regionsOf[id] = regionKeysInData(data);
  datas[id] = data;
  const list = Object.values(data.months);
  const ok = list.filter((m) => m.ok).length;
  manifest.brands[id] = { generatedAt: now, okMonths: ok, failedMonths: list.length - ok, results: list.reduce((n, m) => n + m.results.length, 0) };
  console.log(`${id}: ${ok}/${list.length} months ok, ${manifest.brands[id].results} results`);
}));
manifest.generatedAt = now;
manifest.months = months;
fs.writeFileSync(path.join(DIR, 'manifest.json'), JSON.stringify(manifest, null, 1));

fs.writeFileSync(path.join(DIR, 'options.json'), JSON.stringify(withDisney({
  regions: REGIONS, nights: NIGHTS_BUCKETS,
  brands: [
    { id: 'hal', label: LABELS.hal, ships: shipsInData(datas.hal, shipList(Object.keys(CARNIVAL.hal.ships))), embarks: embarks.hal, regions: regionsOf.hal },
    { id: 'sbn', label: LABELS.sbn, ships: shipsInData(datas.sbn, shipList(Object.keys(CARNIVAL.sbn.ships))), embarks: embarks.sbn, regions: regionsOf.sbn },
    { id: 'ponant', label: LABELS.ponant, ships: shipsInData(datas.ponant, shipList(Object.keys(PONANT_SHIPS))), embarks: embarks.ponant, regions: regionsOf.ponant },
    { id: 'pg', label: LABELS.pg, ships: shipsInData(datas.pg, shipList([PG_SHIP_NAME])), embarks: embarks.pg, regions: regionsOf.pg },
  ],
  linkout: LINKOUT_BRANDS.map((id) => ({ id, label: LABELS[id] })),
}, readJson('disney.json')))); // 디즈니는 scripts/collect-disney.mjs 가 따로 모은다
await closeBrowser();
