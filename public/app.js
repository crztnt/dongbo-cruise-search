import { appendPaged } from './paging.js';
import { orderSections } from './section-order.js';
import { renderCard, renderStatus, formatStamp } from './render.js';
import { mergeResults, filterResults, itineraryFits } from './src/snapshot.js';
import { linkFor } from './src/adapters/linkout.js';
import { monthWindow, groupByYear, monthSummary } from './months.js';
import { groupEmbarks } from './src/embark-regions.js';
import { embarkCity, embarkCitiesInRegion, shipsForSelection } from './src/snapshot.js';
import { MSC, groupBrandsByTier } from './brand-tiers.js';
import { PACKAGE_GROUP, koreaToday, matchPackages, packagePorts, packageChoice, packagesFor, packageSection } from './packages.js';
import { selectionSummary, matchText } from './summary.js';
import { enhanceSelect } from './dropdown.js';
import { regionsForBrands } from './brand-options.js';
import { dropHidden } from './hidden-sailings.js';
import { KOREA, koreaEmbarks, tagKorea, withKorea } from './korea.js';
import { mountCuration } from './curation.js';
import { mountScenery } from './curation-scenery.js';
import { mountMotion } from './curation-motion.js';
import { mountHover } from './curation-hover.js';
import * as curationCore from './src/curation.js';
import * as aiCore from './src/ai-search.js';
import { mountAiSearch } from './ai-panel.js';

const $ = (sel) => document.querySelector(sel);
let options = null;
const cache = new Map();
let manifest = null;
let searched = false;
let runId = 0;
let curation = null;
const packages = packageChoice($('#search-form'));

// 질문 화면은 검색 전의 빈 결과 자리에만 보인다.
function showCuration(on) {
  $('#curation').hidden = !on;
  $('.layout').classList.toggle('curating', on);
}

const getJson = async (name) => {
  if (!cache.has(name)) cache.set(name, fetch(`data/${name}.json`).then((r) => { if (!r.ok) throw new Error(name); return r.json(); }).then(dropHidden).then(tagKorea));
  return cache.get(name);
};

// 일정표·지도는 카드를 펼칠 때 선사별 파일을 한 번만 받아 쓴다. 실패하면 다음에 다시 시도한다.
const itineraryFiles = new Map();
async function loadItinerary(r) {
  const key = `itineraries/${r.brand}`;
  if (!itineraryFiles.has(key)) {
    itineraryFiles.set(key, getJson(key).catch((e) => { itineraryFiles.delete(key); cache.delete(key); throw e; }));
  }
  const file = await itineraryFiles.get(key);
  const it = file.items?.[r.id];
  return it && itineraryFits(it, r) ? it : null;
}

function chip(name, value, labelText, checked) {
  const label = document.createElement('label');
  label.className = 'chip';
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.name = name;
  input.value = value;
  input.checked = checked;
  const span = document.createElement('span');
  span.textContent = labelText;
  label.append(input, span);
  return label;
}

let years = [];
let shownYear = 0;

function buildMonths() {
  const box = $('#months');
  years = groupByYear(monthWindow(new Date()));
  for (const y of years) {
    const group = document.createElement('div');
    group.className = 'month-year';
    const title = document.createElement('div');
    title.className = 'month-year-title';
    title.textContent = `${y.year}년`;
    const grid = document.createElement('div');
    grid.className = 'month-grid';
    for (const [i, m] of y.slots.entries()) {
      if (m) { grid.appendChild(chip('months', m.value, `${m.month}월`, false)); continue; }
      const empty = document.createElement('span');
      empty.className = 'chip-empty';
      empty.setAttribute('aria-hidden', 'true');
      grid.appendChild(empty);
    }
    group.append(title, grid);
    box.appendChild(group);
  }
  showYear(startYearIndex());
}

// 첫 해에 남은 달이 3개 이하면 처음에는 다음 해부터 보여 준다(◀ 로 돌아갈 수 있다).
const startYearIndex = () => (years.length > 1 && years[0].slots.filter(Boolean).length <= 3 ? 1 : 0);

// 좁은 화면에서는 한 해씩 보여 준다(넓은 화면에서는 CSS 가 모두 펼친다).
function showYear(i) {
  shownYear = Math.max(0, Math.min(years.length - 1, i));
  [...$('#months').children].forEach((g, k) => g.classList.toggle('current', k === shownYear));
  $('#year-label').textContent = `${years[shownYear].year}년`;
  $('#year-prev').disabled = shownYear === 0;
  $('#year-next').disabled = shownYear === years.length - 1;
}

const refreshMonthSummary = () => { $('#month-summary').textContent = monthSummary(checked('months')); };

function setMonthPanel(open) {
  $('#month-panel').classList.toggle('open', open);
  $('#month-trigger').setAttribute('aria-expanded', String(open));
  if (open) {
    const first = checked('months').sort()[0];
    if (first) showYear(years.findIndex((y) => String(y.year) === first.slice(0, 4)));
  }
}

function fillSelect(select, items, valueKey, labelKey) {
  for (const it of items) {
    const o = document.createElement('option');
    o.value = it[valueKey];
    o.textContent = it[labelKey];
    select.appendChild(o);
  }
}

// 조건 메뉴의 선사: 일정을 모으는 선사와, 패키지만 있는 MSC
const menuBrands = () => [...options.brands, MSC];
const sailingIds = () => checked('brands').filter((id) => id !== MSC.id);
const checked = (name) => [...document.querySelectorAll(`input[name="${name}"]:checked`)].map((i) => i.value);

// 선박 목록: 선택한 선사의 선박 중, 지역·출발지를 골랐다면 그 조건의 항차를 실제로 운항하는 선박만 보여 준다.
let shipSeq = 0;
async function refreshShips() {
  const seq = ++shipSeq;
  const select = $('#ship');
  const ids = checked('brands');
  let allowed = null;
  const region = $('#region').value;
  const embarks = checked('embark');
  const months = checked('months');
  const nights = $('#nights').value;
  if (region || embarks.length || months.length || nights) {
    try {
      allowed = shipsForSelection(await Promise.all(sailingIds().map((id) => getJson(id))), { region, embarks, months, nights });
    } catch { /* 데이터를 못 받으면 선사 기준 전체 목록을 보여 준다 */ }
  }
  if (seq !== shipSeq) return; // 그 사이 조건이 또 바뀌었으면 최신 요청만 반영한다
  const prev = select.value;
  select.replaceChildren(select.options[0]); // 전체만 남기고 option·optgroup 모두 비운다
  for (const b of options.brands.filter((x) => ids.includes(x.id))) {
    const ships = b.ships.filter((s) => !allowed || allowed.has(s.name));
    if (!ships.length) continue;
    const group = document.createElement('optgroup');
    group.label = b.label;
    for (const s of ships) {
      const o = document.createElement('option');
      o.value = s.name;
      o.textContent = s.ko;
      group.appendChild(o);
    }
    select.appendChild(group);
  }
  select.value = [...select.options].some((o) => o.value === prev) ? prev : '';
}

// 출발지 목록: 선택한 선사들의 출발지를 합쳐 대륙·구역별로 묶어 보여 준다.
// 출발지 목록: 선택한 선사의 출발지 중, 지역을 골랐다면 그 지역에 운항하는 항차의 출발지만 보여 준다.
let embarkSeq = 0;
let embarkReady = Promise.resolve();
// 지역 목록: 선택한 선사가 실제로 운항하는 지역만 보여 준다(고른 지역이 사라지면 '전체'로).
function refreshRegions() {
  const select = $('#region');
  const prev = select.value;
  select.replaceChildren(select.options[0]);
  fillSelect(select, withKorea(regionsForBrands(options.regions, menuBrands(), checked('brands')), menuBrands(), checked('brands')), 'key', 'ko');
  select.value = [...select.options].some((o) => o.value === prev) ? prev : '';
}

async function refreshEmbarks() {
  const seq = ++embarkSeq;
  const ids = checked('brands');
  let ports = new Set(menuBrands().filter((b) => ids.includes(b.id)).flatMap((b) => b.embarks ?? []));
  const region = $('#region').value;
  if (region) {
    try {
      const lists = await Promise.all(sailingIds().map((id) => getJson(id)));
      ports = new Set(embarkCitiesInRegion(lists, region));
    } catch { /* 데이터를 못 받으면 지역 제한 없이 전체 목록을 보여 준다 */ }
  }
  // 쇼핑몰 상품의 출발지(인천 등)도 고를 수 있게 한다
  const shop = matchPackages(await loadPackages(), { regions: region ? [region] : [], brands: ids.length < menuBrands().length ? ids : [] }, koreaToday(), curationCore);
  if (ids.length) for (const p of shop.flatMap(packagePorts)) ports.add(p);
  if (seq !== embarkSeq) return; // 그 사이 조건이 또 바뀌었으면 최신 요청만 반영한다
  const keep = new Set(checked('embark')); // 아직 목록에 있는 선택은 유지, 없어진 도시는 해제
  const box = $('#embarks');
  box.replaceChildren();
  for (const g of region === KOREA.key ? koreaEmbarks(ports) : groupEmbarks([...ports])) {
    const title = document.createElement('div');
    title.className = 'embark-group-title';
    title.textContent = g.label;
    const chips = document.createElement('div');
    chips.className = 'chips';
    for (const p of g.cities) chips.appendChild(chip('embark', p, p, keep.has(p)));
    box.append(title, chips);
  }
  refreshEmbarkSummary();
  await refreshShips(); // 지역·출발지가 확정된 뒤 선박 목록을 맞춘다
}

function refreshEmbarkSummary() {
  $('#embark-summary').textContent = selectionSummary(checked('embark'));
}

function setEmbarkPanel(open) {
  $('#embark-panel').hidden = !open;
  $('#embark-trigger').setAttribute('aria-expanded', String(open));
}

/** 크루즈 패키지·선사 카테고리의 한 줄: 왼쪽은 이름, 오른쪽은 고르는 버튼들. */
function tierRow({ key, label }, buttons) {
  const row = document.createElement('div');
  row.className = 'tier';
  row.dataset.tier = key;
  const title = document.createElement('div');
  title.className = 'tier-title';
  title.textContent = label;
  const chips = document.createElement('div');
  chips.className = 'chips';
  chips.append(...buttons);
  row.append(title, chips);
  return row;
}

/** 쇼핑몰 상품 자료. 받지 못해도 항차 검색은 그대로 되도록 null 을 준다. */
const loadPackages = () => getJson('packages').catch(() => { cache.delete('packages'); return null; });

/** 추천 패키지를 고르면 항차 대신 쇼핑몰에 올라 있는 그 지역의 상품을 보여 준다. 한 번에 하나만 고를 수 있다. */
async function showPackages(input) {
  packages.enter(input);
  const { id, label } = PACKAGE_GROUP.items.find((p) => p.id === input.value);
  const myRun = ++runId;
  searched = true; // 이제부터 다른 조건을 바꾸면 바로 항차 검색으로 돌아간다
  showCuration(false);
  showMessage('');
  $('#submit').disabled = false;
  $('#result-bar').hidden = false;
  $('#results').replaceChildren();
  $('#result-count').textContent = '상품을 찾고 있습니다.';
  $('#result-terms').textContent = '';
  const data = await loadPackages();
  if (myRun !== runId) return;
  const list = packagesFor(data, id, koreaToday());
  $('#result-count').textContent = data ? `${label} 추천 패키지 ${list.length}개` : '상품을 불러오지 못했습니다. 잠시 후 다시 눌러 주세요.';
  $('#result-terms').textContent = list.length ? '상품을 누르면 동보항공 크루즈 상품 페이지가 새 창으로 열립니다. 요금과 포함 내역은 상품 페이지에서 확인해 주세요.'
    : data ? '지금 판매 중인 상품이 없습니다. 02-3788-0290 으로 문의해 주세요.' : '';
  if (list.length) $('#results').append(packageSection(list, document, `${PACKAGE_GROUP.label} · ${label}`).section);
  // 좁은 화면에서는 결과가 조건 메뉴 아래에 있어 그 자리로 내려간다
  if ($('.content').getBoundingClientRect().top >= $('.sidebar').getBoundingClientRect().bottom) scrollToResults();
}

/** 패키지를 보다가 다른 조건을 건드리면 항차 검색으로 돌아간다. */
function leavePackages(options) {
  if (packages.leave(options)) { refreshRegions(); embarkReady = refreshEmbarks(); }
}

async function init() {
  [options, manifest] = await Promise.all([getJson('options'), getJson('manifest')]);
  buildMonths();
  const stamp = $('#updated');
  if (stamp && manifest.generatedAt) stamp.textContent = `일정 데이터 갱신: ${formatStamp(manifest.generatedAt)} (UTC) · 매일 자동 갱신`;
  fillSelect($('#nights'), options.nights, 'key', 'ko');
  enhanceSelect($('#region')); enhanceSelect($('#nights')); enhanceSelect($('#ship')); // 모양 있는 드롭다운으로 교체(값은 원래 select 가 가진다)
  for (const g of groupBrandsByTier(menuBrands())) $('#brands').appendChild(tierRow(g, g.brands.map((b) => chip('brands', b.id, b.label, true))));
  $('#packages').appendChild(tierRow(PACKAGE_GROUP, PACKAGE_GROUP.items.map((p) => chip('package', p.id, p.label, false))));
  $('#brands').addEventListener('change', () => {
    refreshRegions();
    embarkReady = refreshEmbarks();
  });
  $('#region').addEventListener('change', () => { embarkReady = refreshEmbarks(); });
  $('#nights').addEventListener('change', () => { embarkReady = refreshShips(); });
  $('#embarks').addEventListener('change', () => { refreshEmbarkSummary(); embarkReady = refreshShips(); });
  $('#embark-trigger').addEventListener('click', () => setEmbarkPanel($('#embark-panel').hidden));
  $('#embark-done').addEventListener('click', () => setEmbarkPanel(false));
  $('#embark-clear').addEventListener('click', () => {
    for (const c of document.querySelectorAll('input[name="embark"]')) c.checked = false;
    refreshEmbarkSummary();
    embarkReady = refreshShips();
    $('#search-form').dispatchEvent(new Event('change')); // 검색 결과가 있으면 바로 다시 보여 준다
  });
  $('#months').addEventListener('change', () => { refreshMonthSummary(); embarkReady = refreshShips(); });
  $('#month-trigger').addEventListener('click', () => setMonthPanel($('#month-trigger').getAttribute('aria-expanded') !== 'true'));
  $('#month-done').addEventListener('click', () => setMonthPanel(false));
  $('#year-prev').addEventListener('click', () => showYear(shownYear - 1));
  $('#year-next').addEventListener('click', () => showYear(shownYear + 1));
  refreshRegions();
  embarkReady = refreshEmbarks();
  mountScenery($('.cur-scene'), $('#curation'));
  mountMotion($('#curation'), $('#curation-body'));
  mountHover($('#curation'));
  let ai = null;
  curation = mountCuration($('#curation-body'), {
    onStep: () => ai?.stepped(),
    onHome: () => { showHome(true); scrollToTop(); },
    core: curationCore, options, months: manifest.months, loadItinerary, loadPackages, loadBrand: getJson, onSearch: openSearch,
  });
  showCuration(true);
  ai = mountAiSearch({
    form: $('#ai-form'), input: $('#ai-input'), answer: $('#ai-answer'), core: aiCore, regionOptions: curationCore.regionOptions,
    options, months: manifest.months, curation, loadIndex: () => getJson('search-index'),
    onOpen: () => { runId += 1; resetAll(); showCuration(true); showHome(false); },
  });
  // 예약 화면에서 적은 질문을 이어받는다
  const asked = location.hash.match(/^#ask=(.+)/);
  if (asked) {
    history.replaceState(null, '', location.pathname + location.search);
    try { ai.ask(decodeURIComponent(asked[1])); } catch { /* 잘못된 주소는 무시한다 */ }
  }
  $('#direct-search').addEventListener('click', openSearch);
  const form = $('#search-form');
  // 다른 칸들이 고른 선사를 읽기 전에 먼저 선사를 되살린다(capture)
  form.addEventListener('change', (e) => {
    if (e.target.name === 'package' && e.target.checked) return;
    leavePackages({ keepBrands: e.target.name === 'brands' });
  }, true);
  const run = () => startSearch(new FormData(form)).catch(() => showMessage('검색 중 문제가 생겼습니다. 새로고침 후 다시 시도해 주세요.'));
  form.addEventListener('submit', () => leavePackages());
  form.addEventListener('submit', (e) => { e.preventDefault(); run().then(scrollToResults); });
  // 검색 결과가 한 번 표시된 뒤에는 조건을 바꾸는 즉시 결과를 다시 보여 준다(검색 버튼 불필요).
  form.addEventListener('change', (e) => {
    if (e.target.name === 'package' && e.target.checked) { showPackages(e.target); return; }
    if (searched) embarkReady.then(run);
  }); // 출발지 목록이 갱신된 뒤에 검색한다
  $('#reset')?.addEventListener('click', resetAll);
}

/** 첫 화면에는 AI 질문 창만 둔다. 질문을 보내거나 조건 검색으로 가면 같은 창이 맨 위로 올라간다. */
function showHome(on) {
  $('#curation').classList.toggle('home', on);
  $(on ? '#ai-home' : '#ai-top').append($('#ai-form'));
  if (on) $('#ai-input').value = '';
}

/** 질문 화면을 닫고 조건 검색 화면을 연다. */
async function openSearch({ without } = {}) {
  const c = curation.conditions(without);
  resetAll();
  showHome(false);
  showCuration(false);
  scrollToTop();
  const known = c.months.length || c.regions.length || c.nights || c.brands.length || c.ships.length || c.embarks.length;
  if (!known) { showMessage(`${c.left.length ? `${c.left.join(', ')} 조건은 이 화면에서 고를 수 없습니다. 다른 ` : ''}조건을 고르고 검색을 눌러 주세요.`); return; }
  // 질문에서 말한 조건을 채우고 결과를 바로 보여 준다. 고객은 바꾸고 싶은 것만 바꾸면 된다.
  await fillForm(c);
  await startSearch(new FormData($('#search-form')));
  const left = [...c.left, ...(c.regions.length > 1 ? ['여러 지역(이 화면에서는 한 곳만 고를 수 있습니다)'] : [])];
  showMessage(`지금까지 고르신 조건을 넣어 두었습니다. 바꾼 뒤 검색을 눌러 주세요.${left.length ? ` 넣지 못한 조건: ${left.join(', ')}` : ''}`);
}

/** 큐레이션에서 넘어온 조건을 검색 메뉴에 채운다. 목록이 서로 영향을 주므로 선사 → 지역 → 출발지 → 선박 순서를 지킨다. */
async function fillForm(c) {
  const tick = (name, values) => { for (const i of document.querySelectorAll(`input[name="${name}"]`)) i.checked = values.includes(i.value); };
  if (c.brands.length) tick('brands', c.brands);
  refreshRegions();
  if (c.regions.length === 1) [$('#region').value] = c.regions;
  tick('months', c.months);
  refreshMonthSummary();
  $('#nights').value = c.nights ?? '';
  embarkReady = refreshEmbarks();
  await embarkReady;
  if (c.embarks.length) {
    tick('embark', c.embarks.map(embarkCity));
    refreshEmbarkSummary();
    embarkReady = refreshShips();
    await embarkReady;
  }
  if (c.ships.length === 1) $('#ship').value = [...$('#ship').options].find((o) => o.textContent === c.ships[0])?.value ?? '';
}

/** 검색 결과가 바로 보이도록 맨 위로 올린다. 아임웹 iframe 안에서는 바깥 페이지도 함께 올라가게 한다. */
function scrollToTop() {
  window.scrollTo({ top: 0 });
  // 맨 위 검색창을 가운데에 맞추면 바깥 페이지가 끝까지 올라가고, 아임웹의 고정 메뉴에 가리지 않는다
  $('#ai-form').scrollIntoView({ block: 'center' });
}

/** 검색을 누른 뒤 결과가 보이게 한다. 좁은 화면에서는 결과가 조건 메뉴 아래에 있어 그 자리로 내려간다. */
async function scrollToResults() {
  if ($('.content').getBoundingClientRect().top < $('.sidebar').getBoundingClientRect().bottom) { scrollToTop(); return; }
  // 아임웹이 iframe 높이를 결과 길이만큼 늘릴 때까지 기다린다(그 전에는 내려갈 자리가 없다)
  for (let i = 0; i < 30 && document.body.classList.contains('embed') && innerHeight < document.body.getBoundingClientRect().height - 1; i += 1) await new Promise((r) => setTimeout(r, 50));
  $('#result-bar .cur-anchor').scrollIntoView({ block: 'start' });
}

/** 조건을 처음 상태로 되돌리고 결과 화면을 비운다. */
function resetAll() {
  runId += 1; // 진행 중이던 검색 결과가 뒤늦게 붙지 않게 한다
  searched = false;
  packages.leave();
  $('#search-form').reset();
  for (const c of document.querySelectorAll('input[name="months"]')) c.checked = false;
  for (const c of document.querySelectorAll('input[name="brands"]')) c.checked = true;
  refreshRegions();
  setEmbarkPanel(false);
  embarkReady = refreshEmbarks();
  refreshMonthSummary();
  showYear(startYearIndex());
  setMonthPanel(false);
  $('#results').replaceChildren();
  const bar = $('#result-bar'); if (bar) bar.hidden = true;
  $('#submit').disabled = false;
  showMessage('');
  window.scrollTo({ top: 0 });
}

function showMessage(text) {
  const m = $('#message');
  m.textContent = text;
  m.hidden = !text;
}

/** 수집된 데이터에서 조건에 맞는 일정을 걸러 선사별로 보여 준다. */
export async function startSearch(formData) {
  const brands = checked('brands');
  if (!brands.length) { showMessage('선사를 하나 이상 선택해 주세요.'); return; }
  showMessage('');
  searched = true;
  showCuration(false);
  const bar = $('#result-bar'); if (bar) bar.hidden = false;
  const myRun = ++runId;

  const months = checked('months');
  const query = { months, region: formData.get('region') || null, nights: formData.get('nights') || null, ship: formData.get('ship') || null, embark: formData.getAll('embark'), brands };
  const results = $('#results');
  results.replaceChildren();
  $('#result-count').textContent = '일정을 찾고 있습니다.';
  $('#result-terms').textContent = '';
  const terms = queryTerms(query);
  let total = 0;
  const submit = $('#submit');
  submit.disabled = true;

  // 조건에 맞는 쇼핑몰 상품을 맨 앞에 보여 준다. 모든 선사를 고른 것은 선사를 가리지 않는 것과 같다.
  const packs = matchPackages(await loadPackages(), {
    months, regions: query.region ? [query.region] : [], brands: brands.length < menuBrands().length ? brands : [], nights: query.nights, embarks: query.embark, unknown: Boolean(query.ship),
  }, koreaToday(), curationCore);
  if (myRun !== runId) return;
  if (packs.length) {
    const { section, fit } = packageSection(packs);
    results.append(section);
    fit();
  }

  const live = options.brands.filter((b) => brands.includes(b.id));
  for (const b of live) {
    const section = document.createElement('section');
    section.className = 'brand';
    const h = document.createElement('h2');
    h.textContent = b.label;
    const body = document.createElement('div');
    body.className = 'brand-body';
    section.append(h, body);
    if (myRun !== runId) return;
    results.appendChild(section);

    try {
      const frag = renderBrand(b, await getJson(b.id), query);
      if (myRun !== runId) return;
      total += frag.count ?? 0;
      body.appendChild(frag);
      if (!body.querySelector('.card')) section.dataset.empty = '1'; // 결과가 없는 선사는 아래로
    } catch {
      if (myRun !== runId) return;
      body.appendChild(renderStatus({ brand: b.id, status: 'error', link: linkFor(b.id, query) }));
      section.dataset.empty = '1';
    }
    orderSections(results);
  }
  if (myRun !== runId) return;
  submit.disabled = false;
  $('#result-count').textContent = [total ? `검색 결과 ${total.toLocaleString('ko-KR')}건` : '', packs.length ? `추천 패키지 ${packs.length}개` : ''].filter(Boolean).join(' · ') || '검색 결과 없음';
  $('#result-terms').textContent = matchText(terms, total + packs.length > 0) || '조건을 고르지 않아 모든 일정을 보여 드립니다.';
}

/** 고른 조건의 이름. 고르지 않은 항목과 모든 선사를 고른 경우는 적지 않는다. */
function queryTerms(q) {
  const picked = (id) => ($(id).value ? $(id).selectedOptions[0].textContent : '');
  return [
    q.months.length ? monthSummary(q.months) : '', picked('#region'), q.embark.length ? `${selectionSummary(q.embark)} 출발` : '', picked('#nights'), picked('#ship'),
    q.brands.length < menuBrands().length ? menuBrands().filter((b) => q.brands.includes(b.id)).map((b) => b.label).join(', ') : '',
  ];
}

function renderBrand(brand, data, query) {
  const frag = document.createDocumentFragment();
  const wanted = query.months.length ? query.months : Object.keys(data.months);
  const entries = wanted.map((m) => data.months[m]).filter(Boolean);
  const usable = entries.filter((e) => e.results.length || e.ok);
  const link = linkFor(brand.id, query);
  if (!usable.length) { frag.appendChild(renderStatus({ brand: brand.id, status: 'error', link })); return frag; }

  const list = filterResults(mergeResults(usable.flatMap((e) => e.results)), query);
  frag.count = list.length;
  if (!list.length) frag.appendChild(renderStatus({ brand: brand.id, status: 'empty' }));
  appendPaged(frag, list, (r) => renderCard(r, document, { loadItinerary }));

  const stale = entries.some((e) => !e.ok);
  const truncated = entries.some((e) => e.truncated);
  if (stale || truncated) frag.appendChild(renderStatus({ brand: brand.id, status: 'partial', link }));
  return frag;
}

init().catch(() => showMessage('페이지를 불러오지 못했습니다. 새로고침해 주세요.'));
