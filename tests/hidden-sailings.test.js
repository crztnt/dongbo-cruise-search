import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { dropHidden } from '../public/hidden-sailings.js';

test('숨기는 항차: 포낭 르 솔레알 부산→지룽만 빼고, 같은 상품번호의 다른 항로와 다른 부산 출발 일정은 남긴다', () => {
  const sail = (id, embark, disembark, ship = '르 솔레알', brand = 'ponant') => ({ brand, id, ship, embark, disembark });
  const data = dropHidden({ months: { '2027-05': { ok: true, results: [
    sail('BUELPA17VEM', '부산', '지룽'), sail('BUELPA17VEM', '부에노스아이레스', '라스팔마스', '르 리리알'),
    sail('PUSOSA8SJ', '부산', '오사카'), sail('KELOSA9', '지룽', '오사카'), sail('x', '부산, 대한민국', '지룽(대만)'),
  ] } } });
  assert.deepEqual(data.months['2027-05'].results.map((r) => r.disembark), ['라스팔마스', '오사카', '오사카']);
  assert.deepEqual(dropHidden({ months: ['2027-05'] }), { months: ['2027-05'] }, '다른 자료는 건드리지 않는다');
});

test('숨기는 항차: 화면이 일정 자료를 읽는 곳에서 뺀다', () => {
  const app = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  assert.match(app, /const getJson = [\s\S]{0,260}\.then\(dropHidden\)/);
});
