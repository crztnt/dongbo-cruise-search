import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { JSDOM } from 'jsdom';

const src = fs.readFileSync(new URL('../public/embed.js', import.meta.url), 'utf8');
const css = fs.readFileSync(new URL('../public/styles.css', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const snippet = fs.readFileSync(new URL('../docs/imweb-embed.html', import.meta.url), 'utf8');

function boot({ bodyHeight, innerHeight }) {
  const dom = new JSDOM('<!doctype html><body><p>x</p></body>', { url: 'https://example.com/?embed=1', runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window;
  Object.defineProperty(w, 'parent', { value: { postMessage() {} } });
  Object.defineProperty(w, 'innerHeight', { value: innerHeight, configurable: true });
  w.document.body.getBoundingClientRect = () => ({ height: bodyHeight });
  w.ResizeObserver = class { observe() {} };
  w.eval(src);
  return w;
}

test('iframe 이 내용 높이만큼 늘어난 상태(창 높이 ≥ 본문 높이)면 안쪽 스크롤바를 숨긴다', () => {
  const w = boot({ bodyHeight: 3000, innerHeight: 3000 });
  assert.ok(w.document.documentElement.classList.contains('embed-fit'));
});

test('부모가 아직 iframe 높이를 늘리지 않았으면(창 높이 < 본문 높이) 스크롤바를 남겨 내용이 잘리지 않게 한다', () => {
  const w = boot({ bodyHeight: 3000, innerHeight: 700 });
  assert.equal(w.document.documentElement.classList.contains('embed-fit'), false);
});

test('CSS: embed-fit 이면 html 스크롤을 없애고, 임베드 본문은 아래 여백까지 높이에 포함시킨다(마진 상쇄로 40px 모자라지 않게)', () => {
  assert.match(css, /html\.embed-fit\s*\{[^}]*overflow:\s*hidden/);
  assert.match(css, /body\.embed\s*\{[^}]*display:\s*flow-root/);
});

test('CSS: 임베드에서는 좌우 최대 폭 제한과 바깥 여백을 없애 iframe 폭을 전부 쓴다', () => {
  assert.match(css, /body\.embed main,\s*body\.embed footer\s*\{[^}]*max-width:\s*none/);
  assert.match(css, /body\.embed footer\s*\{[^}]*padding-left:\s*var\(--embed-gutter\)/);
  assert.match(css, /--embed-gutter:\s*clamp\(/, '화면이 넓을수록 커지는 좌우 여백');
});

test('아임웹 붙여넣기 코드: 화면 전체 폭으로 넓히고, 안쪽 스크롤 없이 높이를 따라가며, 높이 메시지를 받는다', () => {
  assert.match(snippet, /width:\s*100vw/);
  assert.match(snippet, /margin-left:\s*calc\(50% - 50vw\)/);
  assert.match(snippet, /scrolling="no"/);
  assert.match(snippet, /cruise-search-height/);
  assert.match(snippet, /overflow-x:\s*hidden/);
});
