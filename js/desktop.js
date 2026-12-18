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
  var draftCat = 'All', statsRange = 'month';

  function B() { return window.__wiaBackend; }
  function S() { return B().store(); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function dayKeyOf(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function todayKey() {
    var d = new Date(), h = Number((S().settings || {}).dayStartHour) || 0;
    if (d.getHours() < h) d.setDate(d.getDate() - 1);
    return dayKeyOf(d);
  }
  function addDays(key, n) { var p = key.split('-');
    return dayKeyOf(new Date(+p[0], +p[1] - 1, +p[2] + n)); }
  function fmtMin(m) { m = Math.max(0, Math.round(m));
    return m < 60 ? m + 'm' : Math.floor(m / 60) + 'h' + (m % 60 ? ' ' + (m % 60) + 'm' : ''); }
  function fmtClock(s) { s = Math.max(0, Math.round(s));
    return pad(Math.floor(s / 60)) + ':' + pad(s % 60); }
  function uid(p) { return p + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function stamp(x) { x.u = Date.now(); return x; }
  function save() { B().save(); }
  function syncKey() { return B().syncKey ? B().syncKey()
    : (localStorage.getItem('wia.v3.flowkey') || ''); }
  function syncBanner() {
    if (syncKey()) return '';
    return '<div class="d-syncbar" dir="rtl"><span class="ico">🔑</span>' +
      '<div class="txt"><b>اربط اللاب بالموبايل يا يوسف</b>' +
      '<span>من الموبايل: الإعدادات ← Sync key، انسخ المفتاح وحطه هنا، ' +
      'وبعدها بياناتك هتتزامن بين اللاب والموبايل.</span></div>' +
      '<div class="row"><input type="text" id="dSyncBarInput" dir="ltr" ' +
      'placeholder="Paste your sync key here" aria-label="Sync key">' +
      '<button class="go" data-sync-save-bar>حفظ ومزامنة</button></div></div>';
  }

  /* ── derived state, same rules as the phone ── */
  function liveElapsed() { var l = S().live; if (!l) return 0;
    var end = l.paused ? l.pausedAt : Date.now();
    return Math.max(0, Math.floor((end - l.startedAt - (l.pausedAccum || 0)) / 1000)); }
  function liveLeft() { var l = S().live; if (!l) return 0;
    return Math.max(0, Math.round(l.totalMs / 1000) - liveElapsed()); }
  function studiedSecsOn(key) { var t = 0;
    S().sessions.forEach(function (s) { if (s.date === key) t += Number(s.secs) || 0; });
    if (S().live && key === todayKey()) t += liveElapsed();
    return t; }
  function dayDone(key) { return studiedSecsOn(key) > 0; }
  function streak() { var n = 0, key = todayKey();
    if (!dayDone(key) && (S().frozen || []).indexOf(key) < 0) key = addDays(key, -1);
    for (var i = 0; i < 3650; i++) {
      if (dayDone(key) || (S().frozen || []).indexOf(key) >= 0) { n++; key = addDays(key, -1); }
      else break; }
    return n; }
  function goalMin() { return Math.max(15, Number((S().settings || {}).dayGoalMin) || 120); }
  function sessionMin() { var st = S().settings || {};
    return Math.max(5, Math.min(180, Number(st.sessionMin) || Number(st.goalMin) || 45)); }
  function todayTasks() { var t = todayKey();
    return S().tasks.filter(function (x) { return x.date === t && !x.parked; }); }
  function missedTasks() { var t = todayKey();
    return S().tasks.filter(function (x) { return x.date && x.date < t && !x.done && !x.parked; }); }
  function coursePct(c) { var items = (c.items || []).filter(function (i) { return i && (i.title || i.name); });
    if (!items.length) return { pct: 0, done: 0, total: 0, next: null };
    var done = items.filter(function (i) { return i.done; }).length;
    var next = items.filter(function (i) { return !i.done; })[0] || null;
    return { pct: Math.round(done / items.length * 100), done: done, total: items.length,
      next: next ? (next.title || next.name) : null, nextItem: next }; }
  function appStatus(a) { var st = String(a.status || '').trim().toLowerCase();
    if (st === 'rejected') return 'rejected';
    if (st === 'interview' || (a.followUpDate && a.followUpDate <= todayKey())) return 'needs';
    return 'waiting'; }

  /* ── session control on the shared live state ── */
  function startFocus(task, mins) {
    mins = Math.max(1, Math.min(600, Math.round(mins || sessionMin())));
    S().live = { id: uid('live'), taskId: task ? task.id : '',
      title: task ? task.title : 'Free focus', startedAt: Date.now(),
      totalMs: mins * 60000, paused: false, pausedAccum: 0, pausedAt: 0,
      segments: [], segStartElapsed: 0, doneTaskIds: [],
      device: 'web', devId: localStorage.getItem('wia.devid') || '' };
    S().liveU = Date.now(); notified5 = false; mode = 'focus';
    save(); render();
  }
  function pauseResume() { var l = S().live; if (!l) return;
    if (l.paused) { l.pausedAccum = (l.pausedAccum || 0) + (Date.now() - l.pausedAt);
      l.paused = false; l.pausedAt = 0; }
    else { l.paused = true; l.pausedAt = Date.now(); }
    S().liveU = Date.now(); save(); render(); }
  function endFocus(natural) { var l = S().live; if (!l) return;
    var secs = liveElapsed();
    if (secs >= 20) S().sessions.push(stamp({ id: 's-' + l.id, taskId: l.taskId || '',
      date: todayKey(), start: l.startedAt, secs: secs, manual: false }));
    S().lastEnd = { at: Date.now(), secs: secs, plannedMs: l.totalMs || 0,
      natural: !!natural, title: l.title || '', taskId: l.taskId || '' };
    S().live = null; S().liveU = Date.now(); save();
    if (natural) { laptopNotify('خلصت السيشن', 'عاش يا صاحبي، خد بريك');
      setBreak(S().sessions.filter(function (s) { return s.date === todayKey(); }).length >= 4 ? 'long' : 'short'); }
    render(); }
  function setBreak(m) { mode = m;
    breakTotal = breakLeft = ((m === 'long'
      ? Number((S().settings || {}).longBreakMin) || 15
      : Number((S().settings || {}).shortBreakMin) || 5) * 60);
    breakRunning = false; render(); }
  function laptopNotify(title, body) {
    toast(title + ' — ' + body);
    if ('Notification' in window && Notification.permission === 'granted') {
      try { var n = new Notification(title, { body: body, tag: 'where-im-at-timer', renotify: true });
        n.onclick = function () { window.focus(); n.close(); }; } catch (e) {} } }
  var toastTimer = null;
  function toast(msg) { var t = root && root.querySelector('.d-toast'); if (!t) return;
    t.textContent = msg; t.classList.add('on');
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.classList.remove('on'); }, 5200); }

  /* ── styles: theme variables only, so all four themes recolour it ── */
  var CSS = [
    'html.wia-desktop .app,html.wia-desktop .splash{display:none!important}',
    'html.wia-desktop body{background:var(--bgglow),var(--bg);color:var(--ink);overflow-x:hidden}',
    '#wiaDesktop{font-family:Manrope,system-ui,sans-serif;min-height:100vh}',
    '#wiaDesktop *{box-sizing:border-box}',
    '#wiaDesktop button{font:inherit;color:inherit;background:none;border:0;cursor:pointer}',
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
    '.d-main{max-width:1180px;margin:0 auto;padding:24px 16px 28px}',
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
    '.d-hero .prog{position:absolute;top:0;left:0;height:4px;background:var(--amber);transition:width .5s linear}',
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
    '.d-popup .pop-grid{display:grid;grid-template-columns:1.25fr 1fr;gap:12px;margin-top:16px;align-items:start}',
    '.d-popup label{display:flex;align-items:baseline;gap:7px;font-size:10.5px;font-weight:800;color:var(--faint);',
    ' text-transform:uppercase;letter-spacing:.09em;margin:0 0 8px 4px;line-height:1}',
    '.d-popup .seg{display:flex;gap:3px;height:38px;padding:3px;border-radius:99px;',
    ' background:rgba(0,0,0,.24);border:1px solid var(--line)}',
    '.d-popup .seg button{flex:1;display:grid;place-items:center;padding:0 4px;border:0;border-radius:99px;',
    ' font-size:12px;font-weight:800;color:var(--muted);transition:background .18s,color .18s}',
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
    /* floating orb on the side of the screen: a circle that unfolds
       into a mini timer panel and folds back, with spring motion */
    '.d-orb{position:fixed;right:18px;top:50%;z-index:80;width:68px;height:68px;',
    ' transform:translateY(-50%);border-radius:50%;overflow:hidden;color:#f2f6f8;',
    ' font-family:Manrope,system-ui,sans-serif;',
    ' background:radial-gradient(340px 200px at 88% -20%,rgba(87,184,162,.28),transparent 60%),radial-gradient(300px 190px at -15% 115%,rgba(242,169,59,.16),transparent 55%),linear-gradient(160deg,#1b2938 0%,#15212d 52%,#101922 100%);',
    ' border:1px solid rgba(255,255,255,.16);',
    ' box-shadow:inset 0 1px 0 rgba(255,255,255,.09),0 18px 44px rgba(0,0,0,.5);',
    ' transition:width .55s cubic-bezier(.22,1.35,.36,1),height .55s cubic-bezier(.22,1.35,.36,1),border-radius .55s cubic-bezier(.22,1.35,.36,1),box-shadow .4s}',
    '.d-orb.open{width:302px;height:262px;border-radius:26px;',
    ' box-shadow:inset 0 1px 0 rgba(255,255,255,.09),0 30px 70px rgba(0,0,0,.6),0 0 60px rgba(242,169,59,.12)}',
    '.d-orb *{box-sizing:border-box}',
    '.d-orb button{font:inherit;color:inherit;background:none;border:0;cursor:pointer;min-height:0}',
    '.d-orb .face{position:absolute;inset:0;display:grid;place-items:center;padding:0;',
    ' transition:opacity .25s ease,transform .45s cubic-bezier(.22,1.35,.36,1)}',
    '.d-orb .face:hover{transform:scale(1.06)}',
    '.d-orb.open .face{opacity:0;transform:scale(.55);pointer-events:none}',
    '.d-orb .ring{position:absolute;inset:3px;transform:rotate(-90deg)}',
    '.d-orb .ring circle{fill:none;stroke-width:3.5;stroke-linecap:round}',
    '.d-orb .ring .track{stroke:rgba(255,255,255,.12)}',
    '.d-orb .ring .arc{stroke:#f2a93b;transition:stroke-dashoffset .6s linear,stroke .4s}',
    '.d-orb.break .ring .arc{stroke:#57b8a2}',
    '.d-orb.running{box-shadow:inset 0 1px 0 rgba(255,255,255,.09),0 18px 44px rgba(0,0,0,.5),0 0 34px rgba(242,169,59,.35)}',
    '.d-orb .face img{width:42px;height:42px;border-radius:50%;object-fit:cover;border:2px solid #f2a93b}',
    '.d-orb .face .t{position:absolute;left:50%;bottom:5px;transform:translateX(-50%);',
    ' background:rgba(10,16,22,.82);border:1px solid rgba(242,169,59,.45);color:#ffc978;',
    ' border-radius:99px;padding:1px 7px;font-size:10.5px;font-weight:800;font-variant-numeric:tabular-nums}',
    '.d-orb.paused .face img{opacity:.6} .d-orb.paused .face .t{color:rgba(242,246,248,.6);border-color:rgba(255,255,255,.2)}',
    '.d-orb .panel{position:absolute;inset:0;padding:15px 17px 16px;display:flex;flex-direction:column;',
    ' opacity:0;transform:translateX(26px) scale(.94);pointer-events:none;',
    ' transition:opacity .3s ease .08s,transform .5s cubic-bezier(.22,1.35,.36,1) .05s}',
    '.d-orb.open .panel{opacity:1;transform:none;pointer-events:auto}',
    '.d-orb .p-top{display:flex;align-items:center;gap:8px}',
    '.d-orb .p-top img{width:26px;height:26px;border-radius:50%;object-fit:cover;border:2px solid #f2a93b}',
    '.d-orb .p-top b{font-size:12.5px;font-weight:800}',
    '.d-orb .p-streak{margin-left:auto;background:rgba(255,255,255,.09);border:1px solid rgba(255,255,255,.14);',
    ' color:#ffb25e;border-radius:99px;padding:4px 10px;font-size:11px;font-weight:800}',
    '.d-orb .p-x{width:26px;height:26px;border-radius:50%;display:grid;place-items:center;',
    ' background:rgba(255,255,255,.07);color:rgba(242,246,248,.65);font-size:11px}',
    '.d-orb .p-x:hover{background:rgba(255,255,255,.15);color:#fff}',
    '.d-orb .p-mid{margin:auto 0;text-align:center}',
    '.d-orb .p-state{display:inline-flex;align-items:center;gap:6px;background:rgba(242,169,59,.15);',
    ' border:1px solid rgba(242,169,59,.35);color:#ffc978;border-radius:99px;padding:3px 11px;',
    ' font-size:10.5px;font-weight:800;letter-spacing:.08em;text-transform:uppercase}',
    '.d-orb .p-state i{width:6px;height:6px;border-radius:50%;background:#f2a93b}',
    '.d-orb.running .p-state i{animation:orbpulse 1.6s ease-in-out infinite}',
    '.d-orb.break .p-state{background:rgba(87,184,162,.14);border-color:rgba(87,184,162,.4);color:#7fd8c3}',
    '.d-orb.break .p-state i{background:#57b8a2}',
    '@keyframes orbpulse{0%,100%{opacity:1;transform:scale(1)}50%{opacity:.45;transform:scale(.75)}}',
    '.d-orb .p-clock{font-size:52px;font-weight:800;line-height:1.05;letter-spacing:-.03em;',
    ' font-variant-numeric:tabular-nums;margin-top:4px;transition:opacity .4s}',
    '.d-orb.running .p-clock{text-shadow:0 0 34px rgba(242,169,59,.35)}',
    '.d-orb.paused .p-clock{opacity:.55}',
    '.d-orb .p-task{color:rgba(242,246,248,.72);font-size:12.5px;font-weight:700;margin-top:2px;',
    ' white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.d-orb .p-prog{height:6px;border-radius:99px;background:rgba(255,255,255,.09);overflow:hidden}',
    '.d-orb .p-prog i{display:block;height:100%;width:0;border-radius:99px;',
    ' background:linear-gradient(90deg,#57b8a2,#f2a93b);transition:width .6s linear}',
    '.d-orb.break .p-prog i{background:#57b8a2}',
    '.d-orb .p-row{display:flex;align-items:center;justify-content:center;gap:11px;margin-top:13px}',
    '.d-orb .p-toggle{background:linear-gradient(180deg,#f8c05c,#f2a93b);color:#241a02;font-weight:800;',
    ' font-size:13px;letter-spacing:.13em;padding:9px 34px;border-radius:12px;',
    ' box-shadow:0 5px 0 rgba(146,90,10,.55),0 14px 28px rgba(242,169,59,.25)}',
    '.d-orb .p-toggle:active{transform:translateY(3px);box-shadow:0 2px 0 rgba(146,90,10,.55)}',
    '.d-orb .p-ghost{width:34px;height:34px;border-radius:50%;display:grid;place-items:center;',
    ' background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.14);color:rgba(242,246,248,.78)}',
    '.d-orb .p-ghost:hover{background:rgba(255,255,255,.15);color:#fff}',
    '@media (prefers-reduced-motion:reduce){.d-orb,.d-orb .face,.d-orb .panel{transition:none}',
    ' .d-orb .p-state i{animation:none}}',
    '.d-syncbar{display:flex;align-items:center;gap:14px;margin:0 0 16px;padding:15px 17px;',
    ' border-radius:19px;border:1px solid rgba(242,169,59,.45);',
    ' background:linear-gradient(165deg,rgba(242,169,59,.14),rgba(87,184,162,.08));',
    ' box-shadow:inset 0 1px 0 rgba(255,255,255,.07),0 16px 36px rgba(0,0,0,.28)}',
    '.d-syncbar .ico{width:42px;height:42px;flex:none;border-radius:50%;display:grid;place-items:center;',
    ' background:rgba(242,169,59,.18);font-size:19px}',
    '.d-syncbar .txt{flex:1;min-width:230px}',
    '.d-syncbar .txt b{font-size:14.5px;display:block}',
    '.d-syncbar .txt span{color:var(--muted);font-size:12.5px;font-weight:600;line-height:1.55}',
    '.d-syncbar .row{display:flex;gap:8px;flex:1.2;min-width:300px}',
    '.d-syncbar input{flex:1;min-width:0;border:1px solid var(--line);border-radius:13px;',
    ' background:rgba(0,0,0,.26);color:var(--ink);font:inherit;font-weight:700;',
    ' padding:11px 14px;outline:none;transition:border-color .18s,box-shadow .18s}',
    '.d-syncbar input:focus{border-color:rgba(242,169,59,.75);box-shadow:0 0 0 3px rgba(242,169,59,.16)}',
    '.d-syncbar input::placeholder{color:var(--faint)}',
    '.d-syncbar .go{flex:none;padding:11px 20px;border-radius:13px;font-weight:800;font-size:13.5px;',
    ' background:linear-gradient(180deg,#f8c05c,var(--amber));color:var(--amber-ink);',
    ' box-shadow:0 8px 20px rgba(242,169,59,.3)}',
    '.d-syncbar .go:hover{filter:brightness(1.05)}',
    '.d-topbtn.needkey{background:rgba(242,169,59,.16);color:var(--amber);',
    ' box-shadow:inset 0 0 0 1px rgba(242,169,59,.5)}',
    '.d-popup .sync-status{color:var(--muted);font-size:12.5px;font-weight:700;margin-top:13px;line-height:1.6}',
    '.d-popup .sync-row{display:flex;gap:8px;margin-top:14px}',
    '.d-popup .sync-row button{flex:1;padding:11px 8px;border-radius:12px;font-weight:800;font-size:13px;',
    ' background:rgba(255,255,255,.07);color:var(--muted);transition:background .18s,color .18s}',
    '.d-popup .sync-row button:hover{background:rgba(255,255,255,.13);color:var(--ink)}',
    '.d-popup .sync-row .save{flex:1.4;background:linear-gradient(180deg,#f8c05c,var(--amber));',
    ' color:var(--amber-ink);box-shadow:0 8px 20px rgba(242,169,59,.3)}',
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
  ].join('\n');

  /* ── pieces ── */
  function taskRow(t, active) {
    var subs = (t.subs || []).length
      ? '<span class="sub">' + (t.subs.filter(function (s) { return s.done; }).length) +
        '/' + t.subs.length + ' steps</span>' : '';
    return '<div class="d-task' + (t.done ? ' done' : '') + (active ? ' active' : '') + '">' +
      '<button class="tick" data-tick="' + t.id + '" aria-label="Toggle done">' + (t.done ? '✓' : '') + '</button>' +
      '<span class="t">' + esc(t.title) + (t.tag && t.tag !== 'General'
        ? ' <span class="sub">· ' + esc(t.tag) + '</span>' : '') + '</span>' + subs +
      (t.done ? '' : '<button class="play" data-play="' + t.id + '" title="Start focus">▶</button>') +
      '</div>';
  }
  function weekStrip() {
    var today = todayKey(), dow = new Date(today + 'T12:00').getDay();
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
    var open = todayTasks().filter(function (t) { return !t.done; });
    var txt = open.length
      ? 'البطه مرتّبة يومك: <bdi>' + esc(open[0].title) + '</bdi> الأول' +
        (open[1] ? '، وبعده <bdi>' + esc(open[1].title) + '</bdi>' : '')
      : 'مفيش تاسكات مفتوحة النهاردة — ضيف واحدة ونبدأ';
    return '<div class="d-greet" dir="rtl"><b>' + title + '</b><span class="sep"></span>' +
      '<span class="txt">' + txt + '</span><span class="ready">الخطة جاهزة</span></div>';
  }
  function timeline() {
    var today = todayKey(), segs = '';
    S().sessions.filter(function (s) { return s.date === today && s.start; }).forEach(function (s) {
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
    var cs = S().items.courses;
    if (!cs.length) return '<div class="d-empty">No courses yet — add one on the phone or Courses page</div>';
    return cs.slice(0, 4).map(function (c) { var p = coursePct(c);
      return '<div class="d-course"><div class="row"><span class="nm">' + esc(c.title) +
        '</span><span class="pct">' + p.pct + '%</span></div>' +
        '<div class="bar"><i style="width:' + p.pct + '%"></i></div></div>'; }).join('');
  }

  /* ── pages ── */
  function pageFocus() {
    var live = S().live, tasks = todayTasks();
    var open = tasks.filter(function (t) { return !t.done; });
    var activeId = live ? live.taskId : (open[0] && open[0].id);
    var clock = mode === 'focus' ? (live ? liveLeft() : sessionMin() * 60) : breakLeft;
    var total = mode === 'focus' ? (live ? live.totalMs / 1000 : sessionMin() * 60) : breakTotal;
    var running = mode === 'focus' ? !!(live && !live.paused) : breakRunning;
    var studied = Math.floor(studiedSecsOn(todayKey()) / 60), goal = goalMin();
    var sessionsToday = S().sessions.filter(function (s) { return s.date === todayKey(); }).length;
    var estFinish = '';
    if (open.length) { var mins = open.length * sessionMin();
      var end = new Date(Date.now() + mins * 60000);
      estFinish = '<div class="d-est">Estimated finish <b>' + pad(end.getHours()) + ':' +
        pad(end.getMinutes()) + '</b></div>'; }
    var chips = [15, 25, 35, 50].map(function (m) {
      return '<button data-dur="' + m + '" class="' + (sessionMin() === m ? 'on' : '') + '">' + m + 'm</button>';
    }).join('');
    return greeting() + '<div class="d-focus">' +
      '<div class="d-card"><h2>Tasks<button class="d-plus" data-add-task title="Add task">+</button></h2>' +
        (tasks.length ? tasks.map(function (t) { return taskRow(t, t.id === activeId); }).join('')
          : '<div class="d-empty">No tasks today yet</div>') +
        weekStrip() + estFinish + '</div>' +
      '<div class="d-hero"><div class="prog" style="width:' +
        (total ? Math.min(100, (total - clock) / total * 100) : 0) + '%"></div>' +
        '<div class="d-modes">' +
          ['focus', 'short', 'long'].map(function (m) {
            return '<button data-mode="' + m + '" class="' + (mode === m ? 'on' : '') + '">' +
              (m === 'focus' ? 'Focus' : m === 'short' ? 'Short break' : 'Long break') + '</button>';
          }).join('') + '</div>' +
        '<div class="d-clock" id="dClock">' + fmtClock(clock) + '</div>' +
        '<p class="d-now">' + (mode === 'focus'
          ? (live ? 'Time to focus — <b>' + esc(live.title) + '</b>'
                  : open[0] ? 'Time to focus — <b>' + esc(open[0].title) + '</b>' : 'Time to focus')
          : mode === 'short' ? 'Short break — breathe, water, look away'
                             : 'Long break — you earned it') + '</p>' +
        '<div class="d-startrow"><button class="d-icon" data-reset title="Reset">↺</button>' +
          '<button class="d-start" data-start>' + (running ? 'PAUSE' : 'START') + '</button>' +
          '<button class="d-icon" data-skip title="Skip">⏭</button>' +
          '<button class="d-icon" data-pip title="Mini timer on top of everything">⧉</button></div>' +
        '<div class="d-dots">' + [0, 1, 2, 3].map(function (i) {
            return '<i class="' + (i < Math.min(4, sessionsToday) ? 'done' : '') + '"></i>'; }).join('') +
          '<span>' + sessionsToday + ' sessions today</span></div>' +
        '<div class="d-chips">' + chips +
          '<span class="d-custom"><input id="dCustom" type="number" min="1" max="600" ' +
          'placeholder="Custom" aria-label="Custom minutes"><span>min</span>' +
          '<button data-custom>Set</button></span></div>' +
        timeline() + '</div>' +
      '<div class="d-card"><div class="d-duck"><img src="assets/duck/img-8475a96100.png" alt="">' +
        '<div><div class="ar">' + (studied >= goal ? 'خلصت هدف النهاردة، عاش يا بطل'
          : 'يلا بينا، سيشن واحدة وتقرب من هدفك') + '</div>' +
        '<span class="mood">' + (live && !live.paused ? 'Focused duck'
          : studied >= goal ? 'Goal hit' : 'Sleepy duck') + '</span></div></div>' +
        '<div class="d-goalbar"><i style="width:' + Math.min(100, studied / goal * 100) + '%"></i></div>' +
        '<div class="d-goalmeta"><span>' + fmtMin(studied) + ' of ' + fmtMin(goal) + ' goal</span>' +
        '<span>' + Math.round(studied / goal * 100) + '%</span></div>' +
        coursesMini() + '</div></div>' +
      '<div class="d-keys"><span><b>Space</b> start / pause</span><span><b>1–7</b> pages</span>' +
      '<span><b>S</b> statistics</span></div>';
  }
  function pageTasks() {
    var tasks = todayTasks(), missed = missedTasks();
    var done = tasks.filter(function (t) { return t.done; });
    var open = tasks.filter(function (t) { return !t.done; });
    return '<div class="d-grid2"><div class="d-card"><h2>Today' +
      '<button class="d-plus" data-add-task title="Add task">+</button></h2>' + weekStrip() +
      (open.length ? open.map(function (t, i) { return taskRow(t, i === 0); }).join('')
        : '<div class="d-empty">Nothing open today — clean slate</div>') + '</div>' +
      '<div><div class="d-card"><h2>Missed<span class="right">' + missed.length + '</span></h2>' +
      (missed.length ? missed.slice(0, 8).map(function (t) {
          return '<div class="d-task"><span class="t">' + esc(t.title) +
            ' <span class="sub">· ' + esc(t.date) + '</span></span>' +
            '<button class="play" data-today="' + t.id + '" title="Move to today">↪</button></div>';
        }).join('') : '<div class="d-empty">Nothing missed. البطه مبسوطة</div>') + '</div>' +
      '<div class="d-card" style="margin-top:12px"><h2>Done today<span class="right">' +
      done.length + '</span></h2>' +
      (done.length ? done.map(function (t) { return taskRow(t, false); }).join('')
        : '<div class="d-empty">Nothing finished yet today</div>') + '</div></div></div>';
  }
  function pageCourses() {
    var cs = S().items.courses;
    if (!cs.length) return '<div class="d-card"><div class="d-empty">No courses yet</div></div>';
    return '<div class="d-notes">' + cs.map(function (c) { var p = coursePct(c);
      return '<div class="d-note"><span class="cat">' + esc(c.tag || 'Course') + '</span>' +
        '<h3>' + esc(c.title) + '</h3>' +
        '<div class="d-course" style="margin-top:4px"><div class="row"><span class="nm">' +
        p.done + ' / ' + p.total + ' lessons</span><span class="pct">' + p.pct + '%</span></div>' +
        '<div class="bar"><i style="width:' + p.pct + '%"></i></div>' +
        (p.next ? '<div class="next">Next: ' + esc(p.next) + '</div>' : '<div class="next">Finished 🎉</div>') +
        '</div><div class="meta"><span>' + (c.dailyTrack != null ? 'In Daily rotation' : '') + '</span>' +
        (p.next ? '<button data-course-today="' + c.id + '">+ Add next to today</button>' : '') +
        '</div></div>'; }).join('') + '</div>';
  }
  function pageDrafts() {
    var cats = ['All', 'Study', 'Buy', 'Later', 'Ideas', 'Career'];
    var list = S().drafts.filter(function (d) { return !d.archivedAt; })
      .filter(function (d) { return draftCat === 'All' || d.cat === draftCat; })
      .sort(function (a, b) { return (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || (b.at || 0) - (a.at || 0); });
    return '<div class="d-filters">' + cats.map(function (c) {
        return '<button data-dcat="' + c + '" class="' + (draftCat === c ? 'on' : '') + '">' + c + '</button>';
      }).join('') + '<button data-add-draft style="margin-left:auto">+ New draft</button></div>' +
      (list.length ? '<div class="d-notes">' + list.map(function (d) {
        return '<div class="d-note"><span class="cat">' + esc(d.cat || 'Later') + '</span>' +
          '<h3>' + esc(d.name || d.note || '') + '</h3>' +
          (d.note && d.note !== d.name ? '<p>' + esc(String(d.note).slice(0, 160)) + '</p>' : '') +
          (d.img ? '<img src="' + d.img + '" alt="" style="width:100%;border-radius:12px;margin-top:10px">' : '') +
          '<div class="meta"><span>' + (d.at ? new Date(d.at).toLocaleDateString() : '') + '</span>' +
          (d.link ? '<a href="' + esc(d.link) + '" target="_blank" rel="noopener" style="color:var(--pond2)">Open link</a>' : '') +
          '<button data-pin="' + d.id + '" class="' + (d.pinned ? 'on' : '') + '">' +
          (d.pinned ? '★ Pinned' : '☆ Pin') + '</button></div></div>'; }).join('') + '</div>'
        : '<div class="d-card"><div class="d-empty">Nothing here yet</div></div>');
  }
  function pageApps() {
    var cols = [['needs', 'Needs you'], ['waiting', 'Awaiting'], ['rejected', 'Rejected']];
    return '<div class="d-grid3">' + cols.map(function (col) {
      var list = S().items.apps.filter(function (a) { return appStatus(a) === col[0]; });
      return '<div class="d-card"><h2>' + col[1] + '<span class="right">' + list.length + '</span></h2>' +
        (list.length ? list.map(function (a) {
          return '<div class="d-job"><h3>' + esc(a.title || '') + '</h3>' +
            (a.sub ? '<p>' + esc(a.sub) + '</p>' : '') +
            '<span class="chip">' + esc(a.status || 'Applied') + '</span>' +
            (a.followUpDate ? '<span class="chip">Follow up ' + esc(a.followUpDate) + '</span>' : '') +
            '</div>'; }).join('')
          : '<div class="d-empty">Empty</div>') + '</div>'; }).join('') + '</div>';
  }
  function pageDaily() {
    var today = todayKey(), studied = Math.floor(studiedSecsOn(today) / 60);
    var piles = { Due: 0, Weak: 0, Learning: 0, Mastered: 0 };
    S().items.daily.forEach(function (d) { var sr = d.sr || {};
      if (!sr.due || sr.due <= today) piles.Due++;
      else if ((sr.ease || 2.5) < 2) piles.Weak++;
      else if ((sr.interval || 0) >= 21) piles.Mastered++;
      else if (sr.reps) piles.Learning++; });
    var rot = S().items.courses.filter(function (c) { return c.dailyTrack != null; });
    var rotTasks = S().tasks.filter(function (t) { return t.date === today && t.src === 'daily-rotation'; });
    return '<div class="d-grid3">' +
      '<div class="d-card"><div class="d-duck"><img src="assets/duck/img-8475a96100.png" alt="">' +
        '<div><div class="ar">' + (studied >= goalMin() ? 'يوم كامل، البطه فخورة بيك'
          : studied > 0 ? 'بدأت، كمّل على نفس النفس' : 'لسه ما بدأناش النهاردة') + '</div>' +
        '<span class="mood">' + fmtMin(studied) + ' today</span></div></div></div>' +
      '<div class="d-card"><h2>Recall<span class="right">' + S().items.daily.length + ' notes</span></h2>' +
        '<div class="d-piles">' + Object.keys(piles).map(function (k) {
          return '<div class="d-pile"><b>' + piles[k] + '</b><span>' + k + '</span></div>'; }).join('') +
        '</div></div>' +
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
    S().sessions.forEach(function (s) { byDay[s.date] = (byDay[s.date] || 0) + (Number(s.secs) || 0); });
    if (S().live) byDay[todayKey()] = (byDay[todayKey()] || 0) + liveElapsed();
    var days = Object.keys(byDay).filter(function (k) { return byDay[k] > 0; });
    var totalSecs = days.reduce(function (a, k) { return a + byDay[k]; }, 0);
    var vals = [], labels = [], whens = [];
    if (statsRange === 'week') {
      for (var i = 6; i >= 0; i--) { var k = addDays(todayKey(), -i);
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
      for (var j = 29; j >= 0; j--) { var kk = addDays(todayKey(), -j);
        vals.push(Math.round((byDay[kk] || 0) / 60));
        labels.push(j % 5 === 0 || j === 0 ? String(+kk.slice(8)) : ''); whens.push(kk); }
    }
    var max = Math.max.apply(null, vals.concat([1]));
    var heat = '';
    for (var h = 83; h >= 0; h--) { var hk = addDays(todayKey(), -h);
      var mins = (byDay[hk] || 0) / 60;
      var lvl = mins === 0 ? '' : mins < 30 ? 'l1' : mins < 90 ? 'l2' : 'l3';
      heat += '<i class="' + lvl + '" title="' + hk + ' · ' + fmtMin(mins) + '"></i>'; }
    return '<div class="d-stats">' +
      '<div class="d-stat"><b>' + days.length + ' days</b><span>days you showed up</span></div>' +
      '<div class="d-stat"><b>' + (totalSecs / 3600).toFixed(1) + ' h</b><span>total focus hours</span></div>' +
      '<div class="d-stat"><b>' + streak() + ' days</b><span>current streak</span></div>' +
      '<div class="d-stat"><b>' + (days.length ? fmtMin(totalSecs / 60 / days.length) : '0m') +
      '</b><span>average per active day</span></div></div>' +
      '<div class="d-card" style="margin-top:14px"><h2>Focus per day' +
      '<span class="d-seg">' + ['week', 'month', 'year'].map(function (r) {
        return '<button data-range="' + r + '" class="' + (statsRange === r ? 'on' : '') + '">' +
          r[0].toUpperCase() + r.slice(1) + '</button>'; }).join('') + '</span></h2>' +
      '<div class="d-chart">' + vals.map(function (v, i) {
        var today = i === vals.length - 1 && statsRange !== 'year';
        return '<div class="d-bar' + (v === 0 ? ' zero' : '') + (today ? ' today' : '') + '">' +
          '<div class="d-tip">' + (v === 0 ? 'No focus' : fmtMin(v)) + '<span>' + whens[i] +
          (today ? ' · today' : '') + '</span></div>' +
          '<i style="height:' + Math.max(2, v / max * 82) + '%"></i><small>' + labels[i] + '</small></div>';
      }).join('') + '</div></div>' +
      '<div class="d-card" style="margin-top:14px"><h2>Last 12 weeks</h2>' +
      '<div class="d-heat">' + heat + '</div></div>';
  }

  var PAGES = [['focus', 'Focus'], ['tasks', 'Tasks'], ['apps', 'Applications'],
    ['courses', 'Courses'], ['drafts', 'Drafts'], ['daily', 'Daily'], ['stats', 'Statistics']];
  var RENDER = { focus: pageFocus, tasks: pageTasks, apps: pageApps, courses: pageCourses,
    drafts: pageDrafts, daily: pageDaily, stats: pageStats };

  function render() {
    if (!root) return;
    var live = S().live;
    var clock = mode === 'focus' ? (live ? liveLeft() : sessionMin() * 60) : breakLeft;
    var running = mode === 'focus' ? !!(live && !live.paused) : breakRunning;
    root.classList.toggle('focusing', running);
    document.title = fmtClock(clock) + " · Where I'm At";
    root.innerHTML =
      '<header class="d-top"><div class="d-brand"><img src="assets/duck/img-8475a96100.png" alt="">' +
      '<div><b>Where I\'m At</b><span>' + (syncKey()
        ? 'desktop · synced with your phone' : 'desktop · لسه مش مربوط بالموبايل') +
      '</span></div></div>' +
      '<span class="d-pill timer' + (running ? ' running' : '') + '">⏱ ' + fmtClock(clock) + '</span>' +
      '<span class="d-pill streak">🔥 ' + streak() + '-day streak · ' +
      (Number(S().freezes) || 0) + ' freezes</span>' +
      '<button class="d-topbtn" data-notify>🔔 ' +
      (('Notification' in window && Notification.permission === 'granted')
        ? 'Notifications on' : 'Notifications') + '</button>' +
      '<button class="d-topbtn' + (syncKey() ? '' : ' needkey') + '" data-sync>' +
      (syncKey() ? '↻ Sync' : '🔑 حط مفتاح السينك') + '</button></header>' +
      '<nav class="d-nav">' + PAGES.map(function (p) {
        return '<button data-page="' + p[0] + '" class="' + (page === p[0] ? 'on' : '') + '">' +
          p[1] + '</button>'; }).join('') + '</nav>' +
      '<main class="d-main">' + syncBanner() +
      '<section class="d-page">' + RENDER[page]() + '</section></main>' +
      '<div class="d-overlay" id="dOverlay"><div class="d-popup" role="dialog" aria-label="Add task">' +
      '<div class="pop-head"><span class="pop-ico">+</span>' +
      '<div><h3 id="dPopTitle">New task</h3><div class="pop-sub" id="dPopSub">One clear next step.</div></div>' +
      '<button class="pop-x" data-pop-close title="Close">✕</button></div>' +
      '<input type="text" id="dPopInput" placeholder="What are we doing?">' +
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
      '<textarea id="dPopNote" rows="1" placeholder="Note (optional)"></textarea>' +
      '<div class="actions"><span class="hint"><kbd>Enter</kbd> to add · <kbd>Esc</kbd> to close</span>' +
      '<button class="cancel" data-pop-close>Cancel</button>' +
      '<button class="save" id="dPopSave">Add task</button></div></div></div>' +
      '<div class="d-overlay" id="dSyncOverlay"><div class="d-popup" role="dialog" aria-label="Sync key">' +
      '<div class="pop-head"><span class="pop-ico">🔑</span>' +
      '<div><h3>Sync key</h3><div class="pop-sub">نفس المفتاح اللي على الموبايل، وخليه سرّي.</div></div>' +
      '<button class="pop-x" data-sync-close title="Close">✕</button></div>' +
      '<input type="text" id="dSyncInput" dir="ltr" placeholder="Paste your sync key here" value="' +
      esc(syncKey()) + '">' +
      '<div class="sync-row"><button data-sync-copy>Copy key</button>' +
      '<button class="save" data-sync-save>Save key & sync now</button>' +
      '<button data-sync-new>Create a new key</button></div>' +
      '<p class="sync-status">' + esc(B().syncStatus ? B().syncStatus() : '') + '</p>' +
      '</div></div>' +
      '<div class="d-toast"></div>';
    bind(); drawOrb();
  }

  var popKind = 'task', popTrack = 'Study', popEst = 2;
  function paintEst() { var el = root.querySelector('#dEstNote'); if (!el) return;
    var m = popEst * sessionMin();
    el.innerHTML = '≈ <b>' + (m >= 60 ? Math.floor(m / 60) + 'h' + (m % 60 ? ' ' + (m % 60) + 'm' : '') : m + 'm') +
      '</b> of focus'; }
  function openPop(kind) { popKind = kind;
    var ov = root.querySelector('#dOverlay'); if (!ov) return;
    root.querySelector('#dPopTitle').textContent = kind === 'draft' ? 'New draft' : 'New task';
    root.querySelector('#dPopSub').textContent =
      kind === 'draft' ? 'Keep it for later.' : 'One clear next step.';
    root.querySelector('#dPopSave').textContent = kind === 'draft' ? 'Save draft' : 'Add task';
    root.querySelector('#dPopInput').placeholder =
      kind === 'draft' ? 'Save it for later…' : 'What are we doing?';
    root.querySelector('#dPopGrid').style.display = kind === 'draft' ? 'none' : '';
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
    if (popKind === 'draft') {
      S().drafts.unshift(stamp({ id: uid('d'), name: title.slice(0, 80),
        note: note || title, cat: draftCat === 'All' ? 'Later' : draftCat,
        at: Date.now(), src: null, link: '', pinned: false, archivedAt: null }));
    } else {
      S().tasks.push(stamp({ id: uid('t'), title: title, tag: popTrack, date: todayKey(),
        notes: note, done: false, doneDate: null, subs: [], prio: 'medium',
        est: popEst * sessionMin(),
        kind: '', link: '', time: '', remind: '', repeat: 'never',
        trackCourseId: '', trackItemId: '', created: Date.now() }));
    }
    save(); render();
  }

  function bind() {
    root.querySelectorAll('[data-page]').forEach(function (b) {
      b.onclick = function () { page = b.dataset.page; render(); window.scrollTo(0, 0); }; });
    root.querySelectorAll('[data-tick]').forEach(function (b) { b.onclick = function () {
      var t = S().tasks.filter(function (x) { return x.id === b.dataset.tick; })[0];
      if (!t) return;
      t.done = !t.done; t.doneDate = t.done ? todayKey() : null;
      t.doneAt = t.done ? Date.now() : null; stamp(t); save(); render(); }; });
    root.querySelectorAll('[data-play]').forEach(function (b) { b.onclick = function () {
      var t = S().tasks.filter(function (x) { return x.id === b.dataset.play; })[0];
      page = 'focus'; startFocus(t, sessionMin()); }; });
    root.querySelectorAll('[data-today]').forEach(function (b) { b.onclick = function () {
      var t = S().tasks.filter(function (x) { return x.id === b.dataset.today; })[0];
      if (t) { t.date = todayKey(); stamp(t); save(); render(); } }; });
    root.querySelectorAll('[data-add-task]').forEach(function (b) {
      b.onclick = function () { openPop('task'); }; });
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
      if (d) { d.pinned = !d.pinned; stamp(d); save(); render(); } }; });
    root.querySelectorAll('[data-course-today]').forEach(function (b) { b.onclick = function () {
      var c = S().items.courses.filter(function (x) { return x.id === b.dataset.courseToday; })[0];
      if (!c) return; var p = coursePct(c); if (!p.next) return;
      S().tasks.push(stamp({ id: uid('t'), title: c.title + ' — ' + p.next, tag: c.title,
        date: todayKey(), notes: '', done: false, doneDate: null, subs: [], prio: 'medium',
        est: 25, kind: '', link: '', time: '', remind: '', repeat: 'never',
        trackCourseId: c.id, trackItemId: (p.nextItem && p.nextItem.id) || '',
        created: Date.now() }));
      save(); page = 'tasks'; render(); toast('اتضافت لمهام النهاردة'); }; });
    root.querySelectorAll('[data-range]').forEach(function (b) {
      b.onclick = function () { statsRange = b.dataset.range; render(); }; });
    root.querySelectorAll('[data-mode]').forEach(function (b) { b.onclick = function () {
      if (b.dataset.mode === 'focus') { mode = 'focus'; breakRunning = false; render(); }
      else setBreak(b.dataset.mode); }; });
    root.querySelectorAll('[data-dur]').forEach(function (b) { b.onclick = function () {
      S().settings.sessionMin = +b.dataset.dur; stamp(S().settings); save(); render(); }; });
    var customBtn = root.querySelector('[data-custom]');
    if (customBtn) customBtn.onclick = function () {
      var v = Math.round(+root.querySelector('#dCustom').value);
      if (!v || v < 1 || v > 600) { root.querySelector('#dCustom').focus(); return; }
      S().settings.sessionMin = v; save(); render(); };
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
    var barSave = root.querySelector('[data-sync-save-bar]');
    if (barSave) barSave.onclick = function () {
      saveSyncKey(root.querySelector('#dSyncBarInput')); };
    var barInput = root.querySelector('#dSyncBarInput');
    if (barInput) barInput.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') saveSyncKey(barInput); });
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
      if (!B().createSyncKey) { toast('اعمل المفتاح من الموبايل وحطه هنا'); return; }
      toast('بنعمل مفتاح جديد…');
      B().createSyncKey().then(function () { return B().syncNow(); })
        .then(function (res) { render();
          toast(res && res.ok ? 'اتعمل مفتاح جديد واتزامن ✓ — انسخه من Sync وحطه على الموبايل'
            : 'المفتاح اتعمل واتحفظ، بس أول سينك فشل — جرّب تاني'); })
        .catch(function () { toast('النت مش واصل للسينك دلوقتي'); }); };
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
  function resetTimer() {
    if (mode === 'focus') { if (S().live) endFocus(false); else render(); }
    else setBreak(mode); }
  function skipTimer() {
    if (mode === 'focus') { if (S().live) endFocus(false); setBreak('short'); }
    else { mode = 'focus'; breakRunning = false; render(); } }
  function toggleStart() {
    if (mode !== 'focus') { breakRunning = !breakRunning; render(); return; }
    if (!S().live) {
      var open = todayTasks().filter(function (t) { return !t.done; });
      startFocus(open[0] || null, sessionMin());
      if ('Notification' in window && Notification.permission === 'default') enableNotify();
    } else pauseResume();
  }
  function enableNotify() {
    if (!('Notification' in window)) { toast('المتصفح ده مش بيدعم إشعارات اللاب'); return; }
    if (Notification.permission === 'default') {
      Notification.requestPermission().then(function () { render(); });
    } else render();
  }
  var pipWin = null, pipTimer = null;
  /* mini timer window: same slate/amber identity as the desktop,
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
        '<div class="row"><button class="ghost" id="pReset" title="Reset">↺</button>' +
          '<button class="toggle" id="pToggle">START</button>' +
          '<button class="ghost" id="pSkip" title="Skip">⏭</button></div></div>';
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

  /* floating orb: circle on the side of the screen that unfolds
     into the mini timer panel and folds back. It lives outside
     root so render() never resets its motion. */
  var orb = null, orbOpen = false;
  function orbState() {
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
    return { left: left, total: total, running: running, state: state, task: task,
      paused: mode === 'focus' && !!(live && live.paused) };
  }
  function drawOrb() {
    if (!orb) return;
    var s = orbState();
    var pct = s.total ? Math.min(1, Math.max(0, (s.total - s.left) / s.total)) : 0;
    orb.classList.toggle('open', orbOpen);
    orb.classList.toggle('running', s.running);
    orb.classList.toggle('break', mode !== 'focus');
    orb.classList.toggle('paused', s.paused);
    orb.querySelector('.face .t').textContent = fmtClock(s.left);
    orb.querySelector('.ring .arc').style.strokeDashoffset =
      String(188.5 * (1 - pct));
    orb.querySelector('.p-clock').textContent = fmtClock(s.left);
    orb.querySelector('.p-state span').textContent = s.state;
    orb.querySelector('.p-task').textContent = s.task;
    orb.querySelector('.p-streak').textContent = '🔥 ' + streak();
    orb.querySelector('.p-toggle').textContent = s.running ? 'PAUSE' : 'START';
    orb.querySelector('.p-prog i').style.width = (pct * 100) + '%';
  }
  function buildOrb() {
    if (orb) return;
    orb = document.createElement('div');
    orb.className = 'd-orb';
    orb.innerHTML =
      '<button class="face" title="Timer — click to unfold" aria-label="Open mini timer">' +
        '<svg class="ring" viewBox="0 0 68 68">' +
          '<circle class="track" cx="34" cy="34" r="30"></circle>' +
          '<circle class="arc" cx="34" cy="34" r="30" stroke-dasharray="188.5" ' +
            'stroke-dashoffset="188.5"></circle></svg>' +
        '<img src="assets/duck/img-8475a96100.png" alt="">' +
        '<span class="t">--:--</span></button>' +
      '<div class="panel">' +
        '<div class="p-top"><img src="assets/duck/img-8475a96100.png" alt="">' +
          '<b>Where I\'m At</b><span class="p-streak"></span>' +
          '<button class="p-x" title="Fold back" aria-label="Close mini timer">✕</button></div>' +
        '<div class="p-mid"><span class="p-state"><i></i><span></span></span>' +
          '<div class="p-clock">--:--</div><div class="p-task"></div></div>' +
        '<div class="p-prog"><i></i></div>' +
        '<div class="p-row"><button class="p-ghost p-reset" title="Reset">↺</button>' +
          '<button class="p-toggle">START</button>' +
          '<button class="p-ghost p-skip" title="Skip">⏭</button>' +
          '<button class="p-ghost p-pip" title="Mini window on top of everything">⧉</button></div>' +
      '</div>';
    document.body.appendChild(orb);
    orb.querySelector('.face').onclick = function () { orbOpen = true; drawOrb(); };
    orb.querySelector('.p-x').onclick = function () { orbOpen = false; drawOrb(); };
    orb.querySelector('.p-toggle').onclick = function () { toggleStart(); drawOrb(); };
    orb.querySelector('.p-reset').onclick = function () { resetTimer(); drawOrb(); };
    orb.querySelector('.p-skip').onclick = function () { skipTimer(); drawOrb(); };
    orb.querySelector('.p-pip').onclick = function () { openPip(); };
    drawOrb();
  }

  function tick() {
    if (!root) return;
    if (mode === 'focus' && S().live && !S().live.paused) {
      var left = liveLeft();
      if (left === 300 && S().live.totalMs > 300000 && !notified5) {
        notified5 = true;
        laptopNotify('فاضل خمس دقايق', 'التايمر قرب يخلص، كمّل يا صاحبي'); }
      if (left <= 0) { endFocus(true); return; }
      var c = root.querySelector('#dClock'); if (c) c.textContent = fmtClock(left);
      var pill = root.querySelector('.d-pill.timer');
      if (pill) pill.textContent = '⏱ ' + fmtClock(left);
      document.title = fmtClock(left) + " · Where I'm At";
      drawOrb();
    } else if (mode !== 'focus' && breakRunning) {
      breakLeft--;
      if (breakLeft <= 0) { breakRunning = false; mode = 'focus';
        laptopNotify('البريك خلص', 'يلا نكمل يا صاحبي'); render(); return; }
      var c2 = root.querySelector('#dClock'); if (c2) c2.textContent = fmtClock(breakLeft);
      drawOrb();
    }
  }

  document.addEventListener('keydown', function (e) {
    if (!root) return;
    if (e.key === 'Escape') { closePop(); closeSyncPop(); if (orbOpen) { orbOpen = false; drawOrb(); } return; }
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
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
    render(); buildOrb();
    tickTimer = setInterval(tick, 1000);
    /* pull the phone's latest state on open and whenever the tab
       regains focus; save() pushes our changes back the same way */
    try { B().syncNow(); } catch (e) {}
    setTimeout(render, 2000);
  }
  function deactivate() {
    if (!root) return;
    clearInterval(tickTimer); root.remove(); root = null;
    if (orb) { orb.remove(); orb = null; orbOpen = false; }
    var style = document.getElementById('wiaDesktopCss');
    if (style) style.remove();
    document.documentElement.classList.remove('wia-desktop');
    if (B()) B().renderAll();
  }
  function check() { if (MQ.matches) activate(); else deactivate(); }
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && root && B()) { B().syncNow(); setTimeout(render, 1800); } });
  if (MQ.addEventListener) MQ.addEventListener('change', check);
  /* backend boots on DOMContentLoaded; wait for it */
  var tries = 0;
  (function wait() {
    if (B()) { check(); return; }
    if (++tries < 100) setTimeout(wait, 100);
  })();
})();
