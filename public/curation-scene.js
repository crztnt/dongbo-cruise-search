// 큐레이션 배경: 밤바다, 별, 그리고 포인터를 따라 도는 등대 빛줄기. 그림만 그리며 화면 동작에는 관여하지 않는다.
export function mountScene(canvas, host, win = window) {
  const ctx = canvas.getContext?.('2d');
  if (!ctx) return;
  const still = win.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  let w = 0, h = 0, angle = -1.2, target = null, stars = [];

  function resize() {
    const box = host.getBoundingClientRect();
    if (!box.width) return;
    const ratio = Math.min(win.devicePixelRatio || 1, 2);
    // 결과 목록이 길어져도 그림 크기는 화면 높이를 넘기지 않는다
    w = box.width; h = Math.min(box.height, 900);
    canvas.width = w * ratio; canvas.height = h * ratio;
    canvas.style.height = `${h}px`;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    stars = Array.from({ length: Math.round(w / 12) }, (_, i) => ({
      x: (i * 97.3) % w, y: ((i * 53.9) % (h * 0.62)), r: 0.5 + (i % 3) * 0.45, p: i % 7,
    }));
    draw(0);
  }

  function beam(x, y, a, spread, alpha) {
    const len = Math.hypot(w, h);
    const g = ctx.createRadialGradient(x, y, 0, x, y, len);
    g.addColorStop(0, `rgba(190,255,240,${alpha})`);
    g.addColorStop(1, 'rgba(111,227,210,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.arc(x, y, len, a - spread, a + spread);
    ctx.fill();
  }

  function draw(t) {
    ctx.clearRect(0, 0, w, h);
    const horizon = h * 0.76;
    for (const s of stars) {
      ctx.fillStyle = `rgba(234,244,246,${0.3 + 0.35 * Math.abs(Math.sin(t / 1400 + s.p))})`;
      ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, 7); ctx.fill();
    }
    const x = w * 0.86, y = horizon - 26;
    const sweep = -Math.PI / 2 + Math.sin(t / 3600) * 1.35 - 0.2;
    angle += ((target ?? sweep) - angle) * 0.04;
    // 등대
    ctx.fillStyle = '#04121b';
    ctx.beginPath(); ctx.moveTo(x - 11, horizon); ctx.lineTo(x - 6, y); ctx.lineTo(x + 6, y); ctx.lineTo(x + 11, horizon); ctx.fill();
    ctx.fillStyle = '#f2b76b';
    ctx.beginPath(); ctx.arc(x, y - 3, 4.5, 0, 7); ctx.fill();
    // 물결
    for (let i = 0; i < 9; i += 1) {
      const base = horizon + i * i * 2.6 + i * 6;
      ctx.strokeStyle = `rgba(111,227,210,${0.28 - i * 0.022})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let px = 0; px <= w; px += 14) {
        const py = base + Math.sin(px / (46 + i * 13) + t / (900 + i * 110) + i) * (1.4 + i * 0.7);
        if (px) ctx.lineTo(px, py); else ctx.moveTo(px, py);
      }
      ctx.stroke();
    }
    // 빛줄기는 마지막에 그려 등대와 물결 앞으로 비치게 한다
    ctx.globalCompositeOperation = 'lighter';
    beam(x, y, angle, 0.16, 0.2);
    beam(x, y, angle, 0.05, 0.22);
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#fff1d6';
    ctx.beginPath(); ctx.arc(x, y - 3, 3, 0, 7); ctx.fill();
  }

  host.addEventListener('pointermove', (e) => {
    const box = canvas.getBoundingClientRect();
    target = Math.atan2(e.clientY - box.top - (h * 0.76 - 26), e.clientX - box.left - w * 0.86);
  });
  host.addEventListener('pointerleave', () => { target = null; });
  if (win.ResizeObserver) new win.ResizeObserver(resize).observe(host); else resize();
  if (still) return;
  const loop = (t) => {
    if (!host.hidden && w) draw(t);
    win.requestAnimationFrame(loop);
  };
  win.requestAnimationFrame(loop);
}
