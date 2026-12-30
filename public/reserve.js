import { validateReservation, sailingFromQuery, formatBirth, birthToIso, birthError, formatPhone, MAX_PASSENGERS } from './reserve-core.js';
import { formatPrice, formatDateWithDay } from './render.js';

// 접수 함수(Supabase Edge Function). 받은 내용은 이메일로만 전달되고 저장되지 않는다.
const ENDPOINT = 'https://raqsoegwpcnduqjhxsff.supabase.co/functions/v1/cruise-reserve';

const $ = (s, r = document) => r.querySelector(s);
const embed = document.body.classList.contains('embed') || new URLSearchParams(location.search).has('embed');
const sailing = sailingFromQuery(location.search);

// 돌아가기: 검색 결과를 그대로 보려면 이전 화면으로, 직접 열었다면 검색 첫 화면으로.
const home = `index.html${embed ? '?embed=1' : ''}`;
for (const a of [$('#back'), $('#done-back')]) a.href = home;
$('#back').addEventListener('click', (e) => { if (history.length > 1 && document.referrer) { e.preventDefault(); history.back(); } });

// AI 검색: 질문은 검색 화면에서 답한다. 주소의 # 뒤에 넣어 서버로 보내지 않는다.
$('#ai-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const text = $('#ai-input').value.trim();
  if (text) location.href = `${home}#ask=${encodeURIComponent(text)}`;
});

// ---- 선택한 일정 요약
const rows = [
  ['상품', sailing.name], ['출발일', sailing.date ? formatDateWithDay(sailing.date) : ''], ['박수', sailing.nights ? `${sailing.nights}박` : ''], ['선박', sailing.ship],
  ['출발지', sailing.embark], ['도착지', sailing.disembark],
  ['표시 요금', sailing.price ? `${formatPrice(Number(sailing.price), sailing.currency || 'USD')} (2인 1실 기준 1인)` : '요금 확인 필요'],
].filter(([, v]) => v);
const dl = $('#sailing-summary');
for (const [k, v] of rows) { const dt = document.createElement('dt'); dt.textContent = k; const dd = document.createElement('dd'); dd.textContent = v; dl.append(dt, dd); }
const hasSailing = Boolean(sailing.name && sailing.date);
$('#sailing-missing').hidden = hasSailing;
if (!hasSailing) $('#submit').disabled = true;

// ---- 승객 입력 묶음
const list = $('#passengers');
const tpl = $('#passenger-tpl');
let uid = 0;
function renumber() {
  const cards = [...list.children];
  cards.forEach((c, i) => {
    $('.pax-no', c).textContent = String(i + 1);
    $('.pax-remove', c).hidden = cards.length === 1;
  });
  $('#add-passenger').hidden = cards.length >= MAX_PASSENGERS;
}
function addPassenger() {
  const node = tpl.content.firstElementChild.cloneNode(true);
  const id = ++uid;
  for (const f of node.querySelectorAll('[data-f]')) {
    f.id = f.type === 'radio' ? `p${id}-${f.dataset.f}-${f.value}` : `p${id}-${f.dataset.f}`;
    if (f.type === 'radio') f.name = `p${id}-gender`;
  }
  for (const l of node.querySelectorAll('label[data-label]')) l.htmlFor = `p${id}-${l.dataset.label}`;
  $('.pax-remove', node).addEventListener('click', () => { node.remove(); renumber(); });
  const birth = $('[data-f=birthDate]', node);
  const hint = $('.field-hint', node);
  hint.id = `p${id}-birth-hint`;
  birth.setAttribute('aria-describedby', hint.id);
  // 치는 중에는 숫자 8자리가 다 찼을 때만 바꾼다(바꾼 뒤 지우는 것을 막지 않게). 다른 표기는 칸을 벗어날 때.
  const birthMsg = $('[data-err=birthDate]', node);
  const checkBirth = () => {
    const msg = birthError(birth.value);
    birthMsg.textContent = msg;
    if (msg) birth.setAttribute('aria-invalid', 'true'); else birth.removeAttribute('aria-invalid');
  };
  birth.addEventListener('input', () => {
    if (/^\d{8}$/.test(birth.value)) { birth.value = formatBirth(birth.value); checkBirth(); }
    else { birthMsg.textContent = ''; birth.removeAttribute('aria-invalid'); } // 고치는 동안에는 알림을 걷는다
  });
  birth.addEventListener('blur', checkBirth);
  birth.addEventListener('change', () => { birth.value = formatBirth(birth.value); });
  list.append(node);
  renumber();
  return node;
}
$('#add-passenger').addEventListener('click', () => addPassenger().querySelector('input').focus());
addPassenger();

// ---- 연락처 자동 하이픈: 끝에서 입력하는 동안 바로, 중간을 고친 경우에는 칸을 벗어날 때 정리한다.
const phone = $('#applicantPhone');
phone.addEventListener('input', () => { if (phone.selectionStart === phone.value.length) phone.value = formatPhone(phone.value); });
phone.addEventListener('change', () => { phone.value = formatPhone(phone.value); });

// ---- 읽기·오류 표시
function collect() {
  const f = $('#reserve-form');
  return {
    applicantName: f.applicantName.value, applicantPhone: formatPhone(f.applicantPhone.value), applicantEmail: f.applicantEmail.value, consent: f.consent.checked, rooms: f.rooms.value, roomType: f.roomType.value, website: f.website.value,
    sailing,
    passengers: [...list.children].map((c) => ({
      passportName: $('[data-f=passportName]', c).value,
      gender: $('[data-f=gender]:checked', c)?.value ?? '',
      birthDate: birthToIso($('[data-f=birthDate]', c).value),
    })),
  };
}
function showErrors(errors) {
  for (const p of document.querySelectorAll('.field-error')) { p.textContent = ''; }
  for (const i of document.querySelectorAll('[aria-invalid]')) i.removeAttribute('aria-invalid');
  let first = null;
  for (const [key, msg] of Object.entries(errors)) {
    let slot; let input;
    const m = /^passengers\.(\d+)\.(\w+)$/.exec(key);
    if (m) { const card = list.children[+m[1]]; slot = $(`[data-err=${m[2]}]`, card); input = $(`[data-f=${m[2]}]`, card); }
    else { slot = $(`.field-error[data-for=${key}]`); input = document.getElementById(key); }
    if (slot) slot.textContent = msg;
    if (input) { input.setAttribute('aria-invalid', 'true'); first ||= input; }
  }
  first?.focus();
}
function formError(msg) { const e = $('#form-error'); e.textContent = msg; e.hidden = !msg; }

// ---- 접수
let sending = false;
$('#reserve-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (sending) return;
  formError('');
  const data = collect();
  const v = validateReservation(data);
  showErrors(v.errors);
  if (!v.ok) return;
  sending = true;
  const btn = $('#submit');
  btn.disabled = true; btn.textContent = '접수 중…';
  try {
    const res = await fetch(ENDPOINT, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) });
    const j = await res.json().catch(() => ({}));
    if (res.ok && j.ok) {
      $('#reserve-form').hidden = true; $('#back').hidden = true;
      $('#done-no').textContent = j.requestNo || '';
      const done = $('#done'); done.hidden = false; done.focus();
      scrollTo({ top: 0 });
      return;
    }
    if (res.status === 400 && j.errors) showErrors(j.errors);
    else if (res.status === 429) formError('짧은 시간에 신청이 너무 많았습니다. 잠시 후 다시 시도해 주세요.');
    else formError('신청을 접수하지 못했습니다. 잠시 후 다시 시도하시거나 전화·이메일로 문의해 주세요.');
  } catch {
    formError('네트워크 연결을 확인한 뒤 다시 시도해 주세요.');
  } finally {
    sending = false; btn.disabled = !hasSailing; btn.textContent = '신청 접수';
  }
});
