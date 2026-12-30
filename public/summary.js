// 여러 개를 고르는 선택창의 한 줄 요약: 전체 / 이름 / 이름 외 N개
export function selectionSummary(values) {
  if (!values.length) return '전체';
  return values.length === 1 ? values[0] : `${values[0]} 외 ${values.length - 1}개`;
}

/** 결과가 어떤 조건에 맞춘 것인지 알리는 문장. 고른 조건이 없으면 빈 글 */
export function matchText(terms, found = true) {
  const list = terms.filter(Boolean);
  if (!list.length) return '';
  return `선택하신 조건(${list.join(', ')})에 맞는 일정${found ? '입니다.' : '이 없습니다. 조건을 줄여 다시 검색해 주세요.'}`;
}
