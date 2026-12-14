// 결과 화면 렌더링. 외부 사이트에서 온 문자열은 textContent 로만 넣는다(HTML 로 해석하지 않음).

const NO_PRICE = '요금 확인 필요';

/** 통화별 표기. 환산은 하지 않는다. */
export function formatPrice(price, currency) {
  if (price === null || price === undefined) return NO_PRICE;
  const n = Number(price).toLocaleString('en-US', { maximumFractionDigits: 0 });
  return currency === 'AUD' ? `AU$${n}` : `$${n}`;
}

/** 'YYYY-MM-DD' -> '2028년 5월 25일' (Date 객체를 쓰지 않아 시간대 영향이 없다) */
export function formatDate(ymd) {
  const [y, m, d] = String(ymd).split('-').map(Number);
  return `${y}년 ${m}월 ${d}일`;
}

const isHttps = (u) => typeof u === 'string' && /^https:\/\//i.test(u);

function el(doc, tag, className, text) {
  const e = doc.createElement(tag);
  if (className) e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
}

function officialLink(doc, url, label) {
  if (!isHttps(url)) return null;
  const a = el(doc, 'a', 'official-link', label);
  a.setAttribute('href', url);
  a.setAttribute('target', '_blank');
  a.setAttribute('rel', 'noopener noreferrer');
  return a;
}

/** @param {import('../src/types.js').CruiseResult} r */
export function renderCard(r, doc = document) {
  const card = el(doc, 'article', 'card');
  card.appendChild(el(doc, 'h3', 'card-title', r.name));
  card.appendChild(el(doc, 'p', 'card-meta', `${r.ship} · ${r.nights}박`));
  card.appendChild(el(doc, 'p', 'card-route', `${r.embark} → ${r.disembark}`));

  const list = el(doc, 'ul', 'departures');
  for (const d of r.departures) {
    const li = el(doc, 'li', d.price === null ? 'departure no-price' : 'departure');
    li.appendChild(el(doc, 'span', 'dep-date', d.ship ? `${formatDate(d.date)} · ${d.ship}` : formatDate(d.date)));
    li.appendChild(el(doc, 'span', 'dep-price', formatPrice(d.price, r.currency)));
    list.appendChild(li);
  }
  card.appendChild(list);

  const note = `요금은 공식 사이트 기준(${r.currency})이며 변동될 수 있습니다.`;
  card.appendChild(el(doc, 'p', 'card-note', note));
  const link = officialLink(doc, r.url, '공식 사이트에서 보기');
  if (link) card.appendChild(link);
  const when = r.fetchedAt ? `조회 시각 ${r.fetchedAt.replace('T', ' ').slice(0, 16)} (UTC)` : '';
  if (when) card.appendChild(el(doc, 'p', 'card-time', when));
  return card;
}

const MESSAGES = {
  loading: '조회 중…',
  partial: '일부만 표시됩니다. 더 많은 일정은 공식 사이트에서 확인해 주세요.',
  empty: '조건에 맞는 크루즈가 없습니다.',
  error: '조회하지 못했습니다. 공식 사이트에서 직접 검색해 주세요.',
  timeout: '응답 시간이 오래 걸려 조회하지 못했습니다. 공식 사이트에서 직접 검색해 주세요.',
  linkout: '이 선사는 실시간 조회를 지원하지 않습니다. 공식 사이트에서 직접 검색해 주세요.',
};

/** 선사 영역의 상태 문구(조회 중, 결과 없음, 실패, 미지원, 링크 안내) */
export function renderStatus(event, doc = document) {
  const box = el(doc, 'div', `status status-${event.status}`);
  const text = event.status === 'unsupported' ? (event.notice ?? '이 조건은 지원하지 않아 제외했습니다.') : (MESSAGES[event.status] ?? '');
  box.appendChild(el(doc, 'p', 'status-text', text));
  if (event.link) {
    const a = officialLink(doc, event.link, '공식 사이트에서 직접 검색');
    if (a) box.appendChild(a);
  }
  return box;
}
