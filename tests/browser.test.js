import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createBrowserProvider } from '../src/browser.js';

const fakeBrowser = () => Object.assign(new EventEmitter(), { closed: false, async close() { this.closed = true; } });

test('a failed launch is retried on the next call instead of being cached forever', async () => {
  let n = 0;
  const p = createBrowserProvider(async () => { n++; if (n === 1) throw new Error('launch failed'); return fakeBrowser(); });
  await assert.rejects(p.getBrowser(), /launch failed/);
  const b = await p.getBrowser();
  assert.ok(b);
  assert.equal(n, 2);
});

test('a disconnected browser is relaunched', async () => {
  const made = [];
  const p = createBrowserProvider(async () => { const b = fakeBrowser(); made.push(b); return b; });
  const first = await p.getBrowser();
  assert.equal(await p.getBrowser(), first);
  first.emit('disconnected');
  const second = await p.getBrowser();
  assert.notEqual(second, first);
  assert.equal(made.length, 2);
});

test('closeBrowser closes the current browser and the next call launches a new one', async () => {
  const p = createBrowserProvider(async () => fakeBrowser());
  const b = await p.getBrowser();
  await p.closeBrowser();
  assert.equal(b.closed, true);
  assert.notEqual(await p.getBrowser(), b);
});
