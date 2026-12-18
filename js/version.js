/* Single source of truth for the app version. Bump here only;
   the Capacitor build reads this file for versionName. */
window.FLOW_VERSION = { app: '2.3.73', date: '2026-12-18' };
window.FLOW_VERSION = { app: '2.3.73', date: '2026-12-18' };
window.appVersion = function () { return window.FLOW_VERSION.app; };
document.addEventListener('DOMContentLoaded', function () {
  document.querySelectorAll('[data-app-version]').forEach(function (el) {
    el.textContent = 'v' + window.FLOW_VERSION.app;
  });
});
