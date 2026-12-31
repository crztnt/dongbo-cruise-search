// 2027 추천 패키지: 조건 메뉴 맨 위의 "크루즈 패키지" 구역. 고르면 항차 대신 동보항공 쇼핑몰에 올라 있는 상품(data/packages.json)을 보여 준다.
export const PACKAGE_GROUP = {
  label: '2027 추천 패키지',
  key: 'package',
  year: '2027',
  items: [
    { id: 'alaska', label: '알래스카' },
    { id: 'northern-europe', label: '북유럽' },
    { id: 'tahiti', label: '타히티' },
    { id: 'korea', label: '국내출발' },
  ],
};

/**
 * 패키지와 선사 버튼은 둘 중 한쪽만 눌린다. 패키지를 고르면 선사를 모두 끄고, 떠나면 그 전에 고른 선사를 되살린다.
 * leave({ keepBrands: true }) 는 고객이 선사를 직접 눌러 떠날 때 쓴다(지금 눌린 선사만 남긴다).
 */
export function packageChoice(form) {
  const boxes = (name) => [...form.querySelectorAll(`input[name="${name}"]`)];
  let before = null;
  return {
    enter(input) {
      for (const i of boxes('package')) i.checked = i === input;
      before ??= boxes('brands').filter((i) => i.checked).map((i) => i.value);
      for (const i of boxes('brands')) i.checked = false;
    },
    leave({ keepBrands = false } = {}) {
      if (!before) return false;
      for (const i of boxes('package')) i.checked = false;
      if (!keepBrands) for (const i of boxes('brands')) i.checked = before.includes(i.value);
      before = null;
      return true;
    },
  };
}

// 다른 검색 조건과 견줄 때 쓰는 지역과 선사. MSC 는 선사 버튼에 없어, 선사를 고르지 않았거나 AI 검색에서 이름을 말했을 때 나온다.
const REGION = { alaska: 'alaska', 'northern-europe': 'northern-europe', tahiti: 'south-pacific', korea: ['asia', 'korea'] };
const BRAND = [['hal', /홀랜드/], ['disney', /디즈니/], ['ponant', /포낭/], ['pg', /폴\s*고갱/], ['sbn', /씨번|시본/], ['msc', /MSC/i]];

/** 오늘(한국 날짜, YYYY-MM-DD) */
export const koreaToday = (now = new Date()) => now.toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' });

/** 2027년 상품 중 아직 출발하지 않은 것. 출발일을 읽지 못한 상품은 남긴다. */
const onSale = (data, today) => (data?.items ?? []).filter((i) => !i.date || (i.date.startsWith(PACKAGE_GROUP.year) && i.date >= today));

/** 추천 패키지 버튼을 눌렀을 때 보여 줄 그 지역의 상품 */
export function packagesFor(data, group, today) {
  return onSale(data, today).filter((i) => i.group === group);
}

/** 상품명의 "8박10일"이 고른 기간에 드는가. 항공이 든 상품은 앞뒤 숙박이 있어 하루 이틀 짧은 크루즈로도 본다(타히티 9박11일 = 7박 크루즈). */
function nightsFit(title, key, bucketHolds) {
  const [, n, d] = title.match(/(\d+)\s*박\s*(\d+)\s*일/) ?? [];
  if (!n) return false;
  const nights = Number(d) - Number(n) > 1 ? [Number(n), Number(n) - 1, Number(n) - 2] : [Number(n)];
  return nights.some((x) => bucketHolds(key, { min: x, max: x }));
}

const shipPort = (i) => i.route?.match(/^(\S+) 출발/)?.[1];

/** 상품을 찾을 수 있는 출발지. "밴쿠버 직항"처럼 항공이 든 상품은 배를 타는 도시와 비행기가 떠나는 인천 모두다. */
export function packagePorts(i) {
  const flight = i.title.match(/(\S+)\s*직항/)?.[1];
  if (i.group === 'tahiti') return ['파페에테', '인천'];
  return [shipPort(i), ...(flight ? [flight, '인천'] : [])].filter(Boolean);
}

/**
 * 다른 검색 결과에 함께 보여 줄 상품. 고른 조건에 모두 맞는 것만 고르고, 상품에서 확인할 수 없으면 넣지 않는다.
 * @param {{months?:string[], ranges?:string[][], regions?:string[], brands?:string[], nights?:string|null, embarks?:string[], places?:string[], anyPlace?:boolean, unknown?:boolean}} q
 *   brands: 모든 선사면 빈 배열. unknown: 선박·예산처럼 상품에 없는 조건을 골랐다
 * @param {{inRange:Function, bucketHolds:Function}} core src/curation.js
 */
export function matchPackages(data, { months = [], ranges = [], regions = [], brands = [], nights = null, embarks = [], places = [], anyPlace = false, unknown = false }, today, core) {
  if (unknown) return [];
  const visits = (i) => places[anyPlace ? 'some' : 'every']((p) => `${i.title} ${i.route ?? ''}`.includes(p));
  return onSale(data, today).filter((i) => (!months.length || months.some((m) => i.date?.startsWith(m)))
    && (!ranges.length || (i.date && ranges.some((r) => core.inRange(i.date, r))))
    && (!regions.length || [REGION[i.group]].flat().some((k) => regions.includes(k)))
    && (!brands.length || brands.includes(BRAND.find(([, name]) => name.test(i.line ?? ''))?.[0]))
    && (!nights || nightsFit(i.title, nights, core.bucketHolds))
    && (!places.length || visits(i))
    && (!embarks.length || packagePorts(i).some((p) => embarks.includes(p))))
    // 출발지를 골랐으면 그곳에서 배가 떠나는 상품부터
    .sort((a, b) => (embarks.length ? embarks.includes(shipPort(b)) - embarks.includes(shipPort(a)) : 0));
}

/** 상품 카드를 모은 구역. 화면에 붙인 뒤 fit() 을 부르면 첫 줄만 남기고 접는다(항차가 아래로 밀리지 않게). */
export function packageSection(list, doc = document, title = PACKAGE_GROUP.label) {
  const section = doc.createElement('section');
  section.className = 'brand packs';
  const h = doc.createElement('h2');
  h.textContent = title;
  const body = doc.createElement('div');
  body.className = 'brand-body';
  const cards = list.map((p) => renderPackage(p, doc));
  body.append(...cards);
  section.append(h, body);
  const fit = () => {
    const columns = doc.defaultView.getComputedStyle(body).gridTemplateColumns.split(' ').filter(Boolean).length;
    const rest = cards.slice(Math.max(columns, 2));
    if (!rest.length) return;
    for (const c of rest) c.hidden = true;
    const more = doc.createElement('button');
    more.type = 'button';
    more.className = 'load-more';
    more.textContent = `추천 패키지 ${rest.length}개 더 보기`;
    more.addEventListener('click', () => { for (const c of rest) c.hidden = false; more.remove(); rest[0].querySelector('a').focus({ preventScroll: true }); });
    body.append(more);
  };
  return { section, fit };
}

/** 상품 카드. 카드 전체가 쇼핑몰 상품 페이지로 가는 링크이다. */
export function renderPackage(p, doc = document) {
  const el = (tag, cls, text) => { const e = doc.createElement(tag); e.className = cls; if (text) e.textContent = text; return e; };
  const card = el('article', 'card pack');
  card.dataset.tier = PACKAGE_GROUP.key;
  const a = el('a', 'pack-link');
  a.href = p.url;
  a.target = '_blank';
  a.rel = 'noopener';
  if (p.image) {
    const img = el('img', 'pack-image');
    img.src = p.image;
    img.alt = '';
    img.loading = 'lazy';
    a.append(img);
  }
  const body = el('div', 'pack-body');
  body.append(el('h3', 'card-title', p.title));
  const meta = [p.line, p.route].filter(Boolean).join(' · ');
  if (meta) body.append(el('p', 'card-meta', meta));
  body.append(el('p', 'pack-price', p.soldOut ? '판매 마감' : p.price ? `${p.price.toLocaleString('ko-KR')}원` : '요금 문의'));
  body.append(el('span', 'official-link', '상품 자세히 보기'));
  a.append(body);
  card.append(a);
  return card;
}
