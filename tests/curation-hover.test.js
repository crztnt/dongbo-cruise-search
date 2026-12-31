import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { mountHover } from '../public/curation-hover.js';

function setup(match) {
  const dom = new JSDOM('<div id="h"><button class="cur-chip"><span>x</span></button><div class="cur-tier"></div><section class="brand"><article class="card"></article></section></div>');
  const { document, MouseEvent } = dom.window;
  const host = document.querySelector('#h');
  mountHover(host, { matchMedia: () => ({ matches: match }) });
  const move = (el) => {
    el.getBoundingClientRect = () => ({ left: 0, top: 0, width: 100, height: 50 });
    el.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: 100, clientY: 0 }));
  };
  const leave = (el) => el.dispatchEvent(new MouseEvent('pointerout', { bubbles: true }));
  return { document, move, leave };
}

test('커서가 올라간 버튼·카드에 커서 위치를 알려 주고, 벗어나면 되돌린다', () => {
  const { document, move, leave } = setup(true);
  const card = document.querySelector('.cur-tier');
  move(card);
  assert.equal(card.style.getPropertyValue('--dx'), '0.50');
  assert.equal(card.style.getPropertyValue('--dy'), '-0.50');
  leave(card);
  assert.equal(card.style.getPropertyValue('--dx'), '');
  const chip = document.querySelector('.cur-chip span');
  move(chip.parentElement);
  assert.equal(chip.parentElement.style.getPropertyValue('--dx'), '0.50');
});

test('검색 결과 카드는 커서를 따라 기울지 않고, 아주 조금만 커진다', () => {
  const { document, move } = setup(true);
  const card = document.querySelector('.brand .card');
  move(card);
  assert.equal(card.getAttribute('style'), null);
  const css = readFileSync(new URL('../public/curation.css', import.meta.url), 'utf8');
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, sel]) => sel.includes('.brand .card'));
  assert.ok(rules.every(([, , body]) => !/rotate|perspective|translate/.test(body)));
  const scale = Number(rules.map(([, , body]) => body.match(/scale\(([\d.]+)\)/)?.[1]).find(Boolean));
  assert.ok(scale > 1 && scale <= 1.01, `확대 ${scale}`);
});

test('터치 화면이거나 움직임 줄이기 설정이면 동작하지 않는다', () => {
  const { document, move } = setup(false);
  const card = document.querySelector('.cur-tier');
  move(card);
  assert.equal(card.getAttribute('style'), null);
});
