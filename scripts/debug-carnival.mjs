import { fetchCarnivalDocs } from '../src/adapters/carnival.js';
import { closeBrowser } from '../src/browser.js';
const [brand, month, nights] = process.argv.slice(2);
const q = { months: month ? [month] : [], region: null, ship: null, brands: [brand], nights: nights || null };
try {
  const { docs } = await fetchCarnivalDocs(brand, q, undefined);
  console.log('docs', docs.length);
  const d = docs[0];
  if (d) { console.log(d.name, d.departDate, d.duration); console.log(Object.keys(d).filter((k) => /^(fare|price)_USD_(BASEPRICE|FLEXIBLE|RESTRICTED|anonymous)$/.test(k)).map((k) => k + '=' + d[k]).join(' | ')); }
} catch (e) { console.log('FAILED', e.message); } finally { await closeBrowser(); }
