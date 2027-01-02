/* ════════════════════════════════════════════════════════════════
   Where I'm At — desktop web layout (large screens only).
   Approved from the desktop preview 2026-12-18: Pomofocus-spirit
   focus page, timer + streak always on top, statistics with a
   per-day chart, and every other page in the same spirit.
   This is NOT a separate app: it reads and writes the same store
   through window.__wiaBackend, so save() persists locally and
   schedules the same cloud sync the phone uses. Below 1100px it
   does nothing at all — the mobile layout is untouched.
   ════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  var MQ = window.matchMedia('(min-width: 1100px)');
  var root = null, page = 'focus', tickTimer = null, notified5 = false;
  var mode = 'focus', breakLeft = 0, breakTotal = 0, breakRunning = false;
  var breakEndsAt = 0, comebackAt = 0, comebackFor = 0;
  var liveTimers = { sig: '', warn: 0, end: 0 }, notifiedFor = '', handledLastEnd = 0;
  var draftCat = 'All', statsRange = 'month', dailySelId = null, dailyFlipped = false, justStartedAt = 0, wasRunning = false;
  var appF = { status: 'All', type: 'All', via: 'All', q: '' }, appPage = 1;
  var courseF = { state: 'All', q: '' }, coursePage = 1, refocusQ = '';
  var openSubs = {}, menuId = null, detailId = null, draftDetailId = null, editId = null,
      courseDetailId = null, courseEditId = null, courseDelId = null, coursePulling = false,
      editDraft = null, confirmDelId = null, courseEditSnap = null, lastRev = -1, editSnap = null;
  /* Focus side columns (Tasks left, duck/courses right) collapse to a
     slim rail and reopen — Yousef asked 2026-12-20. Choice persists. */
  var focusCols = { left: true, right: true };
  try { var fc = JSON.parse(localStorage.getItem('wia.dfocus.cols') || 'null');
    if (fc) focusCols = { left: fc.left !== false, right: fc.right !== false }; } catch (e) {}
  function saveFocusCols() { try {
    localStorage.setItem('wia.dfocus.cols', JSON.stringify(focusCols)); } catch (e) {} }
  /* Desktop colours: cream + green (default) or charcoal dark
     (فحمي, same palette as the phone theme). Choice persists. */
  var dtheme = 'cream';
  try { if (localStorage.getItem('wia.desktop.theme') === 'charcoal')
    dtheme = 'charcoal'; } catch (e) {}
  function applyDtheme() {
    document.documentElement.dataset.dtheme = dtheme; }
  function saveDtheme() { try {
    localStorage.setItem('wia.desktop.theme', dtheme); } catch (e) {} }
  /* Free focus is the default: a session is only tied to a task when
     he picks the task option (assigns the time to that task). */
  var freeFocus = true;
  var chosenDur = 0; /* per-session pick; never writes settings.sessionMin */

  function B() { return window.__wiaBackend; }
  function S() { return B().store(); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  /* Icon glyphs as SVG, never text characters: a ✓/▶/‹ typed in a
     font sits on the font's baseline, so it lands off-centre in its
     circle and the offset changes with the font — the repeated
     "icon not in the middle of the circle" bug (2026-12-21). An
     SVG box centres exactly in a grid/flex button, every time. */
  var DICONS = {
    check: '<path d="M4.5 12.5l5 5L19.5 6.5"/>',
    play: '<path d="M9 6.2v11.6L18.5 12z" fill="currentColor" stroke="none"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>',
    chevL: '<path d="M14.5 5.5L8 12l6.5 6.5"/>',
    chevR: '<path d="M9.5 5.5L16 12l-6.5 6.5"/>',
    chevD: '<path d="M5.5 9.5L12 16l6.5-6.5"/>',
    dots: '<circle cx="12" cy="5.5" r="1.7" fill="currentColor" stroke="none"/>' +
      '<circle cx="12" cy="12" r="1.7" fill="currentColor" stroke="none"/>' +
      '<circle cx="12" cy="18.5" r="1.7" fill="currentColor" stroke="none"/>',
    grip: '<circle cx="9" cy="6" r="1.6" fill="currentColor" stroke="none"/>' +
      '<circle cx="15" cy="6" r="1.6" fill="currentColor" stroke="none"/>' +
      '<circle cx="9" cy="12" r="1.6" fill="currentColor" stroke="none"/>' +
      '<circle cx="15" cy="12" r="1.6" fill="currentColor" stroke="none"/>' +
      '<circle cx="9" cy="18" r="1.6" fill="currentColor" stroke="none"/>' +
      '<circle cx="15" cy="18" r="1.6" fill="currentColor" stroke="none"/>',
    reset: '<path d="M4.8 9.5a7.8 7.8 0 1 1-.9 4.6"/><path d="M4.5 4.5v5h5"/>',
    skip: '<path d="M6 6.2v11.6L15 12z" fill="currentColor" stroke="none"/>' +
      '<path d="M17.5 6.5v11"/>',
    pip: '<rect x="3.5" y="5" width="17" height="14" rx="2.5"/>' +
      '<rect x="12" y="12" width="6" height="4.5" rx="1" fill="currentColor" stroke="none"/>',
    move: '<path d="M4.5 5v5.5a4 4 0 0 0 4 4H17"/><path d="M13.5 11L17.2 14.5 13.5 18"/>',
    pencil: '<path d="M4.5 19.5l1-3.8L16.8 4.4a2.1 2.1 0 0 1 3 3L8.5 18.7z"/>' +
      '<path d="M14.8 6.4l2.8 2.8"/>',
    trash: '<path d="M4.5 6.5h15M9.5 6V4.5h5V6M6.5 6.5l1 13h9l1-13"/>' +
      '<path d="M10 10.5v5M14 10.5v5"/>',
    key: '<circle cx="8" cy="15.5" r="4.5"/><path d="M11.3 12.2L20 3.5M16.5 7l3 3M13.8 9.7l2.4 2.4"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
    pull: '<path d="M12 4v10.5M7.5 10.5L12 15l4.5-4.5"/><path d="M4.5 19.5h15"/>',
    book: '<path d="M5 4.5h13a1.5 1.5 0 0 1 1.5 1.5v13.5H6.5A1.5 1.5 0 0 1 5 18z"/>' +
      '<path d="M5 18a1.5 1.5 0 0 1 1.5-1.5h13"/>'
  };
  function dic(name, size) {
    return '<svg class="dic" width="' + (size || 16) + '" height="' + (size || 16) +
      '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" ' +
      'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      (DICONS[name] || '') + '</svg>'; }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function dayKeyOf(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function todayKey() {
    /* task day, same 06:00 boundary as the phone: tasks drop when
       he goes to sleep, so laptop and phone agree on task today.
       The day counter is separate: natural midnight to midnight
       (2026-12-21 «التاسكات حاجة واليوم حاجة كوقت») */
    var d = new Date(), raw = (S().settings || {}).dayStartHour;
    var h = raw == null || raw === '' ? 6 : Number(raw);
    if (isNaN(h)) h = 6;
    if (d.getHours() < h) d.setDate(d.getDate() - 1);
    return dayKeyOf(d);
  }
  function calendarTodayKey() { return dayKeyOf(new Date()); }
  function addDays(key, n) { var p = key.split('-');
    return dayKeyOf(new Date(+p[0], +p[1] - 1, +p[2] + n)); }
  function fmtMin(m) { m = Math.max(0, Math.round(m));
    return m < 60 ? m + 'm' : Math.floor(m / 60) + 'h' + (m % 60 ? ' ' + (m % 60) + 'm' : ''); }
  function fmtClock(s) { s = Math.max(0, Math.round(s));
    return pad(Math.floor(s / 60)) + ':' + pad(s % 60); }
  function uid(p) { return p + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function stampNow() {
    return (B() && B().stampNow) ? B().stampNow() : Date.now(); }
  function stamp(x) { x.u = stampNow(); return x; }
  function save() { B().save(); }
  /* same per-part course stamps as the phone, via the backend */
  function touchLesson(c, item) {
    if (B() && B().touchLesson) B().touchLesson(c, item);
    else { if (item) item.u = stampNow(); stamp(c); } }
  function touchMeta(c) {
    if (B() && B().touchCourseMeta) B().touchCourseMeta(c); else stamp(c); }
  function touchPages(c) {
    if (B() && B().touchCoursePages) B().touchCoursePages(c); else stamp(c); }
  function touchOrder(c) {
    if (B() && B().touchCourseOrder) B().touchCourseOrder(c); else stamp(c); }
  function syncKey() { return B().syncKey ? B().syncKey()
    : (localStorage.getItem('wia.v3.flowkey') || ''); }

  /* ── derived state, same rules as the phone ── */
  function liveElapsed() { var l = S().live; if (!l) return 0;
    var end = l.paused ? l.pausedAt : Date.now();
    var secs = Math.max(0, Math.floor((end - l.startedAt - (l.pausedAccum || 0)) / 1000));
    if (Number(l.totalMs) > 0)
      secs = Math.min(secs, Math.round(Number(l.totalMs) / 1000));
    return secs; }
  function liveRuns(l) {
    if (!l) return [];
    var startedAt = Number(l.startedAt) || 0;
    var raw = Array.isArray(l.runs) ? l.runs : [];
    var runs = raw.map(function (r) {
      var from = Math.max(startedAt, Number(r && r.from) || 0);
      var to = r && r.to ? Number(r.to) : Date.now();
      if (l.paused && l.pausedAt && !r.to) to = Math.min(to, Number(l.pausedAt));
      return { from: from, to: Math.max(from, to) };
    }).filter(function (r) { return r.to > r.from; })
      .sort(function (a, b) { return a.from - b.from; });
    if (!runs.length && startedAt) {
      var secs = liveElapsed();
      return secs > 0 ? [{ from: startedAt, to: startedAt + secs * 1000 }] : [];
    }
    var out = [];
    runs.forEach(function (r) {
      var last = out[out.length - 1];
      if (last && r.from <= last.to) last.to = Math.max(last.to, r.to);
      else out.push({ from: r.from, to: r.to });
    });
    if (Number(l.totalMs) > 0) {
      var budget = Number(l.totalMs), capped = [];
      out.forEach(function (r) {
        if (budget <= 0) return;
        var len = Math.min(r.to - r.from, budget);
        capped.push({ from: r.from, to: r.from + len });
        budget -= len;
      });
      out = capped;
    }
    return out;
  }
  function liveLeft() { var l = S().live; if (!l) return 0;
    return Math.max(0, Math.round(l.totalMs / 1000) - liveElapsed()); }
  /* studied time belongs to the natural calendar day it happened
     in, split at midnight — same attribution as the phone, so the
     counter resets at 00:00 on both screens, never at 06:00 */
  function overlapSecs(startMs, endMs, key) {
    var p = key.split('-');
    var dayStart = new Date(+p[0], +p[1] - 1, +p[2]).getTime();
    var dayEnd = new Date(+p[0], +p[1] - 1, +p[2] + 1).getTime();
    var lo = Math.max(startMs, dayStart), hi = Math.min(endMs, dayEnd);
    return hi > lo ? Math.floor((hi - lo) / 1000) : 0;
  }
  function sessionSecsOn(s, key) {
    var secs = Number(s.secs) || 0;
    if (!secs) return 0;
    if (s.manual || !s.start) return s.date === key ? secs : 0;
    var from = Number(s.wallFrom) || Number(s.start);
    var to = Number(s.wallTo) || (Number(s.start) + secs * 1000);
    return overlapSecs(from, Math.min(to, Date.now()), key);
  }
  function sessionCalendarKeys(s) {
    if (s.manual || !s.start) return s.date ? [s.date] : [];
    var secs = Number(s.secs) || 0;
    if (!secs) return s.date ? [s.date] : [];
    var keys = [], cursor = new Date(Number(s.start));
    var end = Number(s.start) + secs * 1000;
    while (cursor.getTime() < end && keys.length < 8) {
      keys.push(dayKeyOf(cursor));
      cursor = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() + 1);
    }
    return keys;
  }
  function studiedSecsOn(key) { var t = 0;
    S().sessions.forEach(function (s) { t += sessionSecsOn(s, key); });
    if (S().live) {
      liveRuns(S().live).forEach(function (r) {
        t += overlapSecs(r.from, r.to, key);
      });
    }
    return t; }
  function sessionsOn(key) {
    return S().sessions.filter(function (s) { return sessionSecsOn(s, key) > 0; }).length;
  }
  function dayDone(key) { return studiedSecsOn(key) > 0; }
  /* top-bar pill (Yousef 2026-12-21): where the session timer sat,
     show how much he has studied today instead. studiedSecsOn
     already counts the live session up to now (or up to the pause
     moment), so every pause/resume re-render refreshes the number
     with the session's time banked in. */
  function studiedTodayPill() {
    return '<span class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 2h4M12 6v4l3 2"/><circle cx="12" cy="14" r="8"/></svg></span>' +
      fmtMin(Math.floor(studiedSecsOn(calendarTodayKey()) / 60)) +
      '<span class="today">today</span>'; }
  function streak() { var n = 0, key = calendarTodayKey();
    if (!dayDone(key) && (S().frozen || []).indexOf(key) < 0) key = addDays(key, -1);
    for (var i = 0; i < 3650; i++) {
      if (dayDone(key) || (S().frozen || []).indexOf(key) >= 0) { n++; key = addDays(key, -1); }
      else break; }
    return n; }
  function goalMin() { return Math.max(15, Number((S().settings || {}).dayGoalMin) || 120); }
  function sessionMin() { var st = S().settings || {};
    return Math.max(5, Math.min(180, Number(st.sessionMin) || Number(st.goalMin) || 45)); }
  function todayTasks() { var t = todayKey();
    /* unfinished daily-rotation tasks roll into today by display
       (2027-01-02), same as the phone; their dates stay untouched */
    return S().tasks.filter(function (x) {
      if (x.parked) return false;
      if (x.date === t) return true;
      return x.src === 'daily-rotation' && !x.done && x.date && x.date < t;
    }); }
  function missedTasks() { var t = todayKey();
    return S().tasks.filter(function (x) { return x.date && x.date < t && !x.done && !x.parked && x.src !== 'daily-rotation'; }); }
  function coursePct(c) {
    /* the phone's own numbers, not a desktop recomputation — one
       pct / done / next on both screens (2026-12-21) */
    if (B() && B().courseInfo) return B().courseInfo(c);
    var items = (c.items || []).filter(function (i) { return i && (i.title || i.name); });
    /* turn = first unfinished after the furthest finished, in
       course order; numbers in video names are not the order */
    var lastDone = -1;
    items.forEach(function (i, ix) { if (i.done) lastDone = ix; });
    var next = null;
    for (var ni = lastDone + 1; ni < items.length && !next; ni++)
      if (!items[ni].done) next = items[ni];
    if (!next) next = items.filter(function (i) { return !i.done; })[0] || null;
    /* books progress by pages read, not by lesson ticks: 231/279 pages
       is 83% in progress, never 0% not started */
    if (c.type === 'book' && Number(c.pagesTotal) > 0) {
      var pd = Math.min(Number(c.pagesDone) || 0, Number(c.pagesTotal));
      return { pct: Math.round(pd / Number(c.pagesTotal) * 100), done: pd,
        total: Number(c.pagesTotal),
        next: pd < Number(c.pagesTotal) ? 'page ' + (pd + 1) : null, nextItem: next }; }
    if (!items.length) return { pct: 0, done: 0, total: 0, next: null };
    var done = items.filter(function (i) { return i.done; }).length;
    return { pct: Math.round(done / items.length * 100), done: done, total: items.length,
      next: next ? (next.title || next.name) : null, nextItem: next }; }
  function appStatus(a) { var st = String(a.status || '').trim().toLowerCase();
    if (st === 'rejected') return 'rejected';
    if (st === 'interview' || (a.followUpDate && a.followUpDate <= todayKey())) return 'needs';
    return 'waiting'; }

  /* ── session control on the shared live state ── */
  function startFocus(task, mins) {
    if (S().live) {
      if (task && S().live.taskId === task.id) {
        page = 'focus'; render();
        toast('السيشن دي شغالة أصلًا');
        return;
      }
      /* bank the running session first — starting another task
         used to silently throw its studied time away */
      endFocus(false);
    }
    mins = Math.max(1, Math.min(600, Math.round(mins || chosenDur || sessionMin())));
    var assistSuggested = mins;
    try { var ss = B() && B().sleepState && B().sleepState();
      if (ss && ss.suggestedMin) assistSuggested = ss.suggestedMin; } catch (e) {}
    S().live = { id: uid('live'), taskId: task ? task.id : '',
      title: task ? task.title : 'Free focus', startedAt: Date.now(),
      totalMs: mins * 60000, paused: false, pausedAccum: 0, pausedAt: 0,
      segments: [], segStartElapsed: 0, doneTaskIds: [],
      runs: [{ from: Date.now(), to: 0 }],
      device: 'web', assistSuggested: assistSuggested,
      devId: localStorage.getItem('wia.devid') || '' };
    freeFocus = !task;
    if (B() && B().clearBreak) B().clearBreak();
    S().liveU = Math.max(stampNow(), (Number(S().liveU) || 0) + 1); notified5 = false; notifiedFor = ''; mode = 'focus'; breakRunning = false; breakEndsAt = 0; persistBreak(); clearComeback(); justStartedAt = Date.now();
    save(); pushSync(); render();
  }
  function pauseResume() { var l = S().live; if (!l) return;
    if (!Array.isArray(l.runs)) l.runs = [];
    if (l.paused) { if (l.pausedAt) l.pausedAccum = (l.pausedAccum || 0) + Math.max(0, Date.now() - l.pausedAt);
      l.paused = false; l.pausedAt = 0; justStartedAt = Date.now();
      if (!l.runs.some(function (r) { return r && !r.to; }))
        l.runs.push({ from: Date.now(), to: 0 }); }
    else { l.paused = true; l.pausedAt = Date.now();
      l.runs.forEach(function (r) { if (r && !r.to) r.to = Math.max(r.from, l.pausedAt); }); }
    S().liveU = Math.max(stampNow(), (Number(S().liveU) || 0) + 1); save(); pushSync(); render(); }
  function endFocus(natural) { var l = S().live; if (!l) return;
    if (l.id && S().liveEnded && S().liveEnded[l.id]) {
      S().live = null; save(); render(); return; }
    /* cap at the planned length, same as the phone: an expired
       session discovered hours later is not hours of study */
    var secs = Math.min(liveElapsed(),
      Number(l.totalMs) > 0 ? Math.round(Number(l.totalMs) / 1000) : liveElapsed());
    if (secs >= 20 && B() && B().commitSession) {
      /* one commit path both devices: wall runs, segment partition,
         deterministic chunk rows, 20s threshold */
      (l.runs || []).forEach(function (r) {
        if (r && !r.to) r.to = Math.max(r.from, Date.now());
      });
      B().commitSession(l, secs);
    } else if (secs >= 20 && !S().sessions.some(function (x) {
      return x.id === 's-' + l.id; })) {
      /* split at midnight: studied time is the natural day's,
         even though the task day rolls at 06:00 */
      var remaining = secs, cursor = new Date(l.startedAt), idx = 0;
      while (remaining > 0 && idx <= 4) {
        var boundary = new Date(cursor.getFullYear(), cursor.getMonth(),
          cursor.getDate() + 1, 0, 0, 0);
        var chunk = Math.min(remaining, Math.max(1,
          Math.floor((boundary.getTime() - cursor.getTime()) / 1000)));
        S().sessions.push(stamp({ id: 's-' + l.id + (idx ? '-' + idx : ''),
          taskId: l.taskId || '', date: dayKeyOf(cursor),
          start: cursor.getTime(), secs: chunk, manual: false }));
        remaining -= chunk; idx++;
        cursor = new Date(cursor.getTime() + chunk * 1000);
      }
    }
    S().lastEnd = { at: Date.now(), secs: secs, plannedMs: l.totalMs || 0,
      natural: !!natural, title: l.title || '', taskId: l.taskId || '' };
    S().liveEnded = S().liveEnded || {};
    if (l.id) S().liveEnded[l.id] = stampNow();
    S().live = null; S().liveU = Math.max(stampNow(), (Number(S().liveU) || 0) + 1); freeFocus = true;
    /* goal stamp after live clears, or studiedSecsOn counts the
       committed rows AND the live elapsed — double */
    if (Math.floor(studiedSecsOn(calendarTodayKey()) / 60) >= goalMin()
        && S().goalDay !== calendarTodayKey()) {
      S().goalDay = calendarTodayKey(); S().goalAt = Date.now();
      S().goalMins = Math.floor(studiedSecsOn(calendarTodayKey()) / 60);
      S().goalBy = l.title || '';
    }
    save(); pushSync();
    /* every desktop session teaches too: equal, over or under the
       suggestion, the backend re-tunes from his own history */
    try { if (B() && B().learnSession)
      B().learnSession(secs, l.assistSuggested || (l.totalMs || 0) / 60000); } catch (e) {}
    clearLiveTimers();
    if (natural) { laptopNotify('خلصت السيشن', 'خلصت، خد بريك براحتك');
      /* the break starts by itself: it used to sit paused until he
         pressed Start again, so the break-over ping never fired */
      setBreak(sessionsOn(calendarTodayKey()) >= 4 ? 'long' : 'short', true); }
    armComeback(secs, natural);
    render(); }
  /* Post-session come-back ping on the laptop, mirroring the phone
     reactive rules: stopped early -> +10m (aborted -> +5m), finished
     properly -> break + 15m, only while today's goal is still open.
     Persisted so a tab reload does not lose it; starting a session
     cancels it. */
  function armComeback(secs, natural) {
    handledLastEnd = (S().lastEnd && S().lastEnd.at) || handledLastEnd;
    var studied = Math.floor(studiedSecsOn(calendarTodayKey()) / 60);
    if (studied >= goalMin() || secs < 60) { clearComeback(); return; }
    var breakMin = Number((S().settings || {}).shortBreakMin) || 5;
    var delayMin = natural ? breakMin + 15 : (secs < 300 ? 5 : secs >= 2700 ? 25 : 10);
    comebackFor = (S().lastEnd && S().lastEnd.at) || Date.now();
    handledLastEnd = comebackFor;
    comebackAt = comebackFor + delayMin * 60000;
    if (comebackAt <= Date.now() + 30000) {
      if (Date.now() - comebackFor > 2 * 3600000) { clearComeback(); return; }
      comebackAt = Date.now() + 2 * 60000; /* catch up once */
    }
    try { localStorage.setItem('wia.desktop.comeback',
      JSON.stringify({ at: comebackAt, leAt: comebackFor })); } catch (e) {}
  }
  function clearComeback() {
    comebackAt = 0; comebackFor = 0;
    try { localStorage.removeItem('wia.desktop.comeback'); } catch (e) {}
  }
  function checkComeback() {
    if (!comebackAt || S().live) return;
    if (Date.now() < comebackAt) return;
    var leAt = comebackFor;
    clearComeback();
    var studied = Math.floor(studiedSecsOn(calendarTodayKey()) / 60);
    if (studied >= goalMin()) return;
    if (leAt && Date.now() - leAt > 2 * 3600000) return; /* stale */
    laptopNotify('تعالى نكمّل', 'فاضل ' + Math.max(0, goalMin() - studied) +
      ' دقيقة على هدف النهاردة — سيشن صغيرة وتقرّب');
  }
  function clearLiveTimers() {
    clearTimeout(liveTimers.warn); clearTimeout(liveTimers.end);
    liveTimers = { sig: '', warn: 0, end: 0 };
  }
  /* Arm real timeouts for the 5-minute warning and the session end:
     a hidden tab's 1s interval is throttled to once a minute, so
     tick-only checks fired late (and the exact left===300 second
     was skipped entirely). */
  function armLiveTimers() {
    var l = S().live;
    if (!l || l.paused) { clearLiveTimers(); return; }
    var endsAt = Date.now() + liveLeft() * 1000;
    var sig = l.id + ':' + Math.round(endsAt / 1000);
    if (sig === liveTimers.sig) return;
    clearLiveTimers();
    liveTimers.sig = sig;
    var warnIn = endsAt - 300000 - Date.now();
    if (l.totalMs > 300000 && warnIn > 0) {
      liveTimers.warn = setTimeout(function () {
        if (S().live && !S().live.paused && notifiedFor !== S().live.id) {
          notifiedFor = S().live.id; notified5 = true;
          laptopNotify('فاضل خمس دقايق', 'التايمر قرب يخلص، كمّل على مهلك');
        }
      }, warnIn);
    }
    liveTimers.end = setTimeout(function () {
      if (S().live && !S().live.paused && liveLeft() <= 0) endFocus(true);
      else tick();
    }, Math.max(0, endsAt - Date.now()) + 50);
  }
  function setBreak(m, autoStart) { mode = m;
    breakTotal = breakLeft = ((m === 'long'
      ? Number((S().settings || {}).longBreakMin) || 15
      : Number((S().settings || {}).shortBreakMin) || 5) * 60);
    breakRunning = !!autoStart;
    breakEndsAt = autoStart ? Date.now() + breakLeft * 1000 : 0;
    if (autoStart && B() && B().startBreak) {
      var sb = B().startBreak(m, breakLeft / 60);
      if (sb) { breakEndsAt = sb.endsAt; breakTotal = Math.round(sb.totalMs / 1000); }
    }
    persistBreak(); render(); }
  function syncBreakFromStore() {
    var b = S().break;
    if (b && Number(b.endsAt) > Date.now() && !S().live) {
      mode = b.kind === 'long' ? 'long' : 'short';
      breakRunning = true;
      breakEndsAt = Number(b.endsAt);
      breakTotal = Math.round((Number(b.totalMs) || 300000) / 1000);
      breakLeft = Math.max(0, Math.ceil((breakEndsAt - Date.now()) / 1000));
      return true;
    }
    if (breakRunning && mode !== 'focus' && !b) {
      /* cleared/settled on the phone */
      breakRunning = false; breakEndsAt = 0; mode = 'focus';
      persistBreak();
    }
    return false;
  }
  function persistBreak() {
    try {
      if (mode !== 'focus' && breakRunning && breakEndsAt)
        localStorage.setItem('wia.desktop.break', JSON.stringify(
          { mode: mode, endsAt: breakEndsAt, total: breakTotal }));
      else localStorage.removeItem('wia.desktop.break');
    } catch (e) {}
  }
  function restoreBreak() {
    if (syncBreakFromStore()) return;
    try {
      var b = JSON.parse(localStorage.getItem('wia.desktop.break') || 'null');
      if (b && b.endsAt) {
        if (b.endsAt > Date.now()) {
          mode = b.mode === 'long' ? 'long' : 'short';
          breakTotal = b.total || 300;
          breakEndsAt = b.endsAt; breakRunning = true;
          breakLeft = Math.ceil((breakEndsAt - Date.now()) / 1000);
        } else if (Date.now() - b.endsAt < 30 * 60000) {
          localStorage.removeItem('wia.desktop.break');
          laptopNotify('البريك خلص', 'يلا نكمل');
        } else localStorage.removeItem('wia.desktop.break');
      }
      var c = JSON.parse(localStorage.getItem('wia.desktop.comeback') || 'null');
      if (c && c.at) { comebackAt = c.at; comebackFor = c.leAt || 0; }
    } catch (e) {}
  }
  function laptopNotify(title, body) {
    var qf = (B() && B().getPref && B().getPref('quietFrom')) || '05:00';
    var qt = (B() && B().getPref && B().getPref('quietTo')) || '16:00';
    var d = new Date();
    var hm = pad(d.getHours()) + ':' + pad(d.getMinutes());
    var quiet = qf > qt ? (hm > qf || hm < qt) : (hm > qf && hm < qt);
    if (quiet) return;
    toast(title + ' — ' + body);
    if ('Notification' in window && Notification.permission === 'granted') {
      try { var n = new Notification(title, { body: body, tag: 'where-im-at-timer', renotify: true });
        n.onclick = function () { window.focus(); page = 'focus'; render(); n.close(); }; } catch (e) {} } }
  var toastTimer = null;
  function toast(msg) { var t = root && root.querySelector('.d-toast'); if (!t) return;
    t.textContent = msg; t.classList.add('on');
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.classList.remove('on'); }, 5200); }

  /* ── styles: theme variables only, so all four themes recolour it ── */
  var CSS = [
    'html.wia-desktop .app,html.wia-desktop .splash{display:none!important}',
    'html.wia-desktop,html.wia-desktop body{height:auto;min-height:100vh;overflow-x:hidden;overflow-y:auto;overscroll-behavior:auto}',
    'html.wia-desktop body{background:var(--bgglow),var(--bg);color:var(--ink)}',
    '#wiaDesktop{font-family:Manrope,system-ui,sans-serif;min-height:100vh}',
    '#wiaDesktop *{box-sizing:border-box}',
    '#wiaDesktop button{font:inherit;color:inherit;border:0;cursor:pointer}',
    ':where(#wiaDesktop button){background:none}',
    '.d-top{position:sticky;top:0;z-index:50;display:flex;align-items:center;gap:12px;padding:9px 22px;',
    ' border-bottom:1px solid var(--line);background:color-mix(in srgb,var(--bg) 72%,transparent);backdrop-filter:blur(16px)}',
    '.d-brand{display:flex;align-items:center;gap:10px;margin-right:auto}',
    '.d-brand img{width:34px;height:34px;border-radius:50%;object-fit:cover;border:2px solid var(--amber)}',
    '.d-brand b{font-size:14.5px;display:block;line-height:1.1}',
    '.d-brand span{font-size:11px;color:var(--faint);font-weight:700}',
    '.d-pill{display:inline-flex;align-items:center;gap:7px;background:var(--soft);border:1px solid var(--line);',
    ' border-radius:99px;padding:6px 12px;font-weight:800;font-size:12.5px;font-variant-numeric:tabular-nums}',
    '.d-pill.timer{color:var(--amber)} .d-pill.streak{color:var(--amber-deep)}',
    '.d-pill.timer.running{box-shadow:0 0 0 1px var(--amber-glow),0 0 22px var(--amber-soft)}',
    '.d-topbtn{padding:7px 12px;border-radius:10px;font-weight:800;font-size:13px;color:var(--muted)}',
    '.d-topbtn:hover{background:var(--soft);color:var(--ink)}',
    '.d-nav{display:flex;gap:5px;justify-content:center;padding:16px 16px 0;flex-wrap:wrap}',
    '.d-nav button{padding:7px 15px;border-radius:99px;font-weight:800;font-size:12.5px;color:var(--muted)}',
    '.d-nav button:hover{color:var(--ink);background:var(--soft)}',
    '.d-nav button.on{background:var(--ink);color:var(--bg)}',
    '.d-main{max-width:1180px;margin:0 auto;padding:24px 16px 56px}',
    '.d-page{animation:din .35s cubic-bezier(.22,1,.36,1) both}',
    '@keyframes din{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}',
    '.d-greet{display:flex;align-items:center;flex-wrap:wrap;gap:8px 12px;margin:2px 4px 16px}',
    '.d-greet b{font-size:18px;font-weight:800;white-space:nowrap}',
    '.d-greet .sep{width:5px;height:5px;border-radius:50%;background:var(--amber)}',
    '.d-greet .txt{color:var(--muted);font-weight:600;font-size:13.5px}',
    '.d-greet .ready{margin-inline-start:auto;color:var(--pond2);background:var(--pond-soft);',
    ' border:1px solid var(--line);padding:4px 11px;border-radius:99px;font-weight:800;font-size:11.5px}',
    '.d-focus{display:grid;grid-template-columns:1fr 1.12fr 1fr;gap:12px;align-items:start}',
    '.d-card{background:var(--card);border:1px solid var(--line);border-radius:19px;padding:17px;box-shadow:var(--shadow)}',
    '.d-card h2{font-size:14.5px;display:flex;align-items:center;gap:9px;margin-bottom:6px}',
    '.d-card h2 .right{margin-left:auto;font-size:12px;color:var(--faint);font-weight:800}',
    '.d-plus{margin-left:auto;width:30px;height:30px;border-radius:50%;background:var(--amber);color:var(--amber-ink);',
    ' font-size:19px;font-weight:800;display:grid;place-items:center;box-shadow:0 6px 16px var(--amber-soft)}',
    '.d-task{display:flex;align-items:center;gap:10px;padding:11px 4px;border-bottom:1px solid var(--line);',
    ' transition:background .3s,opacity .3s}',
    '.d-task:last-of-type{border-bottom:0}',
    '.d-task .tick{width:20px;height:20px;border-radius:50%;border:2px solid var(--checkline);flex:none;',
    ' display:grid;place-items:center;color:transparent;font-size:12px}',
    '.d-task .t{flex:1;font-weight:700;font-size:13px}',
    '.d-task .sub{color:var(--faint);font-size:11px;font-weight:700}',
    '.d-task.active{background:var(--amber-soft);border-radius:12px;box-shadow:inset 3px 0 0 var(--amber);',
    ' padding-left:11px;padding-right:8px;margin:2px -4px}',
    '.d-task.done{background:var(--pond-soft);border-radius:12px;border-bottom-color:transparent;',
    ' padding-left:11px;padding-right:8px;margin:2px -4px;opacity:.85}',
    '.d-task.done .tick{background:var(--pond2);border-color:var(--pond2);color:var(--bg)}',
    '.d-task.done .t{color:var(--muted);text-decoration:line-through}',
    '.d-task .play{color:var(--muted);width:28px;height:28px;border-radius:10px;display:grid;place-items:center}',
    '.d-task .play:hover{background:var(--soft2);color:var(--amber)}',
    '.d-empty{color:var(--faint);font-weight:700;font-size:13px;padding:14px 4px;text-align:center}',
    '.d-week{display:flex;gap:6px;margin-top:11px}',
    '.d-week div{flex:1;text-align:center;background:var(--soft);border-radius:11px;padding:8px 0;',
    ' font-size:10.5px;font-weight:800;color:var(--faint)}',
    '.d-week i{display:block;width:7px;height:7px;border-radius:50%;margin:5px auto 0;background:var(--soft2)}',
    '.d-week .done i{background:var(--pond2)} .d-week .today{color:var(--amber);outline:1px solid var(--amber-glow)}',
    '.d-week .today i{background:var(--amber)}',
    '.d-est{margin-top:10px;background:var(--soft);border-radius:14px;padding:9px 12px;font-size:13px;',
    ' color:var(--muted);font-weight:700} .d-est b{color:var(--ink)}',
    '.d-hero{position:relative;text-align:center;overflow:hidden;background:var(--herocard);',
    ' border:1px solid var(--line);border-radius:19px;padding:20px 24px;box-shadow:var(--shadow-lg);',
    ' transition:transform .9s cubic-bezier(.22,1,.36,1),box-shadow .9s}',
    '.d-hero .prog{position:absolute;top:0;left:0;width:100%;height:4px;background:var(--amber);transform-origin:0 50%;will-change:transform}',
    '.d-modes{display:inline-flex;background:rgba(0,0,0,.22);border-radius:99px;padding:4px;gap:2px}',
    '.d-modes button{padding:6px 15px;border-radius:99px;font-weight:800;font-size:13.5px;color:var(--onpond-soft)}',
    '.d-modes button.on{background:rgba(255,255,255,.16);color:#fff}',
    '.d-clock{font-size:clamp(62px,9vw,92px);font-weight:800;letter-spacing:-.04em;line-height:1.05;',
    ' font-variant-numeric:tabular-nums;margin:16px 0 2px;color:var(--onpond-strong)}',
    '.d-now{color:var(--onpond-soft);font-weight:700;font-size:13.5px} .d-now b{color:#fff}',
    '.d-startrow{display:flex;align-items:center;justify-content:center;gap:16px;margin-top:18px}',
    '.d-start{background:linear-gradient(180deg,var(--amber-deep),var(--amber));color:var(--amber-ink);',
    ' font-weight:800;font-size:16px;letter-spacing:.14em;padding:12px 46px;border-radius:13px;',
    ' box-shadow:0 6px 0 rgba(0,0,0,.35),0 16px 32px var(--amber-soft)}',
    '.d-start:active{transform:translateY(4px);box-shadow:0 2px 0 rgba(0,0,0,.35)}',
    '.d-icon{width:36px;height:36px;border-radius:50%;display:grid;place-items:center;background:rgba(255,255,255,.08);',
    ' border:1px solid var(--line);color:var(--onpond-soft)}',
    '.d-dots{display:flex;gap:7px;justify-content:center;margin-top:16px;align-items:center}',
    '.d-dots i{width:9px;height:9px;border-radius:50%;background:rgba(255,255,255,.22)}',
    '.d-dots i.done{background:var(--amber)}',
    '.d-dots span{font-size:12px;color:var(--onpond-soft);font-weight:700;margin-left:6px}',
    '.d-chips{display:flex;gap:7px;justify-content:center;margin-top:14px;flex-wrap:wrap;align-items:center}',
    '.d-chips button{padding:7px 14px;border-radius:99px;background:rgba(255,255,255,.06);',
    ' font-weight:800;font-size:11.5px;color:var(--onpond-soft)}',
    '.d-chips button.on{background:var(--amber-soft);color:var(--amber);box-shadow:inset 0 0 0 1px var(--amber-glow)}',
    '.d-custom{display:inline-flex;align-items:center;gap:5px;background:rgba(255,255,255,.06);',
    ' border-radius:99px;padding:4px 4px 4px 12px;font-weight:800;font-size:11.5px;color:var(--onpond-soft)}',
    '.d-custom input{width:58px;background:transparent;border:0;color:var(--ink);font:inherit;font-weight:800;outline:none}',
    '.d-custom button{background:var(--amber);color:var(--amber-ink);border-radius:99px;padding:6px 13px;font-weight:800}',
    '.d-tl{margin-top:16px;text-align:left}',
    '.d-tl .head{display:flex;justify-content:space-between;font-size:10.5px;color:var(--onpond-soft);font-weight:800;margin-bottom:6px}',
    '.d-tl .track{position:relative;height:12px;border-radius:99px;background:rgba(255,255,255,.08)}',
    '.d-tl .seg{position:absolute;top:2px;height:8px;border-radius:99px;background:var(--amber)}',
    '.d-tl .now{position:absolute;top:-3px;width:2px;height:18px;background:#fff;border-radius:2px}',
    '#wiaDesktop.focusing .d-top,#wiaDesktop.focusing .d-nav{opacity:.38}',
    '#wiaDesktop.focusing .d-card{opacity:.42}',
    '#wiaDesktop.focusing .d-hero{transform:scale(1.018);box-shadow:var(--shadow-lg),0 0 60px var(--amber-soft)}',
    '#wiaDesktop .d-top,#wiaDesktop .d-nav,#wiaDesktop .d-card{transition:opacity .9s ease}',
    '.d-duck{display:flex;gap:15px;align-items:center}',
    '.d-duck img{width:60px;height:60px;border-radius:50%;object-fit:cover;border:2.5px solid var(--amber)}',
    '.d-duck .ar{font-size:15px;font-weight:800;line-height:1.45}',
    '.d-duck .mood{display:inline-flex;margin-top:6px;background:var(--amber-soft);color:var(--amber-deep);',
    ' border:1px solid var(--amber-glow);padding:3px 10px;border-radius:99px;font-size:11.5px;font-weight:800}',
    '.d-goalbar{height:9px;border-radius:99px;background:var(--soft);margin:16px 0 7px;overflow:hidden}',
    '.d-goalbar i{display:block;height:100%;background:linear-gradient(90deg,var(--pond2),var(--amber));border-radius:99px}',
    '.d-goalmeta{display:flex;justify-content:space-between;font-size:12px;color:var(--faint);font-weight:800}',
    '.d-course{background:var(--soft);border-radius:12px;padding:12px 13px;margin-top:9px}',
    '.d-course .row{display:flex;justify-content:space-between;align-items:baseline}',
    '.d-course .nm{color:var(--muted);font-weight:700;font-size:13px}',
    '.d-course .pct{font-size:15.5px;font-weight:800;color:var(--amber)}',
    '.d-course .bar{height:4px;border-radius:99px;background:var(--soft2);margin-top:8px;overflow:hidden}',
    '.d-course .bar i{display:block;height:100%;background:linear-gradient(90deg,var(--pond2),var(--amber))}',
    '.d-course .next{font-size:11.5px;color:var(--faint);font-weight:700;margin-top:7px}',
    '.d-grid3{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;align-items:start}',
    '.d-grid2{display:grid;grid-template-columns:1.4fr 1fr;gap:12px;align-items:start}',
    '.d-notes{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:12px}',
    '.d-note{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:15px;box-shadow:var(--shadow)}',
    '.d-note .cat{display:inline-block;background:var(--amber-soft);color:var(--amber-deep);border-radius:99px;',
    ' padding:2px 10px;font-size:10.5px;font-weight:800}',
    '.d-note h3{font-size:14px;margin:9px 0 5px;line-height:1.4}',
    '.d-note p{color:var(--muted);font-size:12.5px;font-weight:600;line-height:1.55}',
    '.d-note .meta{display:flex;gap:8px;margin-top:11px;color:var(--faint);font-size:11px;font-weight:800;align-items:center}',
    '.d-note .meta button{margin-left:auto;color:var(--muted);font-weight:800;font-size:11px}',
    '.d-note .meta button.on{color:var(--amber)}',
    '.d-filters{display:flex;gap:7px;margin-bottom:14px;flex-wrap:wrap}',
    '.d-filters button{padding:7px 14px;border-radius:99px;background:var(--soft);font-weight:800;font-size:12px;color:var(--muted)}',
    '.d-filters button.on{background:var(--amber-soft);color:var(--amber);box-shadow:inset 0 0 0 1px var(--amber-glow)}',
    '.d-job{background:var(--soft);border-radius:13px;padding:12px 13px;margin-top:9px}',
    '.d-job h3{font-size:13.5px;line-height:1.4} .d-job p{color:var(--muted);font-size:12px;font-weight:700;margin-top:3px}',
    '.d-job .chip{display:inline-block;margin-top:8px;background:var(--amber-soft);color:var(--amber-deep);',
    ' border-radius:99px;padding:2px 10px;font-size:10.5px;font-weight:800}',
    '.d-stats{display:grid;grid-template-columns:repeat(4,1fr);gap:12px}',
    '.d-stat{background:var(--card);border:1px solid var(--line);border-radius:19px;padding:16px;box-shadow:var(--shadow)}',
    '.d-stat b{font-size:25px;letter-spacing:-.03em;display:block}',
    '.d-stat span{font-size:12.5px;color:var(--muted);font-weight:700}',
    '.d-chart{display:flex;align-items:flex-end;gap:4px;height:170px;margin-top:16px}',
    '.d-bar{flex:1;display:flex;flex-direction:column;align-items:center;gap:8px;height:100%;',
    ' justify-content:flex-end;position:relative}',
    '.d-bar i{display:block;width:100%;max-width:26px;border-radius:7px 7px 3px 3px;background:var(--pond2);min-height:3px}',
    '.d-bar.zero i{background:var(--soft2)} .d-bar.today i{background:var(--amber)}',
    '.d-bar:hover i{background:var(--amber)}',
    '.d-bar small{font-size:10px;color:var(--faint);font-weight:800}',
    '.d-tip{position:absolute;bottom:calc(100% + 10px);left:50%;transform:translateX(-50%);background:var(--bg);',
    ' border:1px solid var(--line);border-radius:11px;padding:8px 12px;white-space:nowrap;font-size:12px;',
    ' font-weight:800;opacity:0;pointer-events:none;transition:opacity .15s;z-index:5}',
    '.d-tip span{display:block;color:var(--muted);font-size:11px}',
    '.d-bar:hover .d-tip{opacity:1}',
    '.d-seg{display:inline-flex;background:var(--soft);border-radius:99px;padding:4px;margin-left:auto}',
    '.d-seg button{padding:5px 12px;border-radius:99px;font-weight:800;font-size:12.5px;color:var(--muted)}',
    '.d-seg button.on{background:var(--soft2);color:var(--ink)}',
    '.d-heat{display:grid;grid-auto-flow:column;grid-template-rows:repeat(7,13px);gap:4px;margin-top:18px;overflow-x:auto}',
    '.d-heat i{width:10px;height:10px;border-radius:3.5px;background:var(--soft)}',
    '.d-heat i.l1{background:var(--pond)} .d-heat i.l2{background:var(--pond2)}',
    '.d-heat i.l3{background:var(--amber)}',
    '.d-piles{display:grid;grid-template-columns:repeat(4,1fr);gap:9px;margin-top:12px}',
    '.d-pile{background:var(--soft);border-radius:14px;padding:13px 8px;text-align:center}',
    '.d-pile b{display:block;font-size:20px} .d-pile span{font-size:10.5px;color:var(--faint);',
    ' font-weight:800;text-transform:uppercase;letter-spacing:.05em}',
    '.d-overlay{position:fixed;inset:0;z-index:90;background:rgba(5,10,15,.58);backdrop-filter:blur(8px);',
    ' display:none;place-items:center;padding:20px}',
    '.d-overlay.on{display:grid}',
    '.d-popup{width:min(424px,100%);padding:20px 20px 16px;border-radius:20px;',
    ' background:linear-gradient(165deg,#223442,#1a2836 62%);border:1px solid rgba(255,255,255,.16);',
    ' box-shadow:inset 0 1px 0 rgba(255,255,255,.09),0 28px 64px rgba(0,0,0,.55);',
    ' animation:dpop .22s cubic-bezier(.22,1,.36,1) both}',
    '@keyframes dpop{from{opacity:0;transform:translateY(12px) scale(.98)}to{opacity:1;transform:none}}',
    '.d-popup .pop-head{display:flex;align-items:center;gap:11px;margin-bottom:16px}',
    '.d-popup .pop-ico{width:34px;height:34px;flex:none;border-radius:11px;display:grid;place-items:center;',
    ' background:rgba(242,169,59,.16);color:var(--amber);font-size:20px;font-weight:800;line-height:1}',
    '.d-popup h3{font-size:16.5px;line-height:1.15;letter-spacing:-.01em}',
    '.d-popup .pop-sub{font-size:11.5px;font-weight:700;color:var(--faint);margin-top:2px}',
    '.d-popup .pop-x{margin-left:auto;color:var(--faint);width:28px;height:28px;border-radius:50%;',
    ' display:grid;place-items:center;background:rgba(255,255,255,.06);font-size:12px;',
    ' transition:background .18s,color .18s}',
    '.d-popup .pop-x:hover{background:rgba(255,255,255,.13);color:var(--ink)}',
    '.d-popup input[type=text],.d-popup textarea{width:100%;border:1px solid var(--line);',
    ' border-radius:14px;color:var(--ink);font:inherit;font-weight:700;outline:none;resize:none;',
    ' transition:border-color .18s,box-shadow .18s}',
    '.d-popup input[type=text]{padding:13px 15px;font-size:15px;background:rgba(0,0,0,.26)}',
    '.d-popup input[type=text]::placeholder,.d-popup textarea::placeholder{color:var(--faint);font-weight:600}',
    '.d-popup input[type=text]:focus,.d-popup textarea:focus{border-color:rgba(242,169,59,.75);',
    ' box-shadow:0 0 0 3px rgba(242,169,59,.16)}',
    '.d-popup .pop-grid{display:grid;grid-template-columns:minmax(0,1.35fr) minmax(0,1fr);gap:12px;margin-top:16px;align-items:start}',
    '.d-popup label{display:flex;align-items:baseline;gap:7px;font-size:10.5px;font-weight:800;color:var(--faint);',
    ' text-transform:uppercase;letter-spacing:.09em;margin:0 0 8px 4px;line-height:1}',
    '.d-popup .seg{display:flex;gap:3px;height:38px;padding:3px;border-radius:99px;',
    ' background:rgba(0,0,0,.24);border:1px solid var(--line)}',
    '.d-popup .seg button{flex:1 1 0;min-width:0;display:grid;place-items:center;padding:0 2px;border:0;border-radius:99px;white-space:nowrap;overflow:hidden;',
    ' font-size:11.5px;font-weight:800;color:var(--muted);transition:background .18s,color .18s}',
    '.d-popup .seg button:hover{color:var(--ink)}',
    '.d-popup .seg button.on{background:rgba(242,169,59,.18);color:var(--amber);',
    ' box-shadow:inset 0 0 0 1px rgba(242,169,59,.5)}',
    '.d-popup .est-note{font-size:11px;font-weight:700;color:var(--faint);',
    ' text-transform:none;letter-spacing:0;white-space:nowrap}',
    '.d-popup .est-note b{color:var(--pond2)}',
    '.d-popup textarea{margin-top:14px;padding:10px 14px;font-size:13px;font-weight:600;background:rgba(0,0,0,.2)}',
    '.d-popup .actions{display:flex;align-items:center;gap:8px;margin-top:16px}',
    '.d-popup .hint{margin-right:auto;font-size:11px;font-weight:700;color:var(--faint)}',
    '.d-popup .hint kbd{font:inherit;background:rgba(255,255,255,.08);border:1px solid var(--line);',
    ' border-bottom-width:2px;border-radius:6px;padding:1px 6px}',
    '.d-popup .cancel{flex:none;padding:10px 16px;border:0;border-radius:12px;font-size:13px;',
    ' font-weight:800;color:var(--muted);transition:background .18s,color .18s}',
    '.d-popup .cancel:hover{background:rgba(255,255,255,.07);color:var(--ink)}',
    '.d-popup .save{flex:none;padding:10px 24px;border-radius:12px;font-size:13.5px;font-weight:800;',
    ' background:linear-gradient(180deg,#f8c05c,var(--amber));color:var(--amber-ink);',
    ' box-shadow:0 8px 20px rgba(242,169,59,.3);transition:transform .15s,box-shadow .15s}',
    '.d-popup .save:hover{transform:translateY(-1px);box-shadow:0 11px 24px rgba(242,169,59,.4)}',
    '.d-popup .save:active{transform:scale(.97)}',
    '.d-popup.shake{animation:dshake .32s ease}',
    '@keyframes dshake{0%,100%{transform:none}25%{transform:translateX(-6px)}75%{transform:translateX(6px)}}',
    '.d-toast{position:fixed;left:50%;bottom:26px;transform:translateX(-50%) translateY(16px);z-index:95;',
    ' background:var(--bg);border:1px solid var(--amber-glow);color:var(--ink);border-radius:14px;',
    ' padding:12px 18px;font-weight:800;font-size:13px;opacity:0;pointer-events:none;transition:all .3s}',
    '.d-toast.on{opacity:1;transform:translateX(-50%)}',
    '.d-keys{display:flex;gap:12px;justify-content:center;margin-top:14px;color:var(--faint);font-size:11.5px;font-weight:700}',
    '.d-keys b{border:1px solid var(--line);border-bottom-width:2px;border-radius:6px;padding:2px 7px;background:var(--soft)}',
    ' border-radius:19px;border:1px solid rgba(242,169,59,.45);',
    ' background:linear-gradient(165deg,rgba(242,169,59,.14),rgba(87,184,162,.08));',
    ' box-shadow:inset 0 1px 0 rgba(255,255,255,.07),0 16px 36px rgba(0,0,0,.28)}',
    ' background:rgba(242,169,59,.18);font-size:19px}',
    ' background:rgba(0,0,0,.26);color:var(--ink);font:inherit;font-weight:700;',
    ' padding:11px 14px;outline:none;transition:border-color .18s,box-shadow .18s}',
    ' background:linear-gradient(180deg,#f8c05c,var(--amber));color:var(--amber-ink);',
    ' box-shadow:0 8px 20px rgba(242,169,59,.3)}',
    '.d-topbtn.needkey{background:rgba(242,169,59,.16);color:var(--amber);',
    ' box-shadow:inset 0 0 0 1px rgba(242,169,59,.5)}',
    '.d-popup .sync-status{color:var(--muted);font-size:12.5px;font-weight:700;margin-top:13px;line-height:1.6}',
    '.d-popup .sync-row{display:flex;gap:8px;margin-top:14px}',
    '.d-popup .sync-row button{flex:1;padding:11px 8px;border-radius:12px;font-weight:800;font-size:13px;',
    ' background:rgba(255,255,255,.07);color:var(--muted);transition:background .18s,color .18s}',
    '.d-popup .sync-row button:hover{background:rgba(255,255,255,.13);color:var(--ink)}',
    '.d-popup .sync-row .save{flex:1.4;background:linear-gradient(180deg,#f8c05c,var(--amber));',
    ' color:var(--amber-ink);box-shadow:0 8px 20px rgba(242,169,59,.3)}',
    '.d-popup .sync-steps{background:rgba(242,169,59,.09);border:1px solid rgba(242,169,59,.28);',
    ' border-radius:13px;padding:11px 14px;margin-bottom:13px;color:var(--muted);',
    ' font-size:12.5px;font-weight:600;line-height:1.65}',
    '.d-popup .sync-steps b{color:var(--amber)}',
    '.d-popup .sync-save{width:100%;margin-top:12px;padding:12px;border:0;border-radius:12px;',
    ' background:linear-gradient(180deg,#f8c05c,var(--amber));color:#241a02;',
    ' font-weight:800;font-size:14px;cursor:pointer;box-shadow:0 8px 20px rgba(242,169,59,.3)}',
    '.d-popup .sync-save:hover{transform:translateY(-1px)}',
    /* applications + courses: filters, clean card grid, pagination.
       No endless columns: one page of cards, flip between pages. */
    '.d-fbar{background:var(--card);border:1px solid var(--line);border-radius:19px;padding:14px 16px;box-shadow:var(--shadow);margin-bottom:12px}',
    '.d-frow{display:flex;align-items:center;gap:7px;flex-wrap:wrap;margin-top:9px}',
    '.d-frow:first-child{margin-top:0}',
    '.d-frow .flab{flex:none;width:52px;font-size:10.5px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;color:var(--faint)}',
    '.d-frow button{padding:6px 12px;border-radius:99px;background:var(--soft);font-weight:800;font-size:12px;color:var(--muted);transition:background .18s,color .18s}',
    '.d-frow button:hover{background:var(--soft2);color:var(--ink)}',
    '.d-frow button.on{background:var(--amber-soft);color:var(--amber);box-shadow:inset 0 0 0 1px var(--amber-glow)}',
    '.d-frow button .cnt{opacity:.65;font-size:11px;margin-left:5px;font-variant-numeric:tabular-nums}',
    '.d-frow .clear{margin-left:auto;color:var(--amber)}',
    '.d-search{flex:1;min-width:220px;display:flex;align-items:center;gap:8px;background:rgba(0,0,0,.22);border:1px solid var(--line);border-radius:99px;padding:8px 14px;transition:border-color .18s,box-shadow .18s}',
    '.d-search:focus-within{border-color:var(--amber-glow);box-shadow:0 0 0 3px var(--amber-soft)}',
    '.d-search input{flex:1;background:none;border:0;outline:none;color:var(--ink);font:inherit;font-weight:700;font-size:13px;min-width:0}',
    '.d-search input::placeholder{color:var(--faint)}',
    '.d-jobs{display:grid;grid-template-columns:repeat(3,1fr);gap:12px}',
    '.d-jobcard{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:14px 15px;box-shadow:var(--shadow);display:flex;flex-direction:column;min-height:118px;transition:transform .18s,border-color .18s}',
    '.d-jobcard:hover{transform:translateY(-2px);border-color:rgba(255,255,255,.26)}',
    '.d-jobcard h3{font-size:13.5px;line-height:1.4}',
    '.d-jobcard .co{color:var(--muted);font-size:12.5px;font-weight:800;margin-top:2px}',
    '.d-jobcard .meta{color:var(--faint);font-size:11.5px;font-weight:700;margin-top:5px}',
    '.d-jobcard .chips{display:flex;gap:6px;flex-wrap:wrap;margin-top:auto;padding-top:11px;align-items:center}',
    '.d-jobcard .chip{display:inline-block;background:var(--soft);color:var(--muted);border-radius:99px;padding:2px 10px;font-size:10.5px;font-weight:800}',
    '.d-jobcard .chip.waiting{background:var(--amber-soft);color:var(--amber-deep)}',
    '.d-jobcard .chip.needs{background:rgba(242,169,59,.28);color:#ffd9a0;box-shadow:inset 0 0 0 1px var(--amber-glow)}',
    '.d-jobcard .chip.interview{background:rgba(87,184,162,.2);color:#7fd8c3}',
    '.d-jobcard .chip.rejected{background:rgba(255,255,255,.05);color:var(--faint)}',
    '.d-jobcard .open{margin-left:auto;color:var(--pond2);font-weight:800;font-size:11.5px;text-decoration:none}',
    '.d-jobcard .open:hover{color:var(--amber)}',
    '.d-pager{display:flex;align-items:center;gap:6px;justify-content:center;margin-top:16px;flex-wrap:wrap}',
    '.d-pager button{min-width:34px;height:34px;padding:0 10px;border-radius:11px;background:var(--soft);font-weight:800;font-size:12.5px;color:var(--muted);transition:background .18s,color .18s}',
    '.d-pager button:hover:not(:disabled){background:var(--soft2);color:var(--ink)}',
    '.d-pager button.on{background:linear-gradient(180deg,#f8c05c,var(--amber));color:var(--amber-ink)}',
    '.d-pager button:disabled{opacity:.35;cursor:default}',
    '.d-pager .showing{color:var(--faint);font-size:12px;font-weight:800;margin-right:8px}',
    '.d-pager .dots{color:var(--faint);font-weight:800}',
    '.d-coursecard{display:flex;flex-direction:column;min-height:168px}',
    '.d-coursecard .meta{margin-top:auto;padding-top:11px}',
    '.d-coursecard .meta button{color:var(--amber);font-weight:800;font-size:11.5px;background:var(--amber-soft);border-radius:99px;padding:5px 12px}',
    '.d-coursecard .meta button:hover{box-shadow:inset 0 0 0 1px var(--amber-glow)}',
    /* current page in the top bar: #wiaDesktop button{background:none}
       outranked .d-nav button.on, so the pill never showed. */
    '#wiaDesktop .d-nav button.on{background:rgba(255,255,255,.94);color:#16222c;box-shadow:0 6px 18px rgba(0,0,0,.35)}',
    '#wiaDesktop .d-nav button{transition:background .2s,color .2s,transform .2s}',
    '#wiaDesktop .d-nav button.on:hover{background:#fff;color:#16222c}',
    /* statistics: divided, varied charts, each explaining one thing,
       whole page fits without scrolling */
    '.d-statgrid{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin-top:12px}',
    '.d-statgrid2{display:grid;grid-template-columns:1.35fr 1fr;gap:12px;margin-top:12px}',
    '.d-chartcard{background:var(--card);border:1px solid var(--line);border-radius:19px;padding:14px 16px;box-shadow:var(--shadow)}',
    '.d-chartcard h2{font-size:13.5px;display:flex;align-items:center;gap:8px}',
    '.d-chartcard .why{color:var(--faint);font-size:11.5px;font-weight:700;margin-top:3px;line-height:1.45}',
    '.d-chartcard .d-chart{height:104px;margin-top:10px}',
    '.d-hbars{margin-top:12px;display:grid;gap:8px}',
    '.d-hbar{display:grid;grid-template-columns:74px 1fr 52px;align-items:center;gap:9px;font-size:11.5px;font-weight:800;color:var(--muted)}',
    '.d-hbar .track{height:9px;border-radius:99px;background:rgba(0,0,0,.24);overflow:hidden}',
    '.d-hbar .track i{display:block;height:100%;border-radius:99px;background:linear-gradient(90deg,rgba(87,184,162,.75),rgba(242,169,59,.85))}',
    '.d-hbar.best{color:var(--amber)} .d-hbar b{text-align:right;color:var(--ink);font-variant-numeric:tabular-nums}',
    '.d-ringwrap{display:flex;align-items:center;gap:16px;margin-top:12px}',
    '.d-ring{flex:none;width:92px;height:92px;border-radius:50%;display:grid;place-items:center}',
    '.d-ring .hole{width:68px;height:68px;border-radius:50%;background:#1b2938;display:grid;place-items:center;text-align:center}',
    '.d-ring .hole b{font-size:19px;display:block;line-height:1} .d-ring .hole span{font-size:9.5px;color:var(--faint);font-weight:800;text-transform:uppercase}',
    '.d-minis{display:grid;gap:7px;font-size:12px;font-weight:700;color:var(--muted)}',
    '.d-minis b{color:var(--ink)}',
    '.d-heatwrap{margin-top:12px;overflow:hidden}',
    '.d-heatlegend{display:flex;gap:6px;align-items:center;color:var(--faint);font-size:10.5px;font-weight:800;margin-top:9px}',
    '.d-heatlegend i{width:10px;height:10px;border-radius:3.5px;background:var(--soft);display:inline-block}',
    '.d-heatlegend i.l1{background:var(--pond)} .d-heatlegend i.l2{background:var(--pond2)} .d-heatlegend i.l3{background:var(--amber)}',
    '.d-kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:12px}',
    '.d-kpis .d-stat{padding:12px 16px} .d-kpis .d-stat b{font-size:21px}',
    '@media (prefers-reduced-motion:reduce){.d-page{animation:none}#wiaDesktop .d-card{transition:none}}',
    /* preview-exact pass: same slate palette/geometry as the approved preview */
    'html.wia-desktop body{background:radial-gradient(1100px 600px at 88% -12%,rgba(87,184,162,.20),transparent 60%),radial-gradient(950px 560px at -12% 112%,rgba(242,169,59,.10),transparent 55%),linear-gradient(160deg,#1b2938 0%,#15212d 46%,#101922 100%);color:#f2f6f8;min-height:100vh}',
    '#wiaDesktop{--ink:#f2f6f8;--muted:rgba(242,246,248,.72);--faint:rgba(242,246,248,.5);--amber:#f2a93b;--amber-deep:#f8c05c;--amber-ink:#241a02;--amber-soft:rgba(242,169,59,.16);--amber-glow:rgba(242,169,59,.55);--pond2:#57b8a2;--pond:#57b8a2;--pond-soft:rgba(87,184,162,.10);--card:rgba(255,255,255,.09);--soft:rgba(255,255,255,.06);--soft2:rgba(255,255,255,.10);--line:rgba(255,255,255,.14);--sheet:#1d2b38;--checkline:rgba(255,255,255,.35);--onpond-soft:rgba(242,246,248,.72);--onpond-strong:#f2f6f8;--shadow:inset 0 1px 0 rgba(255,255,255,.06),0 16px 36px rgba(0,0,0,.28);--shadow-lg:inset 0 1px 0 rgba(255,255,255,.07),0 24px 50px rgba(0,0,0,.35);color:var(--ink)}',
    '#wiaDesktop button{min-height:0}',
    '.d-top{padding:7px 18px;gap:14px;background:rgba(10,16,22,.45)}',
    '.d-brand{gap:11px}.d-brand img{width:36px;height:36px;box-shadow:0 0 0 5px rgba(242,169,59,.10)}',
    '.d-pill{background:rgba(255,255,255,.09);padding:6px 12px}.d-pill.streak{color:#ffb25e}',
    '.d-nav{padding:18px 16px 0}.d-nav button{padding:6px 13px}',
    '.d-nav button:hover{background:rgba(255,255,255,.09)}',
    '.d-nav button.on{background:rgba(255,255,255,.92);color:#16222c}',
    '.d-main{max-width:1180px;padding:26px 16px 10px}',
    '.d-greet{padding:0 2px}.d-greet .ready{color:#7fd8c3;border-color:rgba(87,184,162,.28)}',
    '.d-greet .ready::before{content:"";display:inline-block;width:6px;height:6px;border-radius:50%;background:#57b8a2;margin-inline-end:6px}',
    '.d-focus{gap:12px;grid-template-columns:1fr 1.12fr 1fr}',
    '.d-card{padding:17px;border-radius:19px}',
    '.d-plus{flex:none;box-shadow:0 6px 16px rgba(242,169,59,.35)}',
    '.d-hero{background:rgba(255,255,255,.09);padding:17px;border-radius:19px}',
    '.d-clock{margin:10px 0 2px;color:#fff}',
    '.d-startrow{margin-top:16px}.d-dots{margin-top:15px}.d-chips{margin-top:14px}',
    '.d-start{background:linear-gradient(180deg,#f8c05c,#f2a93b);color:#241a02;box-shadow:0 6px 0 rgba(146,90,10,.55),0 16px 32px rgba(242,169,59,.22)}',
    '.d-start:hover{filter:brightness(1.05)}',
    '.d-modes button{color:var(--muted)}.d-now{color:var(--muted)}',
    '.d-chips button{background:rgba(255,255,255,.06);color:var(--muted);transition:background .22s,color .22s,transform .22s,box-shadow .22s}',
    '.d-chips button:hover{background:rgba(255,255,255,.12);color:var(--ink);transform:translateY(-1px)}',
    '.d-custom:focus-within{background:rgba(255,255,255,.09);box-shadow:inset 0 0 0 1px rgba(242,169,59,.55)}',
    '.d-custom input{color:var(--ink)}.d-custom input::placeholder{color:var(--faint)}',
    '.d-week div{background:rgba(0,0,0,.16)}.d-week i{background:rgba(255,255,255,.18)}',
    '.d-week .done{color:var(--muted)}.d-week .done i{background:#57b8a2}',
    '.d-est{background:rgba(0,0,0,.2)}',
    '.d-duck img{box-shadow:0 8px 22px rgba(0,0,0,.4),0 0 0 5px rgba(242,169,59,.10)}',
    '.d-duck .mood{background:rgba(242,169,59,.14);color:#ffc978;border-color:rgba(242,169,59,.3)}',
    '.d-goalbar{background:rgba(0,0,0,.28)}.d-goalbar i{background:linear-gradient(90deg,#57b8a2,#f2a93b)}',
    '.d-course{background:rgba(0,0,0,.16);border:1px solid var(--line);border-radius:12px;padding:12px 13px}',
    '.d-course .bar{background:rgba(255,255,255,.07)}.d-course .bar i{background:linear-gradient(90deg,rgba(87,184,162,.7),rgba(242,169,59,.7))}',
    '.d-empty{padding:18px 4px}',
    '.d-popup{background:linear-gradient(165deg,#223442,#1a2836 62%);border-color:rgba(255,255,255,.16)}',
    '.d-stat,.d-note{border-radius:19px}',
    /* mode gradient + focus dim pass: exactly the approved preview.
       Focus = slate w/ teal+amber glows, Short break = night green,
       Long break = indigo; switching cross-fades the whole page.
       Start dims everything else back, hero scales/glows, clock
       breathes, and a light ring + pop fire the moment it starts. */
    'html.wia-desktop body{transition:background 1.2s ease}',
    'html.wia-desktop body[data-mode="short"]{background:radial-gradient(1100px 600px at 88% -12%,rgba(87,184,162,.30),transparent 60%),radial-gradient(950px 560px at -12% 112%,rgba(87,184,162,.10),transparent 55%),linear-gradient(160deg,#173a34 0%,#122e2a 46%,#0e2421 100%)}',
    'html.wia-desktop body[data-mode="long"]{background:radial-gradient(1100px 600px at 88% -12%,rgba(122,140,220,.28),transparent 60%),radial-gradient(950px 560px at -12% 112%,rgba(242,169,59,.08),transparent 55%),linear-gradient(160deg,#222a45 0%,#1b2138 46%,#141a2c 100%)}',
    '#wiaDesktop .d-top,#wiaDesktop .d-nav,#wiaDesktop .d-card,#wiaDesktop .d-greet,#wiaDesktop .d-keys{transition:opacity .9s ease,filter .9s ease}',
    '.d-hero{transition:transform .9s cubic-bezier(.22,1,.36,1),box-shadow .9s ease,border-color .9s ease,background 1.2s ease}',
    '#wiaDesktop::before{content:"";position:fixed;inset:0;pointer-events:none;z-index:40;opacity:0;transition:opacity 1.1s ease;background:radial-gradient(ellipse 62% 58% at 50% 46%,transparent 42%,rgba(4,8,12,.55) 100%)}',
    '#wiaDesktop.focusing::before{opacity:1}',
    '#wiaDesktop.focusing .d-top,#wiaDesktop.focusing .d-nav{opacity:.38;filter:saturate(.65)}',
    '#wiaDesktop.focusing .d-card,#wiaDesktop.focusing .d-greet,#wiaDesktop.focusing .d-keys{opacity:.42;filter:saturate(.65)}',
    '#wiaDesktop.focusing .d-hero{transform:scale(1.018);border-color:rgba(242,169,59,.45);box-shadow:inset 0 1px 0 rgba(255,255,255,.08),0 30px 70px rgba(0,0,0,.55),0 0 60px rgba(242,169,59,.14);position:relative;z-index:41}',
    '#wiaDesktop.focusing .d-clock{animation:dbreathe 4s ease-in-out infinite;text-shadow:0 0 34px rgba(242,169,59,.35)}',
    '@keyframes dbreathe{0%,100%{transform:scale(1)}50%{transform:scale(1.012)}}',
    '#wiaDesktop.focusing .d-hero .prog{box-shadow:0 0 12px rgba(242,169,59,.8)}',
    '.d-hero::after{content:"";position:absolute;inset:0;border-radius:inherit;pointer-events:none;opacity:0;box-shadow:inset 0 0 0 2px rgba(242,169,59,.7)}',
    '.d-hero.just-started::after{animation:dring 1.1s cubic-bezier(.22,1,.36,1) both}',
    '@keyframes dring{0%{opacity:.9;transform:scale(.985)}100%{opacity:0;transform:scale(1.02)}}',
    '.d-hero.just-started .d-clock{animation:dpopclock .7s cubic-bezier(.22,1,.36,1) both}',
    '@keyframes dpopclock{0%{transform:scale(.96)}55%{transform:scale(1.03)}100%{transform:scale(1)}}',
    'body[data-mode="short"] .d-hero .prog{background:#57b8a2}',
    'body[data-mode="long"] .d-hero .prog{background:#8fa0e0}',
    'body[data-mode="short"] #wiaDesktop.focusing .d-hero{border-color:rgba(87,184,162,.5);box-shadow:inset 0 1px 0 rgba(255,255,255,.08),0 30px 70px rgba(0,0,0,.55),0 0 60px rgba(87,184,162,.18)}',
    'body[data-mode="long"] #wiaDesktop.focusing .d-hero{border-color:rgba(143,160,224,.5);box-shadow:inset 0 1px 0 rgba(255,255,255,.08),0 30px 70px rgba(0,0,0,.55),0 0 60px rgba(122,140,220,.20)}',
    '@media (prefers-reduced-motion:reduce){#wiaDesktop.focusing .d-clock,.d-hero.just-started::after,.d-hero.just-started .d-clock{animation:none}#wiaDesktop .d-top,#wiaDesktop .d-nav,#wiaDesktop .d-card,.d-hero,#wiaDesktop::before,html.wia-desktop body{transition:none}}',

    /* task parity with the phone: steps panel, ⋮ menu, details/edit popups */
    '.d-taskwrap{position:relative}',
    '.d-task .t{cursor:pointer;min-width:0}',
    '.d-task .t:hover{color:var(--amber)}',
    '.d-stepsbtn{flex:none;display:inline-flex;align-items:center;gap:4px;background:var(--soft);',
    ' border:1px solid var(--line);border-radius:99px;padding:4px 10px;font-size:11px;',
    ' font-weight:800;color:var(--muted)}',
    '.d-stepsbtn:hover{color:var(--ink);background:var(--soft2)}',
    '.d-stepsbtn.all{color:var(--pond2);border-color:rgba(87,184,162,.4)}',
    '.d-stepsbtn i{font-style:normal;transition:transform .25s;display:inline-block}',
    '.d-stepsbtn.open i{transform:rotate(180deg)}',
    '.d-menubtn{flex:none;width:28px;height:28px;border-radius:10px;display:grid;place-items:center;',
    ' color:var(--muted);font-size:15px;font-weight:800}',
    '.d-menubtn:hover{background:var(--soft2);color:var(--ink)}',
    '.d-menu{position:absolute;right:0;top:44px;z-index:60;min-width:168px;padding:6px;',
    ' background:linear-gradient(165deg,#26384a,#1b2938 65%);border:1px solid rgba(255,255,255,.16);',
    ' border-radius:14px;box-shadow:0 22px 48px rgba(0,0,0,.55);animation:dpop .18s cubic-bezier(.22,1,.36,1) both}',
    '.d-menu button{display:block;width:100%;text-align:left;padding:9px 12px;border-radius:9px;',
    ' font-size:13px;font-weight:700;color:var(--ink)}',
    '.d-menu button:hover{background:rgba(255,255,255,.09)}',
    '.d-menu button.danger{color:#ff9d8a}',
    '.d-subpanel{margin:2px 0 12px 30px;background:rgba(0,0,0,.18);border:1px solid var(--line);',
    ' border-radius:13px;padding:10px 12px;animation:din .25s cubic-bezier(.22,1,.36,1) both}',
    '.d-subbar{height:5px;border-radius:99px;background:var(--soft2);overflow:hidden;margin-bottom:8px}',
    '.d-subbar i{display:block;height:100%;background:linear-gradient(90deg,var(--pond2),var(--amber));border-radius:99px;transition:width .35s}',
    '.d-subitem{display:flex;align-items:center;gap:9px;padding:6px 2px}',
    '.d-subitem .stick{width:18px;height:18px;flex:none;border-radius:50%;border:2px solid var(--checkline);',
    ' display:grid;place-items:center;color:transparent;font-size:10.5px}',
    '.d-subitem.done .stick{background:var(--pond2);border-color:var(--pond2);color:var(--bg)}',
    '.d-subitem .st{flex:1;font-size:12.5px;font-weight:700;cursor:pointer;min-width:0}',
    '.d-subitem.done .st{color:var(--muted);text-decoration:line-through}',
    '.d-subx{flex:none;color:var(--faint);width:24px;height:24px;border-radius:8px;font-size:11px}',
    '.d-subx:hover{background:rgba(255,120,100,.14);color:#ff9d8a}',
    '.d-subempty{color:var(--faint);font-size:12px;font-weight:700;padding:4px 2px 8px}',
    '.d-subadd{display:flex;gap:7px;margin-top:8px}',
    '.d-subadd input{flex:1;min-width:0;background:rgba(0,0,0,.24);border:1px solid var(--line);',
    ' border-radius:10px;color:var(--ink);font:inherit;font-size:12.5px;font-weight:700;',
    ' padding:8px 11px;outline:none}',
    '.d-subadd input:focus{border-color:rgba(242,169,59,.7);box-shadow:0 0 0 3px rgba(242,169,59,.15)}',
    '.d-subadd button{flex:none;background:var(--amber);color:var(--amber-ink);border-radius:10px;',
    ' padding:8px 14px;font-size:12.5px;font-weight:800}',
    '.d-popup.wide{width:min(560px,100%);max-height:88vh;overflow-y:auto}',
    '.d-popup .field{margin-top:14px}',
    '.d-popup .field>label{margin-left:2px}',
    '.d-popup input[type=date],.d-popup input[type=time],.d-popup input[type=number]{width:100%;',
    ' border:1px solid var(--line);border-radius:12px;color:var(--ink);font:inherit;font-weight:700;',
    ' outline:none;padding:10px 12px;font-size:13.5px;background:rgba(0,0,0,.24);color-scheme:dark}',
    '.d-popup input[type=date]:focus,.d-popup input[type=time]:focus,.d-popup input[type=number]:focus{',
    ' border-color:rgba(242,169,59,.75);box-shadow:0 0 0 3px rgba(242,169,59,.16)}',
    '.d-popgrid2{display:grid;grid-template-columns:1fr 1fr;gap:12px}',
    '.d-chipsrow{display:flex;gap:6px;flex-wrap:wrap}',
    '.d-chipsrow button{padding:7px 13px;border-radius:99px;background:rgba(255,255,255,.06);',
    ' border:1px solid var(--line);font-size:12px;font-weight:800;color:var(--muted)}',
    '.d-chipsrow button:hover{color:var(--ink)}',
    '.d-chipsrow button.on{background:rgba(242,169,59,.18);color:var(--amber);',
    ' border-color:rgba(242,169,59,.5)}',
    '.d-tvtitle{font-size:19px;line-height:1.35;letter-spacing:-.01em}',
    '.d-tvchips{display:flex;gap:7px;flex-wrap:wrap;margin-top:10px}',
    '.d-tvchips span{background:var(--soft);border:1px solid var(--line);border-radius:99px;',
    ' padding:4px 11px;font-size:11px;font-weight:800;color:var(--muted)}',
    '.d-tvchips span.solid{background:var(--amber-soft);color:var(--amber);border-color:var(--amber-glow)}',
    '.d-tvstats{display:grid;grid-template-columns:repeat(4,1fr);gap:9px;margin-top:15px}',
    '.d-tvstat{background:rgba(0,0,0,.2);border:1px solid var(--line);border-radius:13px;padding:11px 8px;text-align:center}',
    '.d-tvstat b{display:block;font-size:15px}',
    '.d-tvstat span{font-size:10px;color:var(--faint);font-weight:800;text-transform:uppercase;letter-spacing:.05em}',
    '.d-tvnote{color:var(--muted);font-size:13px;font-weight:600;line-height:1.6;white-space:pre-wrap}',
    '.d-tvrows{margin-top:15px;border-top:1px solid var(--line)}',
    '.d-tvrows div{display:flex;justify-content:space-between;gap:14px;padding:9px 2px;',
    ' border-bottom:1px solid var(--line);font-size:13px}',
    '.d-tvrows span{color:var(--faint);font-weight:700}',
    '.d-tvrows b{font-weight:800;text-align:right}',
    '.d-popactions{display:flex;gap:8px;margin-top:17px;flex-wrap:wrap;align-items:center}',
    '.d-popactions .grow{flex:1}',
    '.d-ghostbtn{padding:10px 16px;border-radius:12px;background:rgba(255,255,255,.07);',
    ' font-size:13px;font-weight:800;color:var(--muted)}',
    '.d-ghostbtn:hover{background:rgba(255,255,255,.13);color:var(--ink)}',
    '.d-dangerbtn{padding:10px 16px;border-radius:12px;background:rgba(255,110,90,.13);',
    ' border:1px solid rgba(255,110,90,.35);font-size:13px;font-weight:800;color:#ff9d8a}',
    '.d-dangerbtn:hover{background:rgba(255,110,90,.22)}',
    '.d-dangerbtn.solid{background:linear-gradient(180deg,#ff8a70,#f2604a);color:#2a0d06;border:0}',
    '.d-popup .save.wide{width:100%;margin-top:14px;padding:12px;font-size:14px}',

    /* task row polish: clean spacing, uniform icon buttons, visible check */
    '.d-task{gap:11px;padding:10px 6px;min-height:46px}',
    '.d-task.active,.d-task.done{padding-left:11px;padding-right:7px;margin:3px -4px}',
    '.d-task .tick{width:22px;height:22px;font-size:12px;font-weight:900;',
    ' color:rgba(255,255,255,.30);transition:all .2s}',
    '.d-task .tick:hover{border-color:var(--pond2);color:var(--pond2);transform:scale(1.1)}',
    '.d-task.done .tick{background:var(--pond2);border-color:var(--pond2);color:#0d1f1a;',
    ' box-shadow:0 4px 12px rgba(87,184,162,.4)}',
    '.d-task .t{font-size:13.5px;line-height:1.55;unicode-bidi:plaintext}',
    '.d-task .t .meta{display:block;margin-top:2px;color:var(--faint);font-size:10.5px;',
    ' font-weight:700;letter-spacing:.02em}',
    '.d-task.done .t .meta{color:rgba(127,216,195,.75)}',
    '.d-stepsbtn{height:28px;padding:0 11px}',
    '.d-task .play,.d-menubtn{width:28px;height:28px;flex:none}',
    '.d-task .play{font-size:11px}',
    '.d-subpanel{margin-left:33px}',
    /* courses card polish */
    '.d-courses-head{display:flex;align-items:baseline;justify-content:space-between;',
    ' margin:18px 2px 2px;padding-top:14px;border-top:1px solid var(--line)}',
    '.d-courses-head b{font-size:12px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;color:var(--muted)}',
    '.d-courses-head span{font-size:11px;font-weight:700;color:var(--faint)}',
    '.d-course{margin-top:8px;padding:11px 13px 12px}',
    '.d-course .nm{color:var(--ink);font-weight:800;font-size:13px;min-width:0;',
    ' white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.d-course .pct{flex:none;margin-left:10px}',
    '.d-course .bar{height:5px;margin-top:9px}',
    '.d-course .next{margin-top:8px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.d-course .next b{color:var(--muted);font-weight:800}',

    /* tasks page: head, sections, balanced columns */
    '.d-pagehead{display:flex;align-items:flex-end;gap:16px;flex-wrap:wrap;margin:2px 4px 16px}',
    '.d-pagehead h1{font-size:24px;letter-spacing:-.02em;line-height:1.1}',
    '.d-pagehead .sub{color:var(--muted);font-weight:700;font-size:13px;margin-top:4px}',
    '.d-pagehead .counts{margin-left:auto;display:flex;gap:8px;flex-wrap:wrap}',
    '.d-pagehead .counts span{background:var(--soft);border:1px solid var(--line);',
    ' border-radius:99px;padding:6px 13px;font-size:12px;font-weight:800;color:var(--muted)}',
    '.d-pagehead .counts b{color:var(--amber)}',
    '.d-dayprog{height:8px;border-radius:99px;background:rgba(0,0,0,.28);overflow:hidden;margin:14px 0 4px}',
    '.d-dayprog i{display:block;height:100%;border-radius:99px;',
    ' background:linear-gradient(90deg,var(--pond2),var(--amber));transition:width .5s}',
    '.d-sec{display:flex;align-items:center;gap:8px;margin:16px 2px 4px;',
    ' font-size:11px;font-weight:800;letter-spacing:.07em;text-transform:uppercase;color:var(--faint)}',
    '.d-sec:first-of-type{margin-top:10px}',
    '.d-sec .n{background:var(--soft2);border-radius:99px;padding:1px 8px;color:var(--muted)}',
    '.d-colstack{display:grid;gap:12px;align-content:start}',
    '.d-card .d-week{margin:12px 0 6px}',
    /* preview-exact geometry + no-blowout pass (Yousef's laptop photo):
       columns can no longer be forced wider than their share by long
       nowrap content, so the three focus cards keep the preview's
       1fr / 1.12fr / 1fr proportions at any large-screen width */
    '.d-focus{grid-template-columns:minmax(0,1fr) minmax(0,1.12fr) minmax(0,1fr);gap:12px}',
    '.d-focus>*,.d-grid3>*,.d-grid2>*,.d-jobs>*,.d-stats>*,.d-statgrid>*,.d-statgrid2>*,.d-kpis>*{min-width:0}',
    '.d-grid3{grid-template-columns:repeat(3,minmax(0,1fr))}',
    '.d-grid2{grid-template-columns:minmax(0,1.4fr) minmax(0,1fr)}',
    '.d-jobs{grid-template-columns:repeat(3,minmax(0,1fr))}',
    '.d-stats,.d-kpis{grid-template-columns:repeat(4,minmax(0,1fr))}',
    '.d-statgrid{grid-template-columns:repeat(3,minmax(0,1fr))}',
    '.d-statgrid2{grid-template-columns:minmax(0,1.35fr) minmax(0,1fr)}',
    '.d-card,.d-hero,.d-jobcard,.d-note,.d-stat,.d-chartcard{min-width:0}',
    '.d-brand,.d-pill,.d-topbtn{white-space:nowrap;flex:none}',
    /* task row like the preview: tick + full-width title + play on the
       first line; Steps pill drops to its own line instead of
       squeezing the title into one word per line */
    '.d-task{display:grid;grid-template-columns:22px minmax(0,1fr) 28px 28px;column-gap:10px;row-gap:7px;align-items:center}',
    '.d-task .tick{grid-column:1;grid-row:1}',
    '.d-task .t{grid-column:2;grid-row:1;min-width:0;overflow-wrap:normal;word-break:normal}',
    '.d-task .play{grid-column:3;grid-row:1}',
    '.d-task .d-menubtn{grid-column:4;grid-row:1}',
    '.d-task .d-stepsbtn{grid-column:2;grid-row:2;justify-self:start}',
    /* hero like the preview, sized by its own card so the clock and
       the mode tabs can never clip or wrap */
    '.d-hero{container-type:inline-size}',
    '.d-modes{display:flex;width:min(100%,340px);margin:0 auto}',
    '.d-modes button{flex:1 1 0;min-width:0;white-space:nowrap;padding:6px 8px;font-size:13px}',
    '.d-clock{font-size:clamp(56px,23cqw,92px);white-space:nowrap}',
    '.d-startrow{gap:12px}.d-start{padding:12px 38px}',
    '.d-chips button{padding:7px 11px}.d-custom input{width:46px}',
    /* right card courses exactly like the preview plan: name, %, bar */
    '.d-plan{margin-top:13px;display:grid;gap:8px}',
    '.d-plan .d-course{margin-top:0;padding:12px 13px}',
    '.d-plan .d-course .nm{color:var(--muted);font-weight:700}',
    /* applications Via: one compact dropdown, not dozens of chips */
    '.d-viaselect{background:var(--soft);border:1px solid var(--line);border-radius:99px;',
    ' padding:7px 12px;font:inherit;font-weight:800;font-size:12px;color:var(--ink);',
    ' cursor:pointer;max-width:300px;color-scheme:dark}',
    '.d-viaselect:hover{background:var(--soft2)}',
    '.d-viaselect:focus{outline:none;border-color:var(--amber-glow);box-shadow:0 0 0 3px var(--amber-soft)}',
    '.d-viaselect.on{background:var(--amber-soft);color:var(--amber);box-shadow:inset 0 0 0 1px var(--amber-glow)}',
    '.d-viaselect option{background:#1d2b38;color:#f2f6f8}',
    /* courses page light pass: the cat pill was stretching into a
       thick amber strip (flex column stretch) and the nested box
       made each card heavy; compact 4-across, no card-in-card */
    '.d-coursegrid{grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}',
    '.d-coursecard{min-height:0;padding:14px 15px;border-radius:16px}',
    '.d-coursecard .cat{align-self:flex-start}',
    '.d-coursecard h3{font-size:14px;margin:8px 0 6px;line-height:1.35}',
    '.d-coursecard .d-course{background:none;border:0;padding:0;margin-top:0!important}',
    '.d-coursecard .bar{height:4px;margin-top:8px}',
    '.d-coursecard .meta{margin-top:10px;padding-top:0}',
    /* nothing clipped below: desktop gets its scrollbar back (the
       phone hides it) and pages are sized to fit the screen */
    'html.wia-desktop{scrollbar-width:thin;scrollbar-color:rgba(255,255,255,.28) transparent}',
    'html.wia-desktop::-webkit-scrollbar{display:block;width:10px;height:10px}',
    'html.wia-desktop::-webkit-scrollbar-thumb{background:rgba(255,255,255,.22);border-radius:99px;border:2px solid transparent;background-clip:padding-box}',
    'html.wia-desktop::-webkit-scrollbar-track{background:transparent}',
    '.d-main{padding-bottom:30px}',
    '.d-fbar{padding:12px 14px}',
    /* screenshot pass at 1366x768 + Pomofocus sizing: Pomofocus works
       on his screen with a 620px column and a ~480px timer card, so
       the focus row is 320 / 480 / 320 instead of equal thirds */
    '.d-focus{grid-template-columns:minmax(0,1fr) minmax(0,1.5fr) minmax(0,1fr)}',
    '.d-clock{font-size:clamp(64px,26cqw,112px)}',
    '.d-modes button{font-size:14px;padding:7px 12px}',
    '.d-start{padding:14px 54px;font-size:17px}',
    '.d-custom input{width:58px}',
    '.d-more{display:block;width:100%;text-align:center;padding:9px;margin-top:6px;',
    ' border-radius:11px;background:rgba(255,255,255,.05);color:var(--muted);',
    ' font-size:12px;font-weight:800}',
    '.d-more:hover{color:var(--amber);background:rgba(242,169,59,.08)}',
    '.d-jobcard{min-height:0;padding:13px 15px}',
    '.d-jobcard .chip,.d-note .cat{line-height:1.5}',
    '.d-notes{align-items:start}',
    '.d-heat{justify-content:start;grid-auto-columns:9px}',
    /* screenshot round 2: plan courses stay inside their card,
       stats fit a 720px-tall laptop, custom placeholder readable */
    '.d-plan>*{min-width:0}.d-duck>div{min-width:0}.d-duck img{flex:none}',
    '.d-custom input{width:72px}',
    '.d-nav{padding-top:12px}.d-main{padding-top:18px}',
    '.d-pagehead{margin-bottom:10px}.d-pagehead h1{font-size:20px}',
    '.d-chartcard .d-chart{height:64px}',
    '.d-hbars{gap:4px}.d-chartcard .why{font-size:11px}',
    '.d-kpis .d-stat{padding:9px 14px}.d-kpis .d-stat b{font-size:18px}',
    /* screenshot round 3: last centimetres so pager/legend/estimate
       are on screen at 1280x720 too */
    '.d-nav{padding-top:10px}.d-main{padding-top:14px}',
    '.d-fbar{padding:10px 14px}',
    '.d-coursecard{padding:12px 14px}.d-jobcard{padding:12px 15px}',
    '.d-task{padding:9px 6px}.d-stepsbtn{height:26px}',
    '.d-week div{padding:6px 0}.d-est{padding:8px 12px;margin-top:8px}',
    '.d-chartcard .d-chart{height:56px}',
    '.d-heat{grid-template-rows:repeat(7,10px);gap:2px}',
    '.d-ring{width:68px;height:68px}.d-ring .hole{width:50px;height:50px}',
    '.d-chartcard{padding:13px 16px}.d-kpis{margin-bottom:12px}',
    '.d-statsgrid{gap:12px}.d-chartcard .why{margin:4px 0 8px}',
    /* statistics fit pass: whole page on screen, no clipped bottom */
    '.d-pagehead{margin-bottom:12px}.d-pagehead h1{font-size:22px}',
    '.d-kpis .d-stat{padding:10px 14px}.d-kpis .d-stat b{font-size:19px}',
    '.d-statgrid,.d-statgrid2{margin-top:10px}',
    '.d-chartcard{padding:12px 14px}.d-chartcard .d-chart{height:78px;margin-top:8px}',
    '.d-hbars{gap:5px;margin-top:9px}',
    '.d-hbar{grid-template-columns:64px 1fr 96px;font-size:11px}',
    '.d-ring{width:76px;height:76px}.d-ring .hole{width:56px;height:56px}',
    '.d-heat{grid-template-rows:repeat(7,11px);gap:3px}.d-heat i{width:9px;height:9px}',
    /* screenshot review fixes: tasks fit, drafts empty state,
       daily balance, no duplicated Finished, full book name */
    '.d-taskspage .d-task{padding:7px 6px;row-gap:5px;min-height:0}',
    '.d-taskspage .d-stepsbtn{height:24px;font-size:10.5px;padding:0 10px}',
    '.d-taskspage .d-sec{margin:12px 2px 2px}',
    '.d-taskspage .d-card .d-week{margin:10px 0 4px}',
    '.d-taskspage .d-week div{padding:5px 0}',
    '.d-taskspage .d-dayprog{margin:10px 0 3px}',
    '.d-draftempty{min-height:min(52vh,420px);display:flex;flex-direction:column;',
    ' align-items:center;justify-content:center;gap:8px;text-align:center;',
    ' border-style:dashed;padding:36px 24px}',
    '.d-draftempty img{width:74px;height:74px;border-radius:50%;object-fit:cover;',
    ' border:2.5px solid var(--amber);box-shadow:0 10px 26px rgba(0,0,0,.4)}',
    '.d-draftempty h3{font-size:17px;margin-top:6px}',
    '.d-draftempty p{color:var(--muted);font-weight:600;font-size:13px;max-width:420px;line-height:1.6}',
    '.d-draftempty .cta{margin-top:10px;background:linear-gradient(180deg,#f8c05c,var(--amber));',
    ' color:var(--amber-ink);font-weight:800;font-size:13.5px;padding:11px 24px;border-radius:12px;',
    ' box-shadow:0 8px 20px rgba(242,169,59,.3)}',
    '.d-draftempty .cta:hover{transform:translateY(-1px)}',
    '.d-filters button .cnt{opacity:.6;font-size:11px;margin-left:5px;font-variant-numeric:tabular-nums}',
    '.d-dailypage{align-items:stretch}',
    '.d-dailypage>.d-card{display:flex;flex-direction:column}',
    '.d-dailypage .d-goalbar{margin-top:18px}',
    '.d-daystats{display:grid;grid-template-columns:repeat(3,1fr);gap:9px;margin-top:auto;padding-top:18px}',
    '.d-daystat{background:rgba(0,0,0,.18);border:1px solid var(--line);border-radius:13px;',
    ' padding:11px 6px;text-align:center}',
    '.d-daystat b{display:block;font-size:16px}',
    '.d-daystat span{font-size:10px;color:var(--faint);font-weight:800;text-transform:uppercase;letter-spacing:.05em}',
    '.d-recalllist{margin-top:14px;border-top:1px solid var(--line);padding-top:6px}',
    '.d-recalllist .rlab{font-size:10.5px;font-weight:800;letter-spacing:.07em;',
    ' text-transform:uppercase;color:var(--faint);margin:6px 2px 4px}',
    '.d-recallrow{display:flex;align-items:center;gap:9px;padding:8px 2px;',
    ' border-bottom:1px solid var(--line);font-size:12.5px;font-weight:700}',
    '.d-recallrow:last-child{border-bottom:0}',
    '.d-recallrow .rt{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.d-recallrow .due{flex:none;color:var(--amber);font-size:10.5px;font-weight:800;',
    ' background:var(--amber-soft);border-radius:99px;padding:2px 9px}',
    '.d-recallrow .due.weak{color:#7fd8c3;background:var(--pond-soft)}',
    '.d-dailypage .d-task{padding:8px 6px;row-gap:5px;min-height:0}',
    '.d-dailypage .d-stepsbtn{height:24px;font-size:10.5px}',
    '.d-plan .d-course .nm{white-space:normal;overflow:visible;text-overflow:clip;line-height:1.4}',
    '.d-coursegrid{align-items:stretch}.d-coursecard{height:100%}',
    '.d-tasklist2{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:0 20px;align-items:start}',
    '.d-taskspage .d-task{padding:6px;row-gap:4px}',
    '.d-taskspage .d-task .t{font-size:13px}',
    '.d-taskspage .d-task .t .meta{display:inline;margin:0 0 0 7px}',
    '.d-taskspage .d-stepsbtn{height:22px}',
    '.d-tasklist2 .d-task .t{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}',
    '.d-taskspage .d-card{padding:15px 17px}',
    '.d-draftempty{min-height:calc(100vh - 330px)}',
    /* badge text sits dead-centre in its bubble: the mobile .chip
       min-height (38px) was leaking in and pushing words to the top */
    '.d-jobcard .chip,.d-job .chip,.d-note .cat,.d-recallrow .due,.d-duck .mood{' +
    'display:inline-flex;align-items:center;justify-content:center;min-height:0;' +
    'line-height:1.2;padding:4px 11px;vertical-align:middle}',
    /* tasks page improvements he approved: one wider column instead of
       two squeezed ones, Missed+Tomorrow merged into one smaller card,
       Steps beside the task name, finished names in full, smaller week */
    '.d-taskspage{grid-template-columns:minmax(0,1.85fr) minmax(0,1fr)}',
    '.d-tasklist2{grid-template-columns:minmax(0,1fr)}',
    '.d-tasklist2 .d-task .t{display:block;white-space:normal;overflow:visible}',
    '.d-taskspage .d-task{grid-template-columns:22px minmax(0,auto) auto minmax(0,1fr) 28px}',
    '.d-taskspage .d-task .d-stepsbtn{grid-column:3;grid-row:1;justify-self:start}',
    '.d-sidetasks .d-task .d-stepsbtn{grid-column:2;grid-row:2}',
    '.d-taskspage .d-task .play{grid-column:4;justify-self:end}',
    '.d-taskspage .d-task .d-menubtn{grid-column:5}',
    '.d-sidetasks .d-task{grid-template-columns:22px minmax(0,1fr) auto 28px 28px}',
    '.d-sidetasks .d-task .play{grid-column:4;justify-self:auto}',
    '.d-sidetasks .d-task .d-menubtn{grid-column:5}',
    '.d-taskspage .d-week{max-width:560px;gap:5px;margin:8px 0 2px}',
    '.d-taskspage .d-week div{padding:4px 0;font-size:10px;border-radius:9px}',
    '.d-taskspage .d-week i{width:5px;height:5px;margin-top:3px}',
    '.d-sidetasks{padding:13px 15px}',
    '.d-sidetasks .d-sec:first-child{margin-top:0}',
    '.d-sidetasks .d-empty{padding:8px 4px;font-size:12px}',
    '.d-sidetasks .d-task{padding:7px 4px;min-height:0}',
    '.d-sidetasks .d-task .t{flex:1}',
    /* ── 2026-12-19 laptop-photo pass: one top bar, compact pages ──
       His Acer Nitro 5 is 1920x1080 at 125% scaling, so the CSS
       viewport is ~1536 wide and ~760-826 tall with Chrome + taskbar.
       Pages must fit that, not the raw resolution. */
    '.d-top{gap:14px;padding:8px 18px}',
    '.d-brand img{width:36px;height:36px}',
    '.d-brand b{font-size:14.5px}.d-brand span{font-size:10.5px}',
    '.d-nav{flex:1;justify-content:center;padding:0;gap:2px;flex-wrap:nowrap}',
    '.d-nav button{padding:7px 13px;font-size:12.5px;white-space:nowrap}',
    '.d-topright{display:flex;align-items:center;gap:8px;flex:none;margin-left:auto}',
    '.d-pill{padding:6px 12px;font-size:12px}',
    '.d-topbtn{padding:7px 11px;font-size:12.5px}',
    '@media (max-width:1400px){.d-brand span{display:none}.d-nav button{padding:7px 9px;font-size:12px}.d-ic.streak{display:none}}',
    '.d-main{padding-top:16px;padding-bottom:18px}',
    /* greeting is one quiet line now (plan line removed at his say-so) */
    '.d-greet{margin:0 4px 12px}.d-greet b{font-size:17px}',
    /* focus: wider tasks column so titles wrap less, compact cards */
    '.d-focus{grid-template-columns:minmax(0,1.18fr) minmax(0,1.5fr) minmax(0,1fr)}',
    '.d-focus .d-card{padding:15px 16px}',
    '.d-focus .d-task{padding:7px 4px;row-gap:5px}',
    '.d-focus .d-task .t{font-size:12.5px;line-height:1.45}',
    '.d-task .t .meta{display:block;margin-top:2px;font-size:11px;color:var(--faint);font-weight:700}',
    '.d-taskspage .d-task .t .meta{display:inline;margin:0 0 0 7px}',
    '.d-clock{font-size:clamp(60px,24cqw,100px)}',
    '.d-hero{padding:18px 22px 16px}',
    '.d-plan{gap:8px;margin-top:11px}.d-plan .d-course{padding:10px 12px}',
    '.d-plan .d-course .bar{margin-top:7px}',
    '.d-duck img{width:52px;height:52px}',
    '.d-keys{margin-top:10px}',
    /* steps panel: compact, not a heavy box around empty content */
    '.d-subpanel{margin:2px 0 8px 30px;padding:8px 10px;border-radius:11px}',
    '.d-subempty{font-size:11.5px;padding:1px 2px 5px}',
    '.d-subadd{margin-top:5px;gap:6px}',
    '.d-subadd input{padding:6px 10px;font-size:12px;border-radius:9px}',
    '.d-subadd button{padding:6px 13px;font-size:12px;border-radius:9px}',
    '.d-subitem{padding:4px 2px}.d-subitem .st{font-size:12px}',
    '.d-stepsbtn{padding:3px 9px;font-size:10.5px}',
    /* courses: natural-height compact cards, pager on screen */
    '.d-coursegrid{align-items:start}',
    '.d-coursecard{height:auto;padding:12px 14px}',
    '.d-coursecard h3{font-size:13.5px;margin:7px 0 5px;line-height:1.35}',
    '.d-coursecard .bar{margin-top:7px}',
    '.d-coursecard .next{margin-top:7px;font-size:11.5px;white-space:normal;',
    ' display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;line-height:1.45}',
    '.d-coursecard .meta{margin-top:9px}',
    '.d-fbar{margin-bottom:12px}',
    /* statistics: whole page fits the real laptop viewport */
    '.d-pagehead{margin-bottom:10px}.d-pagehead h1{font-size:21px}',
    '.d-pagehead .sub{margin-top:2px;font-size:12.5px}',
    '.d-kpis .d-stat{padding:9px 14px}.d-kpis .d-stat b{font-size:18px}',
    '.d-statgrid,.d-statgrid2{margin-top:10px;gap:10px}',
    '.d-chartcard{padding:11px 14px}',
    '.d-chartcard .why{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.d-chartcard .d-chart{height:66px;margin-top:7px}',
    '.d-hbars{gap:4px;margin-top:8px}',
    '.d-hbar{font-size:11px}',
    '.d-ring{width:70px;height:70px}.d-ring .hole{width:52px;height:52px}',
    '.d-ringwrap{margin-top:9px}.d-minis{gap:5px;font-size:11.5px}',
    '.d-heatflex{display:flex;gap:22px;align-items:center;margin-top:11px}',
    '.d-heat{grid-template-rows:repeat(7,15px);grid-auto-columns:15px;gap:4px}',
    '.d-heat i{width:15px;height:15px;border-radius:4px}',
    '.d-heatlegend{margin-top:8px}',
    '.d-heatsum{display:grid;gap:10px;margin-left:auto;padding-right:6px}',
    '.d-heatsum div{display:flex;flex-direction:column}',
    '.d-heatsum b{font-size:17px;line-height:1.15}',
    '.d-heatsum span{font-size:10.5px;color:var(--faint);font-weight:800;text-transform:uppercase;letter-spacing:.05em}',
    '@media (max-height:790px){',
    ' .d-main{padding-top:12px}.d-pagehead{margin-bottom:8px}.d-pagehead h1{font-size:19px}',
    ' .d-kpis .d-stat{padding:7px 13px}.d-kpis .d-stat b{font-size:16.5px}',
    ' .d-chartcard{padding:10px 13px}.d-chartcard .d-chart{height:52px}',
    ' .d-hbars{gap:3px;margin-top:7px}.d-ring{width:62px;height:62px}.d-ring .hole{width:46px;height:46px}',
    ' .d-heat{grid-template-rows:repeat(7,13px);grid-auto-columns:13px;gap:3px}',
    ' .d-heat i{width:13px;height:13px}.d-heatflex{margin-top:9px}',
    ' .d-clock{font-size:clamp(54px,21cqw,88px)}.d-hero{padding:14px 20px 12px}',
    ' .d-greet{margin-bottom:9px}.d-coursecard{padding:11px 13px}.d-keys{display:none}}',
    /* wider + lighter: use the whole 1920 screen, smaller elements,
       more on screen at once (his 2026-12-19 direction) */
    '.d-main{max-width:min(1580px,97vw);padding-left:18px;padding-right:18px}',
    '.d-card{padding:15px 16px;border-radius:17px}',
    '.d-card h2{font-size:13.5px}',
    '.d-pagehead h1{font-size:20px}',
    '.d-notes{grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:10px}',
    '.d-jobs{gap:10px}.d-jobcard{padding:11px 13px}',
    '.d-coursegrid{gap:10px}',
    '.d-clock{font-size:clamp(56px,21cqw,92px)}',
    '.d-start{padding:12px 46px;font-size:16px}',
    '.d-heatflex{gap:34px}',
    '.d-heatsum{margin-left:0}',
    /* 2026-12-19 applications + focus fit pass from his real photos:
       at 125% scaling the CSS viewport is ~1536x760, so the third
       row of application cards and the pager must fit inside it,
       and the timer card must stop dwarfing its neighbours. */
    '.d-main{padding-top:12px;padding-bottom:12px}',
    '.d-pagehead{margin-bottom:8px}.d-pagehead h1{font-size:19px}',
    '.d-pagehead .sub{font-size:12px;margin-top:1px}',
    '.d-fbar{padding:9px 12px;margin-bottom:10px;border-radius:16px}',
    '.d-frow{margin-top:7px;gap:6px}',
    '.d-frow button{padding:4px 11px;font-size:11.5px}',
    '.d-search{padding:6px 13px}.d-search input{font-size:12.5px}',
    '.d-viaselect{padding:5px 11px;font-size:11.5px}',
    '.d-jobs{grid-template-columns:repeat(4,minmax(0,1fr));gap:9px}',
    '.d-jobcard{padding:10px 12px;border-radius:14px;min-height:0}',
    '.d-jobcard h3{font-size:13px;line-height:1.32;margin:0;display:-webkit-box;',
    ' -webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}',
    '.d-jobcard .co{font-size:12px;margin-top:1px;white-space:nowrap;',
    ' overflow:hidden;text-overflow:ellipsis}',
    '.d-jobcard .meta{font-size:11px;margin-top:3px;white-space:nowrap;',
    ' overflow:hidden;text-overflow:ellipsis}',
    '.d-jobcard .chips{padding-top:7px;gap:5px}',
    '.d-jobcard .chip{padding:2px 9px;font-size:10px}',
    '.d-pager{margin-top:10px;gap:5px}',
    '.d-pager button{min-width:30px;height:30px;font-size:12px;border-radius:10px}',
    '.d-pager .showing{font-size:11.5px}',
    '@media (max-width:1250px){.d-jobs{grid-template-columns:repeat(3,minmax(0,1fr))}}',
    '.d-focus{grid-template-columns:minmax(0,1.22fr) minmax(0,1fr) minmax(0,1.08fr);gap:11px}',
    '.d-hero{padding:14px 18px 13px;border-radius:17px}',
    '.d-modes{width:min(100%,320px)}',
    '.d-modes button{font-size:12.5px;padding:6px 10px}',
    '.d-clock{font-size:clamp(52px,19cqw,78px);margin:9px 0 1px}',
    '.d-now{font-size:12.5px}',
    '.d-startrow{gap:11px;margin-top:12px}',
    '.d-start{padding:11px 40px;font-size:15px;border-radius:12px}',
    '.d-icon{width:33px;height:33px}',
    '.d-dots{margin-top:11px}.d-dots i{width:8px;height:8px}',
    '.d-chips{margin-top:10px;gap:6px}.d-chips button{padding:6px 12px}',
    '.d-tl{margin-top:13px;padding-top:10px;border-top:1px solid var(--line)}',
    '.d-focus .d-card{padding:14px 15px}',
    '.d-plan{gap:7px;margin-top:10px}.d-plan .d-course{padding:9px 12px}',
    '.d-duck img{width:48px;height:48px}',
    '.d-greet{margin-bottom:10px}.d-greet b{font-size:16px}',
    '.d-jobs{align-items:start}.d-jobcard .chips{margin-top:7px}',
    '.d-focus{grid-template-columns:minmax(0,1.18fr) minmax(0,1.04fr) minmax(0,1.08fr)}',
    '.d-chips{flex-wrap:nowrap;gap:5px}.d-chips button{padding:6px 10px;font-size:11px}',
    '.d-custom{padding-left:9px;font-size:11px}.d-custom input{width:62px}',
    '.d-custom button{padding:5px 11px}',
    '.d-plan .d-course{padding:8px 11px}.d-plan .d-course .bar{margin-top:6px}',
    '.d-jobcard{padding:8px 11px}.d-jobcard h3{font-size:12.5px}',
    '.d-jobcard .co{font-size:11.5px;line-height:1.3}',
    '.d-jobcard .meta{font-size:10.5px;margin-top:2px}',
    '.d-jobcard .chips{margin-top:5px;padding-top:5px}',
    '.d-jobcard .chip{font-size:9.5px;padding:1px 8px}',
    /* 2026-12-19 top-right cluster: small clean icons only — Yousef
       called the big pills silly; icons do the job. Timer icon+time,
       flame+number, bell with status dot, sync icon; tooltips carry
       the words. No pill backgrounds or borders. */
    '.d-topright{gap:16px}',
    '.d-topright .d-ic{display:inline-flex;flex-direction:row;flex-wrap:nowrap;',
    ' align-items:center;gap:5px;font-size:13px;font-weight:800;line-height:1;',
    ' white-space:nowrap;background:none;border:none;padding:0}',
    '.d-topright .d-ic.timer{color:var(--amber)}',
    '.d-topright .d-ic.streak{color:#ffb25e}',
    '.d-topright .d-icbtn{position:relative;width:30px;height:30px;border-radius:50%;',
    ' display:inline-flex;align-items:center;justify-content:center;background:none;',
    ' border:none;color:var(--ink);font-size:16px;line-height:1;cursor:pointer;padding:0;',
    ' box-sizing:border-box;transition:background .18s,transform .18s}',
    '.d-topright .d-icbtn:hover{background:rgba(255,255,255,.1)}',
    '.d-topright .d-icbtn:active{transform:scale(.94)}',
    '#wiaDesktop .d-topright .d-icbtn.needkey{color:var(--amber)}',
    '.d-topright .ic{width:16px;height:16px;flex:0 0 16px;font-size:15px;line-height:1;',
    ' display:inline-flex;align-items:center;justify-content:center;text-align:center}',
    '.d-topright .ic svg{display:block;width:16px;height:16px;flex:0 0 16px;margin:auto}',
    '.d-notify .dot{position:absolute;top:3px;right:3px;width:7px;height:7px;',
    ' border-radius:50%;background:#57b8a2;box-shadow:0 0 0 2px rgba(87,184,162,.25)}',
    '.d-notify.off{color:var(--muted)}',
    '.d-notify.off .dot{background:rgba(255,255,255,.35);box-shadow:none}',
    /* 2026-12-19 nav pass: lighter and smaller, in step with the
       small top-right icons. No big white pill for the current page —
       quiet white text, a soft wash, and a small amber dot. */
    '.d-nav{gap:2px}',
    '#wiaDesktop .d-nav button{position:relative;padding:5px 10px 7px;',
    ' border-radius:8px;font-size:12px;font-weight:700;line-height:1.25;',
    ' color:var(--muted);background:none;box-shadow:none;',
    ' transition:color .18s,background .18s}',
    '#wiaDesktop .d-nav button:hover{color:var(--ink);background:rgba(255,255,255,.07)}',
    '#wiaDesktop .d-nav button.on,#wiaDesktop .d-nav button.on:hover{',
    ' color:#fff;background:rgba(255,255,255,.09);box-shadow:none}',
    '#wiaDesktop .d-nav button.on::after{content:"";position:absolute;',
    ' left:50%;bottom:2px;width:4px;height:4px;border-radius:50%;',
    ' background:var(--amber);transform:translateX(-50%)}',
    '@media (max-width:1500px){.d-brand span{display:none}.d-nav button{padding:5px 8px 7px}}',
    /* 2026-12-20: desktop colours = his phone identity (cream +
       green), approved from the preview; plus collapsible Focus
       side columns. Last in the cascade on purpose. */
    'html.wia-desktop body{',
    'background:',
    'radial-gradient(900px 480px at 92% -10%,rgba(87,184,162,.20),transparent 60%),',
    'radial-gradient(760px 460px at -8% 108%,rgba(217,236,220,.65),transparent 55%),',
    'linear-gradient(165deg,#f8f3e9 0%,#f4efe2 52%,#eef3e6 100%)!important;',
    'color:#17352c;min-height:100vh}',
    'html.wia-desktop body[data-mode="short"]{',
    'background:radial-gradient(900px 480px at 92% -10%,rgba(87,184,162,.30),transparent 60%),',
    'linear-gradient(165deg,#eef6ec,#e6f2e4)!important}',
    'html.wia-desktop body[data-mode="long"]{',
    'background:radial-gradient(900px 480px at 92% -10%,rgba(87,184,162,.16),transparent 60%),',
    'linear-gradient(165deg,#f3efe4,#eceadf)!important}',
    'html.wia-desktop #wiaDesktop{',
    '--ink:#17352c;--muted:#54685e;--faint:#8a9a90;',
    '--amber:#17806f;--amber-deep:#0f6b58;--amber-ink:#ffffff;',
    '--amber-soft:rgba(23,128,111,.12);--amber-glow:rgba(23,128,111,.35);',
    '--pond2:#17806f;--pond:#2b9a82;--pond-soft:rgba(23,128,111,.10);',
    '--card:rgba(255,255,255,.90);--soft:rgba(23,53,44,.05);--soft2:rgba(23,53,44,.09);',
    '--line:rgba(23,53,44,.10);--sheet:#ffffff;--checkline:rgba(23,53,44,.30);',
    '--onpond-soft:#54685e;--onpond-strong:#17352c;',
    '--shadow:0 1px 2px rgba(23,53,44,.05),0 10px 28px rgba(23,53,44,.07);',
    '--shadow-lg:0 2px 4px rgba(23,53,44,.06),0 22px 48px rgba(23,53,44,.13);',
    'color:var(--ink);font-size:13.5px}',
    'html.wia-desktop{scrollbar-color:rgba(23,53,44,.25) transparent}',
    'html.wia-desktop::-webkit-scrollbar-thumb{background:rgba(23,53,44,.22)}',
    '/* one quiet top bar: brand · pages · timer/streak/icons */',
    '#wiaDesktop .d-top{padding:7px 20px;gap:18px;background:rgba(255,255,255,.72);',
    'border-bottom:1px solid rgba(23,53,44,.08);backdrop-filter:blur(16px)}',
    '#wiaDesktop .d-brand{gap:9px}',
    '#wiaDesktop .d-brand img{width:30px;height:30px;border:0;box-shadow:0 0 0 3px #d9ecdc}',
    '#wiaDesktop .d-brand b{font-size:13.5px}',
    '#wiaDesktop .d-brand span{font-size:10.5px;color:var(--faint)}',
    '#wiaDesktop .d-nav{gap:2px}',
    '#wiaDesktop .d-nav button{padding:6px 12px;font-size:12.5px;font-weight:700;color:var(--muted);border-radius:99px}',
    '#wiaDesktop .d-nav button:hover{color:var(--ink);background:rgba(23,53,44,.06)}',
    '#wiaDesktop .d-nav button.on,#wiaDesktop .d-nav button.on:hover{',
    'background:#17806f;color:#fff;box-shadow:0 4px 12px rgba(23,128,111,.28)}',
    '#wiaDesktop .d-nav button.on::after{display:none}',
    '#wiaDesktop .d-topright{gap:8px}',
    '#wiaDesktop .d-topright .d-ic{display:inline-flex;align-items:center;gap:6px;',
    'background:#e4f0e2;border:1px solid rgba(23,128,111,.14);border-radius:99px;',
    'padding:4px 11px 4px 8px;font-size:12.5px;font-weight:800;color:#0f6b58;',
    'font-variant-numeric:tabular-nums}',
    '#wiaDesktop .d-topright .d-ic .ic{display:inline-flex}',
    '#wiaDesktop .d-topright .d-ic .today{opacity:.62;font-weight:700;font-size:11px}',
    '#wiaDesktop .d-topright .d-ic svg{width:15px;height:15px}',
    '#wiaDesktop .d-topright .d-icbtn{width:30px;height:30px;border-radius:50%;',
    'background:rgba(255,255,255,.85);border:1px solid rgba(23,53,44,.10);color:var(--ink)}',
    '#wiaDesktop .d-topright .d-icbtn:hover{background:#fff}',
    '#wiaDesktop .d-topright .d-icbtn svg{width:15px;height:15px}',
    '#wiaDesktop .d-topright .d-icbtn .dot{background:#17806f}',
    '/* page frame */',
    '#wiaDesktop .d-main{max-width:1440px;padding:18px 24px 20px}',
    '#wiaDesktop .d-greet{margin:0 2px 14px}',
    '#wiaDesktop .d-greet b{font-size:16.5px}',
    '#wiaDesktop .d-pagehead{margin-bottom:12px}',
    '#wiaDesktop .d-pagehead h1{font-size:20px;letter-spacing:-.01em}',
    '#wiaDesktop .d-pagehead .sub{font-size:12.5px;color:var(--muted)}',
    '#wiaDesktop .d-card,#wiaDesktop .d-chartcard,#wiaDesktop .d-note,#wiaDesktop .d-stat{',
    'background:var(--card);border:1px solid var(--line);border-radius:18px;',
    'padding:15px 17px;box-shadow:var(--shadow)}',
    '#wiaDesktop .d-card h2,#wiaDesktop .d-chartcard h2{font-size:13.5px}',
    '#wiaDesktop .d-plus{width:27px;height:27px;background:#17806f;color:#fff;font-size:17px;',
    'box-shadow:0 5px 13px rgba(23,128,111,.30)}',
    '/* focus */',
    '#wiaDesktop .d-focus{grid-template-columns:minmax(0,1fr) minmax(0,1.22fr) minmax(0,1fr);gap:14px}',
    '#wiaDesktop .d-hero{background:linear-gradient(160deg,#fdf8ec 0%,#eef6e9 55%,#dff0e2 100%);',
    'border:1px solid rgba(23,128,111,.20);border-radius:20px;padding:18px 22px 16px;',
    'box-shadow:var(--shadow)}',
    '#wiaDesktop .d-clock{font-size:74px;color:#17352c;margin:8px 0 0;letter-spacing:-.02em}',
    '#wiaDesktop .d-modes{background:rgba(255,255,255,.75);border:1px solid rgba(23,53,44,.08)}',
    '#wiaDesktop .d-modes button{font-size:12.5px;padding:6px 13px;color:var(--muted)}',
    '#wiaDesktop .d-modes button.on{background:#17806f;color:#fff;box-shadow:0 4px 11px rgba(23,128,111,.28)}',
    '#wiaDesktop .d-now{font-size:13px;color:var(--muted)}',
    '#wiaDesktop .d-start{background:linear-gradient(180deg,#1a8a74,#14705f);color:#fff;',
    'padding:11px 46px;font-size:15px;border-radius:99px;',
    'box-shadow:0 8px 20px rgba(23,128,111,.32)}',
    '#wiaDesktop .d-icon{width:34px;height:34px;background:rgba(255,255,255,.85);',
    'border:1px solid rgba(23,53,44,.10);color:var(--ink);font-size:14px}',
    '#wiaDesktop .d-chips button{background:rgba(255,255,255,.8);border:1px solid rgba(23,53,44,.09);',
    'color:var(--muted);font-size:12px;padding:5px 12px}',
    '#wiaDesktop .d-chips button.on{background:#17806f;color:#fff;border-color:#17806f}',
    '#wiaDesktop .d-custom{background:rgba(255,255,255,.8);border:1px solid rgba(23,53,44,.09)}',
    '#wiaDesktop .d-custom input{color:var(--ink)}',
    '#wiaDesktop .d-dots i{background:rgba(23,53,44,.14)}',
    '#wiaDesktop .d-dots i.done{background:#17806f}',
    '#wiaDesktop .d-tl .track{background:rgba(23,53,44,.10)}',
    '#wiaDesktop .d-tl .seg{background:#2b9a82}',
    '#wiaDesktop .d-tl .now{background:#0f6b58}',
    '#wiaDesktop .d-keys{color:var(--faint);font-size:11.5px;margin-top:12px}',
    '#wiaDesktop .d-keys b{background:rgba(255,255,255,.8);border:1px solid rgba(23,53,44,.12);color:var(--muted)}',
    '/* tasks / rows */',
    '#wiaDesktop .d-task{padding:8px 4px;border-bottom:1px solid rgba(23,53,44,.07)}',
    '#wiaDesktop .d-task .t{font-size:13px}',
    '#wiaDesktop .d-task .t .meta{font-size:11px;color:var(--faint)}',
    '#wiaDesktop .d-check{border-color:var(--checkline);background:#fff}',
    '#wiaDesktop .d-task.done .d-check{background:#17806f;border-color:#17806f;color:#fff}',
    '#wiaDesktop .d-stepsbtn{background:#eef4ea;border:1px solid rgba(23,53,44,.09);color:var(--muted)}',
    '#wiaDesktop .d-week div{background:rgba(23,53,44,.05);color:var(--muted)}',
    '#wiaDesktop .d-week .today{background:#17806f;color:#fff}',
    '#wiaDesktop .d-week i{background:rgba(23,53,44,.18)}',
    '#wiaDesktop .d-week .done i{background:#2b9a82}',
    '#wiaDesktop .d-week .today i{background:#fff}',
    '#wiaDesktop .d-est{background:#eef4ea;color:var(--muted)}',
    '#wiaDesktop .d-dayprog{background:rgba(23,53,44,.10)}',
    '#wiaDesktop .d-dayprog i{background:#17806f}',
    '#wiaDesktop .d-sec{color:var(--faint)}',
    '#wiaDesktop .d-sec .n{background:#e4f0e2;color:#0f6b58}',
    '#wiaDesktop .d-more{background:rgba(23,53,44,.05);color:var(--muted)}',
    '#wiaDesktop .d-more:hover{color:#0f6b58;background:#e4f0e2}',
    '/* duck + courses mini */',
    '#wiaDesktop .d-duck img{width:48px;height:48px;box-shadow:0 0 0 3px #d9ecdc}',
    '#wiaDesktop .d-duck .ar{font-size:14.5px}',
    '#wiaDesktop .d-duck .mood{background:#d9ecdc;color:#0f6b58;border:1px solid rgba(23,128,111,.18)}',
    '#wiaDesktop .d-goalbar{background:rgba(23,53,44,.10)}',
    '#wiaDesktop .d-goalbar i{background:linear-gradient(90deg,#2b9a82,#17806f)}',
    '#wiaDesktop .d-course{background:#f7f4ea;border:1px solid rgba(23,53,44,.08);border-radius:13px;padding:10px 12px}',
    '#wiaDesktop .d-course .bar{background:rgba(23,53,44,.10)}',
    '#wiaDesktop .d-course .bar i{background:linear-gradient(90deg,#2b9a82,#17806f)}',
    '#wiaDesktop .d-course .pct{color:#0f6b58}',
    '/* filters / cards grids */',
    '#wiaDesktop .d-fbar{background:var(--card);border:1px solid var(--line);border-radius:16px;',
    'padding:10px 14px;box-shadow:var(--shadow)}',
    '#wiaDesktop .d-search{background:#f7f4ea;border:1px solid rgba(23,53,44,.09)}',
    '#wiaDesktop .d-search input{color:var(--ink)}',
    '#wiaDesktop .d-frow button,#wiaDesktop .d-filters button{',
    'background:rgba(255,255,255,.85);border:1px solid rgba(23,53,44,.10);color:var(--muted)}',
    '#wiaDesktop .d-frow button.on,#wiaDesktop .d-filters button.on{',
    'background:#17806f;color:#fff;border-color:#17806f}',
    '#wiaDesktop .d-jobcard,#wiaDesktop .d-coursecard{padding:12px 14px;border-radius:16px}',
    '#wiaDesktop .d-jobcard h3,#wiaDesktop .d-coursecard h3,#wiaDesktop .d-note h3{font-size:13.5px}',
    '#wiaDesktop .d-jobcard .chip,#wiaDesktop .d-note .cat{',
    'background:#e4f0e2;color:#0f6b58;border:1px solid rgba(23,128,111,.14)}',
    '#wiaDesktop .d-coursecard .meta button{background:#e4f0e2;color:#0f6b58}',
    '#wiaDesktop .d-pager button{background:rgba(255,255,255,.85);border:1px solid rgba(23,53,44,.10);color:var(--muted)}',
    '#wiaDesktop .d-pager button.on{background:#17806f;color:#fff;border-color:#17806f}',
    '/* daily / stats */',
    '#wiaDesktop .d-daystat{background:#f7f4ea;border:1px solid rgba(23,53,44,.08)}',
    '#wiaDesktop .d-recallrow .due{background:#d9ecdc;color:#0f6b58}',
    '#wiaDesktop .d-recallrow .due.weak{background:#eef4ea;color:#54685e}',
    '#wiaDesktop .d-hbar .track{background:rgba(23,53,44,.10)}',
    '#wiaDesktop .d-hbar .track i{background:linear-gradient(90deg,#2b9a82,#17806f)}',
    '#wiaDesktop .d-hbar.best{color:#0f6b58}',
    '#wiaDesktop .d-ring .hole{background:#fff}',
    '#wiaDesktop .d-heat i{background:rgba(23,53,44,.10)}',
    '#wiaDesktop .d-heatlegend i{background:rgba(23,53,44,.12)}',
    '#wiaDesktop .d-heatlegend i.l1{background:#a8d8c4}',
    '#wiaDesktop .d-heatlegend i.l2{background:#2b9a82}',
    '#wiaDesktop .d-heatlegend i.l3{background:#0f6b58}',
    '#wiaDesktop .d-kpis .d-stat b{font-size:18px}',
    '/* popups */',
    '#wiaDesktop .d-popup{background:#fff;border:1px solid rgba(23,53,44,.10);color:var(--ink);',
    'box-shadow:var(--shadow-lg)}',
    '#wiaDesktop .d-popup input,#wiaDesktop .d-popup textarea{',
    'background:#f7f4ea;border:1px solid rgba(23,53,44,.12);color:var(--ink)}',
    '#wiaDesktop .d-popup .seg{background:rgba(23,53,44,.06)}',
    '#wiaDesktop .d-popup .seg button.on{background:#fff;color:var(--ink);',
    'box-shadow:0 2px 8px rgba(23,53,44,.12)}',
    '#wiaDesktop .d-popup .save,#wiaDesktop .sync-save{background:#17806f;color:#fff}',
    '#wiaDesktop .d-toast{background:#17352c;color:#f4efe2}',
    '#wiaDesktop .d-task.active{background:#eef6e9;border:1px solid rgba(23,128,111,.22);',
    'border-radius:13px;box-shadow:none}',
    '#wiaDesktop .d-greet{direction:ltr;justify-content:flex-start}',
    '#wiaDesktop .d-duck .ar{color:var(--ink)}',
    '#wiaDesktop .d-course .nm{color:var(--ink)}',
    'html.wia-desktop #wiaDesktop .d-nav button.on,',
    'html.wia-desktop #wiaDesktop .d-nav button.on:hover{background:#17806f;color:#fff;',
    'box-shadow:0 4px 12px rgba(23,128,111,.28);border-radius:99px;padding:6px 12px}',
    'html.wia-desktop #wiaDesktop .d-nav button.on::after{display:none}',
    '#wiaDesktop .d-now{color:var(--muted)}',
    '#wiaDesktop .d-now b{color:var(--ink)}',
    '#wiaDesktop .d-task .tick{width:21px;height:21px;border:2px solid rgba(23,128,111,.38);',
    'background:#fff;color:transparent}',
    '#wiaDesktop .d-task .tick:hover{border-color:#17806f;color:#17806f}',
    '#wiaDesktop .d-task.done .tick{background:#17806f;border-color:#17806f;color:#fff;box-shadow:none}',
    '#wiaDesktop .d-task.done{background:#eef6e9}',
    '#wiaDesktop .d-task.done .t .meta{color:var(--faint)}',
    '#wiaDesktop .d-pagehead .counts span{background:rgba(255,255,255,.85);',
    'border:1px solid rgba(23,53,44,.10);color:var(--muted)}',
    '#wiaDesktop .d-pagehead .counts b{color:#0f6b58}',
    '#wiaDesktop .d-heat i.l1{background:#a8d8c4}',
    '#wiaDesktop .d-heat i.l2{background:#2b9a82}',
    '#wiaDesktop .d-heat i.l3{background:#0f6b58}',
    '#wiaDesktop .d-taskspage .d-task{padding:5px 6px;min-height:0}',
    '#wiaDesktop .d-taskspage .d-sec{margin:10px 2px 2px}',
    '#wiaDesktop .d-taskspage .d-week div{padding:4px 0}',
    /* Timer card keeps its exact place and size whether the side
       columns are open or closed: fixed centre track, equal side
       tracks, collapsed rails hug the outer edges. */
    '#wiaDesktop .d-focus{grid-template-columns:minmax(0,1fr) clamp(460px,37.2%,540px) minmax(0,1fr)}',
    '#wiaDesktop .d-sidewrap{position:relative;min-width:0}',
    '#wiaDesktop .d-headactions{margin-left:auto;display:flex;align-items:center;gap:8px}',
    '#wiaDesktop .d-headactions .d-plus{margin-left:0;flex:none}',
    '#wiaDesktop .d-sidehead{display:flex;align-items:center;margin-bottom:8px}',
    '#wiaDesktop .d-coltoggle{flex:none;width:26px;height:26px;border-radius:50%;display:grid;place-items:center;font-size:15px;line-height:1;background:rgba(255,255,255,.9);border:1px solid rgba(23,53,44,.12);color:#0f6b58;box-shadow:0 2px 8px rgba(23,53,44,.10);transition:transform .18s,background .18s}',
    '#wiaDesktop .d-coltoggle:hover{background:#e4f0e2;transform:scale(1.08)}',
    '#wiaDesktop .d-rail{width:46px;height:100%;min-height:280px;border-radius:18px;background:rgba(255,255,255,.75);border:1px solid rgba(23,53,44,.10);box-shadow:var(--shadow);display:flex;flex-direction:column;align-items:center;gap:12px;padding:14px 0;color:#0f6b58;transition:background .18s}',
    '#wiaDesktop .d-focus .d-rail.left{justify-self:start}',
    '#wiaDesktop .d-focus .d-rail.right{justify-self:end}',
    '#wiaDesktop .d-rail:hover{background:#eef6e9}',
    '#wiaDesktop .d-rail .chev{width:26px;height:26px;border-radius:50%;display:grid;place-items:center;background:#e4f0e2;font-size:15px;line-height:1}',
    '#wiaDesktop .d-rail .lbl{writing-mode:vertical-rl;font-size:11.5px;font-weight:800;letter-spacing:.14em;text-transform:uppercase;color:var(--muted)}',
    '@media (prefers-reduced-motion:reduce){#wiaDesktop .d-focus{transition:none}}',
    /* ── charcoal dark (فحمي): same palette as the phone theme ── */
    'html.wia-desktop[data-dtheme="charcoal"] body{background:' +
    'radial-gradient(900px 480px at 92% -10%,rgba(245,197,24,.10),transparent 60%),' +
    'radial-gradient(760px 460px at -8% 108%,rgba(255,255,255,.05),transparent 55%),' +
    'linear-gradient(165deg,#131316 0%,#101012 52%,#0d0d0f 100%)!important;color:#f2f2f4}',
    'html.wia-desktop[data-dtheme="charcoal"] body[data-mode="short"],' +
    'html.wia-desktop[data-dtheme="charcoal"] body[data-mode="long"]{background:' +
    'radial-gradient(900px 480px at 92% -10%,rgba(245,197,24,.12),transparent 60%),' +
    'linear-gradient(165deg,#141417,#0f0f11)!important}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop{' +
    '--ink:#f2f2f4;--muted:#b8b8c0;--faint:#8e8e98;' +
    '--amber:#f5c518;--amber-deep:#ffd94d;--amber-ink:#221a00;' +
    '--amber-soft:rgba(245,197,24,.14);--amber-glow:rgba(245,197,24,.40);' +
    '--pond2:#f5c518;--pond:#ffd94d;--pond-soft:rgba(245,197,24,.12);' +
    '--card:rgba(27,27,31,.92);--soft:rgba(255,255,255,.05);--soft2:rgba(255,255,255,.09);' +
    '--line:rgba(255,255,255,.10);--sheet:#1b1b1f;--checkline:rgba(255,255,255,.32);' +
    '--onpond-soft:#b8b8c0;--onpond-strong:#f2f2f4;' +
    '--shadow:0 1px 2px rgba(0,0,0,.35),0 10px 28px rgba(0,0,0,.35);' +
    '--shadow-lg:0 2px 4px rgba(0,0,0,.4),0 22px 48px rgba(0,0,0,.45);color:var(--ink)}',
    'html.wia-desktop[data-dtheme="charcoal"]{scrollbar-color:rgba(255,255,255,.25) transparent}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-top{' +
    'background:rgba(16,16,18,.78);border-bottom:1px solid rgba(255,255,255,.08)}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-brand img{box-shadow:0 0 0 3px rgba(245,197,24,.35)}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-nav button:hover{background:rgba(255,255,255,.08)}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-nav button.on,' +
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-nav button.on:hover{' +
    'background:#f5c518;color:#221a00;box-shadow:0 4px 12px rgba(245,197,24,.30)}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-topright .d-ic{' +
    'background:rgba(245,197,24,.12);border:1px solid rgba(245,197,24,.22);color:#ffd94d}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-topright .d-icbtn{' +
    'background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.12);color:var(--ink)}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-topright .d-icbtn:hover{background:rgba(255,255,255,.14)}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-topright .d-icbtn .dot{background:#f5c518}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-plus{' +
    'background:#f5c518;color:#221a00;box-shadow:0 5px 13px rgba(245,197,24,.30)}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-hero{' +
    'background:linear-gradient(160deg,#1e1e22 0%,#1b1b1f 55%,#17171a 100%);' +
    'border:1px solid rgba(245,197,24,.22)}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-clock{color:#f2f2f4}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-modes{background:rgba(255,255,255,.07)}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-modes button.on{' +
    'background:#f5c518;color:#221a00;box-shadow:0 4px 11px rgba(245,197,24,.28)}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-start{' +
    'background:linear-gradient(180deg,#ffd94d,#f5c518);color:#221a00;' +
    'box-shadow:0 8px 20px rgba(245,197,24,.30)}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-icon{' +
    'background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.12);color:var(--muted)}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-chips button{' +
    'background:rgba(255,255,255,.06);color:var(--muted)}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-chips button.on{' +
    'background:#f5c518;color:#221a00;border-color:#f5c518}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-custom{background:rgba(255,255,255,.06)}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-dots i{background:rgba(255,255,255,.20)}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-dots i.done{background:#f5c518}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-tl .track{background:rgba(255,255,255,.10)}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-tl .seg{background:#f5c518}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-tl .now{background:#ffd94d}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-check{background:transparent}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-task.done .d-check,' +
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-task.done .tick{' +
    'background:#f5c518;border-color:#f5c518;color:#221a00}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-task .tick{background:transparent}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-task .tick:hover{border-color:#f5c518;color:#f5c518}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-task.active,' +
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-task.done{' +
    'background:rgba(245,197,24,.08);border-color:rgba(245,197,24,.22)}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-stepsbtn{' +
    'background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.10)}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-week .today{background:#f5c518;color:#221a00}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-week .done i{background:#ffd94d}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-week .today i{background:#221a00}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-est,' +
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-course,' +
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-search,' +
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-daystat{' +
    'background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.08)}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-dayprog i,' +
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-goalbar i,' +
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-course .bar i,' +
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-hbar .track i{' +
    'background:linear-gradient(90deg,#ffd94d,#f5c518)}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-sec .n,' +
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-duck .mood,' +
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-recallrow .due{' +
    'background:rgba(245,197,24,.14);color:#ffd94d;border:1px solid rgba(245,197,24,.22)}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-more:hover{color:#ffd94d;background:rgba(245,197,24,.12)}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-duck img{box-shadow:0 0 0 3px rgba(245,197,24,.35)}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-course .pct,' +
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-hbar.best,' +
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-pagehead .counts b{color:#ffd94d}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-pagehead .counts span{' +
    'background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.10)}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-pager button{' +
    'background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.12)}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-pager button.on{' +
    'background:#f5c518;color:#221a00;border-color:#f5c518}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-recallrow .due.weak{' +
    'background:rgba(255,255,255,.06);color:var(--muted)}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-hbar .track{background:rgba(255,255,255,.10)}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-ring .hole{background:#1b1b1f}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-heat i,' +
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-heatlegend i{background:rgba(255,255,255,.10)}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-heat i.l1,' +
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-heatlegend i.l1{background:rgba(245,197,24,.35)}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-heat i.l2,' +
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-heatlegend i.l2{background:rgba(245,197,24,.65)}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-heat i.l3,' +
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-heatlegend i.l3{background:#f5c518}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-popup{' +
    'background:#1b1b1f;border:1px solid rgba(255,255,255,.12);color:var(--ink)}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-popup input,' +
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-popup textarea{' +
    'background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.14);color:var(--ink)}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-popup .seg{background:rgba(255,255,255,.07)}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-popup .seg button.on{' +
    'background:rgba(255,255,255,.14);color:var(--ink);box-shadow:none}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-popup .save,' +
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .sync-save{background:#f5c518;color:#221a00}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-toast{background:#f2f2f4;color:#17171a}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-coltoggle{' +
    'background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.14);color:#ffd94d;' +
    'box-shadow:0 2px 8px rgba(0,0,0,.35)}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-coltoggle:hover{background:rgba(245,197,24,.16)}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-rail{' +
    'background:rgba(27,27,31,.85);border:1px solid rgba(255,255,255,.10);color:#ffd94d}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-rail:hover{background:rgba(245,197,24,.10)}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-rail .chev{background:rgba(245,197,24,.16)}',
    /* charcoal breaks keep their own colours: short = teal, long = indigo */
    'html.wia-desktop[data-dtheme="charcoal"] body[data-mode="short"]{background:' +
    'radial-gradient(900px 480px at 92% -10%,rgba(87,184,162,.28),transparent 60%),' +
    'radial-gradient(760px 460px at -8% 108%,rgba(87,184,162,.12),transparent 55%),' +
    'linear-gradient(165deg,#12211e 0%,#0f1a18 52%,#0c1413 100%)!important}',
    'html.wia-desktop[data-dtheme="charcoal"] body[data-mode="long"]{background:' +
    'radial-gradient(900px 480px at 92% -10%,rgba(122,140,220,.30),transparent 60%),' +
    'radial-gradient(760px 460px at -8% 108%,rgba(122,140,220,.12),transparent 55%),' +
    'linear-gradient(165deg,#171b2b 0%,#121522 52%,#0e101b 100%)!important}',
    'html.wia-desktop[data-dtheme="charcoal"] body[data-mode="short"] #wiaDesktop .d-hero{' +
    'background:linear-gradient(160deg,#1b2b27 0%,#17231f 55%,#121a17 100%);' +
    'border-color:rgba(87,184,162,.45)}',
    'html.wia-desktop[data-dtheme="charcoal"] body[data-mode="long"] #wiaDesktop .d-hero{' +
    'background:linear-gradient(160deg,#20263d 0%,#1a1f33 55%,#141827 100%);' +
    'border-color:rgba(143,160,224,.48)}',
    'html.wia-desktop[data-dtheme="charcoal"] body[data-mode="short"] #wiaDesktop .d-modes button.on,' +
    'html.wia-desktop[data-dtheme="charcoal"] body[data-mode="short"] #wiaDesktop .d-start{' +
    'background:linear-gradient(180deg,#63c9b2,#3fae96);color:#06231c;' +
    'box-shadow:0 5px 14px rgba(87,184,162,.32)}',
    'html.wia-desktop[data-dtheme="charcoal"] body[data-mode="long"] #wiaDesktop .d-modes button.on,' +
    'html.wia-desktop[data-dtheme="charcoal"] body[data-mode="long"] #wiaDesktop .d-start{' +
    'background:linear-gradient(180deg,#a3b2ea,#7d90d8);color:#10162e;' +
    'box-shadow:0 5px 14px rgba(122,140,220,.34)}',
    'html.wia-desktop[data-dtheme="charcoal"] body[data-mode="short"] #wiaDesktop .d-hero .prog{background:#63c9b2}',
    'html.wia-desktop[data-dtheme="charcoal"] body[data-mode="long"] #wiaDesktop .d-hero .prog{background:#a3b2ea}',
    'html.wia-desktop[data-dtheme="charcoal"] body[data-mode="short"] #wiaDesktop .d-topright .d-ic.timer{' +
    'background:rgba(87,184,162,.14);border-color:rgba(87,184,162,.30);color:#8fe0cd}',
    'html.wia-desktop[data-dtheme="charcoal"] body[data-mode="long"] #wiaDesktop .d-topright .d-ic.timer{' +
    'background:rgba(122,140,220,.16);border-color:rgba(143,160,224,.34);color:#bcc8f5}',
    /* charcoal Start: a clearly visible dim + hero glow (the plain
       dim disappears against the near-black background) */
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop::before{' +
    'background:radial-gradient(ellipse 58% 56% at 50% 46%,transparent 34%,rgba(0,0,0,.78) 100%)}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop.focusing .d-top,' +
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop.focusing .d-nav{opacity:.30;filter:saturate(.5) blur(.4px)}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop.focusing .d-card,' +
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop.focusing .d-greet,' +
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop.focusing .d-keys,' +
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop.focusing .d-rail{opacity:.26;filter:saturate(.5) blur(.6px)}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop.focusing .d-hero{' +
    'transform:scale(1.025);border-color:rgba(245,197,24,.65);' +
    'box-shadow:inset 0 1px 0 rgba(255,255,255,.10),0 34px 80px rgba(0,0,0,.70),0 0 90px rgba(245,197,24,.28)}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop.focusing .d-clock{' +
    'text-shadow:0 0 42px rgba(245,197,24,.55)}',
    'html.wia-desktop[data-dtheme="charcoal"] body[data-mode="short"] #wiaDesktop.focusing .d-hero{' +
    'border-color:rgba(99,201,178,.70);box-shadow:inset 0 1px 0 rgba(255,255,255,.10),0 34px 80px rgba(0,0,0,.70),0 0 90px rgba(87,184,162,.34)}',
    'html.wia-desktop[data-dtheme="charcoal"] body[data-mode="short"] #wiaDesktop.focusing .d-clock{' +
    'text-shadow:0 0 42px rgba(87,184,162,.60)}',
    'html.wia-desktop[data-dtheme="charcoal"] body[data-mode="long"] #wiaDesktop.focusing .d-hero{' +
    'border-color:rgba(163,178,234,.72);box-shadow:inset 0 1px 0 rgba(255,255,255,.10),0 34px 80px rgba(0,0,0,.70),0 0 90px rgba(122,140,220,.36)}',
    'html.wia-desktop[data-dtheme="charcoal"] body[data-mode="long"] #wiaDesktop.focusing .d-clock{' +
    'text-shadow:0 0 42px rgba(143,160,224,.62)}',
    /* greeting centred on the page, above the timer card */
    '#wiaDesktop .d-greet{justify-content:center;text-align:center}',
    /* 2026-12-21: the Focus Tasks card was clipped at the bottom
       on his laptop (4 rows + week strip + estimate taller than
       the ~760px viewport). Three slot rows now, and the card is
       compact enough that the whole card — week strip and
       estimate included — sits on screen. */
    '#wiaDesktop .d-focus .d-card{padding:13px 15px 12px}',
    '#wiaDesktop .d-focus .d-card h2{margin-bottom:2px}',
    '#wiaDesktop .d-focus .d-task{padding:6px 4px;row-gap:4px}',
    '#wiaDesktop .d-focus .d-task .t{font-size:12.5px;line-height:1.4}',
    '#wiaDesktop .d-focus .d-task .t>bdi{display:-webkit-box;-webkit-line-clamp:2;',
    '-webkit-box-orient:vertical;overflow:hidden}',
    '#wiaDesktop .d-focus .d-task .t .meta{margin-top:1px;font-size:10.5px}',
    '#wiaDesktop .d-focus .d-stepsbtn{height:23px;font-size:10.5px;padding:0 10px}',
    '#wiaDesktop .d-focus .d-card .d-week{margin:9px 0 0}',
    '#wiaDesktop .d-focus .d-week div{padding:5px 0;font-size:10px;border-radius:9px}',
    '#wiaDesktop .d-focus .d-week i{width:5px;height:5px;margin-top:3px}',
    '#wiaDesktop .d-focus .d-est{margin-top:8px;padding:7px 11px;font-size:12px}',
    '#wiaDesktop .d-focus .d-more{padding:7px;margin-top:4px}',
    '@media (max-height:790px){#wiaDesktop .d-main{padding-top:10px}',
    '#wiaDesktop .d-greet{margin-bottom:8px}',
    '#wiaDesktop .d-focus .d-task{padding:5px 4px}',
    '#wiaDesktop .d-focus .d-card .d-week{margin-top:7px}}',
    /* 2026-12-21: Steps and Play ran into each other on desktop
       Tasks — the title track was auto-sized, so a long title
       squeezed the Play column to nothing and the button
       overflowed left over Steps. Fixed tracks now: the title
       is the only flexible column and wraps inside it. */
    '#wiaDesktop .d-taskspage .d-task{grid-template-columns:22px minmax(0,1fr) auto 28px 28px;column-gap:9px}',
    '#wiaDesktop .d-taskspage .d-task .t{grid-column:2;grid-row:1;min-width:0}',
    '#wiaDesktop .d-taskspage .d-task .d-stepsbtn{grid-column:3;grid-row:1;justify-self:start;flex:none}',
    '#wiaDesktop .d-taskspage .d-task .play{grid-column:4;grid-row:1;justify-self:center;width:28px;flex:none}',
    '#wiaDesktop .d-taskspage .d-task .d-menubtn{grid-column:5;grid-row:1;width:28px;flex:none}',
    '#wiaDesktop .d-sidetasks .d-task{grid-template-columns:22px minmax(0,1fr) 28px 28px}',
    '#wiaDesktop .d-sidetasks .d-task .d-stepsbtn{grid-column:2;grid-row:2;justify-self:start}',
    '#wiaDesktop .d-sidetasks .d-task .play{grid-column:3;grid-row:1;justify-self:center}',
    '#wiaDesktop .d-sidetasks .d-task .d-menubtn{grid-column:4;grid-row:1}',
    '#wiaDesktop .d-focus .d-task{grid-template-columns:22px minmax(0,1fr) 28px 28px;column-gap:9px}',
    '#wiaDesktop .d-focus .d-task .d-stepsbtn{grid-column:2;grid-row:2;justify-self:start}',
    '#wiaDesktop .d-focus .d-task .play{grid-column:3;grid-row:1;justify-self:center;width:28px}',
    '#wiaDesktop .d-focus .d-task .d-menubtn{grid-column:4;grid-row:1;width:28px}',
    /* 2026-12-21: Applications filters were pale/invisible in
       charcoal — they kept the cream theme's near-white button
       background under charcoal's light text. Dark buttons with
       light text there, yellow for the active one; and the page
       is compacted so the pager sits on screen at ~760px tall
       instead of clipped below the fold. */
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-frow button,' +
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-filters button{' +
    'background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.16);color:#e8e8ec}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-frow button:hover,' +
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-filters button:hover{' +
    'background:rgba(255,255,255,.14);color:#fff}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-frow button.on,' +
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-filters button.on{' +
    'background:#f5c518;border-color:#f5c518;color:#221a00;box-shadow:0 3px 10px rgba(245,197,24,.28)}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-frow .flab{color:#a8a8b2}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-frow .clear{color:#ffd94d;background:none;border:0}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-search input{color:#f2f2f4}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-search input::placeholder{color:#8e8e98}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-viaselect{' +
    'background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.16);color:#e8e8ec}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-viaselect.on{' +
    'background:#f5c518;border-color:#f5c518;color:#221a00}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-pager button{color:#e8e8ec}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-pager .showing,' +
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-pager .dots{color:#a8a8b2}',
    '#wiaDesktop .d-fbar{padding:8px 12px;margin-bottom:8px}',
    '#wiaDesktop .d-frow{margin-top:5px;gap:5px}',
    '#wiaDesktop .d-frow button{padding:3px 10px;font-size:11.5px}',
    '#wiaDesktop .d-search{padding:5px 12px}',
    '#wiaDesktop .d-viaselect{padding:4px 10px;font-size:11.5px}',
    '#wiaDesktop .d-jobs{gap:8px}',
    '#wiaDesktop .d-jobcard{padding:8px 11px}',
    '#wiaDesktop .d-jobcard h3{font-size:12.5px;line-height:1.3}',
    '#wiaDesktop .d-jobcard .co{font-size:11.5px;margin-top:1px}',
    '#wiaDesktop .d-jobcard .meta{font-size:10.5px;margin-top:2px}',
    '#wiaDesktop .d-jobcard .chips{margin-top:4px;padding-top:4px}',
    '#wiaDesktop .d-pager{margin-top:8px}',
    '#wiaDesktop .d-pager button{min-width:29px;height:29px}',
    /* 2026-12-21: Courses cards clipped at the bottom too (3 rows
       of tall cards + pager past the ~760px viewport), and the
       cat/meta pills kept cream colours in charcoal. Compact
       cards, one-line Next, dark pills with yellow text there. */
    '#wiaDesktop .d-coursegrid{gap:8px}',
    '#wiaDesktop .d-coursecard{padding:10px 12px;border-radius:15px}',
    '#wiaDesktop .d-coursecard .cat{padding:2px 8px;font-size:9.5px}',
    '#wiaDesktop .d-coursecard h3{font-size:12.5px;line-height:1.3;margin:5px 0 4px;',
    'display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}',
    '#wiaDesktop .d-coursecard .d-course .nm{font-size:11.5px}',
    '#wiaDesktop .d-coursecard .d-course .pct{font-size:13px}',
    '#wiaDesktop .d-coursecard .bar{margin-top:5px}',
    '#wiaDesktop .d-coursecard .next{margin-top:5px;font-size:11px;line-height:1.35;',
    'white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:block}',
    '#wiaDesktop .d-coursecard .meta{margin-top:7px;font-size:10.5px}',
    '#wiaDesktop .d-coursecard .meta button{padding:3px 9px;font-size:10.5px}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-coursecard .cat,' +
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-coursecard .meta button{' +
    'background:rgba(245,197,24,.14);border:1px solid rgba(245,197,24,.24);color:#ffd94d}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-coursecard .next{color:#b8b8c0}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-coursecard .meta{color:#a8a8b2}',
    '#wiaDesktop .d-coursecard .d-course{background:none;border:0;padding:0;margin-top:2px!important;box-shadow:none}',
    /* 2026-12-21: Drafts — cards open now (they had no click at
       all), filters readable in charcoal, New draft is a clear
       primary button instead of a pale pill. */
    '#wiaDesktop .d-draftcard{cursor:pointer;transition:transform .18s,border-color .18s}',
    '#wiaDesktop .d-draftcard:hover{transform:translateY(-2px)}',
    '#wiaDesktop .d-filters{margin-bottom:10px;align-items:center}',
    '#wiaDesktop .d-filters button{padding:5px 12px;font-size:11.5px}',
    '#wiaDesktop .d-filters .d-newdraft{background:#17806f;border:1px solid #17806f;color:#fff;',
    'box-shadow:0 4px 12px rgba(23,128,111,.28)}',
    '#wiaDesktop .d-filters .d-newdraft:hover{background:#0f6b58;color:#fff}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-filters .d-newdraft{' +
    'background:#f5c518;border-color:#f5c518;color:#221a00;box-shadow:0 4px 12px rgba(245,197,24,.28)}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-filters .d-newdraft:hover{background:#ffd94d;color:#221a00}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-note .cat{' +
    'background:rgba(245,197,24,.14);border:1px solid rgba(245,197,24,.24);color:#ffd94d}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-note p{color:#c9c9d1}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-note .meta{color:#a8a8b2}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-note .meta button{color:#e8e8ec}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-note .meta button.on{color:#ffd94d}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-note .meta a{color:#ffd94d!important}',
    '#wiaDesktop .d-draftimg{width:100%;max-height:320px;object-fit:contain;border-radius:14px;margin:6px 0 12px}',
    '#wiaDesktop .d-draftlink{margin-top:10px;word-break:break-all;font-size:12.5px;font-weight:700}',
    '#wiaDesktop .d-draftlink a{color:var(--amber)}',
    '#wiaDesktop .d-draftopen{display:inline-flex;align-items:center;text-decoration:none}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-ghostbtn{' +
    'background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.14);color:#e8e8ec}',
    /* 2026-12-21: desktop Daily was read-only — no question, no
       flip, no grade. Interactive recall card now, same question/
       answer rendering and grading as the phone. */
    '#wiaDesktop .d-dailypage{grid-template-columns:minmax(0,.85fr) minmax(0,1.35fr) minmax(0,1fr);align-items:start}',
    '#wiaDesktop .d-recallrow{width:100%;text-align:left;background:none;border:0;border-bottom:1px solid var(--line);cursor:pointer;font:inherit}',
    '#wiaDesktop .d-recallrow:hover{background:var(--soft)}',
    '#wiaDesktop .d-recallrow.on{background:var(--amber-soft);border-radius:10px}',
    '#wiaDesktop .d-qa{margin-top:12px;border:1px solid var(--line);border-radius:15px;padding:13px 15px;background:var(--soft)}',
    '#wiaDesktop .d-qa{--qa-accent:#17806f;color:var(--ink)}',
    '#wiaDesktop .d-qa-q{font-size:14px;line-height:1.65;font-weight:700}',
    '#wiaDesktop .d-qa-a{margin-top:12px;padding-top:12px;border-top:1px solid var(--line);',
    'max-height:205px;overflow-y:auto;font-size:13px;line-height:1.65}',
    '#wiaDesktop .d-flip{width:100%;margin-top:12px;padding:11px;border-radius:12px;',
    'background:#17806f;color:#fff;font-weight:800;font-size:13px}',
    '#wiaDesktop .d-flip:hover{background:#0f6b58}',
    '#wiaDesktop .d-grade{display:flex;gap:8px;margin-top:12px}',
    '#wiaDesktop .d-grade button{flex:1;padding:10px;border-radius:12px;font-weight:800;font-size:12.5px;',
    'background:rgba(255,255,255,.85);border:1px solid rgba(23,53,44,.14);color:var(--ink)}',
    '#wiaDesktop .d-grade button.good{background:#17806f;border-color:#17806f;color:#fff}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-qa{--qa-accent:#f5c518;background:rgba(255,255,255,.04)}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-flip{background:#f5c518;color:#221a00}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-flip:hover{background:#ffd94d}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-grade button{' +
    'background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.16);color:#e8e8ec}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-grade button.good{' +
    'background:#f5c518;border-color:#f5c518;color:#221a00}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-recallrow.on{background:rgba(245,197,24,.12)}',
    /* courses: last centimetres so the pager is on screen */
    '#wiaDesktop .d-coursecard{padding:9px 12px 8px}',
    '#wiaDesktop .d-coursecard h3{margin:4px 0 3px}',
    '#wiaDesktop .d-coursecard .meta{margin-top:6px}',
    '#wiaDesktop .d-fbar{margin-bottom:7px}',
    '#wiaDesktop .d-dailypage .d-pile{padding:8px 6px}',
    '#wiaDesktop .d-dailypage .d-recallrow{padding:6px 8px}',
    '#wiaDesktop .d-dailypage .d-card{padding:14px 16px}',
    'html.wia-desktop #wiaDesktop .d-coursecard .d-course{background:none;border:0;padding:0;box-shadow:none}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-jobcard .chip{' +
    'background:rgba(245,197,24,.13);border:1px solid rgba(245,197,24,.24);color:#ffd94d}',
    /* centred icons: SVG glyphs in exact-centre buttons (2026-12-21) */
    '#wiaDesktop .dic{display:block;flex:none}',
    '#wiaDesktop .tick,#wiaDesktop .stick,#wiaDesktop .d-plus,#wiaDesktop .d-icon,',
    '#wiaDesktop .d-coltoggle,#wiaDesktop .d-rail .chev,#wiaDesktop .pop-x,',
    '#wiaDesktop .pop-ico,#wiaDesktop .play,#wiaDesktop .d-menubtn,#wiaDesktop .d-subx,',
    '#wiaDesktop .d-ltick,#wiaDesktop .d-lbtn{padding:0;line-height:0}',
    '#wiaDesktop .d-stepsbtn{display:inline-flex;align-items:center;gap:4px;line-height:1}',
    '#wiaDesktop .d-stepsbtn i{display:inline-flex;transition:transform .25s}',
    '#wiaDesktop .d-stepsbtn.open i{transform:rotate(180deg)}',
    '#wiaDesktop .d-search .dic{color:var(--faint)}',
    /* courses interactive (2026-12-21): open / add / edit / pull / drag */
    '#wiaDesktop .d-coursecard{cursor:pointer;transition:transform .18s,border-color .18s}',
    '#wiaDesktop .d-coursecard:hover{transform:translateY(-2px)}',
    '#wiaDesktop .d-coursecard .meta button{cursor:pointer}',
    '#wiaDesktop .d-newcourse{background:#17806f;border:1px solid #17806f;color:#fff;',
    'border-radius:99px;padding:7px 15px;font-weight:800;font-size:12.5px;',
    'box-shadow:0 4px 12px rgba(23,128,111,.28);display:inline-flex;align-items:center;gap:6px}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-newcourse{',
    'background:#f5c518;border-color:#f5c518;color:#221a00}',
    '#wiaDesktop .d-cdetail{max-width:860px;margin:0 auto}',
    '#wiaDesktop .d-chead{display:flex;align-items:center;gap:13px;margin:2px 4px 13px}',
    '#wiaDesktop .d-cback{width:36px;height:36px;border-radius:50%;flex:none;display:grid;',
    'place-items:center;background:var(--card);border:1px solid var(--line);color:var(--ink)}',
    '#wiaDesktop .d-chead h1{font-size:22px;line-height:1.2;margin:0}',
    '#wiaDesktop .d-chead .sub{color:var(--muted);font-weight:700;font-size:12.5px;margin-top:3px}',
    '#wiaDesktop .d-cring{margin-left:auto;width:56px;height:56px;border-radius:50%;flex:none;',
    '#wiaDesktop .d-cring span{width:44px;height:44px;border-radius:50%;background:var(--sheet);display:grid;place-items:center;font-size:13px}',
    'display:grid;place-items:center;font-weight:900;font-size:14px;color:var(--ink)}',
    '#wiaDesktop .d-ctools{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:12px}',
    '#wiaDesktop .d-ctools .grow{flex:1}',
    '#wiaDesktop .d-dailytog{display:inline-flex;align-items:center;gap:8px;font-weight:800;',
    'font-size:12.5px;color:var(--muted)}',
    '#wiaDesktop .d-dailytog .tog{width:44px;height:25px;border-radius:99px;position:relative;',
    'background:var(--soft2);border:1px solid var(--line);transition:background .2s;flex:none}',
    '#wiaDesktop .d-dailytog .tog::after{content:"";position:absolute;top:2px;left:2px;',
    'width:19px;height:19px;border-radius:50%;background:#fff;box-shadow:0 1px 4px rgba(0,0,0,.3);transition:left .2s}',
    '#wiaDesktop .d-dailytog .tog.on{background:#17806f}',
    '#wiaDesktop .d-dailytog .tog.on::after{left:21px}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-dailytog .tog.on{background:#f5c518}',
    '#wiaDesktop .d-lessons{max-height:calc(100vh - 330px);min-height:180px;overflow-y:auto;',
    'padding-right:2px}',
    '#wiaDesktop .d-lesson{display:flex;align-items:center;gap:11px;padding:9px 8px;',
    'border-bottom:1px solid var(--line);border-radius:10px}',
    '#wiaDesktop .d-lesson:last-child{border-bottom:0}',
    '#wiaDesktop .d-lesson.next{background:var(--amber-soft)}',
    '#wiaDesktop .d-lesson.dragging{opacity:.45}',
    '#wiaDesktop .d-lesson.dragover{box-shadow:inset 0 2px 0 var(--amber)}',
    '#wiaDesktop .d-grip{color:var(--faint);cursor:grab;display:grid;place-items:center;',
    'width:20px;height:30px;flex:none}',
    '#wiaDesktop .d-ltick{width:23px;height:23px;border-radius:50%;flex:none;display:grid;',
    'place-items:center;border:2px solid var(--checkline);background:transparent;color:transparent}',
    '#wiaDesktop .d-lesson.done .d-ltick{background:#17806f;border-color:#17806f;color:#fff}',
    'html.wia-desktop[data-dtheme="charcoal"] #wiaDesktop .d-lesson.done .d-ltick{',
    'background:#f5c518;border-color:#f5c518;color:#221a00}',
    '#wiaDesktop .d-ltick:hover{border-color:#17806f;color:#17806f}',
    '#wiaDesktop .d-lesson .lt{flex:1;min-width:0;font-weight:700;font-size:13.5px;line-height:1.4}',
    '#wiaDesktop .d-lesson.done .lt{color:var(--muted);text-decoration:line-through}',
    '#wiaDesktop .d-lesson .lstate{display:block;font-size:10px;font-weight:800;',
    'letter-spacing:.06em;color:var(--faint);margin-top:1px}',
    '#wiaDesktop .d-lesson.next .lstate{color:var(--amber)}',
    '#wiaDesktop .d-lbtn{width:30px;height:30px;border-radius:10px;flex:none;display:grid;',
    'place-items:center;color:var(--muted);background:var(--soft)}',
    '#wiaDesktop .d-lbtn:hover{color:var(--amber)}',
    '#wiaDesktop .d-cform .field{margin-top:13px}',
    '#wiaDesktop .d-cform label{display:block;font-size:10.5px;font-weight:800;',
    'color:var(--faint);text-transform:uppercase;letter-spacing:.09em;margin:0 0 7px 4px}',
    '#wiaDesktop .d-cform input[type=text],#wiaDesktop .d-cform input[type=url],',
    '#wiaDesktop .d-cform input[type=number],#wiaDesktop .d-cform textarea{width:100%;',
    'box-sizing:border-box;padding:11px 13px;font-size:14px}',
    '#wiaDesktop .d-checkrow{display:flex;align-items:center;gap:9px;margin-top:15px;',
    'font-weight:800;font-size:13px;color:var(--muted);cursor:pointer}',
    '#wiaDesktop .d-booklog{display:flex;gap:8px;align-items:center;margin-top:12px}',
    '#wiaDesktop .d-booklog input{width:150px;padding:10px 12px}',
  ].join('\n');

  /* ── pieces ── */
  function findTask(id) {
    return S().tasks.filter(function (x) { return x.id === id; })[0] || null; }
  function mirrorCourse(t) {
    if (B() && B().mirrorTaskToCourse) { B().mirrorTaskToCourse(t); return; }
    if (!t.trackCourseId || !t.trackItemId) return;
    var c = S().items.courses.filter(function (x) { return x.id === t.trackCourseId; })[0];
    if (!c || !c.items) return;
    var item = c.items.filter(function (i) { return i.id === t.trackItemId; })[0];
    if (item) { item.done = !!t.done; item.doneAt = t.done ? stampNow() : null;
      if (t.done) delete item.undoneAt; else item.undoneAt = stampNow();
      touchLesson(c, item); } }
  function rollRepeat(t) {
    if (!t.repeat || t.repeat === 'never') return;
    var step = t.repeat === 'weekly' ? 7 : t.repeat === 'every3' ? 3 : 1;
    var base = (t.doneDate && t.doneDate > (t.date || '')) ? t.doneDate : (t.date || todayKey());
    var next = addDays(base, step);
    if (t.repeat === 'weekdays') {
      while ([5, 6].indexOf(new Date(next + 'T12:00').getDay()) >= 0) next = addDays(next, 1); }
    if (next < todayKey()) next = todayKey();
    if (t.repeatEnd && next > t.repeatEnd) { t.repeatNextDate = next; return; }
    t.repeatNextDate = next;
    if (S().tasks.some(function (x) { return x.repeatOf === t.id && x.date === next; })) return;
    var copy = JSON.parse(JSON.stringify(t));
    copy.id = 'rep-' + t.id + '-' + next; copy.date = next; copy.done = false; delete copy.undoneAt;
    copy.doneDate = null; copy.doneAt = null; copy.repeatOf = t.id;
    copy.repeatNextDate = ''; copy.parked = false; copy.src = '';
    copy.created = Date.now(); stamp(copy);
    (copy.subs || []).forEach(function (x) { x.done = false; x.doneAt = null; delete x.undoneAt; });
    S().tasks.push(copy); }
  function setDone(t, done) {
    t.done = !!done;
    t.doneDate = done ? todayKey() : null;
    t.doneAt = done ? stampNow() : null;
    if (done) delete t.undoneAt; else t.undoneAt = stampNow();
    stamp(t); mirrorCourse(t);
    if (done) rollRepeat(t);
    save(); render();
    toast(done ? 'خلصتها، عاش' : 'رجعتها تاني'); }
  function deleteTaskById(id) {
    var t = findTask(id); if (!t) return;
    S().tasks = S().tasks.filter(function (x) { return x.id !== id; });
    if (!S().del) S().del = {};
    S().del[id] = stampNow(); /* tombstone so sync deletes it on the phone too */
    if (detailId === id) detailId = null;
    if (editId === id) { editId = null; editDraft = null; }
    confirmDelId = null; menuId = null;
    save(); render(); toast('اتمسحت التاسك'); }
  function subItemsHtml(t, removable) {
    var subs = t.subs || [];
    if (!subs.length) return '<div class="d-subempty">No steps yet — add the first one.</div>';
    var done = subs.filter(function (x) { return x.done; }).length;
    return '<div class="d-subbar"><i style="width:' +
      Math.round(done / subs.length * 100) + '%"></i></div>' +
      subs.map(function (x) {
        return '<div class="d-subitem' + (x.done ? ' done' : '') + '">' +
          '<button class="stick" data-sub-tick="' + t.id + '|' + x.id +
          '" data-set-done="' + (x.done ? '0' : '1') +
          '" aria-label="Toggle step">' + dic('check', 11) + '</button>' +
          '<span class="st" data-sub-tick="' + t.id + '|' + x.id +
          '" data-set-done="' + (x.done ? '0' : '1') + '">' + esc(x.title) + '</span>' +
          (removable ? '<button class="d-subx" data-sub-del="' + t.id + '|' + x.id +
            '" title="Remove step">' + dic('x', 11) + '</button>' : '') + '</div>';
      }).join(''); }
  function subAddHtml(t) {
    return '<div class="d-subadd"><input type="text" data-sub-input="' + t.id +
      '" placeholder="Add a step…" aria-label="New step">' +
      '<button data-sub-add="' + t.id + '">Add</button></div>'; }
  function taskRow(t, active, opts) {
    opts = opts || {};
    var subs = t.subs || [];
    var subsDone = subs.filter(function (x) { return x.done; }).length;
    var subOpen = !!openSubs[t.id];
    var meta = [];
    if (opts.missed && t.date) meta.push(t.date);
    if (t.tag && t.tag !== 'General') meta.push(t.tag);
    if (t.est) meta.push(fmtMin(t.est));
    if (t.time) meta.push(t.time);
    if (t.prio === 'high') meta.push('High');
    if (t.repeat && t.repeat !== 'never') meta.push(
      { daily: 'Daily', weekdays: 'Weekdays', weekly: 'Weekly', every3: 'Every 3d' }[t.repeat] || 'Repeats');
    var menu = menuId === t.id
      ? '<div class="d-menu" data-menu-panel role="menu">' +
        '<button data-mact="edit" data-mid="' + t.id + '">Edit</button>' +
        '<button data-mact="start" data-mid="' + t.id + '">Start focus</button>' +
        '<button data-mact="done" data-mid="' + t.id + '">' +
          (t.done ? 'Reopen' : 'Mark done') + '</button>' +
        '<button class="danger" data-mact="delete" data-mid="' + t.id + '">Delete</button></div>'
      : '';
    return '<div class="d-taskwrap"><div class="d-task' + (t.done ? ' done' : '') +
      (active ? ' active' : '') + '">' +
      '<button class="tick" data-tick="' + t.id + '" data-set-done="' +
        (t.done ? '0' : '1') + '" aria-label="' +
        (t.done ? 'Reopen task' : 'Mark done') + '" title="' +
        (t.done ? 'Done — tap to reopen' : 'Mark done') + '">' + dic('check', 12) + '</button>' +
      '<span class="t" data-details="' + t.id + '" title="Task details"><bdi>' + esc(t.title) + '</bdi>' +
        (meta.length ? '<span class="meta">' + meta.map(function (m) {
          return '<bdi>' + esc(m) + '</bdi>'; }).join(' · ') + '</span>' : '') +
      '</span>' +
      '<button class="d-stepsbtn' + (subs.length && subsDone === subs.length ? ' all' : '') +
        (subOpen ? ' open' : '') + '" data-steps-toggle="' + t.id +
        '" aria-expanded="' + subOpen + '">' +
        (subs.length ? subsDone + '/' + subs.length : 'Steps') + ' <i>' + dic('chevD', 12) + '</i></button>' +
      (opts.missed
        ? '<button class="play" data-today="' + t.id + '" title="Move to today">' + dic('move', 15) + '</button>'
        : t.done ? '' : '<button class="play" data-play="' + t.id + '" title="Start focus">' + dic('play', 13) + '</button>') +
      '<button class="d-menubtn" data-menu="' + t.id + '" aria-label="Task options">' + dic('dots', 15) + '</button>' +
      menu + '</div>' +
      (subOpen ? '<div class="d-subpanel">' + subItemsHtml(t, true) + subAddHtml(t) + '</div>' : '') +
      '</div>';
  }
  function weekStrip() {
    var today = calendarTodayKey(), dow = new Date(today + 'T12:00').getDay();
    var start = addDays(today, -((dow + 1) % 7)); /* week starts Saturday */
    var names = ['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri'], out = '<div class="d-week">';
    for (var i = 0; i < 7; i++) { var k = addDays(start, i);
      out += '<div class="' + (k === today ? 'today' : dayDone(k) ? 'done' : '') + '">' +
        names[i] + '<i></i></div>'; }
    return out + '</div>';
  }
  function greeting() {
    var h = new Date().getHours();
    var title = h < 12 ? 'صباح الخير يا يوسف' : h < 18 ? 'نهارك سعيد يا يوسف' : 'مساء الخير يا يوسف';
    return '<div class="d-greet" dir="rtl"><b>' + title + '</b></div>';
  }
  function timeline() {
    var today = calendarTodayKey(), segs = '';
    S().sessions.filter(function (s) { return s.start && sessionSecsOn(s, today) > 0; }).forEach(function (s) {
      var d = new Date(s.start), from = d.getHours() * 60 + d.getMinutes();
      var left = Math.max(0, Math.min(100, (from - 480) / 840 * 100));
      var w = Math.max(1.5, (Number(s.secs) || 0) / 60 / 840 * 100);
      segs += '<i class="seg" style="left:' + left + '%;width:' + w + '%"></i>'; });
    var now = new Date(), mins = now.getHours() * 60 + now.getMinutes();
    var pct = Math.max(0, Math.min(100, (mins - 480) / 840 * 100));
    return '<div class="d-tl"><div class="head"><span>Today timeline</span><span>8:00 — 22:00</span></div>' +
      '<div class="track">' + segs + '<i class="now" style="left:' + pct + '%"></i></div></div>';
  }
  function coursesMini() {
    var cs = (B() && B().coursesOrdered) ? B().coursesOrdered()
      : S().items.courses;
    if (!cs.length) return '<div class="d-plan"><div class="d-empty">' +
      'No courses yet — add one on the phone or Courses page</div></div>';
    return '<div class="d-plan">' + cs.slice(0, 4).map(function (c) {
      var p = coursePct(c);
      return '<div class="d-course"><div class="row"><span class="nm" title="' + esc(c.title) + '">' + esc(c.title) +
        '</span><span class="pct">' + p.pct + '%</span></div>' +
        '<div class="bar"><i style="width:' + p.pct + '%"></i></div></div>';
    }).join('') + '</div>';
  }

  /* ── pages ── */
  function pageFocus() {
    var live = S().live, tasks = todayTasks();
    var open = tasks.filter(function (t) { return !t.done; });
    var activeId = live ? live.taskId : (freeFocus ? '' : (open[0] && open[0].id));
    var clock = mode === 'focus' ? (live ? liveLeft() : (chosenDur || sessionMin()) * 60) : breakLeft;
    var total = mode === 'focus' ? (live ? live.totalMs / 1000 : (chosenDur || sessionMin()) * 60) : breakTotal;
    var running = mode === 'focus' ? !!(live && !live.paused) : breakRunning;
    var studied = Math.floor(studiedSecsOn(calendarTodayKey()) / 60), goal = goalMin();
    var sessionsToday = sessionsOn(calendarTodayKey());
    var estFinish = '';
    if (open.length) { var mins = open.length * sessionMin();
      var end = new Date(Date.now() + mins * 60000);
      estFinish = '<div class="d-est">Estimated finish <b>' + pad(end.getHours()) + ':' +
        pad(end.getMinutes()) + '</b></div>'; }
    var curDur = live ? Math.round(live.totalMs / 60000) : (chosenDur || sessionMin());
    var chips = [15, 25, 35, 50].map(function (m) {
      return '<button data-dur="' + m + '" class="' + (curDur === m ? 'on' : '') + '">' + m + 'm</button>';
    }).join('');
    var leftCard = '<div class="d-sidewrap left">' +
      '<div class="d-card"><h2>Tasks<span class="d-headactions">' +
      '<button class="d-coltoggle" data-coltoggle="left" title="Hide tasks column" aria-label="Hide tasks column">' + dic('chevL', 15) + '</button>' +
      '<button class="d-plus" data-add-task title="Add task" aria-label="Add task">' + dic('plus', 16) + '</button></span></h2>' +
        (tasks.length ? tasks.slice().sort(function (a, b) {
            /* his three slot tasks first, done ones last */
            return ((a.done ? 2 : a.src === 'daily-rotation' ? 0 : 1) -
                    (b.done ? 2 : b.src === 'daily-rotation' ? 0 : 1));
          }).slice(0, 3).map(function (t) {
            return taskRow(t, t.id === activeId); }).join('') +
            (tasks.length > 3 ? '<button class="d-more" data-page="tasks">+' +
              (tasks.length - 3) + ' more in Tasks</button>' : '')
          : '<div class="d-empty">No tasks today yet</div>') +
        bringBtn() +
        weekStrip() + estFinish + '</div>' + '</div>';
    var heroCard =
      '<div class="d-hero' + (Date.now() - justStartedAt < 1200 ? ' just-started' : '') + '"><div class="prog" style="transform:scaleX(' +
        (total ? Math.min(1, Math.max(0, (total - clock) / total)) : 0) + ')"></div>' +
        '<div class="d-modes">' +
          ['focus', 'short', 'long'].map(function (m) {
            return '<button data-mode="' + m + '" class="' + (mode === m ? 'on' : '') + '">' +
              (m === 'focus' ? 'Focus' : m === 'short' ? 'Short break' : 'Long break') + '</button>';
          }).join('') + '</div>' +
        '<div class="d-clock" id="dClock">' + fmtClock(clock) + '</div>' +
        '<p class="d-now">' + (mode === 'focus'
          ? (live ? 'Time to focus — <b><bdi>' + esc(live.title) + '</bdi></b>'
                  : freeFocus || !open[0] ? 'Time to focus — <b>Free focus</b>'
                  : 'Time to focus — <b><bdi>' + esc(open[0].title) + '</bdi></b>')
          : mode === 'short' ? 'Short break — breathe, water, look away'
                             : 'Long break — you earned it') + '</p>' +
        '<div class="d-startrow"><button class="d-icon" data-reset title="Reset" aria-label="Reset">' + dic('reset', 17) + '</button>' +
          '<button class="d-start" data-start>' + (running ? 'PAUSE' : 'START') + '</button>' +
          '<button class="d-icon" data-skip title="Skip" aria-label="Skip">' + dic('skip', 17) + '</button>' +
          '<button class="d-icon" data-pip title="Mini timer on top of everything" aria-label="Mini timer">' + dic('pip', 17) + '</button></div>' +
        '<div class="d-dots">' + [0, 1, 2, 3].map(function (i) {
            return '<i class="' + (i < Math.min(4, sessionsToday) ? 'done' : '') + '"></i>'; }).join('') +
          '<span>' + sessionsToday + ' sessions today</span></div>' +
        '<div class="d-chips">' + chips +
          '<span class="d-custom"><input id="dCustom" type="number" min="1" max="600" ' +
          'placeholder="Custom" aria-label="Custom minutes"><span>min</span>' +
          '<button data-custom>Set</button></span></div>' +
        timeline() + '</div>';
    var rightCard = '<div class="d-sidewrap right">' +
      '<div class="d-card"><div class="d-sidehead">' +
      '<button class="d-coltoggle" data-coltoggle="right" title="Hide duck and courses column" aria-label="Hide duck and courses column">' + dic('chevR', 15) + '</button></div>' +
      '<div class="d-duck"><img src="assets/duck/img-8475a96100.png" alt="">' +
        '<div><div class="ar">' + (studied >= goal ? 'خلصت هدف النهاردة'
          : 'يلا بينا، سيشن واحدة وتقرب من هدفك') + '</div>' +
        '<span class="mood">' + (live && !live.paused ? 'Focused duck'
          : studied >= goal ? 'Goal hit' : 'Sleepy duck') + '</span></div></div>' +
        '<div class="d-goalbar"><i style="width:' + Math.min(100, studied / goal * 100) + '%"></i></div>' +
        '<div class="d-goalmeta"><span>' + fmtMin(studied) + ' of ' + fmtMin(goal) + ' goal</span>' +
        '<span>' + Math.round(studied / goal * 100) + '%</span></div>' +
        coursesMini() + '</div></div>' + '</div>';
    function rail(side, label, chev) {
      return '<button class="d-rail ' + side + '" data-coltoggle="' + side + '" title="Show ' + label +
        ' column" aria-label="Show ' + label + ' column"><span class="chev">' + chev +
        '</span><span class="lbl">' + label + '</span></button>'; }
    return greeting() + '<div class="d-focus' +
        (focusCols.left ? '' : ' lclosed') + (focusCols.right ? '' : ' rclosed') + '">' +
      (focusCols.left ? leftCard : rail('left', 'Tasks', dic('chevR', 15))) +
      heroCard +
      (focusCols.right ? rightCard : rail('right', 'Duck · Courses', dic('chevL', 15))) +
      '</div>' +
      '<div class="d-keys"><span><b>Space</b> start / pause</span><span><b>1–7</b> pages</span>' +
      '<span><b>S</b> statistics</span>' +
      '<span>Mini window = the only browser way to stay on top of other tabs/apps</span></div>';
  }
  /* «هات تاسكات جديدة» (corrected 2027-01-02): shown only when
     every daily task is finished; fills all slots via backend.
     An empty slot beside open ones refills tomorrow by itself. */
  function bringBtn() {
    var st = S();
    var openDaily = (st.tasks || []).filter(function (t) {
      return t.src === 'daily-rotation' && !t.done && !t.parked;
    }).length;
    if (!st.dailySetAt || openDaily > 0) return '';
    return '<button type="button" class="d-bring" data-bring-daily ' +
      'style="width:100%;margin-top:10px;padding:9px;border-radius:10px;' +
      'border:1px solid var(--line);background:var(--card);color:var(--ink);' +
      'font:inherit;font-size:13px;cursor:pointer">Bring new tasks</button>';
  }
  function pageTasks() {
    var tasks = todayTasks(), missed = missedTasks();
    var done = tasks.filter(function (t) { return t.done; });
    var open = tasks.filter(function (t) { return !t.done; });
    var tomorrow = addDays(todayKey(), 1);
    var tom = S().tasks.filter(function (t) {
      return t.date === tomorrow && !t.done && !t.parked; });
    var pct = tasks.length ? Math.round(done.length / tasks.length * 100) : 0;
    var studied = Math.floor(studiedSecsOn(calendarTodayKey()) / 60);
    var dateLabel = new Date(calendarTodayKey() + 'T12:00').toLocaleDateString('en-GB',
      { weekday: 'long', day: 'numeric', month: 'long' });
    function sec(label, n) {
      return '<div class="d-sec">' + label + '<span class="n">' + n + '</span></div>'; }
    return '<div class="d-pagehead"><div><h1>Tasks</h1>' +
      '<div class="sub">' + dateLabel + ' · ' + fmtMin(studied) + ' studied · ' +
      fmtMin(goalMin()) + ' goal</div></div>' +
      '<div class="counts"><span><b>' + open.length + '</b> open</span>' +
      '<span><b>' + done.length + '</b> done</span>' +
      '<span><b>' + missed.length + '</b> missed</span></div></div>' +
      '<div class="d-grid2 d-taskspage">' +
      '<div class="d-card"><h2>Today' +
      '<button class="d-plus" data-add-task title="Add task" aria-label="Add task">' + dic('plus', 16) + '</button></h2>' +
      weekStrip() +
      '<div class="d-dayprog"><i style="width:' + pct + '%"></i></div>' +
      '<div class="d-goalmeta"><span>' + done.length + ' of ' + tasks.length +
      ' tasks done</span><span>' + pct + '%</span></div>' +
      sec('Open', open.length) +
      (open.length ? '<div class="d-tasklist2">' +
          open.map(function (t, i) { return taskRow(t, i === 0); }).join('') + '</div>'
        : '<div class="d-empty">Nothing open today — clean slate</div>') +
      bringBtn() +
      sec('Done today', done.length) +
      (done.length ? '<div class="d-tasklist2">' +
          done.map(function (t) { return taskRow(t, false); }).join('') + '</div>'
        : '<div class="d-empty">Nothing finished yet today</div>') +
      '</div>' +
      '<div class="d-card d-sidetasks">' +
      sec('Missed', missed.length) +
      (missed.length ? missed.map(function (t) {
          return taskRow(t, false, { missed: true });
        }).join('') : '<div class="d-empty">Nothing missed. البطه مبسوطة</div>') +
      sec('Tomorrow', tom.length) +
      (tom.length ? tom.map(function (t) { return taskRow(t, false); }).join('')
        : '<div class="d-empty">Nothing planned for tomorrow yet</div>') +
      '</div></div>';
  }
  function pagerHtml(kind, pageNo, pages, total, per) {
    if (pages <= 1) return '<div class="d-pager"><span class="showing">' +
      total + (total === 1 ? ' item' : ' items') + '</span></div>';
    var nums = [], lo = Math.max(1, pageNo - 2), hi = Math.min(pages, pageNo + 2);
    if (lo > 1) { nums.push(1); if (lo > 2) nums.push('…'); }
    for (var i = lo; i <= hi; i++) nums.push(i);
    if (hi < pages) { if (hi < pages - 1) nums.push('…'); nums.push(pages); }
    var from = (pageNo - 1) * per + 1, to = Math.min(total, pageNo * per);
    return '<div class="d-pager"><span class="showing">Showing ' + from + '–' + to +
      ' of ' + total + '</span>' +
      '<button data-pg="' + kind + ':prev" ' + (pageNo <= 1 ? 'disabled' : '') + '>‹ Prev</button>' +
      nums.map(function (n) { return n === '…'
        ? '<span class="dots">…</span>'
        : '<button data-pg="' + kind + ':' + n + '" class="' + (n === pageNo ? 'on' : '') + '">' + n + '</button>';
      }).join('') +
      '<button data-pg="' + kind + ':next" ' + (pageNo >= pages ? 'disabled' : '') + '>Next ›</button></div>';
  }
  function fchip(kind, val, label, count, cur) {
    return '<button data-f="' + kind + '" data-v="' + esc(val) + '" class="' +
      (cur === val ? 'on' : '') + '">' + esc(label) +
      '<span class="cnt">' + count + '</span></button>';
  }

  /* ── courses: open / add / edit / pull / drag (2026-12-21) ──
     The desktop Courses page was read-only: cards did not open and
     there was no add, edit or playlist pull — all of which the
     phone has. Same store, same rules as the phone. */
  function findCourseD(id) {
    var rid = B().resolveCourseId ? B().resolveCourseId(id) : id;
    return S().items.courses.filter(function (c) { return c.id === rid; })[0] || null; }
  function courseItemsD(c) {
    /* same lesson test as the phone (title/name/t/text) */
    return (Array.isArray(c && c.items) ? c.items : [])
      .filter(function (i) { return i && (i.title || i.name || i.t || i.text); }); }
  function lessonTitleD(i) {
    return (i && (i.title || i.name || i.t || i.text)) || ''; }
  function pullCourse(c) {
    if (!c || coursePulling) return;
    if (!/[?&]list=[\w-]+/.test(c.link || '')) {
      toast('الكورس دا مالوش لينك بلاي ليست يتسحب منه'); return; }
    if (!B().pullPlaylist) { toast('السحب مش متاح دلوقتي'); return; }
    coursePulling = true; render();
    B().pullPlaylist(c).then(function (ok) {
      coursePulling = false; render();
      toast(ok ? 'اتسحبت ' + courseItemsD(c).length + ' دروس بالترتيب'
               : 'معرفناش نسحب الدروس، جرّب تاني');
    }).catch(function () {
      coursePulling = false; render(); toast('معرفناش نسحب الدروس، جرّب تاني'); }); }
  function courseDetailHtml(c) {
    var p = coursePct(c), items = courseItemsD(c), isBook = c.type === 'book';
    var nextId = p.nextItem ? p.nextItem.id : null;
    var counts = isBook ? (c.pagesDone || 0) + ' / ' + (c.pagesTotal || '?') + ' pages'
      : p.done + ' of ' + p.total + ' lessons done';
    var tools = '<div class="d-ctools">' +
      '<span class="d-dailytog">Daily<button class="tog' +
      (c.dailyTrack != null ? ' on' : '') + '" data-dcourse-daily data-set-daily="' +
      (c.dailyTrack != null ? '0' : '1') +
      '" aria-label="Toggle Daily rotation"></button></span>' +
      (p.next ? '<button class="d-ghostbtn" data-dcourse-resume>Resume</button>' +
        '<button class="d-ghostbtn" data-dcourse-today="' + c.id + '">+ Add next to today</button>' : '') +
      (/[?&]list=[\w-]+/.test(c.link || '')
        ? '<button class="d-ghostbtn" data-dcourse-pull' + (coursePulling ? ' disabled' : '') + '>' +
          (coursePulling ? 'بيسحب…' : 'اسحب الدروس') + '</button>' : '') +
      '<span class="grow"></span>' +
      '<button class="d-ghostbtn" data-dcourse-edit>Edit</button>' +
      '<button class="d-dangerbtn" data-dcourse-del>Delete</button></div>';
    var body;
    if (isBook) {
      body = '<div class="d-card"><p class="d-empty" style="text-align:left;padding:4px 2px">' +
        'Page ' + (c.pagesDone || 0) + ' of ' + (c.pagesTotal || '?') +
        ' · pace ' + (c.bookPace || 8) + ' pages/day</p>' +
        '<div class="d-booklog"><input type="number" min="1" id="dBookPages" ' +
        'placeholder="Pages read now…" aria-label="Pages read">' +
        '<button class="d-ghostbtn" data-dbook-log>Log pages</button></div></div>';
    } else if (items.length) {
      body = '<div class="d-card"><div class="d-lessons">' + items.map(function (item) {
        var url = item.url || item.link || '';
        return '<div class="d-lesson' + (item.done ? ' done' : '') +
          (item.id === nextId ? ' next' : '') + '" draggable="true" data-dlesson-row="' +
          item.id + '" title="اسحب عشان ترتّب">' +
          '<span class="d-grip" aria-hidden="true">' + dic('grip', 15) + '</span>' +
          '<button class="d-ltick" data-dlesson-tick="' + item.id +
          '" data-set-done="' + (item.done ? '0' : '1') + '" aria-label="' +
          (item.done ? 'Reopen lesson' : 'Mark lesson done') + '">' + dic('check', 12) + '</button>' +
          '<span class="lt"><bdi>' + esc(lessonTitleD(item)) + '</bdi>' +
          '<span class="lstate">' + (item.done ? 'DONE' : item.id === nextId ? 'NEXT UP' : '') +
          '</span></span>' +
          (url ? '<button class="d-lbtn" data-dlesson-open="' + item.id +
            '" title="Open video" aria-label="Open video">' + dic('play', 13) + '</button>' : '') +
          (!item.done ? '<button class="d-lbtn" data-dlesson-today="' + item.id +
            '" title="Add to today" aria-label="Add lesson to today">' + dic('plus', 14) + '</button>' : '') +
          '</div>'; }).join('') + '</div></div>';
    } else {
      body = '<div class="d-card"><div class="d-empty">No lessons yet — ' +
        (/[?&]list=[\w-]+/.test(c.link || '')
          ? 'اسحب الدروس من البلاي ليست فوق.'
          : 'Edit وضيف الدروس يدوي أو حط لينك بلاي ليست.') + '</div></div>';
    }
    return '<div class="d-cdetail"><div class="d-chead">' +
      '<button class="d-cback" data-dcourse-back aria-label="Back to courses">' +
      dic('chevL', 17) + '</button>' +
      '<div><h1><bdi>' + esc(c.title) + '</bdi></h1><div class="sub">' + counts +
      (p.next ? ' · Next: <bdi>' + esc(p.next) + '</bdi>' : '') + '</div></div>' +
      '<span class="d-cring" style="background:conic-gradient(var(--amber) ' +
      p.pct + '%, var(--soft2) 0)"><span>' + p.pct + '%</span></span></div>' +
      tools + body + '</div>';
  }
  function courseFormOverlay() {
    if (!courseEditId) return '';
    var c = courseEditId === 'new' ? null : findCourseD(courseEditId);
    if (courseEditId !== 'new' && !c) { courseEditId = null; return ''; }
    var isBook = c && c.type === 'book';
    return '<div class="d-overlay on" data-dcourse-ov><div class="d-popup wide d-cform" ' +
      'role="dialog" aria-label="' + (c ? 'Edit course' : 'Add course') + '">' +
      '<div class="pop-head"><span class="pop-ico">' + dic(c ? 'pencil' : 'plus', 17) + '</span>' +
      '<div><h3>' + (c ? 'Edit course' : 'Add a track') + '</h3>' +
      '<div class="pop-sub">Link, manual or book — it lands ready to resume.</div></div>' +
      '<button class="pop-x" data-dcourse-form-close title="Close">' + dic('x', 13) + '</button></div>' +
      '<div class="field"><label>Name</label><input type="text" id="dCourseName" value="' +
      esc(c ? c.title : '') + '" placeholder="Course or book name"></div>' +
      '<div class="field"><label>Playlist / course link</label>' +
      '<input type="url" id="dCourseLink" value="' + esc(c ? (c.link || '') : '') +
      '" placeholder="Paste a YouTube playlist link to pull its lessons"></div>' +
      (isBook
        ? '<div class="d-popgrid2"><div class="field"><label>Total pages</label>' +
          '<input type="number" id="dCoursePages" value="' + (c.pagesTotal || '') + '"></div>' +
          '<div class="field"><label>Pages done</label>' +
          '<input type="number" id="dCourseDone" value="' + (c.pagesDone || 0) + '"></div></div>'
        : '<div class="field"><label>Lessons — one per line (or leave empty to pull from the link)</label>' +
          '<textarea id="dCourseLessons" rows="6" placeholder="Lesson titles, one per line">' +
          esc(c ? courseItemsD(c).map(lessonTitleD).join('\n') : '') + '</textarea></div>' +
          '<div class="field"><label>Book instead? Total pages</label>' +
          '<input type="number" id="dCoursePages" value="" placeholder="Only for a book track"></div>') +
      '<label class="d-checkrow"><input type="checkbox" id="dCourseDaily"' +
      (c && c.dailyTrack != null ? ' checked' : '') + '> في دوران Daily</label>' +
      '<button class="save wide" data-dcourse-save style="margin-top:16px">' +
      (c ? 'Save course' : 'Add course') + '</button></div></div>';
  }
  function courseDelOverlay() {
    var c = courseDelId ? findCourseD(courseDelId) : null;
    if (!c) return '';
    return '<div class="d-overlay on" data-dcourse-ov style="z-index:96">' +
      '<div class="d-popup" role="dialog" aria-label="Delete course">' +
      '<div class="pop-head"><span class="pop-ico">' + dic('trash', 17) + '</span>' +
      '<div><h3>Delete this course?</h3><div class="pop-sub">هيتمسح من الموبايل كمان بعد السينك</div></div>' +
      '<button class="pop-x" data-dcourse-del-no title="Close">' + dic('x', 13) + '</button></div>' +
      '<p class="d-tvnote">' + esc(c.title) + '</p>' +
      '<div class="d-popactions"><span class="grow"></span>' +
      '<button class="d-ghostbtn" data-dcourse-del-no>Cancel</button>' +
      '<button class="d-dangerbtn solid" data-dcourse-del-yes>Delete</button></div></div></div>';
  }
  function snapCourseForm(c) {
    courseEditSnap = c ? {
      title: c.title || '', link: c.link || '',
      pagesTotal: c.pagesTotal || '', pagesDone: c.pagesDone || 0,
      lessons: courseItemsD(c).map(lessonTitleD).join('\n'),
      daily: c.dailyTrack != null
    } : null;
  }
  function saveCourseForm() {
    var name = (root.querySelector('#dCourseName').value || '').trim();
    var link = (root.querySelector('#dCourseLink').value || '').trim();
    var dailyOn = root.querySelector('#dCourseDaily').checked;
    var pagesEl = root.querySelector('#dCoursePages');
    var pages = pagesEl ? parseInt(pagesEl.value, 10) : NaN;
    var lessonsEl = root.querySelector('#dCourseLessons');
    var lines = lessonsEl ? lessonsEl.value.split('\n')
      .map(function (x) { return x.trim(); }).filter(Boolean) : [];
    if (!name && !link) { toast('حط اسم الكورس أو اللينك الأول'); return; }
    /* re-resolve the current object: a sync while the form was
       open replaces it, and only fields he changed vs the form's
       snapshot are applied — saving a rename must not roll back
       pages/lessons that arrived from the phone meanwhile */
    var c = courseEditId === 'new' ? null : findCourseD(courseEditId);
    var isNew = !c, oldLink = c ? (c.link || '') : '';
    var snap = courseEditSnap || {};
    var metaChanged = false;
    if (isNew) {
      /* same playlist = same course id as the phone, so adding it
         here can never create the empty twin again */
      var detId = B().courseIdForLink ? B().courseIdForLink(link) : '';
      var existing = detId ? findCourseD(detId) : null;
      if (existing) { c = existing; isNew = false; }
      else c = stamp({ id: detId || uid('c'), title: name || 'New course', sub: link,
        status: 'active', progress: 0, type: 'video', link: link, items: [],
        created: Date.now() });
      if (!existing) { S().items.courses.unshift(c); metaChanged = true; }
      else if (name && name !== c.title) { c.title = name; metaChanged = true; }
    } else {
      if (name && name !== snap.title) { c.title = name; metaChanged = true; }
      if (link !== snap.link) {
        c.link = link; if (link) c.sub = link; metaChanged = true;
      }
    }
    if (c.type === 'book' || (isNew && pages && !lines.length && !link)) {
      c.type = 'book';
      if (pages && (isNew || pages !== Number(snap.pagesTotal))) {
        c.pagesTotal = pages; metaChanged = true;
      }
      var doneEl = root.querySelector('#dCourseDone');
      if (doneEl) {
        var doneVal = Math.max(0, parseInt(doneEl.value, 10) || 0);
        if (isNew || doneVal !== Number(snap.pagesDone)) {
          c.pagesDone = doneVal; touchPages(c);
        }
      }
      if (c.pagesDone == null) c.pagesDone = 0;
      if (!c.bookPace) c.bookPace = 8;
    } else if (lines.length && (isNew || lines.join('\n') !== snap.lessons)) {
      var prev = Array.isArray(c.items) ? c.items : [];
      var usedPrev = prev.map(function () { return false; });
      var picked = lines.map(function (x) {
        var ix = prev.findIndex(function (i, j) {
          return !usedPrev[j] && lessonTitleD(i) === x; });
        if (ix >= 0) { usedPrev[ix] = true; return prev[ix]; }
        return null;
      });
      var keptIds = {};
      c.items = lines.map(function (x, idx) {
        var o = picked[idx];
        if (!o && prev[idx] && !usedPrev[idx] &&
            lines.indexOf(lessonTitleD(prev[idx])) < 0) {
          o = prev[idx]; usedPrev[idx] = true;
        }
        if (o && lessonTitleD(o) === x) { keptIds[o.id] = 1; return o; }
        var rec = { id: (o && o.id) || uid('v'), title: x, done: !!(o && o.done),
          url: (o && (o.url || o.link)) || '', notes: (o && Array.isArray(o.notes)) ? o.notes : [] };
        if (o && o.doneAt) rec.doneAt = o.doneAt;
        if (o && o.undoneAt) rec.undoneAt = o.undoneAt;
        if (o && o.u) rec.u = o.u;
        if (o && o.taskId) rec.taskId = o.taskId;
        if (o && o.sub) rec.sub = o.sub;
        if (o && o.est) rec.est = o.est;
        if (o && Number(o.posSec)) rec.posSec = Number(o.posSec);
        keptIds[rec.id] = 1;
        return rec; });
      c.itemDel = c.itemDel || {};
      var snapTitles = {};
      String(snap.lessons || '').split('\n').forEach(function (x) {
        if (x.trim()) snapTitles[x.trim()] = 1; });
      prev.forEach(function (i) {
        if (!i || !i.id || keptIds[i.id]) return;
        if (snapTitles[lessonTitleD(i)]) {
          /* a line he actually removed from the snapshot */
          if (!i.done) c.itemDel[i.id] = stampNow();
        } else {
          /* arrived from the phone/pull while the form was open:
             keep it, never tombstone what he never saw here */
          c.items.push(i);
        }
      });
      touchOrder(c);
    }
    if (isNew || dailyOn !== !!snap.daily) {
      if (dailyOn && c.dailyTrack == null) {
        var maxT = Math.max.apply(null, S().items.courses.map(function (x) {
          return x.dailyTrack == null ? -1 : x.dailyTrack; }).concat([-1]));
        c.dailyTrack = maxT + 1;
      } else if (!dailyOn) c.dailyTrack = null;
      c.dailyU = stampNow();
      metaChanged = true;
    }
    if (metaChanged) touchMeta(c);
    stamp(c);
    if (B().ensureRotation) B().ensureRotation();
    courseEditId = null; courseEditSnap = null; courseDetailId = c.id;
    save(); render();
    toast(isNew ? 'الكورس نزل في Tracks' : 'الكورس اتحفظ');
    if (c.type !== 'book' && /[?&]list=[\w-]+/.test(link) &&
        (isNew || link !== oldLink || !courseItemsD(c).length)) pullCourse(c);
  }
  function pageCourses() {
    if (courseDetailId) {
      var dc = findCourseD(courseDetailId);
      if (dc) return courseDetailHtml(dc);
      courseDetailId = null;
    }
    /* same list, same order as the phone: active tracks in store
       order, finished after them — no desktop-only sort and no
       pager hiding the rest (2026-12-21) */
    var all = (B() && B().coursesOrdered) ? B().coursesOrdered()
      : S().items.courses.slice();
    function stateOf(c) { var p = coursePct(c);
      if (p.total && p.pct >= 100) return 'Finished';
      if (c.dailyTrack != null) return 'In rotation';
      return p.done ? 'In progress' : 'Not started'; }
    var q = courseF.q.trim().toLowerCase();
    var list = all.filter(function (c) {
      if (courseF.state !== 'All' && stateOf(c) !== courseF.state) return false;
      if (q && (c.title + ' ' + (c.tag || '')).toLowerCase().indexOf(q) < 0) return false;
      return true; });
    var states = ['All', 'In rotation', 'In progress', 'Not started', 'Finished'];
    var slice = list;
    var filtering = courseF.state !== 'All' || q;
    return '<div class="d-pagehead"><div><h1>Courses</h1>' +
      '<div class="sub">' + all.length + ' courses · ' +
      all.filter(function (c) { return c.dailyTrack != null; }).length +
      ' in Daily rotation</div></div>' +
      '<div class="counts"><button class="d-newcourse" data-dcourse-add>' +
      dic('plus', 14) + 'Add a track</button></div></div>' +
      '<div class="d-fbar"><div class="d-frow">' +
      '<label class="d-search">' + dic('search', 15) + '<input id="dCourseQ" type="text" placeholder="Search courses…" value="' +
      esc(courseF.q) + '"></label>' +
      states.map(function (st) {
        var n = st === 'All' ? all.length
          : all.filter(function (c) { return stateOf(c) === st; }).length;
        return n || st === 'All' ? fchip('course-state', st, st, n, courseF.state) : '';
      }).join('') +
      (filtering ? '<button class="clear" data-fclear="courses">Clear filters</button>' : '') +
      '</div></div>' +
      (slice.length ? '<div class="d-notes d-coursegrid">' + slice.map(function (c) { var p = coursePct(c);
        var isBook = c.type === 'book';
        var counts = isBook ? (c.pagesDone || 0) + ' / ' + (c.pagesTotal || '?') + ' pages'
          : p.total ? p.done + ' / ' + p.total + ' lessons' : 'No lessons yet';
        var next = isBook ? (p.pct >= 100 ? ''
            : 'Next: page ' + ((c.pagesDone || 0) + 1))
          : (p.next ? 'Next: ' + p.next : (p.total ? '' : 'Open to add or pull lessons'));
        return '<div class="d-note d-coursecard" data-dcourse-open="' + c.id +
          '" role="button" tabindex="0" title="Open course"><span class="cat">' +
          esc(c.tag || (isBook ? 'Book' : 'Course')) + '</span>' +
          '<h3>' + esc(c.title) + '</h3>' +
          '<div class="d-course" style="margin-top:4px"><div class="row"><span class="nm">' +
          counts + '</span><span class="pct">' + p.pct + '%</span></div>' +
          '<div class="bar"><i style="width:' + p.pct + '%"></i></div>' +
          (next ? '<div class="next" title="' + esc(next) + '"><bdi>' + esc(next) + '</bdi></div>' : '') + '</div>' +
          '<div class="meta"><span>' + stateOf(c) + '</span>' +
          (p.next ? '<button data-dcourse-today="' + c.id + '">+ Add next to today</button>' : '') +
          '</div></div>'; }).join('') + '</div>'
        : '<div class="d-card"><div class="d-empty">' +
          (all.length ? 'Nothing matches these filters' : 'No courses yet') + '</div></div>');
  }
  function pageDrafts() {
    var cats = ['All', 'Study', 'Buy', 'Later', 'Ideas', 'Career',
      'Electronics', 'Medical', 'Hair', 'Vitamins', 'Skin care', 'Gym',
      'Clothes', 'Shop stock', 'Makeup', 'Perfume', 'Home', 'Money',
      'Tech', 'Security'];
    ((S().settings || {}).draftCats || []).forEach(function (c) {
      if (cats.indexOf(c) < 0) cats.push(c); });
    S().drafts.forEach(function (d) {
      if (d.cat && cats.indexOf(d.cat) < 0) cats.push(d.cat); });
    cats.push('Archived');
    var archived = S().drafts.filter(function (d) { return d.archivedAt; });
    var all = S().drafts.filter(function (d) { return !d.archivedAt; });
    var list = (draftCat === 'Archived' ? archived : all)
      .filter(function (d) {
        return draftCat === 'All' || draftCat === 'Archived'
          || d.cat === draftCat; })
      .sort(function (a, b) { return (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || (b.at || 0) - (a.at || 0); });
    var pinned = all.filter(function (d) { return d.pinned; }).length;
    return '<div class="d-pagehead"><div><h1>Drafts</h1>' +
      '<div class="sub">' + all.length + ' saved · ' + pinned + ' pinned — links, photos and ideas for later</div></div></div>' +
      '<div class="d-filters">' + cats.map(function (c) {
        var n = c === 'All' ? all.length
          : c === 'Archived' ? archived.length
          : all.filter(function (d) { return d.cat === c; }).length;
        return '<button data-dcat="' + c + '" class="' + (draftCat === c ? 'on' : '') + '">' +
          c + '<span class="cnt">' + n + '</span></button>';
      }).join('') + '<button data-add-draft class="d-newdraft" style="margin-left:auto">+ New draft</button></div>' +
      (list.length ? '<div class="d-notes">' + list.map(function (d) {
        return '<div class="d-note d-draftcard" data-open-draft="' + d.id + '" title="Open draft" role="button" tabindex="0"><span class="cat">' + esc(d.cat || 'Later') + '</span>' +
          '<h3>' + esc(d.name || d.note || '') + '</h3>' +
          (d.note && d.note !== d.name ? '<p>' + esc(String(d.note).slice(0, 160)) + '</p>' : '') +
          (d.img ? '<img src="' + d.img + '" alt="" style="width:100%;border-radius:12px;margin-top:10px">' : '') +
          '<div class="meta"><span>' + (d.at ? new Date(d.at).toLocaleDateString() : '') + '</span>' +
          (d.link ? '<a href="' + esc(d.link) + '" target="_blank" rel="noopener" style="color:var(--pond2)">Open link</a>' : '') +
          '<button data-pin="' + d.id + '" data-set-pin="' + (d.pinned ? '0' : '1') +
          '" class="' + (d.pinned ? 'on' : '') + '">' +
          (d.pinned ? '★ Pinned' : '☆ Pin') + '</button></div></div>'; }).join('') + '</div>'
        : '<div class="d-card d-draftempty">' +
          '<img src="assets/duck/img-8475a96100.png" alt="">' +
          '<h3>' + (all.length ? 'Nothing in ' + esc(draftCat) + ' yet' : 'Your vault is empty') + '</h3>' +
          '<p>' + (all.length
            ? 'No drafts saved under this category. Pick another one above, or save the first thing here.'
            : 'Save anything you want to keep for later — a link to buy, a photo, an idea, a study note. It syncs with your phone.') +
          '</p><button class="cta" data-add-draft>+ New draft</button></div>');
  }
  function appRoleOf(a) { if (a.role) return a.role;
    var t = String(a.title || '').split(' · ');
    return t.length > 1 ? t[0].trim() : String(a.title || '').trim(); }
  function appCompanyOf(a) { if (a.company) return a.company;
    var t = String(a.title || '').split(' · ');
    return t.length > 1 ? t.slice(1).join(' · ').trim() : ''; }
  function appViaOf(a) { if (a.method) return a.method;
    if (a.source) return a.source;
    var p = String(a.sub || '').split(' · ');
    return p.length > 1 ? p[p.length - 1].trim() : 'Other'; }
  function appTypeOf(a) {
    var explicit = String(a.type || a.track || '').trim().toLowerCase();
    if (/intern|trainee|co-?op/.test(explicit)) return 'Intern';
    if (/soc|security|cyber/.test(explicit)) return 'SOC';
    if (/it|support|help|service desk/.test(explicit)) return 'IT Support';
    var role = appRoleOf(a);
    if (/(^|[^a-z])(interns?|internships?|trainees?|co-?ops?)([^a-z]|$)/i.test(role)) return 'Intern';
    /* support roles first: a Service Desk Analyst is IT Support,
       the word Analyst alone never makes a job SOC */
    if (/service desk|help ?desk|technical support|it support|desktop support|workplace|system (admin|administrator|engineer)|network (admin|administrator|engineer)|it (specialist|engineer|technician|coordinator)|application support/i.test(role)) return 'IT Support';
    if (/(^|[^a-z])soc([^a-z]|$)|security operations|cyber ?security|information security|security (analyst|engineer|specialist|operations)|vulnerability|threat|incident response|blue team|siem/i.test(role)) return 'SOC';
    return 'IT Support'; }
  function appBucket(a) { var st = String(a.status || '').trim().toLowerCase();
    if (st === 'rejected') return 'Rejected';
    if (st === 'interview') return 'Interview';
    if (a.followUpDate && a.followUpDate <= todayKey()) return 'Needs you';
    return 'Awaiting'; }
  function pageApps() {
    var all = S().items.apps.slice();
    var q = appF.q.trim().toLowerCase();
    function match(a, skip) {
      if (skip !== 'status' && appF.status !== 'All' && appBucket(a) !== appF.status) return false;
      if (skip !== 'type' && appF.type !== 'All' && appTypeOf(a) !== appF.type) return false;
      if (skip !== 'via' && appF.via !== 'All' && appViaOf(a) !== appF.via) return false;
      if (q && (a.title + ' ' + (a.sub || '')).toLowerCase().indexOf(q) < 0) return false;
      return true; }
    /* newest first, always: date, then the tracker number inside
       that date (#199 before #196), then creation time */
    function seqOf(a) {
      var m = String(a.sub || '').match(/^#(\d+)/) ||
        String(a.id || '').match(/(\d+)$/);
      return m ? Number(m[1]) : 0; }
    var list = all.filter(function (a) { return match(a, ''); })
      .sort(function (a, b) {
        return String(b.appliedDate || '').localeCompare(String(a.appliedDate || '')) ||
          seqOf(b) - seqOf(a) ||
          (b.created || 0) - (a.created || 0) ||
          String(a.title || '').localeCompare(String(b.title || '')); });
    var vias = {};
    all.forEach(function (a) { vias[appViaOf(a)] = (vias[appViaOf(a)] || 0) + 1; });
    var viaList = Object.keys(vias).sort(function (a, b) { return vias[b] - vias[a]; });
    var per = window.innerWidth >= 1400 ? 16 : 12, pages = Math.max(1, Math.ceil(list.length / per));
    if (appPage > pages) appPage = pages;
    var slice = list.slice((appPage - 1) * per, appPage * per);
    var filtering = appF.status !== 'All' || appF.type !== 'All' || appF.via !== 'All' || q;
    function cnt(skip, test) {
      return all.filter(function (a) { return match(a, skip) && test(a); }).length; }
    var needs = all.filter(function (a) {
      return appBucket(a) === 'Needs you' || appBucket(a) === 'Interview'; }).length;
    var rejected = all.filter(function (a) { return appBucket(a) === 'Rejected'; }).length;
    return '<div class="d-pagehead"><div><h1>Applications</h1>' +
      '<div class="sub">' + all.length + ' total · ' + (all.length - rejected) +
      ' active · ' + rejected + ' rejected' +
      (needs ? ' · ' + needs + ' need you' : '') + '</div></div></div>' +
      '<div class="d-fbar"><div class="d-frow">' +
      '<label class="d-search">' + dic('search', 15) + '<input id="dAppQ" type="text" placeholder="Search role or company…" value="' +
      esc(appF.q) + '"></label>' +
      '<span class="flab" style="width:auto">Via</span>' +
      '<select id="dAppVia" class="d-viaselect' + (appF.via !== 'All' ? ' on' : '') +
      '" aria-label="Filter by application method">' +
      '<option value="All"' + (appF.via === 'All' ? ' selected' : '') + '>All ways · ' +
      cnt('via', function () { return true; }) + '</option>' +
      viaList.map(function (v) {
        var n = cnt('via', function (a) { return appViaOf(a) === v; });
        return n ? '<option value="' + esc(v) + '"' +
          (appF.via === v ? ' selected' : '') + '>' + esc(v) + ' · ' + n + '</option>' : '';
      }).join('') + '</select>' +
      (filtering ? '<button class="clear" data-fclear="apps">Clear filters</button>' : '') +
      '</div>' +
      '<div class="d-frow"><span class="flab">Status</span>' +
      ['All', 'Needs you', 'Interview', 'Awaiting', 'Rejected'].map(function (st) {
        var n = st === 'All' ? cnt('status', function () { return true; })
          : cnt('status', function (a) { return appBucket(a) === st; });
        return n || st === 'All' ? fchip('app-status', st, st, n, appF.status) : '';
      }).join('') +
      '<span class="flab" style="width:auto;margin-left:10px">Type</span>' +
      ['All', 'SOC', 'IT Support', 'Intern'].map(function (t) {
        var n = t === 'All' ? cnt('type', function () { return true; })
          : cnt('type', function (a) { return appTypeOf(a) === t; });
        return n || t === 'All' ? fchip('app-type', t, t === 'All' ? 'All types' : t, n, appF.type) : '';
      }).join('') + '</div></div>' +
      (slice.length ? '<div class="d-jobs">' + slice.map(function (a) {
        var bucket = appBucket(a);
        var chipCls = bucket === 'Needs you' ? 'needs'
          : bucket === 'Interview' ? 'interview'
          : bucket === 'Rejected' ? 'rejected' : 'waiting';
        var link = a.url || a.link || '';
        return '<div class="d-jobcard"><h3>' + esc(appRoleOf(a)) + '</h3>' +
          (appCompanyOf(a) ? '<div class="co">' + esc(appCompanyOf(a)) + '</div>' : '') +
          (a.sub ? '<div class="meta">' + esc(a.sub) + '</div>' : '') +
          '<div class="chips"><span class="chip ' + chipCls + '">' + bucket + '</span>' +
          '<span class="chip">' + appTypeOf(a) + '</span>' +
          (a.followUpDate && bucket !== 'Rejected'
            ? '<span class="chip">Follow up ' + esc(a.followUpDate) + '</span>' : '') +
          (link ? '<a class="open" href="' + esc(link) + '" target="_blank" rel="noopener">Open ↗</a>' : '') +
          '</div></div>'; }).join('') + '</div>'
        : '<div class="d-card"><div class="d-empty">' +
          (all.length ? 'Nothing matches these filters' : 'No applications yet') + '</div></div>') +
      pagerHtml('apps', appPage, pages, list.length, per);
  }
  function pageDaily() {
    var today = todayKey(), studied = Math.floor(studiedSecsOn(calendarTodayKey()) / 60);
    var piles = { Due: 0, Weak: 0, Learning: 0, Mastered: 0 };
    S().items.daily.forEach(function (d) { var sr = d.sr || {};
      if (!sr.due || sr.due <= today) piles.Due++;
      else if ((sr.ease || 2.5) < 2) piles.Weak++;
      else if ((sr.interval || 0) >= 21) piles.Mastered++;
      else if (sr.reps) piles.Learning++; });
    var rot = S().items.courses.filter(function (c) { return c.dailyTrack != null; });
    var rotTasks = S().tasks.filter(function (t) {
      return t.src === 'daily-rotation' &&
        ((!t.done && t.date && t.date <= today) ||
         (t.done && (t.doneDate === today || (!t.doneDate && t.date === today))));
    });
    var goal = goalMin();
    var sessionsToday = sessionsOn(calendarTodayKey());
    var dueNotes = S().items.daily.filter(function (d) {
        var sr = d.sr || {}; return !sr.due || sr.due <= today; })
      .sort(function (a, b) {
        return ((a.sr || {}).ease || 2.5) - ((b.sr || {}).ease || 2.5); })
      .slice(0, 4);
    var allDue = B().dueNotes ? B().dueNotes() : dueNotes;
    var dailyCard = allDue.filter(function (d) { return d.id === dailySelId; })[0] ||
      allDue.slice().sort(function (a, b) {
        return ((a.sr || {}).ease || 2.5) - ((b.sr || {}).ease || 2.5); })[0] || null;
    return '<div class="d-grid3 d-dailypage">' +
      '<div class="d-card"><div class="d-duck"><img src="assets/duck/img-8475a96100.png" alt="">' +
        '<div><div class="ar">' + (studied >= goal ? 'يوم كامل، البطه فخورة بيك'
          : studied > 0 ? 'بدأت، كمّل على نفس النفس' : 'لسه ما بدأناش النهاردة') + '</div>' +
        '<span class="mood">' + fmtMin(studied) + ' today</span></div></div>' +
        '<div class="d-goalbar"><i style="width:' + Math.min(100, studied / goal * 100) + '%"></i></div>' +
        '<div class="d-goalmeta"><span>' + fmtMin(studied) + ' of ' + fmtMin(goal) + ' goal</span>' +
        '<span>' + Math.round(studied / goal * 100) + '%</span></div>' +
        '<div class="d-daystats">' +
        '<div class="d-daystat"><b>' + streak() + '</b><span>day streak</span></div>' +
        '<div class="d-daystat"><b>' + (S().freezes || 0) + '</b><span>freezes</span></div>' +
        '<div class="d-daystat"><b>' + sessionsToday + '</b><span>sessions</span></div>' +
        '</div></div>' +
      '<div class="d-card"><h2>Recall<span class="right">' + S().items.daily.length + ' notes</span></h2>' +
        '<div class="d-piles">' + Object.keys(piles).map(function (k) {
          return '<div class="d-pile"><b>' + piles[k] + '</b><span>' + k + '</span></div>'; }).join('') +
        '</div>' +
        '<div class="d-recalllist"><div class="rlab">Due now — weakest first · دوس على سؤال</div>' +
        (dueNotes.length ? dueNotes.map(function (d) {
            var weak = ((d.sr || {}).ease || 2.5) < 2;
            return '<button type="button" class="d-recallrow' +
              (dailyCard && d.id === dailyCard.id ? ' on' : '') +
              '" data-daily-note="' + d.id + '"><span class="rt">' +
              esc(d.title || d.name || d.body || 'Note') + '</span>' +
              '<span class="due' + (weak ? ' weak' : '') + '">' +
              (weak ? 'Weak' : 'Due') + '</span></button>';
          }).join('')
          : '<div class="d-empty">Nothing due — all caught up</div>') +
        '</div>' +
        (dailyCard
          ? '<div class="d-qa"><div class="d-qa-q">' +
            (B().qaQuestionHtml ? B().qaQuestionHtml(dailyCard)
              : esc(dailyCard.title || '')) + '</div>' +
            (dailyFlipped
              ? '<div class="d-qa-a">' +
                (B().qaAnswerHtml ? B().qaAnswerHtml(dailyCard) : '') + '</div>' +
                '<div class="d-grade">' +
                '<button data-daily-grade="again" data-daily-id="' + dailyCard.id + '">Again</button>' +
                '<button data-daily-grade="hard" data-daily-id="' + dailyCard.id + '">Hard</button>' +
                '<button class="good" data-daily-grade="got" data-daily-id="' + dailyCard.id + '">Got it</button></div>'
              : '<button class="d-flip" data-daily-flip>Flip the card — شوف الإجابة</button>') +
            '</div>'
          : '') +
        '</div>' +
      '<div class="d-card"><h2>Rotation<span class="right">' + rot.length + ' on</span></h2>' +
        (rotTasks.length ? rotTasks.map(function (t) { return taskRow(t, false); }).join('')
          : rot.length ? rot.map(function (c) { var p = coursePct(c);
              return '<div class="d-course"><div class="row"><span class="nm">' + esc(c.title) +
                '</span><span class="pct">' + p.pct + '%</span></div>' +
                (p.next ? '<div class="next">Next: ' + esc(p.next) + '</div>' : '') + '</div>'; }).join('')
            : '<div class="d-empty">No rotation sources on — mark courses in Daily on the phone</div>') +
        '</div></div>';
  }
  function pageStats() {
    var byDay = {};
    S().sessions.forEach(function (s) {
      sessionCalendarKeys(s).forEach(function (k) {
        byDay[k] = (byDay[k] || 0) + sessionSecsOn(s, k);
      });
    });
    if (S().live) {
      liveRuns(S().live).forEach(function (r) {
        var rk = dayKeyOf(new Date(r.from));
        byDay[rk] = (byDay[rk] || 0) + overlapSecs(r.from, r.to, rk);
        var rk2 = dayKeyOf(new Date(r.to - 1));
        if (rk2 !== rk)
          byDay[rk2] = (byDay[rk2] || 0) + overlapSecs(r.from, r.to, rk2);
      });
    }
    var days = Object.keys(byDay).filter(function (k) { return byDay[k] > 0; });
    var totalSecs = days.reduce(function (a, k) { return a + byDay[k]; }, 0);
    /* focus per day, switchable range */
    var vals = [], labels = [], whens = [];
    if (statsRange === 'week') {
      for (var i = 6; i >= 0; i--) { var k = addDays(calendarTodayKey(), -i);
        vals.push(Math.round((byDay[k] || 0) / 60));
        labels.push(['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(k + 'T12:00').getDay()]);
        whens.push(k); }
    } else if (statsRange === 'year') {
      for (var m = 11; m >= 0; m--) { var d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - m);
        var mk = d.getFullYear() + '-' + pad(d.getMonth() + 1), sum = 0;
        Object.keys(byDay).forEach(function (k) { if (k.indexOf(mk) === 0) sum += byDay[k]; });
        vals.push(Math.round(sum / 60));
        labels.push(['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getMonth()]);
        whens.push(mk); }
    } else {
      for (var j = 29; j >= 0; j--) { var kk = addDays(calendarTodayKey(), -j);
        vals.push(Math.round((byDay[kk] || 0) / 60));
        labels.push(j % 5 === 0 || j === 0 ? String(+kk.slice(8)) : ''); whens.push(kk); }
    }
    var max = Math.max.apply(null, vals.concat([1]));
    /* weekday strength, last 12 weeks */
    var wd = [0, 0, 0, 0, 0, 0, 0], wdDays = [0, 0, 0, 0, 0, 0, 0],
        wdNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    var wdFrom = addDays(calendarTodayKey(), -83);
    Object.keys(byDay).forEach(function (k) {
      if (k < wdFrom || k > calendarTodayKey() || !(byDay[k] > 0)) return;
      var di = new Date(k + 'T12:00').getDay();
      wd[di] += byDay[k] / 60; wdDays[di]++; });
    var wdMax = Math.max.apply(null, wd.concat([1]));
    var bestWd = wd.indexOf(Math.max.apply(null, wd));
    /* time of day, from real session starts */
    var buckets = [['Morning', 0], ['Afternoon', 0], ['Evening', 0], ['Night', 0]];
    S().sessions.forEach(function (s) { if (!s.start) return;
      var h = new Date(s.start).getHours();
      var bi = h >= 5 && h < 12 ? 0 : h >= 12 && h < 17 ? 1 : h >= 17 && h < 22 ? 2 : 3;
      buckets[bi][1] += (Number(s.secs) || 0) / 60; });
    var bMax = Math.max.apply(null, buckets.map(function (b) { return b[1]; }).concat([1]));
    var bestB = buckets.reduce(function (a, b) { return b[1] > a[1] ? b : a; }, buckets[0]);
    /* goal + session shape */
    var goalDays = days.filter(function (k) { return byDay[k] / 60 >= goalMin(); }).length;
    var goalPct = days.length ? Math.round(goalDays / days.length * 100) : 0;
    var sess = S().sessions.filter(function (s) { return Number(s.secs) > 0; });
    var avgSess = sess.length ? sess.reduce(function (a, s) { return a + Number(s.secs); }, 0) / sess.length / 60 : 0;
    var longest = sess.length ? Math.max.apply(null, sess.map(function (s) { return Number(s.secs) / 60; })) : 0;
    /* consistency heatmap + summary so the card is not mostly void */
    var heatActive = 0, heatMins = 0, heatBest = 0;
    for (var h3 = 83; h3 >= 0; h3--) { var hm = (byDay[addDays(calendarTodayKey(), -h3)] || 0) / 60;
      if (hm > 0) { heatActive++; heatMins += hm; if (hm > heatBest) heatBest = hm; } }
    var heat = '';
    for (var h2 = 83; h2 >= 0; h2--) { var hk = addDays(calendarTodayKey(), -h2);
      var mins = (byDay[hk] || 0) / 60;
      var lvl = mins === 0 ? '' : mins < 30 ? 'l1' : mins < 90 ? 'l2' : 'l3';
      heat += '<i class="' + lvl + '" title="' + hk + ' · ' + fmtMin(mins) + '"></i>'; }
    function hbars(rows, maxV, bestIdx) {
      return '<div class="d-hbars">' + rows.map(function (r, i) {
        return '<div class="d-hbar' + (i === bestIdx && r[1] > 0 ? ' best' : '') + '"><span>' + r[0] +
          '</span><span class="track"><i style="width:' + Math.round(r[1] / maxV * 100) +
          '%"></i></span><b>' + fmtMin(r[1]) +
          (r[2] ? ' · ' + r[2] : '') + '</b></div>'; }).join('') + '</div>'; }
    return '<div class="d-pagehead"><div><h1>Statistics</h1>' +
      '<div class="sub">Your focus, explained chart by chart</div></div></div>' +
      '<div class="d-kpis">' +
      '<div class="d-stat"><b>' + days.length + (days.length === 1 ? ' day' : ' days') + '</b><span>days you showed up</span></div>' +
      '<div class="d-stat"><b>' + (totalSecs / 3600).toFixed(1) + ' h</b><span>total focus hours</span></div>' +
      '<div class="d-stat"><b>' + streak() + (streak() === 1 ? ' day' : ' days') + '</b><span>current streak</span></div>' +
      '<div class="d-stat"><b>' + (days.length ? fmtMin(totalSecs / 60 / days.length) : '0m') +
      '</b><span>average per active day</span></div></div>' +
      '<div class="d-statgrid">' +
      (function () {
        if (!B().weeklyReport) return '';
        var r = B().weeklyReport();
        var delta = r.deltaPct === null ? 'first tracked week'
          : (r.deltaPct >= 0 ? '+' : '') + r.deltaPct + '% vs last week';
        return '<div class="d-chartcard"><h2>This week</h2>' +
          '<div class="why">Your weekly report — saved on the server every day.</div>' +
          '<div class="d-minis">' +
          '<span><b>' + fmtMin(r.mins) + '</b> studied · ' + delta + '</span>' +
          '<span><b>' + r.sessions + '</b> sessions</span>' +
          '<span><b>' + r.tasks + '</b> tasks done</span>' +
          '<span><b>' + r.goalDays + '</b> goal days</span>' +
          (r.bestMins ? '<span><b>' + fmtMin(r.bestMins) + '</b> best day</span>' : '') +
          '</div></div>';
      })() +
      '<div class="d-chartcard"><h2>Focus per day' +
      '<span class="d-seg">' + ['week', 'month', 'year'].map(function (r) {
        return '<button data-range="' + r + '" class="' + (statsRange === r ? 'on' : '') + '">' +
          r[0].toUpperCase() + r.slice(1) + '</button>'; }).join('') + '</span></h2>' +
      '<div class="why">Minutes each day — hover a bar for the exact amount.</div>' +
      '<div class="d-chart">' + vals.map(function (v, i) {
        var today = i === vals.length - 1 && statsRange !== 'year';
        return '<div class="d-bar' + (v === 0 ? ' zero' : '') + (today ? ' today' : '') + '">' +
          '<div class="d-tip">' + (v === 0 ? 'No focus' : fmtMin(v)) + '<span>' + whens[i] +
          (today ? ' · today' : '') + '</span></div>' +
          '<i style="height:' + Math.max(2, v / max * 82) + '%"></i><small>' + labels[i] + '</small></div>';
      }).join('') + '</div></div>' +
      '<div class="d-chartcard"><h2>Strongest weekday</h2>' +
      '<div class="why">Last 12 weeks' +
      (wd[bestWd] > 0 ? ' — <b>' + wdNames[bestWd] + '</b> is your strongest day.' : '.') + '</div>' +
      hbars(wdNames.map(function (n, i) { return [n, Math.round(wd[i]),
        wdDays[i] ? wdDays[i] + (wdDays[i] === 1 ? ' day' : ' days') : '']; }), wdMax, bestWd) + '</div>' +
      '<div class="d-chartcard"><h2>Daily goal</h2>' +
      '<div class="why">How often you actually hit your ' + fmtMin(goalMin()) + ' goal.</div>' +
      '<div class="d-ringwrap"><div class="d-ring" style="background:conic-gradient(var(--amber) ' +
      goalPct + '%,rgba(255,255,255,.08) 0)"><div class="hole"><div><b>' + goalPct +
      '%</b><span>of days</span></div></div></div>' +
      '<div class="d-minis"><span><b>' + goalDays + '</b> goal ' + (goalDays === 1 ? 'day' : 'days') + ' of ' + days.length + '</span>' +
      '<span><b>' + sess.length + '</b> sessions total</span>' +
      '<span><b>' + fmtMin(avgSess) + '</b> average session</span>' +
      '<span><b>' + fmtMin(longest) + '</b> longest session</span></div></div></div>' +
      '</div>' +
      '<div class="d-statgrid2">' +
      '<div class="d-chartcard"><h2>Consistency — last 12 weeks</h2>' +
      '<div class="why">Every square is a day — darker means more focus.</div>' +
      '<div class="d-heatflex"><div><div class="d-heat" style="margin-top:0">' + heat + '</div>' +
      '<div class="d-heatlegend">Less <i></i><i class="l1"></i><i class="l2"></i><i class="l3"></i> More</div></div>' +
      '<div class="d-heatsum">' +
      '<div><b>' + heatActive + '</b><span>active days</span></div>' +
      '<div><b>' + fmtMin(heatMins) + '</b><span>focus in 12 weeks</span></div>' +
      '<div><b>' + fmtMin(heatBest) + '</b><span>best single day</span></div>' +
      '</div></div></div>' +
      '<div class="d-chartcard"><h2>When you focus best</h2>' +
      '<div class="why">By time of day' +
      (bestB[1] > 0 ? ' — best in the <b>' + bestB[0].toLowerCase() + '</b>.' : '.') + '</div>' +
      hbars(buckets.map(function (b) { return [b[0], Math.round(b[1])]; }), bMax,
        buckets.indexOf(bestB)) + '</div>' +
      '</div>';
  }

  function remindLabel(t) {
    var r = t.remind || (t.time ? 'start' : 'none');
    return { none: 'No reminder', start: 'At start', '15m': '15m before',
      '1h': '1h before', tonight21: 'Tonight 9pm' }[r] || 'No reminder'; }
  function repeatLabel(t) {
    return { never: 'Once', daily: 'Daily', weekdays: 'Weekdays',
      weekly: 'Weekly', every3: 'Every 3 days' }[t.repeat || 'never'] || 'Once'; }
  function prioLabel(t) {
    return { low: 'Low', medium: 'Normal', high: 'High' }[t.prio || 'medium'] || 'Normal'; }
  function detailOverlay() {
    var t = detailId ? findTask(detailId) : null;
    if (!t) return '';
    var subs = t.subs || [];
    var subsDone = subs.filter(function (x) { return x.done; }).length;
    var studied = S().sessions.filter(function (x) { return x.taskId === t.id; })
      .reduce(function (a, x) { return a + (Number(x.secs) || 0); }, 0);
    var status = t.done ? 'Done' : (t.date && t.date < todayKey() ? 'Missed' : 'Open');
    var when = (t.date || todayKey()) + (t.time ? ' · ' + t.time : '');
    function stat(v, l) { return '<div class="d-tvstat"><b>' + esc(v) + '</b><span>' + l + '</span></div>'; }
    return '<div class="d-overlay on" data-task-ov><div class="d-popup wide" role="dialog" aria-label="Task details">' +
      '<div class="pop-head"><span class="pop-ico">' + dic('check', 18) + '</span>' +
      '<div><h3>Task details</h3><div class="pop-sub">' + esc(t.tag || 'General') + ' · ' + esc(when) + '</div></div>' +
      '<button class="pop-x" data-xclose title="Close">' + dic('x', 13) + '</button></div>' +
      '<h4 class="d-tvtitle">' + esc(t.title) + '</h4>' +
      '<div class="d-tvchips"><span class="solid">' + status + '</span>' +
      '<span>' + esc(t.tag || 'General') + '</span>' +
      '<span>' + prioLabel(t) + ' priority</span></div>' +
      '<div class="d-tvstats">' +
      stat(fmtMin(t.est || 25), 'planned') +
      stat(studied ? fmtMin(Math.round(studied / 60)) : '0m', 'studied on it') +
      stat(subs.length ? subsDone + '/' + subs.length : '—', 'steps done') +
      stat(t.date || todayKey(), t.time ? 'at ' + t.time : 'day') + '</div>' +
      '<div class="field"><label>Steps' + (subs.length ? ' · ' + subsDone + ' of ' + subs.length : '') + '</label>' +
      '<div class="d-subpanel" style="margin:0">' + subItemsHtml(t, false) + subAddHtml(t) + '</div></div>' +
      (t.notes ? '<div class="field"><label>Note</label><p class="d-tvnote">' + esc(t.notes) + '</p></div>' : '') +
      '<div class="d-tvrows">' +
      '<div><span>Track</span><b>' + esc(t.tag || 'General') + '</b></div>' +
      '<div><span>Date</span><b>' + esc(when) + '</b></div>' +
      '<div><span>Priority</span><b>' + prioLabel(t) + '</b></div>' +
      '<div><span>Reminder</span><b>' + remindLabel(t) + '</b></div>' +
      '<div><span>Repeat</span><b>' + repeatLabel(t) + '</b></div></div>' +
      '<div class="d-popactions">' +
      '<button class="save" data-dact="start">Start focus</button>' +
      '<button class="d-ghostbtn" data-dact="done">' + (t.done ? 'Reopen' : 'Mark done') + '</button>' +
      '<span class="grow"></span>' +
      '<button class="d-ghostbtn" data-dact="edit">Edit</button>' +
      '<button class="d-dangerbtn" data-dact="delete">Delete</button></div>' +
      '</div></div>';
  }
  function draftOverlay() {
    var d = draftDetailId ? S().drafts.filter(function (x) { return x.id === draftDetailId; })[0] : null;
    if (!d) return '';
    return '<div class="d-overlay on" data-draft-ov><div class="d-popup wide" role="dialog" aria-label="Draft">' +
      '<div class="pop-head"><span class="pop-ico">' + dic('pencil', 17) + '</span>' +
      '<div><h3>Draft</h3><div class="pop-sub">' + esc(d.cat || 'Later') +
      (d.at ? ' · ' + new Date(d.at).toLocaleDateString() : '') + '</div></div>' +
      '<button class="pop-x" data-draft-close title="Close">' + dic('x', 13) + '</button></div>' +
      '<h4 class="d-tvtitle">' + esc(d.name || d.note || '') + '</h4>' +
      ((d.photo || d.src || d.img) && /^data:image\//.test(d.photo || d.src || d.img || '')
        ? '<img src="' + (d.photo || d.src || d.img) + '" alt="" class="d-draftimg">' : '') +
      (d.note && d.note !== d.name ? '<p class="d-tvnote">' + esc(d.note) + '</p>' : '') +
      (d.link ? '<p class="d-draftlink"><a href="' + esc(d.link) + '" target="_blank" rel="noopener">' + esc(d.link) + '</a></p>' : '') +
      '<div class="d-popactions">' +
      (d.link ? '<a class="save d-draftopen" href="' + esc(d.link) + '" target="_blank" rel="noopener">Open link</a>' : '') +
      '<button class="d-ghostbtn" data-draft-pin data-set-pin="' +
      (d.pinned ? '0' : '1') + '">' + (d.pinned ? '★ Pinned' : '☆ Pin') + '</button>' +
      '<span class="grow"></span>' +
      '<button class="d-ghostbtn" data-draft-edit>Edit</button>' +
      '<button class="d-dangerbtn" data-draft-del>Delete</button></div>' +
      '</div></div>';
  }
  function openEdit(t) {
    editId = t.id; detailId = null; menuId = null;
    editDraft = { title: t.title || '', notes: t.notes || '',
      date: t.date || todayKey(), time: t.time || '',
      est: t.est || 25, tag: t.tag || '',
      prio: t.prio || 'medium', repeat: t.repeat || 'never',
      remind: t.remind || (t.time ? 'start' : 'none') };
    editSnap = Object.assign({}, editDraft);
    render();
    setTimeout(function () { var i = root.querySelector('#dEditTitle');
      if (i) i.focus(); }, 60); }
  function editOverlay() {
    var t = editId ? findTask(editId) : null;
    if (!t || !editDraft) return '';
    var d = editDraft;
    function chips(field, options) {
      return '<div class="d-chipsrow">' + options.map(function (o) {
        return '<button data-echip="' + field + ':' + o[0] + '" class="' +
          (d[field] === o[0] ? 'on' : '') + '">' + o[1] + '</button>'; }).join('') + '</div>'; }
    function field(label, inner) {
      return '<div class="field"><label>' + label + '</label>' + inner + '</div>'; }
    return '<div class="d-overlay on" data-task-ov><div class="d-popup wide" role="dialog" aria-label="Edit task">' +
      '<div class="pop-head"><span class="pop-ico">' + dic('pencil', 17) + '</span>' +
      '<div><h3>Edit task</h3><div class="pop-sub">' + esc(t.tag || 'General') + ' · ' +
        esc(t.date || todayKey()) + (t.time ? ' · ' + esc(t.time) : '') + '</div></div>' +
      '<button class="pop-x" data-xclose title="Close">' + dic('x', 13) + '</button></div>' +
      field('Title', '<input type="text" id="dEditTitle" data-efield="title" value="' + esc(d.title) + '">') +
      '<div class="field"><label>Steps</label>' +
      '<div class="d-subpanel" style="margin:0">' + subItemsHtml(t, true) + subAddHtml(t) + '</div></div>' +
      field('Note', '<textarea rows="2" data-efield="notes" placeholder="Anything to remember…">' +
        esc(d.notes) + '</textarea>') +
      '<div class="d-popgrid2">' +
      field('Date', '<input type="date" data-efield="date" value="' + esc(d.date) + '">') +
      field('Time', '<input type="time" data-efield="time" value="' + esc(d.time) + '">') + '</div>' +
      field('Reminder', chips('remind', [['none', 'None'], ['start', 'At start'],
        ['15m', '15m before'], ['1h', '1h before'], ['tonight21', 'Tonight 9pm']])) +
      field('Repeat', chips('repeat', [['never', 'Once'], ['daily', 'Daily'],
        ['weekdays', 'Weekdays'], ['every3', 'Every 3 days'],
        ['weekly', 'Weekly']])) +
      field('Priority', chips('prio', [['low', 'Low'], ['medium', 'Normal'], ['high', 'High']])) +
      field('Postpone', '<div class="d-chipsrow">' +
        [['hour', 'In 1 hour'], ['tonight', 'Tonight'], ['tomorrow', 'Tomorrow'], ['nextweek', 'Next week']]
          .map(function (o) { return '<button data-epost="' + o[0] + '">' + o[1] + '</button>'; }).join('') +
        '</div>') +
      '<div class="d-popgrid2">' +
      field('Minutes', '<input type="number" min="1" max="600" data-efield="est" value="' + esc(d.est) + '">') +
      field('Track', '<input type="text" data-efield="tag" value="' + esc(d.tag) + '">') + '</div>' +
      '<button class="save wide" data-esave>Save task</button>' +
      '</div></div>';
  }
  function confirmOverlay() {
    var t = confirmDelId ? findTask(confirmDelId) : null;
    if (!t) return '';
    return '<div class="d-overlay on" data-task-ov style="z-index:96">' +
      '<div class="d-popup" role="dialog" aria-label="Delete task">' +
      '<div class="pop-head"><span class="pop-ico">' + dic('trash', 17) + '</span>' +
      '<div><h3>Delete this task?</h3><div class="pop-sub">هيتمسح من الموبايل كمان بعد السينك</div></div>' +
      '<button class="pop-x" data-xclose title="Close">' + dic('x', 13) + '</button></div>' +
      '<p class="d-tvnote">' + esc(t.title) + '</p>' +
      '<div class="d-popactions"><span class="grow"></span>' +
      '<button class="d-ghostbtn" data-xclose>Cancel</button>' +
      '<button class="d-dangerbtn solid" data-del-yes>Delete</button></div>' +
      '</div></div>';
  }
  function collectEdit(t) {
    var d = editDraft; if (!d) return;
    /* only fields he actually changed vs the snapshot: applying
       all nine reverted whatever the phone changed while the
       sheet sat open, with a fresh stamp to win the merge */
    var snap = editSnap || {};
    function changed(k) { return String(d[k]) !== String(snap[k]); }
    if (changed('title') && String(d.title || '').trim())
      t.title = String(d.title).trim();
    if (changed('notes')) t.notes = d.notes || '';
    if (changed('date') && d.date) t.date = d.date;
    if (changed('time')) t.time = d.time || '';
    if (changed('est')) t.est = parseInt(d.est, 10) || t.est || 25;
    if (changed('tag')) t.tag = String(d.tag || '').trim() || 'General';
    if (changed('prio')) t.prio = d.prio;
    if (changed('repeat')) t.repeat = d.repeat;
    if (changed('remind')) {
      t.remind = d.remind;
      if ((d.remind === 'start' || d.remind === '15m' || d.remind === '1h') && !t.time) {
        var at = new Date(Date.now() + 3600000);
        t.time = pad(at.getHours()) + ':' + pad(at.getMinutes()); }
    }
    if (changed('date') || changed('time') || changed('est'))
      t.schedU = stampNow();
    stamp(t); }
  function postpone(t, when) {
    var today = todayKey();
    if (when === 'hour') {
      var p = (t.date || today).split('-'), hm = (t.time || '').split(':');
      var at = hm.length > 1 ? new Date(+p[0], +p[1] - 1, +p[2], +hm[0], +hm[1]) : null;
      var base = at && at.getTime() > Date.now() ? at : new Date();
      var moved = new Date(base.getTime() + 3600000);
      t.date = dayKeyOf(moved);
      t.time = pad(moved.getHours()) + ':' + pad(moved.getMinutes());
      if (!t.remind || t.remind === 'none') t.remind = 'start';
    } else if (when === 'tonight') {
      var q = today.split('-');
      var tonight = new Date(+q[0], +q[1] - 1, +q[2], 21, 30, 0);
      if (tonight.getTime() <= Date.now() + 300000) tonight = new Date(tonight.getTime() + 86400000);
      t.date = dayKeyOf(tonight); t.time = '21:30';
      if (!t.remind || t.remind === 'none') t.remind = 'start';
    } else if (when === 'tomorrow' || when === 'nextweek') {
      var from = (t.date && t.date > today) ? t.date : today;
      t.date = addDays(from, when === 'tomorrow' ? 1 : 7);
    } else return;
    if (t.done) { t.done = false; t.doneDate = null; t.doneAt = null;
      t.undoneAt = stampNow(); mirrorCourse(t); }
    t.schedU = stampNow();
    t.parked = false;
    t.postponeCount = (Number(t.postponeCount) || 0) + 1;
    stamp(t); }

  var PAGES = [['focus', 'Focus'], ['tasks', 'Tasks'], ['apps', 'Applications'],
    ['courses', 'Courses'], ['drafts', 'Drafts'], ['daily', 'Daily'], ['stats', 'Statistics']];
  var RENDER = { focus: pageFocus, tasks: pageTasks, apps: pageApps, courses: pageCourses,
    drafts: pageDrafts, daily: pageDaily, stats: pageStats };

  function typingOrPopup() {
    if (!root) return false;
    if (root.querySelector('.d-overlay.on, #dOverlay.on')) return true;
    var a = document.activeElement;
    return !!(a && root.contains(a)
      && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA'
        || a.tagName === 'SELECT'));
  }
  function render() {
    if (!root) return;
    var keepScrollY = window.scrollY || 0;
    if (B() && B().rev) lastRev = B().rev();
    var live = S().live;
    var clock = mode === 'focus' ? (live ? liveLeft() : (chosenDur || sessionMin()) * 60) : breakLeft;
    var running = mode === 'focus' ? !!(live && !live.paused) : breakRunning;
    var focusChanged = running !== wasRunning; wasRunning = running;
    root.classList.toggle('focusing', running);
    document.body.dataset.mode = mode; root.dataset.mode = mode;
    document.title = fmtClock(clock) + " · Where I'm At";
    root.innerHTML =
      '<header class="d-top"><div class="d-brand"><img src="assets/duck/img-8475a96100.png" alt="">' +
      '<div><b>Where I\'m At</b><span>' + (syncKey()
        ? 'desktop · synced with your phone' : 'desktop · لسه مش مربوط بالموبايل') +
      '</span></div></div>' +
      '<nav class="d-nav">' + PAGES.map(function (p) {
        return '<button data-page="' + p[0] + '" class="' + (page === p[0] ? 'on' : '') + '"' +
          (page === p[0] ? ' aria-current="page"' : '') + '>' +
          p[1] + '</button>'; }).join('') + '</nav>' +
      '<div class="d-topright">' +
      '<span class="d-ic timer' + (running ? ' running' : '') +
      '" title="Studied today · goal ' + fmtMin(goalMin()) + '">' +
      studiedTodayPill() + '</span>' +
      '<span class="d-ic streak" title="' + streak() + '-day streak · ' +
      (Number(S().freezes) || 0) + ' freezes"><span class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 22c4.4 0 7-2.8 7-6.5 0-3-1.8-5.2-3.4-7C14 6.6 12.8 4.7 12.7 2c-3 1.8-4.7 4.3-4.7 7.2 0 1 .2 2 .7 2.9C7.7 11.3 7 10.2 6.8 8.8 5.6 10.4 5 12.2 5 14.2 5 18.6 8 22 12 22z"/></svg></span>' +
      streak() + '</span>' +
      '<button class="d-icbtn" data-dtheme-toggle aria-pressed="' +
      (dtheme === 'charcoal') + '" title="' +
      (dtheme === 'charcoal' ? 'Cream + green' : 'Charcoal dark — فحمي') +
      '" aria-label="Toggle charcoal dark mode"><span class="ic">' +
      (dtheme === 'charcoal'
        ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>'
        : '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>') +
      '</span></button>' +
      '<button class="d-icbtn d-notify' +
      (('Notification' in window && Notification.permission === 'granted') ? '' : ' off') +
      '" data-notify title="Laptop notifications: ' +
      (('Notification' in window && Notification.permission === 'granted')
        ? 'on' : 'off') + '" aria-label="Laptop notifications">' +
      '<span class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 16v-5a6 6 0 1 0-12 0v5l-1.7 3h15.4L18 16z"/><path d="M10 21a2.2 2.2 0 0 0 4 0"/></svg></span><span class="dot"></span></button>' +
      '<button class="d-icbtn' + (syncKey() ? '' : ' needkey') +
      '" data-sync title="Sync with your phone" aria-label="Sync">' +
      '<span class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.34-5.66L20 8"/><path d="M20 3v5h-5"/></svg></span></button></div></header>' +
      '<main class="d-main">' +
      '<section class="d-page">' + RENDER[page]() + '</section></main>' +
      '<div class="d-overlay" id="dOverlay"><div class="d-popup" role="dialog" aria-label="Add task">' +
      '<div class="pop-head"><span class="pop-ico">' + dic('plus', 18) + '</span>' +
      '<div><h3 id="dPopTitle">New task</h3><div class="pop-sub" id="dPopSub">One clear next step.</div></div>' +
      '<button class="pop-x" data-pop-close title="Close">' + dic('x', 13) + '</button></div>' +
      '<input type="text" id="dPopInput" placeholder="What are we doing? — CCNA بكرة 9 works too">' +
      '<div class="pop-grid" id="dPopGrid">' +
      '<div><label>Track</label><div class="seg" id="dTrackRow">' +
      ['Study', 'Career', 'Personal'].map(function (t) {
        return '<button data-track="' + t + '" class="' + (popTrack === t ? 'on' : '') + '">' + t + '</button>';
      }).join('') + '</div></div>' +
      '<div><label>Sessions<span class="est-note" id="dEstNote"></span></label>' +
      '<div class="seg" id="dEstRow">' +
      [1, 2, 3, 4].map(function (n) {
        return '<button data-est="' + n + '" class="' + (popEst === n ? 'on' : '') + '">' + n + '</button>';
      }).join('') + '</div></div></div>' +
      '<textarea id="dPopSteps" rows="2" placeholder="Steps — one per line (optional)"></textarea>' +
      '<textarea id="dPopNote" rows="1" placeholder="Note (optional)"></textarea>' +
      '<div class="actions"><span class="hint"><kbd>Enter</kbd> to add · <kbd>Esc</kbd> to close</span>' +
      '<button class="cancel" data-pop-close>Cancel</button>' +
      '<button class="save" id="dPopSave">Add task</button></div></div></div>' +
      '<div class="d-overlay" id="dSyncOverlay"><div class="d-popup" role="dialog" aria-label="Sync key">' +
      '<div class="pop-head"><span class="pop-ico">' + dic('key', 17) + '</span>' +
      '<div><h3>Sync with your phone</h3><div class="pop-sub">اربط اللاب بالموبايل يا يوسف</div></div>' +
      '<button class="pop-x" data-sync-close title="Close">' + dic('x', 13) + '</button></div>' +
      '<div class="sync-steps" dir="rtl">من الموبايل: الإعدادات ← <b>Sync key</b>، انسخ المفتاح والصقه هنا. ' +
      'نفس المفتاح على الجهازين، وخليه سرّي.</div>' +
      '<input type="text" id="dSyncInput" dir="ltr" placeholder="Paste your sync key here" value="' +
      esc(syncKey()) + '">' +
      '<button class="sync-save" data-sync-save>حفظ ومزامنة</button>' +
      '<div class="sync-row"><button data-sync-copy>Copy key</button>' +
      '<button data-sync-new>Create a new key</button></div>' +
      '<p class="sync-status">' + esc(B().syncStatus ? B().syncStatus() : '') + '</p>' +
      '</div></div>' +
      detailOverlay() + draftOverlay() + editOverlay() + confirmOverlay() +
      courseFormOverlay() + courseDelOverlay() +
      '<div class="d-toast"></div>';
    bind();
    if (keepScrollY && Math.abs((window.scrollY || 0) - keepScrollY) > 2) {
      window.scrollTo(0, keepScrollY);
    }
    /* render() rebuilds the DOM, so new nodes would be born already
       dimmed and snap. When focus toggles, seed the pre-dim state
       inline, force a reflow, then release it so the CSS transitions
       run exactly like the preview. */
    if (focusChanged) {
      var dimmed = root.querySelectorAll('.d-top,.d-nav,.d-card,.d-greet,.d-keys');
      var hero = root.querySelector('.d-hero');
      dimmed.forEach(function (el) { el.style.transition = 'none';
        el.style.opacity = running ? '1'
          : (el.classList.contains('d-top') || el.classList.contains('d-nav') ? '.38' : '.42');
        el.style.filter = running ? 'saturate(1)' : 'saturate(.65)'; });
      if (hero) { hero.style.transition = 'none';
        hero.style.transform = running ? 'scale(1)' : 'scale(1.018)'; }
      void root.offsetWidth;
      requestAnimationFrame(function () {
        dimmed.forEach(function (el) { el.style.transition = '';
          el.style.opacity = ''; el.style.filter = ''; });
        if (hero) { hero.style.transition = ''; hero.style.transform = ''; }
      });
    }
  }

  var popKind = 'task', popTrack = 'Study', popEst = 2, popDraftId = null, popDraftSnap = null;
  function paintEst() { var el = root.querySelector('#dEstNote'); if (!el) return;
    var m = popEst * sessionMin();
    el.innerHTML = '≈ <b>' + (m >= 60 ? Math.floor(m / 60) + 'h' + (m % 60 ? ' ' + (m % 60) + 'm' : '') : m + 'm') +
      '</b> of focus'; }
  function openPop(kind, draft) { popKind = kind; popDraftId = draft ? draft.id : null;
    var ov = root.querySelector('#dOverlay'); if (!ov) return;
    root.querySelector('#dPopTitle').textContent = kind === 'draft-edit' ? 'Edit draft' : kind === 'draft' ? 'New draft' : 'New task';
    root.querySelector('#dPopSub').textContent =
      kind.indexOf('draft') === 0 ? 'Keep it for later.' : 'One clear next step.';
    root.querySelector('#dPopSave').textContent = kind.indexOf('draft') === 0 ? 'Save draft' : 'Add task';
    root.querySelector('#dPopInput').placeholder =
      kind.indexOf('draft') === 0 ? 'Save it for later…' : 'What are we doing?';
    root.querySelector('#dPopGrid').style.display = kind.indexOf('draft') === 0 ? 'none' : '';
    root.querySelector('#dPopSteps').style.display = kind.indexOf('draft') === 0 ? 'none' : '';
    root.querySelector('#dPopInput').value = draft ? (draft.name || '') : '';
    root.querySelector('#dPopNote').value = draft ? (draft.note && draft.note !== draft.name ? draft.note : '') : '';
    popDraftSnap = draft ? {
      name: draft.name || '',
      note: draft.note && draft.note !== draft.name ? draft.note : ''
    } : null;
    root.querySelector('#dPopNote').rows = kind.indexOf('draft') === 0 ? 4 : 1;
    paintEst();
    ov.classList.add('on');
    setTimeout(function () { root.querySelector('#dPopInput').focus(); }, 60); }
  function closePop() { var ov = root.querySelector('#dOverlay');
    if (ov) ov.classList.remove('on'); }
  function savePop() {
    var title = root.querySelector('#dPopInput').value.trim();
    var note = root.querySelector('#dPopNote').value.trim();
    if (!title) { var p = root.querySelector('.d-popup');
      p.classList.remove('shake'); void p.offsetWidth; p.classList.add('shake');
      root.querySelector('#dPopInput').focus(); return; }
    if (popKind === 'draft-edit') {
      var ex = S().drafts.filter(function (x) { return x.id === popDraftId; })[0];
      if (!ex) { toast('الدرافت اتمسح من الموبايل — ما اتحفظش تعديل'); }
      else {
        var snap = popDraftSnap || {};
        if (title !== snap.name) ex.name = title.slice(0, 80);
        if (note !== snap.note) ex.note = note || ex.name;
        stamp(ex);
      }
      draftDetailId = popDraftId;
    } else if (popKind === 'draft') {
      S().drafts.unshift(stamp({ id: uid('d'), name: title.slice(0, 80),
        note: note || title, cat: draftCat === 'All' ? 'Later' : draftCat,
        at: Date.now(), src: null, link: '', pinned: false, archivedAt: null }));
    } else {
      var parsed = B().parseTaskSentence ? B().parseTaskSentence(title) : { title: title };
      S().tasks.push(stamp({ id: uid('t'), title: parsed.title || title, tag: popTrack,
        date: parsed.date || todayKey(), time: parsed.time || '',
        remind: parsed.time ? 'start' : '',
        notes: note, done: false, doneDate: null,
        subs: (root.querySelector('#dPopSteps').value || '').split('\n')
          .map(function (x) { return x.trim(); }).filter(Boolean)
          .map(function (x) { return { id: uid('s'), title: x, done: false }; }),
        prio: 'medium',
        est: parsed.est || popEst * sessionMin(),
        kind: '', link: '', repeat: 'never',
        trackCourseId: '', trackItemId: '', created: Date.now() }));
      /* naming a course lesson links the task to it automatically */
      if (B().reconcileTaskCourseLinks) B().reconcileTaskCourseLinks();
    }
    save(); render();
  }

  function bind() {
    root.querySelectorAll('[data-page]').forEach(function (b) {
      b.onclick = function () { page = b.dataset.page; courseDetailId = null;
        render(); window.scrollTo(0, 0); }; });
    root.querySelectorAll('[data-tick]').forEach(function (b) { b.onclick = function () {
      var t = findTask(b.dataset.tick);
      /* set the state the button showed, not invert current: a
         stale view clicking "Mark done" must not un-finish a task
         the phone just finished */
      if (t) setDone(t, b.dataset.setDone === '1'); }; });
    root.querySelectorAll('[data-details]').forEach(function (b) { b.onclick = function () {
      detailId = b.dataset.details; menuId = null; render(); }; });
    root.querySelectorAll('[data-steps-toggle]').forEach(function (b) { b.onclick = function () {
      var id = b.dataset.stepsToggle;
      openSubs[id] = !openSubs[id]; render(); }; });
    root.querySelectorAll('[data-sub-tick]').forEach(function (b) { b.onclick = function () {
      var parts = b.dataset.subTick.split('|'), t = findTask(parts[0]);
      if (!t) return;
      var x = (t.subs || []).filter(function (y) { return y.id === parts[1]; })[0];
      if (!x) return;
      x.done = b.dataset.setDone === '1'; x.doneAt = x.done ? stampNow() : null;
      if (x.done) delete x.undoneAt; else x.undoneAt = stampNow();
      x.u = stampNow(); stamp(t); save(); render(); }; });
    root.querySelectorAll('[data-sub-del]').forEach(function (b) { b.onclick = function () {
      var parts = b.dataset.subDel.split('|'), t = findTask(parts[0]);
      if (!t) return;
      t.subs = (t.subs || []).filter(function (y) { return y.id !== parts[1]; });
      t.subDel = t.subDel || {}; t.subDel[parts[1]] = stampNow();
      stamp(t); save(); render(); }; });
    function addStepFrom(input) {
      var t = findTask(input.dataset.subInput);
      var v = (input.value || '').trim();
      if (!t || !v) return;
      if (!Array.isArray(t.subs)) t.subs = [];
      var subId = 'sub-' + t.id + '-' + v.toLowerCase()
        .replace(/[^a-z0-9\u0600-\u06FF]+/g, '-').slice(0, 40);
      if (!t.subs.some(function (x) { return x.id === subId; }))
        t.subs.push({ id: subId, title: v, done: false });
      openSubs[t.id] = true;
      stamp(t); save(); render();
      var again = root.querySelector('[data-sub-input="' + t.id + '"]');
      if (again) again.focus(); }
    root.querySelectorAll('[data-sub-add]').forEach(function (b) { b.onclick = function () {
      var input = root.querySelector('[data-sub-input="' + b.dataset.subAdd + '"]');
      if (input) addStepFrom(input); }; });
    root.querySelectorAll('[data-sub-input]').forEach(function (input) {
      input.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); addStepFrom(input); } }); });
    root.querySelectorAll('[data-menu]').forEach(function (b) { b.onclick = function () {
      menuId = menuId === b.dataset.menu ? null : b.dataset.menu; render(); }; });
    root.onclick = function (e) {
      if (menuId && !e.target.closest('[data-menu],[data-menu-panel]')) {
        menuId = null; render(); } };
    root.querySelectorAll('[data-mact]').forEach(function (b) { b.onclick = function () {
      var t = findTask(b.dataset.mid); menuId = null;
      if (!t) { render(); return; }
      if (b.dataset.mact === 'edit') openEdit(t);
      else if (b.dataset.mact === 'start') { page = 'focus'; startFocus(t, sessionMin()); }
      else if (b.dataset.mact === 'done') setDone(t, !t.done);
      else if (b.dataset.mact === 'delete') { confirmDelId = t.id; render(); } }; });
    root.querySelectorAll('[data-xclose]').forEach(function (b) { b.onclick = function () {
      if (confirmDelId) confirmDelId = null;
      else { detailId = null; editId = null; editDraft = null; }
      render(); }; });
    root.querySelectorAll('[data-task-ov]').forEach(function (ov) {
      ov.addEventListener('click', function (e) {
        if (e.target !== ov) return;
        if (confirmDelId) confirmDelId = null;
        else { detailId = null; editId = null; editDraft = null; }
        render(); }); });
    root.querySelectorAll('[data-dact]').forEach(function (b) { b.onclick = function () {
      var t = findTask(detailId); if (!t) return;
      if (b.dataset.dact === 'edit') openEdit(t);
      else if (b.dataset.dact === 'delete') { confirmDelId = t.id; render(); }
      else if (b.dataset.dact === 'done') setDone(t, !t.done);
      else if (b.dataset.dact === 'start') {
        detailId = null; page = 'focus'; startFocus(t, sessionMin()); } }; });
    root.querySelectorAll('[data-efield]').forEach(function (input) {
      input.addEventListener('input', function () {
        if (editDraft) editDraft[input.dataset.efield] = input.value; }); });
    root.querySelectorAll('[data-echip]').forEach(function (b) { b.onclick = function () {
      var parts = b.dataset.echip.split(':');
      if (!editDraft) return;
      editDraft[parts[0]] = parts[1];
      if (parts[0] === 'remind' &&
          (parts[1] === 'start' || parts[1] === '15m' || parts[1] === '1h') && !editDraft.time) {
        var at = new Date(Date.now() + 3600000);
        editDraft.time = pad(at.getHours()) + ':' + pad(at.getMinutes());
        var ti = root.querySelector('[data-efield="time"]');
        if (ti) ti.value = editDraft.time; }
      b.parentElement.querySelectorAll('[data-echip]').forEach(function (x) {
        x.classList.toggle('on', x === b); }); }; });
    root.querySelectorAll('[data-epost]').forEach(function (b) { b.onclick = function () {
      var t = findTask(editId); if (!t) return;
      collectEdit(t); postpone(t, b.dataset.epost);
      editId = null; editDraft = null;
      save(); render(); toast('اتأجلت لـ ' + t.date + (t.time ? ' ' + t.time : '')); }; });
    var esave = root.querySelector('[data-esave]');
    if (esave) esave.onclick = function () {
      var t = findTask(editId); if (!t) return;
      collectEdit(t);
      if (t.done) rollRepeat(t);
      editId = null; editDraft = null;
      save(); render(); toast('التاسك اتحفظت'); };
    var delYes = root.querySelector('[data-del-yes]');
    if (delYes) delYes.onclick = function () { deleteTaskById(confirmDelId); };
    root.querySelectorAll('[data-play]').forEach(function (b) { b.onclick = function () {
      var t = S().tasks.filter(function (x) { return x.id === b.dataset.play; })[0];
      page = 'focus'; startFocus(t, sessionMin()); }; });
    root.querySelectorAll('[data-today]').forEach(function (b) { b.onclick = function () {
      var t = S().tasks.filter(function (x) { return x.id === b.dataset.today; })[0];
      if (t) { t.date = todayKey(); stamp(t); save(); render(); } }; });
    root.querySelectorAll('[data-coltoggle]').forEach(function (b) {
      b.onclick = function () { var side = b.dataset.coltoggle;
        focusCols[side] = !focusCols[side]; saveFocusCols(); render(); }; });
    var themeBtn = root.querySelector('[data-dtheme-toggle]');
    if (themeBtn) themeBtn.onclick = function () {
      dtheme = dtheme === 'charcoal' ? 'cream' : 'charcoal';
      saveDtheme(); applyDtheme(); render(); };
    root.querySelectorAll('[data-add-task]').forEach(function (b) {
      b.onclick = function () { openPop('task'); }; });
    root.querySelectorAll('[data-bring-daily]').forEach(function (b) {
      b.onclick = function () {
        if (B().bringDailyTasks) B().bringDailyTasks();
        render(); }; });
    root.querySelectorAll('[data-add-draft]').forEach(function (b) {
      b.onclick = function () { openPop('draft'); }; });
    root.querySelectorAll('[data-pop-close]').forEach(function (b) { b.onclick = closePop; });
    root.querySelectorAll('[data-track]').forEach(function (b) { b.onclick = function () {
      popTrack = b.dataset.track;
      root.querySelectorAll('[data-track]').forEach(function (x) {
        x.classList.toggle('on', x === b); }); }; });
    root.querySelectorAll('[data-est]').forEach(function (b) { b.onclick = function () {
      popEst = +b.dataset.est;
      root.querySelectorAll('[data-est]').forEach(function (x) {
        x.classList.toggle('on', x === b); }); paintEst(); }; });
    var ov = root.querySelector('#dOverlay');
    if (ov) ov.addEventListener('click', function (e) { if (e.target === ov) closePop(); });
    var saveBtn = root.querySelector('#dPopSave'); if (saveBtn) saveBtn.onclick = savePop;
    var inp = root.querySelector('#dPopInput');
    if (inp) inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') savePop(); });
    root.querySelectorAll('[data-dcat]').forEach(function (b) {
      b.onclick = function () { draftCat = b.dataset.dcat; render(); }; });
    root.querySelectorAll('[data-pin]').forEach(function (b) { b.onclick = function () {
      var d = S().drafts.filter(function (x) { return x.id === b.dataset.pin; })[0];
      if (d) { d.pinned = b.dataset.setPin === '1'; d.pinU = stampNow(); stamp(d); save(); render(); } }; });
    root.querySelectorAll('[data-daily-note]').forEach(function (b) { b.onclick = function () {
      dailySelId = b.dataset.dailyNote; dailyFlipped = false; render(); }; });
    root.querySelectorAll('[data-daily-flip]').forEach(function (b) { b.onclick = function () {
      dailyFlipped = true; render(); }; });
    root.querySelectorAll('[data-daily-grade]').forEach(function (b) { b.onclick = function () {
      var d = S().items.daily.filter(function (x) {
        return x.id === b.dataset.dailyId; })[0];
      if (!d) return;
      if (B().gradeNote) B().gradeNote(d, b.dataset.dailyGrade);
      dailySelId = null; dailyFlipped = false; save(); render();
      toast(b.dataset.dailyGrade === 'again'
        ? 'غلطة متسجلة — هترجع بكرة، وبعدها بـ٣ أيام، وبعد أسبوع'
        : 'اتسجلت — هترجعلك في معادها'); }; });
    root.querySelectorAll('[data-open-draft]').forEach(function (card) {
      function openIt(e) {
        if (e.target.closest('button,a')) return;
        draftDetailId = card.dataset.openDraft; render(); }
      card.onclick = openIt;
      card.onkeydown = function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openIt(e); } }; });
    root.querySelectorAll('[data-draft-close]').forEach(function (b) { b.onclick = function () {
      draftDetailId = null; render(); }; });
    root.querySelectorAll('[data-draft-ov]').forEach(function (ov) {
      ov.addEventListener('click', function (e) {
        if (e.target === ov) { draftDetailId = null; render(); } }); });
    root.querySelectorAll('[data-draft-pin]').forEach(function (b) { b.onclick = function () {
      var d = S().drafts.filter(function (x) { return x.id === draftDetailId; })[0];
      if (d) { d.pinned = b.dataset.setPin === '1'; d.pinU = stampNow(); stamp(d); save(); render(); } }; });
    root.querySelectorAll('[data-draft-edit]').forEach(function (b) { b.onclick = function () {
      var d = S().drafts.filter(function (x) { return x.id === draftDetailId; })[0];
      if (d) { draftDetailId = null; render(); openPop('draft-edit', d); } }; });
    root.querySelectorAll('[data-draft-del]').forEach(function (b) { b.onclick = function () {
      var id = draftDetailId; if (!id) return;
      if (b.dataset.armed !== '1') {
        b.dataset.armed = '1'; b.textContent = 'متأكد؟ دوس تاني';
        setTimeout(function () { if (b.isConnected) {
          b.dataset.armed = ''; b.textContent = 'Delete'; } }, 3000);
        return;
      }
      S().drafts = S().drafts.filter(function (x) { return x.id !== id; });
      if (!S().ddel) S().ddel = {}; S().ddel[id] = stampNow();
      draftDetailId = null; save(); render(); toast('اتمسح الدرافت'); }; });
    root.querySelectorAll('[data-dcourse-today]').forEach(function (b) { b.onclick = function () {
      var c = S().items.courses.filter(function (x) { return x.id === b.dataset.dcourseToday; })[0];
      if (c && S().tasks.some(function (t) {
        return t.trackCourseId === c.id && !t.done
          && t.date <= todayKey(); })) {
        toast('الدرس الجاي موجود في مهام النهاردة أصلًا'); return; }
      if (!c) return; var p = coursePct(c); if (!p.next) return;
      S().tasks.push(stamp({ id: uid('t'), title: c.title + ' — ' + p.next, tag: c.title,
        date: todayKey(), notes: '', done: false, doneDate: null, subs: [], prio: 'medium',
        est: 25, kind: '', link: '', time: '', remind: '', repeat: 'never',
        trackCourseId: c.id, trackItemId: (p.nextItem && p.nextItem.id) || '',
        created: Date.now() }));
      save(); page = 'tasks'; render(); toast('اتضافت لمهام النهاردة'); }; });
    root.querySelectorAll('[data-dcourse-open]').forEach(function (card) {
      function openIt() { courseDetailId = card.dataset.dcourseOpen; render(); window.scrollTo(0, 0); }
      card.onclick = function (e) {
        if (e.target.closest('button,a')) return; openIt(); };
      card.onkeydown = function (e) {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openIt(); } }; });
    root.querySelectorAll('[data-dcourse-add]').forEach(function (b) { b.onclick = function () {
      courseEditId = 'new'; snapCourseForm(null); render();
      setTimeout(function () { var i = root.querySelector('#dCourseName');
        if (i) i.focus(); }, 60); }; });
    root.querySelectorAll('[data-dcourse-back]').forEach(function (b) { b.onclick = function () {
      courseDetailId = null; render(); window.scrollTo(0, 0); }; });
    root.querySelectorAll('[data-dcourse-edit]').forEach(function (b) { b.onclick = function () {
      courseEditId = courseDetailId; snapCourseForm(findCourseD(courseDetailId)); render();
      setTimeout(function () { var i = root.querySelector('#dCourseName');
        if (i) i.focus(); }, 60); }; });
    root.querySelectorAll('[data-dcourse-form-close]').forEach(function (b) { b.onclick = function () {
      courseEditId = null; render(); }; });
    root.querySelectorAll('[data-dcourse-ov]').forEach(function (ov) {
      ov.addEventListener('click', function (e) {
        if (e.target !== ov) return;
        courseEditId = null; courseDelId = null; render(); }); });
    root.querySelectorAll('[data-dcourse-save]').forEach(function (b) { b.onclick = saveCourseForm; });
    root.querySelectorAll('[data-dcourse-pull]').forEach(function (b) { b.onclick = function () {
      pullCourse(findCourseD(courseDetailId)); }; });
    root.querySelectorAll('[data-dcourse-daily]').forEach(function (b) { b.onclick = function () {
      var c = findCourseD(courseDetailId); if (!c) return;
      if (b.dataset.setDaily === '0') c.dailyTrack = null;
      else {
        var maxT = Math.max.apply(null, S().items.courses.map(function (x) {
          return x.dailyTrack == null ? -1 : x.dailyTrack; }).concat([-1]));
        c.dailyTrack = maxT + 1; }
      c.dailyU = stampNow();
      touchMeta(c);
      if (B().ensureRotation) B().ensureRotation();
      save(); render();
      toast(c.dailyTrack != null ? 'دخل دوران Daily' : 'خرج من دوران Daily'); }; });
    root.querySelectorAll('[data-dcourse-del]').forEach(function (b) { b.onclick = function () {
      courseDelId = courseDetailId; render(); }; });
    root.querySelectorAll('[data-dcourse-del-no]').forEach(function (b) { b.onclick = function () {
      courseDelId = null; render(); }; });
    root.querySelectorAll('[data-dcourse-del-yes]').forEach(function (b) { b.onclick = function () {
      var id = courseDelId; if (!id) return;
      S().items.courses = S().items.courses.filter(function (x) { return x.id !== id; });
      if (!S().cdel) S().cdel = {}; S().cdel[id] = stampNow();
      courseDelId = null; courseDetailId = null;
      save(); render(); toast('اتمسح الكورس'); }; });
    root.querySelectorAll('[data-dlesson-tick]').forEach(function (b) { b.onclick = function () {
      var c = findCourseD(courseDetailId); if (!c) return;
      var item = (c.items || []).filter(function (i) { return i.id === b.dataset.dlessonTick; })[0];
      if (!item) return;
      /* central link: every task on this lesson follows it */
      if (B().setLessonDone) B().setLessonDone(c, item, b.dataset.setDone === '1');
      else {
        item.done = b.dataset.setDone === '1';
        item.doneAt = item.done ? stampNow() : null;
        if (item.done) delete item.undoneAt; else item.undoneAt = stampNow();
        touchLesson(c, item);
        S().tasks.filter(function (t) { return t.trackItemId === item.id; })
          .forEach(function (linked) {
            linked.done = item.done;
            linked.doneDate = item.done ? todayKey() : null;
            linked.doneAt = item.done ? stampNow() : null;
            if (item.done) delete linked.undoneAt;
            else linked.undoneAt = stampNow();
            stamp(linked); });
      }
      save(); render();
      toast(item.done ? 'الدرس خلص — والتاسك اتزامنت' : 'رجعنا الدرس'); }; });
    root.querySelectorAll('[data-dlesson-open]').forEach(function (b) { b.onclick = function () {
      var c = findCourseD(courseDetailId); if (!c) return;
      var item = (c.items || []).filter(function (i) { return i.id === b.dataset.dlessonOpen; })[0];
      var url = item && (item.url || item.link);
      if (url && /^https?:\/\//.test(url)) {
        if (item.posSec) url += (url.indexOf('?') >= 0 ? '&' : '?') + 't=' + item.posSec;
        window.open(url, '_blank');
      } else toast('الدرس دا مالوش لينك فيديو محفوظ'); }; });
    root.querySelectorAll('[data-dlesson-today]').forEach(function (b) { b.onclick = function () {
      var c = findCourseD(courseDetailId); if (!c) return;
      var item = (c.items || []).filter(function (i) { return i.id === b.dataset.dlessonToday; })[0];
      if (!item) return;
      if (S().tasks.some(function (t) { return t.trackItemId === item.id && !t.done; })) {
        toast('هي أصلًا في تاسكات النهاردة'); return; }
      S().tasks.push(stamp({ id: uid('t'),
        title: c.title + ' — ' + lessonTitleD(item), tag: c.title,
        date: todayKey(), notes: '', done: false, doneDate: null, subs: [],
        prio: 'medium', est: 45, kind: '', link: item.url || '', time: '',
        remind: '', repeat: 'never', trackCourseId: c.id, trackItemId: item.id,
        created: Date.now() }));
      save(); render(); toast('نزلت في تاسكات النهاردة'); }; });
    root.querySelectorAll('[data-dcourse-resume]').forEach(function (b) { b.onclick = function () {
      var c = findCourseD(courseDetailId); if (!c) return;
      var p = coursePct(c), next = p.nextItem;
      var linked = next && S().tasks.filter(function (t) {
        return t.trackItemId === next.id && !t.done; })[0];
      page = 'focus';
      startFocus(linked || { id: '', title: c.title + (p.next ? ' — ' + p.next : '') },
        sessionMin());
      var url = next && (next.url || next.link);
      if (url) window.open(url + (next.posSec
        ? (url.indexOf('?') >= 0 ? '&' : '?') + 't=' + next.posSec : ''), '_blank'); }; });
    root.querySelectorAll('[data-dbook-log]').forEach(function (b) { b.onclick = function () {
      var c = findCourseD(courseDetailId); if (!c) return;
      var input = root.querySelector('#dBookPages');
      var pages = parseInt(input && input.value, 10);
      if (!pages || pages < 1) { toast('اكتب قريت كام صفحة'); return; }
      c.pagesDone = Math.min(c.pagesTotal || 99999, (c.pagesDone || 0) + pages);
      if (B().reconcileTaskCourseLinks) B().reconcileTaskCourseLinks();
      c.pageLog = c.pageLog || []; c.pageLog.push({ at: Date.now(), pages: pages });
      touchPages(c); save(); render(); toast('اتسجلت ' + pages + ' صفحة'); }; });
    /* drag lessons to reorder — course order is the turn order */
    var dragLessonId = null;
    root.querySelectorAll('[data-dlesson-row]').forEach(function (row) {
      row.addEventListener('dragstart', function (e) {
        dragLessonId = row.dataset.dlessonRow;
        row.classList.add('dragging');
        if (e.dataTransfer) { e.dataTransfer.effectAllowed = 'move';
          try { e.dataTransfer.setData('text/plain', dragLessonId); } catch (err) {} } });
      row.addEventListener('dragend', function () {
        dragLessonId = null;
        root.querySelectorAll('.d-lesson').forEach(function (r) {
          r.classList.remove('dragging', 'dragover'); }); });
      row.addEventListener('dragover', function (e) {
        if (!dragLessonId || dragLessonId === row.dataset.dlessonRow) return;
        e.preventDefault();
        root.querySelectorAll('.d-lesson.dragover').forEach(function (r) {
          if (r !== row) r.classList.remove('dragover'); });
        row.classList.add('dragover'); });
      row.addEventListener('drop', function (e) {
        e.preventDefault();
        var c = findCourseD(courseDetailId);
        if (!c || !dragLessonId) return;
        var items = c.items || [];
        var from = items.findIndex(function (i) { return i.id === dragLessonId; });
        var to = items.findIndex(function (i) { return i.id === row.dataset.dlessonRow; });
        dragLessonId = null;
        if (from < 0 || to < 0 || from === to) { render(); return; }
        var moved = items.splice(from, 1)[0];
        items.splice(to, 0, moved);
        touchOrder(c); save(); render(); toast('اترتّبت الدروس'); }); });
    root.querySelectorAll('[data-range]').forEach(function (b) {
      b.onclick = function () { statsRange = b.dataset.range; render(); }; });
    root.querySelectorAll('[data-f]').forEach(function (b) {
      b.onclick = function () { var k = b.dataset.f, v = b.dataset.v;
        if (k === 'app-status') { appF.status = v; appPage = 1; }
        else if (k === 'app-type') { appF.type = v; appPage = 1; }
        else if (k === 'app-via') { appF.via = v; appPage = 1; }
        else if (k === 'course-state') { courseF.state = v; coursePage = 1; }
        render(); }; });
    root.querySelectorAll('[data-fclear]').forEach(function (b) {
      b.onclick = function () {
        if (b.dataset.fclear === 'apps') { appF = { status: 'All', type: 'All', via: 'All', q: '' }; appPage = 1; }
        else { courseF = { state: 'All', q: '' }; coursePage = 1; }
        render(); }; });
    root.querySelectorAll('[data-pg]').forEach(function (b) {
      b.onclick = function () { var parts = b.dataset.pg.split(':');
        var cur = parts[0] === 'apps' ? appPage : coursePage;
        var next = parts[1] === 'prev' ? cur - 1
          : parts[1] === 'next' ? cur + 1 : +parts[1];
        if (parts[0] === 'apps') appPage = Math.max(1, next);
        else coursePage = Math.max(1, next);
        render(); window.scrollTo(0, 0); }; });
    var viaSel = root.querySelector('#dAppVia');
    if (viaSel) viaSel.onchange = function () {
      appF.via = viaSel.value; appPage = 1; render(); };
    [['#dAppQ', 'app'], ['#dCourseQ', 'course']].forEach(function (pair) {
      var input = root.querySelector(pair[0]); if (!input) return;
      input.addEventListener('input', function () {
        if (pair[1] === 'app') { appF.q = input.value; appPage = 1; }
        else { courseF.q = input.value; coursePage = 1; }
        refocusQ = pair[0]; render(); }); });
    if (refocusQ) { var rq = root.querySelector(refocusQ); refocusQ = '';
      if (rq) { rq.focus(); rq.setSelectionRange(rq.value.length, rq.value.length); } }
    root.querySelectorAll('[data-mode]').forEach(function (b) { b.onclick = function () {
      if (b.dataset.mode === 'focus') { mode = 'focus'; breakRunning = false; breakEndsAt = 0; if (B() && B().clearBreak && B().clearBreak()) save(); persistBreak(); render(); }
      else setBreak(b.dataset.mode); }; });
    root.querySelectorAll('[data-dur]').forEach(function (b) { b.onclick = function () {
      setDuration(+b.dataset.dur); }; });
    var customBtn = root.querySelector('[data-custom]');
    if (customBtn) customBtn.onclick = function () {
      var v = Math.round(+root.querySelector('#dCustom').value);
      if (!v || v < 1 || v > 600) { root.querySelector('#dCustom').focus(); return; }
      setDuration(v); };
    var startBtn = root.querySelector('[data-start]');
    if (startBtn) startBtn.onclick = toggleStart;
    var resetBtn = root.querySelector('[data-reset]');
    if (resetBtn) resetBtn.onclick = resetTimer;
    var skipBtn = root.querySelector('[data-skip]');
    if (skipBtn) skipBtn.onclick = skipTimer;
    var pipBtn = root.querySelector('[data-pip]');
    if (pipBtn) pipBtn.onclick = openPip;
    var notifyBtn = root.querySelector('[data-notify]');
    if (notifyBtn) notifyBtn.onclick = enableNotify;
    var syncBtn = root.querySelector('[data-sync]');
    if (syncBtn) syncBtn.onclick = openSyncPop;
    var syncOv = root.querySelector('#dSyncOverlay');
    if (syncOv) syncOv.addEventListener('click', function (e) {
      if (e.target === syncOv) closeSyncPop(); });
    root.querySelectorAll('[data-sync-close]').forEach(function (b) {
      b.onclick = closeSyncPop; });
    var popSave = root.querySelector('[data-sync-save]');
    if (popSave) popSave.onclick = function () {
      saveSyncKey(root.querySelector('#dSyncInput')); };
    var popInput = root.querySelector('#dSyncInput');
    if (popInput) popInput.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') saveSyncKey(popInput); });
    var copyBtn = root.querySelector('[data-sync-copy]');
    if (copyBtn) copyBtn.onclick = function () {
      var v = root.querySelector('#dSyncInput').value.trim();
      if (v && navigator.clipboard) navigator.clipboard.writeText(v)
        .then(function () { toast('المفتاح اتنسخ'); });
      else toast('مفيش مفتاح يتنسخ لسه'); };
    var newBtn = root.querySelector('[data-sync-new]');
    if (newBtn) newBtn.onclick = function () {
      if (newBtn.disabled) return;
      if (!B().createSyncKey) { toast('اعمل المفتاح من الموبايل وحطه هنا'); return; }
      newBtn.disabled = true;
      toast('بنعمل مفتاح جديد…');
      B().createSyncKey().then(function () { return B().syncNow(); })
        .then(function (res) { render();
          toast(res && res.ok ? 'اتعمل مفتاح جديد واتزامن ✓ — انسخه من Sync وحطه على الموبايل'
            : 'المفتاح اتعمل واتحفظ، بس أول سينك فشل — جرّب تاني'); })
        .catch(function () { toast('النت مش واصل للسينك دلوقتي'); })
        .then(function () { newBtn.disabled = false; }); };
  }
  function openSyncPop() { var ov = root.querySelector('#dSyncOverlay');
    if (!ov) return; ov.classList.add('on');
    setTimeout(function () { var i = root.querySelector('#dSyncInput');
      if (i) i.focus(); }, 60); }
  function closeSyncPop() { var ov = root.querySelector('#dSyncOverlay');
    if (ov) ov.classList.remove('on'); }
  function saveSyncKey(input) {
    var v = input ? input.value.trim() : '';
    if (!v) { toast('حط المفتاح الأول — هتلاقيه في إعدادات الموبايل ← Sync key');
      if (input) input.focus(); return; }
    if (B().setSyncKey) B().setSyncKey(v);
    else localStorage.setItem('wia.v3.flowkey', v);
    toast('بنزامن مع الموبايل…');
    B().syncNow().then(function (res) { render();
      toast(res && res.ok ? 'السينك خلص ✓ بياناتك وصلت'
        : 'السينك فشل (' + ((res && res.err) || '?') + ') — المفتاح اتحفظ، جرّب تاني'); });
  }
  function pushSync() { try { B().syncNow(); } catch (e) {} }
  function setDuration(mins) {
    mins = Math.max(1, Math.min(600, Math.round(mins)));
    /* a duration chip is a per-session choice, never the global
       default — only the Goal popup writes settings.sessionMin */
    chosenDur = mins;
    var l = S().live;
    if (l && mode === 'focus') {
      /* retime the session on screen right now, keeping elapsed;
         never shrink it below what already passed */
      var elapsed = liveElapsed();
      l.totalMs = Math.max(mins * 60000, (elapsed + 60) * 1000);
      S().liveU = Math.max(stampNow(), (Number(S().liveU) || 0) + 1);
      notified5 = liveLeft() <= 300;
      save(); pushSync(); render();
      toast('السيشن بقت ' + mins + ' دقيقة — فاضل ' + fmtClock(liveLeft()));
    } else { render(); } }
  function resetTimer() {
    if (mode === 'focus') { if (S().live) endFocus(false); else render(); }
    else setBreak(mode); }
  function skipTimer() {
    if (mode === 'focus') { if (S().live) endFocus(false); setBreak('short', true); }
    else { mode = 'focus'; breakRunning = false; breakEndsAt = 0; if (B() && B().clearBreak && B().clearBreak()) save(); persistBreak(); render(); } }
  function toggleStart() {
    if (mode !== 'focus') {
      breakRunning = !breakRunning;
      if (breakRunning) {
        justStartedAt = Date.now(); breakEndsAt = Date.now() + breakLeft * 1000;
        if (B() && B().startBreak) {
          var sb2 = B().startBreak(mode, breakLeft / 60);
          if (sb2) breakEndsAt = sb2.endsAt;
        }
      } else {
        if (breakEndsAt) breakLeft = Math.max(0, Math.ceil((breakEndsAt - Date.now()) / 1000));
        if (B() && B().clearBreak) B().clearBreak();
        save();
      }
      persistBreak(); render(); return; }
    if (!S().live) {
      var open = todayTasks().filter(function (t) { return !t.done; });
      startFocus(freeFocus ? null : (open[0] || null), chosenDur || sessionMin());
      if ('Notification' in window && Notification.permission === 'default') enableNotify();
    } else pauseResume();
  }
  function enableNotify() {
    if (!('Notification' in window)) { toast('المتصفح ده مش بيدعم إشعارات اللاب'); return; }
    if (Notification.permission === 'default') {
      Notification.requestPermission().then(function (p) {
        if (p === 'granted' && B().subscribePush) B().subscribePush();
        toast(p === 'granted' ? 'إشعارات اللاب اشتغلت — هنناديك لما السيشن تخلص'
          : 'الإشعارات مقفولة — اسمح بيها من قفل العنوان فوق عشان نناديك بعد السيشن');
        render();
      });
    } else if (Notification.permission === 'denied') {
      toast('إشعارات اللاب مقفولة من المتصفح — افتح قفل العنوان فوق واسمح بالإشعارات');
      render();
    } else {
      if (B().subscribePush) B().subscribePush();
      toast('إشعارات اللاب شغالة'); render();
    }
  }
  var pipWin = null, pipTimer = null;
  /* ONE mini timer only: the Document PiP window. An in-page circle
     cannot float over other tabs/apps (browser limit); PiP can, but
     Chrome forces a rectangular window with its title bar - it cannot
     be a transparent circle. Same slate/amber identity as desktop,
     fills the window edge to edge (no default body margin, no
     scrollbar) and carries working Start/Pause/Reset/Skip */
  function openPip() {
    if (!('documentPictureInPicture' in window)) {
      toast('النافذة الصغيرة مش مدعومة في المتصفح ده، جرّب Chrome'); return; }
    if (pipWin && !pipWin.closed) { pipWin.focus(); return; }
    documentPictureInPicture.requestWindow({ width: 330, height: 216 }).then(function (w) {
      pipWin = w;
      var d = w.document;
      d.title = "Where I'm At";
      var font = d.createElement('link');
      font.rel = 'stylesheet';
      font.href = new URL('assets/fonts/fonts.css', location.href).href;
      d.head.appendChild(font);
      var style = d.createElement('style');
      style.textContent = [
        'html,body{margin:0;padding:0;height:100%;overflow:hidden}',
        '*{box-sizing:border-box}',
        'body{font-family:Manrope,system-ui,sans-serif;color:#f2f6f8;',
        ' background:radial-gradient(340px 200px at 88% -20%,rgba(87,184,162,.28),transparent 60%),',
        ' radial-gradient(300px 190px at -15% 115%,rgba(242,169,59,.16),transparent 55%),',
        ' linear-gradient(160deg,#1b2938 0%,#15212d 52%,#101922 100%)}',
        '.wrap{height:100%;display:flex;flex-direction:column;padding:13px 16px 14px}',
        '.top{display:flex;align-items:center;gap:8px}',
        '.top img{width:26px;height:26px;border-radius:50%;object-fit:cover;',
        ' border:2px solid #f2a93b;box-shadow:0 0 0 4px rgba(242,169,59,.12)}',
        '.top b{font-size:12.5px;font-weight:800;letter-spacing:.01em}',
        '.streak{margin-left:auto;background:rgba(255,255,255,.09);border:1px solid rgba(255,255,255,.14);',
        ' color:#ffb25e;border-radius:99px;padding:4px 10px;font-size:11px;font-weight:800}',
        '.mid{margin:auto 0;text-align:center}',
        '.state{display:inline-flex;align-items:center;gap:6px;background:rgba(242,169,59,.15);',
        ' border:1px solid rgba(242,169,59,.35);color:#ffc978;border-radius:99px;',
        ' padding:3px 11px;font-size:10.5px;font-weight:800;letter-spacing:.08em;text-transform:uppercase}',
        '.state i{width:6px;height:6px;border-radius:50%;background:#f2a93b}',
        'body.running .state i{animation:pulse 1.6s ease-in-out infinite}',
        'body.break .state{background:rgba(87,184,162,.14);border-color:rgba(87,184,162,.4);color:#7fd8c3}',
        'body.break .state i{background:#57b8a2}',
        '@keyframes pulse{0%,100%{opacity:1;transform:scale(1)}50%{opacity:.45;transform:scale(.75)}}',
        '.clock{font-size:clamp(46px,20vw,64px);font-weight:800;line-height:1.04;letter-spacing:-.03em;',
        ' font-variant-numeric:tabular-nums;margin-top:5px;transition:opacity .4s}',
        'body.running .clock{text-shadow:0 0 34px rgba(242,169,59,.35)}',
        'body.paused .clock{opacity:.55}',
        '.task{color:rgba(242,246,248,.72);font-size:12.5px;font-weight:700;margin-top:3px;',
        ' white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
        '.prog{height:6px;border-radius:99px;background:rgba(255,255,255,.09);overflow:hidden}',
        '.prog i{display:block;height:100%;width:0;border-radius:99px;',
        ' background:linear-gradient(90deg,#57b8a2,#f2a93b);transition:width .5s linear}',
        'body.break .prog i{background:#57b8a2}',
        '.row{display:flex;align-items:center;justify-content:center;gap:12px;margin-top:12px}',
        'button{font:inherit;cursor:pointer;border:0}',
        '.toggle{background:linear-gradient(180deg,#f8c05c,#f2a93b);color:#241a02;font-weight:800;',
        ' font-size:13px;letter-spacing:.13em;padding:9px 34px;border-radius:12px;',
        ' box-shadow:0 5px 0 rgba(146,90,10,.55),0 14px 28px rgba(242,169,59,.25)}',
        '.toggle:active{transform:translateY(3px);box-shadow:0 2px 0 rgba(146,90,10,.55)}',
        '.ghost{width:34px;height:34px;border-radius:50%;display:grid;place-items:center;',
        ' background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.14);color:rgba(242,246,248,.78)}',
        '.ghost:hover{background:rgba(255,255,255,.15);color:#fff}',
        '@media (prefers-reduced-motion:reduce){.state i{animation:none}.prog i{transition:none}}'
      ].join('\n');
      d.head.appendChild(style);
      d.body.innerHTML = '<div class="wrap">' +
        '<div class="top"><img src="' +
          new URL('assets/duck/img-8475a96100.png', location.href).href + '" alt="">' +
          '<b>Where I\'m At</b><span class="streak" id="pStreak"></span></div>' +
        '<div class="mid"><span class="state"><i></i><span id="pState"></span></span>' +
          '<div class="clock" id="pClock">--:--</div>' +
          '<div class="task" id="pTask"></div></div>' +
        '<div class="prog"><i id="pProg"></i></div>' +
        '<div class="row"><button class="ghost" id="pReset" title="Reset" aria-label="Reset">' + dic('reset', 16) + '</button>' +
          '<button class="toggle" id="pToggle">START</button>' +
          '<button class="ghost" id="pSkip" title="Skip" aria-label="Skip">' + dic('skip', 16) + '</button></div></div>';
      var draw = function () {
        if (!pipWin || pipWin.closed) return;
        var live = S().live, left, total, running, state, task;
        if (mode === 'focus') {
          left = live ? liveLeft() : sessionMin() * 60;
          total = live ? live.totalMs / 1000 : sessionMin() * 60;
          running = !!(live && !live.paused);
          state = live ? (live.paused ? 'Paused' : 'Focusing') : 'Ready';
          var open = todayTasks().filter(function (t) { return !t.done; });
          task = live ? live.title : (open[0] ? open[0].title : 'Time to focus');
        } else {
          left = breakLeft; total = breakTotal; running = breakRunning;
          state = mode === 'short' ? 'Short break' : 'Long break';
          task = mode === 'short' ? 'Breathe, water, look away' : 'You earned it';
        }
        d.body.className = (running ? 'running' : '') +
          (mode !== 'focus' ? ' break' : '') +
          (mode === 'focus' && live && live.paused ? ' paused' : '');
        d.getElementById('pClock').textContent = fmtClock(left);
        d.getElementById('pState').textContent = state;
        d.getElementById('pTask').textContent = task;
        d.getElementById('pStreak').textContent = '🔥 ' + streak();
        d.getElementById('pToggle').textContent = running ? 'PAUSE' : 'START';
        d.getElementById('pProg').style.width =
          (total ? Math.min(100, Math.max(0, (total - left) / total * 100)) : 0) + '%';
        d.title = fmtClock(left) + " · Where I'm At";
      };
      d.getElementById('pToggle').onclick = function () { toggleStart(); draw(); };
      d.getElementById('pReset').onclick = function () { resetTimer(); draw(); };
      d.getElementById('pSkip').onclick = function () { skipTimer(); draw(); };
      draw(); clearInterval(pipTimer); pipTimer = setInterval(draw, 500);
      w.addEventListener('pagehide', function () {
        clearInterval(pipTimer); pipWin = null; });
    }).catch(function () { toast('معرفناش نفتح النافذة الصغيرة دلوقتي'); });
  }

  var tickCount = 0, lastLiveU = 0;
  /* Live progress bar: painted every animation frame from
     millisecond elapsed time, so it glides with the session
     instead of jumping on the 1s tick / 20s sync render.
     scaleX (compositor-only) keeps it smooth and cheap. */
  function paintProg() {
    requestAnimationFrame(paintProg);
    paintProgOnce();
  }
  function paintProgOnce() {
    if (!root || document.hidden) return;
    var bar = root.querySelector('.d-hero .prog');
    if (!bar) return;
    var pct = null, l = S().live;
    if (mode === 'focus' && l && l.totalMs) {
      var end = l.paused && l.pausedAt ? l.pausedAt : Date.now();
      pct = (end - l.startedAt - (l.pausedAccum || 0)) / l.totalMs;
    } else if (mode !== 'focus' && breakTotal) {
      pct = breakRunning && breakEndsAt
        ? 1 - (breakEndsAt - Date.now()) / (breakTotal * 1000)
        : 1 - breakLeft / breakTotal;
    }
    if (pct === null) return;
    pct = Math.min(1, Math.max(0, pct));
    bar.style.transform = 'scaleX(' + pct + ')';
  }
  function tick() {
    if (!root) return;
    tickCount++;
    if (B() && B().settleBreak) B().settleBreak();
    syncBreakFromStore();
    /* backend fast-polls the live session every few seconds; if a
       pause/resume landed from the phone, repaint now instead of
       waiting for this page's own 20s sync tick */
    var curLiveU = Number(S().liveU) || 0;
    var curRev = (B() && B().rev) ? B().rev() : lastRev;
    if (curLiveU !== lastLiveU || curRev !== lastRev) {
      var ov0 = root.querySelector('#dOverlay');
      var popup0 = detailId || editId || confirmDelId || courseEditId || courseDelId ||
        (ov0 && ov0.classList && ov0.classList.contains('on'));
      var ae = document.activeElement;
      var typing = ae && root.contains(ae) &&
        /INPUT|TEXTAREA|SELECT/.test(ae.tagName || '');
      /* only consume the change once it actually rendered: a popup
         used to swallow it, leaving the PAUSE/START button stale
         against a timer that had already flipped on the phone.
         The rev check is the same idea for everything else —
         course progress ticked on the phone merged into the store
         but this page never repainted, so it looked unsynced. */
      if (!popup0 && !typing) { render(); lastLiveU = curLiveU; }
    }
    /* studied-today pill refreshes every tick, so a pause (here or
       from the phone) banks the session into the number at once,
       even while a popup holds the full render back */
    var pill0 = root.querySelector('.d-ic.timer');
    if (pill0) pill0.innerHTML = studiedTodayPill();
    if (tickCount % 20 === 0 && !document.hidden) {
      var beforeU = Number(S().liveU) || 0;
      try { B().syncNow().then(function () {
        var afterU = Number(S().liveU) || 0;
        var ov = root.querySelector('#dOverlay');
        var popupOpen = detailId || editId || confirmDelId || courseEditId || courseDelId ||
          (ov && ov.classList && ov.classList.contains('on'));
        if (afterU !== beforeU && afterU !== lastLiveU && !popupOpen) {
          render(); lastLiveU = afterU;
        }
      }); } catch (e) {} }
    /* button + clock follow the live state every tick, whatever
       render last painted: timer running with a PAUSE-labelled
       button (or the reverse) cannot survive one second */
    var startBtn0 = root.querySelector('[data-start]');
    if (startBtn0) {
      var wantLabel = mode !== 'focus'
        ? (breakRunning ? 'PAUSE' : 'START')
        : (S().live && !S().live.paused ? 'PAUSE' : 'START');
      if (startBtn0.textContent !== wantLabel) startBtn0.textContent = wantLabel;
    }
    if (mode === 'focus' && S().live) {
      var clock0 = root.querySelector('#dClock');
      if (clock0) clock0.textContent = fmtClock(liveLeft());
    }
    armLiveTimers();
    /* a session ended on the phone syncs lastEnd here: arm the
       laptop come-back ping for it too */
    var le = S().lastEnd;
    if (le && le.at && le.at > handledLastEnd && !S().live) {
      handledLastEnd = le.at;
      armComeback(le.secs || 0, !!le.natural);
    }
    checkComeback();
    if (mode === 'focus' && S().live && !S().live.paused) {
      var left = liveLeft();
      if (left <= 300 && left > 0 && S().live.totalMs > 300000 &&
          notifiedFor !== S().live.id) {
        notifiedFor = S().live.id; notified5 = true;
        laptopNotify('فاضل خمس دقايق', 'التايمر قرب يخلص، كمّل على مهلك'); }
      if (left <= 0) { endFocus(true); return; }
      var c = root.querySelector('#dClock'); if (c) c.textContent = fmtClock(left);
      paintProgOnce();
      var pill = root.querySelector('.d-ic.timer');
      if (pill) pill.innerHTML = studiedTodayPill();
      document.title = fmtClock(left) + " · Where I'm At";
    } else if (mode !== 'focus' && breakRunning) {
      /* timestamp, not decrement: a hidden tab ticks once a minute,
         so counting down per tick stretched a 5m break to hours */
      breakLeft = breakEndsAt
        ? Math.ceil((breakEndsAt - Date.now()) / 1000) : breakLeft - 1;
      if (breakLeft <= 0) { breakRunning = false; mode = 'focus'; breakEndsAt = 0;
        persistBreak();
        if (!(B() && B().settleBreak && B().settleBreak()))
          laptopNotify('البريك خلص', 'يلا نكمل');
        render(); return; }
      var c2 = root.querySelector('#dClock'); if (c2) c2.textContent = fmtClock(breakLeft);
      paintProgOnce();
    }
  }

  document.addEventListener('keydown', function (e) {
    if (!root) return;
    if (e.key === 'Escape') { closePop(); closeSyncPop();
      if (confirmDelId) confirmDelId = null;
      else if (courseDelId) courseDelId = null;
      else if (courseEditId) courseEditId = null;
      else if (detailId || editId) { detailId = null; editId = null; editDraft = null; }
      else if (menuId) menuId = null;
      render(); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA'
        || e.target.tagName === 'SELECT') return;
    if (e.code === 'Space' && e.target.tagName !== 'BUTTON') {
      e.preventDefault(); if (page === 'focus') toggleStart(); }
    if (e.key >= '1' && e.key <= '7') { page = PAGES[+e.key - 1][0]; render(); }
    if (e.key.toLowerCase() === 's') { page = 'stats'; render(); }
  });

  function activate() {
    if (root || !B()) return;
    var style = document.createElement('style');
    style.id = 'wiaDesktopCss'; style.textContent = CSS;
    document.head.appendChild(style);
    root = document.createElement('div'); root.id = 'wiaDesktop';
    document.body.appendChild(root);
    document.documentElement.classList.add('wia-desktop');
    applyDtheme();
    restoreBreak();
    handledLastEnd = (S().lastEnd && S().lastEnd.at) || 0;
    render();
    tickTimer = setInterval(tick, 1000);
    requestAnimationFrame(paintProg);
    /* pull the phone's latest state on open and whenever the tab
       regains focus; save() pushes our changes back the same way */
    try { B().syncNow(); } catch (e) {}
    setTimeout(function () { if (!typingOrPopup()) render(); }, 2000);
  }
  function deactivate() {
    if (!root) return;
    clearInterval(tickTimer); clearLiveTimers(); root.remove(); root = null;
    var style = document.getElementById('wiaDesktopCss');
    if (style) style.remove();
    document.documentElement.classList.remove('wia-desktop');
    delete document.documentElement.dataset.dtheme;
    delete document.body.dataset.mode;
    if (B()) B().renderAll();
  }
  function check() { if (MQ.matches) activate(); else deactivate(); }
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && root && B()) { B().syncNow(); tick(); setTimeout(function () { if (!typingOrPopup()) render(); }, 1800); } });
  if (MQ.addEventListener) MQ.addEventListener('change', check);
  /* backend boots on DOMContentLoaded; wait for it */
  var tries = 0;
  (function wait() {
    if (B()) { check(); return; }
    if (++tries < 100) setTimeout(wait, 100);
  })();
})();
