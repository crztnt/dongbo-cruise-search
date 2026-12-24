import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { JSDOM } from 'jsdom';
import { mountScenery } from '../public/curation-scenery.js';
import { mountMotion } from '../public/curation-motion.js';

const root = new URL('..', import.meta.url);

test('WebGL 이 없으면 Three.js 를 받지 않고 기존 2D 배경을 그린다', async () => {
  const { window } = new JSDOM('<div id="h"><canvas></canvas></div>');
  const host = window.document.querySelector('#h');
  let loaded = 0, flat = 0;
  await mountScenery(host.querySelector('canvas'), host, {
    win: window, supportsWebGL: () => false,
    loadThree: async () => { loaded += 1; return {}; }, flat: () => { flat += 1; },
  });
  assert.deepEqual([loaded, flat], [0, 1]);
});

test('Three.js 를 못 받으면 2D 배경으로 돌아간다', async () => {
  const { window } = new JSDOM('<div id="h"><canvas></canvas></div>');
  const host = window.document.querySelector('#h');
  let flat = 0;
  await mountScenery(host.querySelector('canvas'), host, {
    win: window, supportsWebGL: () => true, loadThree: async () => { throw new Error('offline'); }, flat: () => { flat += 1; },
  });
  assert.equal(flat, 1);
});

test('질문이 바뀌면 GSAP 로 새 화면을 띄우고, 끝나면 커서 반응을 막는 값을 남기지 않는다', async () => {
  const { window } = new JSDOM('<div id="h"><div id="b"></div></div>');
  const host = window.document.querySelector('#h');
  const calls = [];
  const gsap = { fromTo: (els, from, to) => calls.push({ els: [...els], to }) };
  mountMotion(host, host.querySelector('#b'), { gsap, win: { MutationObserver: window.MutationObserver, matchMedia: () => ({ matches: false }) } });
  assert.ok(host.classList.contains('gsap'));
  host.querySelector('#b').innerHTML = '<div class="cur"><h2 class="cur-title">t</h2><div class="cur-row"><button class="cur-chip">a</button></div></div>';
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(calls[0].els.length, 2);
  assert.match(calls[0].to.clearProps, /transform.*translate/);
  calls[0].to.onComplete();
  assert.ok(!host.querySelector('.cur').classList.contains('cur-entering'));
});

test('빌드하면 라이브러리의 압축 파일이 dist/vendor 에 들어간다', () => {
  execFileSync(process.execPath, ['scripts/build-site.mjs'], { cwd: root });
  for (const f of ['three.module.min.js', 'gsap.min.js']) assert.ok(fs.existsSync(new URL(`dist/vendor/${f}`, root)), f);
});
