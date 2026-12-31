// 선사 카테고리: 화면에서 선사를 등급별로 묶어 보여 준다. 새 선사가 생기면 여기에 추가한다.
const TIERS = [
  ['컨템포러리', 'contemporary', ['msc']],
  ['프리미엄', 'premium', ['hal', 'disney']],
  ['럭셔리', 'luxury', ['ponant', 'pg']],
  ['울트라럭셔리', 'ultra', ['sbn']],
];
// 일정 자료 없이 쇼핑몰 패키지만 있는 선사. 지역과 출발지는 패키지에서 채운다.
export const MSC = { id: 'msc', label: 'MSC크루즈', regions: ['northern-europe', 'asia'], embarks: ['인천', '코펜하겐'], ships: [] };

/** 선사 id 의 등급 키(premium/luxury/ultra). 분류에 없으면 null. 결과 카드가 등급별 질감을 입는 데 쓴다. */
export function tierKeyOf(brandId) {
  return TIERS.find(([, , ids]) => ids.includes(brandId))?.[1] ?? null;
}

const OTHER = '기타';
const OTHER_KEY = 'other';

/** 선사 목록을 카테고리 순서로 묶는다(빈 카테고리는 제외, 분류에 없는 선사는 '기타'로 맨 끝). */
export function groupBrandsByTier(brands) {
  const byId = new Map(brands.map((b) => [b.id, b]));
  const used = new Set();
  const groups = TIERS.map(([label, key, ids]) => {
    const list = ids.filter((id) => byId.has(id)).map((id) => { used.add(id); return byId.get(id); });
    return { label, key, brands: list };
  });
  const rest = brands.filter((b) => !used.has(b.id));
  if (rest.length) groups.push({ label: OTHER, key: OTHER_KEY, brands: rest });
  return groups.filter((g) => g.brands.length);
}
