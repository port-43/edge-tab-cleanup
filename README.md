# Tab Cleanup

Dependency-free Manifest V3 extension for Microsoft Edge (macOS and other platforms) and recent Chromium browsers. Uses `tabs.lastAccessed` (Chromium 121+); unknown timestamps or group IDs are never eligible. No build process or package installation.

## Install

1. Extract the ZIP to a permanent folder.
2. Open `edge://extensions`, turn on Developer mode, choose **Load unpacked** and select the `edge-tab-cleanup` directory containing `manifest.json`.
3. Click the extension toolbar icon (pin it from the Extensions menu if needed).
4. Set the inactivity threshold and any excluded hostnames, then Save settings.
5. Click Preview eligible tabs. When satisfied, enable automatic cleanup and save. Optional: Run cleanup now.

## Behavior

- Defaults: 24 hours, automatic cleanup OFF, five-minute checks, maximum 25 closures per pass (oldest first), 500 local archive entries (oldest entries evicted).
- Inactivity is measured from Chromium's last activation timestamp, not last keyboard/mouse interaction or when the tab lost focus. A tab active for hours may become eligible shortly after switching away. Browser restart/session restore may affect the timestamp.
- All grouped tabs, pinned tabs, active tabs in every window, highlighted tabs, audible tabs, private tabs, recognized split views, loading tabs, pending navigations, and non-HTTP(S) URLs are protected. HTTP(S) URLs with embedded credentials are protected too. Only normal browser windows are scanned.
- Domain rules match a hostname and all its subdomains, not lookalike hostnames. Enter one hostname per line. `*.example.com` is normalized to `example.com` and includes the apex. No paths, ports, regexes or IPv6 literals.
- Archive is saved before any close. If the save fails, cleanup stops. A fresh check reduces races, but checking and closing are not atomic. If removal is uncertain, the recovery entry is retained, so an occasional entry may correspond to a tab that was not actually closed.
- Restore opens the saved URL in a new active tab and removes the archive entry after success. It does not restore navigation history, original window/position, form state, or page state. Unsaved work can be lost. Protect such tabs using a group, pin, or domain exclusion.
- The browser must be running to close tabs. Alarms do not wake sleeping devices; a missed alarm may run when the device wakes. Edge policies may prohibit unpacked extensions.
- Settings and archive are local to the browser profile. Archive contains full URLs and titles, including potentially sensitive query strings; it is not separately encrypted and does not sync. Clear the archive or delete individual entries as needed. Uninstalling the extension removes its local storage.

## Permissions

- `alarms`: periodic scheduling.
- `storage`: persistent settings and archive.
- `tabs`: URLs and titles for hostname matching and recovery. This can produce a browsing-history permission warning. No `history` permission, host permissions, content scripts, network calls, telemetry, or native macOS automation.

## Files

- `manifest.json` - extension metadata and permissions
- `core.mjs` - pure eligibility and settings validation
- `background.mjs` - service worker, alarm, cleanup and archive operations
- `options.html`, `options.css`, `options.mjs` - local settings/archive UI
- `tests/` - Node built-in test runner tests, not needed for browser use

## Development checks

With Node.js 20+ installed (optional, development only):

```sh
node --test tests/*.test.mjs
node --check background.mjs
node --check options.mjs
```

The tests mock browser APIs and exercise the policy and cleanup workflow. They do not substitute for testing the actual extension in Edge. Before enabling automatic closure, try with disposable tabs and verify grouping, preview, archive and restoration on your browser version.
