// GitHub Pages 에 올릴 dist/ 를 만든다: public/ + 브라우저에서 쓰는 src 모듈.
import fs from 'node:fs';
import path from 'node:path';
const root = path.join(import.meta.dirname, '..');
const dist = path.join(root, 'dist');
fs.rmSync(dist, { recursive: true, force: true });
fs.cpSync(path.join(root, 'public'), dist, { recursive: true });
for (const f of ['snapshot.js', 'conditions.js', 'types.js', 'adapters/linkout.js', 'embark-regions.js', 'curation.js']) {
  fs.mkdirSync(path.dirname(path.join(dist, 'src', f)), { recursive: true });
  fs.copyFileSync(path.join(root, 'src', f), path.join(dist, 'src', f));
}
fs.writeFileSync(path.join(dist, '.nojekyll'), '');
console.log('dist ready');
