// 빌드된 dist/ 를 로컬에서 미리 본다: npm run preview → http://localhost:4173
import express from 'express';
import path from 'node:path';
express().use(express.static(path.join(import.meta.dirname, '..', 'dist'))).listen(4173, () => console.log('http://localhost:4173'));
