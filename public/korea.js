// 지역 "국내출발": 한국 항구에서 출발하는 일정. 선사 자료에는 없는 지역이라 출발지를 보고 붙인다.
export const KOREA = { key: 'korea', ko: '국내출발' };
// 출발지에 늘 보여 주는 도시. 인천은 지금 쇼핑몰 상품(MSC)에만, 부산은 포낭 일정과 상품에 있다.
const CITIES = ['인천', '부산'];
export const PORTS = [...CITIES, '제주', '서귀포', '여수', '속초', '포항'];
const cityOf = (name) => String(name ?? '').split(/[,(]/)[0].trim();

/** 선사별 일정 자료에서 한국 출발 항차에 지역 "국내출발"을 붙인다. 다른 자료는 그대로 돌려준다. */
export function tagKorea(data) {
  for (const m of Object.values(data?.months ?? {})) {
    for (const r of m?.results ?? []) {
      if (PORTS.includes(cityOf(r.embark)) && !r.regions?.includes(KOREA.key)) r.regions = [...(r.regions ?? []), KOREA.key];
    }
  }
  return data;
}

/** 지역 목록 맨 앞에 국내출발을 넣는다. 고른 선사 가운데 한국에서 출발하는 곳이 없으면 넣지 않는다. */
export function withKorea(regions, brands, selectedIds) {
  const sails = brands.some((b) => selectedIds.includes(b.id) && (b.embarks ?? []).some((e) => PORTS.includes(cityOf(e))));
  return sails || (selectedIds.length && selectedIds.length === brands.length) ? [KOREA, ...regions] : regions;
}

/** 국내출발을 골랐을 때의 출발지 구역. ports: 자료에 있는 한국 출발 도시 */
export const koreaEmbarks = (ports) => [{ label: KOREA.ko, cities: [...new Set([...CITIES, ...ports])] }];
