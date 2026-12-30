// 질문이 바뀔 때 새 내용을 GSAP 로 차례로 띄운다. GSAP 가 없으면 CSS 의 기본 움직임이 그대로 쓰인다.
const PARTS = '.cur-trail, .cur-title, .cur-note, .cur-summary, .cur-year, .cur-theme, .cur-season, .cur-tier:not([data-reveal]), .cur-card:not([data-reveal]), .cur-edit, .cur-row > *, .brand h2, .brand .card';

export function mountMotion(host, body, { win = window, gsap = win.gsap } = {}) {
  if (!gsap || win.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  host.classList.add('gsap');
  new win.MutationObserver(() => {
    const box = body.firstElementChild;
    if (!box) return;
    const parts = [...box.querySelectorAll(PARTS)].slice(0, 18);
    box.classList.add('cur-entering');
    gsap.fromTo(parts,
      { opacity: 0, y: 26, scale: 0.96, filter: 'blur(8px)' },
      {
        opacity: 1, y: 0, scale: 1, filter: 'blur(0px)', duration: 0.7, ease: 'back.out(1.35)', stagger: 0.055,
        // 남겨 두면 커서 반응(translate·transform)을 덮어쓴다
        clearProps: 'transform,translate,rotate,scale,opacity,filter',
        onComplete: () => box.classList.remove('cur-entering'),
      });
  }).observe(body, { childList: true });
}
