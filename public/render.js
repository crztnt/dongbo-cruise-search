import { tierKeyOf } from './brand-tiers.js';
import { placeLabel } from './place-display.js';
import { reserveUrl } from './reserve-core.js';
// 결과 화면 렌더링. 외부 사이트에서 온 문자열은 textContent 로만 넣는다(HTML 로 해석하지 않음).

const NO_PRICE = '요금 확인 필요';

/** 통화별 표기. 환산은 하지 않는다. */
export function formatPrice(price, currency) {
  if (price === null || price === undefined) return NO_PRICE;
  const n = Number(price).toLocaleString('en-US', { maximumFractionDigits: 0 });
  return currency === 'AUD' ? `AU$${n}` : `$${n}`;
}

const pad2 = (n) => String(n).padStart(2, '0');
const DAYS = ['일', '월', '화', '수', '목', '금', '토'];

/** 'YYYY-MM-DD' -> '2028.05.25' (문자열만 다뤄 시간대 영향이 없다) */
export function formatDate(ymd) {
  const [y, m, d] = String(ymd).split('-').map(Number);
  return `${y}.${pad2(m)}.${pad2(d)}`;
}

/** 'YYYY-MM-DD' -> '2028.05.25 (목)' — 출항일 옆에 요일을 붙인다(UTC 기준 계산이라 시간대 영향이 없다) */
export function formatDateWithDay(ymd) {
  const [y, m, d] = String(ymd).split('-').map(Number);
  return `${formatDate(ymd)} (${DAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]})`;
}

/** ISO 시각 -> '2026.12.15 07:54' (비어 있으면 빈 문자열) */
export function formatStamp(iso) {
  if (!iso) return '';
  const [date, time = ''] = String(iso).split('T');
  return `${formatDate(date)} ${time.slice(0, 5)}`.trim();
}

const isHttps = (u) => typeof u === 'string' && /^https:\/\//i.test(u);
const isOwnMap = (u) => typeof u === 'string' && /^data\/maps\/[a-z]+\/[a-z0-9]+\.svg$/.test(u); // 우리가 그린 항해 지도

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

/** 'YYYY-MM-DD' 에 n 일을 더한 'YYYY.MM.DD' 표기(Date 의 UTC 만 써서 시간대 영향이 없다) */
function monthDay(ymd, n) {
  const [y, m, d] = String(ymd).split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return `${t.getUTCFullYear()}.${pad2(t.getUTCMonth() + 1)}.${pad2(t.getUTCDate())}`;
}

/** 항해 지도 이미지(https 주소만). 없으면 null. */
function mapImage(it, doc) {
  if (!it || !(isHttps(it.mapUrl) || isOwnMap(it.mapUrl))) return null;
  const img = el(doc, 'img', 'itin-map');
  img.setAttribute('src', it.mapUrl);
  img.setAttribute('alt', '항해 지도');
  img.setAttribute('loading', 'lazy');
  img.setAttribute('referrerpolicy', 'no-referrer');
  // 공식 사이트에 지도 그림이 없는 상품(404)이 있다. 깨진 그림 대신 그 자리를 없앤다.
  img.addEventListener('error', () => {
    const box = img.parentElement;
    img.remove();
    if (box && box.classList.contains('card-map')) box.remove();
  });
  return img;
}

/**
 * 일정표·지도 영역. 기항지는 한글과 영어를 함께 적고, 외부 글은 textContent 로만 넣는다.
 * opts.startDate: 날짜 계산 기준 출발일('YYYY-MM-DD'). 없으면 날짜 없이 일차와 입출항 시각만 보여 준다.
 */
export function renderItinerary(it, doc = document, opts = {}) {
  const box = el(doc, 'div', 'itin');
  if (!it || !Array.isArray(it.stops) || !it.stops.length) {
    box.appendChild(el(doc, 'p', 'itin-empty', '일정 정보를 가져오지 못했습니다. 공식 사이트에서 확인해 주세요.'));
    return box;
  }
  const start = opts.startDate ?? null;

  if (opts.showMap !== false) {
    const img = mapImage(it, doc);
    if (img) box.appendChild(img);
  }
  const ol = el(doc, 'ol', 'itin-stops');
  box.appendChild(ol);

  function draw() {
    ol.replaceChildren();
    for (const s of it.stops) {
      const li = el(doc, 'li', 'itin-stop');
      const head = el(doc, 'div', 'itin-head');
      if (Number.isInteger(s.offset)) {
        const range = Number.isInteger(s.offsetEnd) && s.offsetEnd > s.offset;
        head.appendChild(el(doc, 'span', 'itin-day', range ? `${s.offset + 1}~${s.offsetEnd + 1}일차` : `${s.offset + 1}일차`));
        if (start) {
          const when = range ? `${monthDay(start, s.offset)}~${monthDay(start, s.offsetEnd)}` : monthDay(start, s.offset);
          head.appendChild(el(doc, 'span', 'itin-date', when));
        }
      }
      head.appendChild(el(doc, 'strong', 'itin-port', s.portKo || s.port));
      if (s.portKo) head.appendChild(el(doc, 'span', 'itin-port-en', s.port));
      const times = [s.arrive ? `도착 ${s.arrive}` : '', s.depart ? `출발 ${s.depart}` : ''].filter(Boolean).join(' · ');
      if (times) head.appendChild(el(doc, 'span', 'itin-time', times));
      li.appendChild(head);
      if (s.text) li.appendChild(el(doc, 'p', 'itin-text', s.text));
      ol.appendChild(li);
    }
  }
  draw();
  const basis = isOwnMap(it.mapUrl)
    ? '일정은 해외 판매처의 공개 자료 기준이며 변경될 수 있습니다. 지도의 항로는 기항지를 이은 참고용입니다.'
    : '일정은 공식 사이트 기준이며 변경될 수 있습니다.';
  const note = `${start ? '날짜는 이 출발일' : '일차는 각 출발일'} 기준이며, 입출항 시각은 현지 시간입니다. ${basis}`;
  box.appendChild(el(doc, 'p', 'card-note', note + (it.stops.some((x) => x.text) ? ' 설명은 영어 원문입니다.' : '')));
  return box;
}

/**
 * @param {import('../src/types.js').CruiseResult} r
 * @param {{loadItinerary?: (r:object)=>Promise<object|null>}} [opts]
 */
// 할인가 옆의 작은 배지: 얼리 부킹은 "EB 25%", 스페셜 오퍼는 "특가 10%". 정상가는 마우스를 올리면 알려 준다.
function discountBadge(dc, currency, doc) {
  const eb = dc.kind === 'EB';
  const badge = el(doc, 'span', 'dep-discount', `${eb ? 'EB' : '특가'} ${dc.pct}%`);
  const orig = dc.original ? ` (정상가 ${formatPrice(dc.original, currency)})` : '';
  badge.title = `${eb ? '얼리 부킹 보너스' : '스페셜 오퍼'} ${dc.pct}% 할인이 적용된 요금입니다${orig}`;
  return badge;
}

// 객실 종류별 1인 최저 요금(디즈니). 값이 null 이면 매진, 키가 없으면 알 수 없는 것이라 적지 않는다.
const CABINS = [['inside', '인사이드'], ['oceanview', '오션뷰'], ['verandah', '발코니'], ['concierge', '컨시어지']];
function cabinFares(cabins, currency, doc) {
  const dl = el(doc, 'dl', 'cabin-fares');
  for (const [key, label] of CABINS) {
    if (!(key in cabins)) continue;
    const soldOut = cabins[key] === null;
    const box = el(doc, 'div', soldOut ? 'cabin-fare sold-out' : 'cabin-fare');
    box.append(el(doc, 'dt', '', label), el(doc, 'dd', '', soldOut ? '매진' : formatPrice(cabins[key], currency)));
    dl.appendChild(box);
  }
  return dl;
}

/** 요금 안내 문구. 객실별 요금은 출처(CC BY 4.0)와 기준일을 함께 적는다. */
function fareNote(r, doc) {
  if (!r.fareAsOf) {
    if (r.brand === 'disney') return el(doc, 'p', 'card-note', '이 일정은 요금 자료가 없습니다. 요금과 예약 가능 여부는 문의해 주세요.');
    const lowest = r.brand === 'ponant' || r.brand === 'pg' ? ' 예약 가능한 객실 중 최저 요금입니다.' : '';
    return el(doc, 'p', 'card-note', `요금은 공식 사이트 기준 2인 1실 기준 1인 요금(${r.currency})이며 변동될 수 있습니다.${lowest}`);
  }
  const p = el(doc, 'p', 'card-note', `객실 종류별 최저 요금은 ${formatDate(r.fareAsOf)} 기준 2인 1실의 1인 요금(${r.currency}, 세금·수수료 포함)입니다. 요금과 매진 여부는 예약 시 달라질 수 있습니다. 요금 자료: `);
  const link = (href, text) => {
    const a = el(doc, 'a', '', text);
    a.setAttribute('href', href);
    a.setAttribute('target', '_blank');
    a.setAttribute('rel', 'noopener noreferrer');
    return a;
  };
  p.append(link('https://dclguide.com/press', 'DCL Guide'), ' (', link('https://creativecommons.org/licenses/by/4.0/', 'CC BY 4.0'), ', 2인 총액을 1인 요금으로 환산)');
  return p;
}

export function renderCard(r, doc = document, opts = {}) {
  const card = el(doc, 'article', 'card');
  const tier = tierKeyOf(r.brand);
  if (tier) card.dataset.tier = tier;
  card.appendChild(el(doc, 'h3', 'card-title', r.name));
  card.appendChild(el(doc, 'p', 'card-meta', `${r.ship} · ${r.nights}박`));
  card.appendChild(el(doc, 'p', 'card-route', `${placeLabel(r.embark)} → ${placeLabel(r.disembark)}`));

  // 일정은 카드마다 한 번만 불러온다(실패하면 다음에 다시 시도). 지도는 불러오는 즉시 상품명 아래에 보여 준다.
  if (opts.loadItinerary) {
    const state = { it: null, pending: null };
    const ensure = () => {
      if (state.it) return Promise.resolve(state.it);
      if (!state.pending) {
        state.pending = Promise.resolve()
          .then(() => opts.loadItinerary(r))
          .catch(() => null)
          .then((it) => { state.pending = null; state.it = it || null; return state.it; });
      }
      return state.pending;
    };

    const mapBox = el(doc, 'div', 'card-map');
    card.appendChild(mapBox);
    ensure().then((it) => { const img = mapImage(it, doc); if (img) mapBox.appendChild(img); else mapBox.remove(); });

    const box = el(doc, 'div', 'itin-box');
    const toggle = el(doc, 'button', 'itin-toggle');
    toggle.setAttribute('type', 'button');
    toggle.setAttribute('aria-expanded', 'false');
    toggle.append(el(doc, 'span', 'itin-toggle-label', '상세 운항일정 보기'), el(doc, 'span', 'itin-toggle-caret', '▾'));
    const panel = el(doc, 'div', 'itinerary-body');
    panel.hidden = true;
    let drawn = false;
    toggle.addEventListener('click', () => {
      const open = toggle.getAttribute('aria-expanded') !== 'true';
      toggle.setAttribute('aria-expanded', String(open));
      panel.hidden = !open;
      box.classList.toggle('open', open);
      if (!open || drawn) return;
      panel.replaceChildren(el(doc, 'p', 'status-text', '불러오는 중…'));
      ensure().then((it) => {
        drawn = Boolean(it);
        panel.replaceChildren(renderItinerary(it, doc, { showMap: false, startDate: r.departures.length === 1 ? r.departures[0].date : null }));
      });
    });
    box.append(toggle, panel);
    card.appendChild(box);
  }

  const list = el(doc, 'ul', 'departures');
  for (const d of r.departures) {
    const li = el(doc, 'li', d.price === null ? 'departure no-price' : 'departure');
    li.appendChild(el(doc, 'span', 'dep-date', d.ship ? `${formatDateWithDay(d.date)} · ${d.ship}` : formatDateWithDay(d.date)));
    const priceEl = el(doc, 'span', 'dep-price', d.cabins ? (d.price === null ? '전 객실 매진' : `${formatPrice(d.price, r.currency)}부터`) : formatPrice(d.price, r.currency));
    if (d.discount && d.price !== null) priceEl.prepend(discountBadge(d.discount, r.currency, doc));
    li.appendChild(priceEl);
    const href = reserveUrl(r, d) + (doc.body && doc.body.classList.contains('embed') ? '&embed=1' : '');
    const reserve = el(doc, 'a', 'dep-reserve', '예약하기');
    reserve.href = href;
    reserve.setAttribute('aria-label', `${formatDateWithDay(d.date)} 출발 예약하기`);
    li.appendChild(reserve);
    if (d.cabins) { li.classList.add('has-cabins'); li.appendChild(cabinFares(d.cabins, r.currency, doc)); }
    list.appendChild(li);
  }
  // 출발일/요금은 접힌 박스로 묶어 두고, 누르면 펼쳐서 나열한다.
  const depBox = el(doc, 'div', 'dep-box');
  const depToggle = el(doc, 'button', 'dep-toggle');
  depToggle.setAttribute('type', 'button');
  depToggle.setAttribute('aria-expanded', 'false');
  depToggle.append(el(doc, 'span', 'dep-toggle-label', `출발일/요금 확인하기 (${r.departures.length})`), el(doc, 'span', 'dep-toggle-caret', '▾'));
  const depPanel = el(doc, 'div', 'dep-body');
  depPanel.hidden = true;
  depPanel.appendChild(list);
  depToggle.addEventListener('click', () => {
    const open = depToggle.getAttribute('aria-expanded') !== 'true';
    depToggle.setAttribute('aria-expanded', String(open));
    depPanel.hidden = !open;
    depBox.classList.toggle('open', open);
  });
  depBox.append(depToggle, depPanel);
  card.appendChild(depBox);

  card.appendChild(fareNote(r, doc));
  const link = officialLink(doc, r.url, '공식 사이트에서 보기');
  if (link) card.appendChild(link);
  const when = r.fetchedAt ? `조회 시각 ${formatStamp(r.fetchedAt)} (UTC)` : '';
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
