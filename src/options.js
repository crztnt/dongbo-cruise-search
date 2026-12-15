import { toKoPortLoose } from './ko.js';
import { embarkCity } from './snapshot.js';

/** 수집 데이터(여러 달)에 나온 출발지를 도시 이름 기준으로 중복 없이 모아 가나다·ABC 순으로 돌려준다. */
export function embarkPorts(data) {
  const set = new Set();
  for (const m of Object.values(data?.months ?? {})) {
    for (const r of m.results ?? []) if (typeof r.embark === 'string' && embarkCity(r.embark)) set.add(embarkCity(r.embark));
  }
  return [...set].sort((a, b) => a.localeCompare(b, 'ko'));
}

/** 이미 저장된 데이터의 출발·도착 항구를 최신 한글 사전으로 다시 바꾼다(한글인 값은 그대로). */
export function relocalizeData(data) {
  for (const m of Object.values(data?.months ?? {})) {
    for (const r of m.results ?? []) {
      if (r.embark) r.embark = toKoPortLoose(r.embark);
      if (r.disembark) r.disembark = toKoPortLoose(r.disembark);
    }
  }
  return data;
}
