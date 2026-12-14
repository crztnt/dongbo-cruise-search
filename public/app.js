import { renderCard, renderStatus } from './render.js';

const $ = (sel) => document.querySelector(sel);
let options = null;
let source = null;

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

async function init() {
  options = await (await fetch('/api/options')).json();
  buildMonths();
  fillSelect($('#region'), options.regions, 'key', 'ko');
  fillSelect($('#nights'), options.nights, 'key', 'ko');
  for (const b of options.brands) $('#brands').appendChild(chip('brands', b.id, b.label, true));
  $('#brands').addEventListener('change', refreshShips);
  refreshShips();
  $('#search-form').addEventListener('submit', (e) => { e.preventDefault(); startSearch(new FormData(e.target)); });
}

function showMessage(text) {
  const m = $('#message');
  m.textContent = text;
  m.hidden = !text;
}

/** 선사별 영역을 미리 만들고, 서버가 보내는 이벤트로 채운다. */
export function startSearch(formData) {
  const brands = checked('brands');
  if (!brands.length) { showMessage('선사를 하나 이상 선택해 주세요.'); return; }
  showMessage('');
  if (source) source.close();

  const params = new URLSearchParams();
  const months = checked('months');
  if (months.length) params.set('months', months.join(','));
  for (const k of ['region', 'nights', 'ship']) if (formData.get(k)) params.set(k, formData.get(k));
  params.set('brands', brands.join(','));

  const results = $('#results');
  results.replaceChildren();
  const bodies = new Map();
  const order = [...options.brands.filter((b) => brands.includes(b.id)), ...options.linkout];
  for (const b of order) {
    const section = document.createElement('section');
    section.className = 'brand';
    const h = document.createElement('h2');
    h.textContent = b.label;
    const body = document.createElement('div');
    body.className = 'brand-body';
    if (!options.linkout.some((l) => l.id === b.id)) body.appendChild(renderStatus({ brand: b.id, status: 'loading' }));
    section.append(h, body);
    results.appendChild(section);
    bodies.set(b.id, body);
  }

  const submit = $('#submit');
  submit.disabled = true;
  let finished = false;
  const es = new EventSource(`/api/search?${params}`);
  source = es;

  es.onmessage = (msg) => {
    const ev = JSON.parse(msg.data);
    const body = bodies.get(ev.brand);
    if (!body) return;
    body.replaceChildren();
    if (ev.status === 'ok') {
      for (const r of ev.results) body.appendChild(renderCard(r));
      if (ev.truncated) body.appendChild(renderStatus({ brand: ev.brand, status: 'partial', link: ev.link }));
    } else body.appendChild(renderStatus(ev));
  };
  es.addEventListener('done', () => { finished = true; es.close(); submit.disabled = false; });
  es.onerror = () => {
    es.close();
    submit.disabled = false;
    if (!finished) showMessage('검색 중 연결이 끊어졌습니다. 잠시 후 다시 시도해 주세요.');
  };
}

init().catch(() => showMessage('페이지를 불러오지 못했습니다. 새로고침해 주세요.'));
