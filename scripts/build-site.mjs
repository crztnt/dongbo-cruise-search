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
// 배경과 모션에 쓰는 라이브러리(압축본)를 함께 올린다
fs.mkdirSync(path.join(dist, 'vendor'), { recursive: true });
for (const f of ['three/build/three.module.min.js', 'gsap/dist/gsap.min.js']) {
  fs.copyFileSync(path.join(root, 'node_modules', f), path.join(dist, 'vendor', path.basename(f)));
}
fs.writeFileSync(path.join(dist, '.nojekyll'), '');
console.log('dist ready');
