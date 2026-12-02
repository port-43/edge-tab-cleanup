import { DEFAULTS, ARCHIVE_LIMIT, BATCH_LIMIT, INTERVAL_MINUTES,
  validateSettings, isEligible, webURL } from './core.mjs';

const ALARM = 'tab-cleanup';
// One writer: settings, archive and cleanup requests are serialized here.
let queue = Promise.resolve();
function serial(task) {
  const next = queue.then(task);
  queue = next.catch(error => console.error('Tab Cleanup:', error));
  return next;
}
async function settings() {
  const result = await chrome.storage.local.get({ settings: DEFAULTS });
  return validateSettings(result.settings);
}
async function archive() {
  const result = await chrome.storage.local.get({ archive: [] });
  if (!Array.isArray(result.archive)) throw new Error('Archive is invalid. Clear it before cleanup.');
  return result.archive;
}
async function ensureAlarm() {
  if (!(await chrome.alarms.get(ALARM))) {
    await chrome.alarms.create(ALARM, { periodInMinutes: INTERVAL_MINUTES });
  }
}
async function candidates(config) {
  const tabs = await chrome.tabs.query({ windowType: 'normal' });
  return tabs.filter(t => isEligible(t, config)).sort((a, b) => a.lastAccessed - b.lastAccessed);
}
async function preview() {
  const config = await settings();
  const tabs = await candidates(config);
  return { count: tabs.length, items: tabs.slice(0, 100).map(t => ({
    title: t.title || t.url, url: t.url, lastAccessed: t.lastAccessed
  })) };
}
async function cleanup() {
  const config = await settings();
  if (!config.enabled) return { closed: 0, skipped: 0, enabled: false };
  const tabs = await candidates(config);
  let saved = await archive();
  let closed = 0, skipped = 0;
  for (const candidate of tabs.slice(0, BATCH_LIMIT)) {
    let tab;
    try { tab = await chrome.tabs.get(candidate.id); } catch { skipped++; continue; }
    if (!isEligible(tab, config)) { skipped++; continue; }
    const entry = { id: crypto.randomUUID(), url: tab.url, title: tab.title || tab.url,
      lastAccessed: tab.lastAccessed, closedAt: Date.now() };
    // Persist recovery data BEFORE removal. If storage fails, stop without closing.
    const next = [entry, ...saved].slice(0, ARCHIVE_LIMIT);
    await chrome.storage.local.set({ archive: next });
    try {
      // Check once more after the asynchronous storage write.
      const latest = await chrome.tabs.get(tab.id);
      if (!isEligible(latest, config) || latest.url !== tab.url ||
          latest.lastAccessed !== tab.lastAccessed) {
        await chrome.storage.local.set({ archive: saved });
        skipped++;
        continue;
      }
      await chrome.tabs.remove(tab.id);
      saved = next;
      closed++;
    } catch (error) {
      // If removal is uncertain, retain the recovery entry rather than risk loss.
      saved = next;
      skipped++;
      console.warn('Tab Cleanup: tab changed or could not be closed', error);
    }
  }
  return { closed, skipped, enabled: true, remaining: Math.max(0, tabs.length - BATCH_LIMIT) };
}
async function handle(message) {
  switch (message.type) {
    case 'get': return { settings: await settings(), archive: await archive() };
    case 'save': {
      const config = validateSettings(message.settings);
      await chrome.storage.local.set({ settings: config });
      await ensureAlarm();
      return config;
    }
    case 'preview': return preview();
    case 'cleanup': return cleanup();
    case 'restore': {
      const saved = await archive();
      const entry = saved.find(e => e.id === message.id);
      if (!entry || !webURL(entry.url)) throw new Error('No restorable archive entry.');
      await chrome.tabs.create({ url: entry.url, active: true });
      await chrome.storage.local.set({ archive: saved.filter(e => e.id !== entry.id) });
      return true;
    }
    case 'delete': {
      const saved = await archive();
      await chrome.storage.local.set({ archive: saved.filter(e => e.id !== message.id) });
      return true;
    }
    case 'clear': await chrome.storage.local.set({ archive: [] }); return true;
    default: throw new Error('Unknown request.');
  }
}
chrome.runtime.onInstalled.addListener(() => { serial(ensureAlarm); });
chrome.runtime.onStartup.addListener(() => { serial(ensureAlarm); });
chrome.alarms.onAlarm.addListener(alarm => {
  if (alarm.name === ALARM) serial(cleanup);
});
chrome.action.onClicked.addListener(() => { chrome.runtime.openOptionsPage(); });
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  // Only accept messages from our own settings page.
  if (sender.id !== chrome.runtime.id || sender.url !== chrome.runtime.getURL('options.html')) return false;
  serial(() => handle(message)).then(
    data => respond({ ok: true, data }),
    error => respond({ ok: false, error: error.message })
  );
  return true;
});
serial(ensureAlarm);
