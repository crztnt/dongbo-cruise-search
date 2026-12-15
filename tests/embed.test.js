import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { JSDOM } from 'jsdom';

const src = fs.readFileSync(new URL('../public/embed.js', import.meta.url), 'utf8');

/** embed.js 를 ?embed=1 로 띄우고, 부모(window.parent)로 가는 메시지를 모은다. */
function boot({ bodyHeight = 1234, docScrollHeight = 5000 } = {}) {
  const dom = new JSDOM('<!doctype html><body><p>x</p></body>', { url: 'https://example.com/?embed=1', runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window;
  const sent = [];
  const fakeParent = { postMessage: (data, origin) => sent.push({ data, origin }) };
  Object.defineProperty(w, 'parent', { value: fakeParent });
  w.document.body.getBoundingClientRect = () => ({ height: bodyHeight });
  Object.defineProperty(w.document.documentElement, 'scrollHeight', { value: docScrollHeight });
  const observers = [];
  w.ResizeObserver = class { constructor(cb) { this.cb = cb; observers.push(this); } observe() {} };
  w.eval(src);
  return { w, sent, observers };
}

test('임베드 모드가 아니면 아무것도 보내지 않는다', () => {
  const dom = new JSDOM('<!doctype html><body></body>', { url: 'https://example.com/', runScripts: 'outside-only' });
  const sent = [];
  Object.defineProperty(dom.window, 'parent', { value: { postMessage: (d) => sent.push(d) } });
  dom.window.eval(src);
  assert.equal(sent.length, 0);
  assert.equal(dom.window.document.body.classList.contains('embed'), false);
});

test('높이는 문서 전체(scrollHeight)가 아니라 본문(body) 실제 높이로 보낸다 — 결과가 줄면 iframe 도 줄어든다', () => {
  const { w, sent } = boot({ bodyHeight: 1234, docScrollHeight: 5000 });
  assert.ok(w.document.body.classList.contains('embed'));
  w.dispatchEvent(new w.Event('load'));
  assert.ok(sent.length >= 1);
  assert.equal(sent.at(-1).data.type, 'cruise-search-height');
  assert.equal(sent.at(-1).data.height, 1234);
});

test('부모 페이지가 늦게 준비돼도 받을 수 있게 처음 몇 초 동안 높이를 반복해서 보낸다', async () => {
  const { w, sent } = boot();
  w.dispatchEvent(new w.Event('load'));
  const first = sent.length;
  await new Promise((r) => setTimeout(r, 1700));
  assert.ok(sent.length >= first + 3, `반복 전송: ${first} -> ${sent.length}`);
});

test('크기가 바뀌면(ResizeObserver) 즉시 새 높이를 보낸다', () => {
  const { w, sent, observers } = boot({ bodyHeight: 800 });
  const before = sent.length;
  w.document.body.getBoundingClientRect = () => ({ height: 2222 });
  observers[0].cb();
  assert.equal(sent.length, before + 1);
  assert.equal(sent.at(-1).data.height, 2222);
});
