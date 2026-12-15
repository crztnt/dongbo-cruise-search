// 선사 카테고리: 화면에서 선사를 등급별로 묶어 보여 준다. 새 선사가 생기면 여기에 추가한다.
const TIERS = [
  ['프리미엄', ['hal']],
  ['럭셔리', ['ponant', 'pg']],
  ['울트라럭셔리', ['sbn']],
];
const OTHER = '기타';

/** 선사 목록을 카테고리 순서로 묶는다(빈 카테고리는 제외, 분류에 없는 선사는 '기타'로 맨 끝). */
export function groupBrandsByTier(brands) {
  const byId = new Map(brands.map((b) => [b.id, b]));
  const used = new Set();
  const groups = TIERS.map(([label, ids]) => {
    const list = ids.filter((id) => byId.has(id)).map((id) => { used.add(id); return byId.get(id); });
    return { label, brands: list };
  });
  const rest = brands.filter((b) => !used.has(b.id));
  if (rest.length) groups.push({ label: OTHER, brands: rest });
  return groups.filter((g) => g.brands.length);
}
