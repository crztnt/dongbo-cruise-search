// 카테고리 설명을 화면에 들어올 때 차례로 띄운다. 모양과 움직임은 curation.css 의 .reveal / .in / .w 가 정한다.
function splitWords(node) {
  const doc = node.ownerDocument;
  let i = 0;
  const parts = node.textContent.split(/(\s+)/).filter(Boolean).map((part) => {
    if (/^\s+$/.test(part)) return doc.createTextNode(part);
    const span = doc.createElement('span');
    span.className = 'w';
    span.style.setProperty('--i', String(i++));
    span.textContent = part;
    return span;
  });
  node.replaceChildren(...parts);
}

export function mountReveal(box, win) {
  if (!win?.IntersectionObserver || win.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  const seen = new win.IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      e.target.classList.add('in');
      seen.unobserve(e.target);
    }
  }, { threshold: 0.15 });
  for (const section of box.querySelectorAll('[data-reveal]')) {
    section.querySelectorAll('[data-words]').forEach(splitWords);
    section.classList.add('reveal');
    seen.observe(section);
  }
}
