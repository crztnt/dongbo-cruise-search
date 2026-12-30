// 기항지 좌표로 항해 지도(SVG)를 그린다. 육지 모양은 Natural Earth(퍼블릭 도메인).
// 항로는 육지를 피해 이은 참고용 선이며, 선사가 발표한 실제 항로가 아니다.
import fs from 'node:fs';

const W = 720;
const H = 480;
const RAD = Math.PI / 180;
let landCache = null;

/** 육지 외곽선 [[lon, lat], ...] 목록 */
export function loadLand() {
  if (!landCache) {
    const { rings } = JSON.parse(fs.readFileSync(new URL('./data/land-50m.json', import.meta.url), 'utf8'));
    landCache = rings.map((r) => {
      const pts = [];
      for (let i = 0; i < r.length; i += 2) pts.push([r[i] / 100, r[i + 1] / 100]);
      return pts;
    });
  }
  return landCache;
}

const mercY = (lat) => Math.log(Math.tan(Math.PI / 4 + (lat * RAD) / 2)) / RAD;

/** 다각형을 직사각형 범위로 자른다(Sutherland–Hodgman). */
function clip(pts, [x0, y0, x1, y1]) {
  const sides = [
    [(p) => p[0] >= x0, (a, b) => [x0, a[1] + ((b[1] - a[1]) * (x0 - a[0])) / (b[0] - a[0])]],
    [(p) => p[0] <= x1, (a, b) => [x1, a[1] + ((b[1] - a[1]) * (x1 - a[0])) / (b[0] - a[0])]],
    [(p) => p[1] >= y0, (a, b) => [a[0] + ((b[0] - a[0]) * (y0 - a[1])) / (b[1] - a[1]), y0]],
    [(p) => p[1] <= y1, (a, b) => [a[0] + ((b[0] - a[0]) * (y1 - a[1])) / (b[1] - a[1]), y1]],
  ];
  let out = pts;
  for (const [inside, cross] of sides) {
    const src = out;
    out = [];
    for (let i = 0; i < src.length; i++) {
      const a = src[(i + src.length - 1) % src.length];
      const b = src[i];
      if (inside(a) !== inside(b)) out.push(cross(a, b));
      if (inside(b)) out.push(b);
    }
    if (!out.length) return out;
  }
  return out;
}

const boxOf = (pts, pad = 0) => [
  Math.min(...pts.map((p) => p[0])) - pad, Math.min(...pts.map((p) => p[1])) - pad,
  Math.max(...pts.map((p) => p[0])) + pad, Math.max(...pts.map((p) => p[1])) + pad,
];

/** 범위를 격자로 나누고 육지 칸을 표시한다. */
function landGrid(land, box) {
  const cell = Math.max((box[2] - box[0]) / 260, (box[3] - box[1]) / 260, 0.02);
  const nx = Math.ceil((box[2] - box[0]) / cell);
  const ny = Math.ceil((box[3] - box[1]) / cell);
  const isLand = new Uint8Array(nx * ny);
  const rings = land.map((r) => clip(r, box)).filter((r) => r.length > 2);
  for (let y = 0; y < ny; y++) {
    const lat = box[1] + (y + 0.5) * cell;
    const xs = [];
    for (const r of rings) {
      for (let i = 0; i < r.length; i++) {
        const a = r[i];
        const b = r[(i + 1) % r.length];
        if ((a[1] > lat) !== (b[1] > lat)) xs.push(a[0] + ((lat - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
      }
    }
    xs.sort((p, q) => p - q);
    for (let i = 0; i + 1 < xs.length; i += 2) {
      const from = Math.max(0, Math.ceil((xs[i] - box[0]) / cell - 0.5));
      const to = Math.min(nx - 1, Math.floor((xs[i + 1] - box[0]) / cell - 0.5));
      for (let x = from; x <= to; x++) isLand[y * nx + x] = 1;
    }
  }
  return { box, cell, nx, ny, isLand };
}

const LAND_COST = 60; // 항구는 육지 칸에 놓일 수 있어 막지 않고, 아주 비싸게만 만든다

/** 두 항구 사이를 육지를 피해 잇는다(A*). */
function seaLeg(grid, from, to) {
  const { box, cell, nx, ny, isLand } = grid;
  const kx = Math.cos(((from[1] + to[1]) / 2) * RAD);
  const at = ([lon, lat]) => Math.min(ny - 1, Math.max(0, Math.floor((lat - box[1]) / cell))) * nx + Math.min(nx - 1, Math.max(0, Math.floor((lon - box[0]) / cell)));
  const start = at(from);
  const goal = at(to);
  const gx = goal % nx;
  const gy = (goal - gx) / nx;
  const cost = new Float64Array(nx * ny).fill(Infinity);
  const prev = new Int32Array(nx * ny).fill(-1);
  const heap = [[0, start]];
  const push = (e) => {
    let i = heap.push(e) - 1;
    while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; }
  };
  const pop = () => {
    const top = heap[0];
    const last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      for (let i = 0; ;) {
        let s = i;
        for (const c of [2 * i + 1, 2 * i + 2]) if (c < heap.length && heap[c][0] < heap[s][0]) s = c;
        if (s === i) break;
        [heap[s], heap[i]] = [heap[i], heap[s]];
        i = s;
      }
    }
    return top;
  };
  const done = new Uint8Array(nx * ny);
  cost[start] = 0;
  while (heap.length) {
    const [, n] = pop();
    if (n === goal) break;
    if (done[n]) continue;
    done[n] = 1;
    const x = n % nx;
    const y = (n - x) / nx;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const X = x + dx;
        const Y = y + dy;
        if ((!dx && !dy) || X < 0 || Y < 0 || X >= nx || Y >= ny) continue;
        const m = Y * nx + X;
        const c = cost[n] + Math.hypot(dx * kx, dy) * (isLand[m] ? LAND_COST : 1);
        if (c < cost[m]) { cost[m] = c; prev[m] = n; push([c + Math.hypot((X - gx) * kx, Y - gy), m]); }
      }
    }
  }
  const cells = [];
  for (let n = goal; n !== -1; n = prev[n]) cells.unshift(n);
  const pts = cells.map((n) => [box[0] + ((n % nx) + 0.5) * cell, box[1] + (Math.floor(n / nx) + 0.5) * cell]);
  pts[0] = from;
  pts[pts.length - 1] = to;
  // 격자 계단을 없앤다: 육지를 더 지나지 않으면 곧게 잇는다.
  const landOn = (a, b) => {
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])) / (cell / 2)));
    let hit = 0;
    for (let i = 0; i <= n; i++) hit += isLand[at([a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n])];
    return hit;
  };
  const out = [pts[0]];
  for (let i = 0; i < pts.length - 1;) {
    let j = Math.min(pts.length - 1, i + 120);
    for (; j > i + 1; j--) {
      let along = 0;
      for (let k = i; k < j; k++) along += landOn(pts[k], pts[k + 1]);
      if (landOn(pts[i], pts[j]) <= along / 2 && (along === 0 || landOn(pts[i], pts[j]) === 0 || i === 0 || j === pts.length - 1)) break;
    }
    out.push(pts[j]);
    i = j;
  }
  return out;
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const r1 = (n) => Math.round(n * 10) / 10;

/** 이름표가 서로 겹치지 않게 네 방향 중 빈자리를 고른다. */
function placeLabels(marks) {
  const boxes = marks.map((m) => [m.x - 13, m.y - 13, m.x + 13, m.y + 13]);
  const hits = (b) => boxes.filter((o) => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1]).length + (b[0] < 4 || b[2] > W - 4 || b[1] < 4 || b[3] > H - 4 ? 5 : 0);
  return marks.map((m) => {
    const w = [...m.label].reduce((n, c) => n + (c.charCodeAt(0) > 255 ? 18 : 10), 0);
    const options = [[m.x + 17, m.y - 11], [m.x - 17 - w, m.y - 11], [m.x - w / 2, m.y - 38], [m.x - w / 2, m.y + 16], [m.x + 12, m.y - 34], [m.x + 12, m.y + 12], [m.x - 12 - w, m.y - 34], [m.x - 12 - w, m.y + 12]];
    const scored = options.map(([x, y]) => { const b = [x, y, x + w, y + 22]; return { b, n: hits(b) }; });
    const best = scored.reduce((a, c) => (c.n < a.n ? c : a));
    boxes.push(best.b);
    return { ...m, lx: best.b[0], ly: best.b[1] + 17 };
  });
}

/**
 * 일정표 하나를 SVG 지도로 그린다. 기항지 하나라도 좌표(at)가 없으면 null.
 * @param {{port: string, portKo?: string, at?: [number, number]}[]} stops
 */
export function routeMapSvg(stops, land = loadLand()) {
  const calls = stops.filter((s) => s.port !== 'At Sea');
  if (!calls.length || calls.some((s) => !Array.isArray(s.at))) return null;
  const ports = calls.map((s) => s.at);
  const raw = boxOf(ports);
  const pad = Math.max(1.2, (raw[2] - raw[0]) * 0.35, (raw[3] - raw[1]) * 0.35);
  const grid = landGrid(land, boxOf(ports, pad));
  const legs = [];
  for (let i = 1; i < ports.length; i++) if (String(ports[i]) !== String(ports[i - 1])) legs.push(seaLeg(grid, ports[i - 1], ports[i]));

  // 화면 범위: 항로 전체에 여백을 두고 가로세로 비율을 맞춘다
  const pts = [...ports, ...legs.flat()].map(([x, y]) => [x, mercY(y)]);
  const b = boxOf(pts);
  const min = legs.length ? 1.6 : 9; // 기항 없이 돌아오는 항해는 출발 항구 주변을 넓게 보여 준다
  const scale = Math.min((W - 150) / Math.max(b[2] - b[0], min), (H - 110) / Math.max(b[3] - b[1], min * 0.7));
  const cx = (b[0] + b[2]) / 2;
  const cy = (b[1] + b[3]) / 2;
  const xy = ([lon, lat]) => [W / 2 + (lon - cx) * scale, H / 2 - (mercY(lat) - cy) * scale];

  const shapes = [];
  for (const ring of land) {
    const p = clip(ring.map(xy), [-6, -6, W + 6, H + 6]);
    const thin = p.filter((q, i) => !i || Math.hypot(q[0] - p[i - 1][0], q[1] - p[i - 1][1]) > 0.6);
    if (thin.length > 2) shapes.push(`M${thin.map((q) => q.map(r1).join(' ')).join('L')}Z`);
  }
  const line = legs.map((leg) => `M${leg.map((p) => xy(p).map(r1).join(' ')).join('L')}`).join('');

  const marks = [];
  let n = 0;
  calls.forEach((s, i) => {
    const [x, y] = xy(s.at);
    const end = i === 0 || i === calls.length - 1;
    const same = marks.find((m) => Math.hypot(m.x - x, m.y - y) < 1);
    const no = end ? null : ++n;
    if (same) { if (no) same.nos.push(no); same.end ||= end; } else marks.push({ x, y, end, nos: no ? [no] : [], label: s.portKo || s.port });
  });
  const dots = placeLabels(marks).map((m) => {
    const num = m.nos.join('·');
    const dot = m.end
      ? `<circle cx="${r1(m.x)}" cy="${r1(m.y)}" r="9" fill="#14181d" stroke="#fff" stroke-width="2.500"/><circle cx="${r1(m.x)}" cy="${r1(m.y)}" r="3" fill="#fff"/>`
      : `<circle cx="${r1(m.x)}" cy="${r1(m.y)}" r="11" fill="#2f5d62" stroke="#fff" stroke-width="2"/><text x="${r1(m.x)}" y="${r1(m.y + 4.5)}" text-anchor="middle" font-size="${num.length > 1 ? 10 : 13}" fill="#fff">${num}</text>`;
    return `${dot}<text x="${r1(m.lx)}" y="${r1(m.ly)}" font-size="18" fill="#14181d" stroke="#fff" stroke-width="4" stroke-linejoin="round" paint-order="stroke">${esc(m.label)}</text>`;
  }).join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="'Malgun Gothic','Apple SD Gothic Neo','Noto Sans KR',sans-serif" font-weight="700">`
    + `<rect width="${W}" height="${H}" fill="#dfebee"/>`
    + `<path d="${shapes.join('')}" fill="#f7f4ec" stroke="#c9c2b2" stroke-width="1" fill-rule="evenodd"/>`
    + (line ? `<path d="${line}" fill="none" stroke="#2f5d62" stroke-width="3" stroke-linejoin="round" stroke-linecap="round" stroke-dasharray="1 7"/>` : '')
    + `${dots}</svg>\n`;
}
