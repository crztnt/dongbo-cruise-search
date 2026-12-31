// 2027 추천 패키지: 선사 카테고리 맨 아래의 바로가기. 고르면 아래 조건 칸(출발 월·지역·출발지)을 대신 채운다.
export const PACKAGE_GROUP = {
  label: '2027 추천 패키지',
  key: 'package',
  year: '2027',
  items: [
    { id: 'alaska', label: '알래스카', region: 'alaska' },
    { id: 'northern-europe', label: '북유럽', region: 'northern-europe' },
    { id: 'tahiti', label: '타히티', region: 'south-pacific' },
    { id: 'korea', label: '국내출발', embarks: ['부산', '인천', '제주', '서귀포', '여수', '속초', '포항', '서울'] },
  ],
};

const inYear = (m) => m.startsWith(`${PACKAGE_GROUP.year}-`);

/** 패키지가 채울 조건. 선택을 풀면(null) 모두 비운다. months 는 화면에서 고를 수 있는 달. */
export function packageConditions(p, months) {
  return { region: p?.region ?? '', months: p ? months.filter(inYear) : [], embarks: p?.embarks ?? [] };
}

/** 고객이 조건을 바꾼 뒤에도 이 패키지라고 할 수 있는가. 그 안에서 더 좁힌 것은 괜찮다. */
export function stillFits(p, now) {
  if (now.region !== (p.region ?? '') || !now.months.length || !now.months.every(inYear)) return false;
  return !p.embarks || (now.embarks.length > 0 && now.embarks.every((e) => p.embarks.includes(e)));
}
