// 긴 결과 목록을 한 번에 다 그리지 않고 묶음 단위로 그린다. 남은 개수가 적힌 "더 보기" 버튼으로 이어서 그린다.
export function appendPaged(container, items, renderItem, { pageSize = 24, doc = document } = {}) {
  let next = 0;
  let button = null;
  const draw = () => {
    const end = Math.min(next + pageSize, items.length);
    const frag = doc.createDocumentFragment();
    for (; next < end; next += 1) frag.appendChild(renderItem(items[next]));
    if (button) button.before(frag); else container.appendChild(frag);
    const left = items.length - next;
    if (!left) { button?.remove(); button = null; return; }
    if (!button) {
      button = doc.createElement('button');
      button.type = 'button';
      button.className = 'load-more';
      button.addEventListener('click', draw);
      container.appendChild(button);
    }
    button.textContent = `더 보기 (${left}개 남음)`;
  };
  draw();
}
