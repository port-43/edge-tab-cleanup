// Pure policy helpers; no browser APIs or dependencies.
export const DEFAULTS = Object.freeze({ enabled: false, hours: 24, domains: [] });
export const ARCHIVE_LIMIT = 500;
export const BATCH_LIMIT = 25;
export const INTERVAL_MINUTES = 5;

export function normalizeDomain(value) {
  const input = value.trim().toLowerCase().replace(/^\*\./, '').replace(/\.$/, '');
  if (!input || /[\s/:@?#\\%*]/.test(input)) throw new Error(`Invalid hostname: ${value}`);
  const host = new URL(`https://${input}`).hostname;
  if (!host.split('.').every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))) {
    throw new Error(`Invalid hostname: ${value}`);
  }
  return host;
}

export function validateSettings(settings) {
  const { enabled, hours, domains } = settings;
  if (typeof enabled !== 'boolean' || !Number.isFinite(hours) || hours < 0.1 || hours > 8760 || !Array.isArray(domains) || domains.length > 500) {
    throw new Error('Use 0.1–8760 hours and at most 500 excluded hostnames.');
  }
  if (domains.some(d => typeof d !== 'string')) throw new Error('Invalid hostname list.');
  return { enabled, hours, domains: [...new Set(domains.filter(d => d.trim()).map(normalizeDomain))] };
}

export function webURL(value) {
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password ? url : null;
  } catch { return null; }
}

export function isEligible(tab, settings, now = Date.now()) {
  // Fail closed if the browser does not supply group or activity metadata.
  if (!Number.isInteger(tab.id) || tab.id < 0 || tab.active || tab.pinned ||
      tab.audible || tab.incognito || tab.highlighted || tab.groupId !== -1 ||
      (Number.isInteger(tab.splitViewId) && tab.splitViewId !== -1) ||
      tab.pendingUrl || tab.status === 'loading') return false;
  if (!Number.isFinite(tab.lastAccessed) || tab.lastAccessed <= 0 ||
      now - tab.lastAccessed < settings.hours * 3600000) return false;
  const url = webURL(tab.url);
  if (!url) return false;
  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  return !settings.domains.some(d => host === d || host.endsWith(`.${d}`));
}
