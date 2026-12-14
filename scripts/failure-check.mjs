// 한 선사(hal)를 일부러 실패시키고 나머지는 실제 조회해, 실패가 전체를 막지 않는지 확인한다.
import { runSearch, createCache } from '../src/orchestrator.js';
import { createCarnivalAdapter } from '../src/adapters/carnival.js';
import { createPonantAdapter } from '../src/adapters/ponant.js';
import { linkFor } from '../src/adapters/linkout.js';
import { closeBrowser } from '../src/browser.js';
const broken = createCarnivalAdapter('hal', { fetchDocs: async () => { throw new Error('simulated block'); } });
const adapters = [broken, createCarnivalAdapter('sbn'), createPonantAdapter('ponant'), createPonantAdapter('pg')];
const q = { months: ['2027-03'], region: null, ship: null, brands: ['hal', 'sbn', 'ponant', 'pg'], nights: null };
await runSearch(q, adapters, { cache: createCache(1000), linkFor }, (e) => console.log(e.brand.padEnd(8), e.status.padEnd(8), e.results ? e.results.length + ' results' : e.link));
await closeBrowser();
