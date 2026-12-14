import express from 'express';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseQuery, REGIONS, NIGHTS_BUCKETS } from './conditions.js';
import { createCache } from './cache.js';
import { runSearch, createRuntime } from './orchestrator.js';
import { toKo } from './ko.js';
import { linkFor, LINKOUT_BRANDS } from './adapters/linkout.js';
import { CARNIVAL, createCarnivalAdapter } from './adapters/carnival.js';
import { PONANT_SHIPS, PG_SHIP_NAME, createPonantAdapter } from './adapters/ponant.js';
import { closeBrowser } from './browser.js';

const PUBLIC_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');

const LABELS = { hal: '홀랜드아메리카라인', sbn: '씨번', ponant: '포낭', pg: '폴고갱크루즈', msc: 'MSC', disney: '디즈니크루즈라인', explora: '익스플로라저니스' };

export function defaultAdapters() {
  return [createCarnivalAdapter('hal'), createCarnivalAdapter('sbn'), createPonantAdapter('ponant'), createPonantAdapter('pg')];
}

const shipList = (names) => names.map((name) => ({ name, ko: toKo('ship', name) }));

function options() {
  return {
    regions: REGIONS,
    nights: NIGHTS_BUCKETS,
    brands: [
      { id: 'hal', label: LABELS.hal, ships: shipList(Object.keys(CARNIVAL.hal.ships)) },
      { id: 'sbn', label: LABELS.sbn, ships: shipList(Object.keys(CARNIVAL.sbn.ships)) },
      { id: 'ponant', label: LABELS.ponant, ships: shipList(Object.keys(PONANT_SHIPS)) },
      { id: 'pg', label: LABELS.pg, ships: shipList([PG_SHIP_NAME]) },
    ],
    linkout: LINKOUT_BRANDS.map((id) => ({ id, label: LABELS[id] })),
  };
}

/** 표시용으로 선박·항구명을 한글로 바꾼다. (원문은 대응표에 없을 때 그대로 유지) */
function localize(event) {
  const labeled = { ...event, label: LABELS[event.brand] };
  if (!event.results) return labeled;
  return {
    ...labeled,
    results: event.results.map((r) => ({
      ...r,
      ship: toKo('ship', r.ship),
      embark: toKo('port', r.embark),
      disembark: toKo('port', r.disembark),
      departures: r.departures.map((d) => (d.ship ? { ...d, ship: toKo('ship', d.ship) } : d)),
    })),
  };
}

/**
 * @param {{ adapters?: import('./types.js').Adapter[], cache?: any, linkFor?: Function, timeoutMs?: number }} [deps]
 */
export function createApp(deps = {}) {
  const adapters = deps.adapters ?? defaultAdapters();
  const cache = deps.cache ?? createCache(30 * 60 * 1000);
  const link = deps.linkFor ?? linkFor;
  const runtime = createRuntime(); // 모든 요청이 공유: 선사별 동시 조회 제한, 같은 조건 조회 공유
  const app = express();

  app.get('/api/options', (_req, res) => res.json(options()));

  app.get('/api/search', async (req, res) => {
    let query;
    try {
      query = parseQuery(new URL(req.originalUrl, 'http://localhost').searchParams);
    } catch {
      res.status(400).json({ error: 'invalid-query' });
      return;
    }
    res.set({ 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
    res.flushHeaders();
    let closed = false;
    res.on('close', () => { closed = true; });
    const emit = (e) => {
      if (closed) return;
      res.write(`data: ${JSON.stringify(localize(e))}\n\n`);
    };
    try {
      await runSearch(query, adapters, { cache, runtime, linkFor: link, timeoutMs: deps.timeoutMs }, emit);
    } finally {
      if (!closed) res.write('event: done\ndata: {}\n\n');
      res.end();
    }
  });

  app.use(express.static(PUBLIC_DIR));
  return app;
}

// `node src/server.js` 로 실행할 때만 서버를 띄운다.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT) || 3000;
  const server = createApp().listen(port, () => console.log(`http://localhost:${port}`));
  const stop = async () => { server.close(); await closeBrowser(); process.exit(0); };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}
