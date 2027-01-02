/* Single source of truth for the app version. Bump here only;
   the Capacitor build reads this file for versionName. */
window.FLOW_VERSION = { app: '2.3.222', date: '2027-01-02' };

/* In-app changelog (Settings → About → What's new). Single data
   array, oldest first: when you bump FLOW_VERSION above, append
   one entry for the new version at the END of this array and the
   sheet picks it up (newest shows first, current is highlighted).
   Entries are written from the real commit history — keep them
   that way, one short line per change. */
window.FLOW_CHANGELOG = [
  { version: '2.3.206', date: '2026-12-22', items: [
    'Drafts gained specialised categories — electronics, medical, hair, vitamins and more.',
    'You can add your own custom Drafts category; it behaves like a built-in one.'
  ] },
  { version: '2.3.207', date: '2026-12-22', items: [
    'Drafts filter redesigned as calm grouped categories.'
  ] },
  { version: '2.3.208', date: '2026-12-22', items: [
    'Drafts filter panel shrunk to three compact columns.'
  ] },
  { version: '2.3.209', date: '2026-12-22', items: [
    'Shield can warn you first — 10 seconds to finish before it covers the app.',
    'Optional one-minute break from the shield screen, once per session.'
  ] },
  { version: '2.3.210', date: '2026-12-23', items: [
    'Screenshot crop action bar stays on screen, where your thumb can reach it.',
    'The learn card no longer covers the bubble arc label.'
  ] },
  { version: '2.3.211', date: '2026-12-27', items: [
    'Update popup: web updates apply in the app, APK downloads show progress, then tap to install.',
    '“Later” snoozes that update for a day, with Undo.'
  ] },
  { version: '2.3.212', date: '2026-12-27', items: [
    'Session suggestions are truly graduated now — a rough day and a strong day no longer land on the same length.',
    'Notification session lengths vary by hour.',
    '“Start small” is actually small.'
  ] },
  { version: '2.3.213', date: '2026-12-29', items: [
    'What’s new: this changelog, in Settings → About.',
    'Session suggestion gained an optional “ليه؟” — one light line, only when you tap it.',
    'New Live home-screen widget that moves with your state and session time (needs the next APK).'
  ] },
  { version: '2.3.214', date: '2026-12-29', items: [
    'Update popup shows a real progress bar — percent, stage and megabytes while it downloads.'
  ] },
  { version: '2.3.215', date: '2026-12-29', items: [
    'The bubble is rebuilt from scratch: a floating capsule column in your app theme colour, replacing the arc (needs the next APK).',
    'Bubble sheets continue the same column — translate, note, quiet, voice and word memory, every action real.'
  ] },
  { version: '2.3.216', date: '2026-12-29', items: [
    'Bubble start no longer fails silently: if Display over apps is off, the app says so instead of the bubble just not appearing.',
    'The bubble restarts itself on launch and on return to the app, and verifies it is actually running.'
  ] },
  { version: '2.3.217', date: '2026-12-29', items: [
    'Fixed: the APK download offer no longer disappears when the web version races ahead of the APK — it is decided by the native build alone, so the new capsule bubble actually reaches the phone.',
    'After a native update the old bubble service is stopped once and the new one started, so the old shape cannot linger.'
  ] },
  { version: '2.3.218', date: '2027-01-01', items: [
    'Fixed: opening the phone no longer stops a session running on the laptop — a stale timer action from an earlier session or break is never replayed onto the current one.',
    'Session audit: replaced sessions are banked and marked ended, credited time is capped at the planned length, ending twice cannot double-count, and a shrunk session length stays shrunk across devices.',
    'The phone settles an expired session only after its first sync, so a pause or extension from the laptop is never overwritten by a stale copy.'
  ] },
  { version: '2.3.219', date: '2027-01-01', items: [
    'Session audit, second pass: a brand-new session is never silently deleted by a merge, the daily-goal stamp no longer double-counts the just-finished session, and finishing on the laptop stamps the goal like the phone.'
  ] },
  { version: '2.3.220', date: '2027-01-01', items: [
    'Deep audit fix: breaks are now one synced break across phone, laptop, widget and bubble — starting a session anywhere clears it everywhere, and the end ping lands once.',
    'Study time is credited by wall-clock runs, so pausing across midnight credits each day correctly; overlapping segments can no longer double-count.',
    'Merge hardening: equal-stamp edits converge the same way on both devices, cleared fields stay cleared, duplicate lesson titles survive, explicit deletions are honoured, and future clock stamps are clamped.',
    'Freezes and achievements are real now: a freeze is earned every 7-day streak milestone and spent automatically on a missed day; earned badges are kept forever.',
    'Quieter and fresher: hourly pings stop once the goal is met, the laptop respects quiet hours, stale bubble/widget actions are dropped, and sync polls far less while the live socket is healthy.'
  ] },
  { version: '2.3.221', date: '2027-01-02', items: [
    'Daily three in parallel, fixed: finish one of Book/CCNA/MCSA and tomorrow the two unfinished roll in beside a fresh task from the finished source, automatically.',
    'Finishing a daily task no longer refills its slot the same day, and Bring new tasks now only works once all of today’s daily tasks are finished — then it brings the next three at once.'
  ] },
  { version: '2.3.222', date: '2027-01-02', items: [
    'The update popup now appears while a session is paused — your minutes are already recorded at pause, and the paused session carries through the update exactly. It still never interrupts a running session.'
  ] }
];
window.appVersion = function () { return window.FLOW_VERSION.app; };
document.addEventListener('DOMContentLoaded', function () {
  document.querySelectorAll('[data-app-version]').forEach(function (el) {
    el.textContent = 'v' + window.FLOW_VERSION.app;
  });
});
