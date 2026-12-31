import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { enhanceSelect } from '../public/dropdown.js';

function setup() {
  const dom = new JSDOM(`<!doctype html><form><label>선박
    <select id="s" name="ship"><option value="">전체</option>
      <optgroup label="홀랜드"><option value="A">웨스터담</option><option value="B">잔담</option></optgroup>
      <optgroup label="씨번"><option value="C">씨번 퀘스트</option></optgroup>
    </select></label></form>`);
  const doc = dom.window.document;
  const select = doc.querySelector('#s');
  const dd = enhanceSelect(select);
  return { dom, doc, select, dd, form: doc.querySelector('form') };
}
const wait = () => new Promise((r) => setTimeout(r, 0));

test('드롭다운: 원래 select 는 숨기고, 선택값을 보여 주는 버튼과 닫힌 목록이 생긴다', () => {
  const { doc, select } = setup();
  assert.ok(select.classList.contains('dd-native'));
  const trigger = doc.querySelector('button.dd-trigger');
  assert.equal(trigger.textContent.trim(), '전체');
  assert.equal(trigger.getAttribute('aria-haspopup'), 'listbox');
  assert.equal(trigger.getAttribute('aria-expanded'), 'false');
  assert.ok(doc.querySelector('.dd-menu').hidden);
});

test('드롭다운: 그룹 제목과 항목을 디자인된 목록으로 보여 주고 선택 항목에 표시한다', () => {
  const { doc, dom } = setup();
  doc.querySelector('.dd-trigger').click();
  const menu = doc.querySelector('.dd-menu');
  assert.equal(menu.hidden, false);
  assert.equal(doc.querySelector('.dd-trigger').getAttribute('aria-expanded'), 'true');
  assert.deepEqual([...menu.querySelectorAll('.dd-group')].map((e) => e.textContent), ['홀랜드', '씨번']);
  assert.deepEqual([...menu.querySelectorAll('[role=option]')].map((e) => e.textContent.trim()), ['전체', '웨스터담', '잔담', '씨번 퀘스트']);
  assert.equal(menu.querySelector('[aria-selected=true]').textContent.trim(), '전체');
  void dom;
});

test('드롭다운: 항목을 누르면 select 값이 바뀌고 change 가 form 까지 올라간다. 목록은 완료를 눌러야 닫힌다', () => {
  const { doc, select, form } = setup();
  let changes = 0;
  form.addEventListener('change', () => { changes += 1; });
  doc.querySelector('.dd-trigger').click();
  [...doc.querySelectorAll('[role=option]')].find((e) => e.textContent.includes('잔담')).click();
  assert.equal(select.value, 'B');
  assert.equal(changes, 1);
  assert.equal(doc.querySelector('.dd-trigger').textContent.trim(), '잔담');
  assert.equal(doc.querySelector('[aria-selected=true]').textContent.trim(), '잔담');
  assert.equal(doc.querySelector('.dd-menu').hidden, false);
  const done = doc.querySelector('.dd-menu .dd-done');
  assert.equal(done.textContent, '완료');
  assert.equal(done.type, 'button');
  done.click();
  assert.ok(doc.querySelector('.dd-menu').hidden);
});

test('드롭다운: 목록을 누른 것이 제목(label)을 누른 것으로 이어져 다시 열리지 않는다', () => {
  const { doc, dom } = setup();
  doc.querySelector('.dd-trigger').click();
  for (const sel of ['[role=option]', '.dd-group', '.dd-done']) {
    const click = new dom.window.MouseEvent('click', { bubbles: true, cancelable: true });
    doc.querySelector(sel).dispatchEvent(click);
    assert.ok(click.defaultPrevented, sel);
  }
  assert.ok(doc.querySelector('.dd-menu').hidden);
});

test('드롭다운: 옵션이 다시 채워지거나 값이 코드로 바뀌어도 sync 로 화면이 따라간다', async () => {
  const { doc, select, dd } = setup();
  select.value = 'C';
  dd.sync();
  assert.equal(doc.querySelector('.dd-trigger').textContent.trim(), '씨번 퀘스트');
  select.replaceChildren(select.options[0]);
  const o = doc.createElement('option'); o.value = 'Z'; o.textContent = '새 선박'; select.appendChild(o);
  await wait();
  doc.querySelector('.dd-trigger').click();
  assert.deepEqual([...doc.querySelectorAll('[role=option]')].map((e) => e.textContent.trim()), ['전체', '새 선박']);
  assert.equal(doc.querySelector('.dd-trigger').textContent.trim(), '전체');
});

test('드롭다운: Esc 로 닫히고, 바깥을 누르면 닫히며, 방향키·Enter 로 고를 수 있다', () => {
  const { doc, dom, select } = setup();
  const w = dom.window;
  const trigger = doc.querySelector('.dd-trigger');
  trigger.click();
  trigger.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.ok(doc.querySelector('.dd-menu').hidden);
  trigger.click();
  doc.body.click();
  assert.ok(doc.querySelector('.dd-menu').hidden);
  trigger.click();
  trigger.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
  trigger.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
  trigger.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  assert.equal(select.value, 'B');
});
