// 동보항공 쇼핑몰의 추천 패키지 상품을 public/data/packages.json 으로 저장한다. 실패하면 기존 파일을 그대로 둔다.
import fs from 'node:fs';
import path from 'node:path';
import { PACKAGE_PAGE, parsePackages, parseRoute } from '../src/packages.js';

const file = path.join(import.meta.dirname, '..', 'public', 'data', 'packages.json');
async function page(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`${url} 응답 ${res.status}`);
  return res.text();
}

const items = parsePackages(await page(PACKAGE_PAGE));
if (!items.length) throw new Error('읽은 상품이 없어 기존 파일을 그대로 둡니다');
const before = new Map((fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')).items : []).map((i) => [i.id, i]));
for (const item of items) {
  await new Promise((r) => setTimeout(r, 500));
  item.route = await page(item.url).then(parseRoute).catch(() => before.get(item.id)?.route ?? null);
}
fs.writeFileSync(file, `${JSON.stringify({ fetchedAt: new Date().toISOString(), items }, null, 1)}\n`);
console.log('추천 패키지', JSON.stringify(Object.groupBy(items, (i) => i.group), (k, v) => (Array.isArray(v) ? v.length : v)));
