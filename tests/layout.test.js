import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { JSDOM } from 'jsdom';

const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const css = fs.readFileSync(new URL('../public/styles.css', import.meta.url), 'utf8');
const doc = new JSDOM(html).window.document;

test('조회 조건 폼은 왼쪽 패널(.sidebar)에 있다', () => {
  const side = doc.querySelector('.layout > aside.sidebar');
  assert.ok(side, '.layout 안에 aside.sidebar 가 있어야 한다');
  assert.ok(side.querySelector('#search-form'));
  assert.equal(side.querySelector('#results'), null, '결과는 왼쪽 패널 밖');
});

test('메시지와 결과는 가운데 영역(.content)에 있고 패널 다음에 온다', () => {
  const layout = doc.querySelector('.layout');
  const kids = [...layout.children].map((c) => c.className);
  assert.deepEqual(kids, ['sidebar', 'content']);
  const content = layout.querySelector('.content');
  assert.ok(content.querySelector('#results'));
  assert.ok(content.querySelector('#message'));
});

test('넓은 화면(900px 이상)에서는 2열 그리드, 좁은 화면에서는 위아래로 쌓인다', () => {
  assert.match(css, /@media \(min-width:900px\)[\s\S]*?\.layout\s*\{[^}]*grid-template-columns/);
  const base = css.slice(0, css.indexOf('@media'));
  assert.doesNotMatch(base, /\.layout\s*\{[^}]*grid-template-columns/, '기본(좁은 화면)에는 열 분할이 없어야 한다');
});

test('왼쪽 패널 안의 선택 항목은 한 줄에 하나씩 쌓는다(넓은 화면에서도 4열로 나누지 않는다)', () => {
  const wide = css.slice(css.indexOf('@media (min-width:900px)'));
  assert.doesNotMatch(wide.slice(0, wide.indexOf('}\n') + 2), /\.row\s*\{[^}]*repeat\(4/);
});

test('결과 영역(.content) 안에 초기화 버튼이 있고 처음에는 숨겨져 있다', () => {
  const bar = doc.querySelector('.content #result-bar');
  assert.ok(bar, '#result-bar');
  assert.ok(bar.hidden);
  const btn = bar.querySelector('button#reset');
  assert.equal(btn.type, 'button');
  assert.match(btn.textContent, /초기화/);
});

test('출발 월: 선택창(트리거)과 달력 패널(연도 이동·완료)이 있고, 월 체크박스 컨테이너는 패널 안에 있다', () => {
  const trigger = doc.querySelector('#month-trigger');
  assert.ok(trigger);
  assert.equal(trigger.getAttribute('aria-expanded'), 'false');
  assert.equal(trigger.getAttribute('aria-controls'), 'month-panel');
  const panel = doc.querySelector('#month-panel');
  assert.ok(panel.querySelector('#months'));
  assert.ok(panel.querySelector('#year-prev') && panel.querySelector('#year-next') && panel.querySelector('#year-label'));
  assert.ok(panel.querySelector('#month-done'));
  for (const id of ['month-trigger', 'year-prev', 'year-next', 'month-done']) assert.equal(doc.querySelector('#' + id).type, 'button');
});

test('출발 월 패널은 모든 화면에서 접어 두고 한 해씩 보여 준다(조회 컬럼이 길어져 두 겹 스크롤이 생기지 않게)', () => {
  assert.doesNotMatch(css, /@media \(max-width:899px\)\s*\{[^@]*\.month-panel/, '좁은 화면 전용 규칙이 아니다');
  assert.match(css, /\.month-panel\s*\{[^}]*display:none/);
  assert.match(css, /\.month-panel\.open\s*\{[^}]*display:block/);
  assert.match(css, /\.month-year\s*\{[^}]*display:none/);
  assert.match(css, /\.month-year\.current\s*\{[^}]*display:block/);
  assert.match(css, /\.month-trigger\s*\{[^}]*display:flex/);
  assert.doesNotMatch(css, /\.month-trigger[^{]*\{[^}]*display:none/, '트리거를 숨기지 않는다');
  assert.match(css, /@media \(min-width:900px\)\s*\{[\s\S]*?\.month-grid \.chip span\s*\{[^}]*padding:\s*[5-9]px/, '넓은 화면에서는 칩을 촘촘하게');
});

test('선사 영역의 제목은 "선사 카테고리"', () => {
  const legends = [...doc.querySelectorAll('legend')].map((l) => l.textContent.trim());
  assert.ok(legends.includes('선사 카테고리'), legends.join(','));
  assert.ok(!legends.includes('선사'));
});

test('검색 결과에는 MSC·익스플로라저니스·디즈니 링크 카드를 보여 주지 않는다', () => {
  const app = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  assert.ok(!/options\.linkout/.test(app), 'app.js 가 options.linkout 을 결과에 쓰면 안 된다');
});

test('출발지는 여러 곳 선택: 단일 선택창 대신 버튼·펼침 패널·도시 칩 영역이 있다', () => {
  assert.equal(doc.querySelector('select#embark'), null);
  const trigger = doc.querySelector('button#embark-trigger');
  assert.ok(trigger, '출발지 버튼');
  assert.equal(trigger.getAttribute('aria-controls'), 'embark-panel');
  const panel = doc.querySelector('#embark-panel');
  assert.ok(panel && panel.hasAttribute('hidden'), '처음에는 접혀 있다');
  assert.ok(panel.querySelector('#embarks'), '도시 칩이 들어갈 자리');
  assert.ok(doc.querySelector('#embark-summary'));
  assert.ok(panel.querySelector('#embark-clear'));
  const app = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  assert.match(app, /getAll\('embark'\)/, '검색 조건에 여러 출발지를 담는다');
});

test('넓은 화면: 조회 컬럼을 왼쪽 끝으로 붙이고, 결과와의 간격·결과 폭을 넓힌다', () => {
  const gap = css.match(/@media \(min-width:900px\)[\s\S]*?\.layout\s*\{[^}]*gap:(\d+)px/);
  assert.ok(gap && Number(gap[1]) >= 32, '조회 컬럼과 결과 사이 간격 32px 이상');
  const mainW = css.match(/\nmain\s*\{[^}]*max-width:(\d+)px/);
  assert.ok(mainW && Number(mainW[1]) >= 1480, '전체 폭이 1480px 이상');
  assert.match(css, /@media \(min-width:900px\)[\s\S]*?\.brand-body\s*\{[^}]*minmax\((2[0-9]{2}|3[0-9]{2})px/, '카드 열 최소 폭');
});

test('조회 컬럼은 미색 배경으로 결과 영역과 구분되고, 결과 영역은 더 넓은 폭을 쓴다', () => {
  const root = css.match(/:root\s*\{([^}]*)\}/)[1];
  const cream = root.match(/--sidebar-bg:\s*#([0-9a-f]{6})/i);
  assert.ok(cream, '--sidebar-bg 변수');
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(cream[1].slice(i, i + 2), 16));
  assert.ok(r >= 240 && Math.max(r, g, b) - Math.min(r, g, b) <= 12, '밝고 차가운 회백색');
  assert.match(css, /\.panel\s*\{[^}]*background:[^;}]*var\(--sidebar-bg\)/);
  assert.match(css, /\.submit-bar\s*\{[^}]*background:var\(--sidebar-bg\)/, '고정 검색 막대도 같은 배경');
  assert.match(css, /@media \(min-width:900px\)[\s\S]*?\.sidebar\s*\{[^}]*border:1px solid/, '가장자리 선');
  const mainW = css.match(/\nmain\s*\{[^}]*max-width:(\d+)px/);
  assert.ok(mainW && Number(mainW[1]) >= 1800, '전체 폭 1800px 이상');
});

test('맨 위에 "크루즈 패키지" 구역이 따로 있고, 그 아래에 선사 카테고리가 온다', () => {
  const [first, second] = doc.querySelectorAll('#search-form > fieldset');
  assert.equal(first.querySelector('legend').textContent, '크루즈 패키지');
  assert.ok(first.querySelector('#packages'));
  assert.equal(second.querySelector('legend').textContent, '선사 카테고리');
  assert.ok(second.querySelector('#brands'));
});

test('지역·박수·선박의 제목은 숨은 기본 드롭다운을 누르지 않는다(label 로 감싸지 않는다)', () => {
  for (const id of ['region', 'nights', 'ship']) {
    const select = doc.querySelector('#' + id);
    assert.equal(select.closest('label'), null, id);
    assert.ok(doc.querySelector('#' + select.getAttribute('aria-labelledby')).textContent.trim());
  }
});

test('선사 카테고리가 조회 조건의 위쪽(출발 월보다 앞)에 있다', () => {
  const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  const iBrand = html.indexOf('id="brands"');
  assert.ok(iBrand > 0 && iBrand < html.indexOf('id="month-trigger"'), '선사 → 월 순서');
  assert.ok(iBrand < html.indexOf('id="region"'));
});

test('선사 카테고리는 공간을 적게 쓴다(칩이 가로로 나열되고 여백이 작다)', () => {
  const chips = css.match(/\n\.tier \.chips\s*\{([^}]*)\}/)[1];
  assert.match(chips, /padding:\s*(?:[4-8]px)\s+(?:[4-9]|1[0-2])px/, '세로 안쪽 여백 4~8px');
  assert.match(css, /\.tier\s*\{[^}]*display:grid/, '제목과 칩을 한 줄에');
});

test('선박 목록은 지역·출발지 선택에도 반응한다', () => {
  const app = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  assert.match(app, /shipsForSelection\(/);
  assert.match(app, /async function refreshShips/);
  assert.match(app, /\$\('#embarks'\)\.addEventListener\('change',[^\n]*refreshShips/);
  assert.match(app, /async function refreshEmbarks[\s\S]*?await refreshShips\(\)/, '출발지 갱신 뒤 선박을 갱신한다(지역·선사 변경 포함)');
});

test('선박 목록은 출발 월 선택에도 반응한다', () => {
  const app = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  assert.match(app, /\$\('#months'\)\.addEventListener\('change',[^\n]*refreshShips/);
  assert.match(app, /shipsForSelection\([^\n]*months/);
});

test('선박 목록은 박수 선택에도 반응한다', () => {
  const app = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  assert.match(app, /\$\('#nights'\)\.addEventListener\('change',[^\n]*refreshShips/);
  assert.match(app, /shipsForSelection\([^\n]*nights/);
});

test('조회 컬럼: 여백·칩·월 격자를 줄여 세로로 덜 길다', () => {
  const px = (re) => Number(re.exec(css)?.[1]);
  assert.ok(px(/\.panel\s*\{[^}]*padding:(\d+)px/) <= 18, '패널 위아래 여백');
  assert.ok(px(/\.panel fieldset\s*\{[^}]*margin:0 0 (\d+)px/) <= 16, '구역 간격');
  assert.ok(px(/\.panel fieldset\s*\{[^}]*padding-bottom:(\d+)px/) <= 16, '구역 아래 여백');
  assert.ok(px(/\.chip span\s*\{[^}]*padding:(\d+)px/) <= 6, '칩 높이');
  assert.match(css, /\.month-grid\s*\{[^}]*repeat\(6,minmax\(0,1fr\)\)/, '월 격자 6열(한 줄에 6개, 칸 크기 동일)');
  assert.ok(px(/\.row\s*\{[^}]*margin-bottom:(\d+)px/) <= 16, '선택 상자 줄 간격');
  assert.ok(px(/select\s*\{[^}]*padding:(\d+)px/) <= 9, '선택 상자 높이');
});

test('검색 버튼을 눌러 검색하면 결과가 보이도록 페이지 맨 위로 이동한다(조건 변경 자동 재검색은 제외)', () => {
  const app = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  assert.match(app, /function scrollToTop\(\)[\s\S]*?window\.scrollTo\(\{ top: 0 \}\)[\s\S]*?scrollIntoView/, '임베드(iframe)에서도 위쪽으로 보낸다');
  assert.match(app, /addEventListener\('submit', \(e\) => \{ e\.preventDefault\(\); run\(\)\.then\(scrollToResults\); \}\)/, '결과가 메뉴 아래에 있는 좁은 화면에서도 결과가 보이게 한다');
  assert.ok(doc.querySelector('#result-bar .cur-anchor'), '아임웹 상단 메뉴에 가리지 않는 자리');
  assert.ok(doc.querySelector('#result-bar #result-count'));
  assert.doesNotMatch(app, /addEventListener\('change', \(\) => \{[^}]*scrollToTop/);
});

test('임베드 모드: 좌우 여백·간격·조회 컬럼 폭을 줄여 결과 영역을 더 넓게 쓴다', () => {
  const block = (sel) => new RegExp(`${sel}\\s*\\{[^}]*\\}`).exec(css)?.[0] ?? '';
  assert.match(block('body\\.embed main'), /padding-left:\s*var\(--embed-gutter\)[^;]*;[^}]*padding-right:\s*var\(--embed-gutter\)/);
  assert.match(css, /@media \(min-width:900px\)\s*\{[\s\S]*?body\.embed \.layout\s*\{[^}]*grid-template-columns:\s*300px minmax\(0,1fr\)[^}]*gap:\s*24px/);
  assert.match(block('body\\.embed \\.brand-body'), /minmax\(300px,1fr\)/);
  assert.match(css, /@media \(min-width:1280px\)\s*\{[^@]*body\.embed \.brand-body\s*\{[^}]*grid-template-columns:\s*repeat\(3,minmax\(0,1fr\)\)/, '넓은 임베드는 3컬럼');
});

test('선택 상자(지역·박수·선박)는 직접 만든 드롭다운으로 바뀌고, 폼 초기화 때도 따라간다', () => {
  const app = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  assert.match(app, /import \{ enhanceSelect \} from '\.\/dropdown\.js'/);
  for (const id of ['region', 'nights', 'ship']) assert.match(app, new RegExp(`enhanceSelect\\(\\$\\('#${id}'\\)\\)`));
  assert.match(fs.readFileSync(new URL('../public/dropdown.js', import.meta.url), 'utf8'), /addEventListener\('reset'[\s\S]*?sync/);
  for (const k of ['dd-trigger', 'dd-menu', 'dd-group', 'dd-opt', 'dd-native']) assert.ok(css.includes(`.${k}`), k);
});
