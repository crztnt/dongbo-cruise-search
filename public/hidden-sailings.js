// 어떤 검색에도 보여 주지 않는 항차. 같은 상품번호를 다른 항로에도 쓰므로 번호가 아니라 배와 항로로 적는다.
const HIDDEN = [
  { brand: 'ponant', ship: '르 솔레알', from: '부산', to: '지룽' }, // 지도가 없는 이동 항해. 쇼핑몰의 포낭 패키지로 안내한다
];
const cityOf = (name) => String(name ?? '').split(/[,(]/)[0].trim();
const hidden = (r) => HIDDEN.some((h) => r.brand === h.brand && r.ship === h.ship && cityOf(r.embark) === h.from && cityOf(r.disembark) === h.to);

/** 선사별 일정 자료에서 숨기는 항차를 뺀다. 다른 자료는 그대로 돌려준다. */
export function dropHidden(data) {
  for (const m of Object.values(data?.months ?? {})) if (m?.results) m.results = m.results.filter((r) => !hidden(r));
  return data;
}
