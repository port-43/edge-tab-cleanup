import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULTS, validateSettings, isEligible, webURL } from '../core.mjs';
const now = 2000000000000;
const base = { id: 1, active: false, pinned: false, audible: false, incognito: false,
  highlighted: false, groupId: -1, status: 'complete', url: 'https://example.com/page', lastAccessed: now - 25 * 3600000 };
const eligible = (overrides = {}, settings = DEFAULTS) => isEligible({ ...base, ...overrides }, settings, now);
test('default threshold and exact boundary', () => {
  assert.equal(eligible(), true);
  assert.equal(eligible({ lastAccessed: now - 24 * 3600000 }), true);
  assert.equal(eligible({ lastAccessed: now - 24 * 3600000 + 1 }), false);
});
test('protected tabs', () => {
  for (const patch of [{ active: true }, { pinned: true }, { audible: true }, { incognito: true },
    { highlighted: true }, { groupId: 0 }, { groupId: 999 }, { groupId: undefined },
    { splitViewId: 0 }, { status: 'loading' }, { pendingUrl: 'https://new.com' },
    { lastAccessed: undefined }, { lastAccessed: 0 }, { id: -1 }]) assert.equal(eligible(patch), false, JSON.stringify(patch));
});
test('domain exclusions respect hostname boundaries', () => {
  const config = validateSettings({ ...DEFAULTS, domains: [' EXAMPLE.COM ', '*.example.com.'] });
  assert.deepEqual(config.domains, ['example.com']);
  for (const host of ['example.com', 'sub.example.com', 'example.com.']) assert.equal(eligible({ url: `https://${host}` }, config), false);
  for (const host of ['notexample.com', 'example.com.evil.net']) assert.equal(eligible({ url: `https://${host}` }, config), true);
});
test('only HTTP(S) and no embedded credentials', () => {
  for (const url of ['edge://settings', 'file:///tmp/a', 'javascript:alert(1)', 'https://user:pass@example.com', undefined]) assert.equal(eligible({ url }), false);
  assert.equal(webURL('http://example.com').hostname, 'example.com');
});
test('reject invalid settings', () => {
  for (const hours of [0, NaN, Infinity, 9000, '24']) assert.throws(() => validateSettings({ ...DEFAULTS, hours }));
  for (const domain of ['https://example.com', 'example.com/path', 'a..com', '*.foo.*', 'a%2eb.com']) assert.throws(() => validateSettings({ ...DEFAULTS, domains: [domain] }));
});
