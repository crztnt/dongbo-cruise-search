// 사용법: node scripts/refresh-options.mjs
// 이미 수집된 public/data/*.json 의 항구명을 최신 한글 사전으로 다시 바꾸고, options.json 의 출발지 목록을 갱신한다(재수집 없음).
import fs from 'node:fs';
import path from 'node:path';
import { toKo } from '../src/ko.js';
import { embarkPorts, regionKeysInData, relocalizeData, shipsInData } from '../src/options.js';

const DIR = path.join(import.meta.dirname, '..', 'public', 'data');
const optionsFile = path.join(DIR, 'options.json');
const options = JSON.parse(fs.readFileSync(optionsFile, 'utf8'));
for (const b of options.brands) {
  const file = path.join(DIR, `${b.id}.json`);
  if (!fs.existsSync(file)) continue;
  const data = relocalizeData(JSON.parse(fs.readFileSync(file, 'utf8')));
  fs.writeFileSync(file, JSON.stringify(data));
  b.embarks = embarkPorts(data);
  b.regions = regionKeysInData(data);
  b.ships = shipsInData(data, b.ships).map((s) => ({ ...s, ko: toKo('ship', s.name) }));
  console.log(`${b.id}: 출발지 ${b.embarks.length}곳`);
}
fs.writeFileSync(optionsFile, JSON.stringify(options));
