// 여러 개를 고르는 선택창의 한 줄 요약: 전체 / 이름 / 이름 외 N개
export function selectionSummary(values) {
  if (!values.length) return '전체';
  return values.length === 1 ? values[0] : `${values[0]} 외 ${values.length - 1}개`;
}
