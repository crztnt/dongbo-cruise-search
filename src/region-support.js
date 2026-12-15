// 선사별로 조회할 수 있는 지역 키. 지원하지 않는 지역을 조회하면 필터 없이 전체가 잡히므로 수집 때 건너뛴다.
import { CARNIVAL } from './adapters/carnival.js';
import { PONANT_REGION_CODES } from './adapters/ponant.js';

export function supportedRegionKeys(brand) {
  const map = CARNIVAL[brand]?.regions ?? PONANT_REGION_CODES;
  return Object.keys(map);
}
