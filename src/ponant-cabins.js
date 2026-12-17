// 포낭·폴고갱 출발일별 상세 페이지의 객실 목록에서 "예약 가능한 객실 중 최저 1인 요금"(2인 1실 기준)을 읽는다.
const PRICE_NOTE = '요금 확인 필요';

/**
 * 상세 페이지 HTML -> 객실별 요금과 최저 예약 가능 요금. 객실 구역이 없으면 null.
 * 객실 카드의 "Sold out" 배지는 해당 객실 사진 바로 앞에 붙어 있고, 요금은 "AU$14,250 /person" 형태의 1인 요금이다.
 * @param {string} html
 * 얼리 부킹/스페셜 오퍼 객실은 "-30% Early Booking Bonus" 배지와 "Original price: 정상가 할인가" 로 나오며, price 는 할인가, discount 에 { pct, kind:'EB'|'SP', original } 를 담는다.
 * @returns {{cabins:{name:string, price:number|null, soldOut:boolean, discount:{pct:number,kind:'EB'|'SP',original:number}|null}[], lowestAvailable:number|null, lowestDiscount:{pct:number,kind:'EB'|'SP',original:number}|null}|null}
 */
export function parseCabinPrices(html) {
  const marker = String(html).indexOf('id="staterooms-and-suites"');
  if (marker < 0) return null;
  const start = html.indexOf('>', marker) + 1; // 여는 <section ...> 태그 다음부터
  const end = html.indexOf('</section>', start);
  const section = html.slice(start, end < 0 ? undefined : end);
  const tokens = section
    .replace(/<img[^>]*alt="Carousel cabins: ([^"]*)"[^>]*>/g, ' @@CABIN:$1@@ ')
    .replace(/<[^>]+>/g, ' | ')
    .split('|')
    .map((s) => s.trim())
    .filter(Boolean);

  const cabins = [];
  let pendingSold = false;
  let pendingBadge = null; // "-30% Early Booking Bonus" 배지는 해당 객실 사진 앞에 붙는다
  let cur = null;
  let prices = [];
  let original = false; // "Original price:" 뒤에는 정상가, 할인가 순서로 두 요금이 나온다
  const close = () => {
    if (!cur) return;
    if (prices.length) cur.price = prices[prices.length - 1]; // 할인 객실은 마지막 요금이 실제 예약 요금
    if (cur.badge && prices.length > 1) cur.discount = { ...cur.badge, original: prices[0] };
    delete cur.badge;
  };
  for (const t of tokens) {
    const m = /^@@CABIN:(.*)@@$/.exec(t);
    if (t === 'Sold out') { pendingSold = true; continue; }
    const b = /^-(\d+)%\s+(Early Booking Bonus|Special Offer)$/i.exec(t);
    if (b) { pendingBadge = { pct: Number(b[1]), kind: /early/i.test(b[2]) ? 'EB' : 'SP' }; continue; }
    if (m) {
      close();
      cur = { name: m[1], price: null, soldOut: pendingSold, discount: null, badge: pendingBadge };
      pendingSold = false; pendingBadge = null; prices = []; original = false;
      cabins.push(cur);
      continue;
    }
    if (!cur) continue;
    if (/^Original price:?$/i.test(t)) { original = true; continue; }
    const p = /^[A-Z]{0,3}\$\s*([\d,]+(?:\.\d+)?)$/.exec(t);
    if (p && prices.length < (original ? 2 : 1)) prices.push(Number(p[1].replace(/,/g, '')));
  }
  close();
  if (!cabins.length) return null;
  const open = cabins.filter((c) => !c.soldOut && c.price !== null);
  const lowest = open.length ? open.reduce((a, c) => (c.price < a.price ? c : a)) : null;
  return { cabins, lowestAvailable: lowest ? lowest.price : null, lowestDiscount: lowest ? lowest.discount : null };
}

/**
 * 수집 결과(data.months[*].results[*].departures[*])의 요금을, 출발일 상세 페이지의 최저 예약 가능 객실 1인 요금으로 바꾼다.
 * 가져오기·해석에 실패하면 기존(목록 기준 1인) 요금을 그대로 둔다. data 를 직접 수정한다.
 * @param {object} data
 * @param {{fetchHtml:(url:string)=>Promise<string>, concurrency?:number, pauseMs?:number}} o
 */
export async function enrichPonantPrices(data, { fetchHtml, concurrency = 3, pauseMs = 0, tries = 3, retryDelayMs = 2000 }) {
  const jobs = [];
  for (const m of Object.values(data?.months ?? {})) {
    for (const r of m.results ?? []) {
      for (const d of r.departures ?? []) if (d.url) jobs.push({ r, d });
    }
  }
  // 사이트가 잠깐 거절(429/503)하는 경우가 있어, 간격을 늘려 가며 다시 시도한다.
  async function fetchWithRetry(url) {
    for (let n = 1; ; n++) {
      try { return await fetchHtml(url); } catch (e) {
        if (n >= tries) throw e;
        if (retryDelayMs) await new Promise((res) => setTimeout(res, retryDelayMs * n));
      }
    }
  }
  let updated = 0;
  let failed = 0;
  let idx = 0;
  const cache = new Map(); // 같은 주소를 여러 달 결과가 가리키면 한 번만 읽는다

  async function worker() {
    while (idx < jobs.length) {
      const { r, d } = jobs[idx++];
      try {
        if (!cache.has(d.url)) cache.set(d.url, fetchWithRetry(d.url).then((h) => parseCabinPrices(h)));
        const parsed = await cache.get(d.url);
        if (!parsed) { failed++; continue; }
        d.price = parsed.lowestAvailable;
        if (parsed.lowestDiscount) d.discount = parsed.lowestDiscount; else delete d.discount;
        if (d.price === null) r.priceNote = PRICE_NOTE;
        updated++;
      } catch {
        failed++;
      }
      if (pauseMs) await new Promise((res) => setTimeout(res, pauseMs));
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, concurrency) }, worker));
  return { updated, failed, total: jobs.length };
}
