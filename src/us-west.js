// "미서부": 미국 서부 연안과 멕시코 리비에라를 도는 항차. 선사 사이트에는 이 구분이 없어
// (중남미·기타 등으로 흩어져 있다) 항차 이름과 출도착 항구로 판정해 붙인다.
import { embarkCity } from './snapshot.js';

export const DERIVED_REGIONS = ['us-west']; // 선사 조회가 아니라 여기서 붙이는 지역

const PORTS = new Set(['샌디에이고', '로스앤젤레스', '롱비치', '샌프란시스코', '시애틀', '밴쿠버', '카보산루카스', '푸에르토바야르타', '라파스']);
const COAST = /MEXICAN RIVIERA|BAJA|SEA OF CORTEZ|CALIFORNIA|PACIFIC COAST|WINE COUNTRY/i;
const ELSEWHERE = /ALASKA|HAWAII|TAHITI|PANAMA|INCA|JAPAN/i; // 연안을 지나지만 다른 곳이 목적지인 항차
const REPLACED = new Set(['latin-america', 'other', 'alaska']); // 미서부가 대신하는 분류

export function tagUsWest(result) {
  const coastal = COAST.test(result.name) && !ELSEWHERE.test(result.name)
    && PORTS.has(embarkCity(result.embark)) && PORTS.has(embarkCity(result.disembark));
  if (!coastal) return result;
  return { ...result, regions: [...(result.regions ?? []).filter((k) => !REPLACED.has(k) && k !== 'us-west'), 'us-west'] };
}
