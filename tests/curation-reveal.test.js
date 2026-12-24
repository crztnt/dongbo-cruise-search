import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { mountReveal } from '../public/curation-reveal.js';

const page = () => {
  const { window } = new JSDOM('<div id="b"><section data-reveal><p data-words>프리미엄 크루즈는  세심한 서비스</p></section></div>');
  return { box: window.document.querySelector('#b'), section: window.document.querySelector('section'), p: window.document.querySelector('p') };
};

test('화면에 들어온 구역의 글을 낱말 순서대로 띄운다. 글 내용은 바뀌지 않는다', () => {
  const { box, section, p } = page();
  let seen;
  const unobserved = [];
  class IO { constructor(cb) { seen = cb; } observe() {} unobserve(el) { unobserved.push(el); } }
  mountReveal(box, { IntersectionObserver: IO, matchMedia: () => ({ matches: false }) });
  assert.equal(p.textContent, '프리미엄 크루즈는  세심한 서비스');
  assert.deepEqual([...p.querySelectorAll('.w')].map((w) => w.style.getPropertyValue('--i')), ['0', '1', '2', '3']);
  assert.ok(section.classList.contains('reveal') && !section.classList.contains('in'));
  seen([{ isIntersecting: true, target: section }]);
  assert.ok(section.classList.contains('in'));
  assert.deepEqual(unobserved, [section]);
});

test('움직임 줄이기를 켰거나 지원하지 않으면 아무것도 숨기지 않는다', () => {
  for (const win of [{ matchMedia: () => ({ matches: false }) }, { IntersectionObserver: class {}, matchMedia: () => ({ matches: true }) }]) {
    const { box, section, p } = page();
    mountReveal(box, win);
    assert.equal(section.classList.contains('reveal'), false);
    assert.equal(p.querySelectorAll('.w').length, 0);
  }
});
