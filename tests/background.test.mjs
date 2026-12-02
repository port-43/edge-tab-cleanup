import test from 'node:test';
import assert from 'node:assert/strict';
const listeners = {};
const event = name => ({ addListener: fn => { listeners[name] = fn; } });
const db = {};
let tabs = [], created = [], removalFails = false, writeFails = false, regroupAfterWrite = false;
const operations = [];
globalThis.chrome = {
  runtime: { id: 'test', getURL: path => `chrome-extension://test/${path}`, onInstalled: event('install'), onStartup: event('startup'), onMessage: event('message'), openOptionsPage() {} },
  action: { onClicked: event('click') },
  alarms: { onAlarm: event('alarm'), async get() { return {}; }, async create() {} },
  storage: { local: { async get(defaults) { return structuredClone({ ...defaults, ...db }); }, async set(data) {
    if (writeFails && 'archive' in data) throw new Error('quota');
    operations.push('write'); Object.assign(db, structuredClone(data));
    if (regroupAfterWrite && 'archive' in data) { regroupAfterWrite = false; tabs[0].groupId = 1; }
  } } },
  tabs: { async query() { return structuredClone(tabs); }, async get(id) { const tab = tabs.find(t => t.id === id); if (!tab) throw new Error('gone'); return structuredClone(tab); },
    async remove(id) { operations.push('remove'); if (removalFails) throw new Error('failed'); tabs = tabs.filter(t => t.id !== id); }, async create(properties) { created.push(properties); } }
};
await import('../background.mjs');
const request = (type, extra = {}) => new Promise(resolve => listeners.message({ type, ...extra }, { id: 'test', url: 'chrome-extension://test/options.html' }, resolve));
const tab = id => ({ id, groupId: -1, url: `https://example.com/${id}`, title: `Tab ${id}`, lastAccessed: Date.now() - 48 * 3600000, status: 'complete' });
function reset() { db.settings = { enabled: false, hours: 24, domains: [] }; db.archive = []; tabs = [tab(1)]; created = []; operations.length = 0; removalFails = writeFails = regroupAfterWrite = false; }
test('disabled and preview do not close tabs', async () => { reset(); assert.equal((await request('preview')).data.count, 1); assert.equal((await request('cleanup')).data.closed, 0); assert.equal(tabs.length, 1); assert.equal(db.archive.length, 0); });
test('archive before removal, then restore', async () => { reset(); db.settings.enabled = true; assert.equal((await request('cleanup')).data.closed, 1); assert.deepEqual(operations, ['write', 'remove']); assert.equal(tabs.length, 0); assert.equal(db.archive.length, 1); const result = await request('restore', { id: db.archive[0].id }); assert.equal(result.ok, true); assert.equal(created[0].url, 'https://example.com/1'); assert.equal(db.archive.length, 0); });
test('storage failure prevents closure', async () => { reset(); db.settings.enabled = true; writeFails = true; assert.equal((await request('cleanup')).ok, false); assert.equal(tabs.length, 1); assert.equal(operations.includes('remove'), false); });
test('regrouping during archive write prevents closure', async () => { reset(); db.settings.enabled = true; regroupAfterWrite = true; assert.equal((await request('cleanup')).data.closed, 0); assert.equal(tabs.length, 1); assert.equal(db.archive.length, 0); });
test('uncertain removal retains recovery entry', async () => { reset(); db.settings.enabled = true; removalFails = true; assert.equal((await request('cleanup')).data.skipped, 1); assert.equal(db.archive.length, 1); });
test('batch limit and grouped tab protection', async () => { reset(); db.settings.enabled = true; tabs = Array.from({ length: 32 }, (_, i) => tab(i)); tabs[0].groupId = 3; const result = await request('cleanup'); assert.equal(result.data.closed, 25); assert.equal(result.data.remaining, 6); assert.equal(tabs.length, 7); assert.equal(tabs.some(t => t.groupId === 3), true); });
