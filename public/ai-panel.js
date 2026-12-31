// 모든 화면 위의 AI 검색창. 읽은 조건을 보여 주고, 아직 말하지 않은 조건을 묻는 질문 단계로 옮긴다.
// 추천 일정은 여기서 보여 주지 않는다. 질문에 모두 답한 뒤 질문 화면이 보여 준다.
import { PORTS } from './korea.js';
import { THEMES, SEASONS, TIERS } from './curation-content.js';

const EXAMPLES = '예: "6월에 부모님과 알래스카 7박", "여름에 가면 좋은 지역은 어디야?", "산토리니에 들르는 럭셔리 크루즈"';

export function mountAiSearch({ form, input, answer, core, regionOptions, options, months, curation, loadIndex, onOpen, now = new Date() }) {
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

  // "어디·언제·어느 선사"를 물었으면 일정이 많은 순서로 바로 답한다
  function direct(q, list) {
    const names = (items) => items.map(([name]) => name).join(', ');
    const theme = THEMES.find((t) => t.key === q.theme);
    const out = [];
    if (q.asks.includes('which')) {
      const n = TIERS.flatMap((t) => t.brands).map((id) => [brandLabel(id), list.filter((r) => r.brand === id).length]).filter(([, c]) => c);
      out.push(['추천 선사', names(n)]);
    }
    if (q.asks.includes('where')) {
      const open = regionOptions(list, {}, options.regions);
      const best = open.filter((r) => theme?.regions?.includes(r.key));
      out.push(['추천 지역', names((best.length ? best : open).slice(0, 5).map((r) => [r.ko, r.count]))]);
    }
    if (q.asks.includes('when')) {
      const n = SEASONS.map((x) => [x.name, core.filterSailings(list, { ...blank, ranges: [x.range] }, ctx).length]).filter(([, c]) => c);
      out.push(['추천 시기', names(n.sort((a, b) => b[1] - a[1]))]);
    }
    return out.filter(([, v]) => v).map(([k, v]) => { const p = el('p', 'ai-direct'); p.append(el('strong', '', k), ` ${v}`); return p; });
  }
  const blank = { brands: [], regions: [], places: [], embark: [], ships: [], months: [], ranges: [], nights: null, price: null, discount: false, sort: 'date' };
  let ctx = null;

  /** 패키지가 중심인 검색(국내 출발, MSC, 일정은 없고 패키지만 있는 조건)은 질문 없이 바로 보여 준다. 보여 줬으면 true */
  function showDirect(q, all) {
    // 테마가 채운 추천 조건은 고객이 말한 것이 아니므로 뺀다
    const said = { ...q, themeRegions: null, ...(q.soft.includes('brands') ? { brands: [] } : {}), ...(q.soft.includes('nights') ? { nights: null } : {}) };
    const msc = q.brands.includes('msc');
    const packs = msc || q.embark.some((e) => e === '대한민국' || PORTS.includes(e));
    const find = (x) => { const list = core.filterSailings(all, x, ctx); return packs || !list.length ? [curation.direct(x, list), list.length] : [-1, 0]; };
    let [found, sailings] = find(said);
    let dropped = [];
    if (found < 0 && packs) {
      const { embark, brands, theme, sort, ...rest } = q.labels;
      dropped = [...Object.values(rest), ...(brands && !msc && !q.soft.includes('brands') ? [brands] : [])];
      [found, sailings] = find({ ...said, ...blank, embark: q.embark, brands: msc ? q.brands : [], without: [], labels: { ...(embark && { embark }), ...(msc && { brands }) } });
    }
    if (found < 0) return false;
    const chips = el('div', 'ai-points');
    chips.append(...Object.values(q.labels).filter((t) => !dropped.includes(t)).map((t) => el('span', '', t)));
    const count = [found && `추천 패키지 ${found}개`, sailings && `일정 ${sailings}건`].filter(Boolean);
    show(el('h2', '', '말씀하신 조건'), chips, ...(dropped.length ? [el('p', 'ai-note', `${dropped.join(', ')} 조건에 맞는 상품이 없어 이 조건을 빼고 찾았습니다.`)] : []),
      el('p', 'ai-note', `${count.join('와 ')}${sailings ? '을' : '를'} 찾았습니다.`), ...q.notes.map((t) => el('p', 'ai-note', t)));
    return true;
  }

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
      if (/msc|엠에스씨|컨템포러리|컨템퍼러리/i.test(text)) { q.brands = ['msc']; q.labels.brands = 'MSC'; q.empty = false; q.soft = q.soft.filter((k) => k !== 'brands'); }
      if (!q.empty && showDirect(q, all)) return;
      if (q.empty) { curation.restart(); show(el('p', 'ai-note', '시기, 지역, 함께 가는 분, 기간 가운데 하나를 넣어 다시 적어 주세요.'), el('p', 'ai-note', EXAMPLES)); return; }
      const { list, dropped, query } = core.recommend(all, q, ctx);
      const points = Object.values(q.labels).filter((t) => !dropped.includes(t));
      const chips = el('div', 'ai-points');
      chips.append(...points.map((t) => el('span', '', t)));
      const notes = q.notes.map((t) => el('p', 'ai-note', t));
      if (!list.length) {
        curation.restart();
        show(el('h2', '', '말씀하신 조건'), chips, el('p', 'ai-note', '이 조건에 맞는 일정이 없습니다. 조건을 줄여 다시 찾거나 아래 질문에 답해 주세요.'), ...notes);
        return;
      }
      if (dropped.length) notes.unshift(el('p', 'ai-note', `${dropped.join(', ')} 조건에 맞는 일정이 없어 이 조건을 빼고 찾았습니다.`));
      const soft = (k, none) => (query.soft.includes(k) ? none : query[k]);
      const rest = { ...query, months: [], ranges: [], regions: [], themeRegions: null, nights: soft('nights', null), brands: soft('brands', []) };
      const step = curation.resume(query, (items, over = {}) => core.filterSailings(items, { ...rest, ...over }, ctx));
      show(el('h2', '', '말씀하신 조건'), chips, ...direct(q, list), el('p', 'ai-note', `조건에 맞는 상품 ${list.length}건을 찾았습니다.`), ...notes,
        ...(step === 'ready' ? [] : [el('p', 'ai-next', '아래 질문에 답하시면 더 꼭 맞는 일정을 찾아 드립니다.')]));
    } catch {
      if (mine === run) show(el('p', 'ai-note', '일정 데이터를 불러오지 못했습니다. 잠시 후 다시 검색해 주세요.'));
    } finally {
      if (mine === run) { working = false; form.scrollIntoView?.({ block: 'center' }); }
    }
  }

  form.addEventListener('submit', (e) => { e.preventDefault(); const t = input.value.trim(); if (t) ask(t); });
  // 고객이 질문에 답해 다음 단계로 가면 앞의 답은 접는다
  return { ask, stepped: () => { if (!working) { answer.hidden = true; answer.replaceChildren(); } } };
}
