// 다음에 물을 질문을 고른다. 순서를 정해 두지 않고, 지금까지의 답과 남은 상품을 보고 그때그때 정한다.
//
// 답 a: { path, focus, theme, time, regions, nights, brand }
//   path  '여행 일정이 정해져 있나요?'의 답. 'month'(예) | 'theme'(아니오) | 'season'(언제가 좋은지 물은 고객) | null
//   focus 'regions' 면 어느 지역이 좋은지 물은 고객이다
//   나머지는 그 기준이 정해졌는지(true/false). AI 검색에서 말한 것도 답으로 친다.
//
// 질문을 더하려면 한 줄을 더하고, 화면(public/curation.js 의 ask)에 같은 이름의 질문을 만든다.
//   open   아직 물어야 하는가
//   stage  1: 다음 갈래를 정하는 질문  2: 상품을 좁히는 질문(물어볼 가치가 큰 것부터)  3: 좁힌 뒤에 견주는 질문
export const QUESTIONS = [
  { key: 'decided', stage: 1, open: (a) => !a.path && !a.time && !a.theme },
  { key: 'theme', stage: 1, open: (a) => a.path === 'theme' && !a.theme },
  { key: 'month', stage: 1, open: (a) => a.path === 'month' && !a.time },
  { key: 'season', stage: (a) => (a.path === 'season' ? 1 : 2), open: (a) => a.path !== 'month' && !a.time },
  { key: 'regions', stage: (a) => (a.focus === 'regions' ? 1 : 2), open: (a) => !a.regions },
  { key: 'nights', stage: 2, open: (a) => !a.nights },
  { key: 'brand', stage: 3, open: (a) => !a.brand && !a.theme },
];

/**
 * 물어볼 가치(0~1). 상품이 여러 보기에 고르게 나뉠수록 1, 한 보기에 몰려 있거나 보기가 하나뿐이면 0에 가깝다.
 * 보기 수로 나누어, 보기가 많은 질문(지역)이 늘 먼저 나오지 않게 한다.
 */
export function worth(counts = []) {
  const live = counts.filter(Boolean);
  const total = live.reduce((a, b) => a + b, 0);
  if (live.length < 2) return 0;
  return (1 - live.reduce((a, b) => a + (b / total) ** 2, 0)) / (1 - 1 / live.length);
}

/** @param {Record<string, number[]>} counts 질문별로 보기마다 남는 상품 수 */
export function nextQuestion(a, counts = {}) {
  const stage = (q) => (typeof q.stage === 'function' ? q.stage(a) : q.stage);
  const open = QUESTIONS.filter((q) => q.open(a));
  const now = Math.min(...open.map(stage));
  const list = open.filter((q) => stage(q) === now);
  if (now !== 2) return list[0]?.key ?? null;
  // 비기면 목록에 적은 순서
  return list.reduce((best, q) => (worth(counts[q.key]) > worth(counts[best.key]) + 1e-9 ? q : best)).key;
}
