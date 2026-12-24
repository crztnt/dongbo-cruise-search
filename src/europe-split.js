// 홀랜드아메리카는 유럽을 한 묶음으로 제공해 같은 일정이 지중해와 북유럽 양쪽에 붙는다.
// 그런 일정은 출항 도시로 나누고, 유럽 밖에서 출항하면(대서양 횡단) 도착 도시로 나눈다.
import { embarkRegion } from './embark-regions.js';
import { embarkCity } from './snapshot.js';

const BY_PORT_GROUP = { '지중해(유럽)': 'mediterranean', '북·서유럽': 'northern-europe' };
const EUROPE = Object.values(BY_PORT_GROUP);
const regionOfPort = (port) => BY_PORT_GROUP[embarkRegion(embarkCity(port))];

export function splitEurope(result) {
  if (!EUROPE.every((k) => result.regions?.includes(k))) return result;
  const keep = regionOfPort(result.embark) ?? regionOfPort(result.disembark);
  if (!keep) return result;
  return { ...result, regions: result.regions.filter((k) => k === keep || !EUROPE.includes(k)) };
}
