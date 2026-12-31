// 질문에 답하면서 조건을 좁혀 가는 큐레이션 화면. 조건 계산(core)은 app.js 가 넣어 준다.
import { matchText } from './summary.js';
import { nextQuestion } from './question-flow.js';
import { TIPS_TITLE, TIERS, THEMES, SEASONS, CALENDAR_YEARS } from './curation-content.js';
import { renderCard, formatPrice } from './render.js';
import { appendPaged } from './paging.js';
import { mountReveal } from './curation-reveal.js';
import { koreaToday, matchPackages, packageSection } from './packages.js';

const monthLabel = (m) => `${m.slice(0, 4)}년 ${Number(m.slice(5))}월`;

export function mountCuration(root, { core, options, months: available, loadBrand, loadItinerary, loadPackages = async () => null, onSearch, onStep, onHome, now = new Date() }) {
  const doc = root.ownerDocument;
  let state;
  let all = null; // 모든 일정
  let results = null; // 질문에 쓰는 일정(AI 검색에서 말한 선사·기항지 등으로 좁힌다)
  let narrow = null;
  let shop = null; // 쇼핑몰의 추천 패키지 상품
  let shown = false;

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
    return b;
  };
  function trail() {
    const items = [state.theme?.name, whenText(), regionNames().join(', '), nightsName(),
      state.brands.map((id) => options.brands.find((b) => b.id === id)?.label).join(', ')].filter(Boolean);
    if (!items.length) return null;
    const d = el('div', 'cur-trail');
    d.setAttribute('aria-label', '지금까지 고른 조건');
    d.append(...items.map((t) => el('span', '', t)));
    return d;
  }
  // 테마에서는 계절로, 그 밖에는 달로 적는다
  function whenText() {
    if (state.when) return state.when.label;
    if (!byTheme()) return state.months.map(monthLabel).join(', ');
    return SEASONS.filter((x) => state.seasons.includes(x.key)).map((x) => x.name).join(', ');
  }
  const byTheme = () => Boolean(state.theme || state.seasons.length || state.bySeason);
  const row = (...children) => { const d = el('div', 'cur-row'); d.append(...children); return d; };
  // 질문 사이를 오가는 버튼. 답을 고르는 버튼과 다르게 보이도록 선 아래에 따로 둔다.
  const nav = (...children) => { const d = row(...children); d.classList.add('cur-nav'); return d; };
  const show = (title, ...children) => {
    const box = el('div', 'cur');
    const past = trail();
    const heading = el('h2', 'cur-title', title);
    const anchor = el('span', 'cur-anchor');
    heading.prepend(anchor);
    box.append(...(past ? [past] : []), heading, ...children);
    root.replaceChildren(box);
    onStep?.();
    // 아래쪽 버튼을 누른 뒤에도 새 질문이 보이게 한다. 아임웹 안(iframe)에서는 바깥 페이지까지 올라간다.
    if (shown) anchor.scrollIntoView?.({ block: 'nearest' });
    shown = true;
  };
  const toggle = (list, key, b) => {
    const i = list.indexOf(key);
    if (i < 0) list.push(key); else list.splice(i, 1);
    b.setAttribute('aria-pressed', String(i < 0));
  };

  async function loadAll() {
    if (all) return all;
    const [files, packages] = await Promise.all([Promise.all(options.brands.map((b) => loadBrand(b.id))), loadPackages()]);
    shop = packages;
    all = files.flatMap((f) => core.mergeResults(Object.values(f.months).flatMap((m) => m.results)));
    results ??= all;
    return all;
  }
  const regionNames = () => options.regions.filter((r) => state.regions.includes(r.key)).map((r) => r.ko);
  // 추천 기간을 쓰는 동안에는 그 기간을, 예외 지역(아시아)을 함께 골랐으면 둘 다 적는다
  // 결과 화면의 첫 줄: 고른 조건과, 위에 표시되지 않는 AI 검색의 조건(기항지·예산 등)
  const matchNote = () => {
    const l = state.asked?.labels ?? {};
    return el('p', 'cur-note cur-match', matchText([whenText(), regionNames().join(', '), nightsName(), l.embark, l.places, l.ships, l.price, l.discount]));
  };
  const nightsName = () => options.nights.find((n) => n.key === state.nights)?.ko;

  // 달력에 펼칠 수 있는 달(지난 달과 달력 밖의 해는 뺀다)
  function calendarMonths() {
    const thisMonth = now.toISOString().slice(0, 7);
    return available.filter((m) => m >= thisMonth && CALENDAR_YEARS.includes(m.slice(0, 4)));
  }
  // 테마에서 뺀 선사(예: 은퇴 여행의 디즈니)는 직접 말한 때가 아니면 질문과 결과에 나오지 않는다
  const pickable = () => (state.theme?.without && !state.fixedBrands ? results.filter((r) => !state.theme.without.includes(r.brand)) : results);
  const themeBrands = () => state.fixedBrands ?? TIERS.filter((t) => state.theme?.tiers.includes(t.key)).flatMap((t) => t.brands);
  // 시기와 지역은 기간·선사를 고르기 전이므로 모든 상품으로 센다
  const themeScope = () => ({ months: calendarMonths() });
  const openSeasons = () => SEASONS.filter((x) => core.matching(pickable(), { ...themeScope(), ...picks(), ranges: [x.range] }).length);
  // 수정 중에는 다른 답에 묶이지 않고 고르게 한다(맞지 않게 된 답은 다시 묻는다)
  const picks = () => (state.editing ? { regions: [], nights: null } : { regions: state.regions, nights: state.nights });
  const timed = () => Boolean(state.when || (state.path === 'month' ? state.months.length : state.seasons.length));
  const scope = () => (timed() ? { months: state.months, ranges: state.ranges } : { ...themeScope(), ranges: [] });
  const directSearch = () => button('검색 조건 직접 설정하기', onSearch, 'cur-btn cur-direct');
  const badge = () => el('span', 'cur-badge', '추천');

  const blank = () => ({ path: null, suggest: [], theme: null, seasons: [], ranges: [], months: [], regions: [], nights: null, brands: [], pool: [], editing: false, when: null, bySeason: false, fixedBrands: null, asked: null, opening: false, themeFixed: false });
  const reset = () => { state = blank(); narrow = null; results = all; };

  function restart() { reset(); askFirst(); }
  /** '처음으로': 질문 창만 있는 첫 화면으로 돌아간다 */
  function start() { restart(); onHome?.(); }

  function askFirst() {
    const choices = row(button('예', () => { state.path = 'month'; askMonth(); }), button('아니오', () => askTheme(true)));
    choices.classList.add('cur-yesno');
    show('여행 일정이 정해져 있나요?', choices);
  }

  /** keep: AI 검색에서 이미 말한 조건을 남긴다 */
  async function askTheme(keep = false) {
    try { await loadAll(); } catch { return loadFailed(() => askTheme(keep)); }
    if (!keep) reset();
    state.path = 'theme';
    return pickTheme();
  }

  /** first: 먼저 추천할 테마 */
  function pickTheme(first = []) {
    const themes = [...THEMES.filter((t) => first.includes(t.key)), ...THEMES.filter((t) => !first.includes(t.key))];
    const list = el('div', 'cur-themes');
    list.append(...themes.map((t) => {
      const b = button('', () => { state.theme = t; fixThemeBrand(); advance(); }, 'cur-theme');
      const name = el('strong', '', t.name);
      if (first.includes(t.key)) name.append(badge());
      b.append(name, el('span', '', t.line));
      return b;
    }));
    return show('이번 여행의 테마는 어떻게 되나요?', list, nav(button('처음으로', start)));
  }

  // 선사를 정해 추천하는 테마(디즈니)는 질문마다 그 선사를 추천한다고 알린다
  const brandNote = () => {
    const { theme, fixedBrands, themeFixed } = state;
    return themeFixed ? [el('p', 'cur-note', `${options.brands.find((x) => x.id === fixedBrands[0])?.label ?? fixedBrands[0]}을 추천해 드립니다. ${theme.line}입니다.`)] : [];
  };

  function loadFailed(retry) {
    show('일정 데이터를 불러오지 못했습니다.', row(button('다시 시도', retry, 'cur-btn cur-primary'), button('처음으로', start)));
  }

  // 항차가 있는 해를 달력처럼 펼친다. 항차가 없는 달은 흐리게 두고 누를 수 없다.
  async function askMonth() {
    try { await loadAll(); } catch { loadFailed(askMonth); return; }
    // AI 검색에서 말한 지역·기간·선사에 맞는 상품이 없는 달은 고를 수 없게 한다
    const regions = state.editing ? [] : state.regions;
    const fits = calendarMonths().filter((m) => !state.asked || core.matching(results, { months: [m], regions }).length);
    const open = new Set(calendarMonths());
    const picked = state.months.filter((m) => open.has(m));
    const next = button('다음', () => { state.path = 'month'; state.months = [...picked].sort(); state.when = null; state.ranges = []; advance(); }, 'cur-btn cur-primary');
    next.disabled = !picked.length;
    const years = [...new Set([...open].sort().map((m) => m.slice(0, 4)))].map((year) => {
      const block = el('div', 'cur-year');
      const grid = el('div', 'cur-months');
      for (let n = 1; n <= 12; n += 1) {
        const key = `${year}-${String(n).padStart(2, '0')}`;
        const b = button(`${n}월`, () => { toggle(picked, key, b); next.disabled = !picked.length; }, 'cur-month');
        b.setAttribute('aria-label', monthLabel(key));
        b.setAttribute('aria-pressed', String(picked.includes(key)));
        b.disabled = !fits.includes(key);
        grid.append(b);
      }
      block.append(el('h3', '', `${year}년`), grid);
      return block;
    });
    const calendar = el('div', 'cur-years');
    calendar.append(...years);
    show('여행 출발일에 해당하는 월은 언제인가요?',
      el('p', 'cur-note', '출발할 달을 골라 주세요. 여러 달을 고를 수 있습니다.'),
      calendar, nav(button('처음으로', start), next));
  }

  // 질문 모듈. 이름은 question-flow.js 의 QUESTIONS 와 같다. notice: 골랐던 답이 더는 맞지 않아 다시 묻는다
  const ask = {
    decided: askFirst,
    theme: () => pickTheme(state.suggest),
    month: askMonth,
    season: askSeason,
    regions: askRegions,
    nights: askNights,
    brand: summary,
  };

  /** 더는 맞지 않는 답을 비우고, 비운 질문의 이름을 돌려준다 */
  function dropMisfits() {
    const lost = new Set();
    if (!state.when && state.path !== 'month' && state.seasons.length) {
      const seasons = openSeasons().filter((x) => state.seasons.includes(x.key));
      if (seasons.length) { state.months = calendarMonths(); state.ranges = seasons.map((x) => x.range); } else { state.seasons = []; lost.add('season'); }
    }
    const open = core.regionOptions(pickable(), scope(), options.regions).map((r) => r.key);
    const kept = state.regions.filter((k) => open.includes(k));
    if (kept.length !== state.regions.length) lost.add('regions');
    state.regions = kept;
    // 추천 선사의 상품만 보여 준다. 고른 지역에 추천 선사가 가지 않으면 모든 선사에서 찾는다.
    state.pool = core.matching(pickable(), { ...scope(), regions: kept, brands: themeBrands() }).length ? themeBrands() : [];
    if (state.nights !== null && !nightsChoices().some((n) => n.key === state.nights && n.count)) { state.nights = null; lost.add('nights'); }
    return lost;
  }
  const nightsChoices = () => core.nightsOptions(pickable(), { ...scope(), regions: state.regions, pool: state.pool }, options.nights);
  const answers = () => ({ path: state.path, focus: state.asked?.asks.includes('where') && timed() ? 'regions' : null, theme: Boolean(state.theme), time: timed(), regions: state.regions.length > 0, nights: state.nights !== null, brand: Boolean(state.fixedBrands) });

  /** 고를 수 있는 답이 하나뿐인 질문은 묻지 않고 채운다. 채운 것이 있으면 true */
  function fillOnly(lost) {
    const a = answers();
    if (state.editing || (a.path === 'theme' && !a.theme) || (!a.time && !a.theme)) return false; // 갈래가 정해진 뒤에만
    const seasons = openSeasons();
    if (!a.time && state.path !== 'month' && seasons.length === 1 && !lost.has('season')) { state.seasons = [seasons[0].key]; return true; }
    const regions = core.regionOptions(pickable(), { ...scope(), nights: state.nights }, options.regions);
    if (!a.regions && regions.length === 1 && !lost.has('regions')) { state.regions = [regions[0].key]; return true; }
    const nights = nightsChoices().filter((n) => n.count);
    if (!a.nights && nights.length === 1 && !lost.has('nights')) { state.nights = nights[0].key; return true; }
    return false;
  }

  /** 답을 받을 때마다 부른다. 지금까지의 답과 남은 상품에 맞는 다음 질문으로, 모두 정해졌으면 결과(수정 중이면 수정 화면)로 간다. */
  function advance() {
    const lost = dropMisfits();
    while (fillOnly(lost)) for (const k of dropMisfits()) lost.add(k);
    const { regions, nights, pool } = state;
    const next = nextQuestion(answers(), {
      season: SEASONS.map((x) => core.matching(pickable(), { ...themeScope(), regions, nights, brands: pool, ranges: [x.range] }).length),
      regions: core.regionOptions(pickable(), { ...scope(), nights, brands: pool }, options.regions).map((r) => r.count),
      nights: nightsChoices().map((n) => n.count),
    });
    if (state.editing && (!next || next === 'brand')) return edit();
    return next ? ask[next](lost.has(next)) : showThemeResults();
  }

  function showThemeResults() {
    state.editing = false;
    if (state.opening) return showReady();
    const { months, regions, ranges, nights, pool } = state;
    const found = new Set(core.matching(pickable(), { months, regions, ranges, nights, brands: pool }).map((r) => r.brand));
    state.brands = TIERS.flatMap((t) => t.brands).filter((id) => found.has(id));
    show('고객님께 맞는 크루즈 일정입니다', matchNote(),
      ...(pool.length || !state.theme ? [] : [el('p', 'cur-note', '추천 선사에는 이 지역 상품이 없어 다른 선사의 상품을 보여 드립니다.')]),
      row(directSearch(), button('조건 수정하기', edit)),
      ...resultSections(pool));
  }

  // AI 검색에서 조건을 모두 말해 물을 것이 없을 때: 일정을 바로 펼치지 않고 조건부터 확인한다
  function showReady() {
    show('내가 찾는 크루즈 여행은', summaryText(), row(button('결과 보기', showThemeResults, 'cur-btn cur-primary'), button('조건 수정하기', edit)));
  }

  function askSeason(notice) {
    state.bySeason = true;
    const open = openSeasons();
    const cards = el('div', 'cur-seasons');
    cards.append(...SEASONS.map((x) => {
      const b = button('', () => { state.path = state.theme ? 'theme' : 'season'; state.seasons = [x.key]; state.when = null; advance(); }, 'cur-season');
      b.dataset.season = x.key;
      b.setAttribute('aria-pressed', String(state.seasons.includes(x.key)));
      b.disabled = !open.includes(x);
      b.append(el('strong', '', x.name), el('span', '', b.disabled ? '출발 일정 없음' : x.text));
      return b;
    }));
    show('예상 여행 시기는 언제인가요?', ...brandNote(),
      ...(notice ? [el('p', 'cur-error', '선택하셨던 시기에는 맞는 상품이 없어 다시 골라 주세요.')] : []),
      el('p', 'cur-note', '출발일 기준입니다.'),
      cards, nav(state.theme ? button('테마 다시 고르기', () => askTheme()) : button('처음으로', start)));
  }

  // 고른 계절에 출발하는 항차의 운항 지역. 추천 지역을 먼저 보여 준다.
  function askThemeRegions(notice) {
    const { theme } = state;
    const now = { ...scope(), nights: picks().nights };
    const when = whenText(); // 시기보다 지역을 먼저 물을 때는 비어 있다
    const ours = new Map(core.regionOptions(pickable(), { ...now, brands: themeBrands() }, options.regions).map((r) => [r.key, r.count]));
    // 상품이 많은 지역부터(추천 선사 기준, 추천 선사가 가지 않는 지역은 전체 기준). 건수는 화면에 적지 않는다.
    const list = core.regionOptions(pickable(), now, options.regions).map((r) => ({ ...r, count: ours.get(r.key) ?? r.count }))
      .sort((x, y) => y.count - x.count);
    const suits = new Set(core.regionOptions(pickable(), { ...now, brands: themeBrands(), span: theme?.span }, options.regions)
      .map((r) => r.key).filter((k) => theme?.regions?.includes(k)));
    const picked = [...state.regions];
    const next = button('다음', () => { state.regions = picked; advance(); }, 'cur-btn cur-primary');
    next.disabled = !picked.length;
    const group = (kind, title, items, note) => {
      const g = el('section', 'cur-sail-group');
      g.dataset.kind = kind;
      g.append(el('h3', '', title), ...(note ? [el('p', 'cur-sail-note', note)] : []), row(...items.map((r) => {
        const b = button(r.ko, () => { toggle(picked, r.key, b); next.disabled = !picked.length; }, 'cur-chip');
        b.setAttribute('aria-pressed', String(picked.includes(r.key)));
        return b;
      })));
      return g;
    };
    const best = list.filter((r) => suits.has(r.key));
    const rest = list.filter((r) => !suits.has(r.key));
    const area = el('div', 'cur-sail');
    area.append(...(best.length ? [group('best', `${when} 추천 지역`.trim(), best, `${theme.name}에 어울리는 지역입니다.`)] : []),
      ...(rest.length ? [theme?.regions
        ? group('rest', ['그 밖의', when, '운항 지역'].filter(Boolean).join(' '), rest, `테마 추천에는 들지 않지만 ${when ? `${when}에 출발하는 ` : ''}일정이 있는 지역입니다.`)
        : group('rest', `${when} 운항 지역`.trim(), rest)] : []));
    show('여행하기 원하시는 지역은 어디일까요?', ...brandNote(),
      ...(notice ? [el('p', 'cur-error', '선택하셨던 지역에는 맞는 상품이 없어 다시 골라 주세요.')] : []),
      el('p', 'cur-note', `${when ? `${when}에 출발하는 상품의 운항 지역입니다. ` : ''}여러 지역을 고를 수 있습니다.`),
      area, nav(when ? button('이전', () => askSeason(false)) : button('처음으로', start), next));
  }

  function askRegions(notice) {
    if (byTheme()) return askThemeRegions(notice);
    const list = core.regionOptions(pickable(), { ...scope(), nights: picks().nights }, options.regions);
    const next = button('다음', () => advance(), 'cur-btn cur-primary');
    next.disabled = !state.regions.length;
    const chips = list.map((r) => {
      const b = button(r.ko, () => { toggle(state.regions, r.key, b); next.disabled = !state.regions.length; }, 'cur-chip');
      b.setAttribute('aria-pressed', String(state.regions.includes(r.key)));
      return b;
    });
    show(`${whenText()}에는 이런 지역의 상품이 선택 가능합니다`,
      ...(notice ? [el('p', 'cur-error', '선택하셨던 지역이 이 달에는 없어 다시 골라 주세요.')] : []),
      el('p', 'cur-note', '관심 있는 지역을 골라 주세요. 여러 개를 고를 수 있습니다.'),
      row(...chips), nav(button('처음으로', start), next));
  }

  function askNights(notice) {
    const { theme, regions } = state;
    // 테마의 추천 기간·추천 선사에 맞는 상품이 있는 보기에 추천을 붙인다
    const suits = (nights) => Boolean(theme?.span)
      && core.matching(pickable(), { ...scope(), regions, nights, span: theme.span, brands: themeBrands() }).length > 0;
    const chips = nightsChoices().map((n) => {
      const b = button(n.ko, () => { state.nights = n.key; advance(); }, 'cur-chip');
      if (suits(n.key)) b.append(badge());
      b.disabled = !n.count;
      return b;
    });
    show(byTheme() ? '크루즈 일정은 어느 정도를 선호하시나요?' : '크루즈 여행 기간은 얼마나 생각하세요?', ...brandNote(),
      ...(notice ? [el('p', 'cur-error', '선택하셨던 기간에는 상품이 없어 다시 골라 주세요.')] : []),
      row(...chips), nav(button('처음으로', start)));
  }

  const summaryText = () => el('p', 'cur-summary', `${whenText()}에 출발하는 ${regionNames().join(' · ')} 지역의 ${nightsName()} 여행입니다.`);

  function summary() {
    state.editing = false;
    state.brands = [];
    show('내가 찾는 크루즈 여행은', summaryText(),
      row(button('큐레이션 계속하기', tips, 'cur-btn cur-primary'), button('조건 수정하기', edit)));
  }

  function edit() {
    state.editing = true;
    state.brands = [];
    const line = (label, value, ask) => {
      const d = el('div', 'cur-edit');
      d.append(el('strong', '', label), el('span', '', value), button(`${label} 수정`, ask));
      return d;
    };
    show('선택한 조건 수정',
      line(byTheme() ? '여행 시기' : '출발 월', whenText(), byTheme() ? () => askSeason(false) : askMonth),
      line('지역', regionNames().join(', '), () => askRegions(false)),
      line('기간', nightsName(), () => { widenNights(); askNights(false); }),
      row(button('수정 완료', () => { state.editing = false; advance(); }, 'cur-btn cur-primary')));
  }

  function tips() {
    const open = core.brandSummaries(results, state);
    const maxDays = core.maxNights(results, 'sbn') + 1;
    const fill = (t) => t.replaceAll('{maxDays}', String(maxDays));
    const texts = TIERS.map((t) => {
      const sec = el('section', 'cur-tier');
      sec.dataset.tier = t.key;
      sec.dataset.reveal = '';
      const words = (className, text) => { const p = el('p', className, text); p.dataset.words = ''; return p; };
      const more = el('details');
      more.append(el('summary', '', '더 보기'), words('cur-tier-more', fill(t.more)));
      const head = el('div', 'cur-tier-name');
      const en = el('span', 'cur-tier-en', t.en);
      en.lang = 'en';
      head.append(en, el('h3', '', t.name));
      const body = el('div', 'cur-tier-body');
      body.append(words('cur-tier-lead', t.lead), more);
      sec.append(head, body);
      if (!t.brands.some((id) => open[id])) body.append(el('p', 'cur-error', '선택하신 조건에는 상품이 없습니다.'));
      return sec;
    });
    const cards = el('div', 'cur-cards');
    for (const t of TIERS) {
      const card = el('div', 'cur-card');
      card.dataset.tier = t.key;
      card.dataset.reveal = '';
      const { headline, ...facts } = t.card;
      const dl = el('dl');
      Object.entries(facts).forEach(([k, v], i) => {
        const fact = el('div', 'cur-fact');
        fact.style.setProperty('--i', String(i));
        fact.append(el('dt', '', k), el('dd', '', fill(v)));
        dl.append(fact);
      });
      card.append(el('p', 'cur-card-name', t.name), el('p', 'cur-card-head', headline), dl);
      cards.append(card);
    }
    show(TIPS_TITLE, ...texts, cards,
      row(button('선사 선택하기', askBrands, 'cur-btn cur-primary'), button('조건 수정하기', edit)));
    mountReveal(root, doc.defaultView);
  }

  function askBrands() {
    const found = core.brandSummaries(results, state);
    const next = button('결과 보기', showResults, 'cur-btn cur-primary');
    next.disabled = !state.brands.length;
    const groups = TIERS.map((t) => {
      const chips = t.brands.filter((id) => found[id]).map((id) => {
        const s = found[id];
        const b = button('', () => { toggle(state.brands, id, b); next.disabled = !state.brands.length; }, 'cur-brand');
        b.setAttribute('aria-pressed', String(state.brands.includes(id)));
        b.append(el('strong', '', options.brands.find((x) => x.id === id)?.label ?? id),
          el('span', '', s.minPrice === null ? '요금 확인 필요' : `1인 ${formatPrice(s.minPrice, s.currency)}부터`));
        return b;
      });
      if (!chips.length) return null;
      const sec = el('section', 'cur-tier');
      sec.dataset.tier = t.key;
      sec.append(el('h3', '', t.name), row(...chips));
      return sec;
    }).filter(Boolean);
    show('원하시는 선사를 골라 주세요', el('p', 'cur-note', '여러 곳을 고를 수 있습니다. 요금은 2인 1실 기준 1인 요금이며, 선사마다 통화가 달라 숫자만으로 비교할 수 없습니다.'),
      ...groups, row(next, button('이전', tips)));
  }

  function showResults() {
    // 고를 수 있는 선사를 모두 골랐으면 선사를 가리지 않는 것과 같다
    const everyBrand = !state.fixedBrands && Object.keys(core.brandSummaries(results, state)).every((id) => state.brands.includes(id));
    show('고객님께 맞는 크루즈 일정입니다', matchNote(),
      row(button('다른 선사로 찾아볼까요?', () => onSearch({ without: ['brands'] })), button('다른 조건으로 찾아볼까요?', onSearch)), ...resultSections(everyBrand ? [] : state.brands));
  }

  /** 결과 구역들. 조건에 맞는 쇼핑몰 상품을 맨 앞에 둔다. brands: 상품을 거를 선사(가리지 않으면 빈 배열) */
  function resultSections(brands) {
    const { asked, months, ranges, regions, nights } = state;
    const l = asked?.labels ?? {};
    const packs = matchPackages(shop, {
      months, ranges, regions, brands, nights, embarks: asked?.embark?.length ? conditions().embarks.map((e) => e.split(/[,(]/)[0].trim()) : [],
      places: asked?.places ?? [], anyPlace: asked?.anyPlace, unknown: Boolean(l.ships || l.price || l.discount),
    }, koreaToday(now), core);
    if (!packs.length) return brandSections();
    const { section, fit } = packageSection(packs, doc);
    queueMicrotask(fit); // 화면에 붙은 뒤에 칸 수를 잰다
    return [section, ...brandSections()];
  }

  function brandSections() {
    const list = core.matching(results, state);
    return state.brands.map((id) => {
      const sec = el('section', 'brand');
      const body = el('div', 'brand-body');
      appendPaged(body, list.filter((r) => r.brand === id), (r) => renderCard(r, doc, { loadItinerary }), { doc });
      sec.append(el('h2', '', options.brands.find((x) => x.id === id)?.label ?? id), body);
      return sec;
    });
  }

  /** 말한 박수(예: 7박)로 좁혀 둔 것을 풀어 다른 기간도 고를 수 있게 한다 */
  function widenNights() {
    if (narrow) results = narrow(all, { nights: null });
  }

  /** 선사가 정해진 테마(디즈니)는 그 선사의 일정으로만 묻는다. 말한 조건에 그 선사가 없으면 그대로 둔다. */
  function fixThemeBrand() {
    const { theme, asked } = state;
    if (!theme?.brand || state.fixedBrands) return;
    const filter = narrow ?? ((list) => list);
    const own = (list, over) => filter(list, { brands: [theme.brand], ...over }).filter((r) => r.brand === theme.brand);
    const months = asked?.months.length ? asked.months : calendarMonths();
    if (!core.matching(own(all), { months, ranges: asked?.ranges ?? [], regions: state.regions }).length) return;
    narrow = own;
    results = own(all);
    state.fixedBrands = [theme.brand];
    state.themeFixed = true;
  }

  /**
   * AI 검색에서 읽은 조건을 답으로 넣고, 아직 말하지 않은 첫 질문으로 간다.
   * @param {object} q src/ai-search.js 의 조건
   * @param {(list:object[], over?:object) => object[]} filter 시기·지역을 뺀 나머지 조건으로 거르는 함수
   * @returns {'question'|'ready'} ready: 조건을 모두 말해 물을 것이 없다
   */
  function resume(q, filter) {
    state = blank();
    state.asked = q;
    narrow = filter;
    results = narrow(all);
    state.theme = THEMES.find((t) => t.key === q.theme) ?? null;
    state.regions = [...q.regions];
    state.fixedBrands = q.brands.length && !q.soft.includes('brands') ? q.brands : null;
    if (q.nights && !q.soft.includes('nights')) {
      state.nights = options.nights.find((n) => core.bucketHolds(n.key, q.nights))?.key ?? null;
    }
    const seasons = SEASONS.filter((x) => q.ranges.some((r) => r.join() === x.range.join()));
    if (!q.months.length && seasons.length && seasons.length === q.ranges.length) state.seasons = seasons.map((x) => x.key);
    else if (q.months.length || q.ranges.length) {
      state.when = { label: q.labels.time };
      state.months = q.months.length ? [...q.months] : calendarMonths();
      state.ranges = [...q.ranges];
    }
    fixThemeBrand();
    state.opening = true;
    state.suggest = q.maybe;
    if (q.maybe.length) state.path = 'theme';
    else if (!timed() && !state.theme && q.asks.includes('when')) state.path = 'season';
    advance();
    state.opening = false;
    return state.nights && root.querySelector('.cur-summary') ? 'ready' : 'question';
  }

  /** 지금까지 말하거나 고른 조건을 조건 검색 화면의 항목으로 바꾼다. left: 그 화면에 없어 넘기지 못한 조건의 이름 */
  function conditions(without = []) {
    const { theme, asked, seasons } = state;
    const ranges = seasons.length ? SEASONS.filter((x) => seasons.includes(x.key)).map((x) => x.range) : state.ranges;
    const known = state.months.length ? state.months : calendarMonths();
    const touches = (m) => ranges.some((r) => Array.from({ length: 31 }, (_, i) => `${m}-${String(i + 1).padStart(2, '0')}`).some((d) => core.inRange(d, r)));
    const months = ranges.length ? known.filter(touches) : state.months;
    const brands = state.brands.length ? state.brands
      : themeBrands().filter((id) => (state.fixedBrands || !theme?.without?.includes(id)) && options.brands.some((b) => b.id === id));
    const labels = asked?.labels ?? {};
    return {
      months: months.length === calendarMonths().length ? [] : [...months],
      regions: [...state.regions],
      nights: state.nights,
      brands: theme?.brand && !state.fixedBrands ? [theme.brand] : [...brands],
      ships: asked?.ships ?? [],
      embarks: asked?.embark.length ? [...new Set(results.map((r) => r.embark))] : [],
      left: [labels.price, labels.discount, labels.places].filter(Boolean),
      ...Object.fromEntries(without.map((k) => [k, []])),
    };
  }

  restart();
  return { restart, load: loadAll, resume, conditions };
}
