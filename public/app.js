import { renderCard, renderStatus } from './render.js';
import { mergeResults, filterResults } from './src/snapshot.js';
import { linkFor } from './src/adapters/linkout.js';

const $ = (sel) => document.querySelector(sel);
let options = null;
const cache = new Map();
let manifest = null;
let searched = false;
let runId = 0;

const getJson = async (name) => {
  if (!cache.has(name)) cache.set(name, fetch(`data/${name}.json`).then((r) => { if (!r.ok) throw new Error(name); return r.json(); }));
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
  return file.items?.[r.id] ?? null;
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

function buildMonths() {
  const now = new Date();
  let y = now.getFullYear();
  let m = now.getMonth() + 1;
  const box = $('#months');
  for (let i = 0; i < 24; i++) {
    const value = `${y}-${String(m).padStart(2, '0')}`;
    box.appendChild(chip('months', value, `${y}년 ${m}월`, false));
    m += 1;
    if (m > 12) { m = 1; y += 1; }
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

const checked = (name) => [...document.querySelectorAll(`input[name="${name}"]:checked`)].map((i) => i.value);

function refreshShips() {
  const select = $('#ship');
  const prev = select.value;
  select.length = 1;
  const ids = checked('brands');
  for (const b of options.brands.filter((x) => ids.includes(x.id))) {
    const group = document.createElement('optgroup');
    group.label = b.label;
    for (const s of b.ships) {
      const o = document.createElement('option');
      o.value = s.name;
      o.textContent = s.ko;
      group.appendChild(o);
    }
    select.appendChild(group);
  }
  select.value = [...select.options].some((o) => o.value === prev) ? prev : '';
}

// 출발지 목록: 선택한 선사들의 출발지를 합쳐 한글 먼저, 영어 나중 순으로 보여 준다.
function refreshEmbarks() {
  const select = $('#embark');
  const prev = select.value;
  select.length = 1;
  const ids = checked('brands');
  const ports = new Set(options.brands.filter((b) => ids.includes(b.id)).flatMap((b) => b.embarks ?? []));
  for (const p of [...ports].sort((x, y) => x.localeCompare(y, 'ko'))) {
    const o = document.createElement('option');
    o.value = p;
    o.textContent = p;
    select.appendChild(o);
  }
  select.value = [...select.options].some((o) => o.value === prev) ? prev : '';
}

async function init() {
  [options, manifest] = await Promise.all([getJson('options'), getJson('manifest')]);
  buildMonths();
  const stamp = $('#updated');
  if (stamp && manifest.generatedAt) stamp.textContent = `일정 데이터 갱신: ${manifest.generatedAt.replace('T', ' ').slice(0, 16)} (UTC) · 매일 자동 갱신`;
  fillSelect($('#region'), options.regions, 'key', 'ko');
  fillSelect($('#nights'), options.nights, 'key', 'ko');
  for (const b of options.brands) $('#brands').appendChild(chip('brands', b.id, b.label, true));
  $('#brands').addEventListener('change', () => { refreshShips(); refreshEmbarks(); });
  refreshShips();
  refreshEmbarks();
  const form = $('#search-form');
  const run = () => startSearch(new FormData(form)).catch(() => showMessage('검색 중 문제가 생겼습니다. 새로고침 후 다시 시도해 주세요.'));
  form.addEventListener('submit', (e) => { e.preventDefault(); run(); });
  // 검색 결과가 한 번 표시된 뒤에는 조건을 바꾸는 즉시 결과를 다시 보여 준다(검색 버튼 불필요).
  form.addEventListener('change', () => { if (searched) run(); });
  $('#reset')?.addEventListener('click', resetAll);
}

/** 조건을 처음 상태로 되돌리고 결과 화면을 비운다. */
function resetAll() {
  runId += 1; // 진행 중이던 검색 결과가 뒤늦게 붙지 않게 한다
  searched = false;
  $('#search-form').reset();
  for (const c of document.querySelectorAll('input[name="months"]')) c.checked = false;
  for (const c of document.querySelectorAll('input[name="brands"]')) c.checked = true;
  refreshShips();
  refreshEmbarks();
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
  const bar = $('#result-bar'); if (bar) bar.hidden = false;
  const myRun = ++runId;

  const months = checked('months');
  const query = { months, region: formData.get('region') || null, nights: formData.get('nights') || null, ship: formData.get('ship') || null, embark: formData.get('embark') || null, brands };
  const results = $('#results');
  results.replaceChildren();
  const submit = $('#submit');
  submit.disabled = true;

  const live = options.brands.filter((b) => brands.includes(b.id));
  for (const b of [...live, ...options.linkout]) {
    const section = document.createElement('section');
    section.className = 'brand';
    const h = document.createElement('h2');
    h.textContent = b.label;
    const body = document.createElement('div');
    body.className = 'brand-body';
    section.append(h, body);
    if (myRun !== runId) return;
    results.appendChild(section);

    const isLink = options.linkout.some((l) => l.id === b.id);
    if (isLink) { body.appendChild(renderStatus({ brand: b.id, status: 'linkout', link: linkFor(b.id, query) })); continue; }
    try {
      const frag = renderBrand(b, await getJson(b.id), query);
      if (myRun !== runId) return;
      body.appendChild(frag);
    } catch {
      if (myRun !== runId) return;
      body.appendChild(renderStatus({ brand: b.id, status: 'error', link: linkFor(b.id, query) }));
    }
  }
  if (myRun === runId) submit.disabled = false;
}

function renderBrand(brand, data, query) {
  const frag = document.createDocumentFragment();
  const wanted = query.months.length ? query.months : Object.keys(data.months);
  const entries = wanted.map((m) => data.months[m]).filter(Boolean);
  const usable = entries.filter((e) => e.results.length || e.ok);
  const link = linkFor(brand.id, query);
  if (!usable.length) { frag.appendChild(renderStatus({ brand: brand.id, status: 'error', link })); return frag; }

  const list = filterResults(mergeResults(usable.flatMap((e) => e.results)), query);
  if (!list.length) frag.appendChild(renderStatus({ brand: brand.id, status: 'empty' }));
  for (const r of list) frag.appendChild(renderCard(r, document, { loadItinerary }));

  const stale = entries.some((e) => !e.ok);
  const truncated = entries.some((e) => e.truncated);
  if (stale || truncated) frag.appendChild(renderStatus({ brand: brand.id, status: 'partial', link }));
  return frag;
}

init().catch(() => showMessage('페이지를 불러오지 못했습니다. 새로고침해 주세요.'));
