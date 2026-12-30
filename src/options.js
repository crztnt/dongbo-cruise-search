import { toKo, toKoPortLoose } from './ko.js';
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
      if (r.shipKey) r.ship = toKo('ship', r.shipKey);
      for (const d of r.departures ?? []) if (d.shipKey) d.ship = toKo('ship', d.shipKey);
    }
  }
  return data;
}

/** 선택 목록에 디즈니를 넣는다(데이터가 없으면 그대로). 링크만 안내하던 선사 목록에서는 뺀다. */
export function withDisney(options, data) {
  const names = [...new Set(Object.values(data?.months ?? {}).flatMap((m) => m.results.map((r) => r.shipKey)))].sort();
  if (!names.length) return options;
  const ships = names.map((name) => ({ name, ko: toKo('ship', name) }));
  const disney = { id: 'disney', label: '디즈니크루즈라인', ships, embarks: embarkPorts(data), regions: regionKeysInData(data) };
  return { ...options, brands: [...options.brands.filter((b) => b.id !== 'disney'), disney], linkout: (options.linkout ?? []).filter((b) => b.id !== 'disney') };
}

/** 수집 데이터에 실제로 나온 지역 키(중복 없음). */
export function regionKeysInData(data) {
  const set = new Set();
  for (const m of Object.values(data?.months ?? {})) {
    for (const r of m.results ?? []) for (const k of r.regions ?? []) set.add(k);
  }
  return [...set];
}

/** 선박 목록에서, 수집 데이터에 운항 기록(상품 또는 출발일의 shipKey)이 있는 선박만 남긴다. */
export function shipsInData(data, ships) {
  const used = new Set();
  for (const m of Object.values(data?.months ?? {})) {
    for (const r of m.results ?? []) {
      if (r.shipKey) used.add(r.shipKey);
      for (const d of r.departures ?? []) if (d.shipKey) used.add(d.shipKey);
    }
  }
  return ships.filter((s) => used.has(s.name));
}
