// 동보항공 쇼핑몰(아임웹)의 "동보크루즈패키지" 페이지에서 추천 패키지 상품을 읽는다.
export const SHOP = 'https://cruisetravel.imweb.me';
export const PACKAGE_PAGE = `${SHOP}/dbcruisepack`;

// 상품명에 지역이 없으면(국내출발 상품) 그 상품이 놓인 구역의 제목으로 나눈다
const GROUPS = [
  ['alaska', /알래스카/, /ALASKA CRUISES/],
  ['northern-europe', /북유럽/, /NORTHERN EUROPE/],
  ['tahiti', /타히티/, /TAHITI/],
  ['korea', /(부산|인천|제주|여수|속초|국내)\s*출발/, /KOREA DEPARTURE/],
];

// 쇼핑몰에 약자로 적힌 선사 이름
const LINES = { PON: '포낭' };

const decode = (s) => s.replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
const textOf = (html) => decode(html.replace(/<!--[\s\S]*?-->/g, ' ').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
const clean = (html) => html.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ');

/** 상품 목록 페이지 → 상품들. 읽을 수 없는 값은 짐작하지 않고 null 로 둔다. */
export function parsePackages(html) {
  const [head, ...chunks] = clean(html).split(/data-product-properties=["']/);
  let section = null;
  let year = null;
  const readSection = (part) => {
    const text = textOf(part);
    const found = GROUPS.map(([key, , title]) => [key, text.search(title)]).filter(([, at]) => at >= 0).sort((a, b) => b[1] - a[1])[0];
    if (!found) return;
    [section] = found;
    year = text.slice(found[1]).match(/(20\d\d)년/)?.[1] ?? null;
  };
  readSection(head);
  const items = new Map();
  for (const chunk of chunks) {
    const end = chunk.search(/["']/);
    let p = null;
    try { p = JSON.parse(decode(chunk.slice(0, end))); } catch { /* 읽을 수 없는 상품은 건너뛴다 */ }
    const body = chunk.slice(chunk.indexOf('>', end) + 1);
    const title = textOf(body.match(/<h2\b[^>]*>([\s\S]*?)<\/h2>/)?.[1] ?? '');
    const group = GROUPS.find(([, name]) => name.test(title))?.[0] ?? section;
    if (p?.idx && title && group && !items.has(p.idx)) {
      const day = title.match(/(\d{1,2})월\s*(\d{1,2})일/);
      const y = title.match(/20\d\d/)?.[0] ?? year;
      items.set(p.idx, {
        id: p.idx,
        group,
        title,
        line: LINES[p.name] ?? (p.name || null),
        date: day && y ? `${y}-${day[1].padStart(2, '0')}-${day[2].padStart(2, '0')}` : null,
        price: Number(p.price) > 0 ? Number(p.price) : null,
        soldOut: /sold\s*out|품절/i.test(textOf(body.split('</h2>').slice(0, 2).join(' '))),
        image: /^https:\/\//.test(p.image_url ?? '') ? p.image_url : null,
        url: `${SHOP}/shop_view/?idx=${p.idx}`,
      });
    }
    readSection(body);
  }
  return [...items.values()].sort((a, b) => (a.date ?? '9').localeCompare(b.date ?? '9') || a.id - b.id);
}

/** 상품 상세 페이지의 "상품 운항 지역"("부산출발_대만" → "부산 출발 · 대만"). 없으면 null. */
export function parseRoute(html) {
  const route = textOf(clean(html)).match(/상품 운항 지역 (.{1,60}?) 상품기획/)?.[1];
  return route ? route.replace(/출발_/, ' 출발 · ').replace(/_/g, ' · ') : null;
}
