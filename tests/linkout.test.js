import test from 'node:test';
import assert from 'node:assert/strict';
import { linkFor, LINKOUT_BRANDS } from '../src/adapters/linkout.js';

const q = { months: [], region: null, ship: null, brands: [], nights: null };

test('every brand has an https official search link', () => {
  for (const b of ['hal', 'sbn', 'ponant', 'pg', 'msc', 'disney', 'explora']) {
    assert.match(linkFor(b, q), /^https:\/\//, b);
  }
});

test('links point at each official site', () => {
  assert.match(linkFor('hal', q), /hollandamerica\.com/);
  assert.match(linkFor('sbn', q), /seabourn\.com/);
  assert.match(linkFor('ponant', q), /au\.ponant\.com/);
  assert.match(linkFor('pg', q), /pgcruises\.com/);
  assert.match(linkFor('msc', q), /msccruises\.com/);
  assert.match(linkFor('explora', q), /explorajourneys\.com/);
});

test('disney link carries the chosen months in its hash', () => {
  const url = linkFor('disney', { ...q, months: ['2027-01', '2027-02', '2027-03'] });
  assert.ok(url.startsWith('https://disneycruise.disney.go.com/cruises-destinations/list/#'));
  assert.ok(url.endsWith('#january-2027,february-2027,march-2027'));
  assert.equal(linkFor('disney', q), 'https://disneycruise.disney.go.com/cruises-destinations/list/');
});

test('LINKOUT_BRANDS are the three excluded brands', () => {
  assert.deepEqual(LINKOUT_BRANDS, ['msc', 'disney', 'explora']);
});

test('unknown brand throws', () => {
  assert.throws(() => linkFor('nope', q), /unknown-brand/);
});
