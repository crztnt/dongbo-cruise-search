// 커서를 따라 버튼·카드가 살짝 반응한다. 위치만 CSS 변수(--dx, --dy: -0.5~0.5)로 넘기고 모양은 curation.css 가 정한다.
const TARGETS = '.cur-btn, .cur-chip, .cur-brand, .cur-send, .cur-card, .cur-tier, .brand .card';

export function mountHover(host, win = window) {
  if (!win.matchMedia?.('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)').matches) return;
  host.addEventListener('pointermove', (e) => {
    const el = e.target.closest?.(TARGETS);
    if (!el) return;
    const box = el.getBoundingClientRect();
    if (!box.width || !box.height) return;
    el.style.setProperty('--dx', ((e.clientX - box.left) / box.width - 0.5).toFixed(2));
    el.style.setProperty('--dy', ((e.clientY - box.top) / box.height - 0.5).toFixed(2));
  });
  host.addEventListener('pointerout', (e) => {
    const el = e.target.closest?.(TARGETS);
    if (!el || el.contains(e.relatedTarget)) return;
    el.style.removeProperty('--dx');
    el.style.removeProperty('--dy');
  });
}
