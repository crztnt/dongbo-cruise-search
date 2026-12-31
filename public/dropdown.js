// <select> 를 깔끔한 맞춤 드롭다운으로 바꿔 준다. 원래 select 는 값 저장·폼 전송용으로 남겨 두고 화면에서만 숨긴다.
// 옵션이 다시 채워지거나(MutationObserver) 값이 코드로 바뀌면 sync() 로 화면을 맞춘다.
const CHEVRON = '<svg viewBox="0 0 12 8" width="12" height="8" aria-hidden="true"><path d="M1 1.5 6 6.5 11 1.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const CHECK = '<svg viewBox="0 0 12 10" width="12" height="10" aria-hidden="true"><path d="M1 5.2 4.4 8.6 11 1.4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
let uid = 0;

export function enhanceSelect(select) {
  const doc = select.ownerDocument;
  const win = doc.defaultView;
  const id = `dd-${++uid}`;
  const wrap = doc.createElement('div');
  wrap.className = 'dd';
  select.classList.add('dd-native');
  select.tabIndex = -1;
  select.setAttribute('aria-hidden', 'true');
  select.after(wrap);
  wrap.appendChild(select);

  const trigger = doc.createElement('button');
  trigger.type = 'button';
  trigger.className = 'dd-trigger';
  trigger.setAttribute('aria-haspopup', 'listbox');
  trigger.setAttribute('aria-expanded', 'false');
  trigger.setAttribute('aria-controls', id);
  const label = doc.createElement('span');
  label.className = 'dd-label';
  label.id = `${id}-value`;
  // 제목은 label 태그가 아니라 aria-labelledby 로 잇는다. label 로 감싸면 항목을 누를 때 숨은 기본 드롭다운까지 눌린다.
  const title = select.getAttribute('aria-labelledby');
  if (title) trigger.setAttribute('aria-labelledby', `${title} ${label.id}`);
  const caret = doc.createElement('span');
  caret.className = 'dd-caret';
  caret.innerHTML = CHEVRON;
  trigger.append(label, caret);

  const menu = doc.createElement('div');
  menu.className = 'dd-menu';
  menu.hidden = true;
  const list = doc.createElement('div');
  list.className = 'dd-list';
  list.id = id;
  list.setAttribute('role', 'listbox');
  // 출발 월처럼 고른 뒤에도 열어 두고 완료를 눌러 닫는다
  const done = doc.createElement('button');
  done.type = 'button';
  done.className = 'dd-done';
  done.textContent = '완료';
  menu.append(list, done);
  wrap.append(trigger, menu);

  let active = -1;
  const items = () => [...menu.querySelectorAll('[role=option]')];

  function sync() {
    const sel = select.options[select.selectedIndex];
    label.textContent = sel ? sel.textContent : '';
    label.classList.toggle('dd-placeholder', !select.value);
    const scrolled = list.scrollTop;
    list.replaceChildren();
    const add = (o, parent) => {
      const li = doc.createElement('div');
      li.className = 'dd-opt';
      li.setAttribute('role', 'option');
      li.dataset.value = o.value;
      li.setAttribute('aria-selected', String(o === sel));
      const t = doc.createElement('span');
      t.textContent = o.textContent;
      const c = doc.createElement('span');
      c.className = 'dd-check';
      c.innerHTML = CHECK;
      li.append(t, c);
      parent.appendChild(li);
    };
    for (const node of select.children) {
      if (node.tagName === 'OPTGROUP') {
        const g = doc.createElement('div');
        g.className = 'dd-group';
        g.textContent = node.label;
        g.setAttribute('role', 'presentation');
        list.appendChild(g);
        for (const o of node.children) add(o, list);
      } else if (node.tagName === 'OPTION') add(node, list);
    }
    list.scrollTop = scrolled; // 열어 둔 채 고르면 보던 자리를 지킨다
    active = items().findIndex((e) => e.getAttribute('aria-selected') === 'true');
  }

  function highlight(i) {
    const all = items();
    if (!all.length) return;
    active = (i + all.length) % all.length;
    all.forEach((e, k) => e.classList.toggle('dd-active', k === active));
    all[active].scrollIntoView?.({ block: 'nearest' });
  }

  function open() {
    if (!menu.hidden) return;
    menu.hidden = false;
    trigger.setAttribute('aria-expanded', 'true');
    // 아래 공간이 모자라면(검색 막대·화면 끝) 위로 펼친다
    const r = trigger.getBoundingClientRect();
    const room = (win.innerHeight || 0) - r.bottom - 90;
    wrap.classList.toggle('dd-up', room < Math.min(menu.scrollHeight, 340) && r.top > room);
    highlight(Math.max(active, 0));
  }
  function close() {
    menu.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
    items().forEach((e) => e.classList.remove('dd-active'));
  }
  function choose(i) {
    const li = items()[i];
    if (!li) return;
    if (select.value !== li.dataset.value) {
      select.value = li.dataset.value;
      select.dispatchEvent(new win.Event('change', { bubbles: true }));
    }
    sync();
    trigger.focus?.();
  }

  trigger.addEventListener('click', () => (menu.hidden ? open() : close()));
  menu.addEventListener('click', (e) => {
    e.preventDefault(); // label 안에 넣어 쓰더라도 숨은 기본 드롭다운이 눌리지 않게 한다
    if (e.target === done) { close(); trigger.focus?.(); return; }
    const li = e.target.closest?.('[role=option]');
    if (li) choose(items().indexOf(li));
  });
  trigger.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { close(); return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (menu.hidden) open(); else highlight(active + (e.key === 'ArrowDown' ? 1 : -1));
    } else if (e.key === 'Enter' || e.key === ' ') {
      if (!menu.hidden) { e.preventDefault(); choose(active); close(); }
    } else if (e.key === 'Tab') close();
  });
  // 고르면 목록을 다시 그려 누른 항목이 이미 화면에 없을 수 있으므로, 누를 때의 경로로 안팎을 가린다
  doc.addEventListener('click', (e) => { if (!e.composedPath().includes(wrap)) close(); });

  new win.MutationObserver(sync).observe(select, { childList: true, subtree: true, characterData: true });
  select.addEventListener('change', sync);
  select.form?.addEventListener('reset', () => win.setTimeout(sync, 0));
  sync();
  return { sync, close, open };
}
