// 선택한 선사들이 실제로 운항하는 지역만 골라 준다. 지역 정보가 없는 선사(예전 데이터)는 제한하지 않는다.
export function regionsForBrands(regions, brands, selectedIds) {
  const chosen = brands.filter((b) => selectedIds.includes(b.id));
  if (chosen.some((b) => !Array.isArray(b.regions))) return chosen.length ? regions : [];
  const allowed = new Set(chosen.flatMap((b) => b.regions));
  return regions.filter((r) => allowed.has(r.key));
}
