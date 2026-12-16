/* ── the one place the app version lives ─────────────────────────────
   Bump `app` for every release (semantic: 1.11.0 -> 1.11.1 fix, -> 1.12.0 feature)
   and set `date` to the day that release ships. The APK build reads this same
   file for its versionName, so the page and the installed app cannot disagree.
   The page build number is not here: it is read from the cache-buster the
   browser actually loaded, so it always matches the running files. */
window.FLOW_VERSION = { app: '1.20.19', date: '2026-12-16' };
