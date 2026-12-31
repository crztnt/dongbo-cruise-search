// 2027 추천 패키지: 선사 카테고리 맨 아래 줄. 고르면 항차 대신 동보항공 쇼핑몰에 올라 있는 상품(data/packages.json)을 보여 준다.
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

/** 보여 줄 상품: 그 지역의 2027년 상품 중 아직 출발하지 않은 것. 출발일을 읽지 못한 상품은 남긴다. */
export function packagesFor(data, group, today) {
  return (data?.items ?? []).filter((i) => i.group === group && (!i.date || (i.date.startsWith(PACKAGE_GROUP.year) && i.date >= today)));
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
