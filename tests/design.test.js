import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const css = fs.readFileSync(new URL('../public/styles.css', import.meta.url), 'utf8');
const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const fontDir = new URL('../public/fonts/', import.meta.url);

test('디자인: 페이퍼로지체 4가지 굵기를 @font-face 로 선언하고 파일이 실제로 있다', () => {
  const faces = [...css.matchAll(/@font-face\s*\{([^}]*)\}/g)].map((m) => m[1]);
  const mine = faces.filter((f) => /font-family:\s*['"]?Paperlogy/.test(f));
  assert.deepEqual(mine.map((f) => /font-weight:\s*(\d+)/.exec(f)[1]).sort(), ['300', '400', '600', '800']);
  for (const f of mine) {
    const file = /url\(['"]?fonts\/([^'")]+)['"]?\)/.exec(f)[1];
    assert.ok(fs.existsSync(new URL(file, fontDir)), file);
    assert.match(f, /font-display:\s*swap/, '글꼴이 늦게 와도 글자가 먼저 보이게');
  }
});

test('디자인: 본문 글꼴은 페이퍼로지가 우선이고, 없을 때를 대비한 대체 글꼴이 있다', () => {
  const body = /body\s*\{[^}]*font-family:([^;]+);/.exec(css)[1];
  assert.match(body.trim(), /^['"]?Paperlogy/);
  assert.match(body, /sans-serif/);
});

test('디자인: 포인트 색은 차분한 슬레이트 청록 하나(#23424a)이고 예전 파랑·보라·붉은 갈색은 남아 있지 않다', () => {
  assert.match(css, /--accent:\s*#23424a/i);
  for (const old of ['#a8322d', '#f8e9e7', '#fdf6f5', '#2957e2', '#7c3aed', '#eef2fe', '#dfe7fd', '#eaf0ff', '#f2ecff', '#f4f6fb', '#0d5c5a', '#fbf6ea', '#f1e8d3', '#fdfaf3']) assert.ok(!css.toLowerCase().includes(old), old);
});

test('디자인: 큰 제목 위계 — 페이지 제목과 선사명은 굵은 큰 글자(clamp)', () => {
  assert.match(/\.top h1\s*\{[^}]*\}/.exec(css)[0], /font-size:\s*clamp\(/);
  assert.match(/\.top h1\s*\{[^}]*\}/.exec(css)[0], /font-weight:\s*800/);
  assert.match(/\.brand h2\s*\{[^}]*\}/.exec(css)[0], /font-size:\s*clamp\(/);
});

test('디자인: 상단에 영문 포인트 문구(eyebrow)가 있다', () => {
  assert.match(html, /class="eyebrow"[^>]*>\s*DONGBO CRUISE/);
});

test('라이선스: 글꼴 폴더에 OFL 안내 파일이 있다', () => {
  const t = fs.readFileSync(new URL('LICENSE.txt', fontDir), 'utf8');
  assert.match(t, /SIL Open Font License/i);
  assert.match(t, /Paperlogy/);
});

test('선사 카테고리: 카테고리마다 서로 다른 색을 쓰고, 선택된 칩도 그 색으로 칠한다', () => {
  const colors = ['premium', 'luxury', 'ultra'].map((k) => {
    const m = new RegExp(`\\.tier\\[data-tier="${k}"\\]\\s*\\{[^}]*--tier:\\s*(#[0-9a-f]{6})`, 'i').exec(css);
    assert.ok(m, `${k} 색 선언`);
    return m[1].toLowerCase();
  });
  assert.equal(new Set(colors).size, 3, '세 카테고리 색이 모두 달라야 한다');
  assert.match(css, /\.tier\s+\.chip input:checked \+ span\s*\{[^}]*var\(--tier\)/);
  const app = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  assert.match(app, /dataset\.tier\s*=/);
});

test('선사 카테고리: 카테고리 제목과 왼쪽 띠로 구역이 눈에 띈다', () => {
  assert.match(/\.tier\s*\{[^}]*\}/.exec(css)[0], /border:\s*1px solid var\(--tier\)[^}]*border-left-width:\s*5px/);
  assert.match(/\.tier-title\s*\{[^}]*\}/.exec(css)[0], /color:\s*var\(--tier\)/);
});

test('검색 버튼: 칩의 파란색과 다른 어두운 색, 큰 크기, 위쪽 구분선으로 한눈에 구별된다', () => {
  const rule = /#search-form #submit\s*\{[^}]*\}/.exec(css)?.[0];
  assert.ok(rule, '#search-form #submit 규칙');
  assert.match(rule, /background:\s*linear-gradient\(180deg,#2f393f,#161c20\)/, '그래파이트 새틴(어두운 색)');
  assert.match(rule, /min-height:\s*(?:4[8-9]|[5-9]\d)px/);
  assert.match(css, /\.submit-bar\s*\{[^}]*border-top:/);
  assert.match(html, /<div class="submit-bar">\s*<button type="submit" id="submit">/);
});

// ---- 박스 경계·정렬·여백 정리 ----
const polishCss = fs.readFileSync(new URL('../public/styles.css', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const hexOf = (v) => { const m = polishCss.match(new RegExp(`--${v}:\\s*#([0-9a-f]{6})`, 'i')); return m && [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)); };

test('박스 경계선이 눈에 띄게 진하다(옅은 회색 #e4e8f0 → 더 진한 선)', () => {
  const edge = hexOf('edge');
  assert.ok(edge, '--edge 변수');
  assert.ok(Math.max(...edge) <= 0xc8, '경계선 색이 충분히 진하다');
  const line = hexOf('line');
  assert.ok(Math.max(...line) <= 0xdc, '--line 도 이전보다 진하다');
  assert.match(polishCss, /\.card\s*\{[^}]*border:\s*(?:1\.5|2)px solid var\(--edge\)/);
  assert.match(polishCss, /select\s*\{[^}]*border:\s*(?:1\.5|2)px solid var\(--edge\)/);
});

test('선사 카테고리: 제목 칸 폭이 고정돼 모든 줄의 선사 칩 시작 위치가 같다', () => {
  assert.match(polishCss, /\.tier\s*\{[^}]*display:grid[^}]*grid-template-columns:\s*\d+(?:\.\d+)?em\s+minmax\(0,\s*1fr\)/);
  assert.doesNotMatch(polishCss, /\.tier-title\s*\{[^}]*min-width/);
});

test('섹션 사이에 구분선과 충분한 여백이 있다', () => {
  assert.match(polishCss, /\.panel fieldset\s*\{[^}]*border-bottom:\s*(?:1\.5|2)px solid var\(--sidebar-line\)[^}]*padding-bottom:\s*(?:1\d)px/);
  assert.match(polishCss, /\.brand\s*\{[^}]*margin-top:\s*(?:5\d|6\d)px/);
  assert.match(polishCss, /\.brand h2\s*\{[^}]*border-bottom:\s*2px solid var\(--edge\)/);
  assert.match(polishCss, /\.card\s*\{[^}]*padding:\s*2[2-6]px/);
});

test('선사 칩은 한 줄로 유지된다(줄바꿈 없음)이고 조회 컬럼 폭이 충분하다', () => {
  assert.match(polishCss, /\.tier \.chip span\s*\{[^}]*white-space:\s*nowrap/);
  const w = polishCss.match(/\.layout\s*\{[^}]*grid-template-columns:\s*(\d+)px\s+minmax/);
  assert.ok(w && Number(w[1]) >= 330, '조회 컬럼 폭 330px 이상');
});

// ---- 색상 컨셉: 도시적인 모노톤(차가운 회백색 + 먹색·슬레이트 청록), 노란 기운과 흔한 파랑·보라 배제 ----
const hsl = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  if (!d) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === r ? ((g - b) / d + (g < b ? 6 : 0)) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: h * 60, s, l };
};
const cssHexes = [...new Set(css.match(/#[0-9a-fA-F]{6}\b/g) ?? [])].map((x) => x.toLowerCase());

test('색상: 파랑·보라 계열(색상각 215~300°, 채도 높음)을 어디에도 쓰지 않는다', () => {
  const bad = cssHexes.filter((x) => { const c = hsl(x); return c.s > 0.2 && c.h >= 215 && c.h <= 300; });
  assert.deepEqual(bad, []);
});

test('색상: 노란·황토 기운(색상각 30~75°, 채도 0.2 이상)이 어디에도 없다', () => {
  const bad = cssHexes.filter((x) => { const c = hsl(x); return c.s >= 0.2 && c.h >= 30 && c.h <= 75; });
  assert.deepEqual(bad, []);
});

test('색상: 포인트는 슬레이트 청록(색상각 165~200°), 바탕은 차가운 회백색(채도 낮음)', () => {
  const accent = hsl(/--accent:\s*(#[0-9a-f]{6})/i.exec(css)[1]);
  assert.ok(accent.h >= 165 && accent.h <= 200 && accent.s > 0.2 && accent.l < 0.35, '어두운 슬레이트 청록 포인트');
  for (const v of ['--bg', '--sidebar-bg', '--surface']) {
    const hex = new RegExp(v + ':\\s*#([0-9a-f]{6})', 'i').exec(css)[1];
    const ch = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
    assert.ok(Math.min(...ch) >= 0xe8 && Math.max(...ch) - Math.min(...ch) <= 14, v + ' 은 밝고 무채색에 가깝다');
  }
});

const tierVars = (k) => {
  const m = new RegExp(`\\.tier\\[data-tier="${k}"\\]\\s*\\{([^}]*)\\}`).exec(css)[1];
  const get = (v) => new RegExp(`--${v}:\\s*(#[0-9a-f]{6})`, 'i').exec(m)[1];
  return { base: get('tier'), hi: get('tier-hi'), lo: get('tier-lo'), soft: get('tier-soft') };
};
const lum = (hex) => { const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
const contrastOnWhite = (hex) => 1.05 / (lum(hex) + 0.05);

test('색상(B안 제이드): 세 등급은 같은 녹색 계열이고 프리미엄→럭셔리→울트라럭셔리로 갈수록 채도가 오른다', () => {
  const t = ['premium', 'luxury', 'ultra'].map((k) => ({ ...tierVars(k), k }));
  const hs = t.map((x) => hsl(x.base));
  for (const c of hs) assert.ok(c.h >= 150 && c.h <= 175, '제이드 계열 색상각 150~175°');
  assert.ok(hs[0].s < hs[1].s && hs[1].s < hs[2].s, '채도가 단계마다 오른다');
  assert.ok(hs[2].s - hs[0].s >= 0.5, '단계 차이가 눈에 보인다');
  assert.equal(new Set(t.map((x) => x.base)).size, 3);
});

test('색상(B안 제이드): 흰 글자가 읽히도록 각 등급 기본·위쪽 색 모두 대비 4.5:1 이상, 연한 면 위 등급 글자도 4.5:1 이상', () => {
  for (const k of ['premium', 'luxury', 'ultra']) {
    const v = tierVars(k);
    assert.ok(contrastOnWhite(v.base) >= 4.5, k + ' 기본색');
    assert.ok(contrastOnWhite(v.hi) >= 4.5, k + ' 그라데이션 위쪽색');
    assert.ok((lum(v.soft) + 0.05) / (lum(v.base) + 0.05) >= 4.5, k + ' 연한 면 위 글자');
  }
});

test('질감: 등급이 오를수록 입체감이 오른다(프리미엄 매트 → 럭셔리 새틴 → 울트라 광택+노이즈), 필터·블러는 쓰지 않는다', () => {
  const rule = (sel) => new RegExp(sel.replace(/[[\]"().*+?^$|]/g, '\\$&') + '\\s*\\{[^}]*\\}').exec(css)?.[0] ?? '';
  assert.doesNotMatch(rule('.tier[data-tier="premium"]:not(.x)'), /gradient/);
  assert.match(css, /\.tier\[data-tier="luxury"\]\s*\{[^}]*linear-gradient/);
  assert.match(css, /\.tier\[data-tier="ultra"\]\s*\{[^}]*radial-gradient[^}]*var\(--noise\)/);
  assert.match(css, /--noise:\s*url\("data:image\/svg\+xml/);
  for (const [k, px] of [['premium', 3], ['luxury', 4], ['ultra', 5]]) {
    assert.match(css, new RegExp(`\\.card\\[data-tier="${k}"\\]::before\\s*\\{[^}]*height:\\s*${px}px`), k + ' 카드 위쪽 띠 ' + px + 'px');
  }
  assert.doesNotMatch(css, /backdrop-filter|filter:\s*blur/);
  assert.match(css, /@media \(forced-colors:\s*active\)/);
  assert.match(css, /@media \(prefers-reduced-motion:\s*reduce\)/);
});

test('질감: 조회 컬럼은 거의 흰 새틴(위→아래 그라데이션 + 위쪽 빛 테두리), 검색 버튼은 그래파이트 새틴', () => {
  assert.match(css, /\.panel\s*\{[^}]*linear-gradient[^}]*inset 0 1px 0 #fff/);
  assert.match(css, /#search-form #submit\s*\{[^}]*linear-gradient[^}]*inset 0 1px 0 rgba\(255,255,255/);
});

test('디자인 점검: 접근성 기본기(포커스 링, 움직임 줄이기, 보조 글자색 대비, 큰 목록 렌더 비용)', () => {
  assert.match(css, /button:focus-visible\s*\{[^}]*outline/);
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
  assert.match(css, /\.card\s*\{[^}]*content-visibility:\s*auto/);
  const muted = /--muted:\s*(#[0-9a-f]{6})/i.exec(css)[1];
  const lum = (h) => { const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  const ratio = (a, b) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
  assert.ok(ratio(muted, '#f1f2f4') >= 4.5, `muted on page bg ${ratio(muted, '#f1f2f4')}`);
  assert.ok(ratio(muted, '#eceef1') >= 4.5, 'muted on surface');
});

test('디자인 점검: 출발 월 선택 상자가 다른 선택 상자와 같은 모양(반경 12px, --edge 테두리)', () => {
  const m = /\.month-trigger\s*\{[^}]*\}/.exec(css)[0];
  assert.match(m, /border:1\.5px solid var\(--edge\)/);
  assert.match(m, /border-radius:12px/);
  assert.match(css, /\.official-link\s*\{[^}]*min-height:\s*44px/);
});

test('질감 보정: 좁은 화면에서는 울트라 선택 칩의 그림자를 줄이고, 고대비 모드에서는 등급 제목 색을 시스템 글자색으로 고정한다', () => {
  assert.match(css, /@media \(max-width:720px\)\s*\{[^@]*\.tier\[data-tier="ultra"\] \.chip input:checked \+ span\s*\{[^}]*0 2px 5px -2px rgba\(var\(--tier-rgb\),\.5\)/);
  assert.match(css, /@media \(forced-colors:\s*active\)\s*\{[^@]*\.tier-title\s*\{[^}]*color:\s*CanvasText\s*!important/);
});
