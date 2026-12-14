// 실제 공식 사이트로 어댑터를 한 번 호출해 본다. 사용: node scripts/live-check.mjs hal 2027-03 [N8_10]
import { createCarnivalAdapter } from '../src/adapters/carnival.js';
import { createPonantAdapter } from '../src/adapters/ponant.js';
import { closeBrowser } from '../src/browser.js';
const [brand, month, nights] = process.argv.slice(2);
const q = { months: month ? [month] : [], region: null, ship: null, brands: [brand], nights: nights || null };
const t = Date.now();
try {
  const r = await (brand === 'ponant' || brand === 'pg' ? createPonantAdapter(brand) : createCarnivalAdapter(brand)).search(q, { signal: new AbortController().signal });
  console.log(brand, 'results:', r.length, 'in', Date.now() - t, 'ms');
  for (const x of r.slice(0, 3)) console.log(' -', x.name, '|', x.ship, '|', x.nights + 'n', '|', x.departures.slice(0, 3).map((d) => d.date + ' ' + d.price + x.currency).join(', '), '|', x.url);
  const bad = r.filter((x) => x.priceNote).length; console.log('priceNote count:', bad);
} catch (e) { console.log(brand, 'FAILED', e.message); } finally { await closeBrowser(); }
