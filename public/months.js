/** 이번 달부터 count 개월 목록(수집 범위 scripts/collect.mjs 의 --months 와 같게 유지: 폴고갱은 약 37개월 뒤까지 예약을 받는다) */
export function monthWindow(now = new Date(), count = 38) {
  let year = now.getFullYear();
  let month = now.getMonth() + 1;
  const list = [];
  for (let i = 0; i < count; i++) {
    list.push({ value: `${year}-${String(month).padStart(2, '0')}`, label: `${year}년 ${month}월`, year, month });
    month += 1;
    if (month > 12) { month = 1; year += 1; }
  }
  return list;
}

/** 연도별 12칸(1~12월) 달력으로 묶는다. 범위 밖의 달은 null. */
export function groupByYear(list) {
  const years = [];
  for (const m of list) {
    let y = years.find((x) => x.year === m.year);
    if (!y) { y = { year: m.year, slots: Array(12).fill(null) }; years.push(y); }
    y.slots[m.month - 1] = m;
  }
  return years;
}

/** 선택한 달을 한 줄로 요약(월 선택창에 표시) */
export function monthSummary(values) {
  if (!values.length) return '전체';
  const sorted = [...values].sort();
  const [y, m] = sorted[0].split('-').map(Number);
  const first = `${y}.${String(m).padStart(2, '0')}`;
  return sorted.length === 1 ? first : `${first} 외 ${sorted.length - 1}개`;
}
