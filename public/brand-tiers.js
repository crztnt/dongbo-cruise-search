// 선사 카테고리: 화면에서 선사를 등급별로 묶어 보여 준다. 새 선사가 생기면 여기에 추가한다.
const TIERS = [
  ['프리미엄', 'premium', ['hal', 'disney']],
  ['럭셔리', 'luxury', ['ponant', 'pg']],
  ['울트라럭셔리', 'ultra', ['sbn']],
];
/** 선사 id 의 등급 키(premium/luxury/ultra). 분류에 없으면 null. 결과 카드가 등급별 질감을 입는 데 쓴다. */
export function tierKeyOf(brandId) {
  return TIERS.find(([, , ids]) => ids.includes(brandId))?.[1] ?? null;
}

// 일정 조회 없이 이름과 공식 사이트 링크만 보여 주는 선사. 조회 기능은 따로 만들 예정.
export const SHOWCASE_BRANDS = [
  { id: 'disney', label: '디즈니 크루즈 라인', tier: 'premium', url: 'https://disneycruise.disney.go.com/cruises-destinations/list/' },
];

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
