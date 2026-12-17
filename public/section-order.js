// 결과가 없는(또는 조회에 실패한) 선사 구역은 맨 아래로 보낸다. 구역에 data-empty="1" 이 붙어 있으면 "결과 없음".
// 조회 중인 구역은 아직 모르므로 결과가 있는 쪽에 두고, 각 묶음 안의 원래 순서는 유지한다.
export function orderSections(container) {
  const secs = [...container.children];
  const withResults = secs.filter((s) => !s.dataset.empty);
  const empty = secs.filter((s) => s.dataset.empty);
  for (const s of [...withResults, ...empty]) container.appendChild(s);
}
