import test from 'node:test';
import assert from 'node:assert/strict';
import { embarkPorts, relocalizeData } from '../src/options.js';

const data = (rows) => ({ months: { '2027-01': { results: rows.slice(0, 2).map((embark) => ({ embark })) }, '2027-02': { results: rows.slice(2).map((embark) => ({ embark })) } } });

test('embarkPorts: 도시 이름 기준으로 중복 없이 한글(가나다) 먼저, 영어(ABC) 나중 순으로 모은다', () => {
  assert.deepEqual(embarkPorts(data(['시드니(호주)', 'Barcelona, Spain', '시드니, 호주', '마이애미, 플로리다'])),
    ['마이애미', '시드니', 'Barcelona']);
});

test('embarkPorts: 비어 있거나 이상한 값은 건너뛴다', () => {
  assert.deepEqual(embarkPorts({ months: { a: { results: [{ embark: '' }, {}, { embark: 'A, X' }] } } }), ['A']);
  assert.deepEqual(embarkPorts(null), []);
});

test('relocalizeData: 사전에 새로 생긴 항구는 한글로 바꾸고 이미 한글인 값은 그대로 둔다', () => {
  const d = { months: { m: { results: [{ embark: 'Miami, Florida, US', disembark: '시드니(호주)' }] } } };
  relocalizeData(d);
  assert.equal(d.months.m.results[0].embark, '마이애미, 플로리다');
  assert.equal(d.months.m.results[0].disembark, '시드니(호주)');
});

test('relocalizeData: 사전에 없는 표기도 도시 단위로 한글로 바꾼다', () => {
  const d = { months: { m: { results: [{ embark: 'Barcelona (Spain)', disembark: 'Nowhereville (X)' }] } } };
  relocalizeData(d);
  assert.equal(d.months.m.results[0].embark, '바르셀로나');
  assert.equal(d.months.m.results[0].disembark, 'Nowhereville (X)');
});
