import test from 'node:test';
import assert from 'node:assert/strict';
import { nightsInBucket, isValidMonth, parseQuery, REGIONS } from '../src/conditions.js';
import { BRANDS } from '../src/types.js';

test('nightsInBucket respects bucket boundaries', () => {
  assert.equal(nightsInBucket(7, 'N1_7'), true);
  assert.equal(nightsInBucket(8, 'N1_7'), false);
  assert.equal(nightsInBucket(10, 'N8_10'), true);
  assert.equal(nightsInBucket(11, 'N8_10'), false);
  assert.equal(nightsInBucket(13, 'N11_13'), true);
  assert.equal(nightsInBucket(14, 'N14_PLUS'), true);
  assert.equal(nightsInBucket(30, 'N14_PLUS'), true);
  assert.equal(nightsInBucket(5, null), true);
});

test('isValidMonth accepts YYYY-MM only', () => {
  assert.equal(isValidMonth('2027-03'), true);
  assert.equal(isValidMonth('2027-13'), false);
  assert.equal(isValidMonth('2027-00'), false);
  assert.equal(isValidMonth('abc'), false);
});

test('parseQuery converts params into a SearchQuery', () => {
  const q = parseQuery(new URLSearchParams('months=2027-01,2027-02&nights=N8_10&brands=hal,pg'));
  assert.deepEqual(q, { months: ['2027-01', '2027-02'], region: null, ship: null, embark: null, brands: ['hal', 'pg'], nights: 'N8_10' });
});

test('parseQuery defaults brands to all four', () => {
  const q = parseQuery(new URLSearchParams(''));
  assert.deepEqual(q.brands, BRANDS);
  assert.deepEqual(q.months, []);
  assert.equal(q.nights, null);
});

test('parseQuery rejects invalid values', () => {
  assert.throws(() => parseQuery(new URLSearchParams('nights=XX')), /invalid-query/);
  assert.throws(() => parseQuery(new URLSearchParams('months=2027-99')), /invalid-query/);
  assert.throws(() => parseQuery(new URLSearchParams('brands=msc')), /invalid-query/);
  assert.throws(() => parseQuery(new URLSearchParams('region=nowhere')), /invalid-query/);
});

test('REGIONS have slug keys and Korean labels', () => {
  assert.ok(REGIONS.length >= 5);
  for (const r of REGIONS) { assert.match(r.key, /^[a-z-]+$/); assert.match(r.ko, /[가-힣]/); }
});

test('parseQuery reads an optional embark port', () => {
  assert.equal(parseQuery(new URLSearchParams('embark=시드니(호주)')).embark, '시드니(호주)');
  assert.equal(parseQuery(new URLSearchParams('')).embark, null);
});
