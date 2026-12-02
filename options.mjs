const $ = id => document.getElementById(id);
let entries = [];
let savedSettings;
let busy = false;
async function request(type, extra = {}) {
  const response = await chrome.runtime.sendMessage({ type, ...extra });
  if (!response?.ok) throw new Error(response?.error || 'Extension did not respond.');
  return response.data;
}
function status(message, error = false) {
  $('status').textContent = message;
  $('status').classList.toggle('error', error);
}
function currentSettings() {
  return { enabled: $('enabled').checked, hours: $('hours').valueAsNumber,
    domains: $('domains').value.split('\n').map(d => d.trim()).filter(Boolean) };
}
function populate(config) {
  savedSettings = config;
  $('enabled').checked = config.enabled;
  $('hours').value = config.hours;
  $('domains').value = config.domains.join('\n');
}
function requireSaved() {
  if (JSON.stringify(currentSettings()) !== JSON.stringify(savedSettings)) {
    throw new Error('Save your changes first.');
  }
}
function node(tag, text, cls) {
  const el = document.createElement(tag);
  el.textContent = text;
  if (cls) el.className = cls;
  return el;
}
function renderArchive() {
  const query = $('search').value.trim().toLowerCase();
  const list = entries.filter(e => `${e.title} ${e.url}`.toLowerCase().includes(query));
  $('count').textContent = `(${entries.length})`;
  const root = $('archive');
  root.replaceChildren();
  if (!list.length) root.append(node('p', entries.length ? 'No matching entries.' : 'No closed tabs yet.', 'hint'));
  for (const entry of list) {
    const row = node('div', '', 'entry');
    const info = node('div', '', 'entry-info');
    info.append(node('div', entry.title, 'entry-title'), node('div', entry.url, 'meta'),
      node('div', new Date(entry.closedAt).toLocaleString(), 'meta'));
    const actions = node('div', '', 'entry-actions');
    const restore = node('button', 'Restore');
    restore.addEventListener('click', () => run(async () => {
      await request('restore', { id: entry.id }); await refreshArchive(); status('Tab reopened.');
    }));
    const remove = node('button', 'Delete');
    remove.addEventListener('click', () => run(async () => {
      await request('delete', { id: entry.id }); await refreshArchive(); status('Entry deleted.');
    }));
    actions.append(restore, remove); row.append(info, actions); root.append(row);
  }
  $('clear').disabled = busy || !entries.length;
}
async function refreshArchive() {
  const data = await request('get'); entries = data.archive; renderArchive();
}
async function run(task) {
  if (busy) return;
  busy = true;
  for (const el of document.querySelectorAll('button')) el.disabled = true;
  try { await task(); } catch (error) { status(error.message, true); }
  finally {
    busy = false;
    for (const el of document.querySelectorAll('button')) el.disabled = false;
    $('clear').disabled = !entries.length;
  }
}
$('settings').addEventListener('submit', event => {
  event.preventDefault();
  run(async () => {
    const config = currentSettings();
    if (config.enabled && !savedSettings.enabled && !confirm('Enable automatic tab closure? Unsaved page state may be lost.')) return;
    populate(await request('save', { settings: config }));
    $('preview-results').hidden = true;
    status('Settings saved.');
  });
});
$('preview').addEventListener('click', () => run(async () => {
  requireSaved();
  const result = await request('preview');
  $('preview-title').textContent = `${result.count} eligible tab(s)${result.count > 100 ? ' (first 100 shown)' : ''}`;
  $('preview-list').replaceChildren(...result.items.map(t => node('li', `${t.title} — ${t.url}`)));
  $('preview-results').hidden = false;
  status('Preview only; no tabs closed.');
}));
$('cleanup').addEventListener('click', () => run(async () => {
  requireSaved();
  if (!savedSettings.enabled) throw new Error('Automatic cleanup is off. Use Preview, or enable and save first.');
  if (!confirm('Run cleanup now? Up to 25 eligible tabs may close.')) return;
  const result = await request('cleanup'); await refreshArchive();
  $('preview-results').hidden = true;
  status(`Closed ${result.closed}; skipped ${result.skipped}. ${result.remaining || 0} additional candidates deferred.`);
}));
$('clear').addEventListener('click', () => run(async () => {
  if (!confirm('Permanently delete all recovery entries?')) return;
  await request('clear'); await refreshArchive(); status('Archive cleared.');
}));
$('search').addEventListener('input', renderArchive);
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.archive) { entries = changes.archive.newValue || []; renderArchive(); }
});
run(async () => { const data = await request('get'); populate(data.settings); entries = data.archive; renderArchive(); });
