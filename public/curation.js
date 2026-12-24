// 질문에 답하면서 조건을 좁혀 가는 큐레이션 화면. 조건 계산(core)은 app.js 가 넣어 준다.
import { TIPS_TITLE, TIERS } from './curation-content.js';
import { renderCard, formatPrice } from './render.js';
import { appendPaged } from './paging.js';

const monthLabel = (m) => `${m.slice(0, 4)}년 ${Number(m.slice(5))}월`;

export function mountCuration(root, { core, options, months: available, loadBrand, loadItinerary, onSearch, now = new Date() }) {
  const doc = root.ownerDocument;
  let state;
  let results = null;

  const el = (tag, className, text) => {
    const n = doc.createElement(tag);
    if (className) n.className = className;
    if (text !== undefined) n.textContent = text;
    return n;
  };
  const button = (text, onClick, className = 'cur-btn') => {
    const b = el('button', className, text);
    b.type = 'button';
    b.addEventListener('click', onClick);
    b.dataset.label = text;
    return b;
  };
  const SAME = { 네: '예', 응: '예', 아니: '아니오', 아니요: '아니오' };
  const plain = (t) => t.replace(/[\s?·]/g, '');
  // 입력한 말에 이름이 들어 있는 보기를 눌러 준다. 여러 개를 고르는 질문은 고른 뒤 다음으로 넘어간다.
  function answer(box, value) {
    const words = value.split(/[\s,]+/).filter(Boolean).map((w) => SAME[w] ?? w);
    const all = plain(words.join(''));
    const found = [...box.querySelectorAll('button[data-label]')].filter((b) => {
      const name = plain(b.dataset.label);
      if (b.disabled && !b.dataset.next) return false;
      return words.includes(name) || (name.length > 1 && all.includes(name)) || words.some((w) => w.length > 1 && name.includes(plain(w)));
    });
    if (!found.length) return false;
    const many = found.filter((b) => b.hasAttribute('aria-pressed'));
    if (!many.length) { found[0].click(); return true; }
    for (const b of many) if (b.getAttribute('aria-pressed') !== 'true') b.click();
    box.querySelector('button[data-next]')?.click();
    return true;
  }
  function promptBar(label, placeholder, onSubmit) {
    const form = el('form', 'cur-form');
    const input = el('input', 'cur-input');
    input.type = 'text';
    input.autocomplete = 'off';
    input.placeholder = placeholder;
    input.setAttribute('aria-label', label);
    const send = el('button', 'cur-send', '보내기');
    send.type = 'submit';
    form.append(input, send);
    const error = el('p', 'cur-error');
    error.setAttribute('role', 'alert');
    form.addEventListener('submit', (e) => { e.preventDefault(); onSubmit(input.value, error); });
    return { form, input, error };
  }
  function trail() {
    const items = [state.months.map(monthLabel).join(', '), regionNames().join(', '), nightsName(),
      state.brands.map((id) => options.brands.find((b) => b.id === id)?.label).join(', ')].filter(Boolean);
    if (!items.length) return null;
    const d = el('div', 'cur-trail');
    d.setAttribute('aria-label', '지금까지 고른 조건');
    d.append(...items.map((t) => el('span', '', t)));
    return d;
  }
  const row = (...children) => { const d = el('div', 'cur-row'); d.append(...children); return d; };
  const show = (title, ...children) => {
    const box = el('div', 'cur');
    const past = trail();
    box.append(...(past ? [past] : []), el('h2', 'cur-title', title), ...children);
    if (!box.querySelector('form') && !box.querySelector('.cur-yesno')) {
      const bar = promptBar('답 입력', '답을 적거나 골라 주세요', (value, error) => {
        if (!answer(box, value)) error.textContent = '알아듣지 못했습니다. 아래 보기의 이름을 적거나 눌러 주세요.';
      });
      box.append(bar.form, bar.error);
    }
    root.replaceChildren(box);
  };
  const toggle = (list, key, b) => {
    const i = list.indexOf(key);
    if (i < 0) list.push(key); else list.splice(i, 1);
    b.setAttribute('aria-pressed', String(i < 0));
  };

  async function loadAll() {
    if (results) return results;
    const files = await Promise.all(options.brands.map((b) => loadBrand(b.id)));
    results = files.flatMap((f) => mergeById(Object.values(f.months).flatMap((m) => m.results)));
    return results;
  }
  // 월별 파일에 나뉜 같은 상품을 하나로 합친다
  function mergeById(list) {
    const map = new Map();
    for (const r of list) {
      const prev = map.get(r.id);
      if (!prev) { map.set(r.id, { ...r, departures: [...r.departures] }); continue; }
      for (const d of r.departures) if (!prev.departures.some((x) => x.date === d.date)) prev.departures.push(d);
    }
    for (const r of map.values()) r.departures.sort((a, b) => a.date.localeCompare(b.date));
    return [...map.values()];
  }

  const regionNames = () => options.regions.filter((r) => state.regions.includes(r.key)).map((r) => r.ko);
  const nightsName = () => options.nights.find((n) => n.key === state.nights)?.ko;

  function start() {
    state = { months: [], regions: [], nights: null, brands: [], editing: false };
    const choices = row(button('예', () => askMonth()), button('아니오', undecided));
    choices.classList.add('cur-yesno');
    show('여행 일정이 정해져 있나요?', choices);
  }

  function undecided() {
    show('일정이 정해지지 않은 분을 위한 질문은 준비 중입니다.',
      el('p', 'cur-note', '조건 검색에서 직접 찾아보실 수 있습니다.'),
      row(button('조건 검색으로 찾기', onSearch, 'cur-btn cur-primary'), button('처음으로', start)));
  }

  function askMonth() {
    const { form, input, error } = promptBar('여행 출발 월', '예: 2027년 7월', async (value, error) => {
      const parsed = core.parseMonths(value, { now, available });
      if (parsed.invalid.length || (!parsed.months.length && !parsed.outOfRange.length)) {
        error.textContent = '월을 알아듣지 못했습니다. 예: 2027년 7월 처럼 적어 주세요.';
        return;
      }
      if (!parsed.months.length) {
        error.textContent = `${parsed.outOfRange.map(monthLabel).join(', ')}은 아직 일정이 없습니다. ${monthLabel(available[0])}~${monthLabel(available.at(-1))} 사이로 적어 주세요.`;
        return;
      }
      try { await loadAll(); } catch { error.textContent = '일정 데이터를 불러오지 못했습니다. 다시 시도해 주세요.'; return; }
      state.months = parsed.months;
      advance();
    });
    show('여행 출발일에 해당하는 월은 언제인가요?', form, error);
    input.focus?.();
  }

  // 아직 답하지 않았거나 더는 맞지 않는 질문으로 간다. 모두 맞으면 중간 정리(수정 중이면 수정 화면).
  function advance(notice = false) {
    const open = core.regionOptions(results, state.months, options.regions).map((r) => r.key);
    const kept = state.regions.filter((k) => open.includes(k));
    const lost = kept.length !== state.regions.length;
    state.regions = kept;
    if (!kept.length) return askRegions(notice || lost);
    const nights = core.nightsOptions(results, state, options.nights);
    if (!nights.find((n) => n.key === state.nights)?.count) {
      const had = state.nights !== null;
      state.nights = null;
      return askNights(had);
    }
    return state.editing ? edit() : summary();
  }

  function askRegions(notice) {
    const list = core.regionOptions(results, state.months, options.regions);
    const next = button('다음', () => advance(), 'cur-btn cur-primary');
    next.disabled = !state.regions.length;
    next.dataset.next = '1';
    const chips = list.map((r) => {
      const b = button(`${r.ko} ${r.count}`, () => { toggle(state.regions, r.key, b); next.disabled = !state.regions.length; }, 'cur-chip');
      b.dataset.label = r.ko;
      b.setAttribute('aria-pressed', String(state.regions.includes(r.key)));
      return b;
    });
    show(`${state.months.map(monthLabel).join(', ')}에는 이런 지역의 상품이 선택 가능합니다`,
      ...(notice ? [el('p', 'cur-error', '선택하셨던 지역이 이 달에는 없어 다시 골라 주세요.')] : []),
      el('p', 'cur-note', '관심 있는 지역을 골라 주세요. 여러 개를 고를 수 있습니다.'),
      row(...chips), row(next, button('처음으로', start)));
  }

  function askNights(notice) {
    const chips = core.nightsOptions(results, state, options.nights).map((n) => {
      const b = button(`${n.ko} ${n.count}`, () => { state.nights = n.key; advance(); }, 'cur-chip');
      b.dataset.label = n.ko;
      b.disabled = !n.count;
      return b;
    });
    show('크루즈 여행 기간은 얼마나 생각하세요?',
      ...(notice ? [el('p', 'cur-error', '선택하셨던 기간에는 상품이 없어 다시 골라 주세요.')] : []),
      row(...chips), row(button('처음으로', start)));
  }

  function summary() {
    state.editing = false;
    state.brands = [];
    const text = `${state.months.map(monthLabel).join(', ')}에 출발하는 ${regionNames().join(' · ')} 지역의 ${nightsName()} 여행`;
    show('내가 찾는 크루즈 여행은', el('p', 'cur-summary', `${text}입니다.`),
      row(button('큐레이션 계속하기', tips, 'cur-btn cur-primary'), button('조건 수정하기', edit)));
  }

  function edit() {
    state.editing = true;
    const line = (label, value, ask) => {
      const d = el('div', 'cur-edit');
      d.append(el('strong', '', label), el('span', '', value), button(`${label} 수정`, ask));
      return d;
    };
    show('선택한 조건 수정',
      line('출발 월', state.months.map(monthLabel).join(', '), askMonth),
      line('지역', regionNames().join(', '), () => askRegions(false)),
      line('기간', nightsName(), () => askNights(false)),
      row(button('수정 완료', summary, 'cur-btn cur-primary')));
  }

  function tips() {
    const open = core.brandSummaries(results, state);
    const maxDays = core.maxNights(results, 'sbn') + 1;
    const fill = (t) => t.replaceAll('{maxDays}', String(maxDays));
    const texts = TIERS.map((t) => {
      const sec = el('section', 'cur-tier');
      sec.dataset.tier = t.key;
      const more = el('details');
      more.append(el('summary', '', '더 보기'), el('p', '', fill(t.more)));
      sec.append(el('h3', '', t.name), el('p', '', t.lead), more);
      if (!t.brands.some((id) => open[id])) sec.append(el('p', 'cur-error', '선택하신 조건에는 상품이 없습니다.'));
      return sec;
    });
    const cards = el('div', 'cur-cards');
    for (const t of TIERS) {
      const card = el('div', 'cur-card');
      card.dataset.tier = t.key;
      const { headline, ...facts } = t.card;
      const dl = el('dl');
      for (const [k, v] of Object.entries(facts)) dl.append(el('dt', '', k), el('dd', '', fill(v)));
      card.append(el('p', 'cur-card-name', t.name), el('p', 'cur-card-head', headline), dl);
      cards.append(card);
    }
    show(TIPS_TITLE, ...texts, cards,
      row(button('선사 선택하기', askBrands, 'cur-btn cur-primary'), button('조건 수정하기', edit)));
  }

  function askBrands() {
    const found = core.brandSummaries(results, state);
    const next = button('결과 보기', showResults, 'cur-btn cur-primary');
    next.disabled = !state.brands.length;
    next.dataset.next = '1';
    const groups = TIERS.map((t) => {
      const chips = t.brands.filter((id) => found[id]).map((id) => {
        const s = found[id];
        const b = button('', () => { toggle(state.brands, id, b); next.disabled = !state.brands.length; }, 'cur-brand');
        b.dataset.label = options.brands.find((x) => x.id === id)?.label ?? id;
        b.setAttribute('aria-pressed', String(state.brands.includes(id)));
        b.append(el('strong', '', options.brands.find((x) => x.id === id)?.label ?? id),
          el('span', '', s.minPrice === null ? '요금 확인 필요' : `1인 ${formatPrice(s.minPrice, s.currency)}부터`),
          el('span', '', `해당 상품 ${s.count}건`));
        return b;
      });
      if (!chips.length) return null;
      const sec = el('section', 'cur-tier');
      sec.dataset.tier = t.key;
      sec.append(el('h3', '', t.name), row(...chips));
      return sec;
    }).filter(Boolean);
    show('원하는 선사를 골라 주세요', el('p', 'cur-note', '여러 곳을 고를 수 있습니다. 요금은 2인 1실 기준 1인 요금이며, 선사마다 통화가 달라 숫자만으로 비교할 수 없습니다.'),
      ...groups, row(next, button('이전', tips)));
  }

  function showResults() {
    const list = core.matching(results, state);
    const sections = state.brands.map((id) => {
      const sec = el('section', 'brand');
      const body = el('div', 'brand-body');
      appendPaged(body, list.filter((r) => r.brand === id), (r) => renderCard(r, doc, { loadItinerary }), { doc });
      sec.append(el('h2', '', options.brands.find((x) => x.id === id)?.label ?? id), body);
      return sec;
    });
    show('고객님께 맞는 크루즈 일정입니다',
      row(button('다른 선사로 찾아볼까요?', onSearch), button('다른 조건으로 찾아볼까요?', onSearch)), ...sections);
  }

  start();
  return { restart: start };
}
