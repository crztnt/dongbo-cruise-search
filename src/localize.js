import { toKo } from './ko.js';

/** 표시용 한글명으로 바꾸고, 선박 필터용 원문은 shipKey 로 남긴다. */
export function localizeResult(r) {
  return {
    ...r,
    shipKey: r.ship,
    ship: toKo('ship', r.ship),
    embark: toKo('port', r.embark),
    disembark: toKo('port', r.disembark),
    departures: r.departures.map((d) => (d.ship ? { ...d, shipKey: d.ship, ship: toKo('ship', d.ship) } : d)),
  };
}
