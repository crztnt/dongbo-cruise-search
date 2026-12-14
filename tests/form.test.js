import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { JSDOM } from 'jsdom';

const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');

test('region, nights and ship selects are named so FormData sends them', () => {
  const dom = new JSDOM(html);
  const { document } = dom.window;
  for (const [id, value] of [['region', 'alaska'], ['nights', 'N8_10'], ['ship', 'Eurodam']]) {
    document.querySelector(`#${id}`).add(new dom.window.Option(value, value));
    document.querySelector(`#${id}`).value = value;
  }
  const fd = new dom.window.FormData(document.querySelector('#search-form'));
  assert.equal(fd.get('region'), 'alaska');
  assert.equal(fd.get('nights'), 'N8_10');
  assert.equal(fd.get('ship'), 'Eurodam');
});
