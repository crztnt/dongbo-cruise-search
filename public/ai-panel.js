// 모든 화면 위의 AI 검색창. 질문을 읽어 '추천 결과'를 보여 주고, 질문 화면을 알맞은 단계로 옮긴다.
import { THEMES, SEASONS, TIERS } from './curation-content.js';
import { renderCard, formatPrice, formatDateWithDay } from './render.js';
import { appendPaged } from './paging.js';

const EXAMPLES = '예: "6월에 부모님과 알래스카 7박", "여름에 가면 좋은 지역은 어디야?", "산토리니에 들르는 럭셔리 크루즈"';
const FIRST = 3;

export function mountAiSearch({ form, input, answer, core, regionOptions, options, months, curation, loadIndex, loadItinerary, onOpen, now = new Date() }) {
  const doc = form.ownerDocument;
  let working = false;
  let run = 0;
  const el = (tag, className, text) => {
    const n = doc.createElement(tag);
    if (className) n.className = className;
    if (text !== undefined) n.textContent = text;
    return n;
  };
  const show = (...nodes) => { answer.replaceChildren(...nodes); answer.hidden = false; };
  const brandLabel = (id) => options.brands.find((b) => b.id === id)?.label ?? id;

  // 선사마다 하나씩 돌아가며 놓아 한 선사로 치우치지 않게 한다
  function mix(list) {
    const order = TIERS.flatMap((t) => t.brands);
    const groups = order.map((id) => list.filter((r) => r.brand === id)).filter((g) => g.length);
    const out = [];
    for (let i = 0; out.length < list.length && groups.some((g) => g[i]); i += 1) for (const g of groups) if (g[i]) out.push(g[i]);
    return out;
  }

  // 한 줄 요약을 누르면 일정표와 예약하기가 있는 카드가 펼쳐진다
  function line(r) {
    const d = el('details', 'ai-row');
    const s = el('summary');
    const prices = r.departures.map((x) => x.price).filter((p) => typeof p === 'number');
    const more = r.departures.length - 1;
    s.append(el('strong', '', r.name),
      el('span', '', `${brandLabel(r.brand)}, ${r.nights}박, ${formatDateWithDay(r.departures[0].date)} 출발${more ? ` 외 ${more}회` : ''}`),
      el('em', '', prices.length ? `1인 ${formatPrice(Math.min(...prices), r.currency)}부터` : '요금 확인 필요'));
    d.append(s);
    d.addEventListener('toggle', () => { if (d.open && d.childElementCount === 1) d.append(renderCard(r, doc, { loadItinerary })); });
    return d;
  }

  function rows(list) {
    const box = el('div', 'ai-rows');
    const all = mix(list);
    box.append(...all.slice(0, FIRST).map(line));
    if (all.length > FIRST) {
      const b = el('button', 'cur-btn ai-more', `추천 결과 더 보기 (${all.length - FIRST}건)`);
      b.type = 'button';
      b.addEventListener('click', () => { b.remove(); appendPaged(box, all.slice(FIRST), line, { doc }); });
      box.append(b);
    }
    return box;
  }

  // "어디·언제·어느 선사"를 물었으면 일정이 많은 순서로 바로 답한다
  function direct(q, list) {
    const count = (items) => items.map(([name, n]) => `${name} ${n}건`).join(', ');
    const theme = THEMES.find((t) => t.key === q.theme);
    const out = [];
    if (q.asks.includes('which')) {
      const n = TIERS.flatMap((t) => t.brands).map((id) => [brandLabel(id), list.filter((r) => r.brand === id).length]).filter(([, c]) => c);
      out.push(['추천 선사', count(n)]);
    }
    if (q.asks.includes('where')) {
      const open = regionOptions(list, {}, options.regions);
      const best = open.filter((r) => theme?.regions?.includes(r.key));
      out.push(['추천 지역', count((best.length ? best : open).slice(0, 5).map((r) => [r.ko, r.count]))]);
    }
    if (q.asks.includes('when')) {
      const n = SEASONS.map((x) => [x.name, core.filterSailings(list, { ...blank, ranges: [x.range] }, ctx).length]).filter(([, c]) => c);
      out.push(['추천 시기', count(n.sort((a, b) => b[1] - a[1]))]);
    }
    return out.filter(([, v]) => v).map(([k, v]) => { const p = el('p', 'ai-direct'); p.append(el('strong', '', k), ` ${v}`); return p; });
  }
  const blank = { brands: [], regions: [], places: [], embark: [], ships: [], months: [], ranges: [], nights: null, price: null, discount: false, sort: 'date' };
  let ctx = null;

  async function ask(text) {
    const mine = ++run;
    input.value = text;
    working = true;
    onOpen();
    show(el('p', 'ai-note', '맞는 일정을 찾고 있습니다.'));
    try {
      const [index, all] = await Promise.all([loadIndex(), curation.load()]);
      if (mine !== run) return;
      ctx = { now, months, index, regions: options.regions, brands: options.brands, seasons: SEASONS, themes: THEMES, tiers: TIERS };
      const q = core.interpret(text, ctx);
      if (q.empty) { curation.restart(); show(el('p', 'ai-note', '시기, 지역, 함께 가는 분, 기간 가운데 하나를 넣어 다시 적어 주세요.'), el('p', 'ai-note', EXAMPLES)); return; }
      const { list, dropped, query } = core.recommend(all, q, ctx);
      const points = Object.values(q.labels).filter((t) => !dropped.includes(t));
      const chips = el('div', 'ai-points');
      chips.append(...points.map((t) => el('span', '', t)));
      const notes = q.notes.map((t) => el('p', 'ai-note', t));
      if (!list.length) {
        curation.restart();
        show(el('h2', '', '추천 결과'), chips, el('p', 'ai-note', '이 조건에 맞는 일정이 없습니다. 조건을 줄여 다시 찾거나 아래 질문에 답해 주세요.'), ...notes);
        return;
      }
      if (dropped.length) notes.unshift(el('p', 'ai-note', `${dropped.join(', ')} 조건에 맞는 일정이 없어 이 조건을 빼고 찾았습니다.`));
      const soft = (k, none) => (query.soft.includes(k) ? none : query[k]);
      const rest = { ...query, months: [], ranges: [], regions: [], themeRegions: null, nights: soft('nights', null), brands: soft('brands', []) };
      const step = curation.resume(query, (items, over = {}) => core.filterSailings(items, { ...rest, ...over }, ctx));
      show(el('h2', '', '추천 결과'), chips, ...direct(q, list), el('p', 'ai-note', `조건에 맞는 상품 ${list.length}건을 찾았습니다.`), ...notes,
        ...(step === 'results' ? [] : [rows(list), el('p', 'ai-next', '아래 질문에 답하시면 더 꼭 맞는 일정을 찾아 드립니다.')]));
    } catch {
      if (mine === run) show(el('p', 'ai-note', '일정 데이터를 불러오지 못했습니다. 잠시 후 다시 검색해 주세요.'));
    } finally {
      if (mine === run) { working = false; form.scrollIntoView?.({ block: 'nearest' }); }
    }
  }

  form.addEventListener('submit', (e) => { e.preventDefault(); const t = input.value.trim(); if (t) ask(t); });
  // 고객이 질문에 답해 다음 단계로 가면 앞의 추천 결과는 접는다
  return { ask, stepped: () => { if (!working) { answer.hidden = true; answer.replaceChildren(); } } };
}
