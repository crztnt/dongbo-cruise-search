// 사용법: node scripts/relocalize-itineraries.mjs
// 이미 수집된 public/data/itineraries/*.json 의 기항지에 최신 한글 사전(src/ports-ko.json)을 다시 적용한다(재수집 없음).
import fs from 'node:fs';
import path from 'node:path';
import { localizeItinerary } from '../src/itinerary.js';

const DIR = path.join(import.meta.dirname, '..', 'public', 'data', 'itineraries');
for (const f of fs.readdirSync(DIR).filter((n) => n.endsWith('.json'))) {
  const file = path.join(DIR, f);
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  let stops = 0, ko = 0;
  for (const [id, it] of Object.entries(data.items ?? {})) {
    if (!it?.stops) continue;
    const next = localizeItinerary({ ...it, stops: it.stops.map(({ portKo, ...s }) => s) });
    data.items[id] = next;
    for (const s of next.stops) { stops++; if (s.portKo) ko++; }
  }
  fs.writeFileSync(file, JSON.stringify(data));
  console.log(`${f}: 기항지 ${stops}곳 중 한글 ${ko}곳`);
}
