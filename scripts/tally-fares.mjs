import { getBrowser, closeBrowser } from '../src/browser.js';
import { CARNIVAL } from '../src/adapters/carnival.js';
const b = await getBrowser();
for (const brand of ['hal', 'sbn']) {
  const cfg = CARNIVAL[brand];
  const ctx = await b.newContext({ locale: 'en-US' });
  const page = await ctx.newPage();
  await page.goto(`${cfg.origin}/en/find-a-cruise`, { waitUntil: 'domcontentloaded' });
  await page.waitForLoadState('load').catch(() => {});
  const out = await page.evaluate(async ({ ep, extra, field }) => {
    const u = `${ep}?start=0&rows=2000&country=global&language=en&fq=${encodeURIComponent('departDate:[NOW/DAY+1DAY TO *]')}${extra.length ? '&' + extra.join('&') : ''}&fl=${encodeURIComponent('cruiseId,soldOut,fare_USD_*,price_USD_BASEPRICE,price_USD_FLEXIBLE,price_USD_RESTRICTED')}`;
    const j = await (await fetch(u)).json();
    const tally = {};
    for (const d of j.response.docs) { const k = `${field}=${d[field]} price>0:${(d[field.replace('fare', 'price')] ?? 0) > 0}`; tally[k] = (tally[k] || 0) + 1; }
    return { n: j.response.docs.length, found: j.response.numFound, tally };
  }, { ep: cfg.origin + cfg.endpoint, extra: cfg.extra, field: cfg.fareField });
  console.log(brand, JSON.stringify(out));
  await ctx.close();
}
await closeBrowser();
