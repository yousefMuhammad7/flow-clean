/* ════════════════════════════════════════════════════════════════
   Where I'm At — backend under the approved preview UI.
   The preview markup/CSS/organisation is the app. This layer owns
   the real data (same storage keys as before, so nothing is lost),
   renders his actual tasks/courses/drafts/daily/applications into
   the preview's own markup, persists every action, and bridges
   the native plugins (focus live notification, bubble overlay,
   widget, health, notifications, backup, sync).
   ════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  /* ── storage keys: identical to the previous app ── */
  var FLOW_KEY = 'wia.v3.flow';
  var PREFS_KEY = 'wia.v3.prefs';

  /* ── one-time full wipe (v2.3.55): Yousef asked to delete ALL data
     and start as a new user. Runs once, before the store loads, and
     removes every wia.* key — store, prefs, sync key (so cloud sync
     cannot pull the old data back), health cache, legacy store.
     The marker survives, so importing his backup afterwards is safe
     and never re-wiped. The Documents auto-backup file is NOT touched
     (and auto-backup is paused for wipe day) so he can import from it. */
  var WIPE_MARKER = 'wia.wiped.2.3.55';
  var wipedNow = false;
  function wipeAllData(manual) {
    try {
      var dead = [];
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k && k.indexOf('wia.') === 0 && k !== WIPE_MARKER) dead.push(k);
      }
      dead.forEach(function (k) { localStorage.removeItem(k); });
      localStorage.setItem(WIPE_MARKER, String(Date.now()));
    } catch (_) {}
    /* a wipe he asked for also clears the native mirror, or the
       restore below would resurrect everything he just deleted.
       The boot-time wipe (marker missing after an update cleared
       WebView storage) must NOT touch the mirror — that mirror is
       exactly what brings his data back. */
    if (manual) guard('wipeMirror', function () {
      var P = capPlugin('Preferences');
      if (P && P.remove) {
        P.remove({ key: 'wia.mirror.flow' }).catch(function () {});
        P.remove({ key: 'wia.mirror.prefs' }).catch(function () {});
        P.remove({ key: 'wia.mirror.key' }).catch(function () {});
        P.remove({ key: 'wia.mirror.at' }).catch(function () {});
      }
    });
  }
  try {
    if (!localStorage.getItem(WIPE_MARKER)) { wipeAllData(); wipedNow = true; }
  } catch (_) {}
  /* segmented progress bar under Today's tasks: one segment per task,
     done = dark green, next = light green, rest empty (preview approved
     by Yousef 2026-12-19). Exposed for the inline UI scripts too. */
  window.paintSegBar = function (done, total) {
    var bar = document.getElementById('todayBar');
    if (!bar) return;
    bar.classList.add('segbar');
    var html = '';
    for (var i = 0; i < total; i++)
      html += '<i class="' + (i < done ? 'done' : i === done ? 'next' : '') + '"></i>';
    if (bar.innerHTML !== html) bar.innerHTML = html;
  };
  var SYNC_API = 'https://where-im-at-push.yousefmuhammad217.workers.dev';

  function $(s, c) { return (c || document).querySelector(s); }
  function $$(s, c) { return Array.prototype.slice.call((c || document).querySelectorAll(s)); }
  function esc(t) {
    return String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function uid(p) { return (p || 'x') + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
  function now() { return Date.now(); }
  function logErr(where, e) {
    try {
      var errs = JSON.parse(localStorage.getItem('wia.v3.errs') || '[]');
      errs.push({ at: now(), where: where, msg: String(e && e.message || e) });
      localStorage.setItem('wia.v3.errs', JSON.stringify(errs.slice(-30)));
    } catch (_) {}
  }
  function guard(name, fn) { try { return fn(); } catch (e) { logErr(name, e); } }

  /* ── dates: two separate days, his words 2026-12-21: «التاسكات
     حاجة واليوم حاجة كوقت» and the natural day is midnight to
     midnight. So the TASK day still rolls at 06:00, when he goes
     to sleep («أنا بنام 6 الصبح فينزلي وقتها عشان أصحى ألاقيها»):
     the new day's tasks drop at 06:00 while he sleeps, ready when
     he wakes in the afternoon, and task dates / Daily due dates /
     rotation keep that boundary (todayKey). But the DAY COUNTER —
     studied today, the daily goal, streak, statistics — runs on
     the natural calendar day, 00:00 to 00:00 (calendarTodayKey),
     so it resets at midnight, never at 06:00.
     settings.dayStartHour can still override the task hour. ── */
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function dayKeyOf(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function dayStartHour() {
    var raw = (store.settings || {}).dayStartHour;
    if (raw == null || raw === '') return 6;
    var h = Number(raw);
    return isNaN(h) ? 6 : Math.max(0, Math.min(23, Math.floor(h)));
  }
  function todayKey() {
    var d = new Date();
    if (d.getHours() < dayStartHour()) d.setDate(d.getDate() - 1);
    return dayKeyOf(d);
  }
  /* natural calendar today, midnight to midnight: the day counter */
  function calendarTodayKey() { return dayKeyOf(new Date()); }
  /* Logical (06:00-rollover) day of an arbitrary moment. Comparing
     dayKeyOf(le.at) === todayKey() silently failed for every session
     ending between midnight and 06:00 — his main studying hours —
     so no come-back ping was ever armed after midnight. */
  function logicalDayKeyOf(d) {
    var x = new Date(d.getTime());
    if (x.getHours() < dayStartHour()) x.setDate(x.getDate() - 1);
    return dayKeyOf(x);
  }
  function addDays(key, n) {
    var p = key.split('-'); var d = new Date(+p[0], +p[1] - 1, +p[2] + n);
    return dayKeyOf(d);
  }
  var DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function fmtDay(key) {
    var p = key.split('-'); var d = new Date(+p[0], +p[1] - 1, +p[2]);
    return DOW[d.getDay()] + ' ' + d.getDate() + ' ' + MON[d.getMonth()];
  }
  function fmtMin(m) {
    m = Math.max(0, Math.round(m));
    if (m < 60) return m + 'm';
    var h = Math.floor(m / 60), r = m % 60;
    return h + 'h' + (r ? ' ' + r + 'm' : '');
  }


  /* ── one-sentence task entry ──
     "CCNA بكرة 9" / "مذاكرة الجمعة ٩ ونص بالليل" / "Book tomorrow 21:30"
     understands the date and time in the sentence, strips them from the
     title, and leaves lesson numbers alone ("CCNA video 21" stays a title:
     a bare hour only counts next to a date word, الساعة, or at/@). */
  function parseTaskSentence(input, baseNow) {
    var raw = String(input || '').trim();
    if (!raw) return { title: '', date: '', time: '', est: 0, matched: false, label: '' };
    var s = raw.replace(/[٠-٩]/g, function (c) { return String(c.charCodeAt(0) - 0x660); })
               .replace(/[۰-۹]/g, function (c) { return String(c.charCodeAt(0) - 0x6f0); });
    var low = s.toLowerCase();
    var nowD = baseNow ? new Date(baseNow) : new Date();
    var baseKey = baseNow ? dayKeyOf(nowD) : todayKey();
    var spans = [], date = '', time = '', est = 0, explicitDate = false;
    function take(re, fn) {
      var m = low.match(re);
      if (!m) return null;
      spans.push([m.index, m.index + m[0].length]);
      if (fn) fn(m);
      return m;
    }
    function setTime(h, min, period) {
      h = +h; min = +min || 0;
      if (period) {
        if (/am|صباح|الصبح|فجر/.test(period)) { if (h === 12) h = 0; }
        else if (/pm|مساء|بالليل|ليلا|ليلاً|المغرب|العشا/.test(period)) { if (h < 12) h += 12; else if (h === 12 && /بالليل|ليلا|ليلاً/.test(period)) h = 0; }
        else if (/العصر/.test(period)) { if (h >= 1 && h <= 7) h += 12; }
        else if (/الضهر|الظهر/.test(period)) { if (h >= 1 && h <= 5) h += 12; }
      } else if (h >= 1 && h <= 11) h += 12; /* his day runs into the night: bare 9 = 21:00 */
      if (h > 23 || min > 59) return false;
      time = pad(h) + ':' + pad(min);
      return true;
    }
    /* relative: بعد ساعة / بعد ٣ ساعات / بعد نص ساعة / in 2 hours */
    var rel = take(/(?:^|[\s،,])((?:بعد|in)\s+(?:(\d+)\s*)?(نص\s*ساعة|ربع\s*ساعة|ساعتين|ساعة|ساعات|دقيقة|دقايق|دقائق|minutes?|mins?|hours?|hrs?))(?=$|[\s،,.])/i, function (m) {
      var n = m[2] ? +m[2] : 1, unit = m[3], mins;
      if (/نص/.test(unit)) mins = 30;
      else if (/ربع/.test(unit)) mins = 15;
      else if (/ساعتين/.test(unit)) mins = 120;
      else if (/ساعة|ساعات|hour|hr/.test(unit)) mins = n * 60;
      else mins = n;
      var at = new Date(nowD.getTime() + mins * 60000);
      date = dayKeyOf(at); explicitDate = true;
      time = pad(at.getHours()) + ':' + pad(at.getMinutes());
    });
    if (!rel) {
      /* explicit numeric dates */
      take(/(?:^|[\s،,])((\d{4})-(\d{1,2})-(\d{1,2}))(?=$|[\s،,.])/, function (m) {
        date = m[2] + '-' + pad(+m[3]) + '-' + pad(+m[4]); explicitDate = true;
      }) || take(/(?:^|[\s،,])((\d{1,2})[\/.\-](\d{1,2})(?:[\/.\-](\d{2,4}))?)(?=$|[\s،,.])/, function (m) {
        var y = m[4] ? (+m[4] < 100 ? 2000 + +m[4] : +m[4]) : nowD.getFullYear();
        var key = y + '-' + pad(+m[3]) + '-' + pad(+m[2]);
        if (!m[4] && key < baseKey) key = (y + 1) + '-' + pad(+m[3]) + '-' + pad(+m[2]);
        date = key; explicitDate = true;
      });
      /* month names, both orders */
      if (!date) {
        var months = { 'يناير':1,'فبراير':2,'مارس':3,'أبريل':4,'ابريل':4,'مايو':5,'يونيو':6,'يوليو':7,'أغسطس':8,'اغسطس':8,'سبتمبر':9,'أكتوبر':10,'اكتوبر':10,'نوفمبر':11,'ديسمبر':12,
          jan:1,feb:2,mar:3,apr:4,may:5,jun:6,jul:7,aug:8,sep:9,sept:9,oct:10,nov:11,dec:12,
          january:1,february:2,march:3,april:4,june:6,july:7,august:8,september:9,october:10,november:11,december:12 };
        var mNames = Object.keys(months).join('|');
        take(new RegExp('(?:^|[\\s،,])((\\d{1,2})\\s+(' + mNames + ')(?:\\s+(\\d{4}))?)(?=$|[\\s،,.])', 'i'), function (m) {
          var y = m[4] ? +m[4] : nowD.getFullYear();
          var key = y + '-' + pad(months[m[3]]) + '-' + pad(+m[2]);
          if (!m[4] && key < baseKey) key = (y + 1) + '-' + pad(months[m[3]]) + '-' + pad(+m[2]);
          date = key; explicitDate = true;
        }) || take(new RegExp('(?:^|[\\s،,])((' + mNames + ')\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?)(?=$|[\\s،,.])', 'i'), function (m) {
          var y = m[4] ? +m[4] : nowD.getFullYear();
          var key = y + '-' + pad(months[m[2]]) + '-' + pad(+m[3]);
          if (!m[4] && key < baseKey) key = (y + 1) + '-' + pad(months[m[2]]) + '-' + pad(+m[3]);
          date = key; explicitDate = true;
        });
      }
      /* day words */
      if (!date) {
        if (take(/(?:^|[\s،,])((?:بعد\s+بكرة|بعد\s+بكره|بعد\s+غد|day\s+after\s+tomorrow))(?=$|[\s،,.])/i)) { date = addDays(baseKey, 2); explicitDate = true; }
        else if (take(/(?:^|[\s،,])((?:بكرة|بكره|غداً|غدا|tomorrow))(?=$|[\s،,.])/i)) { date = addDays(baseKey, 1); explicitDate = true; }
        else if (take(/(?:^|[\s،,])((?:الليلة|الليله|tonight))(?=$|[\s،,.])/i)) { date = baseKey; explicitDate = true; if (!time) time = '21:00'; }
        else if (take(/(?:^|[\s،,])((?:النهاردة|النهارده|اليوم|today))(?=$|[\s،,.])/i)) { date = baseKey; explicitDate = true; }
      }
      /* weekdays */
      if (!date) {
        var days = { 'الأحد':0,'الاحد':0,'الاتنين':1,'الاثنين':1,'الثلاثاء':2,'التلات':2,'الأربعاء':3,'الاربعاء':3,'الأربع':3,'الاربع':3,'الخميس':4,'الجمعة':5,'الجمعه':5,'السبت':6,
          sunday:0,sun:0,monday:1,mon:1,tuesday:2,tue:2,tues:2,wednesday:3,wed:3,thursday:4,thu:4,thur:4,thurs:4,friday:5,fri:5,saturday:6,sat:6 };
        var dNames = Object.keys(days).join('|');
        take(new RegExp('(?:^|[\\s،,])((?:يوم\\s+)?(' + dNames + ')(\\s+(?:الجاية|الجاي|القادمة|القادم|next))?)(?=$|[\\s،,.])', 'i'), function (m) {
          var cur = new Date(+baseKey.slice(0,4), +baseKey.slice(5,7) - 1, +baseKey.slice(8,10)).getDay();
          var diff = (days[m[2]] - cur + 7) % 7;
          if (m[3] && diff === 0) diff = 7;
          date = addDays(baseKey, diff); explicitDate = true;
        }) || take(new RegExp('(?:^|[\\s،,])((?:next\\s+)(' + dNames + '))(?=$|[\\s،,.])', 'i'), function (m) {
          var cur = new Date(+baseKey.slice(0,4), +baseKey.slice(5,7) - 1, +baseKey.slice(8,10)).getDay();
          var diff = (days[m[2]] - cur + 7) % 7;
          if (diff === 0) diff = 7;
          date = addDays(baseKey, diff); explicitDate = true;
        });
      }
      /* duration: لمدة 45 دقيقة / for 1h */
      take(/(?:^|[\s،,])((?:لمدة|for)\s+(\d+)\s*(دقيقة|دقايق|دقائق|ساعة|ساعات|m|min|mins|minutes?|h|hours?|hrs?))(?=$|[\s،,.])/i, function (m) {
        est = /ساعة|ساعات|^h|hour|hr/.test(m[3]) ? +m[2] * 60 : +m[2];
      });
      /* clock times */
      if (!time) {
        var period = '(صباحاً|صباحا|الصبح|مساءً|مساء|بالليل|ليلاً|ليلا|العصر|الضهر|الظهر|المغرب|العشا|الفجر|am|pm)';
        var frac = '(ونص|ونصف|وربع|إلا\\s*ربع|الا\\s*ربع|إلا\\s*خمسة|الا\\s*خمسة)';
        function fracMin(f) { return !f ? 0 : /نص/.test(f) ? 30 : /إلا|الا/.test(f) ? (/خمسة/.test(f) ? -5 : -15) : 15; }
        var got = take(new RegExp('(?:^|[\\s،,])((?:الساعة|الساعه|at|@)\\s*(\\d{1,2})(?:[:.](\\d{2}))?\\s*' + frac + '?\\s*' + period + '?)(?=$|[\\s،,.])', 'i'), function (m) {
          var fm = fracMin(m[4]);
          setTime(+m[2] + (fm < 0 ? -1 : 0), fm < 0 ? 60 + fm : (m[3] ? +m[3] : fm), m[5]);
        });
        if (!got) got = take(new RegExp('(?:^|[\\s،,])((\\d{1,2})[:.](\\d{2})\\s*' + period + '?)(?=$|[\\s،,.])', 'i'), function (m) {
          setTime(m[2], m[3], m[4]);
        });
        if (!got) got = take(new RegExp('(?:^|[\\s،,])((\\d{1,2})\\s*' + frac + '?\\s*' + period + ')(?=$|[\\s،,.])', 'i'), function (m) {
          var fm = fracMin(m[3]);
          setTime(+m[2] + (fm < 0 ? -1 : 0), fm < 0 ? 60 + fm : fm, m[4]);
        });
        /* bare hour only when a date word anchored the sentence;
           search the sentence with already-claimed parts blanked out,
           so "بكرة 9 لمدة 45 دقيقة" still finds the 9 */
        if (!got && date) {
          var masked = low.split('');
          spans.forEach(function (sp) { for (var i = sp[0]; i < sp[1]; i++) masked[i] = ' '; });
          masked = masked.join('');
          var bm = masked.match(/(?:^|[\s،,])((\d{1,2})(?:\s*(ونص|ونصف|وربع|إلا\s*ربع|الا\s*ربع))?)\s*$/) ||
                   masked.match(/^((\d{1,2})(?:\s*(ونص|ونصف|وربع|إلا\s*ربع|الا\s*ربع))?)(?=[\s،,])/);
          if (bm && +bm[2] >= 1 && +bm[2] <= 12) {
            spans.push([bm.index, bm.index + bm[0].length]);
            var bfm = fracMin(bm[3]);
            setTime(+bm[2] + (bfm < 0 ? -1 : 0), bfm < 0 ? 60 + bfm : bfm, '');
          }
        }
        /* named parts of his day, anchored by a date or في */
        if (!time && date) {
          take(/(?:^|[\s،,])((?:في\s+)?(الفجر|الضهر|الظهر|العصر|المغرب|العشا|نص\s+الليل))(?=$|[\s،,.])/i, function (m) {
            time = { 'الفجر':'05:00','الضهر':'12:00','الظهر':'12:00','العصر':'16:00','المغرب':'18:30','العشا':'20:00' }[m[2]] || '00:00';
          });
        }
      }
    }
    /* a bare clock time with no date: today if still ahead, else tomorrow */
    if (time && !date) {
      var p = time.split(':');
      var at = new Date(nowD.getFullYear(), nowD.getMonth(), nowD.getDate(), +p[0], +p[1]);
      date = dayKeyOf(at.getTime() > nowD.getTime() ? at : new Date(at.getTime() + 86400000));
    }
    var title = s;
    spans.sort(function (a, b) { return b[0] - a[0]; }).forEach(function (sp) {
      title = title.slice(0, sp[0]) + ' ' + title.slice(sp[1]);
    });
    title = title.replace(/\s+/g, ' ').replace(/^[\s،,.:;\-–—]+|[\s،,.:;\-–—]+$/g, '').trim();
    var matched = !!(date || time || est);
    if (!title) title = raw;
    var label = '';
    if (matched && date) {
      var dayLabel = date === baseKey ? 'النهاردة' : date === addDays(baseKey, 1) ? 'بكرة'
        : date === addDays(baseKey, 2) ? 'بعد بكرة' : fmtDay(date);
      label = dayLabel;
      if (time) {
        var tp = time.split(':'), th = +tp[0];
        var h12 = th % 12 === 0 ? 12 : th % 12;
        label += ' · ' + h12 + ':' + tp[1] + ' ' + (th < 6 ? 'الفجر' : th < 12 ? 'الصبح' : th < 15 ? 'الضهر' : th < 18 ? 'العصر' : th < 20 ? 'المغرب' : 'بالليل');
      }
      if (est) label += ' · ' + fmtMin(est);
    }
    return { title: title, date: date, time: time, est: est, matched: matched, label: label };
  }

  /* ── store ── */
  function emptyStore() {
    return {
      tasks: [], sessions: [], drafts: [],
      items: { apps: [], courses: [], daily: [], drafts: [] },
      settings: { theme: 'dark', focusTheme: 'duck', goalMin: 45, sessionMin: 45, dayGoalMin: 120, shortBreakMin: 5, longBreakMin: 15, dayStartHour: 6 },
      setU: {}, del: {}, sdel: {}, ddel: {}, adel: {}, cdel: {}, dydel: {}, courseAlias: {},
      live: null, liveU: 0, liveEnded: {},
      break: null, breakU: 0, breakPinged: '', draftCatDel: {},
      freezes: 0, frozen: [], frzAwarded: 0, frzU: 0, frzRun: 0, frzRunDay: '', frzSettled: '', frzLog: [],
      goalDay: '', goalAt: 0, goalMins: 0, goalBy: '',
      lastEnd: null,
      distractions: [], qualityRatings: [], phoneReports: [], weeklyReviews: {},
      achievements: { earned: {} }, milestones: { seen: {} }, serverBackups: []
    };
  }
  function normalize(s) {
    var base = emptyStore();
    if (!s || typeof s !== 'object') return base;
    Object.keys(base).forEach(function (k) { if (s[k] !== undefined) base[k] = s[k]; });
    Object.keys(s).forEach(function (k) { if (base[k] === undefined) base[k] = s[k]; });
    if (!base.items || typeof base.items !== 'object') base.items = { apps: [], courses: [], daily: [], drafts: [] };
    ['apps', 'courses', 'daily', 'drafts'].forEach(function (k) { if (!Array.isArray(base.items[k])) base.items[k] = []; });
    ['tasks', 'sessions', 'drafts'].forEach(function (k) { if (!Array.isArray(base[k])) base[k] = []; });
    if (!base.settings || typeof base.settings !== 'object') base.settings = {};
    if (!base.courseAlias || typeof base.courseAlias !== 'object') base.courseAlias = {};
    /* one-time: move his day boundary from midnight to 06:00, when
       he sleeps, so new tasks drop then and he wakes to them. The
       setU stamp makes the 06:00 boundary win sync over a device
       still on the old build; after this flag his setting is his. */
    if (!base.dayStart6V1) {
      base.settings.dayStartHour = 6;
      base.dayStart6V1 = 1;
      base.setU = base.setU || {};
      base.setU.dayStartHour = Math.max(Number(base.setU.dayStartHour) || 0, 1);
    }
    if (!Array.isArray(base.frozen)) base.frozen = base.frozen ? [todayKey()] : [];
    base.items.courses.forEach(function (c) {
      if (!c || typeof c !== 'object') return;
      if (!c.link && /^https?:\/\//.test(String(c.sub || ''))) c.link = c.sub;
      if (Array.isArray(c.items)) c.items = c.items.map(function (i) {
        if (typeof i === 'string') return { title: i, done: false, notes: [] };
        if (i && typeof i === 'object' && !String(i.title || '').trim()) {
          var t = String(i.name || i.t || i.text || '').trim();
          if (t) i.title = t;
        }
        return i;
      });
    });
    [base.tasks, base.sessions, base.drafts, base.items.apps,
     base.items.courses, base.items.daily].forEach(function (list) {
      (list || []).forEach(function (x) {
        if (x && typeof x === 'object' && !x.id) x.id = uid('x');
      });
    });
    guard('dedupeCourses', function () { dedupeCourses(base); });
    /* repair course tasks already saved as "Course — undefined":
       rebuild from the linked lesson, else the course's next lesson */
    base.tasks.forEach(function (t) {
      if (!t || typeof t.title !== 'string' || t.title.indexOf('undefined') < 0) return;
      var clean = t.title.replace(/\s*[\u2014\u2013-]\s*(undefined|null)\s*$/, '')
        .replace(/\bundefined\b/g, '').replace(/\s+/g, ' ').trim();
      var course = base.items.courses.filter(function (c) {
        return c && (c.id === t.trackCourseId || c.title === t.tag || c.title === clean);
      })[0];
      var item = null;
      if (course) {
        var items = (course.items || []).filter(function (i) { return itemTitle(i); });
        item = items.filter(function (i) { return i && i.id === t.trackItemId; })[0] ||
          items[nextLessonIdx(items)] || items[0] || null;
      }
      var lt = item ? itemTitle(item) : '';
      t.title = clean + (lt && clean.indexOf(lt) < 0 ? ' \u2014 ' + lt : '');
    });
    return base;
  }
  var store = emptyStore();
  var storeSource = 'empty';
  guard('loadStore', function () {
    var raw = localStorage.getItem(FLOW_KEY);
    if (raw) { store = normalize(JSON.parse(raw)); storeSource = 'flow'; return; }
    var legacy = localStorage.getItem('wia.v1');
    if (legacy) {
      var old = JSON.parse(legacy);
      store = normalize(old && old.store ? old.store : old);
      storeSource = 'legacy';
      localStorage.setItem(FLOW_KEY, JSON.stringify(store));
    }
  });
  var prefs = {};
  guard('loadPrefs', function () { prefs = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}') || {}; });
  /* Prefs that travel through the Cloudflare sync doc (phone ⇄
     laptop): identity, theme, reminder settings and what the
     assistant has learned. Device-only prefs (bubble side, backup
     stamps, permission asks) stay on their device. */
  var SYNC_PREF_KEYS = ['name', 'role', 'line', 'pvTheme', 'haptics',
    'smartHeadsUp', 'smartNotif', 'quietFrom', 'quietTo',
    'dailyReminderAt', 'weeklyAt', 'morningAt', 'energyCheck',
    'assistLearn', 'assistDay', 'assistRejects', 'tomorrowPlan',
    'shieldOn', 'shieldApps', 'shieldAppsU', 'shieldMode', 'shieldBreak', 'myTemplates',
    'timerWatch', 'planTomorrow'];
  function syncPrefsSnapshot() {
    var out = {};
    var keyU = {};
    try { keyU = JSON.parse(localStorage.getItem('wia.v3.prefsKeyU') || '{}') || {}; }
    catch (_) {}
    SYNC_PREF_KEYS.forEach(function (k) {
      if (prefs[k] !== undefined) out[k] = prefs[k];
      /* a deleted pref travels as null with its stamp, or the
         other device hands it straight back */
      else if (keyU[k]) out[k] = null;
    });
    Object.keys(prefs).forEach(function (k) {
      if (k.indexOf('toggle:') === 0) out[k] = prefs[k];
    });
    return out;
  }
  var lastSyncPrefsJson = '';
  /* sync bookkeeping shared by save()/savePrefs()/syncNow():
     syncDirty = local changes not yet posted; storeRev lets the
     desktop repaint when a merge lands new data; lastRemoteSig
     is the fingerprint of the last cloud doc we merged/posted,
     so the fast poll can tell "nothing new" from "course
     progress arrived but the live session did not change". */
  var syncDirty = true, syncDirtyGen = 0, storeRev = 0, lastRemoteSig = '';
  var lastRemoteVer = 0;
  var syncAttempted = false; /* first sync finished (ok or not) */
  /* Hybrid logical clock for every merge stamp: a device whose
     clock runs ahead used to win every merge for as long as it was
     ahead, and an edit made after merging its stamps still lost
     because its own clock stamped it earlier. Stamps now never go
     backwards and always land after any stamp this device has
     seen (observeStamps on merge), so causality beats wall time. */
  var lastStamp = 0;
  function stampNow() {
    var t = Date.now();
    if (t <= lastStamp) t = lastStamp + 1;
    lastStamp = t;
    return t;
  }
  function observeStamps(x, depth) {
    if (!x || typeof x !== 'object' || depth > 6) return;
    var cap = Date.now() + 7 * 864e5;
    Object.keys(x).forEach(function (k) {
      var v = x[k];
      if (typeof v === 'number' && v > lastStamp && v < cap
          && /(^u$|U$|At$|^at$)/.test(k)) lastStamp = v;
      else if (v && typeof v === 'object') observeStamps(v, depth + 1);
    });
  }
  guard('syncPrefsInit', function () {
    lastSyncPrefsJson = JSON.stringify(syncPrefsSnapshot());
  });
  function savePrefs() {
    var changed = false;
    guard('savePrefs', function () {
      localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
      var snapObj = syncPrefsSnapshot();
      var snap = JSON.stringify(snapObj);
      if (snap !== lastSyncPrefsJson) {
        /* stamp each changed pref on its own: one whole-prefs
           timestamp meant changing the theme on a stale laptop
           overwrote shield/toggles changed on the phone */
        var prev = {};
        try { prev = JSON.parse(lastSyncPrefsJson || '{}'); } catch (_) {}
        var keyU = {};
        try { keyU = JSON.parse(localStorage.getItem('wia.v3.prefsKeyU') || '{}') || {}; } catch (_) {}
        Object.keys(snapObj).forEach(function (k) {
          if (JSON.stringify(prev[k]) !== JSON.stringify(snapObj[k])) keyU[k] = stampNow();
        });
        Object.keys(prev).forEach(function (k) {
          if (!(k in snapObj)) keyU[k] = stampNow();
        });
        localStorage.setItem('wia.v3.prefsKeyU', JSON.stringify(keyU));
        lastSyncPrefsJson = snap;
        localStorage.setItem('wia.v3.prefsU', String(lastStamp));
        changed = true;
      }
    });
    mirrorNative();
    if (changed) {
      /* a synced pref (theme/shield/toggle) used to wait for the
         next minute tick or an unrelated save() to travel */
      syncDirty = true; syncDirtyGen++; storeRev++;
      guard('prefsSync', function () { scheduleSyncSoon(); });
    }
  }
  /* ── native mirror: settings and everything he does survive an
     APK update (his word 2026-12-20: «كل APK بينزل بيشيل كل اللي
     عملته»). localStorage lives in WebView storage, which an
     update/reinstall can clear; the Capacitor Preferences store
     is native SharedPreferences and survives. Every save mirrors
     store + prefs + sync key there, and boot restores from it
     when local storage comes up empty or older. */
  var mirrorHash = '';
  var mirrorRestoring = false;
  /* no mirroring until the boot restore check has run, or an
     empty boot overwrites the mirror it is about to restore from */
  var mirrorReady = false;
  function mirrorNative() {
    if (mirrorRestoring || !mirrorReady) return;
    var P = capPlugin('Preferences');
    if (!P || !P.set) return;
    guard('mirror', function () {
      var flow = localStorage.getItem(FLOW_KEY) || '';
      var pr = localStorage.getItem(PREFS_KEY) || '';
      var key = localStorage.getItem('wia.v3.flowkey') || '';
      var sigSrc = flow + '|' + pr + '|' + key;
      var sh = 5381;
      for (var si = 0; si < sigSrc.length; si++)
        sh = (((sh << 5) + sh + sigSrc.charCodeAt(si)) | 0);
      var sig = sigSrc.length + ':' + sh;
      if (sig === mirrorHash) return;
      mirrorHash = sig;
      var at = String(Date.now());
      try { localStorage.setItem('wia.v3.savedAt', at); } catch (_) {}
      /* never overwrite a real mirror with an empty boot store */
      if (flow && flow.length > 200) P.set({ key: 'wia.mirror.flow', value: flow }).catch(function () {});
      if (pr && pr.length > 20) P.set({ key: 'wia.mirror.prefs', value: pr }).catch(function () {});
      var keyU = localStorage.getItem('wia.v3.prefsKeyU') || '';
      if (keyU) P.set({ key: 'wia.mirror.keyU', value: keyU }).catch(function () {});
      if (key) P.set({ key: 'wia.mirror.key', value: key }).catch(function () {});
      P.set({ key: 'wia.mirror.at', value: at }).catch(function () {});
    });
  }
  function restoreFromMirror() {
    var P = capPlugin('Preferences');
    if (!P || !P.get) { mirrorReady = true; return; }
    guard('restoreMirror', function () {
      Promise.all([
        P.get({ key: 'wia.mirror.flow' }), P.get({ key: 'wia.mirror.prefs' }),
        P.get({ key: 'wia.mirror.key' }), P.get({ key: 'wia.mirror.at' }),
        P.get({ key: 'wia.mirror.keyU' })
      ]).then(function (r) {
        var flow = r[0] && r[0].value, pr = r[1] && r[1].value;
        var key = r[2] && r[2].value, at = Number(r[3] && r[3].value) || 0;
        if (!flow && !pr) { mirrorReady = true; mirrorNative(); return; }
        var localFlow = '';
        try { localFlow = localStorage.getItem(FLOW_KEY) || ''; } catch (_) {}
        var localAt = 0;
        try { localAt = Number(localStorage.getItem('wia.v3.savedAt')) || 0; } catch (_) {}
        var localEmpty = !localFlow || localFlow.length < 200;
        var mirrorNewer = at > localAt + 60000 && !!flow;
        if (!localEmpty && !mirrorNewer) { mirrorReady = true; mirrorNative(); return; }
        if (sessionStorage.getItem('wia.mirror.restored')) { mirrorReady = true; return; }
        sessionStorage.setItem('wia.mirror.restored', '1');
        /* this boot loaded an empty store; its pagehide flush must
           not overwrite the mirror (or the restored copy) on the
           way out — that was eating the restore itself */
        mirrorRestoring = true;
        if (flow) localStorage.setItem(FLOW_KEY, flow);
        if (pr) localStorage.setItem(PREFS_KEY, pr);
        if (key) localStorage.setItem('wia.v3.flowkey', key);
        if (r[4] && r[4].value) localStorage.setItem('wia.v3.prefsKeyU', r[4].value);
        localStorage.setItem(WIPE_MARKER, String(Date.now()));
        if (at) localStorage.setItem('wia.v3.savedAt', String(at));
        location.reload();
      }).catch(function () { mirrorReady = true; });
    });
  }
  /* His awake day runs 16:00-05:00 (he wakes mid-afternoon and is up
     through the night), so quiet hours are the asleep stretch
     05:00-16:00. One-time migration off the old 23:00-07:00 default,
     which would have silenced the whole night he asked to keep;
     after this he can still change quiet hours in Settings. */
  function normalizeAwakeQuiet() {
    if (!prefs.awakeQuietV1) {
      /* a fresh device seeding defaults must not stamp them "now"
         and overwrite his real quiet hours on first sync: write
         them unstamped (keyU 0) so any synced value wins */
      if (prefs.quietFrom === undefined) prefs.quietFrom = '05:00';
      if (prefs.quietTo === undefined) prefs.quietTo = '16:00';
      prefs.awakeQuietV1 = true;
      try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch (_) {}
      lastSyncPrefsJson = JSON.stringify(syncPrefsSnapshot());
    }
    var S = window.__settingsState;
    if (S) {
      S.quietFrom = prefs.quietFrom || '05:00';
      S.quietTo = prefs.quietTo || '16:00';
    }
  }
  normalizeAwakeQuiet();

  function apps() { return store.items.apps; }
  function courses() { return store.items.courses; }
  function dailyItems() { return store.items.daily; }
  function drafts() { return store.drafts; }
  function settings() { return store.settings || (store.settings = {}); }
  function goalMin() { return Math.max(15, Number(settings().dayGoalMin) || 120); }
  function sessionMin() { return Math.max(5, Math.min(180, Number(settings().sessionMin) || Number(settings().goalMin) || 45)); }

  var saveTimer = 0, syncTimer = 0, notifTimer = 0;
  function scheduleSyncSoon() {
    clearTimeout(syncTimer);
    syncTimer = setTimeout(function () { guard('sync', syncNow); }, 150);
  }
  function save() {
    /* persist NOW, not in 250ms, and post in 350ms, not 2.6s:
       ticking a lesson then closing/killing the app (or the other
       device posting first) used to lose the tick — his words
       2026-12-21: «تقدم الكورسات مش بيتحفظ ويتزامن». Actions
       are discrete taps, so a synchronous local write is cheap
       insurance; syncNow queues a second pass if one is running. */
    syncDirty = true; syncDirtyGen++; storeRev++;
    flushSave();
    scheduleSyncSoon();
    clearTimeout(notifTimer); notifTimer = setTimeout(function () { guard('notifs', scheduleNotifications); }, 1200);
    guard('widget', writeWidgetSummary);
    guard('bubblePlan', pushBubblePlan);
  }
  var lastWrittenFlow = '', quotaWarned = false;
  function flushSave() {
    if (mirrorRestoring) return;
    clearTimeout(saveTimer);
    try {
      lastWrittenFlow = JSON.stringify(store);
      localStorage.setItem(FLOW_KEY, lastWrittenFlow);
    } catch (e) {
      /* silent save failure (quota full of draft photos) meant
         everything lived in memory until the app closed */
      if (!quotaWarned) {
        quotaWarned = true;
        guard('quotaToast', function () {
          toast('الحفظ المحلي مليان — امسح صور درافتس قديمة أو اعمل باك أب');
        });
      }
    }
    mirrorNative();
  }
  window.addEventListener('storage', function (e) {
    /* a second tab used to hold a stale store in memory and write
       it over the first tab's work on close; merge its writes */
    if (!e || e.key !== FLOW_KEY || !e.newValue
        || e.newValue === lastWrittenFlow || mirrorRestoring) return;
    guard('tabMerge', function () {
      var other = normalize(JSON.parse(e.newValue));
      syncMerge({
        tasks: other.tasks, sessions: other.sessions,
        drafts: other.drafts, apps: other.items.apps,
        courses: other.items.courses, daily: other.items.daily,
        del: other.del, sdel: other.sdel, ddel: other.ddel,
        adel: other.adel, cdel: other.cdel, dydel: other.dydel,
        settings: other.settings, setU: other.setU,
        setDayU: other.setDayU, live: other.live, liveU: other.liveU,
        liveEnded: other.liveEnded, break: other.break,
        breakU: other.breakU, breakPinged: other.breakPinged,
        draftCatDel: other.draftCatDel, freezes: other.freezes,
        frozen: other.frozen, frzAwarded: other.frzAwarded,
        frzU: other.frzU, frzLog: other.frzLog,
        distractions: other.distractions,
        qualityRatings: other.qualityRatings,
        phoneReports: other.phoneReports,
        weeklyReviews: other.weeklyReviews,
        achievements: other.achievements, milestones: other.milestones
      });
      flushSave(); renderAll();
    });
  });
  var lastBaseDoc = null;
  function pagehideSync() {
    flushSave();
    guard('widgetHide', writeWidgetSummary);
    guard('bubbleHide', pushBubblePlan);
    if (!syncDirty) return;
    var key = '';
    try { key = localStorage.getItem('wia.v3.flowkey') || ''; } catch (_) {}
    if (!key) return;
    if (isNative()) { guard('syncHideNative', syncNow); return; }
    if (typeof fetch !== 'function') return;
    try {
      var patch = diffPatch(syncDoc(), lastBaseDoc || {});
      if (patch.empty) return;
      delete patch.empty;
      fetch(SYNC_API + '/sync?k=' + encodeURIComponent(key), {
        method: 'POST', keepalive: true,
        headers: { 'x-wia-key': key, 'content-type': 'application/json' },
        body: JSON.stringify(patch)
      }).catch(function () {});
    } catch (_) {}
  }
  window.addEventListener('pagehide', function(){ pagehideSync(); guard('notifsHide', scheduleNotifications); });
  window.addEventListener('beforeunload', function(){ flushSave(); });
  window.addEventListener('online', function(){ guard('syncOnline', syncNow); });
  window.addEventListener('focus', function(){ guard('syncFocus', function(){ syncNow({ liveCheck: true }); }); });
  window.addEventListener('pageshow', function(){ guard('syncShow', function(){ syncNow({ liveCheck: true }); }); });
  if ('serviceWorker' in navigator && navigator.serviceWorker.addEventListener) {
    navigator.serviceWorker.addEventListener('message', function (e) {
      if (e.data && e.data.type === 'wia-sync')
        guard('syncPush', function(){ syncNow({ liveCheck: true }); });
    });
  }
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) {
      flushSave();
      guard('widgetHidden', writeWidgetSummary);
      guard('bubbleHidden', pushBubblePlan);
      if (syncDirty) guard('syncHide', syncNow);
    }
    else {
      guard('syncVisible', syncNow); /* laptop may have started a session */
      /* the day may have rolled at 06:00 while the app sat in the
         background with its timers throttled — drop the new tasks */
      guard('rotationVisible', ensureRotation);
      guard('renderVisible', renderAll);
      guard('healthVisible', function () { refreshHealth(true); });
    }
  });
  function stamp(x) { x.u = stampNow(); return x; }
  function tomb(map, id) { if (!store[map]) store[map] = {}; store[map][id] = stampNow(); }
  /* Per-part course stamps. One whole-course `u` meant any newer
     edit on a stale device (rename, Daily toggle, playlist pull)
     overwrote lessons finished on the other device, because sync
     picked one whole course by last edit. Progress now carries
     its own stamps and merges lesson by lesson (mergeCourse). */
  function touchLesson(c, item) {
    if (item) item.u = stampNow();
    if (c) stamp(c);
  }
  function touchCourseMeta(c) { if (c) { c.metaU = stampNow(); stamp(c); } }
  function touchCoursePages(c) { if (c) { c.pagesU = stampNow(); stamp(c); } }
  function touchCourseOrder(c) { if (c) { c.orderU = stampNow(); stamp(c); } }
  function stampSetting(k) {
    store.setU = store.setU || {}; store.setU[k] = stampNow();
  }
  function stampSettingDay(k, day) {
    store.setDayU = store.setDayU || {};
    store.setDayU[k] = store.setDayU[k] || {};
    store.setDayU[k][day] = stampNow();
    stampSetting(k);
  }
  /* Deterministic content tie-break: two devices that stamped the
     same millisecond (or a clock-skew clamp landed both on the same
     stamp) must pick the SAME winner without talking, or each keeps
     its own copy and they flip-flop forever. Stable stringify +
     hash compare is that shared coin. */
  function stableJson(x) {
    if (x === null || typeof x !== 'object') return JSON.stringify(x);
    if (Array.isArray(x)) return '[' + x.map(stableJson).join(',') + ']';
    return '{' + Object.keys(x).sort().map(function (k) {
      return JSON.stringify(k) + ':' + stableJson(x[k]);
    }).join(',') + '}';
  }
  function contentHash(x) {
    var str = stableJson(x), h1 = 5381, h2 = 52711;
    for (var i = 0; i < str.length; i++) {
      var ch = str.charCodeAt(i);
      h1 = (((h1 << 5) + h1 + ch) | 0);
      h2 = (((h2 << 5) + h2) ^ ch);
    }
    return (h1 >>> 0).toString(36) + '.' + (h2 >>> 0).toString(36)
      + '.' + str.length;
  }
  /* newer of two stamped copies; equal stamps -> hash winner,
     identical on both devices regardless of argument order */
  function pickNewer(a, b, stampOf) {
    var sa = stampOf(a), sb = stampOf(b);
    if (sb !== sa) return sb > sa ? b : a;
    return contentHash(b) > contentHash(a) ? b : a;
  }
  /* A stamp from the future (skewed clock on the other device)
     would win every merge until real time catches up. Clamp
     received stamps to a small skew allowance; causality via
     observeStamps still orders later local edits after them. */
  function clampStamp(v) {
    v = Number(v) || 0;
    var cap = now() + 5 * 60000;
    return v > cap ? cap : v;
  }
  function clampRemoteStamps(x, depth) {
    if (!x || typeof x !== 'object' || depth > 8) return;
    Object.keys(x).forEach(function (k) {
      var v = x[k];
      if (typeof v === 'number' && v > 0
          && (k === 'u' || /U$/.test(k) || k === 'doneAt'
            || k === 'undoneAt' || k === 'goalAt' || k === 'dailySetAt'))
        x[k] = clampStamp(v);
      else if (v && typeof v === 'object') clampRemoteStamps(v, depth + 1);
    });
    /* tombstone / stamp maps carry bare numbers under arbitrary ids */
    ['del', 'sdel', 'ddel', 'adel', 'cdel', 'dydel', 'liveEnded',
     'setU', 'prefsKeyU', 'itemDel', 'subDel', 'draftCatDel',
     'appGone'].forEach(function (m) {
      var map = x[m];
      if (map && typeof map === 'object')
        Object.keys(map).forEach(function (id) {
          if (typeof map[id] === 'number') map[id] = clampStamp(map[id]);
        });
    });
    if (x.setDayU && typeof x.setDayU === 'object')
      Object.keys(x.setDayU).forEach(function (k) {
        var map = x.setDayU[k] || {};
        Object.keys(map).forEach(function (day) {
          if (typeof map[day] === 'number') map[day] = clampStamp(map[day]);
        });
      });
  }
  /* Wall-clock run stretches of a live session. Elapsed-only math
     (startedAt + elapsed) attributes a pause across midnight to
     the wrong day; runs record when the timer actually ran. */
  function liveRuns(live, endMs) {
    if (!live) return [];
    var startedAt = Number(live.startedAt) || 0;
    var raw = Array.isArray(live.runs) ? live.runs : [];
    var runs = raw.map(function (r) {
      var from = Math.max(startedAt, Number(r && r.from) || 0);
      var to = r && r.to ? Number(r.to) : (endMs || now());
      if (live.paused && live.pausedAt && !r.to)
        to = Math.min(to, Number(live.pausedAt));
      return { from: from, to: Math.max(from, to) };
    }).filter(function (r) { return r.to > r.from; })
      .sort(function (a, b) { return a.from - b.from || a.to - b.to; });
    if (!runs.length && startedAt) {
      /* legacy session without runs: one stretch, pause-aware end */
      var elapsedEnd = (live.paused && live.pausedAt ? live.pausedAt : (endMs || now()));
      var secs = Math.max(0, Math.floor((elapsedEnd - startedAt
        - (Number(live.pausedAccum) || 0)) / 1000));
      if (Number(live.totalMs) > 0)
        secs = Math.min(secs, Math.round(Number(live.totalMs) / 1000));
      if (secs > 0) runs = [{ from: startedAt, to: startedAt + secs * 1000 }];
      return runs;
    }
    /* union: overlaps (merged copies, double resume) count once */
    var out = [];
    runs.forEach(function (r) {
      var last = out[out.length - 1];
      if (last && r.from <= last.to) last.to = Math.max(last.to, r.to);
      else out.push({ from: r.from, to: r.to });
    });
    /* cap total credited wall time at the planned length */
    if (Number(live.totalMs) > 0) {
      var budget = Number(live.totalMs), capped = [];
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
  function openRun(live, at) {
    if (!live) return;
    if (!Array.isArray(live.runs)) live.runs = [];
    var open = live.runs.filter(function (r) { return r && !r.to; })[0];
    if (!open) live.runs.push({ from: at || now(), to: 0 });
  }
  function closeRun(live, at) {
    if (!live || !Array.isArray(live.runs)) return;
    live.runs.forEach(function (r) {
      if (r && !r.to) r.to = Math.max(Number(r.from) || 0, at || now());
    });
  }
  /* keep runs consistent with the paused flag after any adoption
     path (native action, sync merge) flipped it without touching runs */
  function syncRuns(live) {
    if (!live) return;
    if (!Array.isArray(live.runs) || !live.runs.length) {
      /* seed from what we know: started, minus paused stretches we
         cannot place — one stretch ending at the pause/now minus
         accumulated pause is the honest legacy approximation */
      var end = live.paused && live.pausedAt ? live.pausedAt : now();
      var secs = Math.max(0, Math.floor((end - (Number(live.startedAt) || end)
        - (Number(live.pausedAccum) || 0)) / 1000));
      live.runs = secs > 0
        ? [{ from: Math.max(Number(live.startedAt) || 0, end - secs * 1000),
             to: live.paused ? end : 0 }]
        : (live.paused ? [] : [{ from: now(), to: 0 }]);
      return;
    }
    if (live.paused) closeRun(live, live.pausedAt || now());
    else openRun(live, now());
  }

  /* ── derived day state ──
     Studied time belongs to the natural calendar day it actually
     happened in: a session's [start, start+secs) interval is split
     at midnight, so studying 23:30–00:30 counts half on each day
     and the counter resets at 00:00, not 06:00. Old rows stored
     under the 06:00 logical date still land right because their
     start timestamp is real. Manual rows keep the day he picked. */
  function overlapSecs(startMs, endMs, key) {
    var p = key.split('-');
    var dayStart = new Date(+p[0], +p[1] - 1, +p[2]).getTime();
    /* next LOCAL midnight, not +24h: DST days are 23/25 hours */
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
    return overlapSecs(from, Math.min(to, now()), key);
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
  function studiedSecsOn(key) {
    var total = 0;
    store.sessions.forEach(function (s) { total += sessionSecsOn(s, key); });
    if (store.live) {
      liveRuns(store.live).forEach(function (r) {
        total += overlapSecs(r.from, r.to, key);
      });
    }
    return total;
  }
  function studiedMinOn(key) { return Math.floor(studiedSecsOn(key) / 60); }
  /* wake-period studied time for the background assistant only:
     its suggestion/learning day is his wake period (task day),
     even though the counter he sees is the calendar day */
  function studiedLogicalMinOn(key) {
    var total = 0;
    store.sessions.forEach(function (s) { if (s.date === key) total += Number(s.secs) || 0; });
    if (store.live && key === todayKey()) total += liveElapsedSecs();
    return Math.floor(total / 60);
  }
  function dayState(key) {
    var today = calendarTodayKey();
    if (key > today) {
      return store.tasks.some(function (t) { return t.date === key && !t.done; }) ? 'planned' : 'future';
    }
    if (studiedSecsOn(key) > 0) return 'done';
    if ((store.frozen || []).indexOf(key) >= 0) return 'frozen';
    if (key === today) return 'today';
    return 'missed';
  }
  function streak() {
    var today = calendarTodayKey(), n = 0, key = today;
    if (dayState(key) !== 'done' && dayState(key) !== 'frozen') key = addDays(key, -1);
    for (var i = 0; i < 3650; i++) {
      var st = dayState(key);
      if (st === 'done' || st === 'frozen') { n++; key = addDays(key, -1); }
      else break;
    }
    return n;
  }
  function freezesLeft() { return Math.max(0, Number(store.freezes) || 0); }
  function openTasksOn(key) {
    /* an unfinished daily-rotation task rolls into today by
       display, never by rewriting its date: rewriting stamped a
       fresh rotU that could beat a postpone made on the other
       device. It is part of today's parallel three, not Missed. */
    return store.tasks.filter(function (t) {
      if (t.done || t.parked) return false;
      if (t.date === key) return true;
      return key === todayKey() && t.src === 'daily-rotation' &&
        t.date && t.date < key;
    });
  }
  function doneTasksOn(key) {
    return store.tasks.filter(function (t) { return t.done && (t.doneDate === key || (!t.doneDate && t.date === key)); });
  }
  function missedTasks() {
    var today = todayKey();
    return store.tasks.filter(function (t) { return !t.done && !t.parked && t.date && t.date < today && t.src !== 'daily-rotation'; })
      .sort(function (a, b) { return a.date !== b.date ? (a.date < b.date ? -1 : 1) : taskOrder(a, b); });
  }
  function prioRank(t) {
    var r = { high: 0, medium: 1, low: 2 }[t && t.prio];
    return r != null ? r : 1;
  }
  /* automatic order everywhere: importance first, then the clock,
     then the shorter job, then age — he never sorts by hand */
  function taskOrder(a, b) {
    var pa = prioRank(a), pb = prioRank(b);
    if (pa !== pb) return pa - pb;
    var ta = a.time || '99:99', tb = b.time || '99:99';
    if (ta !== tb) return ta < tb ? -1 : 1;
    var ea = Number(a.est) || 25, eb = Number(b.est) || 25;
    if (ea !== eb) return ea - eb;
    return (a.created || 0) - (b.created || 0);
  }
  function nextTask() {
    var open = openTasksOn(todayKey());
    open.sort(taskOrder);
    return open[0] || null;
  }
  /* reminder: t.remind is '' (legacy) | 'none' | 'start' | '15m' | '1h' | 'tonight21'.
     Legacy tasks that only carry a time keep the old behaviour (ping at the time);
     an explicit 'none' silences even a timed task. */
  function effectiveRemind(t) {
    if (!t) return 'none';
    if (t.remind) return t.remind;
    return t.time ? 'start' : 'none';
  }
  function taskDateTime(t, fallbackTime) {
    var key = (t && t.date) || todayKey();
    var p = key.split('-'), hm = ((t && t.time) || fallbackTime || '').split(':');
    if (hm.length < 2) return null;
    return new Date(+p[0], +p[1] - 1, +p[2], +hm[0], +hm[1], 0);
  }
  function reminderAt(t) {
    var mode = effectiveRemind(t);
    if (mode === 'none' || !t || t.done || t.parked) return null;
    if (mode === 'tonight21') {
      var key = t.date || todayKey(), p = key.split('-');
      return new Date(+p[0], +p[1] - 1, +p[2], 21, 0, 0);
    }
    var base = taskDateTime(t, '09:00');
    if (!base) return null;
    var offset = mode === '15m' ? 15 : mode === '1h' ? 60 : 0;
    return new Date(base.getTime() - offset * 60000);
  }
  function followUpsDue() {
    var today = todayKey();
    return apps().filter(function (a) {
      return !appStatusIs(a, 'rejected') && !appStatusIs(a, 'interview') &&
        a.followUpDate && a.followUpDate <= today;
    });
  }
  function weakestNote() {
    var notes = dailyItems().filter(function (d) { return d.sr || d.en; });
    if (!notes.length) notes = dailyItems().slice();
    notes.sort(function (a, b) {
      var ea = a.sr ? Number(a.sr.ease) || 2.5 : 2.5, eb = b.sr ? Number(b.sr.ease) || 2.5 : 2.5;
      if (ea !== eb) return ea - eb;
      return String((a.sr || {}).due || '') < String((b.sr || {}).due || '') ? -1 : 1;
    });
    return notes[0] || null;
  }
  function dueNotes() {
    var today = todayKey();
    return dailyItems().filter(function (d) {
      return !d.sr || !d.sr.due || d.sr.due <= today;
    }).sort(function (a, b) {
      return String((a.sr || {}).due || '') < String((b.sr || {}).due || '') ? -1 : 1;
    });
  }

  /* ── native bridge ── */
  function capPlugin(name) {
    try { return (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins[name]) || null; }
    catch (_) { return null; }
  }
  function isNative() { return !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()); }
  function buzz(style) {
    var h = capPlugin('Haptics');
    if (h && prefs.haptics !== false) guard('haptics', function () { h.impact({ style: style || 'LIGHT' }); });
    else if (navigator.vibrate && prefs.haptics !== false) navigator.vibrate(12);
  }
  var health = null;
  try { health = JSON.parse(localStorage.getItem('wia.health') || 'null'); } catch (_) {}
  var healthRefresh = { inFlight: null, lastAt: 0, retryTimer: 0, retries: 0, retryDay: '' };
  function sleepSyncOn() { return prefs['toggle:Sleep and focus sync'] !== false; }
  /* Which wake-day a sleep belongs to. Yousef wakes around 15:00-16:00,
     so the sleep that ends this afternoon is TODAY's sleep, even though
     most of it happened earlier in the calendar day. After midnight he
     is still in that same wake period until the next afternoon sleep,
     so yesterday-afternoon sleep still counts before 14:00. From 14:00
     on, only a sleep that ended today counts: if Health Connect has not
     landed the new sleep yet, yesterday's must not decide today. */
  function sleepIsCurrent(endMs, atMs) {
    if (!endMs) return false;
    var at = new Date(atMs || now()), end = new Date(endMs);
    var age = at.getTime() - endMs;
    if (age < -15 * 60000 || age > 30 * 3600000) return false;
    if (dayKeyOf(end) === dayKeyOf(at)) return end.getHours() >= 12;
    return at.getHours() < 14 && age < 24 * 3600000 && end.getHours() >= 12;
  }
  function sleepMin() {
    if (!sleepSyncOn() || !health || !health.sleepMin) return null;
    return sleepIsCurrent(Number(health.sleepEnd) || 0, now())
      ? Number(health.sleepMin) : null;
  }
  function healthSig(h) {
    if (!h) return '';
    return [h.sleepMin || 0, h.sleepEnd || 0, h.sleepEfficiency || 0,
      h.deepRemMin || 0, h.energyScore || 0, h.sleepScore || 0, h.steps || 0,
      h.stepsSinceWake || 0, JSON.stringify(h.workouts || []),
      h.bpSys || 0, h.bpDia || 0, h.spo2 || 0, h.spo2Min || 0, h.hrv || 0,
      h.hrvBase || 0, h.respRate || 0, h.distanceM || 0, h.activeKcal || 0,
      h.totalKcal || 0, h.floors || 0, h.vo2max || 0, h.bodyTemp || 0,
      h.weightKg || 0, h.restingHr || 0, h.restingBase || 0, h.avgHr || 0,
      h.maxHr || 0].join('|');
  }
  function scheduleHealthRetry() {
    clearTimeout(healthRefresh.retryTimer);
    if (!isNative() || !sleepSyncOn() || document.hidden) return;
    var d = new Date(), hour = d.getHours();
    /* Wake window: he gets up 15:00-16:00 and Samsung may land the
       sleep in Health Connect a little after he opens the app. Keep
       re-checking quietly for a while instead of deciding the day
       from yesterday's sleep or from nothing. */
    if (sleepMin() !== null) {
      healthRefresh.retries = 0;
      /* Background analysis stays fresh through his waking hours
         (16:00-05:00): re-pull sleep/energy/gym/movement every
         15 minutes while the app is open, so a gym session or a
         sedentary stretch changes the suggestion the same day.
         Nothing raw is ever shown; Samsung Health owns the numbers. */
      var awake = hour >= 16 || hour < 5;
      if (awake) healthRefresh.retryTimer = setTimeout(function () {
        refreshHealth(true);
      }, 15 * 60000);
      return;
    }
    if (hour < 14 || hour >= 21) { healthRefresh.retries = 0; return; }
    var day = dayKeyOf(d);
    if (healthRefresh.retryDay !== day) {
      healthRefresh.retryDay = day; healthRefresh.retries = 0;
    }
    healthRefresh.retryTimer = setTimeout(function () {
      healthRefresh.retries++;
      refreshHealth(true);
    }, 2 * 60000);
  }
  function refreshHealth(force) {
    var p = capPlugin('HealthState');
    if (!p || !sleepSyncOn()) return Promise.resolve(health);
    if (healthRefresh.inFlight) return healthRefresh.inFlight;
    var hour = new Date().getHours();
    var throttle = sleepMin() !== null ? 30 * 60000
      : (hour >= 14 && hour < 21 ? 2 * 60000 : 10 * 60000);
    if (!force && healthRefresh.lastAt && now() - healthRefresh.lastAt < throttle)
      return Promise.resolve(health);
    healthRefresh.lastAt = now();
    var before = healthSig(health) + '|' + sleepMin();
    healthRefresh.inFlight = Promise.race([p.getState(),
      new Promise(function (_, rej) { setTimeout(function(){ rej(new Error('health timeout')); }, 8000); })
    ]).then(function (s) {
      // A granted read replaces the cache wholesale, so a corrected sleep
      // total (or a night that aged out) never leaves a stale number behind.
      if (s && s.available) applyPermState({ 'Health Connect': !!s.granted });
      if (s && s.available && (s.granted || s.sleepMin || s.steps)) {
        health = s; health.at = now();
        try { localStorage.setItem('wia.health', JSON.stringify(health)); } catch (_) {}
      }
      return health;
    }).catch(function () { return health; }).then(function (h) {
      healthRefresh.inFlight = null;
      scheduleHealthRetry();
      if (before !== healthSig(health) + '|' + sleepMin()) {
        suggestCache.at = 0;
        /* the 06:00 tasks were sized before tonight's sleep landed;
           when he wakes and the sleep arrives, resize them to it */
        guard('rotationHealth', ensureRotation);
        guard('healthRender', renderAll);
        guard('healthNotifs', scheduleNotifications);
        guard('healthWidget', writeWidgetSummary);
        guard('healthBubble', pushBubblePlan);
      }
      return h;
    });
    return healthRefresh.inFlight;
  }
  function mood() {
    var studied = studiedMinOn(calendarTodayKey());
    if (studied >= goalMin()) return 'goal';
    var sl = sleepMin();
    var hour = new Date().getHours();
    if (store.live && !store.live.paused) return 'focused';
    if (sl !== null && sl < 300) return 'sleepy';
    if (hour >= 23 || hour < 5) return 'tired';
    if (studied > 0) return 'steady';
    return sl !== null && sl < 390 ? 'sleepy' : 'steady';
  }
  /* Energy score: Samsung's is proprietary and not in Health Connect, so
     the native side computes an equivalent (sleep/activity/resting HR) and
     flags it computed; this mirrors the formula for cached/older data. */
  function energyScore() {
    if (!health || sleepMin() === null) return null;
    if (health.energyScore && sleepMin() !== null)
      return Math.round(Number(health.energyScore));
    var sl = sleepMin(), w = 0, sum = 0;
    if (sl !== null && sl > 0) {
      sum += 0.55 * (sl <= 480 ? sl / 480 : Math.max(0.75, 1 - (sl - 480) / 960)); w += 0.55;
    }
    var d = new Date(), hour = d.getHours() + d.getMinutes() / 60;
    var frac = Math.max(0.12, Math.min(1, (hour - 6) / 14));
    sum += 0.25 * Math.max(0, Math.min(1, (Number(health.steps) || 0) / (8000 * frac))); w += 0.25;
    if (health.restingHr) {
      sum += 0.20 * Math.max(0, Math.min(1, (90 - Number(health.restingHr)) / 40)); w += 0.20;
    }
    return w ? Math.max(1, Math.min(100, Math.round(sum / w * 100))) : null;
  }

  /* ── background body state ──
     Sleep score, energy score, gym load, today's movement and
     yesterday's study are analysed here, in the background only.
     Samsung Health shows him the numbers; this app never does.
     What reaches the duck card is one qualitative line + a plan. */
  function sleepScore() {
    var sl = sleepMin(); if (sl === null) return null;
    if (health && health.sleepScore) return Math.round(Number(health.sleepScore));
    var dur = sl <= 480 ? sl / 480 : Math.max(0.75, 1 - (sl - 480) / 960);
    var eff = health && health.sleepEfficiency != null ? Number(health.sleepEfficiency) : 0.9;
    var deep = health && health.deepRemMin != null
      ? Math.min(1, (Number(health.deepRemMin) / sl) / 0.35) : 0.7;
    return Math.round((0.55 * dur + 0.25 * eff + 0.20 * deep) * 100);
  }
  function gymLoad() {
    var list = (health && health.workouts) || [];
    var t = now(), wake = sleepMin() !== null ? Number(health.sleepEnd) || 0 : 0;
    var out = { recentMins: 0, recentAgoH: null, wakeMins: 0, prevMins: 0, any: false };
    list.forEach(function (w) {
      var end = Number(w.end) || 0, mins = Number(w.mins) || 0;
      if (!end || mins < 15 || end > t + 3600000) return;
      out.any = true;
      var agoH = (t - end) / 3600000;
      if (agoH <= 6) { out.recentMins += mins;
        if (out.recentAgoH === null || agoH < out.recentAgoH) out.recentAgoH = agoH; }
      /* this wake period (after he woke) vs the one before it:
         gym yesterday evening lands in prevMins and still counts
         as recovery load today; gym after waking counts today. */
      if (wake && end >= wake) out.wakeMins += mins;
      else if (agoH <= 40) out.prevMins += mins;
    });
    return out;
  }
  function bodyState() {
    var sl = sleepMin(), ss = sleepScore(), es = energyScore(), gym = gymLoad();
    var wake = sl !== null ? Number(health.sleepEnd) || 0 : 0;
    var awakeH = wake ? Math.max(0, (now() - wake) / 3600000) : null;
    var steps = health ? Number(health.stepsSinceWake != null
      ? health.stepsSinceWake : health.steps) || 0 : null;
    var perHour = (steps !== null && awakeH && awakeH >= 1) ? steps / awakeH : null;
    var sedentary = perHour !== null && awakeH >= 3 && perHour < 250 && gym.wakeMins < 20;
    var active = (perHour !== null && perHour > 700) || (steps !== null && steps > 6000);
    var yStudy = studiedLogicalMinOn(addDays(todayKey(), -1));
    var tStudy = studiedLogicalMinOn(todayKey());
    var heavyYesterday = yStudy >= Math.max(120, goalMin());
    var lightYesterday = yStudy < 30;
    var gymRecent = gym.recentMins >= 30;
    var gymPrevHeavy = gym.prevMins >= 45;
    var recovery = gymPrevHeavy && ((ss !== null && ss < 65) || (es !== null && es < 55));
    /* gym yesterday + sleep that actually paid it back (enough sleep,
       decent deep/REM share, energy up) = next-day boost, his own
       observed pattern: energy score runs higher the day after gym
       when sleep is good. Poor sleep flips it to recovery above. */
    var deepShare = (sl && health && health.deepRemMin != null)
      ? Number(health.deepRemMin) / sl : null;
    var gymBoost = !gymRecent && !recovery && gym.prevMins >= 30 &&
      sl !== null && sl >= 360 &&
      (ss === null || ss >= 68) && (es === null || es >= 65) &&
      (deepShare === null || deepShare >= 0.16);
    /* every other Samsung Health signal, background only: HRV and
       resting HR vs his own baseline, SpO2, respiratory rate, blood
       pressure, temperature, calories already spent. Strain only
       ever lightens the suggestion — never a diagnosis, never shown. */
    var strain = 0, strainWhy = '';
    function strainAdd(w, why) { strain += w; if (!strainWhy) strainWhy = why; }
    if (health) {
      if (health.hrv && health.hrvBase && health.hrv < health.hrvBase * 0.8)
        strainAdd(2, 'hrv');
      if (health.restingHr && health.restingBase &&
          health.restingHr > health.restingBase + 5) strainAdd(2, 'resting');
      if (health.spo2Min && health.spo2Min < 92) strainAdd(2, 'spo2');
      else if (health.spo2 && health.spo2 < 94) strainAdd(1, 'spo2');
      if (health.respRate && health.respRate > 20) strainAdd(1, 'resp');
      if ((health.bpSys && health.bpSys >= 140) ||
          (health.bpDia && health.bpDia >= 90)) strainAdd(2, 'bp');
      if (health.bodyTemp && health.bodyTemp >= 37.8) strainAdd(2, 'temp');
      if (health.activeKcal && health.activeKcal >= 700) strainAdd(1, 'kcal');
      if (health.distanceM && health.distanceM >= 10000) strainAdd(1, 'distance');
    }
    var strained = strain >= 3;
    if (strained) { gymBoost = false; }
    var push = !gymRecent && !recovery && !strained && es !== null && es >= 70 &&
      (ss === null || ss >= 65) && (sedentary || lightYesterday || gymBoost);
    return { sleep: sl, sleepScore: ss, energy: es, gym: gym, awakeH: awakeH,
      strain: strain, strained: strained, strainWhy: strainWhy,
      steps: steps, sedentary: sedentary, active: active,
      yStudy: yStudy, tStudy: tStudy, heavyYesterday: heavyYesterday,
      lightYesterday: lightYesterday, gymRecent: gymRecent,
      gymPrevHeavy: gymPrevHeavy, recovery: recovery, gymBoost: gymBoost,
      deepShare: deepShare, push: push };
  }
  function median(nums) {
    if (!nums.length) return null;
    var a = nums.slice().sort(function (x, y) { return x - y; });
    return a[Math.floor(a.length / 2)];
  }
  /* Smart session suggestion. Readiness (0-100) blends: sleep duration vs
     7.5h, sleep quality (efficiency + deep/REM share when synced), energy
     score, time of day vs his own historical focus hours, and fatigue from
     what he already studied today vs the goal. The minutes anchor on a
     fixed base scaled by readiness, adjusted by the lengths he actually
     completes and rates well, by whether he usually accepts or overrides
     the suggestion, and by the next task's priority/type. The number is
     the analysis only — no manual setting changes it. */
  var suggestCache = { at: 0, key: '', val: null };
  /* Translate the state into a day target in plain words — never a
     score. Progression: two ~2h days in a row with energy to match
     stretches today to 3h; already at 2h today stretches to 3h, and
     3h done on a strong day can reach 4h. Rough/light days cap low
     no matter what yesterday looked like. */
  function progressionTarget() {
    var bs = bodyState(), sl = bs.sleep, es = bs.energy;
    var rough = (sl !== null && sl < 300) || (es !== null && es < 40);
    var light = rough || (sl !== null && sl < 360) || bs.recovery ||
      (es !== null && es < 45);
    if (rough) return 45;
    if (light) return 60;
    var good = bs.gymBoost || bs.push || (es !== null && es >= 70) ||
      (sl !== null && sl >= 420 && (es === null || es >= 60));
    var y2 = studiedLogicalMinOn(addDays(todayKey(), -2));
    var target = goalMin();
    if (good && bs.yStudy >= 100 && y2 >= 100) {
      target = Math.max(target, 180);
      if (bs.gymBoost && es !== null && es >= 85 && bs.yStudy >= 130 && y2 >= 130) target = Math.max(target, 210);
    }
    if (good && bs.tStudy >= 110)
      target = Math.max(target, Math.min(240, bs.tStudy + 60));
    if (good && bs.tStudy >= 170) target = Math.max(target, 240);
    return target;
  }
  function dayPlanLine() {
    var bs = bodyState(), target = suggestedDayMin(), t = bs.tStudy;
    var y2 = studiedLogicalMinOn(addDays(todayKey(), -2));
    var gymBit = bs.gymBoost
      ? 'جيم امبارح ونومك عوّضه، فطاقتك النهاردة في صالحك. ' : '';
    if (target <= 45)
      return gymBit + 'النهاردة ' + fmtArMin(45) + ' كويسة جدًا، وده يكفي.';
    if (target <= 60)
      return gymBit + 'النهاردة ساعة على القد كفاية، ولو خلصت بدري الباقي بونص.';
    if (t >= 170 && target >= 240)
      return gymBit + 'وصلت ' + fmtArMin(t) + '، ولو طاقتك مكملة ' +
        fmtArMin(240) + ' تبقى يوم كبير — من غير ضغط.';
    if (t >= 110 && target > t)
      return gymBit + 'ذاكرت ' + fmtArMin(t) + '، فالنهاردة ' +
        fmtArMin(target) + ' في المتناول على مهلك.';
    if (bs.yStudy >= 100 && y2 >= 100 && target >= 180)
      return gymBit + 'امبارح وقبله حوالين ساعتين، فالنهاردة نجيب ' +
        fmtArMin(target) + ' على مهلنا، سيشن ورا سيشن.';
    if (target >= 105)
      return gymBit + fmtArMin(120) + ' النهاردة حلوين، و' +
        fmtArMin(45) + ' بداية محترمة لو اليوم ضيّق.';
    return gymBit + 'النهاردة ' + fmtArMin(45) + ' كويسة، و' +
      fmtArMin(target) + ' يبقى يوم حلو.';
  }
  function analyzeSuggestion() {
    var sl = sleepMin(), es = energyScore();
    var studied = studiedLogicalMinOn(todayKey()), goal = goalMin();
    var bs = bodyState();
    var key = [sl, es, studied, goal, new Date().getHours(),
      health && health.at, store.sessions.length, bs.gym.recentMins,
      bs.gym.prevMins, bs.sedentary, bs.yStudy, bs.tStudy, bs.gymBoost,
      prefs.assistLearn && prefs.assistLearn.at].join('|');
    if (suggestCache.val && suggestCache.key === key && now() - suggestCache.at < 30000)
      return suggestCache.val;
    var reasons = [], parts = [], weights = 0;
    function add(weight, score, reason) {
      if (score === null || isNaN(score)) return;
      parts.push(weight * Math.max(0, Math.min(1, score))); weights += weight;
      if (reason) reasons.push(reason);
    }
    if (sl !== null) add(35, sl / 450,
      sl < 360 ? 'نومك قليل، فخففت الاقتراح' : sl >= 420 ? 'نومك محترم، فالاقتراح أطول' : 'نومك على القد');
    if (sl !== null && health && health.sleepEfficiency != null) {
      var eff = Number(health.sleepEfficiency);
      var deepShare = health.deepRemMin != null ? Number(health.deepRemMin) / sl : 0;
      add(15, 0.6 * eff + 0.4 * Math.min(1, deepShare / 0.35),
        eff >= 0.9 ? 'جودة نومك حلوة' : eff < 0.8 ? 'نومك كان متقطع شوية' : '');
    }
    if (es !== null) add(25, es / 100,
      es >= 75 ? 'طاقتك عالية النهاردة' : es < 50 ? 'طاقتك واطية، فالاقتراح أخف' : 'طاقتك متوسطة');
    if (bs.sleepScore !== null) add(10, bs.sleepScore / 100,
      bs.sleepScore >= 80 ? 'نومك جاب نتيجة حلوة' : bs.sleepScore < 55 ? 'نومك ما ريّحكش كفاية' : '');
    /* gym: recent session today tires the same day; heavy gym in the
       previous wake period is recovery load today, worse on poor sleep */
    if (bs.gymRecent) add(15, 0.35, 'لسه راجع من الجيم، فالسيشن أخف');
    else if (bs.recovery) add(15, 0.3, 'جيم امبارح لسه مأثر، فالنهاردة استشفاء خفيف');
    else if (bs.gymBoost) add(15, 0.95, 'جيم امبارح ونومك عوّضه، فطاقتك النهاردة في صالحك');
    else if (bs.gymPrevHeavy) add(10, 0.65, 'كان فيه جيم امبارح، فبنوزن اليوم');
    /* movement today: sedentary at home with good energy = room to push;
       already very active = the body has spent enough */
    if (bs.sedentary && es !== null && es >= 65)
      add(10, 0.95, 'قاعد في البيت ومتحركتش كتير وطاقتك حلوة، فالنهاردة نستغلها');
    else if (bs.active) add(10, 0.55, 'اتحركت كتير النهاردة، فبنهدي شوية');
    /* yesterday's study load carries into today */
    if (bs.heavyYesterday) add(10, 0.45, 'امبارح ذاكرت تقيل، فالنهاردة أهدى');
    else if (bs.lightYesterday && es !== null && es >= 65)
      add(10, 0.9, 'امبارح كان خفيف وطاقتك حلوة، فالنهاردة نعوّض');
    /* time of day vs his historical focus hours (last 28 days) */
    var hour = new Date().getHours(), hourScore = null, bestHour = null;
    var byHour = {};
    store.sessions.forEach(function (x) {
      if (!x.start || x.date < addDays(todayKey(), -28)) return;
      var h = new Date(x.start).getHours();
      byHour[h] = (byHour[h] || 0) + (Number(x.secs) || 0);
    });
    var hourKeys = Object.keys(byHour);
    if (hourKeys.length >= 3) {
      var maxH = Math.max.apply(null, hourKeys.map(function (h) { return byHour[h]; }));
      bestHour = +hourKeys.sort(function (a, b) { return byHour[b] - byHour[a]; })[0];
      hourScore = 0.45 + 0.55 * ((byHour[hour] || 0) / maxH);
      add(10, hourScore, hour === bestHour
        ? 'دي من ساعات تركيزك المعتادة'
        : 'أقوى تركيزك عادة حوالين ' + bestHour + ':00');
    } else {
      add(10, hour >= 23 || hour < 5 ? 0.25 : hour >= 21 ? 0.55 : 0.8,
        hour >= 23 || hour < 5 ? 'الوقت متأخر، فالأقصر أنسب' : '');
    }
    add(15, studied >= goal ? 0.35 : 1 - 0.65 * (studied / goal),
      studied >= goal ? 'هدف النهاردة خلص، دي بونص خفيفة'
        : studied > 0 ? 'ذاكرت ' + fmtMin(studied) + ' وفاضل ' + fmtMin(goal - studied) + ' على الهدف' : '');
    /* weekly trend: a falling week gets a gentle push, a rising
       week gets room to breathe — from his own sessions only */
    var mins7 = 0, minsPrev7 = 0;
    for (var ti = 0; ti < 14; ti++) {
      var tm = studiedLogicalMinOn(addDays(todayKey(), -ti));
      if (ti < 7) mins7 += tm; else minsPrev7 += tm;
    }
    if (minsPrev7 >= 60) {
      var trend = mins7 / minsPrev7;
      if (trend < 0.7) add(10, 0.85, 'الأسبوع ده أهدى من اللي فات، فبنعوّض بخطوة ثابتة');
      else if (trend > 1.4) add(10, 0.45, 'أسبوعك طالع بقوة، فبنحافظ على الإيقاع من غير حرق');
    }
    /* distraction rate: many breaks per session lately = shorter,
       cleaner sessions work better for him right now */
    var recentSess = store.sessions.filter(function (x) {
      return x.date >= addDays(todayKey(), -7);
    }).length;
    var recentDistr = (store.distractions || []).filter(function (x) {
      return x.at && x.at >= now() - 7 * 864e5;
    }).length;
    if (recentSess >= 4 && recentDistr / recentSess > 1.5)
      add(10, 0.35, 'التشتيت زاد الفترة دي، فسيشن أقصر وأنضف');
    /* a rotation course untouched for days pulls the suggestion up
       a notch so it comes back into his week */
    var staleRot = courses().some(function (c) {
      if (c.dailyTrack == null || coursePct(c) >= 100) return false;
      var last = 0;
      (c.items || []).forEach(function (i) {
        if (i && i.doneAt) last = Math.max(last, Number(i.doneAt) || 0);
      });
      return last && now() - last > 3 * 864e5;
    });
    if (staleRot) add(8, 0.8, 'في كورس في الدوران واقف بقاله أيام، نرجّعه للصورة');
    var readiness = weights ? Math.round(parts.reduce(function (a, b) { return a + b; }, 0) / weights * 100) : 60;
    /* anchor: readiness maps onto a wide graduated range (rough day
       ~15m, strong day ~70m) — the old 40*(0.45..1.2) anchor plus a
       55 cap saturated, so nearly every state landed on 55 and he
       noticed (2026-12-27). Minutes come from sleep/energy/gym/
       learning analysis only, never set by hand, never shown raw. */
    var mins = 12 + 63 * readiness / 100;
    /* history: lengths he actually completes (>=10m, last 28 days) */
    var doneLens = store.sessions
      .filter(function (x) { return x.date >= addDays(todayKey(), -28) && (Number(x.secs) || 0) >= 600; })
      .map(function (x) { return Number(x.secs) / 60; });
    var med = median(doneLens);
    if (med) {
      mins = mins * 0.7 + Math.min(75, med) * 0.3;
      reasons.push('سيشناتك اللي بتكملها عادة حوالين ' + Math.round(med) + ' دقيقة');
    }
    /* quality ratings: lengths he rates 4-5 pull the suggestion toward them */
    var goodLens = (store.qualityRatings || [])
      .filter(function (q) { return q.rating >= 4 && q.secs >= 600; })
      .map(function (q) { return q.secs / 60; });
    var goodMed = median(goodLens);
    if (goodMed) mins = mins * 0.8 + Math.min(75, goodMed) * 0.2;
    /* adaptive learning: every finished session (equal, over or
       under the suggestion) has already re-tuned this bias from his
       own history — see recordLearn. No fixed rule, no threshold. */
    mins *= sessionLearningBias();
    /* next task: priority and type */
    var nt = nextTask();
    if (nt) {
      var title = String(nt.title || '');
      if (prioRank(nt) === 0) { mins *= 1.15; reasons.push('التاسك الجاية أولوية عالية'); }
      if (/lab|exam|sec\d|incident|kerberos|wireshark/i.test(title)) {
        mins *= 1.2; reasons.push('«' + title + '» شغل تقيل، محتاج نفس أطول');
      } else if (/video|فيديو|lesson|درس/i.test(title)) {
        reasons.push('«' + title + '» فيديو، السيشن على قده');
      }
    }
    /* remaining-to-goal: never propose far beyond what closes the day,
       unless the goal is already done (then keep it light) */
    var left = Math.max(goal, progressionTarget()) - studied;
    if (left > 0) mins = Math.min(mins, Math.max(15, left));
    else mins = Math.min(mins, 25);
    mins = Math.max(10, Math.min(75, Math.round(mins / 5) * 5));
    var val = { mins: mins, readiness: readiness, energy: es, sleep: sl, reasons: reasons };
    suggestCache = { at: now(), key: key, val: val };
    return val;
  }
  /* Light day, decided from the sleep he just woke from (he wakes
     15:00-16:00, so this is read in the afternoon, not the morning):
     rough = under 5h, or energy/readiness on the floor — session
     capped at 15m and the day at 45m. Light = under 6h, or a longer
     sleep with poor quality (fragmented / little deep+REM), or low
     energy/readiness — session capped at 25m, day at 60m. Enough
     sleep with decent quality leaves the day normal. Small still
     counts either way, no guilt, and the raw sleep number never
     shows on the duck card. */
  function lightDayInfo() {
    var none = { light: false, rough: false };
    if (prefs.energyCheck === false) return none;
    var sl = sleepMin();
    if (sl === null) return bodyState().strained
      ? { light: true, rough: false } : none;
    var es = energyScore(), readiness = analyzeSuggestion().readiness;
    var eff = health && health.sleepEfficiency != null ? Number(health.sleepEfficiency) : null;
    var deepShare = health && health.deepRemMin != null ? Number(health.deepRemMin) / sl : null;
    var poorQuality = (eff !== null && eff < 0.78) ||
      (deepShare !== null && deepShare < 0.12);
    var bs = bodyState();
    var rough = sl < 300 || (es !== null && es < 40) || readiness < 40;
    var light = rough || sl < 360 || poorQuality || bs.recovery || bs.strained ||
      (es !== null && es < 45) || readiness < 50;
    return { light: light, rough: rough };
  }
  function badDay() { return lightDayInfo().light; }
  function suggestedMin() {
    /* always the analysis (sleep + energy in the background);
       no manual setting changes this number */
    var m = analyzeSuggestion().mins, info = lightDayInfo();
    if (info.rough) return Math.min(m, 15);
    if (info.light) return Math.min(m, 25);
    if (bodyState().gymRecent) return Math.min(m, 25);
    return m;
  }
  /* How much to study TODAY in total: his manual day goal scaled by
     readiness (sleep, energy score, sleep quality, time of day,
     fatigue) and blended with what he actually studies on a typical
     day. The card shows only this proposal — never the raw numbers. */
  function suggestedDayMin() {
    if (prefs.energyCheck === false) return goalMin();
    var a = analyzeSuggestion();
    var mins = goalMin() * (0.5 + 0.65 * a.readiness / 100);
    var byDay = {};
    store.sessions.forEach(function (x) {
      if (x.date && x.date >= addDays(todayKey(), -28) && x.date < todayKey())
        byDay[x.date] = (byDay[x.date] || 0) + (Number(x.secs) || 0) / 60;
    });
    var typical = median(Object.keys(byDay).map(function (k) { return byDay[k]; })
      .filter(function (m) { return m >= 10; }));
    if (typical) mins = mins * 0.75 + Math.min(240, typical) * 0.25;
    var dBias = dayLearningBias();
    mins *= dBias;
    mins = Math.max(20, Math.min(240, Math.round(mins / 5) * 5));
    /* the progression stretch is learned too, not a fixed standard:
       if he keeps landing under it, it comes down with his history */
    mins = Math.max(mins, Math.round(progressionTarget() * dBias));
    var info = lightDayInfo();
    if (info.rough) return Math.min(mins, 45);
    return info.light ? Math.min(mins, 60) : mins;
  }
  function effectiveGoalMin() {
    var info = lightDayInfo();
    if (info.rough) return Math.min(goalMin(), 45);
    return info.light ? Math.min(goalMin(), 60) : goalMin();
  }
  function fmtArMin(m) {
    m = Math.max(0, Math.round(m));
    if (m < 60) return m + ' دقيقة';
    var h = Math.floor(m / 60), r = m % 60;
    var hs = h === 1 ? 'ساعة' : h === 2 ? 'ساعتين' : h + ' ساعات';
    return hs + (r ? ' و' + r + ' دقيقة' : '');
  }
  /* learning loop: what the program suggested for the day (from the
     Samsung Health analysis) vs what he actually studied. The gap
     re-tunes later suggestions: consistently under the suggestion
     pulls it down, consistently over pushes it up — gradually, and
     never past the light-day caps. Background only, never shown. */
  function snapshotDaySuggestion() {
    if (prefs.energyCheck === false) return;
    var days = prefs.assistDay || {}, key = todayKey();
    if (days[key]) return;
    var bs = bodyState();
    days[key] = { suggestedDay: suggestedDayMin(),
      suggestedSession: suggestedMin(), energy: bs.energy,
      sleepScore: bs.sleepScore, strain: bs.strain,
      ctx: learnContext(bs), at: now() };
    Object.keys(days).sort().slice(0, -21).forEach(function (k) { delete days[k]; });
    prefs.assistDay = days; savePrefs();
  }
  function recordDayFeedback() {
    var days = prefs.assistDay || {}, changed = false;
    Object.keys(days).forEach(function (k) {
      var d = days[k];
      var actual = studiedLogicalMinOn(k);
      if (d.actual !== actual) { d.actual = actual; changed = true; }
      if (k < todayKey() && d.suggestedDay > 0 && !d.closed) {
        d.ratio = Math.round(actual / d.suggestedDay * 100) / 100;
        d.closed = true; changed = true;
        /* equal, over or under — every closed day teaches, once */
        if (!d.learned) { d.learned = true;
          recordLearn('day', actual / d.suggestedDay, d.ctx); }
      }
    });
    if (changed) { prefs.assistDay = days; savePrefs(); }
  }
  /* ── adaptive learning, not a standard rule ─────────────────────
     Every outcome teaches, every time: a session or a day that lands
     exactly on the suggestion, above it, or below it. The update is
     proportional to the miss (log ratio), and the step size comes
     from HIS history: early on it moves faster, as outcomes pile up
     it settles; a consistent direction (he keeps beating or missing
     the suggestion) moves it a little more, a flip moves it less,
     and a volatile history (big swings) shrinks each step so one
     odd day never jerks the suggestion around. Landing exactly on
     the suggestion keeps the bias where it is but raises confidence
     (n up, error and variance decay), so later swings count less.
     Separate biases for session length and day total, each blended
     with a context bias (boost / load / light / normal body state),
     so what he does after gym+good sleep is learned apart from what
     he does on a strained day. Background only, never shown. */
  function learnBucket() { return { bias: 1, n: 0, err: 0, var: 0, last: 0 }; }
  function learnContext(bs) {
    bs = bs || bodyState();
    if (bs.strained || bs.recovery || bs.gymRecent) return 'load';
    if (bs.gymBoost || bs.push) return 'boost';
    if ((bs.sleep !== null && bs.sleep < 360) ||
        (bs.energy !== null && bs.energy < 50)) return 'light';
    return 'normal';
  }
  function applyLearn(b, ratio, weight) {
    if (!b || !isFinite(ratio)) return;
    ratio = Math.max(0.2, Math.min(2.5, ratio));
    /* soft-clipped miss: a wild day counts, but never at full force */
    var err = 0.7 * Math.tanh(Math.log(ratio) / 0.7);
    var alpha = 0.26 / (1 + b.n * 0.3);
    if (b.n >= 2 && Math.abs(err) > 0.03 && Math.abs(b.err) > 0.03)
      alpha *= (err > 0) === (b.err > 0) ? 1.18 : 0.82;
    alpha /= 1 + Math.sqrt(Math.max(0, b.var)) * 1.5;
    alpha = Math.max(0.045, Math.min(0.3, alpha)) * (weight || 1);
    b.bias = Math.max(0.65, Math.min(1.35, b.bias * Math.exp(alpha * err)));
    b.var += alpha * (Math.pow(err - b.err, 2) - b.var);
    b.err += alpha * (err - b.err);
    b.n += weight || 1;
    b.last = Math.round(ratio * 100) / 100;
  }
  function learnState() {
    var st = prefs.assistLearn;
    if (st && st.v === 2) return st;
    st = { v: 2, at: now(), day: learnBucket(), session: learnBucket(),
      ctx: {} };
    /* seed from the history already on the device, replayed in
       order through the same update — his past counts from day one */
    var days = prefs.assistDay || {};
    Object.keys(days).sort().forEach(function (k) {
      var d = days[k];
      if (d.closed && d.ratio != null && k < todayKey()) {
        applyLearn(st.day, d.ratio, 1);
        var c = d.ctx || (d.strain >= 3 ? 'load'
          : d.energy != null && d.energy >= 70 ? 'boost' : 'normal');
        st.ctx['day:' + c] = st.ctx['day:' + c] || learnBucket();
        applyLearn(st.ctx['day:' + c], d.ratio, 0.7);
        d.learned = true;
      }
    });
    (prefs.suggestLog || []).forEach(function (e) {
      if (e.doneSecs && e.suggested) {
        applyLearn(st.session, e.doneSecs / 60 / e.suggested, 1);
        e.learnedRatio = e.doneSecs / 60 / e.suggested;
      }
    });
    prefs.assistLearn = st; savePrefs();
    return st;
  }
  function recordLearn(kind, ratio, ctx, weight) {
    if (prefs.energyCheck === false) return;
    var st = learnState();
    applyLearn(st[kind], ratio, weight || 1);
    var key = kind + ':' + (ctx || learnContext());
    st.ctx[key] = st.ctx[key] || learnBucket();
    applyLearn(st.ctx[key], ratio, 0.7 * (weight || 1));
    st.at = now(); prefs.assistLearn = st; savePrefs();
    suggestCache.val = null;
  }
  function learningBiasFor(kind) {
    var st = learnState(), b = st[kind];
    var c = st.ctx[kind + ':' + learnContext()];
    if (!c || !c.n) return b.bias;
    var w = 0.6 * c.n / (c.n + 4);
    return Math.exp(Math.log(b.bias) * (1 - w) + Math.log(c.bias) * w);
  }
  function sessionLearningBias() { return learningBiasFor('session'); }
  function dayLearningBias() { return learningBiasFor('day'); }
  function recordSuggestionChoice(chosen) {
    if (prefs.energyCheck === false) return;
    var a = analyzeSuggestion();
    prefs.suggestLog = (prefs.suggestLog || []).slice(-59);
    prefs.suggestLog.push({ at: now(), suggested: a.mins, chosen: chosen,
      readiness: a.readiness, ctx: learnContext(),
      accepted: chosen === a.mins });
    savePrefs();
  }
  function recordSuggestionOutcome(secs, rating) {
    var log = prefs.suggestLog || [];
    var last = log[log.length - 1];
    if (!last) { recordDayFeedback(); return; }
    if (secs && !last.doneSecs) {
      last.doneSecs = secs;
      /* equal, over or under — this session teaches right now, so
         the very next suggestion already carries it */
      last.learnedRatio = secs / 60 / (last.suggested || secs / 60);
      recordLearn('session', last.learnedRatio, last.ctx);
    }
    if (rating && !last.rating) {
      last.rating = rating;
      /* a long session he rated badly should not push the next one
         up, and a short one he loved is not a miss: small residual */
      var factor = [0.85, 0.92, 1, 1.03, 1.06][rating - 1] || 1;
      if (factor !== 1) recordLearn('session', factor, last.ctx, 0.35);
    }
    savePrefs(); recordDayFeedback();
  }

  /* toast: reuse the preview's own toast element */
  var toastTimer = 0;
  function toast(msg) {
    var el = $('#toast'); if (!el) return;
    el.textContent = msg;
    el.dir = /[\u0600-\u06FF]/.test(msg) ? 'rtl' : 'ltr';
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2600);
  }

  /* ════════════════ RENDER: header, duck card, week ════════════════ */
  var MOOD_LABEL = { sleepy: 'Sleepy duck', steady: 'Steady duck', focused: 'Focused duck', goal: 'Goal hit', tired: 'Tired duck' };
  function renderHeader() {
    var today = calendarTodayKey();
    var eyebrow = $('.tasks-head .eyebrow');
    if (eyebrow) {
      var spans = $$('span', eyebrow);
      if (spans[0]) spans[0].textContent = fmtDay(today);
    }
    var h2 = $('.tasks-head h2');
    if (h2) {
      var hour = new Date().getHours();
      var greet = hour < 5 ? 'Still up' : hour < 12 ? 'Morning' : hour < 18 ? 'Afternoon' : 'Evening';
      h2.textContent = greet + ', ' + (prefs.name || 'Yousef');
    }
    var sp = $('#streakPill b'); if (sp) sp.textContent = streak();
    var fp = $('#freezePill b'); if (fp) fp.textContent = freezesLeft();
    var pill = $('#streakPill');
    if (pill) pill.setAttribute('aria-label', streak() + '-day streak — tap for details');
    var fpill = $('#freezePill');
    if (fpill) fpill.setAttribute('aria-label', freezesLeft() + ' streak freezes banked — tap for what they do');
  }
  var SAY = {
    sleepy: ['واحدة واحدة، النهاردة يعدّي.', 'نومك قليل، فالنهاردة على القد.', 'سيشن صغيرة وتتحسب، مش لازم أكتر.'],
    steady: ['يومك ماشي، كمّل على مهلك.', 'خطوة صغيرة النهاردة أحسن من خطة كبيرة بكرة.', 'ركّز في اللي قدامك بس.'],
    focused: ['أنا معاك، كمّل.', 'دي أهم دقايق في اليوم.'],
    goal: ['هدف النهاردة خلص، الباقي بونص.', 'عملتها، والباقي على مزاجك.'],
    tired: ['تعبان؟ صغيّرة ونقفل اليوم.', 'الراحة جزء من المذاكرة برضه.']
  };
  function renderDuckCard() {
    var hero = $('#duckHero'); if (!hero) return;
    var m = mood();
    hero.dataset.mood = m;
    var badge = $('[data-badge]'); if (badge) badge.textContent = MOOD_LABEL[m] || 'Steady duck';
    var say = $('#heroSay');
    if (say && !say.dataset.userTouched) {
      var lines = SAY[m] || SAY.steady;
      say.textContent = lines[new Date().getDate() % lines.length];
    }
    var studied = studiedMinOn(calendarTodayKey()), goal = goalMin();
    var top = $('.cc-studied-top b'); if (top) top.textContent = fmtMin(studied);
    var fill = $('[data-goal-fill]');
    /* the card proposes how much to study today — sleep/energy/score
       stay in the background, no raw numbers on the card */
    var cap = $('[data-studied-cap]');
    var staleSleep = $('#sleepLine');
    if (staleSleep) staleSleep.remove();
    var sugDay = suggestedDayMin();
    if (fill) fill.style.width = Math.min(100, Math.round(studied / sugDay * 100)) + '%';
    if (cap) {
      cap.removeAttribute('dir'); cap.removeAttribute('lang');
      cap.textContent = 'Today: ' + fmtMin(studied) + ' \u00b7 energy says ' + suggestedMin() + 'm';
    }
    $$('[data-start-label]').forEach(function (el) {
      if (store.live) el.textContent = store.live.paused ? 'Resume session' : 'Session running';
      else el.textContent = 'Start ' + suggestedMin() + 'm';
    });
    patchPlanText();
  }

  /* ══ advanced assistant, stages 1-3 ══
     1) understands his state: sleep, energy, readiness and his real
        focus hour (analyzeSuggestion / lightDayInfo / bestFocusHour).
     2) decides ONE next step with its reason, shown calmly inside
        the duck card only — no extra cards anywhere else.
     3) one tap executes it: start the session, open the review, or
        copy the follow-up draft ready to send. "مش دلوقتي" rejects
        that exact suggestion and it does not come back today; the
        next-best step takes its place. Nothing is deleted, sent or
        postponed without his tap. */
  function assistRejects() {
    var r = prefs.assistRejects || {};
    var changed = false;
    Object.keys(r).forEach(function (k) { if (r[k] < now()) { delete r[k]; changed = true; } });
    if (changed) { prefs.assistRejects = r; savePrefs(); }
    return r;
  }
  function assistStateLine() {
    var info = lightDayInfo(), sl = sleepMin(), es = energyScore();
    var bs = bodyState();
    if (bs.gymRecent) return 'لسه راجع من الجيم، فالنهاردة على القد';
    if (bs.recovery) return 'جيم امبارح لسه مأثر ونومك ما عوّضش، فالنهاردة استشفاء خفيف';
    if (bs.gymBoost) return 'جيم امبارح ونومك عوّضه، فطاقتك النهاردة في صالحك';
    if (bs.push && bs.sedentary)
      return 'قاعد في البيت ومتحركتش كتير وطاقتك حلوة، فالنهاردة نعمل شغل حلو';
    if (bs.heavyYesterday && !info.light) return 'امبارح ذاكرت تقيل، فالنهاردة أهدى شوية';
    if (bs.push && bs.lightYesterday) return 'امبارح كان خفيف وطاقتك حلوة، فالنهاردة نعوّض';
    var bh = bestFocusHour(), hour = new Date().getHours();
    if (info.rough) return 'نومك قليل، فاليوم خفيف على القد';
    if (info.light) return sl !== null && sl < 360 ? 'نومك كان قليل فاليوم خفيف'
      : 'طاقتك واطية شوية فاليوم خفيف';
    if (bh !== null && hour === bh) return 'دي من ساعات تركيزك المعتادة';
    if (es !== null && es >= 75) return 'طاقتك عالية النهاردة';
    if (sl !== null && sl >= 420) return 'نومك محترم، فاليوم يتحمل شغل تقيل';
    return 'يومك ماشي على قد طاقتك';
  }
  /* content weight: how heavy/long the next video or lesson is.
     Duration from the task estimate, heaviness from what it is
     (lab/exam/deep topic vs review/light reading). The suggestion
     matches content to the body's day: heavy+long on a light day
     gets split or swapped for a lighter task; on a strong day the
     heavy one goes first, whole. */
  function contentLoad(t) {
    if (!t) return { est: 25, heavy: false, light: false, long: false };
    var title = String(t.title || '') + ' ' + String(t.tag || '');
    var est = Number(t.est) || 25;
    var heavy = /lab|exam|sec\d|incident|kerberos|wireshark|forensic|malware|subnet|packet|active directory|group policy|gpo|dns|dhcp|join domain|deep|تقيل|معمل|امتحان/i.test(title);
    var light = /review|مراجعة|flashcard|reading|قراءة|ورد|صلاة|book p|cheat/i.test(title);
    return { est: est, heavy: heavy && !light, light: light,
      long: est >= 45 };
  }
  /* One short qualitative line for the duck card's optional
     «ليه؟» button — hidden until he taps it, never shown
     unprompted, and never carrying raw sleep/energy/score
     numbers. Derived from the same inputs that sized the
     suggestion: readiness band (analyzeSuggestion/lightDayInfo),
     gym state (bodyState), content weight (contentLoad) and the
     learned session bias. Strongest factor wins; at most one
     extra clause when the content itself shaped the pick. */
  function sessionWhy(pick, opts) {
    opts = opts || {};
    var load = contentLoad(pick);
    if (opts.tiny)
      return 'التاسك دي بتتأجل بقالها شوية، فبنبدأ بصغيّرة تكسر الجمود.';
    if (prefs.energyCheck === false)
      return load.heavy || load.long
        ? 'التاسك دي تقيلة، فالسيشن على قدها.'
        : 'السيشن على قد التاسك اللي جاية ووقتها.';
    var info = lightDayInfo(), bs = bodyState();
    if (bs.gymRecent) return 'لسه راجع من الجيم، فالسيشن أخف على جسمك.';
    if (bs.recovery) return 'جيم امبارح لسه مأثر، فالنهاردة استشفاء خفيف.';
    if (info.rough) return 'نومك وطاقتك النهاردة على القد، فالسيشن قصيرة وخفيفة.';
    if (opts.swapped)
      return 'يومك خفيف والتاسك الأصلية تقيلة، فبدّلناها بواحدة أخف.';
    if (opts.split)
      return 'يومك خفيف والتاسك تقيلة، فبناخد حتة صغيرة منها بس.';
    if (info.light) return 'طاقتك النهاردة واطية شوية، فالسيشن على القد.';
    if (bs.gymBoost)
      return load.heavy
        ? 'جيم امبارح ونومك عوّضه، والتاسك تقيلة فالسيشن على قدها.'
        : 'جيم امبارح ونومك عوّضه، فطاقتك النهاردة في صالحك.';
    if (load.heavy || load.long)
      return 'التاسك دي تقيلة وطاقتك تتحمل، فالسيشن على قدها.';
    if (load.light) return 'دي مراجعة خفيفة، فالسيشن قصيرة ونضيفة.';
    var bias = sessionLearningBias();
    if (bias <= 0.9)
      return 'سيشناتك اللي فاتت بتقول الأقصر بيكمّل معاك، فخففتها شوية.';
    if (bias >= 1.1)
      return 'عادة بتكمّل أطول من الاقتراح، فزوّدتها شوية.';
    var readiness = analyzeSuggestion().readiness;
    if (readiness >= 70) return 'نومك وطاقتك في صالحك النهاردة، فالسيشن أطول شوية.';
    if (readiness < 50) return 'يومك على القد، فالسيشن خفيفة من غير ضغط.';
    return 'يومك متوازن، فالسيشن على القد من غير ضغط.';
  }
  function assistantCandidates() {
    var out = [], studied = studiedMinOn(calendarTodayKey()), goal = Math.max(effectiveGoalMin(), suggestedDayMin());
    var info = lightDayInfo(), mins = suggestedMin();
    /* follow-up whose day has come (overdue first) */
    var follows = followUpsDue().slice().sort(function (a, b) {
      return String(a.followUpDate) < String(b.followUpDate) ? -1 : 1;
    });
    if (follows.length) {
      var a = follows[0];
      var overdue = a.followUpDate < todayKey();
      out.push({ kind: 'follow', key: 'follow:' + a.id, appId: a.id,
        score: overdue ? 90 : 62,
        title: 'متابعة ' + appCompany(a) + (overdue ? ' فات معادها' : ' معادها النهاردة'),
        reason: '',
        cta: 'انسخ الرد الجاهز' });
    }
    /* the session: next task (or the procrastinated one, tiny) */
    var proc = procrastinatedTasks()[0];
    var nt = nextTask() || missedTasks()[0] || null;
    if (store.live) {
      out.push({ kind: 'live', key: 'live:' + (store.live.taskId || 'free'), score: 100,
        title: store.live.paused ? 'السيشن واقفة — نكمّلها؟' : 'السيشن شغالة، كمّل على مهلك',
        reason: '',
        cta: store.live.paused ? 'كمّل السيشن' : 'افتح السيشن' });
    } else if (nt && studied < goal) {
      var tiny = proc && proc.id === nt.id;
      var load = contentLoad(nt), bs2 = bodyState();
      var pick = nt, pickMins = tiny ? 15 : mins;
      var swapped = false, split = false;
      if (!tiny && info.light && (load.heavy || load.long)) {
        /* heavy/long content on a light body day: swap in the
           lightest open task if there is one, else split it */
        var lighter = openTasksOn(todayKey()).filter(function (x) {
          var l = contentLoad(x); return x.id !== nt.id && !l.heavy && !l.long;
        }).sort(taskOrder)[0];
        if (lighter) { pick = lighter; load = contentLoad(pick); swapped = true; }
        else { pickMins = Math.min(pickMins, 20); split = true; }
      } else if (!tiny && load.est >= 15 && load.est <= 60 &&
          !info.light && (bs2.push || bs2.gymBoost || load.heavy)) {
        /* strong day: session sized to the video/lesson itself */
        pickMins = Math.max(15, Math.min(75, Math.round(load.est / 5) * 5));
      }
      out.push({ kind: 'session', key: 'session:' + pick.id, taskId: pick.id,
        score: 70 + (prioRank(pick) === 0 ? 12 : 0) + (tiny ? 8 : 0),
        title: 'سيشن ' + pickMins + ' دقيقة — ' + pick.title,
        reason: '',
        why: sessionWhy(pick, { tiny: tiny, swapped: swapped, split: split }),
        cta: 'ابدأ السيشن', mins: pickMins });
    }
    /* Daily review that is due */
    var due = dueNotes();
    if (due.length) {
      var weak = weakestNote();
      out.push({ kind: 'review', key: 'review:' + todayKey(), score: info.light ? 66 : 55,
        title: 'مراجعة Daily — ' + due.length + (due.length === 1 ? ' كارت مستني' : ' كروت مستنية'),
        reason: '',
        cta: 'ابدأ المراجعة' });
    }
    if (!out.length) {
      out.push({ kind: studied >= goal ? 'done' : 'free', key: 'free:' + todayKey(),
        score: 10,
        title: studied >= goal ? 'هدف النهاردة خلص، الباقي بونص'
          : 'سيشن ' + mins + ' دقيقة حرة على قد طاقتك',
        reason: '',
        why: studied >= goal ? 'هدف النهاردة خلص، فأي سيشن دلوقتي بونص خفيفة.'
          : sessionWhy(null),
        cta: studied >= goal ? 'شوف يومك' : 'ابدأ السيشن', mins: mins });
    }
    return out.sort(function (x, y) { return y.score - x.score; });
  }
  function assistantNext() {
    snapshotDaySuggestion(); recordDayFeedback();
    var rejects = assistRejects();
    var list = assistantCandidates();
    for (var i = 0; i < list.length; i++)
      if (!rejects[list[i].key]) return list[i];
    return { kind: 'rest', key: 'rest:' + todayKey(), score: 0,
      title: 'تمام، مفيش حاجة مستعجلة دلوقتي',
      reason: '',
      cta: 'شوف يومك' };
  }
  function assistantReject(key) {
    var r = assistRejects();
    /* rejected = gone for the rest of his waking day (~10h) */
    r[key] = now() + 10 * 3600000;
    prefs.assistRejects = r; savePrefs();
    renderAll();
    toast('تمام، مش هترجع النهاردة');
  }
  function goTab(name) {
    var btn = $('.bottomnav nav button[data-go="' + name + '"]');
    if (btn) btn.click();
  }
  function assistantDo(next) {
    next = next || assistantNext();
    if (next.kind === 'session' || next.kind === 'free') {
      startFocus(next.taskId ? findTask(next.taskId) : null, next.mins || suggestedMin());
    } else if (next.kind === 'live') {
      if (store.live && store.live.paused) resumeFocus();
      openFocusUI();
    } else if (next.kind === 'review') {
      goTab('daily');
      setTimeout(function () {
        var el = document.querySelector('[data-daily-review], #dailyReview, .daily-review');
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 350);
    } else if (next.kind === 'follow') {
      var a = findApp(next.appId);
      if (!a) return;
      var draft = followDraftText(a);
      var done = function () { toast('الرد اتنسخ — راجعه وابعت'); openAppSheet(a, true); };
      if (navigator.clipboard && navigator.clipboard.writeText)
        navigator.clipboard.writeText(draft).then(done, function () { openAppSheet(a, true); });
      else openAppSheet(a, true);
    } else {
      goTab('tasks');
    }
  }
  window.__wiaAssistant = { next: assistantNext, do: assistantDo, reject: assistantReject,
    candidates: assistantCandidates };

  /* the plan box is rendered by the preview script from example
     numbers; rewrite its brief/reasons with real state */
  function patchPlanText() {
    /* calm shape: the assistant lives in the duck card only — one
       next step, its reason, one execute button, one reject. The
       old 3-step path and reply chips are gone (index.html renders
       the same calm box from window.__wiaAssistant). */
    var box = $('.cc-assist'); if (!box) return;
    var next = assistantNext();
    box.dataset.assistKey = next.key;
    var brief = $('.cca-brief', box);
    if (brief) brief.textContent = 'أنا بقترح لك:';
    var nowEl = $('.cca-now', box);
    if (nowEl) {
      var t = $('.cca-now-title', nowEl);
      if (t) t.textContent = next.title;
    }
    var doBtn = $('.cca-do', box);
    if (doBtn) doBtn.textContent = next.cta;
    /* optional «ليه؟» line: backend supplies the words, the card
       UI owns showing/hiding (hidden by default, tap to reveal) */
    if (window.__duckWhySync) window.__duckWhySync(next);
  }
  /* home week strip: the selected day is clearly marked (amber),
     today keeps an amber ring when another day is selected, swipe
     left/right flips weeks, and tapping a day just marks it
     (the calendar icon still opens the big page) */
  var weekSelKey = null, weekSwipeAt = 0;
  function renderWeek() {
    var wrap = $('[data-week]'); if (!wrap) return;
    var today = calendarTodayKey();
    if (!weekSelKey) weekSelKey = today;
    var sel = weekSelKey;
    var sp = sel.split('-');
    var sd = new Date(+sp[0], +sp[1] - 1, +sp[2]);
    var satOffset = (sd.getDay() + 1) % 7; /* days since Saturday */
    var sat = addDays(sel, -satOffset);
    var monthLine = $('.weekcard .monthline');
    if (monthLine) {
      var names = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
      var tp = today.split('-'), td = new Date(+tp[0], +tp[1] - 1, +tp[2]);
      var todaySat = addDays(today, -((td.getDay() + 1) % 7));
      monthLine.innerHTML = '<b>' + names[sd.getMonth()] + '</b><span>' + sd.getFullYear() +
        (sat === todaySat ? ' \u00b7 This week' : ' \u00b7 ' + fmtDay(sat) + ' \u2013 ' + fmtDay(addDays(sat, 6))) + '</span>';
    }
    var html = '';
    for (var i = 0; i < 7; i++) {
      var key = addDays(sat, i);
      var kp = key.split('-');
      var kd = new Date(+kp[0], +kp[1] - 1, +kp[2]);
      var st = dayState(key);
      var cls = 'v-day' + (key === sel ? ' sel' : '') + (key === today ? ' today' : '') + (st === 'done' ? ' has' : '') +
        (st === 'frozen' ? ' frozen' : '') + (st === 'missed' ? ' missed' : '') + (st === 'planned' ? ' planned' : '') +
        (st === 'future' ? ' future' : '');
      html += '<button type="button" class="' + cls + '" data-week-day="' + key + '" aria-pressed="' + (key === sel) + '" aria-label="' +
        fmtDay(key) + (key === today ? ', today' : '') + ', ' + st + '">' +
        '<span>' + DOW[kd.getDay()] + '</span><b>' + kd.getDate() + '</b><i></i></button>';
    }
    if (wrap.innerHTML !== html) wrap.innerHTML = html;
    /* swipe left = next week, swipe right = previous week */
    var card = $('.weekcard');
    if (card && !card.dataset.swipeBound) {
      card.dataset.swipeBound = '1';
      var sx = 0, sy = 0;
      card.addEventListener('pointerdown', function (e) { sx = e.clientX; sy = e.clientY; });
      card.addEventListener('pointerup', function (e) {
        var dx = e.clientX - sx, dy = e.clientY - sy;
        if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
        weekSwipeAt = Date.now();
        weekSelKey = addDays(weekSelKey || calendarTodayKey(), dx < 0 ? 7 : -7);
        var w = $('[data-week]');
        if (w) { w.classList.remove('slide-next', 'slide-prev'); void w.offsetWidth; w.classList.add(dx < 0 ? 'slide-next' : 'slide-prev'); }
        renderWeek();
      });
    }
    renderCalendar();
  }
  function renderCalendar() {
    var grid = $('#calGrid'); if (!grid) return;
    var today = calendarTodayKey(), p = today.split('-');
    var year = +p[0], month = +p[1] - 1;
    var first = new Date(year, month, 1);
    var blanks = (first.getDay() + 1) % 7;
    var days = new Date(year, month + 1, 0).getDate();
    var html = '';
    for (var b = 0; b < blanks; b++) html += '<span></span>';
    for (var day = 1; day <= days; day++) {
      var key = year + '-' + pad(month + 1) + '-' + pad(day);
      var st = dayState(key);
      var cls = (st === 'done' ? 'has ' : '') + (st === 'frozen' ? 'frozen ' : '') +
        (key === today ? 'today sel' : key > today ? 'future' : '');
      html += '<button type="button" class="' + cls + '" data-cal-day="' + day + '" data-cal-key="' + key +
        '" aria-label="' + fmtDay(key) + (key === today ? ', today' : '') + '"><b>' + day + '</b><span class="node"></span></button>';
    }
    grid.innerHTML = html;
    var title = $('#sheet-calendar h3, #sheet-calendar .sheet-title');
    var names = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    if (title) title.textContent = names[month] + ' ' + year;
    var info = $('#calInfo');
    if (info) info.textContent = fmtDay(today) + ' — today · ' + fmtMin(studiedMinOn(calendarTodayKey())) + ' studied so far';
  }

  /* ════════════════ CALENDAR PAGE (big, full screen) ════════════════
     Tapping the week card / calendar icon opens this page instead of
     the old sheet: full month, Done/Today/Rest/Planned/Frozen from
     dayState(), month navigation, and a day detail with its real
     sessions and tasks. Back returns to Tasks. */
  var calPageOpen = false, calMonthOffset = 0, calSelKey = null;
  var CAL_MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
  var CAL_STATE_LABEL = { done: 'Done', today: 'Today', frozen: 'Frozen', planned: 'Planned', missed: 'Rest', future: 'Rest' };
  function calMonthBase() {
    var p = calendarTodayKey().split('-');
    return new Date(+p[0], +p[1] - 1 + calMonthOffset, 1);
  }
  function calDayDetailHtml(key) {
    var st = dayState(key), today = calendarTodayKey();
    var studied = studiedMinOn(key);
    var sessions = store.sessions.filter(function (x) { return sessionSecsOn(x, key) > 0; })
      .sort(function (a, b) { return (a.start || 0) - (b.start || 0); });
    var tasks = store.tasks.filter(function (t) {
      return !t.parked && (t.date === key || t.doneDate === key);
    }).sort(taskOrder);
    var doneN = tasks.filter(function (t) { return t.done; }).length;
    var note = st === 'done' ? 'ذاكرت ' + fmtMin(studied) + ' — اليوم اتحسب Done.'
      : st === 'today' ? (studied ? 'ذاكرت ' + fmtMin(studied) + ' لحد دلوقتي، كمّل على مهلك.' : 'النهاردة لسه في أوله — سيشن واحدة تحسبه.')
      : st === 'frozen' ? 'يوم متجمّد — الفريز حفظ الستريك.'
      : st === 'planned' ? tasks.length + (tasks.length === 1 ? ' مهمة متخططة' : ' مهام متخططة') + ' لليوم ده.'
      : key > today ? 'لسه جاي — مفيش حاجة متخططة.'
      : 'يوم راحة، مفيش مذاكرة — عادي، اللي بعده بيتحسب.';
    var html = '<div class="cp-day"><h4>' + fmtDay(key) + (key === today ? ' · Today' : '') + '</h4>' +
      '<span class="cp-state">' + CAL_STATE_LABEL[st] + '</span>' +
      '<p>' + esc(note) + (tasks.length ? ' · ' + doneN + ' of ' + tasks.length + ' tasks done' : '') + '</p>';
    if (sessions.length) {
      html += '<div class="cp-sec">Sessions</div>' + sessions.map(function (x) {
        var t = x.taskId ? findTask(x.taskId) : null;
        var when = x.start ? pad(new Date(x.start).getHours()) + ':' + pad(new Date(x.start).getMinutes()) : '';
        return '<div class="cp-row"><span class="grow"><h5>' + esc(t ? t.title : (x.manual ? 'Manual session' : 'Focus session')) + '</h5>' +
          (when ? '<small>' + when + '</small>' : '') + '</span><b>' + fmtMin(Math.round((Number(x.secs) || 0) / 60)) + '</b></div>';
      }).join('');
    }
    if (tasks.length) {
      html += '<div class="cp-sec">Tasks</div>' + tasks.map(function (t) {
        return '<div class="cp-row' + (t.done ? ' done' : '') + '">' +
          '<button type="button" class="check sm" data-toggle-task="' + t.id + '" data-set-done="' + (t.done ? '0' : '1') + '" aria-label="Toggle task"><svg class="ic" aria-hidden="true"><use href="#np-check"/></svg></button>' +
          '<button type="button" class="grow" data-open-task="' + t.id + '" style="background:none;border:0;padding:0;text-align:left;font:inherit;color:inherit;cursor:pointer"><h5>' + esc(t.title) + '</h5>' +
          (t.tag || t.time ? '<small>' + esc([t.tag, t.time].filter(Boolean).join(' · ')) + '</small>' : '') + '</button></div>';
      }).join('');
    }
    return html + '</div>';
  }
  function renderCalendarPage() {
    var el = document.getElementById('calPage');
    if (!calPageOpen) { if (el) el.remove(); return; }
    if (!el) { el = document.createElement('div'); el.id = 'calPage'; document.body.appendChild(el); }
    var keepScroll = el.scrollTop;
    var today = calendarTodayKey();
    if (!calSelKey) calSelKey = today;
    var base = calMonthBase(), year = base.getFullYear(), month = base.getMonth();
    var blanks = (base.getDay() + 1) % 7; /* week starts Saturday */
    var days = new Date(year, month + 1, 0).getDate();
    var grid = '', doneDays = 0, monthStudied = 0, monthTasksDone = 0;
    for (var b = 0; b < blanks; b++) grid += '<span></span>';
    for (var d = 1; d <= days; d++) {
      var key = year + '-' + pad(month + 1) + '-' + pad(d);
      var st = dayState(key);
      if (st === 'done') doneDays++;
      monthStudied += studiedMinOn(key);
      monthTasksDone += doneTasksOn(key).length;
      var cls = (st === 'missed' || st === 'future' ? 'rest' : st) +
        (key === today ? ' today' : '') + (key === calSelKey ? ' sel' : '');
      grid += '<button type="button" class="' + cls + '" data-calpage-day="' + key + '" aria-label="' +
        fmtDay(key) + (key === today ? ', today' : '') + ', ' + CAL_STATE_LABEL[st] + '"><b>' + d + '</b><span class="node"></span></button>';
    }
    el.innerHTML =
      '<div class="cp-head"><button type="button" class="iconbtn" data-calpage-back aria-label="Back to tasks">' +
      '<svg class="ic" style="transform:rotate(180deg)" aria-hidden="true"><use href="#np-chev"/></svg></button>' +
      '<span class="grow"><h3>Calendar</h3><p>A day counts Done if you studied.</p></span></div>' +
      '<div class="cp-month"><b>' + CAL_MONTHS[month] + ' ' + year + '</b>' +
      (calMonthOffset !== 0 ? '<button type="button" class="mini" data-calpage-today>Today</button>' : '') +
      '<span class="cp-nav"><button type="button" class="iconbtn prev" data-calpage-prev aria-label="Previous month"><svg class="ic" aria-hidden="true"><use href="#np-chev"/></svg></button>' +
      '<button type="button" class="iconbtn next" data-calpage-next aria-label="Next month"><svg class="ic" aria-hidden="true"><use href="#np-chev"/></svg></button></span></div>' +
      '<div class="cp-card"><div class="cp-dows" aria-hidden="true"><span>Sat</span><span>Sun</span><span>Mon</span><span>Tue</span><span>Wed</span><span>Thu</span><span>Fri</span></div>' +
      '<div class="cp-grid">' + grid + '</div>' +
      '<div class="cp-legend">' +
      '<span><i style="background:var(--pond2)"></i>Done</span>' +
      '<span><i style="background:var(--amber)"></i>Today</span>' +
      '<span><i style="box-shadow:inset 0 0 0 1.5px var(--pond2)"></i>Frozen</span>' +
      '<span><i style="box-shadow:inset 0 0 0 1.5px var(--amber)"></i>Planned</span>' +
      '<span><i style="background:var(--grab,#3a4a42)"></i>Rest</span></div></div>' +
      '<div class="cp-stats"><div><b>' + doneDays + '</b><span>studied days</span></div>' +
      '<div><b>' + fmtMin(monthStudied) + '</b><span>studied</span></div>' +
      '<div><b>' + monthTasksDone + '</b><span>tasks done</span></div></div>' +
      calDayDetailHtml(calSelKey);
    el.scrollTop = keepScroll;
  }
  function openCalendarPage(selKey) {
    calPageOpen = true;
    calSelKey = selKey || calendarTodayKey();
    var tp = calendarTodayKey().split('-'), sp = calSelKey.split('-');
    calMonthOffset = (+sp[0] - +tp[0]) * 12 + (+sp[1] - +tp[1]);
    renderCalendarPage();
    var el = document.getElementById('calPage');
    if (el) el.scrollTop = 0;
  }
  function closeCalendarPage() { calPageOpen = false; renderCalendarPage(); }

  /* ════════════════ RENDER: tasks ════════════════ */
  function taskMeta(t, timeLabel, opts) {
    opts = opts || {};
    var bits = [];
    /* One clean meta line, nothing repeated: the default General tag
       says nothing, course tasks already start with the course name,
       the rail already shows the time, and a reminder at the task's
       own start time is implied by that time — showing all of them
       crowded the line until pills were clipped (Nex / Gen / Stu).
       Each card shape also drops what it already says: the Next card
       has no room for the tag beside its Next pill, and a missed
       task's old time and repeat pattern no longer matter. */
    if (!opts.now && t.tag && t.tag !== 'General' &&
        String(t.title || '').toLowerCase().indexOf(String(t.tag).toLowerCase()) !== 0) {
      bits.push('<span class="pill tag">' + esc(t.tag) + '</span>');
    }
    if (t.prio === 'high') {
      bits.push('<span class="meta-prio" title="High priority" aria-label="High priority">' +
        '<svg class="ic" aria-hidden="true"><use href="#np-flame"/></svg></span>');
    } else if (t.prio === 'low') bits.push('<span class="pill">Low</span>');
    var meta = [];
    if (t.est) meta.push(fmtMin(t.est).toUpperCase());
    if (!opts.now && !opts.missed && t.time && t.time !== timeLabel) meta.push(t.time);
    var rem = effectiveRemind(t);
    /* a missed task's reminder is in the past — it only matters
       again once the task is carried to today */
    if (!opts.missed && rem !== 'none' && rem !== 'start' && !t.done) {
      /* a bell says "reminder" in a third of the width of the word
         REMIND, which was getting clipped to REMIN / RE on the
         narrower Missed cards */
      var remLabel = rem === 'tonight21' ? '21:00' : rem === '15m' ? '-15M' : rem === '1h' ? '-1H' : '';
      meta.push({ html: '<span class="meta-rem" title="Reminder" aria-label="Reminder ' +
        esc(remLabel) + '"><svg class="ic" aria-hidden="true"><use href="#np-bell"/></svg>' +
        esc(remLabel) + '</span>' });
    }
    if (!opts.missed && t.repeat && t.repeat !== 'never') {
      meta.push({ daily: 'DAILY', weekdays: 'WEEKDAYS', weekly: 'WEEKLY', every3: 'EVERY 3D' }[t.repeat] || 'REPEATS');
    }
    if (meta.length) bits.push('<span class="meta-facts">' + meta.map(function (m) {
      return typeof m === 'string' ? esc(m) : m.html;
    }).join(' · ') + '</span>');
    return bits.join('');
  }
  /* expanded step panels survive re-renders (tick/add re-render the list) */
  var openSubPanels = {};
  function taskRow(t, opts) {
    opts = opts || {};
    var subs = t.subs || [];
    var subsDone = subs.filter(function (s) { return s.done; }).length;
    var subOpen = !!openSubPanels[t.id];
    var rowCls = 'trow' + (opts.now ? ' is-now' : '') + (t.done ? ' is-done' : '') + (opts.missed ? ' is-missed' : '');
    var taskCls = 'task' + (opts.now ? ' now' : '') + (t.done ? ' done' : '') + (opts.missed ? ' missed-task' : '') + (opts.future ? ' future' : '');
    var timeLabel = opts.timeLabel || (opts.now ? 'Now' : t.time || 'Today');
    var checkBtn = opts.now
      ? '<button type="button" class="check" data-start-task="' + t.id + '" aria-label="Start focus"><svg class="ic" aria-hidden="true"><use href="#np-play"/></svg></button>'
      : '<button type="button" class="check" data-toggle-task="' + t.id + '" data-set-done="' + (t.done ? '0' : '1') + '" aria-label="Toggle task"><svg class="ic" aria-hidden="true"><use href="#np-check"/></svg></button>';
    /* the arrow is always there: with steps it shows the count, without
       it still opens the panel so a first step can be added inline,
       no need to open the task sheet */
    var subToggle = '<button type="button" class="sub-toggle' +
      (subs.length && subsDone === subs.length ? ' all-done' : '') +
      (subs.length ? '' : ' no-subs') +
      '" data-sub-toggle="' + t.id + '" aria-expanded="' + subOpen +
      '" aria-label="Steps ' + subsDone + ' of ' + subs.length + '">' +
      '<span>' + (subs.length ? subsDone + '/' + subs.length : 'Steps') + '</span>' +
      '<svg class="ic" aria-hidden="true"><use href="#np-chev"/></svg></button>';
    var subPanel = '<div class="sub-panel' + (subOpen ? ' open' : '') +
      '" data-sub-panel="' + t.id + '"' + (subOpen ? '' : ' hidden') + '><div class="sub-list">' +
      (subs.length
        ? '<div class="sub-bar"><i style="width:' + Math.round(subsDone / subs.length * 100) + '%"></i></div>' +
          subs.map(function (s) {
            return '<button type="button" class="sub-item' + (s.done ? ' done' : '') +
              '" data-sub="' + t.id + '|' + s.id + '" aria-pressed="' + !!s.done + '">' +
              '<span class="check"><svg class="ic" aria-hidden="true"><use href="#np-check"/></svg></span>' +
              '<span class="sub-t">' + esc(s.title) + '</span></button>';
          }).join('')
        : '<p class="sub-empty">No steps yet — add the first one.</p>') +
      '<div class="sub-add"><input type="text" data-sub-add-input="' + t.id +
      '" placeholder="Add a step…" aria-label="New step" enterkeyhint="done">' +
      '<button type="button" class="mini hot" data-sub-add="' + t.id + '">Add</button></div>' +
      '</div></div>';
    var missedBtn = opts.missed
      ? '<button type="button" class="mini" data-carry-task="' + t.id + '">Today</button>' : '';
    /* one tap to start any open task, no need to open the card;
       Next gets the same play button so the right-hand controls
       line up in one column on every card. Done cards reserve the
       same slot invisibly so their geometry matches Today. */
    var playBtn = !t.done
      ? '<button type="button" class="task-play" data-start-task="' + t.id +
        '" aria-label="Start focus"><svg class="ic" aria-hidden="true"><use href="#np-play"/></svg></button>'
      : '<span class="task-play-spacer" aria-hidden="true"></span>';
    /* ⋮ menu: Edit lives here; tapping the card itself only views */
    var menuBtn = '<button type="button" class="task-menu-btn" data-task-menu="' + t.id +
      '" aria-haspopup="menu" aria-expanded="false" aria-label="Task options">' +
      '<i></i><i></i><i></i></button>';
    var menu = '<div class="task-menu" data-task-menu-panel="' + t.id + '" role="menu" hidden>' +
      '<button type="button" role="menuitem" data-task-act="edit" data-task-id="' + t.id + '">Edit</button>' +
      '<button type="button" role="menuitem" data-task-act="start" data-task-id="' + t.id + '">Start focus</button>' +
      '<button type="button" role="menuitem" data-task-act="duplicate" data-task-id="' + t.id + '">Duplicate</button>' +
      '<button type="button" role="menuitem" data-task-act="done" data-task-id="' + t.id + '">' +
        (t.done ? 'Reopen' : 'Mark done') + '</button>' +
      '<button type="button" role="menuitem" class="danger" data-task-act="delete" data-task-id="' + t.id + '">Delete</button></div>';
    var swipe = !t.done && !opts.future;
    var card = '<div class="' + taskCls + '">' + checkBtn +
      '<div class="grow" data-open-task="' + t.id + '"><h4>' + esc(t.title) + '</h4>' +
      /* no Missed pill: the section header, the amber card and the
         day on the rail already say it, and the pill was crowding
         the meta line until the tag and facts were clipped */
      '<div class="meta">' + (opts.now ? '<span class="pill solid">Next</span>' : '') +
      taskMeta(t, timeLabel, opts) + '</div></div>' +
      playBtn + subToggle + missedBtn + menuBtn + menu + subPanel + '</div>';
    if (swipe) {
      card = '<div class="swipe-wrap" data-swipe-task="' + t.id + '">' +
        '<div class="swipe-bg"><span class="done-l">Done →</span>' +
        '<span class="tom-l">← Tomorrow</span></div>' + card + '</div>';
    }
    return '<div class="' + rowCls + '" data-task-row="' + t.id + '"><span class="rail"><i></i></span>' + card + '</div>';
  }
  function missedEmptyRow() {
    return '<div class="missed-clear"><span class="mc-ic" aria-hidden="true">' +
      '<svg class="ic"><use href="#np-check"/></svg></span>' +
      '<span><h4>All clear</h4><p>Nothing is waiting from yesterday.</p></span></div>';
  }
  function emptyRow(text) {
    return '<div class="trow"><span class="rail"><i></i></span>' +
      '<div class="task future"><div class="grow"><h4>' + esc(text) + '</h4>' +
      '<div class="meta"><span>Nothing here yet</span></div></div></div></div>';
  }
  function renderTasks() {
    var today = todayKey(), tomorrow = addDays(today, 1);
    var open = openTasksOn(today);
    open.sort(taskOrder);
    var done = doneTasksOn(today);
    var missed = missedTasks();
    var tom = store.tasks.filter(function (t) { return t.date === tomorrow && !t.done && !t.parked; }).sort(taskOrder);
    var list = $('#taskList');
    var totallyEmpty = !store.tasks.length && !store.sessions.length &&
      !store.drafts.length && !store.items.courses.length && !store.items.apps.length;
    var openDaily = open.filter(function (t) { return t.src === 'daily-rotation'; }).length;
    /* Bring new tasks lives as the third option in the + menu
       (his word 2026-12-21), not as a wide button under the list;
       its hint says whether a daily slot is actually empty */
    var bringHint = $('#bringDailyHint');
    if (bringHint) bringHint.textContent = openDaily > 0
      ? "After you finish today's tasks"
      : store.dailySetAt ? 'New set ready' : 'Book · CCNA · MCSA';
    if (list) list.innerHTML = (open.length
      ? open.map(function (t, i) { return taskRow(t, { now: i === 0 }); }).join('')
      : emptyRow('No tasks for today — capture one above') +
        (totallyEmpty
          ? '<button type="button" class="btn wide" data-import-data style="margin-top:12px">Import my data — عندك ملف بيانات؟ هاته من هنا</button>'
          : ''));
    var doneList = $('#doneList');
    if (doneList) doneList.innerHTML = done.length
      ? done.map(function (t) { return taskRow(t, { timeLabel: t.doneAt ? pad(new Date(t.doneAt).getHours()) + ':' + pad(new Date(t.doneAt).getMinutes()) : 'Done' }); }).join('')
      : emptyRow('Nothing done yet today');
    var missedList = $('#missedList');
    if (missedList) missedList.innerHTML = missed.length
      ? missed.map(function (t) { return taskRow(t, { missed: true, timeLabel: fmtDay(t.date).split(' ')[0] }); }).join('')
      : missedEmptyRow();
    var tomList = $('#tomList');
    if (tomList) tomList.innerHTML = tom.length
      ? tom.map(function (t) { return taskRow(t, { future: true, timeLabel: fmtDay(tomorrow).split(' ')[0] }); }).join('')
      : emptyRow('Tomorrow is empty so far');
    var total = open.length + done.length;
    var tc = $('#todayCount');
    if (tc) tc.textContent = done.length + ' OF ' + total + ' DONE';
    window.paintSegBar(done.length, total);
    var dm = $('#doneMeta'); if (dm) dm.textContent = done.length + ' DONE TODAY';
    var mm = $('#missedMeta');
    if (mm) {
      mm.textContent = missed.length ? missed.length + ' MISSED' : 'ALL CLEAR';
      mm.dataset.state = missed.length ? 'missed' : 'clear';
    }
    var missedRow = document.querySelector('.missed-add-row');
    if (missedRow) missedRow.dataset.state = missed.length ? 'missed' : 'clear';
    var missedWrap = $('#missedWrap');
    if (missedWrap) {
      missedWrap.classList.toggle('is-clear', !missed.length);
      missedWrap.classList.toggle('has-missed', !!missed.length);
    }
    var missedBulk = $('#missedBulk');
    if (missedBulk) missedBulk.hidden = !missed.length;
    var tm = $('#tomMeta');
    if (tm) {
      var est = tom.reduce(function (a, t) { return a + (Number(t.est) || 0); }, 0);
      tm.textContent = tom.length + (tom.length === 1 ? ' TASK' : ' TASKS') + (est ? ' · ' + fmtMin(est).toUpperCase() : '');
    }
  }
  /* ── task ⇄ course auto-link (his pick 2026-12-21, option 3) ──
     One central link, both directions, every surface: finishing a
     lesson finishes every task linked to it, finishing a linked
     task finishes the lesson (and its sibling tasks), and a task
     that plainly names a course lesson — by course+lesson title,
     tag, or the lesson's video link — is linked automatically
     when the match is unambiguous. Books count too: a pages task
     advances the book, and logging pages past a task's range
     finishes that task. Explicit un-ticks always win over older
     done stamps, so reconcile can never resurrect what he undid. */
  function normLinkText(v) {
    return String(v || '').toLowerCase()
      .replace(/[\u2014\u2013]/g, '-')
      .replace(/[^a-z0-9\u0600-\u06FF]+/g, ' ')
      .replace(/\s+/g, ' ').trim();
  }
  function videoIdOf(url) {
    var m = String(url || '').match(/(?:v=|youtu\.be\/|shorts\/)([\w-]{6,})/);
    return m ? m[1] : '';
  }
  function bookRangeOf(t) {
    var m = String((t && t.title) || '')
      .match(/pages?\s+(\d+)\s*(?:\u2013|\u2014|-|\.\.|to)\s*(\d+)/i);
    return m ? { from: +m[1], to: +m[2] } : null;
  }
  function linkTaskToCourse(t) {
    if (!t) return null;
    var title = normLinkText(t.title), tag = normLinkText(t.tag);
    var vid = videoIdOf(t.link);
    var found = [];
    courses().forEach(function (c) {
      if (!c) return;
      var resolved = t.trackCourseId ? resolveCourseId(t.trackCourseId) : '';
      var courseNamed = (resolved && resolved === c.id) ||
        (tag && tag === normLinkText(c.title)) ||
        (title && normLinkText(c.title) &&
          title.indexOf(normLinkText(c.title)) === 0);
      (c.items || []).forEach(function (item) {
        if (!item || typeof item !== 'object') return;
        var lt = normLinkText(itemTitle(item));
        var byId = t.trackItemId && item.id === t.trackItemId &&
          (!resolved || resolved === c.id);
        var byVideo = vid && vid === videoIdOf(item.url || item.link);
        var byTitle = lt && title && (title === lt ||
          (courseNamed && title.indexOf(lt) >= 0) ||
          (tag && normLinkText(c.title).indexOf(tag) >= 0 &&
            title.indexOf(lt) >= 0));
        if (byId || byVideo || byTitle)
          found.push({ course: c, item: item, strong: !!(byId || byVideo) });
      });
      if (c.type === 'book' && courseNamed && (bookRangeOf(t) || resolved === c.id))
        found.push({ course: c, item: null, strong: resolved === c.id });
    });
    var strong = found.filter(function (f) { return f.strong; });
    var pool = strong.length ? strong : found;
    /* dedupe same course+lesson, then require one clear winner */
    var uniq = {}, list = [];
    pool.forEach(function (f) {
      var k = f.course.id + '|' + (f.item ? f.item.id : '');
      if (!uniq[k]) { uniq[k] = 1; list.push(f); }
    });
    if (list.length !== 1) return null;
    var hit = list[0], changed = false;
    if (t.trackCourseId !== hit.course.id) { t.trackCourseId = hit.course.id; changed = true; }
    var itemId = hit.item ? hit.item.id : '';
    if ((t.trackItemId || '') !== itemId) { t.trackItemId = itemId; changed = true; }
    if (changed) stamp(t);
    return hit;
  }
  function linkedTasksFor(c, item) {
    return store.tasks.filter(function (t) {
      return t && resolveCourseId(t.trackCourseId) === c.id &&
        t.trackItemId === item.id && !(t.date && t.date > todayKey());
    });
  }
  function applyLinkedTaskState(t, done, at) {
    if (!!t.done === !!done) return false;
    t.done = !!done;
    t.doneDate = done ? todayKey() : null;
    t.doneAt = done ? (at || stampNow()) : null;
    if (done) delete t.undoneAt; else t.undoneAt = at || stampNow();
    t.u = Math.max(Number(t.u) || 0, Number(at) || 0) || stampNow();
    if (done && t.repeat && t.repeat !== 'never') rollRepeat(t);
    return true;
  }
  function mirrorLessonToTasks(c, item) {
    var changed = false;
    linkedTasksFor(c, item).forEach(function (t) {
      if (applyLinkedTaskState(t, !!item.done,
        item.done ? item.doneAt : item.undoneAt)) changed = true;
    });
    return changed;
  }
  function setLessonDone(c, item, done) {
    if (!c || !item) return false;
    item.done = !!done;
    item.doneAt = done ? stampNow() : null;
    if (done) delete item.undoneAt; else item.undoneAt = stampNow();
    touchLesson(c, item);
    mirrorLessonToTasks(c, item);
    return true;
  }
  function mirrorBookTask(t, c) {
    var range = bookRangeOf(t);
    if (t.done && !t.bookAdvanced) {
      t.bookPagesFrom = c.pagesDone || 0;
      c.pagesDone = Math.min(c.pagesTotal || 99999, range
        ? Math.max(c.pagesDone || 0, range.to)
        : (c.pagesDone || 0) + (c.bookPace || 8));
      t.bookAdvanced = 1; touchCoursePages(c);
    } else if (!t.done && t.bookAdvanced) {
      c.pagesDone = Math.max(0, t.bookPagesFrom != null
        ? Math.min(c.pagesDone || 0, t.bookPagesFrom)
        : (c.pagesDone || 0) - (c.bookPace || 8));
      t.bookAdvanced = 0; touchCoursePages(c);
    }
  }
  function mirrorTaskToCourse(t) {
    var hit = linkTaskToCourse(t);
    if (!hit) return;
    var c = hit.course, item = hit.item;
    if (!item) {
      if (c.type === 'book') mirrorBookTask(t, c);
      return;
    }
    if (!!item.done !== !!t.done) setLessonDone(c, item, !!t.done);
    else mirrorLessonToTasks(c, item);
  }
  /* Heal mismatches however they arrived (sync merge, old builds,
     widget/bubble, a tick on the other device): auto-link every
     task, then per lesson the latest explicit stamp decides —
     done unless a later explicit un-tick says otherwise. */
  function reconcileTaskCourseLinks() {
    var changed = false;
    store.tasks.forEach(function (t) {
      var before = (t.trackCourseId || '') + '|' + (t.trackItemId || '');
      linkTaskToCourse(t);
      if (before !== (t.trackCourseId || '') + '|' + (t.trackItemId || ''))
        changed = true;
    });
    courses().forEach(function (c) {
      (c.items || []).forEach(function (item) {
        if (!item || typeof item !== 'object') return;
        var linked = linkedTasksFor(c, item);
        if (!linked.length) return;
        var doneAt = item.done ? (Number(item.doneAt) || 0) : 0;
        var undoneAt = !item.done ? (Number(item.undoneAt) || 0) : 0;
        linked.forEach(function (t) {
          if (t.done) doneAt = Math.max(doneAt, Number(t.doneAt) || 0);
          else undoneAt = Math.max(undoneAt, Number(t.undoneAt) || 0);
        });
        var anyDone = !!item.done || linked.some(function (t) { return t.done; });
        var want = anyDone && doneAt >= undoneAt;
        if (!!item.done !== want) {
          item.done = want;
          item.doneAt = want ? (doneAt || stampNow()) : null;
          if (want) delete item.undoneAt;
          else item.undoneAt = undoneAt || stampNow();
          item.u = Math.max(Number(item.u) || 0, doneAt, undoneAt);
          stamp(c); changed = true;
        }
        linked.forEach(function (t) {
          if (applyLinkedTaskState(t, want,
            want ? (doneAt || null) : (undoneAt || null))) changed = true;
        });
      });
      if (c.type === 'book') {
        store.tasks.forEach(function (t) {
          if (resolveCourseId(t.trackCourseId) !== c.id || t.trackItemId) return;
          var range = bookRangeOf(t);
          if (!range) return;
          if (!t.done && (c.pagesDone || 0) >= range.to &&
              !(t.undoneAt && (Number(t.undoneAt) || 0) > (Number(c.pagesU) || 0))) {
            t.bookAdvanced = 1;
            if (applyLinkedTaskState(t, true, Number(c.pagesU) || null))
              changed = true;
          } else if (t.done && !t.bookAdvanced) {
            mirrorBookTask(t, c); changed = true;
          }
        });
      }
    });
    return changed;
  }
  function setTaskDone(t, done) {
    t.done = !!done;
    t.doneDate = done ? todayKey() : null;
    t.doneAt = done ? stampNow() : null;
    /* explicit un-tick stamp, like lessons: merge keeps a finished
       task finished unless he himself un-finished it later */
    if (done) delete t.undoneAt; else t.undoneAt = stampNow();
    stamp(t);
    mirrorTaskToCourse(t);
    if (done && t.repeat && t.repeat !== 'never') rollRepeat(t);
    save(); renderAll();
    toast(done ? 'خلصتها، عاش' : 'رجعتها تاني');
    if (done) buzz('MEDIUM');
  }
  function nextRepeatDate(t) {
    var step = t.repeat === 'weekly' ? 7 : t.repeat === 'every3' ? 3 : 1;
    /* from the later of the scheduled day and the day it was actually done,
       so a late completion lands the next one tomorrow, not in the past */
    var base = t.date || todayKey();
    var doneDay = t.doneDate || todayKey();
    if (doneDay > base) base = doneDay;
    var next = addDays(base, step);
    function skipWeekend(key) {
      var p = key.split('-');
      while ([5, 6].indexOf(new Date(+p[0], +p[1] - 1, +p[2]).getDay()) >= 0) {
        key = addDays(key, 1); p = key.split('-');
      }
      return key;
    }
    if (t.repeat === 'weekdays') next = skipWeekend(next);
    if (next < todayKey()) next = todayKey();
    if (t.repeat === 'weekdays') next = skipWeekend(next);
    return next;
  }
  function rollRepeat(t) {
    if (!t || !t.repeat || t.repeat === 'never') return null;
    var next = nextRepeatDate(t);
    if (t.repeatEnd && next > t.repeatEnd) { t.repeatNextDate = next; return null; }
    t.repeatNextDate = next;
    var exists = store.tasks.some(function (x) { return x.repeatOf === t.id && x.date === next; });
    if (exists) return null;
    var copy = JSON.parse(JSON.stringify(t));
    /* deterministic id: finishing the same repeat on both devices
       creates one next occurrence, not two */
    copy.id = 'rep-' + t.id + '-' + next; copy.date = next; copy.done = false; copy.doneDate = null; copy.doneAt = null; delete copy.undoneAt;
    copy.repeatOf = t.id; copy.repeatNextDate = ''; copy.parked = false; copy.src = '';
    copy.created = now(); stamp(copy);
    (copy.subs || []).forEach(function (s) { s.done = false; s.doneAt = null; delete s.undoneAt; });
    store.tasks.push(copy);
    return copy;
  }
  /* repeating tasks finished through paths that never rolled (widget, bubble,
     course lesson, older builds) get their next occurrence on open/midnight.
     repeatNextDate marks a task as already rolled, so deleting the next
     occurrence never resurrects it here. */
  function ensureRepeats() {
    var floor = addDays(todayKey(), -7), changed = false;
    store.tasks.slice().forEach(function (t) {
      if (t.done && t.repeat && t.repeat !== 'never' && !t.repeatNextDate &&
          (t.doneDate || t.date || '') >= floor) {
        rollRepeat(t);
        if (t.repeatNextDate) { changed = true; }
      }
    });
    if (changed) save();
    return changed;
  }
  function postponeTask(t, when) {
    if (!t) return null;
    var today = todayKey();
    if (when === 'hour') {
      var at = taskDateTime(t);
      var base = at && at.getTime() > now() ? at : new Date(now());
      var moved = new Date(base.getTime() + 3600000);
      t.date = dayKeyOf(moved);
      t.time = pad(moved.getHours()) + ':' + pad(moved.getMinutes());
      if (effectiveRemind(t) === 'none') t.remind = 'start';
    } else if (when === 'tonight') {
      var p = today.split('-');
      var tonight = new Date(+p[0], +p[1] - 1, +p[2], 21, 30, 0);
      if (tonight.getTime() <= now() + 300000) tonight = new Date(tonight.getTime() + 86400000);
      t.date = dayKeyOf(tonight); t.time = '21:30';
      if (effectiveRemind(t) === 'none') t.remind = 'start';
    } else if (when === 'tomorrow' || when === 'nextweek') {
      var from = (t.date && t.date > today) ? t.date : today;
      t.date = addDays(from, when === 'tomorrow' ? 1 : 7);
    } else return null;
    if (t.done) {
      t.done = false; t.doneDate = null; t.doneAt = null;
      t.undoneAt = stampNow();
      mirrorTaskToCourse(t);
    }
    t.schedU = stampNow();
    t.parked = false;
    t.postponeCount = (Number(t.postponeCount) || 0) + 1;
    stamp(t);
    return t;
  }
  function addTask(fields) {
    var t = stamp({
      id: uid('t'), title: fields.title, tag: fields.tag || 'General',
      date: fields.date || todayKey(), notes: fields.notes || '',
      done: false, doneDate: null, subs: fields.subs || [],
      prio: fields.prio || 'medium', est: fields.est || 25,
      kind: fields.kind || '', link: fields.link || '', time: fields.time || '',
      remind: fields.remind || '', repeat: fields.repeat || 'never',
      trackCourseId: fields.trackCourseId || '', trackItemId: fields.trackItemId || '',
      created: now()
    });
    store.tasks.push(t);
    /* auto-link on creation: naming a course lesson (or carrying
       its video link) is enough, and the new task adopts the
       lesson's done state instead of disagreeing with it */
    var hit = linkTaskToCourse(t);
    if (hit && hit.item && hit.item.done)
      applyLinkedTaskState(t, true, hit.item.doneAt);
    save(); renderAll();
    return t;
  }
  function deleteTask(t) {
    store.tasks = store.tasks.filter(function (x) { return x.id !== t.id; });
    tomb('del', t.id);
    save(); renderAll();
  }

  /* ════════════════ RENDER: applications ════════════════ */
  /* One place decides what a row's status says. Rows arrive as 'Applied',
     'applied', 'Submitted' or 'No Response' depending on who wrote them - the
     tracker, an old import, or this app - so every comparison happens in one
     case. */
  function appStatusIs(a, name) {
    return String((a && a.status) || '').trim().toLowerCase() === name;
  }
  function appChip(a) {
    var st = String((a && a.status) || '').trim().toLowerCase();
    if (st === 'rejected' || st === 'interview' || st === 'waiting') return st;
    return 'applied';
  }
  function appStatus(a) {
    if (appStatusIs(a, 'rejected')) return 'rejected';
    if (appStatusIs(a, 'interview')) return 'interview';
    if (a.followUpDate && a.followUpDate <= todayKey()) return 'followup';
    return 'waiting';
  }
  function appType(a) {
    var explicit = String((a && (a.type || a.track)) || '').trim().toLowerCase();
    if (/intern|trainee|co-?op/.test(explicit)) return 'Intern';
    if (/soc|security|cyber/.test(explicit)) return 'SOC';
    if (/it|support|help|service desk/.test(explicit)) return 'IT Support';
    var role = appRole(a) || String((a && a.title) || '');
    if (/(^|[^a-z])(interns?|internships?|trainees?|co-?ops?)([^a-z]|$)/i.test(role)) return 'Intern';
    /* support roles first: a Service Desk Analyst is IT Support,
       the word Analyst alone never makes a job SOC */
    if (/service desk|help ?desk|technical support|it support|desktop support|workplace|system (admin|administrator|engineer)|network (admin|administrator|engineer)|it (specialist|engineer|technician|coordinator)|application support/i.test(role)) return 'IT Support';
    if (/(^|[^a-z])soc([^a-z]|$)|security operations|cyber ?security|information security|security (analyst|engineer|specialist|operations)|vulnerability|threat|incident response|blue team|siem/i.test(role)) return 'SOC';
    return 'IT Support';
  }
  /* which CV went out: his own field when he set it, the title's read otherwise */
  function appCvTag(a) {
    if (a && a.cv) return a.cv;
    return appType(a) === 'SOC' ? 'SOC CV' : 'IT CV';
  }
  /* Internships are a job type to him, but the tracker has no field for one:
     it lives in the role line. Word boundaries matter - a loose "intern"
     drags in every "International" row and gives 12 instead of 10. */
  function appIsIntern(a) {
    var role = appRole(a) || a.title || '';
    return /\b(interns?|internships?|trainees?|co-?ops?)\b/i.test(role);
  }
  function daysAgo(key) {
    if (!key) return null;
    var p = key.split('-'), t = todayKey().split('-');
    return Math.round((new Date(+t[0], +t[1] - 1, +t[2]) - new Date(+p[0], +p[1] - 1, +p[2])) / 864e5);
  }
  /* ── the job tracker mirror ────────────────────────────────
     His applications come from the tracker on the worker, pulled with this
     device's own sync key: GET /apps?k=. No ingest key, nothing to press, and
     a row he adds here stays here - the pull only replaces the rows it brought
     itself, and only when the tracker's revision actually moved. */
  var TRACKER_GAP_MS = 60000;
  var trackerBusy = false, trackerAt = 0;
  function trackerKey() {
    try { return localStorage.getItem('wia.v3.flowkey') || ''; } catch (e) { return ''; }
  }
  function trackerRow(x) {
    var st = String((x && x.status) || '').trim().toLowerCase();
    var date = String((x && x.date) || '').slice(0, 10);
    var ok = /^\d{4}-\d{2}-\d{2}$/.test(date);
    return {
      id: 'trk' + String((x && x.id) || ''),
      title: String((x && x.title) || 'Unknown').trim(),
      sub: String((x && x.sub) || 'Not recorded'),
      status: st,
      track: String((x && x.track) || ''),
      url: (x && x.url) || null,
      appliedDate: ok ? date : '',
      created: ok ? (Date.parse(date + 'T09:00:00') || Date.now()) : Date.now(),
      src: 'tracker',
      u: 1
    };
  }
  /* one short fingerprint of the list the tracker is serving: how many rows and
     which application on which date. The revision on its own is not proof that
     what is on screen is what the server holds: the revision and the rows are
     written separately on the worker, so one read can pair a new revision with
     the list from just before it, and this page would then skip every later
     pull because the number had not moved. Comparing the list heals that. */
  function trackerSig(rows) {
    var parts = (rows || []).map(function (x) { return String((x && x.id) || '') + '|' + String((x && x.date) || '') + '|' + String((x && x.status) || '') + '|' + String((x && x.title) || ''); }).sort();
    var h = 5381;
    var s = parts.join(',');
    for (var i = 0; i < s.length; i++) h = (((h * 33) >>> 0) ^ s.charCodeAt(i)) >>> 0;
    return parts.length + '-' + h.toString(36);
  }
  /* An application he deletes here is remembered on this device instead of being
     read back from the shared delete list. That list also carries the marks the
     old app wrote on 16 December when it wrongly decided a batch of tracker rows
     had been deleted, and honouring those hid 191 of the 205 rows the tracker is
     serving. A delete he makes here still sticks; a delete made elsewhere is the
     other app's business. */
  var APPGONE_KEY = 'wia.v3.appgone';
  function appGone() {
    try { return JSON.parse(localStorage.getItem(APPGONE_KEY) || '{}') || {}; } catch (e) { return {}; }
  }
  function appGoneAdd(id) {
    try { var g = appGone(); g[id] = now(); localStorage.setItem(APPGONE_KEY, JSON.stringify(g)); } catch (e) {}
  }
  function pullTracker(force) {
    var key = trackerKey();
    if (!key || trackerBusy) return Promise.resolve(0);
    /* 2.3.195: one re-pull per device, so the rows the old delete list was
       hiding come back the moment this build lands */
    try {
      if (!localStorage.getItem('wia.fix.trkdel.195')) {
        localStorage.setItem('wia.fix.trkdel.195', '1');
        store.appsRev = 0; store.appsSig = '';
        force = true;
      }
    } catch (e) {}
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return Promise.resolve(0);
    if (!force && Date.now() - trackerAt < TRACKER_GAP_MS) return Promise.resolve(0);
    trackerAt = Date.now();
    trackerBusy = true;
    /* the same transport as the sync: native SyncHttp in the app (the Worker's
       CORS only allows the web origin), plain fetch on the web */
    return syncRequest('/apps?k=' + encodeURIComponent(key), 'GET', '', key)
      .then(function (res) { return res && res.ok ? res.data : null; })
      .then(function (d) {
        var rows = (d && d.rows) || [];
        if (!Array.isArray(rows) || !rows.length) return 0;
        var rev = Number(d.rev) || 0;
        var sig = trackerSig(rows);
        if (rev && rev === (Number(store.appsRev) || 0) && store.appsSig === sig) return 0;
        var mine = (store.items.apps || []).filter(function (a) { return a && a.src !== 'tracker'; });
        /* a row he edited / re-stated / deleted here stays his: the
           tracker pull must not undo the ⋮ popup's save */
        var localById = {};
        (store.items.apps || []).forEach(function (a) { if (a && a.id) localById[a.id] = a; });
        var gone = appGone();
        var pulled = rows.map(trackerRow).filter(function (r) {
          return !gone[r.id];
        }).map(function (r) {
          var local = localById[r.id];
          return local && local.localEdit ? local : r;
        });
        store.items.apps = mine.concat(pulled);
        store.appsRev = rev;
        store.appsSig = sig;
        store.appsAt = Date.now();
        save();
        renderAll();
        return rows.length;
      })
      .catch(function () { return 0; })
      .then(function (n) { trackerBusy = false; return n; });
  }

  /* one line of company, one line of role/source/date, the status pill.
     Everything else (applied date, CV, follow-up, remind) lives in the sheet:
     a hundred and ninety of these should read at a glance, not scroll. */
  /* the tracker packs "role · source" into one sub line; split it once so the
     sheet and the edit form can show and change the two separately */
  function appCompany(a) {
    if (a.company) return a.company;
    var t = String(a.title || '').split(' · ');
    return t.length > 1 ? t.slice(1).join(' · ').trim() : String(a.title || '').trim();
  }
  function appRole(a) {
    if (a.role) return a.role;
    var t = String(a.title || '').split(' · ');
    return t.length > 1 ? t[0].trim() : '';
  }
  function appSource(a) {
    if (a.source) return a.source;
    var p = String(a.sub || '').split(' · ');
    return p.length ? p[p.length - 1].trim() : '';
  }
  function jobCard(a) {
    var st = appStatus(a);
    var applied = a.appliedDate || (a.created ? dayKeyOf(new Date(a.created)) : '');
    var pill = st === 'followup' ? '<span class="pill hot">Follow up</span>'
      : st === 'interview' ? '<span class="pill solid">Interview</span>'
      : st === 'rejected' ? '<span class="pill">Rejected</span>'
      : '<span class="pill pond">Waiting</span>';
    var bits = [];
    if (a.sub) bits.push(a.sub);
    /* the tracker's own sub line often already carries the date; never print it twice */
    if (applied && !/20\d\d/.test(String(a.sub || '')) && String(a.sub || '').indexOf(fmtDay(applied).slice(4).trim()) < 0) bits.push(fmtDay(applied).slice(4).trim());
    var cur = appChip(a);
    /* follow-up state at a glance, from real dates */
    var followLabel = '';
    if (st === 'interview') followLabel = 'Interview — prep next';
    else if (a.followUpDate && st !== 'rejected') {
      var fd = Math.round((new Date(a.followUpDate + 'T12:00:00') - new Date(todayKey() + 'T12:00:00')) / 86400000);
      followLabel = fd < 0 ? 'Follow up — ' + (-fd) + (fd === -1 ? ' day' : ' days') + ' overdue'
        : fd === 0 ? 'Follow up today'
        : fd === 1 ? 'Follow up tomorrow'
        : 'Follow up in ' + fd + ' days';
    }
    var followPill = followLabel ? '<span class="job-follow">' + esc(followLabel) + '</span>' : '';
    var menu = '<div class="app-menu" data-app-menu-panel="' + a.id + '" role="menu" hidden>' +
      '<div class="app-menu-main">' +
      '<button type="button" role="menuitem" data-app-act="edit" data-app-id="' + a.id + '">Edit</button>' +
      '<button type="button" role="menuitem" data-app-act="duplicate" data-app-id="' + a.id + '">Duplicate</button>' +
      '<button type="button" role="menuitem" data-app-act="state" data-app-id="' + a.id + '">Change state<span aria-hidden="true">›</span></button>' +
      '<button type="button" role="menuitem" class="danger" data-app-act="delete" data-app-id="' + a.id + '">Delete</button></div>' +
      '<div class="app-menu-states" hidden>' +
      '<button type="button" class="back" data-app-act="back" data-app-id="' + a.id + '">‹ Change state</button>' +
      ['applied', 'waiting', 'interview', 'rejected'].map(function (s) {
        return '<button type="button" role="menuitemradio" aria-checked="' + (cur === s) +
          '" data-app-state="' + s + '" data-app-id="' + a.id + '">' +
          s.charAt(0).toUpperCase() + s.slice(1) +
          (cur === s ? '<span class="tick" aria-hidden="true">✓</span>' : '') + '</button>';
      }).join('') + '</div></div>';
    return '<div class="job" data-app-id="' + a.id + '" data-app-status="' + st + '" data-app-type="' + appType(a) +
      '" data-app-method="' + esc(a.method || '') + '">' +
      '<div class="top"><div class="grow" style="flex:1;min-width:0" data-app-open="' + a.id + '">' +
      '<h4>' + esc(a.title) + '</h4><p class="job-line">' + esc(bits.join(' · ') || 'Not recorded') + '</p>' + followPill + '</div>' + pill +
      '<button type="button" class="app-dots" data-app-menu="' + a.id + '" aria-haspopup="menu" aria-expanded="false" aria-label="Application options">' +
      '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="12" cy="19" r="1.7"/></svg></button></div>' + menu + '</div>';
  }
  function deleteApp(a) {
    if (!a) return;
    store.items.apps = apps().filter(function (x) { return x.id !== a.id; });
    tomb('adel', a.id);
    if (String(a.id || '').indexOf('trk') === 0) appGoneAdd(a.id);
    save(); renderAll(); toast('اتمسحت');
  }
  function setAppState(a, status) {
    if (!a || ['applied', 'waiting', 'interview', 'rejected'].indexOf(status) < 0) return;
    a.status = status;
    a.statusU = stampNow();
    a.localEdit = true;
    a.log = a.log || [];
    a.log.push({ at: now(), text: 'Status set to ' + status });
    stamp(a); save(); renderAll();
    toast('بقت ' + status);
  }

  function renderJobs() {
    pullTracker(false);
    /* newest application first, always (his word 2026-12-20): the
       tracker stamps every pulled row with the same u, so sorting by
       u shuffled the list. Date first, then the tracker number
       inside that date (later-added first), then creation time —
       the same order the desktop list already used. */
    function appSeq(a) {
      var m = String(a.sub || '').match(/^#(\d+)/) ||
        String(a.id || '').match(/(\d+)$/);
      return m ? Number(m[1]) : 0;
    }
    var all = apps().slice().sort(function (a, b) {
      return String(b.appliedDate || '').localeCompare(String(a.appliedDate || '')) ||
        appSeq(b) - appSeq(a) ||
        (b.created || 0) - (a.created || 0) ||
        String(a.title || '').localeCompare(String(b.title || ''));
    });
    var needs = all.filter(function (a) { return appStatus(a) === 'followup' || appStatus(a) === 'interview'; });
    var waiting = all.filter(function (a) { return appStatus(a) === 'waiting'; });
    var rejected = all.filter(function (a) { return appStatus(a) === 'rejected'; });
    /* no due row, no section: an empty box and two Clear chips were noise */
    var nl = $('#needsList');
    if (nl) nl.innerHTML = needs.length ? needs.map(jobCard).join('') : '';
    var wl = $('#waitList');
    if (wl) wl.innerHTML = waiting.length ? waiting.map(jobCard).join('')
      : '<div class="job"><div class="top"><div class="grow" style="flex:1"><h4>No applications yet</h4><p>Log your first one — follow-up is set for you.</p></div></div></div>';
    /* rejected list is real too — the preview seeded a fake Breadfast
       card here and nothing ever cleared it */
    var rl = $('#rejList');
    if (rl) rl.innerHTML = rejected.length ? rejected.map(jobCard).join('')
      : '<div class="job"><div class="top"><div class="grow" style="flex:1"><h4>None rejected</h4><p>Closed applications land here, kept so you never reapply by mistake.</p></div></div></div>';
    var rc = $('#rejCount'); if (rc) rc.textContent = rejected.length + ' rejected · kept so you never reapply';
    var nc = $('#needsCount'); if (nc) nc.textContent = needs.length ? needs.length + ' TODAY' : 'CLEAR';
    var wc = $('#waitCount'); if (wc) wc.textContent = waiting.length + ' WAITING';
    applyJobFilter();
  }
  /* The chips, the tiles and the three lists all read the same rows through
     this one filter, so the numbers on the Applications screen cannot disagree.
     Nothing here knows about anything but real applications. */
  var jobFilter = { status: 'All', type: 'All', method: 'All' };
  function jobFiltering() {
    return jobFilter.status !== 'All' || jobFilter.type !== 'All' || jobFilter.method !== 'All';
  }
  function jobMatches(a) {
    var st = appStatus(a);
    if (jobFilter.status === 'Active') { if (st === 'rejected') return false; }
    else if (jobFilter.status !== 'All' && st !== jobFilter.status.toLowerCase().replace(' ', '')) return false;
    if (jobFilter.type === 'Intern') { if (!appIsIntern(a)) return false; }
    else if (jobFilter.type !== 'All' && appType(a) !== jobFilter.type) return false;
    if (jobFilter.method !== 'All' && String(a.method || '').toLowerCase() !== jobFilter.method.toLowerCase()) return false;
    return true;
  }
  function jobCount(list, kind, val) {
    if (val === 'All') return list.length;
    if (kind === 'status') {
      return list.filter(function (a) {
        var s = appStatus(a);
        return val === 'Active' ? s !== 'rejected' : s === val.toLowerCase().replace(' ', '');
      }).length;
    }
    if (kind === 'type') {
      if (val === 'Intern') return list.filter(appIsIntern).length;
      return list.filter(function (a) { return appType(a) === val; }).length;
    }
    return list.filter(function (a) { return String(a.method || '').toLowerCase() === val.toLowerCase(); }).length;
  }
  function applyJobFilter() {
    var all = apps();
    /* a picked option that no longer has rows resets itself to All */
    if (jobFilter.status !== 'All' && !jobCount(all, 'status', jobFilter.status)) jobFilter.status = 'All';
    if (jobFilter.type !== 'All' && !jobCount(all, 'type', jobFilter.type)) jobFilter.type = 'All';
    if (jobFilter.method !== 'All' && !jobCount(all, 'method', jobFilter.method)) jobFilter.method = 'All';
    var shown = all.filter(jobMatches);
    var filtering = jobFiltering();
    ['#needsList', '#waitList', '#rejList'].forEach(function (sel) {
      var list = $(sel); if (!list) return;
      var any = false;
      $$('.job', list).forEach(function (el) {
        if (!el.dataset.appId) { el.style.display = filtering ? 'none' : ''; return; }
        var ok = shown.some(function (a) { return a.id === el.dataset.appId; });
        el.style.display = ok ? '' : 'none';
        if (ok) any = true;
      });
      var note = list.querySelector('.app-filter-empty');
      if (note) note.remove();
      /* while a filter is on, an empty section takes no space at all */
      list.style.display = (filtering && !any) ? 'none' : '';
    });
    var none = $('#appFilterNone');
    if (filtering && !shown.length) {
      if (!none) {
        none = document.createElement('p');
        none.id = 'appFilterNone';
        none.className = 'app-filter-empty';
        none.textContent = 'Nothing matches these filters.';
        var panel = $('#appFilters');
        if (panel && panel.parentNode) panel.parentNode.insertBefore(none, panel.nextSibling);
      }
    } else if (none) none.remove();
    /* the tiles and the counts are the whole picture: they say what is there
       before he picks, and the lists below are what the pick narrows */
    var rejectedAll = all.filter(function (a) { return appStatus(a) === 'rejected'; }).length;
    var tt = $('#statTotal'); if (tt) tt.textContent = all.length;
    var ta = $('#statActive'); if (ta) ta.textContent = all.length - rejectedAll;
    var tr = $('#statRejected'); if (tr) tr.textContent = rejectedAll;
    function countFor(kind, val) { return jobCount(all, kind, val); }
    $$('#appFilters .chip').forEach(function (chip) {
      var kind = chip.dataset.kind, val = chip.dataset.filter;
      var label = chip.dataset.label || String(chip.textContent || '').replace(/\s*\d+\s*$/, '').trim();
      chip.innerHTML = esc(label) + '<span class="cnt">' + countFor(kind, val) + '</span>';
      var cur = kind === 'status' ? jobFilter.status : kind === 'type' ? jobFilter.type : jobFilter.method;
      chip.classList.toggle('on', cur === val);
    });
    /* an option that would show nothing is noise, and a whole group with
       nothing in it goes away until a row fills it in again */
    $$('#appFilters .af-row').forEach(function (row) {
      var any = false, shown = 0;
      $$('.chip', row).forEach(function (chip) {
        if (chip.dataset.filter === 'All') { shown++; return; }
        var n = countFor(chip.dataset.kind, chip.dataset.filter);
        chip.style.display = n ? '' : 'none';
        if (n) { any = true; shown++; }
      });
      row.style.display = any ? '' : 'none';
      /* four status chips read better as two even rows than as three and a stray */
      var chips = row.querySelector('.af-chips');
      if (chips && chips.classList.contains('status')) {
        chips.style.gridTemplateColumns = 'repeat(' + (shown <= 4 ? 2 : 3) + ',1fr)';
      }
    });
    var due = apps().some(function (a) { var s = appStatus(a); return s === 'followup' || s === 'interview'; });
    [['#needsList', '#needsCount'], ['#waitList', '#waitCount'], ['#rejList', '#rejCount']].forEach(function (pair) {
      var list = $(pair[0]), head = $(pair[1]);
      if (!list || !head) return;
      var any = $$('.job', list).some(function (el) { return el.style.display !== 'none'; });
      var show = pair[0] === '#needsList' ? (due && (!filtering || any)) : (!filtering || any);
      var sec = head.closest('.sec');
      if (sec) sec.style.display = show ? '' : 'none';
      if (!show) list.style.display = 'none'; else list.style.display = '';
    });
    /* the bar above the panel says what is picked, and Clear wakes up */
    var picked = [jobFilter.status, jobFilter.type, jobFilter.method].filter(function (v) { return v !== 'All'; });
    var sum = $('#appFilterSum'); if (sum) sum.textContent = picked.length ? picked.join(' · ') : 'All applications';
    var badge = $('#appFilterBadge'); if (badge) { badge.hidden = !picked.length; badge.textContent = picked.length; }
    var clearBtn = $('#appFilterClear'); if (clearBtn) clearBtn.disabled = !picked.length;
  }
  function setJobFilter(status, type, method) {
    jobFilter.status = status || 'All';
    jobFilter.type = type || 'All';
    jobFilter.method = method || 'All';
    applyJobFilter();
  }


  /* ════════════════ RENDER: courses ════════════════ */
  function itemTitle(i) {
    if (typeof i === 'string') return i.trim();
    if (!i) return '';
    return String(i.title || i.name || i.t || i.text || '').trim();
  }
  function courseItems(c) {
    return (Array.isArray(c && c.items) ? c.items : []).filter(function (i) { return itemTitle(i); });
  }
  /* The lesson whose turn it is follows the COURSE's own order —
     the numbers inside video names are just names, not the order
     (his words 2026-12-20: «دي أسماء الفيديوهات مش ترتيب» and
     «التاسك اللي عليه الدور كومبيوتر أكاونت رقم 19»). So the
     turn is the first unfinished lesson AFTER the furthest one he
     has finished in course order: 17-MCSA Add Users done means
     19-MCSA Computer Account is next, even though the earlier
     15-MCSA Join Domain was never ticked. Skipped lessons only
     come back once the end of the course is reached. */
  function nextLessonIdx(items) {
    var lastDone = -1;
    items.forEach(function (i, ix) { if (i && i.done) lastDone = ix; });
    for (var ix = lastDone + 1; ix < items.length; ix++)
      if (!(items[ix] && items[ix].done)) return ix;
    for (var j = 0; j < items.length; j++)
      if (!(items[j] && items[j].done)) return j;
    return -1;
  }
  function nextLesson(c) {
    var items = courseItems(c), ix = nextLessonIdx(items);
    return ix >= 0 ? items[ix] : null;
  }
  var playlistRepairTried = {};
  function repairCourseLessons(c) {
    if (!c || c.type === 'book') return;
    /* lessons already there but none carries its video link (older
       pulls kept titles only): pull once more so each lesson row
       can offer its open-video icon; done/id/notes are preserved
       by pullPlaylist's title matching */
    var have = courseItems(c);
    if (have.length && have.some(function (i) { return i.url || i.link; })) return;
    if (!/[?&]list=[\w-]+/.test(c.link || c.sub || '')) return;
    if (playlistRepairTried[c.id]) return;
    playlistRepairTried[c.id] = true;
    if (!c.link && c.sub) c.link = c.sub;
    pullPlaylist(c);
  }
  function coursePct(c) {
    if (c.type === 'book' && c.pagesTotal) return Math.min(100, Math.round((c.pagesDone || 0) / c.pagesTotal * 100));
    var items = courseItems(c);
    if (items.length) return Math.round(items.filter(function (i) { return i && i.done; }).length / items.length * 100);
    return Math.max(0, Math.min(100, Math.round(Number(c.progress) || 0)));
  }
  function courseNext(c) {
    if (c.type === 'book') return 'Page ' + (c.pagesDone || 0) + ' of ' + (c.pagesTotal || '?') + ' · ' + (c.bookPace || 8) + ' pages/day';
    var items = courseItems(c);
    var next = items[nextLessonIdx(items)];
    if (!items.length) {
      repairCourseLessons(c);
      var sub = String(c.sub || '').trim();
      return sub && !/^https?:\/\//.test(sub) ? sub : 'Lessons are on their way from the playlist';
    }
    if (!next) return 'Finished · ' + items.length + ' lessons';
    return 'Next: ' + itemTitle(next);
  }
  /* One definition of a course's progress / next lesson / list
     order for BOTH layouts. The desktop used to compute its own
     pct and sort (rotation first, then pct, then title, paged 10
     at a time) while the phone showed store order, active then
     finished — so the same courses looked like different lists
     (his words 2026-12-21: «الكورسات عالموبايل مختلفة عن اللي
     ظاهرة على الديسكتوب»). Desktop now reads these. */
  function courseInfo(c) {
    var items = courseItems(c);
    var done = items.filter(function (i) { return i && i.done; }).length;
    var nextItem = nextLesson(c);
    if (c.type === 'book' && Number(c.pagesTotal) > 0) {
      var pd = Math.min(Number(c.pagesDone) || 0, Number(c.pagesTotal));
      return { pct: coursePct(c), done: pd, total: Number(c.pagesTotal),
        next: pd < Number(c.pagesTotal) ? 'page ' + (pd + 1) : null,
        nextItem: nextItem };
    }
    return { pct: coursePct(c), done: done, total: items.length,
      next: nextItem ? itemTitle(nextItem) : null, nextItem: nextItem };
  }
  function coursesOrdered() {
    var all = courses().slice();
    return all.filter(function (c) { return coursePct(c) < 100; })
      .concat(all.filter(function (c) { return coursePct(c) >= 100; }));
  }
  function ring(p) {
    var circ = 2 * Math.PI * 24;
    return '<span class="pct-ring"><svg width="50" height="50" viewBox="0 0 56 56">' +
      '<circle cx="28" cy="28" r="24" fill="none" style="stroke:var(--ringtrack,#e2e9e4)" stroke-width="6"/>' +
      '<circle cx="28" cy="28" r="24" fill="none" style="stroke:var(' + (p >= 60 ? '--pond2' : '--amber') + ')" stroke-width="6" stroke-linecap="round" stroke-dasharray="' + circ.toFixed(1) + '" stroke-dashoffset="' + (circ * (1 - p / 100)).toFixed(1) + '"/></svg>' +
      '<b>' + p + '%</b></span>';
  }
  var openCourseId = null;
  function courseForecast(c) {
    if (c.type === 'book' && c.pagesTotal) {
      var days = Math.ceil(Math.max(0, c.pagesTotal - (c.pagesDone || 0)) / (c.bookPace || 8));
      return days ? 'in about ' + days + ' days at your pace' : 'finished';
    }
    var items = courseItems(c);
    var left = items.filter(function (i) { return !(i && i.done); }).length;
    if (!items.length) return 'at your pace';
    if (!left) return 'finished';
    var recent = store.sessions.filter(function (x) { return x.date >= addDays(todayKey(), -28); });
    var perDay = recent.length / 28;
    return perDay > 0 ? 'in about ' + Math.max(1, Math.round(left / perDay)) + ' days at your pace'
      : left + ' lessons left';
  }
  var detailCourseId = null;
  function lessonRowHtml(c, item, idx, nextId) {
    var isNext = item.id === nextId;
    /* one status line only: the number inside the video's name is
       its name, not its place, so no LESSON n and no side number
       arguing with it. The circle is a done-toggle in every row —
       a play glyph there promised playback it never did; Resume
       below is the play control. */
    var status = item.done ? 'DONE' : isNext
      ? 'NEXT UP' + (item.posSec ? ' · RESUME ' + Math.floor(item.posSec / 60) + ':' + pad(item.posSec % 60) : '')
      : '';
    if (item.sub) status += (status ? ' · ' : '') + esc(item.sub);
    return '<div class="video' + (item.done ? ' done' : isNext ? ' now' : '') + '">' +
      '<button type="button" class="stop" data-lesson-toggle="' + c.id + '|' + item.id + '" aria-label="' +
      (item.done ? 'Mark lesson not done' : 'Mark lesson done') + '">' +
      '<svg class="ic" aria-hidden="true"><use href="#np-check"/></svg></button>' +
      '<span class="grow"><h5>' + esc(itemTitle(item)) + '</h5>' +
      (status ? '<p>' + status + '</p>' : '') + '</span>' +
      ((item.url || item.link) ? '<button type="button" class="add-task" data-lesson-open="' + c.id + '|' + item.id + '" aria-label="Open lesson video"><svg class="ic" aria-hidden="true"><use href="#np-play"/></svg></button>' : '') +
      (item.done ? '' : '<button type="button" class="add-task" data-lesson-task="' + c.id + '|' + item.id + '" aria-label="Add lesson to today\'s tasks"><svg class="ic" aria-hidden="true"><use href="#np-plus"/></svg></button>') +
      '</div>';
  }
  function courseBodyHtml(c, full) {
    repairCourseLessons(c);
    /* no progress bar here: the ring in the header already says
       the percentage, and saying it twice made the card heavy */
    var body = '';
    if (full) {
      body += '<div class="course-tools"><label class="daily-toggle">Daily <button type="button" class="toggle' +
        (c.dailyTrack != null ? ' on' : '') + '" data-course-daily-real="' + c.id + '" aria-label="Toggle course in Daily rotation"></button></label>' +
        '<span class="grow"></span>' +
        '<button type="button" class="mini" data-course-edit-real="' + c.id + '">Edit</button>' +
        '<button type="button" class="mini" data-course-del-real="' + c.id + '">Delete</button></div>';
    }
    var allBtn = '';
    if (c.type === 'book') {
      body += '<div class="notes-box"><p class="small-note">Page ' + (c.pagesDone || 0) + ' of ' + (c.pagesTotal || '?') +
        ' · pace ' + (c.bookPace || 8) + ' pages/day' +
        (c.pagesTotal ? ' · about ' + Math.max(1, Math.ceil((c.pagesTotal - (c.pagesDone || 0)) / (c.bookPace || 8))) + ' days left' : '') + '</p>' +
        '<div class="comp-add"><input type="number" min="1" placeholder="Pages read now…" data-book-pages="' + c.id + '" aria-label="Pages read">' +
        '<button type="button" class="mini hot" data-book-add="' + c.id + '">Log pages</button></div></div>';
    } else if (courseItems(c).length) {
      var validItems = courseItems(c);
      var nextIdx = nextLessonIdx(validItems);
      var nextId = nextIdx >= 0 ? validItems[nextIdx].id : null;
      var start = full ? 0 : (nextIdx >= 0 ? nextIdx : Math.max(0, validItems.length - 5));
      var shown = full ? validItems : validItems.slice(start, start + 5);
      body += '<div class="playlist">' + shown.map(function (item, k) {
        return lessonRowHtml(c, item, start + k, nextId);
      }).join('') + '</div>';
      if (!full && validItems.length > shown.length) {
        allBtn = '<button type="button" class="btn course-act ghost" data-course-open="' + c.id + '"><span>All ' +
          validItems.length + ' lessons</span></button>';
      }
      if (full) {
        var notes = [];
        validItems.forEach(function (item) { ((item && item.notes) || []).forEach(function (n) { notes.push({ item: item, n: n }); }); });
        body += '<div class="notes-box"><div class="sec" style="margin:8px 0 2px"><h3 style="font-size:13.5px">Companion notes</h3><span>' + notes.length + ' SAVED</span></div>' +
          '<div>' + (notes.length ? notes.slice(-6).map(function (x) {
            return '<div class="note-line"><span class="t">' + Math.floor((x.n.sec || 0) / 60) + ':' + pad((x.n.sec || 0) % 60) + '</span><p>' + esc(x.n.text) + '</p></div>';
          }).join('') : '<p class="small-note">No companion notes yet — add one while you watch.</p>') + '</div>' +
          '<div class="comp-add"><input type="text" placeholder="Note at this moment…" data-comp-input="' + c.id + '" aria-label="Companion note">' +
          '<button type="button" class="mini hot" data-comp-add="' + c.id + '">Add</button></div></div>';
      }
    } else {
      repairCourseLessons(c);
      body += '<p class="small-note">Lessons are on their way from the playlist.</p>';
    }
    var nextItem = nextLesson(c);
    /* his ask 2026-12-20: the two buttons small, side by side,
       words centred in the button — not two full-width slabs */
    body += '<div class="course-acts">' + allBtn +
      '<button type="button" class="btn course-act" data-course-resume="' + c.id + '">' +
      '<svg class="ic sm" aria-hidden="true"><use href="#np-play"/></svg><span>Resume' +
      (nextItem && nextItem.posSec ? ' at ' + Math.floor(nextItem.posSec / 60) + ':' + pad(nextItem.posSec % 60) : '') +
      '</span></button></div>';
    return body;
  }
  function courseCard(c) {
    var p = coursePct(c);
    var open = openCourseId === c.id;
    return '<div class="course' + (open ? ' open' : '') + '" data-course-id="' + c.id + '">' +
      '<div class="chead"><button type="button" class="chead-main" data-course-open="' + c.id + '" aria-label="Open course">' + ring(p) +
      '<span class="grow"><h4>' + esc(c.title) + '</h4><p class="next">' + esc(courseNext(c)) + '</p></span></button>' +
      '<button type="button" class="chev-btn" data-course-head="' + c.id + '" aria-expanded="' + open + '" aria-label="Preview next lessons">' +
      '<svg class="ic chev" aria-hidden="true"><use href="#np-chev"/></svg></button></div>' +
      '<div class="cbody">' + courseBodyHtml(c, false) + '</div></div>';
  }
  function renderCourseDetail() {
    var el = document.getElementById('courseDetail');
    if (!detailCourseId) { if (el) el.remove(); return; }
    detailCourseId = resolveCourseId(detailCourseId);
    var c = findCourse(detailCourseId);
    if (!c) { detailCourseId = null; if (el) el.remove(); return; }
    if (!el) {
      el = document.createElement('div');
      el.id = 'courseDetail';
      document.body.appendChild(el);
    }
    var p = coursePct(c);
    var items = courseItems(c);
    var done = items.filter(function (i) { return i && i.done; }).length;
    el.innerHTML = '<div class="cd-head"><button type="button" class="iconbtn" data-course-detail-back aria-label="Back to courses">' +
      '<svg class="ic" style="transform:rotate(180deg)" aria-hidden="true"><use href="#np-chev"/></svg></button>' +
      '<span class="grow"><h3>' + esc(c.title) + '</h3><p>' + esc(courseNext(c)) + '</p></span>' + ring(p) + '</div>' +
      '<p class="cd-sub">' + (c.type === 'book' ? 'Book track' : done + ' of ' + items.length + ' lessons done') +
      ' · Finish: ' + esc(courseForecast(c)) + '</p>' +
      '<div class="course open cd-card"><div class="cbody" style="display:block">' + courseBodyHtml(c, true) + '</div></div>';
    el.scrollTop = el._keepScroll || 0;
  }
  function openCourseDetail(id) {
    detailCourseId = resolveCourseId(id);
    renderCourseDetail();
    /* the server doc is the truth; opening a course pulls it so
       progress ticked on the laptop is here before he reads it */
    guard('courseOpenSync', function () { syncNow({ liveCheck: true }); });
    var el = document.getElementById('courseDetail');
    if (el) el.scrollTop = 0;
  }
  function closeCourseDetail() {
    detailCourseId = null;
    renderCourseDetail();
  }
  function renderCourses() {
    var det = document.getElementById('courseDetail');
    if (det) det._keepScroll = det.scrollTop;
    var all = courses();
    var active = all.filter(function (c) { return coursePct(c) < 100; });
    var finished = all.filter(function (c) { return coursePct(c) >= 100; });
    var tc = $('#trackCount'); if (tc) tc.textContent = active.length + ' ACTIVE';
    var cs = $('#coursesSub');
    if (cs) cs.textContent = all.length
      ? active.length + ' active track' + (active.length === 1 ? '' : 's') + '. Open one to see where you stand and resume.'
      : 'No tracks yet — add your first course above.';
    var list = $('#courseList');
    if (list) list.innerHTML = active.length ? active.map(courseCard).join('')
      : '<p class="small-note">Nothing here yet — paste a playlist link above and lessons pull in order.</p>';
    var finCount = $('#finishedCount');
    if (finCount) finCount.textContent = finished.length + ' FINISHED';
    var finList = $('#finishedList');
    if (finList) {
      finList.innerHTML = finished.length ? finished.map(function (c) {
        return '<button type="button" class="finished" data-course-open="' + c.id + '"><span class="ri"><svg class="ic" aria-hidden="true"><use href="#np-check"/></svg></span>' +
          '<span class="grow"><h4>' + esc(c.title) + '</h4><p>' +
          (courseItems(c).length ? courseItems(c).length + (courseItems(c).length === 1 ? ' lesson' : ' lessons') : 'Completed') + '</p></span></button>';
      }).join('') : '<div class="finished"><span class="ri"><svg class="ic" aria-hidden="true"><use href="#np-check"/></svg></span>' +
        '<span class="grow"><h4>None finished yet</h4><p>Finished tracks land here.</p></span></div>';
    }
    renderCourseDetail();
  }

  /* ════════════════ RENDER: drafts (vault) ════════════════ */
  var draftFilter = 'All', draftSort = 'pinned';
  /* 2026-12-22: he asked for many specialised vault categories
     (electronics, medical, hair, vitamins...) — the old five stay
     first so existing drafts keep their place, specialised ones
     follow, then his own custom categories. */
  var DRAFT_CATS = ['Study', 'Buy', 'Later', 'Ideas', 'Career',
    'Electronics', 'Medical', 'Hair', 'Vitamins', 'Skin care', 'Gym',
    'Clothes', 'Shop stock', 'Makeup', 'Perfume', 'Home', 'Money',
    'Tech', 'Security'];
  var CAT_ICONS = { Study: 'np-book', Buy: 'np-bag', Later: 'np-bookmark',
    Ideas: 'np-bulb', Career: 'np-brief', Electronics: 'np-zap',
    Medical: 'np-activity', Hair: 'np-sun', Vitamins: 'np-flame',
    'Skin care': 'np-snow', Gym: 'np-target', Clothes: 'np-bag',
    'Shop stock': 'np-grid', Makeup: 'np-palette', Perfume: 'np-bubble',
    Home: 'np-bookmark', Money: 'np-award', Tech: 'np-phone',
    Security: 'np-shield' };
  function draftCats() {
    var base = DRAFT_CATS.slice();
    var del = store.draftCatDel || {};
    var catStamp = Number((store.setU || {}).draftCats) || 0;
    (settings().draftCats || []).forEach(function (c) {
      if (base.indexOf(c) < 0 && !(Number(del[c]) > catStamp)) base.push(c);
    });
    drafts().forEach(function (d) {
      if (d.cat && base.indexOf(d.cat) < 0
          && !(Number(del[d.cat]) > catStamp)) base.push(d.cat);
    });
    return base;
  }
  function deleteDraftCat(name) {
    if (!name || DRAFT_CATS.indexOf(name) >= 0) return false;
    store.draftCatDel = store.draftCatDel || {};
    store.draftCatDel[name] = stampNow();
    settings().draftCats = (settings().draftCats || [])
      .filter(function (c) { return c !== name; });
    if (draftFilter === name) draftFilter = 'All';
    save(); renderDrafts();
    toast('اتمسح تخصص ' + name);
    return true;
  }
  function draftWhen(d) {
    var at = d.at || d.u || d.created;
    if (!at) return '';
    var key = logicalDayKeyOf(new Date(at));
    if (key === todayKey()) return 'TODAY ' + pad(new Date(at).getHours()) + ':' + pad(new Date(at).getMinutes());
    if (key === addDays(todayKey(), -1)) return 'YESTERDAY';
    return fmtDay(key).slice(4).toUpperCase();
  }
  function draftPhoto(d) {
    var v = d && (d.photo || d.src);
    return (typeof v === 'string' && /^data:image\//.test(v)) ? v : '';
  }
  /* tap a draft photo: the whole picture, full screen, nothing cropped */
  function openPhotoViewer(src) {
    if (!src) return;
    var old = document.getElementById('photoViewer');
    if (old) old.remove();
    var v = document.createElement('div');
    v.id = 'photoViewer';
    v.className = 'photo-viewer';
    v.setAttribute('role', 'dialog');
    v.setAttribute('aria-label', 'Photo');
    v.innerHTML = '<img src="' + src + '" alt="">' +
      '<button type="button" class="photo-viewer-x" aria-label="Close photo">' +
      '<svg class="ic" aria-hidden="true"><use href="#np-x"/></svg></button>';
    v.addEventListener('click', function () { v.remove(); });
    document.body.appendChild(v);
  }
  /* pick a normal photo, shrink it so localStorage can hold it,
     hand back a data URL that lives on the draft itself */
  function pickDraftPhoto(cb) {
    var input = document.createElement('input');
    input.type = 'file'; input.accept = 'image/*';
    input.style.display = 'none';
    document.body.appendChild(input);
    input.onchange = function () {
      var file = input.files && input.files[0];
      input.remove();
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function () {
        var img = new Image();
        img.onload = function () {
          var max = 1024, w = img.naturalWidth, h = img.naturalHeight;
          var scale = Math.min(1, max / Math.max(w, h));
          var cv = document.createElement('canvas');
          cv.width = Math.max(1, Math.round(w * scale));
          cv.height = Math.max(1, Math.round(h * scale));
          var ctx = cv.getContext('2d');
          ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
          ctx.drawImage(img, 0, 0, cv.width, cv.height);
          var url = cv.toDataURL('image/jpeg', 0.78);
          /* photos ride the server doc now: keep each one light
             enough that sync stays fast on both devices */
          if (url.length > 700000) url = cv.toDataURL('image/jpeg', 0.6);
          cb(url, file.name);
        };
        img.onerror = function () { toast('الصورة ما اتفتحتش — جرّب صورة تانية'); };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    };
    input.click();
  }
  function renderDrafts() {
    var all = drafts().filter(function (d) { return !d.archivedAt; });
    var archived = drafts().filter(function (d) { return d.archivedAt; });
    var pinned = all.filter(function (d) { return d.pinned; });
    var stats = $$('[data-screen="drafts"] .stats > div b');
    if (stats[0]) stats[0].textContent = all.length;
    if (stats[1]) stats[1].textContent = pinned.length;
    if (stats[2]) stats[2].textContent = archived.length;
    var dc = $('#draftCount'); if (dc) dc.textContent = all.length + ' KEPT';
    var kept = $$('[data-screen="drafts"] .sec span').filter(function (s) { return /KEPT/.test(s.textContent); })[0];
    if (kept) kept.textContent = all.length + ' KEPT';
    var archSpan = $$('[data-screen="drafts"] .sec span, [data-screen="drafts"] .oneline p').filter(function (s) { return /ITEMS|Archived/.test(s.textContent); });
    archSpan.forEach(function (s) { if (/ITEMS/.test(s.textContent)) s.textContent = archived.length + ' ITEMS'; });
    var list = all.filter(function (d) {
      return draftFilter === 'All' || (draftFilter === 'Pinned' ? d.pinned : d.cat === draftFilter);
    }).sort(function (a, b) {
      if (draftSort === 'newest') return (b.at || b.u || 0) - (a.at || a.u || 0);
      if (draftSort === 'oldest') return (a.at || a.u || 0) - (b.at || b.u || 0);
      return (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || (b.u || 0) - (a.u || 0);
    });
    var box = $('#draftList');
    if (box) box.innerHTML = list.length ? list.map(function (d) {
      var cat = d.cat || 'Later';
      return '<button type="button" class="draft" data-draft-id="' + d.id + '"><span class="top">' +
        (d.pinned ? '<svg class="ic sm pin-ic" aria-hidden="true"><use href="#np-pin"/></svg>' : '') +
        '<span class="pill cat-' + esc(cat.toLowerCase()) + '"><svg class="ic" aria-hidden="true"><use href="#' + (CAT_ICONS[cat] || 'np-note') + '"/></svg>' + esc(cat) + '</span>' +
        '<span class="when">' + draftWhen(d) + '</span></span>' +
        (draftPhoto(d) ? '<img class="draft-photo" data-draft-photo="' + d.id + '" src="' + draftPhoto(d) + '" alt="">' : '') +
        '<h4>' + esc(d.name || d.title || 'Untitled') + '</h4><p>' + esc(d.note || d.link || '') + '</p></button>';
    }).join('') : '<p class="small-note">Nothing here yet. Tap +.</p>';
    renderDraftFilterChips();
    /* preview script recounts from its example array; re-assert real counts */
    var assertCounts = function () {
      var dk = $('#draftKept'); if (dk) dk.textContent = all.length;
      var dp = $('#draftPinned'); if (dp) dp.textContent = pinned.length;
      var da = $('#draftArchived'); if (da) da.textContent = archived.length;
      var dc2 = $('#draftCount'); if (dc2) dc2.textContent = all.length + ' KEPT';
      var ac = $('#archiveCount'); if (ac) ac.textContent = archived.length + (archived.length === 1 ? ' ITEM' : ' ITEMS');
    };
    assertCounts();
    setTimeout(assertCounts, 60);
  }
  /* 2026-12-22: he called the 19-chip wall ugly ('شكل الفلتر
     بشع') — the filter is now a calm grouped list: All/Pinned
     on top, then Essentials / Body & care / Shop & life / his
     own, each row icon + name + honest count, empty ones quiet. */
  var DRAFT_GROUPS = [
    ['Essentials', ['Study', 'Buy', 'Later', 'Ideas', 'Career']],
    ['Body & care', ['Medical', 'Hair', 'Vitamins', 'Skin care', 'Gym', 'Makeup', 'Perfume']],
    ['Shop & life', ['Electronics', 'Clothes', 'Shop stock', 'Home', 'Money', 'Tech', 'Security']]
  ];
  function renderDraftFilterChips() {
    var box = $('#draftFilters'); if (!box) return;
    var live = drafts().filter(function (d) { return !d.archivedAt; });
    function count(c) {
      return c === 'All' ? live.length
        : c === 'Pinned' ? live.filter(function (d) { return d.pinned; }).length
        : live.filter(function (d) { return (d.cat || 'Later') === c; }).length;
    }
    function row(c) {
      var n = count(c), on = draftFilter === c;
      var customCat = DRAFT_CATS.indexOf(c) < 0 && c !== 'All' && c !== 'Pinned';
      var icon = c === 'All' ? 'np-grid' : c === 'Pinned' ? 'np-pin'
        : (CAT_ICONS[c] || 'np-note');
      return '<button type="button" class="chip df-cat' + (on ? ' on' : '') +
        (n === 0 && !on ? ' zero' : '') + '" data-draft-filter="' + esc(c) +
        '" data-filter="' + esc(c) + '" data-label="' + esc(c) +
        '" aria-pressed="' + (on ? 'true' : 'false') + '">' +
        '<span class="df-ic"><svg class="ic" aria-hidden="true"><use href="#' + icon + '"/></svg></span>' +
        '<span class="df-name">' + esc(c) + '</span>' +
        (on ? '<svg class="ic df-check" aria-hidden="true"><use href="#np-check"/></svg>' : '') +
        '<span class="cnt">' + n + '</span>' +
        (customCat ? '<span class="df-del" data-draft-delcat="' + esc(c) +
          '" role="button" aria-label="Delete category ' + esc(c) + '">×</span>' : '') +
        '</button>';
    }
    var custom = draftCats().filter(function (c) { return DRAFT_CATS.indexOf(c) < 0; });
    var groups = DRAFT_GROUPS.concat(custom.length ? [['Yours', custom]] : []);
    box.innerHTML =
      '<div class="df-top">' + row('All') + row('Pinned') +
      '<button type="button" class="df-new" data-draft-newcat aria-label="New category">' +
      '<span class="df-ic"><svg class="ic" aria-hidden="true"><use href="#np-plus"/></svg></span>' +
      '<span class="df-name">New</span></button></div>' +
      groups.map(function (g) {
        return '<div class="df-group"><div class="df-glbl">' + esc(g[0]) + '</div>' +
          '<div class="df-grid">' + g[1].map(row).join('') + '</div></div>';
      }).join('');
    renderCaptureCats();
  }
  /* quick-capture category chips follow the same list, so a new
     specialised category is pickable the moment it exists */
  function renderCaptureCats() {
    var box = $('#captureCat'); if (!box) return;
    var sel = box.querySelector('.on-v, .on');
    var cur = sel ? sel.textContent.trim() : 'Later';
    box.innerHTML = draftCats().map(function (c) {
      return '<button type="button" class="chip' + (c === cur ? ' on-v' : '') + '">' + esc(c) + '</button>';
    }).join('');
  }
  /* his own category: named once, saved in settings (syncs like
     every setting), then it behaves like any built-in one */
  function openNewDraftCatSheet(onDone) {
    var body = makeSheet('newdraftcat', 'New category',
      'سمّي التخصص اللي ناقصك — هيظهر في الفلاتر وتصنيف الدرافتس.');
    body.innerHTML =
      '<div class="field"><label for="ndcName">Category name</label>' +
      '<input type="text" id="ndcName" maxlength="24" placeholder="زي: ساعات، عطور، قطع غيار…"></div>' +
      '<button type="button" class="btn wide" id="ndcAdd" style="margin-top:14px">Add category</button>';
    if (window.__openSheet) window.__openSheet('newdraftcat');
    setTimeout(function () { var i = $('#ndcName'); if (i) i.focus(); }, 80);
    $('#ndcAdd').onclick = function () {
      var name = ($('#ndcName').value || '').trim().replace(/\s+/g, ' ');
      if (!name) { toast('سمّي التخصص الأول'); return; }
      var existing = draftCats().filter(function (c) {
        return c.toLowerCase() === name.toLowerCase();
      })[0];
      if (existing) name = existing;
      else {
        settings().draftCats = (settings().draftCats || []).concat([name]);
        stampSetting('draftCats'); /* newer than any tombstone: revives it */
      }
      save(); closeSheets();
      toast('بقى عندك تخصص ' + name);
      if (onDone) onDone(name);
      else { draftFilter = name; renderDrafts(); }
    };
  }

  /* ════════════════ RENDER: daily ════════════════ */
  var recallIdx = 0;
  function noteQ(d) { return (d.en && d.en.term) || d.title || 'Note'; }
  function noteA(d) {
    if (d.en) return [d.en.def, (d.en.points || []).join(' · '), d.en.example].filter(Boolean).join(' — ');
    return d.body || d.sub || '';
  }
  /* ── Daily card writing ──
     His screenshot (2026-12-20) showed one dense paragraph where
     Arabic and English dragged each other around: «طريقة الكتابة
     والعرض مش بتفهمني». Cards now render as one clear question
     (options / log lines separated) and a structured answer —
     small Arabic headings, bullets, field chips, code/log blocks —
     with every Latin run isolated in its own bidi island so the
     reading order never flips. Content itself is untouched,
     except quiz answers: 78 extracted answers name a wrong option
     before «ليه X؟», so the correct option text is taken from the
     question's own options under the letter the explanation uses. */
  function qaDir(t) {
    var ar = (String(t).match(/[؀-ۿ]/g) || []).length;
    var en = (String(t).match(/[A-Za-z]/g) || []).length;
    return (ar >= 8 && ar / Math.max(1, ar + en) > 0.3) || ar >= en ? 'rtl' : 'ltr';
  }
  function qaInline(t) {
    return esc(String(t == null ? '' : t)).replace(
      /(?:\()?[A-Za-z0-9][A-Za-z0-9 _.\-\/\\:|=+&lt;&gt;#@%$&amp;*()[\]{}'&quot;;,~^!?·]*/g,
      function (m) {
        var trail = '';
        var mm = m.match(/^(.*?)(\s+)$/);
        if (mm && /[A-Za-z0-9)\]}]$/.test(mm[1])) { m = mm[1]; trail = mm[2]; }
        if (!/[A-Za-z]/.test(m) && !/^\d{3,}$/.test(m.trim())) return m + trail;
        return '<bdi class="qa-ltr" dir="ltr">' + m + '</bdi>' + trail;
      });
  }
  function qaSentences(t) {
    var parts = String(t).match(/[^.؟!]+(?:[.؟!]+|$)/g) || [String(t)];
    return parts.map(function (p) { return p.trim(); }).filter(Boolean);
  }
  function qaListItems(t) {
    t = String(t).trim();
    if (!t) return [];
    var numbered = t.split(/\s(?=\d+\)\s)/).filter(Boolean);
    if (numbered.length > 1 && /^\d+\)/.test(numbered[0].trim()))
      return numbered.map(function (p) { return p.replace(/^\d+\)\s*/, '').trim(); });
    var marked = t.split(/\s*[•□]\s*/).filter(Boolean);
    if (marked.length > 1) return marked.map(function (p) { return p.trim(); });
    if (t.length > 170) {
      var s = qaSentences(t);
      if (s.length > 1) return s;
    }
    return [t];
  }
  function qaBodyHtml(t, opts) {
    opts = opts || {};
    var items = qaListItems(t);
    if (items.length === 1 && !opts.forceList)
      return '<p dir="' + qaDir(items[0]) + '">' + qaInline(items[0]) + '</p>';
    var tag = opts.ordered ? 'ol' : 'ul';
    return '<' + tag + '>' + items.map(function (it) {
      /* «الحساب: شرح» / «Logon Type 3: شرح» — bold the lead-in so
         each bullet scans in one glance */
      var m = it.match(/^([^:：]{2,42})[:：]\s+(.+)$/);
      var inner = qaInline(it);
      if (m && !/^\d+$/.test(m[1].trim()) && m[1].indexOf('http') !== 0) {
        var lead = m[1].trim();
        inner = (qaDir(lead) === 'ltr'
          ? '<b><bdi class="qa-ltr" dir="ltr">' + esc(lead) + ':</bdi></b> '
          : '<b>' + qaInline(lead) + ':</b> ') + qaInline(m[2]);
      }
      return '<li dir="' + qaDir(it) + '">' + inner + '</li>';
    }).join('') + '</' + tag + '>';
  }
  function qaSection(label, bodyHtml, dirText) {
    return '<div class="qa-sec" dir="' + qaDir(dirText || label) + '">' +
      (label ? '<h5>' + esc(label) + '</h5>' : '') + bodyHtml + '</div>';
  }
  function qaQuestionHtml(d) {
    var raw = noteQ(d);
    var lines = String(raw).split('\n').map(function (l) { return l.trim(); }).filter(Boolean);
    var options = [], main = [], log = [];
    lines.forEach(function (l) {
      var om = l.match(/^([A-D])\)\s*(.+)$/);
      if (om) { options.push({ letter: om[1], text: om[2] }); return; }
      /* log-evidence lines (Log Lab): field: value pairs, IPs,
         timestamps — they belong in a mono LTR block, not prose */
      var logLike = /^[A-Za-z][A-Za-z0-9_]*\s*:/.test(l) ||
        /\b\d{1,3}(?:\.\d{1,3}){3}\b/.test(l) && /[:=]/.test(l) ||
        /\s{2,}\S+\s*:/.test(l);
      if (logLike && main.length) log.push(l);
      else main.push(l);
    });
    var html = '<span class="qa-label" dir="rtl" lang="ar">السؤال</span>';
    main.forEach(function (l, i) {
      html += '<span class="qa-qtext" dir="' + qaDir(l) + '"' +
        (i ? ' style="font-size:14.5px;font-weight:700;margin-top:6px"' : '') +
        '>' + qaInline(l) + '</span>';
    });
    if (log.length)
      html += '<div class="qa-log" dir="ltr">' + esc(log.join('\n')) + '</div>';
    if (options.length)
      html += '<div class="qa-options">' + options.map(function (o) {
        return '<div class="qa-option" dir="' + qaDir(o.text) + '">' +
          '<span class="qa-letter">' + o.letter + '</span>' +
          '<span class="qa-opt-text">' + qaInline(o.text) + '</span></div>';
      }).join('') + '</div>';
    return html;
  }
  /* ── Daily: five more ways to see the same information ──
     Yousef asked (2026-12-20) for all of them on the card:
     a realistic log example with its parts explained, a
     comparison against the event it gets confused with,
     investigation steps in order, a quick question right
     after the explanation, and where the event sits inside
     one attack. They live as folds under the answer so the
     card stays calm; the quick question is tappable and
     answers back. Content is derived from the card itself
     (its fields, its suspicious signposts) plus the curated
     pair/chain maps below — example log values are labelled
     illustrative, never presented as his real logs. */
  var QA_FIELD_INFO = {
    SubjectUserName: ['admin.ahmed', 'مين اللي عمل الفعل'],
    SubjectDomainName: ['CORP', 'دومين اللي عمل الفعل'],
    SubjectLogonId: ['0x3E7A1', 'معرّف جلسة اللي عمل الفعل — اربطه بحدث الدخول بتاعه'],
    TargetUserName: ['svc-backup', 'الحساب اللي الفعل وقع عليه'],
    TargetDomainName: ['CORP', 'دومين الحساب المستهدف'],
    TargetLogonId: ['0x91BC2', 'معرّف جلسة الحساب المستهدف'],
    LogonType: ['3', 'نوع الدخول: 2 كيبورد، 3 شبكة، 10 RDP، 5 خدمة'],
    IpAddress: ['10.20.14.88', 'جاي من أنهي جهاز — غريب ولا معروف؟'],
    IpPort: ['52341', 'بورت المصدر المؤقت'],
    WorkstationName: ['WS-114', 'اسم الجهاز اللي جت منه المحاولة'],
    AuthenticationPackageName: ['NTLM', 'طريقة المصادقة: NTLM ولا Kerberos'],
    LogonProcessName: ['NtLmSsp', 'العملية اللي نفذت الدخول'],
    Status: ['0xC000006D', 'كود النتيجة — اقراه مع SubStatus'],
    SubStatus: ['0xC000006A', 'السبب الدقيق: هنا الباسورد غلط'],
    FailureReason: ['%%2313', 'سبب الفشل بصيغة ويندوز'],
    PrivilegeList: ['SeDebugPrivilege', 'الصلاحيات اللي خدها — دي بالذات خطيرة'],
    NewProcessName: ['C:\\Windows\\System32\\cmd.exe', 'العملية الجديدة اللي اتولدت'],
    ProcessName: ['C:\\Windows\\System32\\svchost.exe', 'العملية صاحبة الحدث'],
    ParentProcessName: ['C:\\Program Files\\Microsoft Office\\WINWORD.EXE', 'مين اللي شغّلها — الأب أهم من الابن'],
    CommandLine: ['cmd.exe /c whoami', 'الأمر كامل زي ما اتنفذ'],
    TokenElevationType: ['%%1937', 'العملية شغالة بصلاحيات مرتفعة ولا عادية'],
    ServiceName: ['UpdateSvc', 'اسم الخدمة'],
    ImagePath: ['C:\\ProgramData\\upd.exe', 'ملف الخدمة فين — بره System32 يقلق'],
    ServiceType: ['0x10', 'نوع الخدمة'],
    StartType: ['2', 'بتشتغل لوحدها مع الإقلاع ولا يدوي'],
    AccountName: ['LocalSystem', 'الخدمة شغالة بحساب مين'],
    SamAccountName: ['temp.user', 'اسم الحساب الجديد'],
    MemberName: ['CN=temp.user,CN=Users,DC=corp,DC=local', 'مين اللي اتضاف للجروب'],
    MemberSid: ['S-1-5-21-…-1105', 'معرّف العضو اللي اتضاف'],
    TargetSid: ['S-1-5-21-…-1105', 'معرّف الحساب المستهدف'],
    TicketEncryptionType: ['0x17', 'تشفير التذكرة: 0x17 يعني RC4 — علامة Kerberoasting'],
    TicketOptions: ['0x40810000', 'خيارات التذكرة المطلوبة'],
    ServiceId: ['MSSQLSvc/db01.corp.local', 'الخدمة اللي اتطلبت لها تذكرة'],
    PreAuthType: ['2', 'نوع الـpre-authentication'],
    ShareName: ['\\\\FS01\\Finance$', 'الشير اللي اتفتح'],
    ShareLocalPath: ['D:\\Finance', 'مكان الشير على الجهاز نفسه'],
    RelativeTargetName: ['salaries-2026.xlsx', 'الملف اللي اتلمس جوه الشير'],
    AccessMask: ['0x2', 'نوع الوصول: قراءة ولا كتابة ولا حذف'],
    Accesses: ['%%4418', 'تفاصيل الصلاحيات المطلوبة'],
    Application: ['\\Device\\HarddiskVolume3\\Windows\\System32\\curl.exe', 'البرنامج صاحب الاتصال'],
    Direction: ['%%14592', 'اتجاه الاتصال: طالع ولا داخل'],
    DestAddress: ['185.220.10.4', 'رايح لفين — IP معروف ولا جديد؟'],
    DestPort: ['4444', 'بورت الوجهة — 4444 علامة كلاسيكية'],
    SourceAddress: ['10.20.14.88', 'طالع من أنهي جهاز عندك'],
    SourcePort: ['52341', 'بورت المصدر'],
    Protocol: ['6', '6 يعني TCP و17 يعني UDP'],
    Image: ['C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe', 'العملية نفسها ومسارها'],
    ParentImage: ['C:\\Program Files\\Microsoft Office\\WINWORD.EXE', 'العملية الأم — Word يشغّل PowerShell دي علامة'],
    ParentCommandLine: ['WINWORD.EXE /n report.docm', 'الأم كانت مشغلة إيه'],
    Hashes: ['SHA256=9F2C…A41B', 'بصمة الملف — دور عليها في VirusTotal'],
    IntegrityLevel: ['High', 'مستوى الصلاحية: High يعني أدمن'],
    User: ['CORP\\admin.ahmed', 'الحساب اللي شغّل العملية'],
    DestinationIp: ['185.220.10.4', 'رايح لفين'],
    DestinationPort: ['4444', 'بورت الوجهة'],
    DestinationHostname: ['cdn-update.example.net', 'اسم الوجهة — شكله طبيعي ولا متلخبط؟'],
    Initiated: ['true', 'الاتصال بدأ من عندك ولا جاي لك'],
    TargetFilename: ['C:\\Users\\ahmed\\AppData\\Local\\Temp\\upd.dll', 'الملف اللي اتكتب وفين'],
    TargetObject: ['HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run\\Upd', 'مفتاح الريجستري اللي اتلمس'],
    Details: ['C:\\ProgramData\\upd.exe', 'القيمة الجديدة اللي اتكتبت'],
    EventType: ['SetValue', 'نوع عملية الريجستري'],
    GrantedAccess: ['0x1FFFFF', 'الصلاحيات اللي اتاخدت على العملية التانية — الكاملة تقلق'],
    SourceImage: ['C:\\Temp\\mimikatz.exe', 'مين اللي فتح العملية التانية'],
    TargetImage: ['C:\\Windows\\System32\\lsass.exe', 'العملية المستهدفة — LSASS يعني سرقة كلمات سر'],
    CallTrace: ['C:\\Windows\\SYSTEM32\\ntdll.dll+9D4E4', 'تسلسل الاستدعاء — بيكشف الحقن'],
    QueryName: ['x8f2k9.example.net', 'الدومين اللي اتسأل عنه — عشوائي يقلق'],
    QueryResults: ['185.220.10.4', 'الرد اللي رجع'],
    QueryStatus: ['0', 'حالة الاستعلام: 0 يعني نجح'],
    ScriptBlockText: ['IEX (New-Object Net.WebClient).DownloadString(…)', 'نص السكربت بعد فك التشفير — اقراه'],
    Path: ['C:\\Scripts\\update.ps1', 'مسار السكربت'],
    HostApplication: ['powershell.exe -enc SQBFAFgA…', 'إزاي الـPowerShell اتشغّل أصلًا'],
    ThreatName: ['Trojan:Win32/Wacatac', 'اسم التهديد اللي Defender شافه'],
    Severity: ['High', 'خطورة التهديد'],
    Category: ['Trojan', 'تصنيف التهديد'],
    Action: ['Quarantine', 'Defender عمل إيه: عزل ولا مسح ولا سابها'],
    DetectionUser: ['CORP\\admin.ahmed', 'التهديد ظهر في جلسة مين'],
    LogFileCleared: ['Security', 'أنهي لوج اللي اتمسح'],
    OldValue: ['1', 'القيمة قبل التغيير'],
    NewValue: ['0', 'القيمة بعد التغيير — إعداد حماية اتقفل؟'],
    BugcheckCode: ['0', 'كود الشاشة الزرقاء لو فيه'],
    SleepInProgress: ['false', 'الجهاز كان نايم ولا صاحي']
  };
  function qaFieldValue(f) {
    if (QA_FIELD_INFO[f]) return QA_FIELD_INFO[f];
    if (/Ip|Address/i.test(f)) return ['10.20.14.88', 'العنوان — معروف ولا غريب؟'];
    if (/Port/i.test(f)) return ['4444', 'البورت — معتاد للخدمة دي؟'];
    if (/Name|User|Account/i.test(f)) return ['admin.ahmed', 'مين — حساب معروف ولا جديد؟'];
    if (/Path|Image|File/i.test(f)) return ['C:\\ProgramData\\upd.exe', 'المسار — مكانه طبيعي؟'];
    if (/Hash/i.test(f)) return ['SHA256=9F2C…A41B', 'البصمة — دور عليها بره'];
    if (/Type|Status|Code/i.test(f)) return ['0', 'الكود — معناه إيه في الحالة دي؟'];
    return ['—', 'بص على قيمته وقارنها بالمعتاد على الجهاز ده'];
  }
  /* the event it gets confused with, and the difference */
  var QA_PAIRS = {
    'Security:4624': ['4625 — فشل الدخول', 'دخول نجح فعلًا واتفتحت جلسة', 'محاولة دخول فشلت ومفيش جلسة', 'الخطر الحقيقي لما 4625 كتير وراها 4624 واحد — يعني المحاولات نجحت في الآخر'],
    'Security:4625': ['4624 — نجاح الدخول', 'محاولة فشلت، لسه مفيش جلسة', 'الدخول نجح واتفتحت جلسة', '4625 لوحده ضجيج، 4625 كتير وبعده 4624 هو الاختراق'],
    'Security:4634': ['4647 — تسجيل خروج بمبادرة المستخدم', 'الجلسة اتقفلت لأي سبب، حتى timeout', 'المستخدم نفسه عمل logoff', '4634 بيحصل لوحده كتير، 4647 بيقولك الإنسان هو اللي قفل'],
    'Security:4647': ['4634 — انتهاء الجلسة', 'المستخدم قفل جلسته بنفسه', 'الجلسة انتهت لأي سبب تاني', 'لو 4647 مش موجود والجلسة اختفت، اسأل ليه'],
    'Security:4648': ['4624 — دخول عادي', 'دخول ببيانات صريحة مكتوبة يدويًا (runas / net use)', 'دخول بالبيانات الحالية من غير كتابة', '4648 بيكشف التنقل بين الأجهزة ببيانات مسروقة'],
    'Security:4672': ['4624 — دخول ناجح', 'الدخول ده خد صلاحيات أدمن خاصة', 'دخول ناجح عادي من غير ما يقول صلاحياته', '4672 بعد 4624 يعني اللي دخل ده أدمن — ركّز معاه'],
    'Security:4688': ['Sysmon 1 — إنشاء عملية', 'إنشاء عملية من لوج ويندوز الأساسي', 'نفس الحدث بس بتفاصيل أغنى: hashes وأب وأمر كامل', '4688 موجود دايمًا، Sysmon 1 هو اللي بيحقق بجد'],
    'Security:4697': ['7045 — خدمة جديدة (System)', 'خدمة اتثبتت، وبيقولك مين اللي ثبتها', 'خدمة اتثبتت، من غير ما يقول مين', '4697 بيجاوب «مين»، 7045 بيجاوب «إيه» — عاوز الاتنين'],
    'System:7045': ['4697 — تثبيت خدمة (Security)', 'خدمة جديدة اتسجلت في النظام', 'نفس التثبيت بس مع حساب اللي عمله', 'خدمة جديدة من غير 4697 حواليها تستاهل سؤال'],
    'Security:4720': ['4726 — حذف حساب', 'حساب جديد اتولد', 'حساب اتمسح', '4720 وبعده 4732 يعني حساب جديد دخل جروب مهم — persistence'],
    'Security:4726': ['4720 — إنشاء حساب', 'حساب اتمسح — ممكن تغطية أثر', 'حساب جديد اتعمل', 'حساب اتعمل واتمسح في نفس اليوم دي قصة لوحدها'],
    'Security:4722': ['4725 — تعطيل حساب', 'حساب كان مقفول واتفعّل', 'حساب اتعطّل', 'تفعيل حساب قديم منسي علامة كلاسيكية'],
    'Security:4724': ['4738 — تغيير خصائص حساب', 'حد غيّر باسورد حساب غيره', 'خصائص الحساب اتغيرت عمومًا', '4724 من أدمن مش معروف يعني الاستيلاء بيكمل'],
    'Security:4732': ['4728 — إضافة لجروب دومين', 'عضو اتضاف لجروب محلي على الجهاز', 'عضو اتضاف لجروب على مستوى الدومين', '4732 على Domain Admins أخطر جملة في اللوج كله'],
    'Security:4740': ['4625 — فشل دخول', 'الحساب اتقفل من كتر المحاولات', 'محاولة واحدة فشلت', '4740 هو نتيجة 4625 كتير — دور على المصدر'],
    'Security:4768': ['4769 — طلب تذكرة خدمة', 'طلب TGT: إثبات الهوية الأول من الـKDC', 'طلب تذكرة لخدمة بعينها بعد ما الهوية ثبتت', '4768 بيقولك مين دخل، 4769 بيقولك راح فين'],
    'Security:4769': ['4768 — طلب TGT', 'تذكرة لخدمة محددة — هنا Kerberoasting بيبان', 'تذكرة الهوية الأولى', '4769 بتشفير RC4 لخدمة حساسة هو الصيد'],
    'Security:4771': ['4768 — نجاح طلب TGT', 'الـpre-authentication فشلت على الـKDC', 'طلب الـTGT نجح', '4771 كتير يعني تخمين باسورد على مستوى الدومين'],
    'Security:4776': ['4625 — فشل دخول', 'التحقق من البيانات عند الـDC فشل (NTLM)', 'محاولة الدخول نفسها فشلت على الجهاز', '4776 بيوصلك لمصدر محاولات NTLM'],
    'Security:5140': ['5145 — فحص صلاحية ملف', 'شير اتفتح واتعملت جلسة عليه', 'كل ملف اتلمس جوه الشير بالتفصيل', '5140 بيقولك دخل، 5145 بيقولك لمس إيه'],
    'Security:5145': ['5140 — فتح شير', 'فحص صلاحية على ملف بعينه جوه الشير', 'فتح الشير نفسه', '5145 كتير بسرعة يعني حد بيجمع ملفات'],
    'Security:5156': ['Sysmon 3 — اتصال شبكي', 'اتصال اتسمح بيه من فايروول ويندوز', 'الاتصال مع العملية اللي عملته بالاسم', '5156 بيقولك حصل، Sysmon 3 بيقولك مين عمله'],
    'Security:5157': ['5156 — اتصال مسموح', 'اتصال اتمنع بالفايروول', 'اتصال عدّى', '5157 متكرر لوجهة واحدة يعني برنامج بيحاول يخرج ومش عارف'],
    'PowerShell:4104': ['4103 — تنفيذ أمر', 'نص السكربت نفسه بعد فك التشفير', 'الأمر اللي اتنفذ ونتايجه', '4104 بيوريك النية، 4103 بيوريك التنفيذ'],
    'PowerShell:4103': ['4104 — نص السكربت', 'تنفيذ أوامر PowerShell وتفاصيلها', 'الكود الكامل اللي اتشغّل', 'من غير 4104 هتشوف الحركة ومش هتشوف الكلام'],
    'Sysmon:1': ['4688 — إنشاء عملية (Security)', 'عملية اتولدت مع الأب والأمر والhash', 'نفس الولادة بتفاصيل أقل', 'Sysmon 1 هو نسخة التحقيق، 4688 نسخة الوجود'],
    'Sysmon:3': ['5156 — اتصال مسموح (Security)', 'اتصال شبكي مربوط بالعملية صاحبه', 'اتصال عدّى من الفايروول من غير صاحب واضح', 'Sysmon 3 بيربط الشبكة بالعملية — ده الفرق كله'],
    'Sysmon:7': ['11 — إنشاء ملف', 'DLL اتحمّل جوه عملية', 'ملف جديد اتكتب على الديسك', '7 بيكشف الحقن والتحميل الجانبي، 11 بيكشف النزول'],
    'Sysmon:8': ['10 — فتح عملية', 'ثريد اتخلق جوه عملية تانية (CreateRemoteThread)', 'عملية فتحت عملية تانية بصلاحيات', '8 هو فعل الحقن نفسه، 10 هو التحضير له'],
    'Sysmon:10': ['8 — ثريد عن بُعد', 'عملية خدت handle على عملية تانية', 'ثريد اتزرع جوه عملية تانية', '10 على LSASS يعني سرقة بيانات اعتماد بتتحضر'],
    'Sysmon:11': ['7 — تحميل DLL', 'ملف جديد نزل على الديسك', 'مكتبة اتحمّلت في الذاكرة', '11 بيوريك الحمولة وهي بتنزل، 7 وهي بتشتغل'],
    'Sysmon:12': ['13 — كتابة قيمة ريجستري', 'مفتاح ريجستري اتعمل أو اتمسح', 'قيمة جوه المفتاح اتكتبت', 'الـpersistence بيعيش في 13 أكتر ما بيعيش في 12'],
    'Sysmon:13': ['12 — إنشاء/حذف مفتاح', 'قيمة ريجستري اتكتبت — هنا Run key بيبان', 'المفتاح نفسه اتعمل أو اتمسح', '13 على Run يعني البرنامج هيصحى مع كل دخول'],
    'Sysmon:22': ['DNS protocol — الاستعلام على الشبكة', 'استعلام DNS مربوط بالعملية اللي سألت', 'الاستعلام ماشي على الشبكة من غير صاحب', '22 بيقولك أنهي برنامج سأل — ده اللي بيفرق'],
    'Defender:1116': ['1117 — إجراء Defender', 'Defender اكتشف تهديد', 'Defender تصرف: عزل أو مسح أو سمح', '1116 من غير 1117 يعني التهديد لسه قاعد'],
    'Defender:1117': ['1116 — اكتشاف تهديد', 'الإجراء اللي اتاخد على التهديد', 'لحظة الاكتشاف نفسها', 'لو الإجراء Allow، التحقيق لسه مفتوح'],
    'Defender:5001': ['5007 — تغيير إعداد', 'الحماية الفورية اتعطّلت', 'إعداد في Defender اتغيّر', '5001 قبل هجوم يعني حد طفّى النور الأول'],
    'Defender:5007': ['5001 — تعطيل الحماية', 'إعداد حماية اتبدّل', 'الحماية الفورية وقفت خالص', '5007 بيوريك التهيئة، 5001 بيوريك النتيجة'],
    'System:41': ['6006 — إيقاف نظيف', 'الجهاز قفل فجأة من غير إيقاف نظيف', 'الجهاز قفل بشكل طبيعي ومتسجل', '41 المتكرر ممكن يكون تخريب أو هاردوير — فرّق بينهم'],
    'System:6005': ['6006 — خدمة اللوج وقفت', 'خدمة تسجيل الأحداث اشتغلت — الجهاز صحي', 'الخدمة وقفت — الجهاز بيقفل', '6005 و6006 بيحددوا عمر الجلسة بينهم'],
    'System:6006': ['6005 — خدمة اللوج اشتغلت', 'الجهاز بيقفل بشكل نظيف', 'الجهاز بيصحى', 'غياب 6006 قبل 6005 يعني القفلة اللي فاتت مكانتش نظيفة'],
    'Security:1102': ['104 — مسح لوج System', 'لوج Security اتمسح — أخطر لوج يتمسح', 'لوج System اتمسح', '1102 بعد نشاط غريب يعني تغطية أثر شبه مؤكدة'],
    'DNS': ['DoH — DNS over HTTPS', 'استعلامات واضحة تقدر تراقبها وتحجبها', 'نفس الاستعلامات مستخبية جوه HTTPS', 'DoH بيخفي السؤال، فبتدور على العملية اللي بتسأل'],
    'DoH': ['DNS العادي', 'استعلامات مستخبية في ترافيك 443', 'استعلامات واضحة على بورت 53', 'لو شفت DoH من برنامج غريب، اسأل بيخفي إيه'],
    'DoT': ['DoH', 'DNS مشفّر على بورت مخصص 853 — باين إنه DNS', 'DNS مستخبي جوه HTTPS على 443', 'DoT أسهل في الحجب لأن بابه معروف'],
    'HTTP': ['HTTPS', 'كلام واضح: الرابط والمحتوى باينين', 'مشفّر: باين الوجهة بس', 'HTTP بيوريك القصة، HTTPS بيوريك العنوان بس'],
    'HTTPS': ['HTTP', 'مشفّر، بتشوف SNI والشهادة والحجم', 'واضح بالكامل', 'مع HTTPS بتحقق من السلوك مش من المحتوى'],
    'SMB': ['RPC', 'مشاركة ملفات وطابعات بين الأجهزة', 'استدعاء إجراءات عن بُعد لإدارة ويندوز', 'SMB بينقل، RPC بيأمر — الاتنين أبواب تنقّل'],
    'RPC': ['SMB', 'أوامر إدارة عن بُعد على 135 وبورتات ديناميكية', 'نقل ملفات على 445', 'RPC بيفتح الباب وSMB بيدخل منه'],
    'SSH': ['RDP', 'سطر أوامر مشفّر على 22', 'سطح مكتب كامل على 3389', 'SSH هادي وخفيف، RDP صوته عالي وباين'],
    'RDP': ['SSH', 'جلسة سطح مكتب كاملة', 'جلسة أوامر نصية', 'RDP من بره الشبكة على طول علامة خطر'],
    'FTP': ['SMB', 'نقل ملفات قديم وكلمات سر واضحة', 'مشاركة ملفات ويندوز بمصادقة', 'FTP بيبعت الباسورد عريان — أي ظهور له سؤال'],
    'LDAP': ['Kerberos', 'استعلامات الدليل: مين وفين وصلاحياته إيه', 'تذاكر إثبات الهوية', 'LDAP بيوصف، Kerberos بيصدّق — والهجوم بيستخدم الاتنين'],
    'Kerberos': ['NTLM', 'تذاكر بوقت صلاحية من الـKDC', 'تحدي ورد بهاش الباسورد', 'Kerberos هو الحاضر، NTLM هو الباب الخلفي القديم'],
    'NTLM': ['Kerberos', 'مصادقة قديمة قابلة للترحيل (relay)', 'تذاكر حديثة مربوطة بالخدمة', 'NTLM في مكان المفروض فيه Kerberos يستاهل تحقيق'],
    'WinRM': ['RDP', 'إدارة عن بُعد بسطر أوامر على 5985/5986', 'سطح مكتب رسومي', 'WinRM هو RDP بتاع اللي بيشتغل في صمت'],
    'SNMP': ['Syslog', 'سؤال وجواب عن حالة الأجهزة', 'الأجهزة تبعت لوجاتها لمركز واحد', 'SNMP بيستطلع، Syslog بيبلّغ'],
    'ARP': ['DHCP — توزيع العناوين', 'يربط IP بـMAC جوه الشبكة المحلية', 'بيوزع IP وإعدادات على الأجهزة الجديدة', 'ARP spoofing بيخطف الطريق، DHCP rogue بيخطف البداية'],
    'ICMP': ['DNS — الاستعلامات', 'رسائل تحكم وأخطاء وping', 'أسئلة عن أسماء النطاقات', 'الاتنين ممكن يبقوا أنفاق تسرّب، بس ICMP أهدى وأقل مراقبة'],
    'DHCP': ['ARP', 'بيوزع العناوين والإعدادات أول ما الجهاز يصحى', 'بيربط العنوان بجهاز فعلي على السلك', 'خادم DHCP غريب يعني كل جهاز جديد بياخد أوامره منه'],
    'NTP': ['DNS', 'بيظبط ساعة الأجهزة على وقت واحد', 'بيترجم الأسماء لعناوين', 'ساعة غلط بتكسر Kerberos وبتخلي اللوجات ما تتربطش'],
    'SMTP': ['HTTP', 'نقل البريد بين الخوادم على 25', 'طلبات صفحات الويب', 'SMTP طالع من جهاز مستخدم عادي يعني غالبًا spam أو تسرّب'],
    'NFS': ['SMB', 'مشاركة ملفات يونكس ولينكس على 2049', 'مشاركة ملفات ويندوز على 445', 'الاتنين أبواب ملفات، بس كل واحد لعالم مختلف'],
    'IKE': ['HTTPS', 'بيتفاوض على مفاتيح VPN على 500/4500', 'تشفير ترافيك الويب', 'IKE من جهاز مش مفروض يعمل VPN يستاهل سؤال'],
    'BGP': ['DNS', 'بيعلن طرق الشبكات بين مزودي الإنترنت', 'بيعلن أسماء النطاقات', 'BGP hijack بيحوّل ترافيك مدينة كاملة، DNS hijack بيحوّل اسم'],
    'MSSQL': ['MySQL', 'قاعدة بيانات مايكروسوفت على 1433', 'قاعدة بيانات مفتوحة على 3306', 'الاتنين هدف تسرّب، وMSSQL له xp_cmdshell اللي بيفتح باب أوامر'],
    'MySQL': ['PostgreSQL', 'قاعدة بيانات على 3306', 'قاعدة بيانات على 5432', 'البورت بيقولك النوع، والاستعلامات الغريبة بتقولك النية'],
    'PostgreSQL': ['MySQL', 'قاعدة بيانات على 5432', 'قاعدة بيانات على 3306', 'COPY TO PROGRAM في بوستجرس ممكن يبقى تنفيذ أوامر'],
    'Redis': ['MongoDB', 'كاش وبيانات في الذاكرة على 6379، غالبًا من غير باسورد', 'قاعدة مستندات على 27017', 'Redis مكشوف على النت يعني باب مفتوح على طول'],
    'MongoDB': ['Redis', 'قاعدة مستندات على 27017', 'كاش في الذاكرة على 6379', 'الاتنين اتسرّبوا تاريخيًا عشان اتسابوا من غير مصادقة'],
    'Elasticsearch': ['Splunk / SIEM', 'محرك بحث وفهرسة على 9200', 'منصة تجميع وتحليل لوجات', 'Elastic مكشوف يعني اللوجات نفسها في إيد المهاجم'],
    'SIP': ['RTP — الصوت نفسه', 'بيبدأ ويدير مكالمات VoIP على 5060', 'بينقل الصوت فعليًا', 'SIP بيقولك مين كلم مين، والصوت حكاية تانية'],
    'Modbus': ['S7comm', 'تحكم صناعي قديم من غير مصادقة على 502', 'بروتوكول سيمنز للـPLC', 'الاتنين بيكلموا ماكينات، وأي أمر غريب فيهم خطر فعلي'],
    'S7comm': ['Modbus', 'بروتوكول PLC سيمنز', 'تحكم صناعي عام على 502', 'في بيئة صناعية، البروتوكول نفسه هو سطح الهجوم'],
    'DNS over TLS': ['DNS over HTTPS', 'DNS مشفّر على بورت مخصص 853 — باين إنه DNS', 'DNS مستخبي جوه HTTPS على 443', 'DoT أسهل في الحجب لأن بابه معروف'],
    'DNS over HTTPS': ['DNS العادي', 'استعلامات مستخبية في ترافيك 443', 'استعلامات واضحة على بورت 53', 'لو شفت DoH من برنامج غريب، اسأل بيخفي إيه'],
    'Syslog': ['SNMP', 'لوجات بتتبعت لخادم تجميع', 'استطلاع حالة الأجهزة', 'غياب Syslog من جهاز يعني عينك اتعمت عنه']
  };
  /* where it sits inside one attack, in order */
  var QA_CHAINS = {
    logon: ['4625 فشل متكرر', '4624 دخول نجح', '4672 صلاحيات أدمن', '5140 فتح شير', '1102 مسح اللوج'],
    account: ['4624 دخول أدمن', '4720 حساب جديد', '4732 دخول جروب مهم', '4648 تنقّل ببيانات صريحة'],
    process: ['Sysmon 22 سؤال DNS', 'Sysmon 11 ملف نزل', 'Sysmon 1 عملية اتولدت', 'Sysmon 3 اتصال طالع', 'Sysmon 13 persistence'],
    kerberos: ['4768 طلب TGT', '4769 تذاكر خدمات RC4', '4624 دخول بالتذكرة', '5140 وصول لشير'],
    share: ['4624 دخول شبكة', '5140 فتح الشير', '5145 لمس ملفات كتير', 'Sysmon 3 رفع لبره'],
    service: ['4688 عملية غريبة', '7045 خدمة جديدة', 'Sysmon 13 Run key', 'Sysmon 3 beaconing'],
    powershell: ['Sysmon 1 Word يشغّل PowerShell', '4104 نص السكربت', 'Sysmon 3 اتصال C2', 'Sysmon 11 حمولة نزلت'],
    defender: ['5007 إعداد اتغيّر', '5001 الحماية وقفت', '1116 تهديد ظهر', '1117 الإجراء'],
    network: ['DNS استعلام غريب', 'Sysmon 3 اتصال طالع', 'beaconing دوري', 'رفع بيانات لبره'],
    system: ['6006 قفل نظيف', '6005 صحيان', '7045 خدمة جديدة', '41 قفل مفاجئ']
  };
  function qaCategory(key, type, q) {
    var id = key.split(':')[1] || '';
    if (/Protocol/.test(type)) return 'network';
    if (/PowerShell/.test(key) || id === '4104' || id === '4103') return 'powershell';
    if (/Defender/.test(key)) return 'defender';
    if (['4768', '4769', '4771', '4776'].indexOf(id) >= 0) return 'kerberos';
    if (['5140', '5145', '5156', '5157'].indexOf(id) >= 0) return 'share';
    if (['4720', '4722', '4724', '4726', '4732', '4740'].indexOf(id) >= 0) return 'account';
    if (['7045', '4697'].indexOf(id) >= 0) return 'service';
    if (['41', '6005', '6006'].indexOf(id) >= 0) return 'system';
    if (/Sysmon/.test(key) || id === '4688') return 'process';
    return 'logon';
  }
  function qaFold(title, bodyHtml) {
    return '<details class="qa-fold" dir="rtl"><summary>' + esc(title) +
      '</summary><div class="qa-fold-body">' + bodyHtml + '</div></details>';
  }
  function qaEnrichHtml(d, raw) {
    var type = String(d.type || '');
    if (!/SOC Manual/.test(type) && d.src !== 'soc-manual') return '';
    var q = String(noteQ(d) || '');
    var evM = q.match(/Event ID (\d+) \(([^)]+)\)/);
    var cheatM = q.match(/Sysmon[^:]*:\s*(\d+)/);
    var key = evM ? evM[2] + ':' + evM[1]
      : cheatM ? 'Sysmon:' + cheatM[1]
      : q.split(' (')[0].trim();
    var cat = qaCategory(key, type, q);
    var html = '<div class="qa-more" dir="rtl"><span class="qa-label">شوفها بكذا طريقة</span>';
    /* 1 · realistic log example, parts explained */
    var fieldsM = raw.match(/(?:أهم\s+)?الحقول\s*[:：]\s*([^\n]+)/);
    var fields = fieldsM ? fieldsM[1].split(/\s*[،,·;]\s*/).map(function (f) {
      return f.replace(/\.$/, '').trim();
    }).filter(Boolean).slice(0, 6) : [];
    var logLines = [], notes = [];
    if (evM || cheatM) {
      logLines.push('TimeCreated : 2026-12-20 02:13:44');
      logLines.push('EventID     : ' + (evM ? evM[1] : cheatM[1]) +
        '  (' + (evM ? evM[2] : 'Sysmon') + ')');
      logLines.push('Computer    : WS-114.corp.local');
      if (!fields.length) fields = ['SubjectUserName', 'IpAddress', 'LogonType'];
    } else if (/Protocol/.test(type)) {
      logLines.push('src 10.20.14.88 -> dst 185.220.10.4');
      logLines.push(q.split('—')[0].trim());
      notes.push(['src / dst', 'مين بيكلم مين — الوجهة جديدة ولا معروفة؟']);
      notes.push(['البورت', 'مطابق للبروتوكول ولا مستخبي على بورت تاني؟']);
      notes.push(['الحجم والتكرار', 'طلبات صغيرة منتظمة يعني beaconing أو تسرّب']);
    } else if (/Log Lab/.test(type)) {
      q.split('\n').slice(2).forEach(function (l) {
        l = l.trim();
        if (l && (/^[A-Za-z][A-Za-z0-9_]*\s*:/.test(l) || /\d{1,3}(\.\d{1,3}){3}/.test(l) ||
            /\b(GET|POST|Failed|Accepted|sshd|SPF|DKIM|DMARC)\b/.test(l)))
          logLines.push(l);
      });
      logLines = logLines.slice(0, 5);
      if (logLines.length) notes.push(['السطر كله', 'اقراه حتة حتة: وقت، جهاز، خدمة، فعل، مصدر']);
    }
    fields.forEach(function (f) {
      var info = qaFieldValue(f);
      logLines.push(f + ' : ' + info[0]);
      notes.push([f, info[1]]);
    });
    if (!logLines.length && /SOC Manual|ETI|SEC511|CN5/.test(type)) {
      logLines.push('TimeCreated : 2026-12-20 02:13:44');
      logLines.push('Computer    : WS-114.corp.local');
      logLines.push('User        : CORP\\admin.ahmed');
      notes.push(['TimeCreated', 'الوقت — بره ساعات الشغل ولا جواها؟']);
      notes.push(['Computer', 'الجهاز — معروف ولا أول مرة يظهر؟']);
      notes.push(['User', 'الحساب — صاحب الجهاز ولا حد تاني؟']);
    }
    if (logLines.length) {
      html += qaFold('مثال لوج — وكل جزء معناه إيه',
        '<div class="qa-log" dir="ltr">' + esc(logLines.join('\n')) + '</div>' +
        (notes.length ? '<ul class="qa-annot">' + notes.map(function (n) {
          return '<li dir="rtl"><b><bdi class="qa-ltr" dir="ltr">' + esc(n[0]) +
            '</bdi></b> — ' + qaInline(n[1]) + '</li>';
        }).join('') + '</ul>' : '') +
        '<p class="qa-illus">القيم توضيحية بشكل اللوج الحقيقي، مش من جهازك.</p>');
    }
    /* 2 · comparison with the event it gets confused with */
    var pair = QA_PAIRS[key] || QA_PAIRS[key.split(':')[0]];
    if (!pair && /Drill/.test(type)) pair = ['البحث اليدوي في Event Viewer',
      'أمر واحد بيجيب اللي عاوزه مفلتر وجاهز', 'تقليب يدوي في آلاف الأحداث',
      'الأمر بيختصر وقت التحقيق، واليدوي بيضيّع أول ساعة'];
    if (!pair && /Case/.test(type)) pair = ['التحقيق قبل الاحتواء',
      'توقف النزيف الأول: عزل وإبطال جلسات', 'تجمع أدلة وانت سايب المهاجم شغال',
      'الاحتواء الأول دايمًا، والأدلة بتتجمع وانت قافل الباب'];
    if (!pair && /Cheat/.test(type)) pair = ['الحفظ من غير فهم',
      'مرجع سريع وقت التحقيق وانت فاهم معناه', 'تكرار أعمى من غير ما تعرف بيقول إيه',
      'الـcheat sheet بتسرّع اللي فاهم، ومش بتنقذ اللي مش فاهم'];
    if (!pair && /Log Lab/.test(type)) pair = ['قراءة اللوج سطر سطر',
      'تدور على الحقول اللي تثبت القصة', 'تقرا كل حاجة وتغرق في الضجيج',
      'المحقق بيدور على دليل، مش بيقرا رواية'];
    if (!pair) pair = ['الحفظ من غير فهم',
      'تفهم الفكرة وتطبقها على موقف جديد', 'تردد الكلام وينهار أول ما الموقف يتغير',
      'الإنترفيو والشغل بيختبروا الفهم، مش الترديد'];
    if (pair) {
      var meLabel = evM ? 'الحدث ده · ' + evM[1] : 'ده · ' + key;
      html += qaFold('قارنه باللي بيتلخبط معاه',
        '<div class="qa-compare">' +
        '<div class="qa-cmp me"><h6 dir="rtl">' + qaInline(meLabel) + '</h6><p>' + qaInline(pair[1]) + '</p></div>' +
        '<div class="qa-cmp"><h6>' + qaInline(pair[0]) + '</h6><p>' + qaInline(pair[2]) + '</p></div>' +
        '</div><p class="qa-diff"><b>الفرق اللي يهمك:</b> ' + qaInline(pair[3]) + '</p>');
    }
    /* 3 · investigation steps, in order */
    var stepsByCat = {
      logon: ['ثبّت الحساب والجهاز والوقت من الحدث نفسه', 'بص على اللي قبله: فشل متكرر ولا دخول مفاجئ؟', 'قارن الـIP والجهاز بالمعتاد للحساب ده', 'شوف اللي بعده: صلاحيات، شير، أو مسح لوج', 'لو المصدر غريب، اعزل الجلسة وغيّر الباسورد'],
      account: ['مين اللي عمل التغيير؟ من SubjectUserName', 'الحساب أو الجروب ده حساس قد إيه؟', 'التغيير ده له طلب أو تذكرة معروفة؟', 'شوف أول استخدام للحساب بعد التغيير', 'لو مش موثّق، ارجع بالتغيير ووثّق اللي حصل'],
      process: ['اقرا الأب قبل الابن: مين شغّل مين؟', 'الأمر الكامل والمسار: مكان طبيعي ولا Temp؟', 'الـhash معروف ولا جديد؟ دور عليه بره', 'العملية كلمت شبكة؟ Sysmon 3 بعدها على طول', 'سابت persistence؟ ريجستري أو خدمة أو مهمة مجدولة'],
      kerberos: ['الحساب والخدمة المطلوبة والتشفير', 'RC4 بدل AES؟ دي علامة Kerberoasting', 'طلبات تذاكر كتير لخدمات مختلفة في وقت قصير؟', 'الحساب ده بيطلب الخدمة دي عادةً؟', 'لو مشبوه، غيّر باسورد حساب الخدمة وراجع صلاحياته'],
      share: ['مين دخل وأنهي شير ومن أنهي جهاز', 'لمس ملفات إيه وبأنهي صلاحية؟', 'السرعة والحجم: تصفح عادي ولا جمع ملفات؟', 'بعدها فيه رفع لبره أو ضغط ملفات؟', 'اقفل الوصول لو الحساب مش صاحب الشغل ده'],
      service: ['اسم الخدمة وملفها وحساب تشغيلها', 'الملف مكانه طبيعي وموقّع ولا غريب؟', 'مين اللي ثبتها وامتى وليه؟', 'الخدمة بتكلم شبكة أو بتولّد عمليات؟', 'لو مش موثّقة، وقّفها واعزل الملف للفحص'],
      powershell: ['اقرا نص السكربت في 4104 بعد فك التشفير', 'مين شغّل الـPowerShell أصلًا؟ الأب مين؟', 'فيه تحميل من النت أو اتصال C2؟', 'نزل ملف أو اتكتب persistence؟', 'اعزل الجهاز لو التنفيذ من مستند أو رابط'],
      defender: ['التهديد اسمه إيه وخطره قد إيه', 'الإجراء اللي اتاخد: عزل ولا سمح؟', 'الحماية كانت شغالة أصلًا ولا مقفولة قبلها؟', 'نفس التهديد ظهر على أجهزة تانية؟', 'لو الإجراء سماح، عامل الجهاز كمصاب لحد ما تثبت العكس'],
      network: ['مين بيكلم مين وعلى أنهي بورت', 'الوجهة معروفة ولا أول مرة تظهر؟', 'النمط: منتظم صغير يعني beaconing، كبير يعني تسرّب', 'أنهي عملية صاحبة الاتصال؟ اربطها بـSysmon 3', 'احجب الوجهة لو النمط مش مفسّر'],
      system: ['الوقت بالظبط وقبله وبعده إيه', 'القفلة أو الصحيان ده له سبب معروف؟', 'خدمات أو حسابات جديدة حوالين نفس الوقت؟', 'النمط بيتكرر على نفس الجهاز؟', 'وثّق الخط الزمني قبل ما تحكم']
    };
    html += qaFold('خطوات التحقيق بالترتيب',
      '<ol>' + (stepsByCat[cat] || stepsByCat.logon).map(function (s) {
        return '<li dir="rtl">' + qaInline(s) + '</li>';
      }).join('') + '</ol>');
    /* 4 · quick question right after the explanation */
    var suspM = raw.match(/(?:تشك لما|مشبوه)\s*[:：]\s*([^.]+)/);
    var correct = suspM ? suspM[1].trim().replace(/\s+/g, ' ') : '';
    var quickQ = 'إيه أكتر علامة تخليك تشك في الحدث ده؟';
    if (!correct) {
      var firstClause = raw.replace(/^\d+\)\s*/, '').split(/[.؛\n]/)[0].trim();
      if (firstClause.length < 18 && raw.trim().length >= 3)
        firstClause = 'الفلتر أو الأمر ده بيجيب: ' + raw.trim().split('\n')[0].trim();
      if (/^[\[\w$]/.test(firstClause) && raw.indexOf(' — ') > 0)
        firstClause = raw.slice(raw.indexOf(' — ') + 3).split(/[.؛\n]/)[0].trim();
      if (firstClause.length >= 18) {
        correct = firstClause.replace(/\s+/g, ' ');
        quickQ = /Case|Drill/.test(type) ? 'إيه أول حاجة صح تعملها؟' : 'إيه الخلاصة الصح؟';
      }
    }
    if (correct.length > 90) correct = correct.slice(0, 90).replace(/\s+\S*$/, '') + '…';
    if (correct) {
      var wrongs = [
        'الحدث ظهر مرة واحدة في وقت الشغل العادي ومن جهاز صاحبه',
        'الحدث متسجل في اللوج أصلًا، فده معناه إنه طبيعي',
        'مفيش تنبيه من أداة الحماية، فمفيش داعي تبص'
      ];
      var opts = [correct].concat(wrongs);
      var seed = 0, idStr = String(d.id || q);
      for (var si = 0; si < idStr.length; si++) seed += idStr.charCodeAt(si);
      var rot = seed % opts.length;
      opts = opts.slice(rot).concat(opts.slice(0, rot));
      var letters = ['A', 'B', 'C', 'D'];
      html += qaFold('سؤال سريع — جاوب قبل ما تكمّل',
        '<p dir="rtl" class="qa-quick-q">' + quickQ + '</p>' +
        '<div class="qa-quick">' + opts.map(function (o, i) {
          return '<button type="button" class="qa-quick-opt" dir="rtl" data-right="' +
            (o === correct ? '1' : '0') + '"><span class="qa-letter">' + letters[i] +
            '</span><span>' + qaInline(o) + '</span></button>';
        }).join('') + '</div>' +
        '<p class="qa-quick-fb" dir="rtl" hidden></p>');
    }
    /* 5 · where it sits inside one attack */
    var chain = QA_CHAINS[cat] || QA_CHAINS.logon;
    html += qaFold('بييجي مع إيه في نفس الهجوم؟',
      '<div class="qa-chain" dir="rtl">' + chain.map(function (c, i) {
        var cur = (evM && c.indexOf(evM[1]) === 0) ||
          (cheatM && c.indexOf('Sysmon ' + cheatM[1]) === 0);
        return (i ? '<span class="qa-arrow">←</span>' : '') +
          '<span class="qa-node' + (cur ? ' cur' : '') + '">' + qaInline(c) + '</span>';
      }).join('') + '</div>' +
      '<p class="qa-diff">الحدث لوحده حكاية، والحدث في سلسلة دي قضية. دور على جيرانه قبل ما تحكم.</p>');
    return html + '</div>';
  }
  document.addEventListener('click', function (e) {
    var opt = e.target.closest && e.target.closest('.qa-quick-opt');
    if (!opt) return;
    var box = opt.closest('.qa-fold-body'); if (!box) return;
    var right = opt.dataset.right === '1';
    box.querySelectorAll('.qa-quick-opt').forEach(function (b) {
      b.classList.toggle('right', b.dataset.right === '1');
      b.classList.toggle('wrong', b === opt && !right);
      b.disabled = true;
    });
    var fb = box.querySelector('.qa-quick-fb');
    if (fb) {
      fb.hidden = false;
      fb.textContent = right
        ? 'صح. دي العلامة اللي تستاهل تفتح تحقيق.'
        : 'لا. العلامة الصح متعلّمة بالأخضر — دي اللي تفتح تحقيق.';
    }
  });
  function qaAnswerHtml(d) {
    /* materialised SOC notes carry en{term,def} even when the
       content is Arabic — those must go through the signpost
       splitting below, not the English-note layout */
    var enArabic = d.en && d.en.def &&
      (/SOC Manual/.test(String(d.type || '')) ||
        (qaDir(d.en.def) === 'rtl' && !(d.en.points || []).length && !d.en.example));
    if (d.en && !enArabic) {
      var enHtml = '<span class="qa-label" dir="rtl" lang="ar">الإجابة</span>';
      if (d.en.def) enHtml += qaSection('المعنى', qaBodyHtml(d.en.def), d.en.def);
      if ((d.en.points || []).length)
        enHtml += qaSection('نقط مهمة',
          '<ul>' + d.en.points.map(function (p) {
            return '<li dir="' + qaDir(p) + '">' + qaInline(p) + '</li>';
          }).join('') + '</ul>', d.en.points.join(' '));
      if (d.en.example) enHtml += qaSection('مثال', qaBodyHtml(d.en.example), d.en.example);
      return enHtml + qaEnrichHtml(d, String(d.en.def || ''));
    }
    var raw = String((enArabic ? d.en.def : noteA(d)) || '').trim();
    /* stored bodies repeat the question as their first line */
    var qLine = String(noteQ(d) || '').trim();
    if (qLine && raw.indexOf(qLine) === 0) raw = raw.slice(qLine.length).trim();
    if (!raw) return '<span class="qa-label" dir="rtl" lang="ar">الإجابة</span><p>—</p>';
    var type = String(d.type || '');
    var html = '<span class="qa-label" dir="rtl" lang="ar">الإجابة</span>';
    /* quiz: correct option first (from the question's options under
       the letter the explanation actually uses), then why */
    var whyM = raw.match(/ليه\s+([A-D])\s*؟\s*/);
    var optM = raw.match(/^([A-D])\)\s*/);
    if (whyM || (optM && /Quiz/.test(type))) {
      var letter = whyM ? whyM[1] : optM[1];
      var qOpts = {};
      String(noteQ(d)).split('\n').forEach(function (l) {
        var om = l.trim().match(/^([A-D])\)\s*(.+)$/);
        if (om) qOpts[om[1]] = om[2];
      });
      var correct = qOpts[letter] ||
        raw.replace(/^[A-D]\)\s*/, '').split(/\s*[—-]\s*ليه\s+[A-D]\s*؟/)[0];
      html += '<div class="qa-sec" dir="' + qaDir(correct) + '">' +
        '<div class="qa-answer-head"><span class="qa-letter">' + letter + '</span>' +
        '<p>' + qaInline(correct) + '</p></div></div>';
      if (whyM) {
        var why = raw.slice(whyM.index + whyM[0].length).trim();
        if (why) html += qaSection('ليه دي الإجابة؟', qaBodyHtml(why), why);
      }
      return html + qaEnrichHtml(d, raw);
    }
    /* drill: the command is code, the rest is the explanation */
    if (/Drill/.test(type) && /^[A-Za-z][\w-]*\s/.test(raw)) {
      var dash = raw.indexOf(' — ');
      var cmd = dash > 0 ? raw.slice(0, dash) : raw;
      var expl = dash > 0 ? raw.slice(dash + 3) : '';
      html += qaSection('الأمر', '<div class="qa-code" dir="ltr">' + esc(cmd) + '</div>', cmd);
      if (expl) html += qaSection('الشرح', qaBodyHtml(expl), expl);
      return html + qaEnrichHtml(d, raw);
    }
    /* split the answer at its own signposts into headed sections */
    var markers = [
      [/تشك لما\s*[:：]\s*/, 'إمتى تشك؟'],
      [/مشبوه\s*[:：]\s*/, 'إيه المشبوه؟'],
      [/طبيعي لما\s*[:：]\s*/, 'إمتى يبقى طبيعي؟'],
      [/(?:أهم\s+)?الحقول\s*[:：]\s*/, 'أهم الحقول'],
      [/الترياج\s*[:：]\s*/, 'تبص على إيه؟'],
      [/التشفير\s*[:：]\s*/, 'التشفير'],
      [/تفاصيل أعمق\s*[—-]\s*/, 'تفاصيل أعمق'],
      [/الخلاصة\s*[:：]\s*/, 'الخلاصة'],
      [/ملحوظة\s*[:：]\s*/, 'ملحوظة'],
      [/أمثلة\s*[:：]\s*/, 'أمثلة'],
      [/مثال\s*[:：]\s*/, 'مثال'],
      [/خطوات\s*[:：]\s*/, 'الخطوات'],
      [/القرار\s*[:：]\s*/, 'القرار']
    ];
    var hits = [];
    markers.forEach(function (mk) {
      var re = new RegExp(mk[0].source, 'g'), m;
      while ((m = re.exec(raw))) hits.push({ at: m.index, end: m.index + m[0].length, label: mk[1] });
    });
    hits.sort(function (a, b) { return a.at - b.at; });
    var sections = [];
    var firstEnd = hits.length ? hits[0].at : raw.length;
    var first = raw.slice(0, firstEnd).trim().replace(/\s*[·—-]\s*$/, '');
    var firstLabel = /خلاصة/.test(type) ? 'أهم حاجة تفتكرها'
      : /Event ID|Protocol|Cheat/.test(type) ? 'المعنى'
      : /Log Lab/.test(type) ? 'اللي يثبتها'
      : /Case/.test(type) ? 'تعمل إيه؟' : '';
    if (/خلاصة/.test(type))
      first = first.replace(/^لو هتفتكر حاجة واحدة\s*[:：]?\s*/, '');
    if (first) sections.push({ label: firstLabel, text: first });
    hits.forEach(function (h, i) {
      var end = i + 1 < hits.length ? hits[i + 1].at : raw.length;
      var text = raw.slice(h.end, end).trim().replace(/\s*[·—-]\s*$/, '');
      if (text) sections.push({ label: h.label, text: text });
    });
    sections.forEach(function (sec) {
      var text = sec.text.replace(/\s+\bcopy\b\s*/g, ' ').trim();
      if (sec.label === 'أهم الحقول') {
        var fields = text.split(/\s*[،,·;]\s*/).map(function (f) {
          return f.replace(/\.$/, '').trim();
        }).filter(Boolean);
        html += qaSection(sec.label,
          '<div class="qa-fields">' + fields.map(function (f) {
            return '<span class="qa-field" dir="ltr">' + esc(f) + '</span>';
          }).join('') + '</div>', text);
        return;
      }
      var ordered = /^\d+\)/.test(text);
      html += qaSection(sec.label,
        qaBodyHtml(text, { ordered: ordered, forceList: ordered }), text);
    });
    return html + qaEnrichHtml(d, raw);
  }
  /* ── Standby: big clock, duck, next task, streak, goal ── */
  var standbyTimer = null, standbyWake = null;
  function paintStandby() {
    var now = new Date();
    var clock = $('#sbClock'), date = $('#sbDate');
    if (clock) clock.textContent = pad(now.getHours()) + ':' + pad(now.getMinutes());
    if (date) date.textContent = fmtDay(calendarTodayKey());
    var open = openTasksOn(todayKey()).sort(taskOrder);
    var next = $('#sbNext');
    if (next) next.textContent = open.length ? open[0].title : 'All clear — rest, ya Yousef';
    var st = $('#sbStreak');
    if (st) st.textContent = streak() + '-day streak';
    /* the duck in her real state: mood label follows mood(),
       her picture follows via [data-duck-img] */
    var sm = $('#sbMood');
    if (sm) sm.textContent = MOOD_LABEL[mood()] || 'Steady duck';
    /* next session: live countdown while running, paused state,
       otherwise the suggested length and the next task's time */
    var sess = $('#sbSession');
    if (sess) {
      if (store.live) {
        var left = liveLeftSecs();
        sess.textContent = (store.live.paused ? 'Paused · ' : 'In session · ') +
          pad(Math.floor(left / 60)) + ':' + pad(left % 60) + ' left';
        sess.classList.add('live');
      } else {
        var line = 'Next session ' + suggestedMin() + 'm';
        var nt = open[0];
        if (nt && nt.time) {
          var hm = nt.time.split(':'), at = new Date(now);
          at.setHours(+hm[0], +hm[1] || 0, 0, 0);
          if (at > now) line += ' · at ' + nt.time;
        }
        sess.textContent = line;
        sess.classList.remove('live');
      }
    }
    var studied = studiedMinOn(calendarTodayKey()), goal = effectiveGoalMin();
    var gt = $('#sbGoalText'), gf = $('#sbGoalFill');
    if (gt) gt.textContent = studied >= goal
      ? fmtMin(studied) + ' · goal hit'
      : fmtMin(studied) + ' of ' + fmtMin(goal) + ' · ' + fmtMin(goal - studied) + ' left';
    if (gf) gf.style.width = Math.min(100, Math.round(studied / goal * 100)) + '%';
  }
  function openStandby() {
    var ov = $('#standby'); if (!ov || ov.classList.contains('open')) return;
    paintStandby();
    ov.classList.add('open'); ov.setAttribute('aria-hidden', 'false');
    clearInterval(standbyTimer);
    standbyTimer = setInterval(paintStandby, 1000);
    if (navigator.wakeLock && navigator.wakeLock.request) {
      navigator.wakeLock.request('screen').then(function (w) { standbyWake = w; }).catch(function () {});
    }
  }
  function closeStandby() {
    var ov = $('#standby'); if (!ov || !ov.classList.contains('open')) return;
    ov.classList.remove('open'); ov.setAttribute('aria-hidden', 'true');
    clearInterval(standbyTimer); standbyTimer = null;
    if (standbyWake) { try { standbyWake.release(); } catch (e) {} standbyWake = null; }
  }
  /* Standby is the landscape face of the phone app: it appears on
     its own when the phone turns sideways and hands the app back
     when it returns to portrait. No button, no tap-to-close.
     Desktop widths keep the desktop shape, so they never trigger. */
  var standbyMq = window.matchMedia('(orientation: landscape) and (max-width: 1099px) and (max-height: 600px)');
  function syncStandbyOrientation() {
    if (standbyMq.matches) openStandby(); else closeStandby();
  }
  if (standbyMq.addEventListener) standbyMq.addEventListener('change', syncStandbyOrientation);
  else if (standbyMq.addListener) standbyMq.addListener(syncStandbyOrientation);
  window.addEventListener('orientationchange', function () { setTimeout(syncStandbyOrientation, 60); });
  window.addEventListener('resize', syncStandbyOrientation);
  syncStandbyOrientation();
  /* Word memory (2026-12-21): translated bubble words were saved
     as Daily notes but had no visible home — he asked where they
     live. Every saved word lists here with its meaning; tapping
     one pulls it into today's review, the ✕ removes it for good. */
  function renderWordMemory() {
    var list = $('#wordMemList');
    if (!list) return;
    var today = todayKey();
    var words = dailyItems().filter(function (d) {
      return d.src === 'bubble-word';
    }).sort(function (a, b2) {
      var da = String((a.sr || {}).due || ''), db = String((b2.sr || {}).due || '');
      if (da !== db) return da < db ? -1 : 1;
      return (b2.created || 0) - (a.created || 0);
    });
    var count = $('#wordMemCount');
    if (count) count.textContent = words.length +
      (words.length === 1 ? ' WORD' : ' WORDS');
    if (!words.length) {
      list.innerHTML = '<p class="word-empty">No words yet. Copy a word, ' +
        'tap the bubble, translate it, and save it — it will live here ' +
        'and come back for review.</p>';
      return;
    }
    list.innerHTML = words.map(function (d) {
      var en = d.en || {};
      var term = en.term || d.title || '';
      var def = en.def || '';
      var due = String((d.sr || {}).due || '');
      var dueLabel = !due || due <= today ? 'Due today'
        : due === addDays(today, 1) ? 'Tomorrow' : due;
      return '<div class="word-row" data-word-row="' + esc(d.id) + '">' +
        '<span class="grow"><b>' + esc(term) + '</b>' +
        (def ? '<span class="word-def">' + esc(def) + '</span>' : '') +
        (en.example ? '<span class="word-ex">' + esc(en.example) + '</span>' : '') +
        '</span><span class="word-due">' + esc(dueLabel) + '</span>' +
        '<button type="button" class="word-del" data-word-del="' + esc(d.id) +
        '" aria-label="Remove this word">\u00d7</button></div>';
    }).join('');
    $$('#wordMemList [data-word-row]').forEach(function (row) {
      row.addEventListener('click', function (e) {
        if (e.target.closest('[data-word-del]')) return;
        var d = dailyItems().filter(function (x) {
          return x.id === row.dataset.wordRow;
        })[0];
        if (!d) return;
        d.sr = d.sr || { interval: 1, ease: 2.5, reps: 0, lapses: 0, reviews: 0, last: '' };
        d.sr.due = today; stamp(d); save();
        var due = dueNotes(), at = 0;
        due.forEach(function (x, i) { if (x.id === d.id) at = i; });
        recallIdx = at; renderDaily();
        routeHit($('#qaCard'));
        toast('Reviewing \u00ab' + (d.title || '') + '\u00bb now');
      });
    });
    $$('#wordMemList [data-word-del]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var id = btn.dataset.wordDel;
        tomb('dydel', id);
        store.items.daily = dailyItems().filter(function (x) {
          return x.id !== id;
        });
        save(); renderAll();
        toast('Word removed from word memory');
      });
    });
  }
  function renderDaily() {
    guard('socManual', ensureSocManual);
    var today = todayKey();
    var head = $('[data-screen="daily"] .eyebrow');
    if (head) head.textContent = fmtDay(calendarTodayKey());
    var sl = sleepMin();
    var verdictSub = $$('[data-screen="daily"] .verdict p, [data-screen="daily"] .verdict-sub')[0];
    var watchPill = $('[data-screen="daily"] .dv-watch');
    if (watchPill) {
      watchPill.innerHTML = '<svg class="ic" aria-hidden="true"><use href="#np-moon"/></svg>' +
        (sl !== null ? 'Body analysis on · in the background' : 'Sleep not synced yet');
    }
    var moodToday = (settings().moodByDay || {})[today];
    var vt = $('#verdictTitle'), vx = $('#verdictText');
    var studied = studiedMinOn(calendarTodayKey());
    if (vt && vx && !moodToday) {
      if (studied >= goalMin()) { vt.textContent = 'Goal hit.'; vx.textContent = fmtMin(studied) + ' studied. Rest is bonus.'; }
      else if (lightDayInfo().rough) { vt.textContent = 'Rough sleep.'; vx.textContent = '15m keeps the streak.'; }
      else if (lightDayInfo().light) { vt.textContent = 'Light day.'; vx.textContent = '25m fits today.'; }
      else { vt.textContent = 'Steady day.'; vx.textContent = sessionMin() + 'm fits today.'; }
      if (sl !== null && studied < effectiveGoalMin())
        vx.textContent += ' Goal today: ' + fmtMin(effectiveGoalMin()) +
          (effectiveGoalMin() < goalMin() ? ' — tuned to last night.' : '.');
    }
    if (moodToday) {
      $$('#moodRow button').forEach(function (b) { b.classList.toggle('on', b.textContent.trim() === moodToday); });
    }
    /* recall */
    var due = dueNotes();
    var piles = { Due: due.length, Weak: 0, Learning: 0, Mastered: 0 };
    dailyItems().forEach(function (d) {
      var sr = d.sr || {};
      if ((sr.ease || 2.5) < 2) piles.Weak++;
      else if ((sr.interval || 0) >= 21) piles.Mastered++;
      else if (sr.reps) piles.Learning++;
    });
    $$('[data-screen="daily"] .pile, [data-screen="daily"] [data-pile]').forEach(function (el) {
      var label = (el.dataset.pile || el.textContent || '').trim();
      Object.keys(piles).forEach(function (k) {
        if (label.indexOf(k) === 0) {
          var b = el.querySelector('b'); if (b) b.textContent = piles[k];
        }
      });
    });
    if (recallIdx >= due.length) recallIdx = 0;
    var card = due[recallIdx];
    var qaTag = $('#qaTag'), qaQ = $('#qaQ'), qaA = $('#qaA'), rc = $('#recallCount');
    if (card) {
      if (qaTag) qaTag.textContent = card.src === 'soc-manual'
        ? (card.type || 'SOC Manual')
        : (card.type || card.src || 'Daily') + ' · from your notes';
      if (qaQ) qaQ.innerHTML = qaQuestionHtml(card);
      if (qaA) qaA.innerHTML = qaAnswerHtml(card);
      if (rc) rc.textContent = (recallIdx + 1) + ' OF ' + due.length;
    } else {
      if (qaTag) qaTag.textContent = 'Recall';
      if (qaQ) qaQ.innerHTML = '<span class="qa-label" dir="rtl" lang="ar">السؤال</span>' +
        '<span class="qa-qtext" dir="ltr">Nothing due.</span>';
      if (qaA) qaA.innerHTML = '';
      if (rc) rc.textContent = '0 OF 0';
    }
    var qp = $('#qaProgress');
    if (qp) qp.style.width = (due.length ? Math.round((recallIdx + 1) / due.length * 100) : 0) + '%';
    var qaCard = $('#qaCard');
    if (qaCard) qaCard.dataset.noteId = card ? card.id : '';
    renderWordMemory();
    /* rotation: today's rotation tasks + sources */
    var rotTasks = store.tasks.filter(function (t) {
      return t.src === 'daily-rotation' &&
        ((!t.done && t.date && t.date <= today) ||
         (t.done && (t.doneDate === today || (!t.doneDate && t.date === today))));
    });
    var rotHead = $('#rotCount');
    var marked = courses().filter(function (c) { return c.dailyTrack != null; });
    if (rotHead) rotHead.textContent = rotTasks.length + ' TODAY · BOOK · CCNA · MCSA';
    var rotList = $('#rotationList, [data-rotation-list]');
    if (rotList) {
      rotList.innerHTML = rotTasks.length ? rotTasks.map(function (t) {
        return '<div class="row"><button type="button" class="check sm" data-toggle-task="' + t.id + '" data-set-done="' + (t.done ? '0' : '1') + '" aria-label="Toggle"><svg class="ic" aria-hidden="true"><use href="#np-check"/></svg></button>' +
          '<span class="grow"><h4' + (t.done ? ' style="text-decoration:line-through;opacity:.6"' : '') + '>' + esc(t.title) + '</h4><p>' + esc(t.tag || 'Daily') + '</p></span></div>';
      }).join('') : '<p class="small-note">Mark a course to start.</p>';
    }
    var onList = $('#rotOnList');
    if (onList) {
      onList.innerHTML = marked.map(function (c) {
        return '<div class="row"><span class="dot"></span><span class="grow"><h4>' + esc(c.title) + '</h4><p>' +
          esc(courseNext(c)) + '</p></span></div>';
      }).join('');
    }
    var rotSum = $('#rotSourcesSummary');
    if (rotSum) rotSum.textContent = marked.length
      ? marked.length + ' on'
      : 'None on — tap Edit to choose';
    var sourceList = $('#sourceList');
    if (sourceList) {
      sourceList.innerHTML = courses().length ? courses().map(function (c) {
        return '<div class="row"><span class="grow"><h4>' + esc(c.title) + '</h4><p>' +
          esc(courseNext(c)) + '</p></span>' +
          '<button type="button" class="toggle' + (c.dailyTrack != null ? ' on' : '') +
          '" data-course-daily-real="' + c.id + '" aria-label="Toggle ' + esc(c.title) + ' in rotation"></button></div>';
      }).join('') : '<p class="small-note">Today is always 3 tasks: one Book, one CCNA, one MCSA — sized for your state.</p>';
    }
    /* one step at a time: 4-step progress from real state */
    var stepsEl = $('#dailySteps');
    if (stepsEl) {
      var rotDone = rotTasks.length && rotTasks.every(function (t) { return t.done; });
      var doneSteps = [true, !due.length, !!rotDone, !!(settings().dayCloses || {})[today]];
      $$('i', stepsEl).forEach(function (seg, i) { seg.classList.toggle('on', !!doneSteps[i]); });
    }
    /* journal */
    var closes = settings().dayCloses || {};
    var journal = $('#journalText');
    if (journal && document.activeElement !== journal && closes[today] && !journal.value) journal.value = closes[today];
    renderHistory();
  }
  /* Daily history: real past days only — day lines, moods, sessions
     and finished tasks from the store. No preview days. */
  var histKey = null;
  function historyDays() {
    var set = {}, today = todayKey();
    Object.keys(settings().dayCloses || {}).forEach(function (k) { if (k < today) set[k] = 1; });
    Object.keys(settings().moodByDay || {}).forEach(function (k) { if (k < today) set[k] = 1; });
    store.sessions.forEach(function (x) { if (x.date && x.date < today) set[x.date] = 1; });
    store.tasks.forEach(function (t) { if (t.done && t.doneDate && t.doneDate < today) set[t.doneDate] = 1; });
    return Object.keys(set).sort().reverse();
  }
  function renderHistory() {
    var yBox = $('.yesterday'); if (!yBox) return;
    var days = historyDays();
    if (!histKey || days.indexOf(histKey) < 0) histKey = days[0] || addDays(todayKey(), -1);
    var label = fmtDay(histKey).toUpperCase();
    var ySec = $$('[data-screen="daily"] .sec').filter(function (x) {
      var h = x.querySelector('h3'); return h && h.textContent === 'Past days';
    })[0];
    if (ySec) { var sp = ySec.querySelector('span'); if (sp) sp.textContent = days.length ? label : 'NO DAYS YET'; }
    var hl = $('#histLabel'); if (hl) hl.textContent = days.length ? label : '—';
    var line = (settings().dayCloses || {})[histKey];
    var p = yBox.querySelector('p.ar');
    if (p) p.textContent = line || (days.length ? 'No line saved that day.'
      : 'لسه مفيش أيام محفوظة — سطر النهاردة هيبقى أول يوم في الهيستوري.');
    var mood = (settings().moodByDay || {})[histKey];
    var meta = yBox.querySelector('.meta');
    if (meta) meta.innerHTML = '<span class="pill pond">Studied ' + fmtMin(studiedMinOn(histKey)) + '</span>' +
      '<span class="pill">' + doneTasksOn(histKey).length + ' tasks done</span>' +
      (mood ? '<span class="pill">Mood: ' + esc(mood) + '</span>' : '');
    var idx = days.indexOf(histKey);
    [['#histOlder', idx >= 0 && idx < days.length - 1], ['#histNewer', idx > 0], ['#histEdit', days.length > 0]]
      .forEach(function (cfg) {
        var b = $(cfg[0]); if (!b) return;
        b.disabled = !cfg[1]; b.style.opacity = cfg[1] ? '' : '.35';
      });
  }
  function openHistoryEdit() {
    var days = historyDays(); if (!days.length) return;
    var key = histKey, mood = (settings().moodByDay || {})[key] || 'Steady';
    var body = makeSheet('histedit', 'Edit ' + fmtDay(key), 'Your line and mood for that day.');
    body.innerHTML = '<div class="field"><label>Your line</label><textarea id="heLineReal" rows="2">' +
      esc((settings().dayCloses || {})[key] || '') + '</textarea></div>' +
      '<div class="field"><label>Mood</label><div class="chips" id="heMoodReal">' +
      ['Rough', 'Low', 'Steady', 'Great'].map(function (m) {
        return '<button type="button" class="chip' + (m === mood ? ' on' : '') + '" data-hist-mood="' + m + '">' + m + '</button>';
      }).join('') + '</div></div>' +
      '<button type="button" class="btn wide" id="heSaveReal" style="margin-top:16px">Save day</button>';
    if (window.__openSheet) window.__openSheet('histedit');
    body.onclick = function (e) {
      var c = e.target.closest('[data-hist-mood]');
      if (c) {
        mood = c.dataset.histMood;
        $$('#heMoodReal .chip').forEach(function (x) { x.classList.toggle('on', x === c); });
        return;
      }
      if (e.target.closest('#heSaveReal')) {
        settings().dayCloses = settings().dayCloses || {};
        settings().moodByDay = settings().moodByDay || {};
        var v = $('#heLineReal').value.trim();
        if (v) settings().dayCloses[key] = v; else delete settings().dayCloses[key];
        settings().moodByDay[key] = mood;
        stampSettingDay('dayCloses', key); stampSettingDay('moodByDay', key);
        save(); closeSheets(); renderAll(); toast('اليوم اتحفظ');
      }
    };
  }
  function gradeNote(d, grade) {
    var sr = d.sr || (d.sr = { due: todayKey(), interval: 1, ease: 2.5, reps: 0, lapses: 0, reviews: 0, last: '' });
    /* one grade per day: a double tap / stale bubble grade must
       not advance the schedule twice */
    if (sr.last === todayKey() && (Number(sr.reviews) || 0) > 0) return false;
    sr.reviews = (sr.reviews || 0) + 1;
    sr.last = todayKey();
    if (grade === 'again') {
      /* a mistake comes back tomorrow, then in 3 days, then a week —
         it only leaves the mistake loop after passing all three */
      sr.lapses = (sr.lapses || 0) + 1; sr.ease = Math.max(1.3, sr.ease - 0.2);
      sr.interval = 1; sr.reps = 0; sr.mistake = true; sr.mistakeStage = 0; sr.mistakeAt = todayKey();
    }
    else if (grade === 'hard') { sr.ease = Math.max(1.3, sr.ease - 0.05); sr.interval = sr.mistake ? 2 : Math.max(1, Math.round(sr.interval * 1.2)); sr.reps++; }
    else if (sr.mistake && (sr.mistakeStage || 0) === 0) { sr.interval = 3; sr.mistakeStage = 1; sr.reps++; }
    else if (sr.mistake && sr.mistakeStage === 1) { sr.interval = 7; sr.mistakeStage = 2; sr.reps++; }
    else {
      if (sr.mistake) { sr.mistake = false; sr.mistakeStage = 0; }
      sr.ease = Math.min(3, sr.ease + 0.05); sr.interval = sr.reps === 0 ? 3 : Math.min(90, Math.round(sr.interval * sr.ease)); sr.reps++;
    }
    sr.due = addDays(todayKey(), sr.interval);
    sr.u = stampNow();
    stamp(d); save();
    return true;
  }
  /* tomorrow's plan, arranged at day's end from leftovers and the
     next course lessons; he wakes up to it ready */
  function tomorrowPlanItems() {
    var items = [];
    openTasksOn(todayKey()).sort(taskOrder).slice(0, 3)
      .forEach(function (t) { items.push(t.title); });
    courses().filter(function (c) { return coursePct(c) < 100; }).slice(0, 4)
      .forEach(function (c) {
        if (items.length >= 5) return;
        var item = nextLesson(c);
        var title = item && itemTitle(item) ? c.title + ' — ' + itemTitle(item) : '';
        if (title && items.indexOf(title) < 0 &&
            !store.tasks.some(function (t) { return t.title === title && !t.done; }))
          items.push(title);
      });
    return items.slice(0, 5);
  }
  function ensureTomorrowPlan() {
    var hour = new Date().getHours();
    if (hour < 20) return;
    var forDay = addDays(todayKey(), 1);
    if (prefs.tomorrowPlan && prefs.tomorrowPlan.for === forDay) return;
    var items = tomorrowPlanItems();
    /* plan only, no task rows: today's three slots are owned by
       ensureRotation (Book/CCNA/MCSA, dropping at 06:00), and
       course rows created here landed beside the rotation rows
       as duplicates — his screenshot 2026-12-21: 4 tasks with
       CCNA twice, «المفروض 3 تاسكات» */
    prefs.tomorrowPlan = { for: forDay, items: items, at: now() };
    savePrefs(); save();
  }
  /* procrastination radar: a task postponed again and again (or
     missed for days) gets split into one tiny first step */
  function procrastinatedTasks() {
    return store.tasks.filter(function (t) {
      if (t.done || t.parked) return false;
      var missedDays = t.date && t.date < todayKey() ? daysAgo(t.date) : 0;
      return (Number(t.postponeCount) || 0) >= 2 || missedDays >= 3;
    }).sort(taskOrder);
  }
  function ensureSmallSteps() {
    var changed = false;
    procrastinatedTasks().slice(0, 3).forEach(function (t) {
      if (t.smallStepAt) return;
      t.subs = Array.isArray(t.subs) ? t.subs : [];
      if (!t.subs.some(function (x) { return /٥ دقايق|5 دقايق/.test(x.title || x.t || ''); }))
        t.subs.unshift({ id: 'small-' + t.id, title: 'ابدأ بـ ٥ دقايق بس', done: false });
      t.smallStepAt = now();
      changed = true;
    });
    if (changed) save();
  }
  /* his real focus time, learned from actual sessions (28 days) */
  function bestFocusHour() {
    var byHour = {}, total = 0;
    store.sessions.forEach(function (x) {
      if (!x.start || x.date < addDays(todayKey(), -28)) return;
      var h = new Date(x.start).getHours();
      byHour[h] = (byHour[h] || 0) + (Number(x.secs) || 0);
      total += Number(x.secs) || 0;
    });
    var keys = Object.keys(byHour);
    if (keys.length < 2 || total < 3600) return null;
    return +keys.sort(function (a, b) { return byHour[b] - byHour[a]; })[0];
  }
  /* One-time: the manual seeded two of its books into the rotation on 20 Dec, so
     two of today's three slots went to books he never chose and two rows landed
     on his plan. Take the marks out and take those rows out, once. A mark he sets
     himself after this one stays: the flag stops the cleanup ever running again.
     The rows are tombstoned so the other device cannot hand them back. */
  function dropSeededRotation() {
    if (store.socRotOff) return false;
    var seeded = { 'soc-field-manual': 1, 'socm-book-eti': 1 };
    var changed = false;
    courses().forEach(function (c) {
      if (seeded[c.id] && c.dailyTrack != null) { c.dailyTrack = null; touchCourseMeta(c); changed = true; }
    });
    store.tasks = store.tasks.filter(function (t) {
      if (!t || t.src !== 'daily-rotation' || t.done) return true;
      if (!seeded[t.trackCourseId]) return true;
      tomb('del', t.id);
      changed = true;
      return false;
    });
    store.socRotOff = 1;
    if (changed) save();
    return changed;
  }
  /* Today's tasks: exactly THREE, from his three agreed sources
     (his words 2026-12-20: «اتفقنا إن هما من 3 مصادر من الكورسات
     الكتاب و CCNA و MCSA»). The slots are FIXED — one Book
     (Effective Threat Investigation), one CCNA, one MCSA — never
     a smart pick among whatever is marked, and no other course
     takes a slot.
     Mechanism, corrected by him 2027-01-02 (supersedes the
     2026-12-21 no-auto-refill trial): the three run in parallel.
     He had 3, finished 1, the day closed — next day the 2
     unfinished roll into the new day untouched AND a new task
     from the finished source drops automatically. So a slot
     finished on a PREVIOUS day refills by itself on rollover
     (once, however many days later he opens the app; a slot
     missing entirely fills too). Finishing a slot TODAY never
     refills it the same day. «Bring new tasks» is only for when
     he finishes ALL of today's daily tasks: then it fills every
     slot with its next lesson the same day, and the cycle can
     repeat. While any daily task is still open, Bring fills
     nothing early — the empty slot refills tomorrow. Extra
     course tasks he adds himself are manual and never touched.
     Sizing/order stay smart against his state: the open slots
     share the day's analysed minutes by weight, light days
     shrink and put the lightest first, push days give the heavy
     one room, and a task stuck rolling for days shrinks. */
  function rotationSlot(c) {
    var title = String((c && c.title) || '');
    if (/ccna/i.test(title)) return 'ccna';
    if (/mcsa/i.test(title)) return 'mcsa';
    if (/effective threat investigation/i.test(title) || /^book\b/i.test(title) ||
        (c && c.type === 'book') || (c && c.id === 'socm-book-eti')) return 'book';
    return null;
  }
  function ensureRotation(opts) {
    var manualBring = !!(opts && opts.manual);
    /* captured before any creation: an existing set (even from
       before this mechanism) means refills are manual only */
    var hadDailySet = !!store.dailySetAt || store.tasks.some(function (t) {
      return t.src === 'daily-rotation';
    });
    var today = todayKey();
    var all = courses().filter(function (c) { return coursePct(c) < 100; });
    /* one course per slot: his own marked course wins, then his own
       unmarked, then a seeded manual book only as a last resort */
    var slots = {};
    ['book', 'ccna', 'mcsa'].forEach(function (slot) {
      var pool = all.filter(function (c) { return rotationSlot(c) === slot; })
        .sort(function (a, b) {
          function rank(c) {
            return (c.dailyTrack != null ? 0 : 2) + (c.src === 'soc-manual' ? 1 : 0);
          }
          return rank(a) - rank(b) || (a.created || 0) - (b.created || 0);
        });
      if (pool.length) slots[slot] = pool[0];
    });
    var slotIds = {};
    Object.keys(slots).forEach(function (k) { slotIds[slots[k].id] = k; });
    if (!Object.keys(slots).length) return;
    var changed = false;
    /* mark his three once so Daily's source list shows the truth;
       after that his toggles are his — the slots stay fixed either way */
    if (!store.threeSrcMarked) {
      ['book', 'ccna', 'mcsa'].forEach(function (slot, i) {
        var c = slots[slot];
        if (c && c.dailyTrack == null) { c.dailyTrack = i; touchCourseMeta(c); changed = true; }
      });
      store.threeSrcMarked = 1; changed = true;
    }
    /* auto tasks from any other source leave the plan for good
       (tombstoned so sync cannot hand them back); done ones stay
       as history, manual tasks are never touched */
    store.tasks = store.tasks.filter(function (t) {
      if (!t || t.src !== 'daily-rotation' || t.done) return true;
      if (t.date && t.date > today) return true; /* postponed: his date wins */
      if (slotIds[t.trackCourseId]) return true;
      tomb('del', t.id); changed = true;
      return false;
    });
    /* exactly one open due task per slot, however the duplicate
       arrived — a lesson added by hand beside its rotation row,
       an old tomorrow-plan row, a sync twin. Keep the rotation
       row (today's first), tombstone the rest so sync cannot
       hand them back. Unrelated manual tasks are never touched:
       a row only counts as a slot row when it is linked to the
       slot course or named exactly like its lessons. */
    function slotOfTask(t) {
      if (t.trackCourseId && slotIds[t.trackCourseId]) return slotIds[t.trackCourseId];
      var title = String(t.title || ''), tag = String(t.tag || '');
      var found = null;
      Object.keys(slots).forEach(function (slot) {
        var c = slots[slot];
        if (tag === c.title || title.indexOf(c.title + ' \u2014 ') === 0) found = slot;
      });
      if (found) return found;
      /* an old row from the same source may carry only the course
         tag (CCNA/MCSA) or a lesson-style title — either way it is
         that slot's row and must not sit beside the auto one */
      if (/ccna/i.test(tag)) return 'ccna';
      if (/mcsa/i.test(tag)) return 'mcsa';
      if (/effective threat/i.test(tag)) return 'book';
      if (title.indexOf(' \u2014 ') > 0) {
        if (/ccna/i.test(title)) return 'ccna';
        if (/mcsa/i.test(title)) return 'mcsa';
      }
      return null;
    }
    var slotKeep = {};
    store.tasks.forEach(function (t) {
      if (!t || t.done || t.parked) return;
      if (t.src === 'tomorrow-plan') return;
      if (t.date && t.date > today) return;
      var slot = slotOfTask(t);
      if (!slot) return;
      var cur = slotKeep[slot];
      function rank(x) {
        return (x.src === 'daily-rotation' ? 0 : 2) + (x.date === today ? 0 : 1);
      }
      if (!cur || rank(t) < rank(cur) ||
          (rank(t) === rank(cur) && (t.created || 0) < (cur.created || 0)))
        slotKeep[slot] = t;
    });
    store.tasks = store.tasks.filter(function (t) {
      if (!t || t.done || t.parked) return true;
      if (t.src === 'tomorrow-plan') { tomb('del', t.id); changed = true; return false; }
      if (t.date && t.date > today) return true;
      var slot = slotOfTask(t);
      if (slot && slotKeep[slot] && t !== slotKeep[slot]
          && t.src === 'daily-rotation') {
        tomb('del', t.id); changed = true; return false;
      }
      return true;
    });
    var info = lightDayInfo(), bs = bodyState();
    var light = info.light || bs.recovery || bs.strained || bs.gymRecent;
    var push = !light && (bs.push || bs.gymBoost);
    var estCap = info.rough ? 15 : light ? 25 : push ? 50 : 40;
    /* the three share the day's analysed minutes, by item weight */
    var budget = Math.max(30, Math.min(suggestedDayMin(), estCap * 3));
    var picks = ['book', 'ccna', 'mcsa'].filter(function (s) { return slots[s]; })
      .map(function (slot) {
        var c = slots[slot];
        var mine = store.tasks.filter(function (t) {
          return t.src === 'daily-rotation' && t.trackCourseId === c.id;
        });
        /* open today row wins over a done one: after a manual
           bring, the new open task must survive later automatic
           passes beside today's finished history */
        var todayTask = mine.filter(function (t) { return t.date === today; })
          .sort(function (a, b) { return (a.done ? 1 : 0) - (b.done ? 1 : 0) ||
            (a.created || 0) - (b.created || 0); })[0] || null;
        var openOld = mine.filter(function (t) { return !t.done && t.date < today; })
          .sort(function (a, b) { return (a.created || 0) - (b.created || 0); })[0] || null;
        /* duplicate auto rows for the same slot: keep the one task */
        mine.forEach(function (t) {
          if (t.done || t === todayTask) return;
          if (t.date && t.date > today) return; /* postponed copy is his */
          if (!todayTask && t === openOld) return;
          tomb('del', t.id); t._drop = 1; changed = true;
        });
        var openMine = mine.filter(function (t) { return !t.done && !t.parked; });
        var openFuture = openMine.filter(function (t) {
          return t.date && t.date > today;
        }).sort(function (a, b) { return (a.created || 0) - (b.created || 0); })[0] || null;
        /* a manual row naming this slot's lesson occupies the slot
           (duplicate sweep already kept it over the rotation row);
           never create a rotation twin beside it, never mutate it */
        var occupant = slotKeep[slot] || null;
        var latestDoneDay = '';
        mine.forEach(function (t) {
          if (!t.done) return;
          var d = t.doneDate || t.date || '';
          if (d > latestDoneDay) latestDoneDay = d;
        });
        var item = nextLesson(c);
        var title = c.type === 'book' && !item
          ? c.title + ' — pages ' + ((c.pagesDone || 0) + 1) + '–' +
            Math.min(c.pagesTotal || 9999, (c.pagesDone || 0) + (c.bookPace || 8))
          : item && itemTitle(item) ? c.title + ' — ' + itemTitle(item) : null;
        /* the slot's current row: an open one (due, rolled, or
           postponed into the future) always wins and is never
           replaced; a done-today row blocks same-day refill on
           automatic passes but not on a manual bring (which only
           runs once every daily task is finished) */
        var task = occupant || openFuture ||
          ((manualBring && todayTask && todayTask.done && !openOld)
            ? null : (todayTask || openOld));
        var load = contentLoad({ title: (task && task.title) || title || c.title,
          tag: c.title, est: (task && task.est) || (item && Number(item.est)) || 25 });
        var stuckDays = openOld && openOld.date ? daysAgo(openOld.date) || 0 : 0;
        return { slot: slot, c: c, item: item, title: title, task: task,
          todayTask: todayTask, openOld: openOld, load: load,
          neverHad: !mine.length, latestDoneDay: latestDoneDay,
          manualOccupant: !!(occupant && occupant.src !== 'daily-rotation'),
          stuckDays: stuckDays,
          weight: (load.heavy ? 1.35 : load.light ? 0.75 : 1) *
            (load.long ? 1.2 : 1) * (stuckDays >= 3 ? 0.6 : 1) };
      });
    store.tasks = store.tasks.filter(function (t) { return !t._drop; });
    var totalW = picks.reduce(function (a, x) { return a + x.weight; }, 0) || 1;
    /* order for his state: light day lightest first, push day the
       heavy one first while the energy is there */
    var ordered = picks.slice().sort(function (a, b) {
      return light ? a.weight - b.weight : b.weight - a.weight;
    });
    ordered.forEach(function (x, i) {
      x.prio = i === 0 ? 'high' : i === 1 ? 'medium' : 'low';
    });
    picks.forEach(function (x) {
      var est = Math.round(budget * x.weight / totalW / 5) * 5;
      est = Math.max(10, Math.min(est, estCap));
      if (x.stuckDays >= 3) est = Math.min(est, 15);
      if (x.task) {
        var t = x.task;
        if (!t.done) {
          /* An automatic pass must not mutate his existing task:
             re-estimating/re-dating it here stamped rotU "now" and
             beat a manual postpone (schedU) made on the other
             device, resurrecting it onto today. Only his manual
             bring re-sizes; a task he scheduled himself
             (schedU newer than rotU) is never touched at all. */
          var manualSched = (Number(t.schedU) || 0) > (Number(t.rotU) || 0);
          if (!manualBring || manualSched || x.manualOccupant ||
              (t.date && t.date > today)) return;
          var dirty = t.date !== today || t.est !== est || t.prio !== x.prio;
          t.date = today; t.est = est; t.prio = x.prio;
          /* the open slot task stays — unless the course has
             already moved past its lesson in course order (a
             later lesson finished), in which case it retitles to
             the lesson whose turn it actually is */
          if (x.item && x.title && t.trackItemId !== x.item.id) {
            var items = courseItems(x.c);
            var taskIx = -1, nextIx = nextLessonIdx(items), lastDoneIx = -1;
            items.forEach(function (i, ix) {
              if (i.id === t.trackItemId) taskIx = ix;
              if (i && i.done) lastDoneIx = ix;
            });
            if (taskIx >= 0 && taskIx < lastDoneIx && nextIx > lastDoneIx) {
              t.title = x.title; t.trackItemId = x.item.id; dirty = true;
            }
          }
          if (dirty) { t.rotU = stampNow(); changed = true; }
        }
        return;
      }
      if (!x.title) return;
      /* automatic refill, corrected 2027-01-02: a slot finished
         on a previous day (or missing entirely) refills on
         rollover; a slot finished TODAY waits until tomorrow.
         Manual bring only reaches here with every daily task
         finished, so it may refill same-day. */
      if (!manualBring && hadDailySet && !x.neverHad &&
          !(x.latestDoneDay && x.latestDoneDay < today)) return;
      var newId = 'rot-' + x.c.id + '-' +
        (x.item ? x.item.id : 'p' + ((x.c.pagesDone || 0) + 1));
      /* never duplicate an id: if this lesson's row already
         exists done, the course has not advanced past it */
      if (store.tasks.some(function (t) { return t.id === newId; })) return;
      /* a row he deleted today stays deleted today; tomorrow
         the slot refills. An explicit manual bring overrides. */
      var delAt = store.del && Number(store.del[newId]) || 0;
      if (!manualBring && delAt &&
          logicalDayKeyOf(new Date(delAt)) === today) return;
      store.tasks.push(stamp({
        id: newId,
        title: x.title, tag: x.c.title, date: today, notes: '',
        done: false, doneDate: null, subs: [], prio: x.prio, est: est,
        repeat: 'never', src: 'daily-rotation', trackCourseId: x.c.id,
        trackItemId: x.item ? x.item.id : '', created: now()
      }));
      changed = true;
    });
    /* a set exists once any daily task has ever landed; from then
       on a finished-today slot waits for tomorrow (2027-01-02) */
    if (!store.dailySetAt && store.tasks.some(function (t) {
      return t.src === 'daily-rotation';
    })) { store.dailySetAt = now(); changed = true; }
    if (changed) save();
    return changed;
  }
  /* «هات تاسكات جديدة» (corrected 2027-01-02): only for when
     he finishes ALL of today's daily tasks — then every slot
     fills with its next lesson the same day. While any daily
     task is still open it fills nothing early; the empty slot
     refills automatically tomorrow. An automatic pass runs
     first so a slot finished yesterday / missing entirely is
     already in before the gate is judged. */
  function bringDailyTasks() {
    function openDaily() {
      return store.tasks.filter(function (t) {
        return t.src === 'daily-rotation' && !t.done && !t.parked;
      }).length;
    }
    var before = openDaily();
    ensureRotation();
    var afterAuto = openDaily();
    if (afterAuto > 0) {
      save(); renderAll();
      toast(afterAuto > before ? 'New tasks are in — good luck'
        : "Finish today's daily tasks first — the empty slot refills tomorrow");
      return afterAuto - before;
    }
    ensureRotation({ manual: true });
    var after = openDaily();
    save(); renderAll();
    toast(after > 0 ? 'New tasks are in — good luck'
      : 'Daily tasks are complete, nothing missing');
    return after;
  }

  /* ════════════════ SOC Field Manual → Daily ════════════════
     Yousef sent SOC-L1-Field-Manual.html (2026-12-20) and asked
     for it in Daily, exploited properly: 49 lessons + 7 books /
     123 chapters as rotation sources, and its recall / quiz /
     recap / Event ID / protocol / drill / log-lab / case / cheat
     content as review notes. The bank lives in js/soc-manual.js
     (lazy-loaded, ~600KB) and notes materialise progressively —
     a lesson's notes enter review when he finishes it, plus a
     3-a-day drip — so the queue never floods. Deterministic IDs
     + tombstone checks: sync dedupes across phone/laptop, and
     anything he deletes or unmarks stays deleted/unmarked. */
  var socManualLoading = false, socManualSig = '';
  function loadSocManual(cb) {
    if (window.SOC_MANUAL) { cb(); return; }
    if (socManualLoading) return;
    socManualLoading = true;
    var sc = document.createElement('script');
    sc.src = 'js/soc-manual.js';
    sc.onload = function () { socManualLoading = false; cb(); };
    sc.onerror = function () { socManualLoading = false; };
    document.head.appendChild(sc);
  }
  function ensureSocManual() {
    var data = window.SOC_MANUAL;
    if (!data) { loadSocManual(function () {
      if (ensureSocManual()) { ensureRotation(); renderAll(); } }); return false; }
    var today = todayKey(), changed = false;
    /* seed the 8 courses once. None of them goes into the rotation by itself:
       today's rows are his own three sources, and a source he never chose has no
       business taking one of those three slots. He can mark any of these books in
       Daily's source list himself. */
    data.courses.forEach(function (def) {
      if (findCourse(def.id) || (store.cdel || {})[def.id]) return;
      store.items.courses.push(Object.assign({
        id: def.id, title: def.title, sub: def.sub, status: 'active', progress: 0,
        type: 'manual', link: '', src: 'soc-manual', created: now(),
        dailyTrack: null,
        items: def.items.map(function (it) {
          return { id: it[0], title: it[1], est: it[2] || 25, sub: it[3] || '', done: false, notes: [] };
        })
      }, { u: 1 }));
      changed = true;
    });
    /* signature guard: only rescan when a manual item flips done
       or the day rolls (drip) */
    var sig = today + '|' + courses().filter(function (c) { return c.src === 'soc-manual'; })
      .map(function (c) { return (c.items || []).filter(function (i) { return i.done; }).length; })
      .join(',');
    if (sig === socManualSig && !changed) return changed;
    socManualSig = sig;
    var have = {};
    dailyItems().forEach(function (d) { have[d.id] = d; });
    var tombed = store.dydel || {};
    function addNote(def, due) {
      if (!def || have[def[0]] || tombed[def[0]]) return false;
      var note = Object.assign({
        id: def[0], title: def[2].slice(0, 90), sub: '', body: def[2] + '\n' + def[3],
        status: 'learning', progress: 0, type: def[1], date: today, created: now(),
        src: 'soc-manual',
        en: { term: def[2], def: def[3], points: [], example: '' },
        sr: { due: due, interval: 1, ease: 2.5, reps: 0, lapses: 0, reviews: 0, last: '' }
      }, { u: 1 });
      store.items.daily.push(note); have[def[0]] = note; changed = true;
      return true;
    }
    /* finished lesson/chapter → its recap + recall + quiz notes
       enter review, staggered 3 a day from tomorrow */
    var stagger = 0;
    courses().filter(function (c) { return c.src === 'soc-manual'; }).forEach(function (c) {
      (c.items || []).filter(function (i) { return i.done; }).forEach(function (i) {
        (data.notesByItem[i.id] || []).forEach(function (def) {
          if (addNote(def, addDays(today, 1 + Math.floor(stagger / 3)))) stagger++;
        });
      });
    });
    /* daily drip: 3 fresh notes a day from the Event ID / protocol
       / drill / log-lab / case / cheat bank, paused while the due
       queue is already deep */
    var dripIds = {};
    data.drip.forEach(function (def) { dripIds[def[0]] = 1; });
    var drippedToday = dailyItems().filter(function (d) {
      return dripIds[d.id] && d.date === today; }).length +
      Object.keys(tombed).filter(function (id) {
        return dripIds[id] && logicalDayKeyOf(new Date(tombed[id])) === today; }).length;
    if (drippedToday < 3 && dueNotes().length <= 12) {
      var need = 3 - drippedToday;
      for (var di = 0; di < data.drip.length && need > 0; di++) {
        if (addNote(data.drip[di], today)) need--;
      }
    }
    if (changed) save();
    return changed;
  }

  /* ════════════════ RENDER: profile + settings values ════════════════ */
  /* Freezes, for real: one earned per 7-day streak milestone
     (bank capped at 3), spent automatically on a missed day so
     the streak survives it. Settled day by day up to yesterday;
     frzU stamps the whole block so a spend on one device is not
     resurrected by max() merging on the other. */
  function settleFreezes() {
    var yesterday = addDays(calendarTodayKey(), -1);
    if (!store.frzSettled) {
      /* first run: seed from the streak he already has, no
         retroactive spends on days already gone */
      var run = 0, key = yesterday;
      for (var i = 0; i < 3650; i++) {
        var st0 = dayState(key);
        if (st0 === 'done' || st0 === 'frozen') { run++; key = addDays(key, -1); }
        else break;
      }
      store.frzRun = run; store.frzRunDay = yesterday;
      var milestones = Math.floor(run / 7);
      if (milestones > (Number(store.frzAwarded) || 0)) {
        store.freezes = Math.min(3, freezesLeft()
          + milestones - (Number(store.frzAwarded) || 0));
        store.frzAwarded = milestones;
      }
      store.frzSettled = yesterday;
      store.frzU = stampNow();
      return true;
    }
    if (store.frzSettled >= yesterday) return false;
    var changed = false;
    var day = addDays(store.frzSettled, 1);
    var guardN = 0;
    while (day <= yesterday && guardN++ < 370) {
      var studied = studiedSecsOn(day) > 0;
      var wasFrozen = (store.frozen || []).indexOf(day) >= 0;
      if (studied || wasFrozen) {
        store.frzRun = (Number(store.frzRun) || 0) + 1;
        if (studied && store.frzRun % 7 === 0) {
          store.frzAwarded = (Number(store.frzAwarded) || 0) + 1;
          if (freezesLeft() < 3) store.freezes = freezesLeft() + 1;
          store.frzLog = (store.frzLog || []).concat([
            { at: now(), day: day, text: 'earned' }]).slice(-24);
        }
      } else if (freezesLeft() > 0 && (Number(store.frzRun) || 0) > 0) {
        store.freezes = freezesLeft() - 1;
        store.frozen = (store.frozen || []).concat([day]).sort();
        store.frzRun = (Number(store.frzRun) || 0) + 1;
        store.frzLog = (store.frzLog || []).concat([
          { at: now(), day: day, text: 'spent' }]).slice(-24);
      } else {
        store.frzRun = 0;
      }
      store.frzRunDay = day;
      store.frzSettled = day;
      changed = true;
      day = addDays(day, 1);
    }
    if (changed) store.frzU = stampNow();
    return changed;
  }
  function persistAchievements() {
    var list = achievements();
    return list;
  }
  function achievements() {
    var totalMin = store.sessions.reduce(function (a, s) { return a + (Number(s.secs) || 0); }, 0) / 60;
    var goalDayKeys = {};
    store.sessions.forEach(function (s) {
      sessionCalendarKeys(s).forEach(function (k) { goalDayKeys[k] = 1; });
    });
    var goalHit = Object.keys(goalDayKeys)
      .filter(function (k) { return studiedMinOn(k) >= goalMin(); }).length;
    var list = [
      { name: '21-day streak', cur: streak(), target: 21, unit: 'days', tier: 'Gold' },
      { name: 'Goal hit 7 days', cur: goalHit, target: 7, unit: 'days', tier: 'Gold' },
      { name: '50 sessions', cur: store.sessions.length, target: 50, unit: 'sessions', tier: 'Silver' },
      { name: '3 courses finished', cur: courses().filter(function (c) { return coursePct(c) >= 100; }).length, target: 3, unit: 'courses', tier: 'Silver' },
      { name: '20 hours studied', cur: Math.floor(totalMin / 60), target: 20, unit: 'hours', tier: 'Bronze' },
      { name: '100 tasks done', cur: store.tasks.filter(function (t) { return t.done; }).length, target: 100, unit: 'tasks', tier: 'Bronze' }
    ];
    /* earned is persisted the moment it is derived true and never
       lost: a streak that later breaks does not un-earn the badge
       the sheet promises is kept */
    store.achievements = store.achievements || { earned: {} };
    store.achievements.earned = store.achievements.earned || {};
    list.forEach(function (a) {
      if (a.cur >= a.target && !store.achievements.earned[a.name])
        store.achievements.earned[a.name] = now();
      a.earned = !!store.achievements.earned[a.name];
      if (a.earned && a.cur < a.target) a.cur = a.target;
    });
    return list;
  }
  function renderProfile() {
    var today = todayKey();
    var sub = $$('[data-screen="profile"] .head .sub, [data-screen="profile"] .eyebrow')[0];
    $$('[data-screen="profile"] *').forEach(function (el) {
      if (el.children.length) return;
      var t = el.textContent;
      if (t === '12-day streak') el.textContent = streak() + '-day streak';
      else if (t === '2 freezes') el.textContent = freezesLeft() + ' freezes';
      else if (/^Slept 3h 37m/.test(t)) {
        var sl = sleepMin();
        el.textContent = sl !== null ? 'Sleep analysed in the background' + (badDay() ? ' — light day' : ' — good day') : 'Sleep not synced yet';
      } else if (/^Watch synced/.test(t)) {
        el.textContent = health && health.at
          ? 'Watch synced ' + pad(new Date(health.at).getHours()) + ':' + pad(new Date(health.at).getMinutes())
          : 'Watch syncs through Health Connect';
      } else if (t === '2h · 45m') el.textContent = fmtMin(goalMin()) + ' · ' + sessionMin() + 'm';
      else if (/unread · smart heads-up/.test(t)) el.textContent = unreadNotifs() + ' unread · smart heads-up ' + (prefs.smartHeadsUp === false ? 'off' : 'on');
      else if (/WHERE I'M AT · V/.test(t)) el.textContent = 'WHERE I\'M AT · V' + ((window.FLOW_VERSION || {}).app || '');
      else if (/^3h 37m last night/.test(t)) {
        var sl2 = sleepMin();
        el.textContent = sl2 !== null ? 'Sleep analysed in the background' + (badDay() ? ' — light day, in Daily' : ' — good day, in Daily') : 'Sleep syncs from your watch, in Daily';
      } else if (/^This month .* vs last/.test(t)) {
        var mk = calendarTodayKey().slice(0, 7);
        var lastD = new Date(); lastD.setMonth(lastD.getMonth() - 1);
        var lk = lastD.getFullYear() + '-' + pad(lastD.getMonth() + 1);
        var sum = function (prefix) {
          var pp = prefix.split('-'), dim = new Date(+pp[0], +pp[1], 0).getDate(), tot = 0;
          for (var dd = 1; dd <= dim; dd++)
            tot += studiedSecsOn(prefix + '-' + pad(dd));
          return Math.floor(tot / 60);
        };
        el.textContent = 'This month ' + fmtMin(sum(mk)) + ' vs last ' + fmtMin(sum(lk));
      }
    });
    var roleEl = $('#profileRole'); if (roleEl && prefs.role) roleEl.textContent = prefs.role;
    var lineEl = $('#profileLine'); if (lineEl && prefs.line) lineEl.textContent = prefs.line;
    var nameEl = $('#profileName') || $$('[data-screen="profile"] h3, [data-screen="profile"] .pname')[0];
    if (nameEl && prefs.name) nameEl.textContent = prefs.name;
    var totalMin = Math.floor(store.sessions.reduce(function (a, s) { return a + (Number(s.secs) || 0); }, 0) / 60);
    var studiedDaySet = {};
    store.sessions.forEach(function (s) { if (s.date && (Number(s.secs) || 0) > 0) studiedDaySet[s.date] = 1; });
    var daysStudied = Object.keys(studiedDaySet).length;
    var nums = $$('[data-screen="profile"] .stats > div, [data-screen="profile"] .stats > button, [data-screen="profile"] .progress-grid > div');
    nums.forEach(function (cell) {
      var b = cell.querySelector('b'); var spans = cell.querySelectorAll('span'); var s = spans[spans.length - 1];
      if (!b || !s) return;
      if (/streak/.test(s.textContent)) b.textContent = streak();
      else if (/days studied/.test(s.textContent)) b.textContent = daysStudied;
      else if (/hours total|studied/.test(s.textContent)) b.textContent = fmtMin(totalMin);
      else if (/sessions/.test(s.textContent)) b.textContent = store.sessions.length;
      else if (/tasks done/.test(s.textContent)) b.textContent = store.tasks.filter(function (t) { return t.done; }).length;
      else if (/courses/.test(s.textContent)) b.textContent = courses().filter(function (c) { return coursePct(c) >= 100; }).length;
      else if (/applications/.test(s.textContent)) b.textContent = apps().length;
      else if (/notes/.test(s.textContent)) b.textContent = dailyItems().length;
    });
    var ach = achievements().sort(function (a, b) { return (b.cur / b.target) - (a.cur / a.target); });
    var achRows = $$('[data-screen="profile"] .ach .row, [data-screen="profile"] .ach-row, [data-screen="profile"] [data-ach]');
    achRows.forEach(function (row, i) {
      var a = ach[i]; if (!a) return;
      var pct = Math.min(100, Math.round(a.cur / a.target * 100));
      var h = row.querySelector('h4, h5, b');
      if (h) h.innerHTML = esc(a.name) + (i === 0 ? ' <span class="pf-nearest-tag">NEAREST</span>' : '');
      var p = row.querySelector('p');
      if (p) p.textContent = Math.min(a.cur, a.target) + ' of ' + a.target + ' ' + a.unit + ' · ' + pct + '%';
      var bar = row.querySelector('.bar i'); if (bar) bar.style.width = pct + '%';
      var tier = row.querySelector('.tier, .pill'); if (tier) tier.textContent = a.tier;
      row.classList.toggle('nearest', i === 0);
    });
    var achSec = $$('[data-screen="profile"] .sec').filter(function (x) {
      var h = x.querySelector('h3'); return h && h.textContent === 'Achievements';
    })[0];
    if (achSec) { var asp = achSec.querySelector('span'); if (asp) asp.textContent = ach.length + ' TOTAL'; }
    renderProfileExtras();
    renderProfileMonth();
    renderWatchState();
  }
  function monthStudiedMin(prefix) {
    var pp = prefix.split('-'), dim = new Date(+pp[0], +pp[1], 0).getDate(), tot = 0;
    for (var dd = 1; dd <= dim; dd++) tot += studiedSecsOn(prefix + '-' + pad(dd));
    return Math.floor(tot / 60);
  }
  function longestStreak() {
    var set = {};
    store.sessions.forEach(function (x) {
      sessionCalendarKeys(x).forEach(function (k) {
        if (sessionSecsOn(x, k) > 0) set[k] = 1;
      });
    });
    (store.frozen || []).forEach(function (k) { set[k] = 1; });
    var best = 0;
    Object.keys(set).forEach(function (k) {
      if (set[addDays(k, -1)]) return;
      var n = 0, cur = k;
      while (set[cur]) { n++; cur = addDays(cur, 1); }
      if (n > best) best = n;
    });
    return Math.max(best, streak());
  }
  function goalHitLast7() {
    var hit = 0;
    for (var i = 0; i < 7; i++) if (studiedMinOn(addDays(calendarTodayKey(), -i)) >= goalMin()) hit++;
    return hit;
  }
  function hourLabel(h) {
    if (h === null || h === undefined) return '—';
    return (h % 12 === 0 ? 12 : h % 12) + ' ' + (h < 12 ? 'AM' : 'PM');
  }
  function setStatValue(btn, val) {
    var b = btn && btn.querySelector('b'); if (!b) return;
    var done = false;
    Array.prototype.forEach.call(b.childNodes, function (n) {
      if (n.nodeType === 3 && n.textContent.trim()) { n.textContent = val; done = true; }
    });
    if (!done) b.appendChild(document.createTextNode(val));
  }
  function renderProfileExtras() {
    var vals = {
      freezes: String(freezesLeft()), longest: String(longestStreak()),
      goalpct: Math.round(goalHitLast7() / 7 * 100) + '%', besthour: hourLabel(bestFocusHour())
    };
    $$('[data-screen="profile"] [data-pstat]').forEach(function (btn) {
      if (vals[btn.dataset.pstat] !== undefined) setStatValue(btn, vals[btn.dataset.pstat]);
    });
    var next = courses().filter(function (c) { return coursePct(c) < 100; })[0];
    $$('[data-screen="profile"] [data-xrow]').forEach(function (row) {
      var h = row.querySelector('h4'), p = row.querySelector('p'); if (!h) return;
      if (/^Next:/.test(h.textContent) || h.dataset.realNext) {
        h.dataset.realNext = '1';
        h.textContent = next ? courseNext(next).replace(/^Next: /, '') : 'Add a course';
        if (p) p.textContent = next ? next.title + ' · ' + coursePct(next) + '% done'
          : 'Your next lesson lands here once a course is in.';
        var bar = row.querySelector('.pf-next-bar i');
        if (bar) bar.style.width = (next ? coursePct(next) : 0) + '%';
      } else if (h.textContent.trim() === 'Weekly review' && p) {
        var lastD = new Date(); lastD.setMonth(lastD.getMonth() - 1);
        var lk = lastD.getFullYear() + '-' + pad(lastD.getMonth() + 1);
        var curMin = monthStudiedMin(calendarTodayKey().slice(0, 7));
        var lastMin = monthStudiedMin(lk);
        p.textContent = 'This month ' + fmtMin(curMin) + ' vs last ' + fmtMin(lastMin);
        var peak = Math.max(curMin, lastMin, 1);
        var curBar = row.querySelector('.pf-week-bars .cur b');
        var lastBar = row.querySelector('.pf-week-bars .last b');
        if (curBar) curBar.style.width = Math.round(curMin / peak * 100) + '%';
        if (lastBar) lastBar.style.width = Math.round(lastMin / peak * 100) + '%';
      }
    });
  }
  function renderProfileMonth() {
    /* GitHub-style contribution graph: last 20 weeks, weeks across,
       days down (Saturday first, his week), green intensity by the
       minutes studied that day. Tap a square for that day. */
    var grid = $('#profileMonth'); if (!grid) return;
    var WEEKS = 20;
    var today = new Date(); today.setHours(0, 0, 0, 0);
    var start = new Date(today);
    start.setDate(start.getDate() - ((start.getDay() + 1) % 7) - (WEEKS - 1) * 7);
    var html = '', months = '', studiedDays = 0, lastMonth = -1;
    for (var w = 0; w < WEEKS; w++) {
      var weekStart = new Date(start); weekStart.setDate(start.getDate() + w * 7);
      if (weekStart.getMonth() !== lastMonth) {
        lastMonth = weekStart.getMonth();
        months += '<span style="left:' + (w / WEEKS * 100) + '%">' +
          ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][lastMonth] + '</span>';
      }
      for (var r = 0; r < 7; r++) {
        var d = new Date(start); d.setDate(start.getDate() + w * 7 + r);
        if (d > today) { html += '<i class="future"></i>'; continue; }
        var key = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
        var mins = Math.floor(studiedSecsOn(key) / 60);
        if (mins > 0) studiedDays++;
        var lvl = mins <= 0 ? 0 : mins < 30 ? 1 : mins < 60 ? 2 : mins < 120 ? 3 : 4;
        var cls = (lvl ? 'l' + lvl : '') + (d.getTime() === today.getTime() ? ' today' : '');
        html += '<button type="button" class="' + cls.trim() + '" data-pday="' + d.getDate() +
          '" data-pkey="' + key + '" aria-label="' + key + ', ' + mins + ' minutes studied"></button>';
      }
    }
    grid.innerHTML = html;
    var mEl = $('#profileMonths'); if (mEl) mEl.innerHTML = months;
    var sec = grid.closest('.rows');
    var head = sec && sec.previousElementSibling;
    if (head) {
      var h3 = head.querySelector('h3'), sp = head.querySelector('span');
      if (h3) h3.textContent = 'Study activity';
      if (sp) sp.textContent = studiedDays + ' DAYS STUDIED';
    }
  }
  function watchSyncLabel() {
    return health && health.at
      ? pad(new Date(health.at).getHours()) + ':' + pad(new Date(health.at).getMinutes()) : null;
  }
  function renderWatchState() {
    var at = watchSyncLabel();
    var S = window.__settingsState;
    if (S) { S.lastSync = at || ''; if (at) applyPermState({ 'Health Connect': true }); }
    $$('*').forEach(function (el) {
      if (el.children.length) return;
      var t = el.textContent.trim();
      if (/^SYNCED /.test(t) || t === 'NOT SYNCED') el.textContent = at ? 'SYNCED ' + at : 'NOT SYNCED';
      else if (/last synced/.test(t) || t === 'Health Connect · not synced yet')
        el.textContent = at ? 'Health Connect · last synced ' + at : 'Health Connect · not synced yet';
    });
    $$('.row').forEach(function (row) {
      var h = row.querySelector('h4'); if (!h) return;
      if (h.textContent.trim() === 'Samsung Watch') {
        var pill = row.querySelector('.pill, .set-val');
        if (pill) pill.textContent = at ? 'Synced ' + at : 'Not synced';
      }
    });
  }
  function renderSettingsValues() {
    var v = (window.FLOW_VERSION || {}).app || '';
    $$('[data-screen="settings"] *').forEach(function (el) {
      if (el.children.length) return;
      var t = el.textContent.trim();
      if (t === '2h · 45m') el.textContent = fmtMin(goalMin()) + ' · ' + sessionMin() + 'm';
      else if (el.hasAttribute('data-app-version')) el.textContent = 'v' + v;
      else if (/^You are on [\d.]+$/.test(t)) el.textContent = 'You are on ' + v;
      else if (/3h 12m today|Usage access shows|today · .* pickups|Usage access off/.test(t)) el.textContent = phoneReportLine();
      else if (/Sleep 7:30/.test(t)) {
        el.textContent = health && health.at
          ? 'Analysed in the background · synced ' + pad(new Date(health.at).getHours()) + ':' + pad(new Date(health.at).getMinutes())
          : 'Not synced yet — tap Sync now';
      } else if (/Up to date · 2 min ago/.test(t)) el.textContent = syncStatusLine();
      else if (t === '14.2 MB') el.textContent = storageLine();
      else if (t === 'Synced') el.textContent = localStorage.getItem('wia.v3.flowkey') ? 'Synced' : 'Local only';
    });
    renderWatchState();
    renderShieldLine();
    guard('serverBackupRow', function () {
      if (document.getElementById('serverBackupRow')) return;
      var rows = $$('[data-screen="settings"] .row');
      var anchor = rows.filter(function (r) {
        var h = r.querySelector('h4');
        return h && h.textContent.trim() === 'Backup & export';
      })[0];
      if (!anchor || !anchor.parentNode) return;
      var row = document.createElement('div');
      row.className = 'row'; row.id = 'serverBackupRow';
      var n = (store.serverBackups || []).length;
      row.innerHTML = '<span class="grow"><h4>Server backups</h4><p>' +
        (n ? n + ' dated copies on the server' : 'Daily dated copy on the server') +
        '</p></span><span class="pill">7 days</span>';
      anchor.parentNode.insertBefore(row, anchor.nextSibling);
    });
    var goalVal = $('#setGoalVal');
    if (goalVal) goalVal.textContent = fmtMin(goalMin()) + ' · ' + sessionMin() + 'm';
    var breakVal = $('#breakVal');
    if (breakVal) breakVal.textContent = (Number(settings().shortBreakMin) || 5) + 'm';
    ['#setSmart', '#notifToggle'].forEach(function (sel) {
      var t = $(sel); if (t) t.classList.toggle('on', prefs.smartNotif !== false);
    });
    var quietVal = $('#quietVal');
    if (quietVal) quietVal.textContent = (prefs.quietFrom || '05:00') + ' – ' + (prefs.quietTo || '16:00');
    /* restore toggle states from prefs */
    $$('[data-x-toggle]').forEach(function (t) {
      var key = 'toggle:' + t.dataset.xToggle;
      if (prefs[key] !== undefined) t.classList.toggle('on', !!prefs[key]);
    });
    $$('[data-setting]').forEach(function (t) {
      var key = 'toggle:' + t.dataset.setting;
      if (prefs[key] !== undefined) t.classList.toggle('on', !!prefs[key]);
    });
  }
  function phoneReportFor(key) {
    return (store.phoneReports || []).filter(function (r) { return r.date === key; })[0] || null;
  }
  function phoneReportLine() {
    var r = phoneReportFor(todayKey());
    if (!r) return capPlugin('UsageStats') ? 'Usage access shows today vs yesterday'
      : 'Phone report lives in the app on your phone';
    if (r.granted === false) return 'Usage access off — allow it in Permissions';
    return fmtMin((r.secs || 0) / 60) + ' today · ' + (r.opens || 0) + ' pickups';
  }
  var phoneReportAt = 0;
  function refreshPhoneReport(force) {
    var us = capPlugin('UsageStats');
    if (!us || !us.report) return Promise.resolve(false);
    if (!force && now() - phoneReportAt < 10 * 60 * 1000) return Promise.resolve(false);
    phoneReportAt = now();
    var today = todayKey(), yest = addDays(today, -1);
    var startOf = function (key) { var p = key.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]).getTime(); };
    var pull = function (key, end) {
      return us.report({ start: startOf(key), end: end }).then(function (r) {
        store.phoneReports = (store.phoneReports || []).filter(function (x) { return x.date !== key; });
        store.phoneReports.push({ date: key, secs: (r && r.secs) || 0, opens: (r && r.opens) || 0,
          apps: (r && r.apps) || [], granted: !!(r && r.granted), at: now() });
        store.phoneReports.sort(function (a, b) { return a.date < b.date ? -1 : 1; });
        store.phoneReports = store.phoneReports.slice(-31);
      });
    };
    return pull(today, now()).then(function () { return pull(yest, startOf(today)); })
      .then(function () { save(); renderSettingsValues(); renderShieldLine(); return true; })
      .catch(function () { return false; });
  }
  var shieldBlocked = null, shieldCountAt = 0;
  function refreshShieldCount() {
    var fs = capPlugin('FocusShield');
    if (!fs || !fs.status || now() - shieldCountAt < 60 * 1000) return;
    shieldCountAt = now();
    fs.status().then(function (st) {
      if (st && typeof st.blockedCount === 'number') { shieldBlocked = st.blockedCount; renderShieldLine(); }
    }).catch(function () {});
  }
  function renderShieldLine() {
    refreshShieldCount();
    var S = window.__settingsState || {};
    $$('.dark-row, .row').forEach(function (row) {
      var h = row.querySelector('h5, h4'); if (!h) return;
      var p = row.querySelector('p'); if (!p) return;
      if (/Focus shield/.test(h.textContent)) {
        h.textContent = S.shield === false ? 'Focus shield off' : 'Focus shield on';
        p.textContent = S.shield === false ? 'Turn it on and social apps pause while the timer runs'
          : 'Social apps paused' + (shieldBlocked !== null
            ? ' · ' + shieldBlocked + ' pickups blocked' : ' while the timer runs');
      } else if (h.textContent.trim() === 'Phone report') {
        p.textContent = phoneReportLine();
      }
    });
  }
  function openPhoneSheet() {
    var body = makeSheet('phonereport', 'Phone & distraction report', 'Today vs yesterday, from Usage access.');
    var paint = function () {
      var t = phoneReportFor(todayKey()), y = phoneReportFor(addDays(todayKey(), -1));
      if (!capPlugin('UsageStats')) {
        body.innerHTML = '<p class="small-note">التقرير دا بيشتغل في التطبيق على الموبايل، من Usage access الحقيقي.</p>';
        return;
      }
      if (!t || t.granted === false) {
        body.innerHTML = '<p class="small-note">Usage access is off, so the duck cannot count screen time or pickups yet.</p>' +
          '<button type="button" class="btn wide" id="phoneAllow" style="margin-top:14px">Allow Usage access</button>';
        var btn = $('#phoneAllow');
        if (btn) btn.onclick = function () {
          var us = capPlugin('UsageStats');
          if (us && us.requestAccess) us.requestAccess().then(function () {
            toast('اسمح لـ Where I\'m At وبعدين ارجع هنا');
          }).catch(function () {});
        };
        return;
      }
      var delta = y && y.granted ? Math.round(((t.secs || 0) - (y.secs || 0)) / 60) : null;
      var top = (t.apps || [])[0];
      var distractToday = (store.distractions || []).filter(function (d) {
        return d.at && logicalDayKeyOf(new Date(d.at)) === todayKey();
      }).length;
      body.innerHTML = '<div class="x-grid2">' +
        '<div class="x-stat"><b>' + fmtMin((t.secs || 0) / 60) + '</b><span>screen today' +
        (delta !== null ? ' · ' + (delta <= 0 ? '−' : '+') + fmtMin(Math.abs(delta)) + ' vs yesterday' : '') + '</span></div>' +
        '<div class="x-stat"><b>' + (t.opens || 0) + '</b><span>pickups today</span></div>' +
        '<div class="x-stat"><b>' + (shieldBlocked !== null ? shieldBlocked : '—') + '</b><span>shield blocks in focus</span></div>' +
        '<div class="x-stat"><b>' + esc(top ? top.label : '—') + '</b><span>top app' +
        (top ? ' · ' + fmtMin((top.secs || 0) / 60) : '') + '</span></div></div>' +
        '<p class="small-note">' + (distractToday
          ? 'سجلت ' + distractToday + ' مرة تشتيت النهاردة — الشيلد بيحجب التطبيقات وقت السيشن.'
          : 'مفيش تشتيت متسجل النهاردة. الشيلد بيحجب التطبيقات وقت السيشن.') + '</p>' +
        ((t.apps || []).length ? '<div class="rows" style="margin-top:10px">' + t.apps.slice(0, 5).map(function (a) {
          return '<div class="row"><span class="grow"><h4>' + esc(a.label) + '</h4><p>' +
            (a.opens || 0) + ' opens</p></span><span class="pill">' + fmtMin((a.secs || 0) / 60) + '</span></div>';
        }).join('') + '</div>' : '');
    };
    paint();
    if (window.__openSheet) window.__openSheet('phonereport');
    refreshPhoneReport(true).then(paint);
    refreshShieldCount();
  }
  function syncStatusLine() {
    try {
      var meta = JSON.parse(localStorage.getItem('wia.v3.flowsync') || 'null');
      if (!localStorage.getItem('wia.v3.flowkey')) return 'No sync key yet — data stays on this phone';
      if (meta && meta.err) return 'Last sync failed (' + meta.err + ') — tap Save key & sync now to retry';
      if (meta && meta.at) return 'Up to date · ' + fmtDay(dayKeyOf(new Date(meta.at)));
    } catch (_) {}
    return 'Sync key set — first sync on next change';
  }
  function storageLine() {
    try {
      var bytes = (localStorage.getItem(FLOW_KEY) || '').length;
      return bytes > 1048576 ? (bytes / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(bytes / 1024)) + ' KB';
    } catch (_) { return '—'; }
  }

  /* ════════════════ notifications panel (real state) ════════════════ */
  function notifItems() {
    var items = [];
    var today = todayKey();
    followUpsDue().forEach(function (a) {
      items.push({ id: 'fu-' + a.id, title: 'متابعة مستنية', body: a.title + ' — ابعت متابعة قصيرة النهاردة', go: 'jobs', open: '#/jobs?app=' + encodeURIComponent(a.id) });
    });
    missedTasks().slice(0, 3).forEach(function (t) {
      items.push({ id: 'miss-' + t.id, title: 'مهمة فاتت', body: t.title + ' — رجّعها لنهاردة أو اقفلها', go: 'tasks', open: '#/tasks?task=' + encodeURIComponent(t.id) });
    });
    var due = dueNotes();
    if (due.length) items.push({ id: 'due-' + today, title: 'مراجعة النهاردة', body: due.length + ' نوت مستنية في Daily', go: 'daily', open: '#/daily?section=review' });
    if (studiedMinOn(calendarTodayKey()) === 0 && new Date().getHours() >= 12) {
      items.push({ id: 'start-' + today, title: 'لسه ما بدأتش', body: 'سيشن ' + suggestedMin() + ' دقيقة تحفظ الستريك ' + streak() + ' يوم', go: 'tasks', open: '#/focus' });
    }
    if (studiedMinOn(calendarTodayKey()) >= goalMin()) {
      items.push({ id: 'goal-' + today, title: 'هدف النهاردة خلص', body: fmtMin(studiedMinOn(calendarTodayKey())) + ' مذاكرة — عاش', go: 'profile', open: '#/profile' });
    }
    return items;
  }
  function readNotifIds() {
    try { return JSON.parse(localStorage.getItem('wia.v3.notifRead') || '{}'); } catch (_) { return {}; }
  }
  function unreadNotifs() {
    var read = readNotifIds();
    return notifItems().filter(function (n) { return !read[n.id]; }).length;
  }
  function renderNotifs() {
    var panel = $('#notifPanel'); if (!panel) return;
    var list = panel.querySelector('.notif-list, .np-list') || panel;
    var items = notifItems().slice(0, 8), read = readNotifIds();
    var html = items.length ? items.map(function (n) {
      return '<button type="button" class="notif' + (read[n.id] ? '' : ' unread') + '" data-notif-go="' + n.go +
        '" data-notif-open="' + esc(n.open || '') + '" data-notif-id="' + n.id + '">' +
        '<span class="grow"><b dir="rtl" lang="ar">' + esc(n.title) + '</b><p dir="rtl" lang="ar">' + esc(n.body) + '</p></span></button>';
    }).join('') : '<p class="small-note" dir="rtl" lang="ar">مفيش تنبيهات دلوقتي — البطه مرتاحة.</p>';
    var holder = panel.querySelector('[data-notif-holder]');
    if (!holder) {
      holder = document.createElement('div');
      holder.dataset.notifHolder = '1';
      var old = $$('.notif', panel);
      if (old.length) { old[0].before(holder); old.forEach(function (o) { o.remove(); }); }
      else list.appendChild(holder);
    }
    holder.innerHTML = html;
    var badge = $('#bellBadge');
    var unread = unreadNotifs();
    if (badge) { badge.textContent = unread; badge.style.display = unread ? '' : 'none'; }
    var head = $('#notifSub');
    if (head) head.textContent = unread ? unread + ' new' : 'All read';
  }

  /* ════════════════ focus engine ════════════════ */
  function liveElapsedSecs() {
    var live = store.live; if (!live) return 0;
    var end = live.paused ? live.pausedAt : now();
    var secs = Math.max(0, Math.floor((end - live.startedAt - (live.pausedAccum || 0)) / 1000));
    /* display/credit never past the planned length, even while an
       expired session waits to be settled */
    if (Number(live.totalMs) > 0)
      secs = Math.min(secs, Math.round(Number(live.totalMs) / 1000));
    return secs;
  }
  /* ── synced break: one break state on phone, laptop, widget and
     bubble. store.break {id,endsAt,totalMs,kind,startedAt} with
     breakU as its LWW stamp; starting a session anywhere clears
     it everywhere; the end ping fires once (breakPinged). ── */
  function touchBreak() {
    store.breakU = Math.max(stampNow(), (Number(store.breakU) || 0) + 1);
  }
  function activeBreak() {
    var b = store.break;
    return b && Number(b.endsAt) > now() ? b : null;
  }
  function startBreak(kind, mins) {
    var totalMs = Math.max(60000, Math.round((Number(mins)
      || (kind === 'long' ? Number(settings().longBreakMin) || 15
        : Number(settings().shortBreakMin) || 5)) * 60000));
    store.break = { id: uid('break'), kind: kind === 'long' ? 'long' : 'short',
      startedAt: now(), totalMs: totalMs, endsAt: now() + totalMs };
    touchBreak();
    /* this device owns the end ping for this break (it arms the
       native alarm / shows the toast); the other device settles
       silently, so the ping lands exactly once */
    try { localStorage.setItem('wia.breakOwner', store.break.id); } catch (_) {}
    guard('breakCancelOld', function () { cancelOneNative(7314); });
    if (prefs.smartNotif !== false && prefs['toggle:Break reminder'] !== false
        && !quietAt(new Date(store.break.endsAt))) {
      guard('breakNotif', function () {
        scheduleOneNative(7301, 'البريك خلص', 'يلا ارجع نكمّل على مهلنا، أنا مستنياك',
          store.break.endsAt, 7310, '#/focus');
      });
    }
    save(); syncLiveNow(); renderAll(); pushBubblePlan();
    guard('widgetBreak', writeWidgetSummary);
    return store.break;
  }
  function clearBreak() {
    if (!store.break) return false;
    store.break = null; touchBreak();
    guard('breakCancel', function () { cancelOneNative(7301); });
    return true;
  }
  /* break reached its end: ping once, then clear. Whichever device
     notices first marks breakPinged in the synced doc, so the
     other never pings again for the same break. */
  function settleBreak() {
    var b = store.break;
    if (!b || Number(b.endsAt) > now()) return false;
    var fresh = now() - Number(b.endsAt) < 30 * 60000;
    var already = store.breakPinged === b.id;
    var owner = false;
    try { owner = localStorage.getItem('wia.breakOwner') === b.id; } catch (_) {}
    /* the native alarm armed at startBreak IS the ping on the
       owner phone; settle must not schedule a second one. On a
       non-native owner (laptop) the toast below is the ping. */
    if (owner && isNative()) already = true;
    store.breakPinged = b.id;
    store.break = null; touchBreak();
    if (fresh && !already && owner && !store.live
        && prefs.smartNotif !== false
        && prefs['toggle:Break reminder'] !== false
        && !quietAt(new Date())) {
      if (isNative()) {
        guard('breakPing', function () {
          scheduleOneNative(7301, 'البريك خلص', 'يلا ارجع نكمّل على مهلنا، أنا مستنياك',
            now() + 1000, 7310, '#/focus');
        });
      } else toast('البريك خلص — يلا نكمّل');
    }
    save(); syncLiveNow(); renderAll(); pushBubblePlan();
    guard('widgetBreakEnd', writeWidgetSummary);
    return true;
  }
  function liveLeftSecs() {
    if (!store.live) return 0;
    return Math.max(0, Math.round(store.live.totalMs / 1000) - liveElapsedSecs());
  }
  var focusTick = 0;
  /* liveU must beat the other device's last liveU even when this
     clock runs behind theirs, or a pause/resume is silently
     rejected by the merge and the two timers disagree. */
  function touchLive() {
    store.liveU = Math.max(stampNow(), (Number(store.liveU) || 0) + 1);
  }
  /* Timer changes post to the cloud immediately, not on save()'s
     2.6s debounce: that delay plus the other device's poll was
     the 'not instant' gap he felt between the two timers. */
  function syncLiveNow() {
    flushSave();
    guard('syncLiveNow', function () { syncNow(); });
  }
  function startFocus(task, mins) {
    mins = Math.max(1, Math.round(mins || suggestedMin()));
    recordSuggestionChoice(mins);
    /* replacing a live session must bank it and tombstone its id:
       overwriting silently lost its time, and with no liveEnded
       mark the other device's copy won the next merge and
       bank-and-killed this new session (audit 2027-01-01) */
    if (store.live) {
      commitSession(store.live, liveElapsedSecs());
      store.liveEnded = store.liveEnded || {};
      if (store.live.id) store.liveEnded[store.live.id] = stampNow();
    }
    clearBreak();
    store.live = {
      id: uid('live'), taskId: task ? task.id : '', title: task ? task.title : 'Free focus',
      startedAt: now(), totalMs: mins * 60000, paused: false, pausedAccum: 0, pausedAt: 0,
      segments: [], segStartElapsed: 0, doneTaskIds: [],
      runs: [{ from: now(), to: 0 }],
      device: isNative() ? 'android' : 'web', devId: localStorage.getItem('wia.devid') || ''
    };
    touchLive();
    save(); syncLiveNow(); renderAll();
    guard('breakCancel', function(){ cancelOneNative(7301); });
    guard('notifsNow', scheduleNotifications);
    nativeFocusStart(true);
    syncShield(true);
    ensureShieldPerms();
    openFocusUI();
    toast('بدأنا — البطه ماسكة الوقت');
  }
  function pauseFocus() {
    if (!store.live || store.live.paused) return;
    store.live.paused = true; store.live.pausedAt = now(); closeRun(store.live, store.live.pausedAt); touchLive();
    save(); syncLiveNow(); nativeFocusAction('pause'); syncShield(true); renderFocusUI(); renderAll(); pushBubblePlan(); guard('notifsNow', scheduleNotifications);
    /* minutes are recorded at pause: a waiting update may show now */
    guard('updOnPause', maybeShowPendingUpdate);
  }
  function resumeFocus() {
    if (!store.live || !store.live.paused) return;
    if (store.live.pausedAt) store.live.pausedAccum = (store.live.pausedAccum || 0) + Math.max(0, now() - store.live.pausedAt);
    store.live.paused = false; store.live.pausedAt = 0; openRun(store.live, now()); touchLive();
    save(); syncLiveNow(); nativeFocusAction('resume'); syncShield(true); renderFocusUI(); renderAll(); pushBubblePlan(); guard('breakCancel', function(){ cancelOneNative(7301); }); guard('notifsNow', scheduleNotifications);
  }
  /* one session state everywhere, and the store is its only source
     of truth. App pause/resume must NOT delegate to the native
     pause/resume actions: those recompute the remaining time from
     the service's own endsAt/pauseLeft, which a sync-adopted pause
     (paused on the desktop, mirrored here via start{paused:true})
     never updated — so resuming in the app revived the stale
     pauseLeft from an earlier pause and the notification counted
     38:08 while the focus screen said 17:15 (his screenshots
     2026-12-21 03:48). Re-anchoring the service from the store on
     every transition makes the two numbers the same by construction.
     Notification/float/watch taps still drive the native actions;
     consumeNativeFocusAction adopts them and re-anchors after. */
  function nativeFocusAction(action) { nativeFocusSync(); }
  function endFocus(natural) {
    var live = store.live; if (!live) return;
    var secs = liveElapsedSecs();
    recordSuggestionOutcome(secs);
    commitSession(live, secs);
    /* remembered so the duck can react to HOW the session ended:
       stopped early, aborted, finished naturally — see the reactive
       reminders in scheduleNotifications */
    store.lastEnd = {
      at: now(), secs: secs, plannedMs: live.totalMs || 0,
      natural: !!natural, title: live.title || '', taskId: live.taskId || ''
    };
    store.liveEnded = store.liveEnded || {};
    if (live.id) store.liveEnded[live.id] = stampNow();
    closeRun(live, now());
    store.live = null; touchLive();
    var fl = capPlugin('FocusLive');
    if (fl) guard('focusStop', function () { fl.stop({ sessionId: live.id || '' }); });
    syncShield(true);
    save(); syncLiveNow(); renderAll(); guard('notifsNow', scheduleNotifications);
    if (secs >= 60) showQualitySheet(live, secs, natural);
    else toast(natural ? 'خلصت السيشن — عاش' : 'وقّفنا السيشن');
  }
  function commitSession(live, secs) {
    /* never credit more than the planned length: a session that
       expired while every device was closed is not hours of study */
    if (Number(live.totalMs) > 0)
      secs = Math.min(secs, Math.round(Number(live.totalMs) / 1000));
    /* wall runs are the truth when present: a stale paused session
       whose pausedAccum never caught up must not bank the hours it
       sat paused (merge-loser path) */
    var runsTotal = liveRuns(live, now()).reduce(function (a, r) {
      return a + (r.to - r.from) / 1000; }, 0);
    if (Array.isArray(live.runs) && live.runs.length && runsTotal > 0)
      secs = Math.min(secs, Math.floor(runsTotal));
    secs = Math.max(0, Math.floor(secs));
    if (secs < 20) return;
    /* bank the final task segment, then normalise: task segments
       must partition [0, secs] — overlaps from merged copies or a
       double switch used to double-count the shared stretch */
    if (!Array.isArray(live.segments)) live.segments = [];
    var segFrom = Number(live.segStartElapsed) || 0;
    if (secs > segFrom) live.segments.push({ taskId: live.taskId || '', from: segFrom, to: secs });
    live.segStartElapsed = Math.max(segFrom, secs);
    var rawSegs = live.segments
      .map(function (g) {
        return { taskId: g.taskId || '',
          from: Math.max(0, Math.min(secs, Number(g.from) || 0)),
          to: Math.max(0, Math.min(secs, Number(g.to) || 0)) };
      })
      .filter(function (g) { return g.to > g.from; })
      .sort(function (a, b) { return a.from - b.from || a.to - b.to
        || (a.taskId < b.taskId ? -1 : 1); });
    var segs = [], covered = 0;
    rawSegs.forEach(function (g) {
      var from = Math.max(g.from, covered);
      if (g.to > from) { segs.push({ taskId: g.taskId, from: from, to: g.to }); covered = g.to; }
    });
    if (!segs.length) segs = [{ taskId: live.taskId || '', from: 0, to: secs }];
    /* map elapsed segments onto wall-clock runs, so a pause across
       midnight credits each day with the stretch that ran in it */
    var runs = liveRuns(live, live.paused && live.pausedAt ? live.pausedAt : now());
    if (!runs.length)
      runs = [{ from: Number(live.startedAt) || now(),
        to: (Number(live.startedAt) || now()) + secs * 1000 }];
    /* elapsed offset of each run start */
    var runOffsets = [], acc = 0;
    runs.forEach(function (r) {
      runOffsets.push(acc);
      acc += Math.floor((r.to - r.from) / 1000);
    });
    var idx = 0;
    segs.forEach(function (g) {
      /* wall chunks of this task segment */
      var chunks = [];
      runs.forEach(function (r, ri) {
        var runFrom = runOffsets[ri];
        var runTo = runFrom + Math.floor((r.to - r.from) / 1000);
        var lo = Math.max(g.from, runFrom), hi = Math.min(g.to, runTo);
        if (hi > lo) chunks.push({
          from: r.from + (lo - runFrom) * 1000,
          to: r.from + (hi - runFrom) * 1000 });
      });
      if (!chunks.length) {
        var base = Number(live.startedAt) || now();
        chunks = [{ from: base + g.from * 1000, to: base + g.to * 1000 }];
      }
      chunks.forEach(function (chunk) {
        /* split at local midnight, deterministically ordered */
        var cursor = chunk.from;
        var guardN = 0;
        while (cursor < chunk.to && guardN++ <= 8) {
          var d = new Date(cursor);
          var boundary = new Date(d.getFullYear(), d.getMonth(),
            d.getDate() + 1, 0, 0, 0).getTime();
          var pieceTo = Math.min(chunk.to, boundary);
          var pieceSecs = Math.floor((pieceTo - cursor) / 1000);
          if (pieceSecs > 0) {
            var rowId = 's-' + live.id + (idx ? '-' + idx : '');
            /* idempotent: ending the same session twice (both
               devices, or a resurrected copy) never double-counts */
            if (!store.sessions.some(function (x) { return x.id === rowId; }))
              store.sessions.push(stamp({
                id: rowId, taskId: g.taskId || '',
                date: dayKeyOf(new Date(cursor)), start: cursor,
                wallFrom: cursor, wallTo: cursor + pieceSecs * 1000,
                secs: pieceSecs, manual: false
              }));
            idx++;
          }
          cursor = pieceTo;
        }
      });
    });
    /* goal check excludes the still-live elapsed: the rows just
       committed already carry it, counting both double-credited */
    var goalMinsNow = Math.floor((studiedSecsOn(calendarTodayKey())
      - (store.live && store.live.id === live.id ? liveElapsedSecs() : 0)) / 60);
    if (goalMinsNow >= goalMin() && store.goalDay !== calendarTodayKey()) {
      store.goalDay = calendarTodayKey(); store.goalAt = now();
      store.goalMins = goalMinsNow; store.goalBy = live.title || '';
    }
    guard('achievementsCommit', persistAchievements);
  }
  function nativeFocusStart(fresh) {
    var fl = capPlugin('FocusLive'); if (!fl || !store.live) return;
    var leftMs = liveLeftSecs() * 1000;
    guard('focusLive', function () {
      fl.start({
        sessionId: store.live.id || '',
        totalMs: store.live.totalMs, endsAt: now() + leftMs,
        /* body is the session title, never a minutes count: the
           countdown title already says the time left, and a static
           'فاضل N دقيقة' body went stale beside it (19 next to
           38:08 in his screenshot) */
        title: store.live.title, body: store.live.title,
        paused: !!store.live.paused,
        pausedAt: store.live.paused ? (store.live.pausedAt || now()) : 0,
        fresh: !!fresh,
        breakMin: Number(settings().shortBreakMin) || 5,
        smartNotif: prefs.smartNotif !== false,
        breakReminder: prefs['toggle:Break reminder'] !== false
      });
    });
  }
  function nativeFocusSync() { nativeFocusStart(); }
  function consumeNativeFocusAction() {
    var fl = capPlugin('FocusLive'); if (!fl) return;
    if (!store.live) {
      /* drain a queued action with no session to bind to, or it
         replays onto the next session adopted from the laptop */
      guard('consumeDrain', function () {
        fl.consumeAction().then(function () {
          if (fl.clearAction) fl.clearAction();
        }).catch(function () {});
      });
      return;
    }
    var snapId = store.live.id, snapU = Number(store.liveU) || 0;
    guard('consumeAction', function () {
      fl.consumeAction().then(function (r) {
        if (!r || !store.live) return;
        if (store.live.id !== snapId || (Number(store.liveU) || 0) !== snapU) {
          /* the session changed in the app while this read was in
             flight; applying its stale native snapshot could flip
             the newer state back — re-read instead */
          consumeNativeFocusAction();
          return;
        }
        /* A pending native action from BEFORE this session started
           belongs to an earlier session or a break timer, never to
           this one. Re-anchoring the service for a session adopted
           from the laptop does not clear pendingAction (only a
           fresh in-app start does), so opening the phone used to
           replay that stale pause/stop onto the laptop's running
           session, stamp a newer liveU and sync the stop back to
           the laptop (his report 2027-01-01). The plugin reports
           pendingAt; an action tapped after this session started
           (notification/float/watch pause, resume, stop, ±5) still
           applies exactly as before. */
        /* native contract (capacitor ea2bb33): every payload is
           bound to the session it was created for. A payload for
           another session — including a break timer, whose id is
           "break:..." — is dropped, never replayed onto this one.
           Empty sessionId (older native) keeps the pendingAt
           fallback below. */
        if (r.sessionId && r.sessionId !== store.live.id) {
          if (fl.clearAction) fl.clearAction();
          nativeFocusSync();
          return;
        }
        var liveStartedAt = Number(store.live.startedAt) || 0;
        var pendingAt = Number(r.pendingAt) || 0;
        var pauseStartedAt = Number(r.pauseStartedAt) || 0;
        if ((pendingAt && pendingAt < liveStartedAt)
            || (!pendingAt && pauseStartedAt && pauseStartedAt < liveStartedAt
              && r.svcPaused && !store.live.paused)) {
          if (fl.clearAction) fl.clearAction();
          nativeFocusSync();
          return;
        }
        if (r.action === 'end' || r.action === 'stop') {
          if (fl.clearAction) fl.clearAction();
          endFocus(false); return;
        }
        /* adopt the native final state, whatever sequence of
           pause/resume happened on notification/float/watch */
        var changed = false;
        /* −5/+5 from the rail bubble: native already moved its
           endsAt; adopt the same delta into totalMs once (the
           plugin clears it on read), never below a minute left */
        if (r.nativeExtendMs) {
          var elapsedMs = liveElapsedSecs() * 1000;
          store.live.totalMs = Math.max(elapsedMs + 60000,
            (store.live.totalMs || 0) + r.nativeExtendMs);
          changed = true;
        }
        if (r.nativePausedMs) {
          store.live.pausedAccum = (store.live.pausedAccum || 0) + r.nativePausedMs;
          changed = true;
        }
        if (r.svcPaused && store.live.paused && r.pauseStartedAt &&
            r.pauseStartedAt > (store.live.pausedAt || 0)) {
          /* resume+pause happened natively: newest pause wins */
          store.live.pausedAt = r.pauseStartedAt; changed = true;
        } else if (typeof r.svcPaused === 'boolean' && r.svcPaused !== !!store.live.paused
            && (r.action || r.nativePausedMs
              || (pauseStartedAt && pauseStartedAt >= liveStartedAt))) {
          /* only a real notification/float/watch action may flip the
             store from native state. A bare svcPaused mismatch with
             no pending action is the stale timer service that had
             not yet heard about a pause synced from the desktop —
             adopting it here un-paused the session, stamped a newer
             liveU and synced 'running' back over the desktop pause */
          if (r.svcPaused) {
            store.live.paused = true;
            store.live.pausedAt = r.pauseStartedAt || now();
          } else {
            if (!r.nativePausedMs && store.live.pausedAt)
              store.live.pausedAccum = (store.live.pausedAccum || 0) + (now() - store.live.pausedAt);
            store.live.paused = false; store.live.pausedAt = 0;
          }
          changed = true;
        } else if (r.action === 'pause' && !store.live.paused) {
          store.live.paused = true; store.live.pausedAt = r.pauseStartedAt || now(); changed = true;
        } else if (r.action === 'resume' && store.live.paused) {
          if (!r.nativePausedMs)
            store.live.pausedAccum = (store.live.pausedAccum || 0) + (now() - store.live.pausedAt);
          store.live.paused = false; store.live.pausedAt = 0; changed = true;
        }
        if (changed) {
          syncRuns(store.live);
          touchLive(); save(); syncLiveNow(); renderFocusUI(); renderAll(); pushBubblePlan();
          /* re-anchor the service on the adopted state so its
             endsAt/pauseLeft can never carry a pre-adoption value */
          nativeFocusSync();
        } else if (typeof r.svcPaused === 'boolean'
            && r.svcPaused !== !!store.live.paused) {
          /* stale native timer: push the store state (e.g. paused
             on the desktop) into it instead of adopting its state */
          nativeFocusSync();
        } else {
          /* same paused state is not enough: the service can hold a
             different endsAt than the screen (stale pauseLeft revived
             on resume — 38:08 in the notification vs 17:15 on screen,
             2026-12-21). Compare endsAt itself and re-anchor on drift. */
          /* running only: while paused the service's endsAt is the
             frozen now+left from when it was anchored, so it is
             expected to fall behind wall-clock; the paused display
             is just 'paused' and resume re-anchors from the store */
          if (!r.svcEndsAt || (!store.live.paused &&
              Math.abs(r.svcEndsAt - (now() + liveLeftSecs() * 1000)) > 2500))
            nativeFocusSync();
        }
        if (fl.clearAction) fl.clearAction();
      }).catch(function () {});
    });
  }
  /* Session reached its end while the app was closed/backgrounded:
     the native alarm rang and lifted the shield, but JS never ran
     endFocus, so the session stayed 'live' forever, uncommitted,
     and no break / come-back ping was ever armed. Settle it on
     open/resume/sync-adoption. Native only — desktop settles its
     own timer in desktop.js. */
  function settleExpiredLive() {
    if (!isNative() || !store.live || store.live.paused) return false;
    /* never settle the phone's stale copy before the first sync
       when a sync is actually possible: the laptop may have
       paused/extended this session. Offline or no key, there is
       no truth coming — settle locally instead of leaving the
       session live forever. */
    if (!syncAttempted && localStorage.getItem('wia.v3.flowkey')
        && navigator.onLine !== false) return false;
    if (liveLeftSecs() > 0) return false;
    var endsAt = store.live.startedAt + store.live.totalMs +
      (store.live.pausedAccum || 0);
    endFocus(true);
    /* break ping only when the end is fresh; hours later the
       reactive catch-up in scheduleNotifications covers it */
    if (now() - endsAt < 2 * 60000) breakSheet();
    return true;
  }
  function openFocusUI() {
    var wrap = $('#focusScreen');
    if (wrap) wrap.classList.add('on');
    document.body.classList.add('focusing');
    renderFocusUI();
    ensureFocusTick();
  }
  var focusTicking = false, focusTickN = 0;
  function ensureFocusTick() {
    if (focusTicking) return;
    focusTicking = true;
    (function tick() {
      if (!store.live) { focusTicking = false; return; }
      renderFocusUI();
      /* every ~15s, reconcile the native timer against the store:
         adopts a notification/float/watch tap whose listener event
         was missed, and re-anchors the service if its endsAt has
         drifted from the screen's remaining time */
      if (++focusTickN % 15 === 0) consumeNativeFocusAction();
      if (!store.live.paused && liveLeftSecs() <= 0) {
        focusTicking = false;
        endFocus(true);
        breakSheet();
        return;
      }
      /* one update per second, aligned to the second boundary */
      focusTick = setTimeout(tick, 1000 - (Date.now() % 1000) + 20);
    })();
  }
  function closeFocusUI() {
    var wrap = $('#focusScreen');
    if (wrap) wrap.classList.remove('on');
    document.body.classList.remove('focusing');
  }
  var lastFocusLabel = '', lastStepsSig = '';

  /* ── finish a task mid-session and carry the remaining time onto
     the next one: the timer (startedAt/totalMs/paused) never resets,
     only the current task changes. Elapsed time is banked per task
     in live.segments so each task is credited its own share. ── */
  function focusQueueCandidates() {
    var today = todayKey();
    var open = openTasksOn(today).sort(taskOrder);
    var missed = missedTasks();
    var seen = {}, out = [];
    open.concat(missed).forEach(function (t) {
      if (seen[t.id]) return; seen[t.id] = 1;
      if (store.live && t.id === store.live.taskId) return;
      out.push(t);
    });
    return out;
  }
  function bankFocusSegment() {
    var live = store.live; if (!live) return;
    if (!Array.isArray(live.segments)) live.segments = [];
    var from = Number(live.segStartElapsed) || 0;
    var to = liveElapsedSecs();
    if (to > from) live.segments.push({ taskId: live.taskId || '', from: from, to: to });
    live.segStartElapsed = to;
  }
  function switchFocusTask(task) {
    var live = store.live; if (!live) return;
    bankFocusSegment();
    fqShowAll = false;
    live.taskId = task ? task.id : '';
    live.title = task ? task.title : 'Free focus';
    live.segStartElapsed = liveElapsedSecs();
    touchLive();
    save(); syncLiveNow(); nativeFocusSync(); renderFocusUI(); renderAll(); pushBubblePlan();
  }
  function finishFocusTaskAndNext() {
    var live = store.live; if (!live) return;
    var cur = live.taskId ? findTask(live.taskId) : null;
    if (!Array.isArray(live.doneTaskIds)) live.doneTaskIds = [];
    if (cur && !cur.done) {
      if (live.doneTaskIds.indexOf(cur.id) < 0) live.doneTaskIds.push(cur.id);
      setTaskDone(cur, true);
    }
    var next = focusQueueCandidates()[0] || null;
    switchFocusTask(next);
    var leftMin = Math.ceil(liveLeftSecs() / 60);
    if (next) toast('خلصتها — كمّلنا الـ' + leftMin + ' دقيقة الباقيين على: ' + next.title);
    else toast('خلصت كل التاسكات — الوقت الباقي فوكس حر، والسيشن شغالة');
    buzz('MEDIUM');
  }
  var lastQueueSig = '', fqShowAll = false;
  function renderFocusQueue() {
    var sec = $('#focusQueueSec'), box = $('#focusQueue');
    if (!sec || !box) return;
    var fold = sec.closest ? sec.closest('details') : null;
    if (!store.live) { sec.hidden = true; if (fold) fold.hidden = true; lastQueueSig = ''; return; }
    if (fold) fold.hidden = false;
    var cur = store.live.taskId ? findTask(store.live.taskId) : null;
    var cands = focusQueueCandidates();
    var doneCount = (store.live.doneTaskIds || []).length;
    var sig = (store.live.taskId || '') + '|' + doneCount + '|' + (fqShowAll ? 'all' : 'few') + '|' +
      cands.map(function (t) { return t.id; }).join(',');
    sec.hidden = false;
    if (sig === lastQueueSig) return;
    lastQueueSig = sig;
    /* one quiet block: where you are, one action, a short switch
       list (3, the rest behind a small "more"). No repeated heading
       — the fold summary already says Finish & carry on. */
    var html = '<p class="fq-now">دلوقتي: <b>' + esc(cur ? cur.title : 'Free focus') + '</b>' +
      (doneCount ? ' · خلّصت ' + doneCount + ' في السيشن دي' : '') + '</p>';
    if (cur && !cur.done) {
      html += '<button type="button" class="fq-done" id="focusDoneNext" dir="rtl" lang="ar">' +
        '<svg class="ic" aria-hidden="true"><use href="#np-check"/></svg>خلصت التاسك ده — كمّل على اللي بعده</button>';
    }
    if (cands.length) {
      var shown = fqShowAll ? cands : cands.slice(0, 3);
      html += '<p class="fq-next-label" dir="rtl" lang="ar">' +
        (cur ? 'أو بدّل من غير ما توقف:' : 'كمّل الوقت الباقي على:') + '</p>' +
        shown.map(function (t) {
          return '<button type="button" class="fq-task" data-focus-switch="' + t.id + '">' +
            '<span class="grow">' + esc(t.title) + '</span>' +
            (t.date && t.date < todayKey() ? '<span class="pill">MISSED</span>' : '') +
            (t.est ? '<span class="pill">' + fmtMin(t.est).toUpperCase() + '</span>' : '') +
            '</button>';
        }).join('') +
        (cands.length > 3
          ? '<button type="button" class="fq-more" id="focusQueueMore" dir="rtl" lang="ar">' +
            (fqShowAll ? 'أقل ⌃' : 'و' + (cands.length - 3) + ' تانيين ⌄') + '</button>'
          : '');
    } else if (!cur || cur.done) {
      html += '<p class="fq-empty" dir="rtl" lang="ar">مفيش تاسكات تانية النهاردة — كمّل فوكس حر.</p>';
    }
    box.innerHTML = html;
  }
  function setText(el, text) { if (el && el.textContent !== text) el.textContent = text; }
  function renderFocusUI() {
    if (!store.live) return;
    var left = liveLeftSecs();
    var mm = Math.floor(left / 60), ss = left % 60;
    var label = mm + ':' + pad(ss);
    if (label === lastFocusLabel && renderFocusUI._paused === !!store.live.paused) {
      /* still fall through cheaply for steps/title below */
    }
    lastFocusLabel = label; renderFocusUI._paused = !!store.live.paused;
    $$('.focus-time, #focusTime, .timer-big, #dialTime').forEach(function (el) { setText(el, label); });
    setText($('#npTime'), label + ' left');
    setText($('#nowBarTime'), 'Now Bar · ' + label + ' left');
    setText($('#dialLeft'), store.live.paused ? label + ' left — paused' : label + " left — duck's counting");
    var main = $('#focusMain');
    if (main) {
      var icon = store.live.paused ? 'play' : 'pause';
      if (main.dataset.state !== icon) {
        main.dataset.state = icon;
        main.innerHTML = '<svg class="ic" aria-hidden="true"><use href="#np-' + icon + '"/></svg>';
        main.setAttribute('aria-label', store.live.paused ? 'Resume' : 'Pause');
      }
    }
    setText($('#npPause'), store.live.paused ? 'Resume' : 'Pause');
    var title = $('#focusTitle') || $$('.focus-wrap h3, .focus-title')[0];
    if (title) title.textContent = store.live.title;
    var ringEl = $('.focus-ring circle.fg, .focus-ring .fg');
    if (ringEl && ringEl.style) {
      var total = store.live.totalMs / 1000;
      ringEl.style.strokeDashoffset = String(829.4 * (1 - left / total));
    }
    $$('#focusPause, [data-focus-pause]').forEach(function (b) {
      setText(b, store.live.paused ? 'Resume' : 'Pause');
    });
    var stepsBox = $('#focusSteps');
    var task = store.tasks.filter(function (t) { return t.id === store.live.taskId; })[0];
    var stepsSig = task && task.subs ? task.id + ':' + task.subs.map(function (s) { return s.id + (s.done ? 1 : 0); }).join(',') : '';
    if (stepsBox && stepsSig !== lastStepsSig && !(task && task.subs && task.subs.length)) {
      lastStepsSig = stepsSig; stepsBox.innerHTML = '';
    }
    if (stepsBox && task && task.subs && task.subs.length && stepsSig !== lastStepsSig) {
      lastStepsSig = stepsSig;
      stepsBox.innerHTML = task.subs.map(function (s) {
        return '<button type="button" class="dark-row" data-sub="' + task.id + '|' + s.id + '" style="width:100%">' +
          '<span class="check" style="width:24px;height:24px;min-height:24px;' + (s.done ? 'background:var(--amber);border-color:var(--amber);color:var(--amber-ink)' : '') + '">' +
          '<svg class="ic" aria-hidden="true" style="opacity:' + (s.done ? 1 : 0) + '"><use href="#np-check"/></svg></span>' +
          '<span class="grow"><h5 style="' + (s.done ? 'text-decoration:line-through;opacity:.6' : '') + '">' + esc(s.title) + '</h5></span></button>';
      }).join('');
    }
    renderFocusQueue();
  }
  function showQualitySheet(live, secs, natural) {
    var sheet = $('#sheet-quality');
    if (!sheet) {
      sheet = document.createElement('div');
      sheet.className = 'sheet'; sheet.id = 'sheet-quality';
      sheet.innerHTML = '<div class="grab"></div><h3>Session done — ' + fmtMin(secs / 60) + '</h3>' +
        '<p class="sub" dir="rtl" lang="ar">كانت عاملة إزاي؟ البطه بتتعلم من إجابتك.</p>' +
        '<div class="seg" id="qualitySeg">' + [1, 2, 3, 4, 5].map(function (n) {
          return '<button type="button" data-quality="' + n + '">' + n + '</button>';
        }).join('') + '</div>' +
        '<button type="button" class="btn wide" id="qualitySkip" style="margin-top:14px">Skip</button>';
      ($('.app') || document.body).appendChild(sheet);
    } else {
      var h = sheet.querySelector('h3');
      if (h) h.textContent = 'Session done — ' + fmtMin(secs / 60);
    }
    if (window.__openSheet) window.__openSheet('quality');
    sheet.onclick = function (e) {
      var q = e.target.closest('[data-quality]');
      if (q) {
        store.qualityRatings = store.qualityRatings || [];
        store.qualityRatings.push({ at: now(), rating: +q.dataset.quality, secs: secs, taskId: live.taskId || '' });
        recordSuggestionOutcome(secs, +q.dataset.quality);
        save();
        toast('اتسجلت — البطه هتظبط طول السيشن على كده');
      }
      if (q || e.target.closest('#qualitySkip')) {
        if (window.__closeSheets) window.__closeSheets();
        closeFocusUI();
      }
    };
  }
  function quietAt(d) {
    normalizeAwakeQuiet();
    var qf = prefs.quietFrom || '05:00', qt = prefs.quietTo || '16:00';
    var hm = pad(d.getHours()) + ':' + pad(d.getMinutes());
    return qf > qt ? (hm > qf || hm < qt) : (hm > qf && hm < qt);
  }
  function breakSheet() {
    var mins = Number(settings().shortBreakMin) || 5;
    toast('خد بريك ' + mins + ' دقايق — البطه هتناديك');
    startBreak('short', mins);
  }

  /* ════════════════ native notifications ════════════════ */
  /* Native delivery (DuckReminders): persisted list + exact
     AlarmManager alarms, re-armed on boot — reminders land with the
     app closed. Capacitor LocalNotifications is only a fallback. */
  function scheduleOneNative(id, title, body, atMs, notifyId, open) {
    var dr = capPlugin('DuckReminders');
    if (dr && dr.scheduleOne) { dr.scheduleOne({ id: id, title: title, body: body, at: atMs, notifyId: notifyId || id, open: open || '#/tasks' }); return true; }
    var ln = capPlugin('LocalNotifications');
    if (ln) ln.schedule({ notifications: [{
      /* fallback id is the schedule id itself, so cancelOne(id)
         cancels exactly what was armed */
      id: id, title: title, body: body,
      schedule: { at: new Date(atMs), allowWhileIdle: true },
      smallIcon: 'ic_stat_duck', channelId: 'wia-reminders-headsup',
      extra: { open: open || '#/tasks' }
    }] }).catch(function () {});
    return false;
  }
  function cancelOneNative(id) {
    var dr = capPlugin('DuckReminders');
    if (dr && dr.cancelOne) { dr.cancelOne({ id: id }); return; }
    var ln = capPlugin('LocalNotifications');
    if (ln) ln.cancel({ notifications: [{ id: id }] }).catch(function () {});
  }
  /* Before DuckReminders existed (pre-v2.3.41, 2026-12-18) the list
     rode Capacitor LocalNotifications, which persists its own
     schedule inside the plugin. The daily reminder then armed SEVEN
     days at once with that day's streak baked into the body, so a
     copy armed on 2026-12-17 for the 21st still fired at 21:00 on
     2026-12-21 — «الستريك 3 يوم» in the old wording, beside the
     fresh DuckReminders ping saying streak 1 (his screenshot).
     Switching delivery to DuckReminders never cancelled the plugin's
     list, and replace() cannot see it. While DuckReminders is the
     delivery path, every pending LocalNotifications item is by
     definition a stale duplicate: cancel the whole id range once
     per boot, and clear the future-dated daily copies (7201-7206,
     ids the current system never posts) out of the shade. */
  var legacyLnCancelled = false;
  function cancelLegacyLocalNotifications() {
    if (legacyLnCancelled) return;
    var ln = capPlugin('LocalNotifications');
    if (!ln || !ln.cancel) return;
    legacyLnCancelled = true;
    var ids = [];
    for (var n = 7150; n < 7600; n++) ids.push({ id: n });
    ln.cancel({ notifications: ids }).catch(function () {});
    if (ln.removeDeliveredNotifications) {
      var stale = [];
      for (var d = 7201; d <= 7206; d++) stale.push({ id: d });
      ln.removeDeliveredNotifications({ notifications: stale }).catch(function () {});
    }
  }
  function scheduleNotifications() {
    var dr = capPlugin('DuckReminders');
    var ln = capPlugin('LocalNotifications');
    if (!dr && !ln) return;
    if (!dr) guard('notifChannel', function () {
      ln.createChannel({
        id: 'wia-reminders-headsup', name: 'Duck reminders',
        description: 'Smart heads-up from the duck', importance: 5, visibility: 1
      }).catch(function () {});
    });
    var list = [];
    var today = todayKey();
    function atTime(key, hhmm) {
      var p = key.split('-'), t = (hhmm || '21:00').split(':');
      return new Date(+p[0], +p[1] - 1, +p[2], +t[0], +t[1], 0);
    }
    var nativeItems = [];
    function push(id, title, body, when, extra) {
      if (when.getTime() <= now() + 30000) return;
      /* one ping, one meaning, one moment (his screenshot
         2026-12-20: two «البطه بتسأل عليك» at 21:00, streak 3 in
         one and 0 in the other). Nothing enters the list twice —
         same id, or same shade identity at the same minute, or the
         same title at the same minute — whatever armed it. */
      var nid = (extra && extra.notifyId) || id;
      var dup = nativeItems.some(function (x) {
        return x.id === id ||
          (x.at === when.getTime() && (x.notifyId === nid || x.title === title));
      });
      if (dup) return;
      nativeItems.push({ id: id, title: title, body: body, at: when.getTime(),
        notifyId: (extra && extra.notifyId) || id,
        open: (extra && extra.open) || '#/tasks' });
      list.push({
        id: id, title: title, body: body,
        schedule: { at: when, allowWhileIdle: true },
        smallIcon: 'ic_stat_duck', channelId: 'wia-reminders-headsup',
        extra: { open: (extra && extra.open) || '#/tasks' }
      });
    }
    normalizeAwakeQuiet();
    var quietFrom = prefs.quietFrom || '05:00', quietTo = prefs.quietTo || '16:00';
    var masterOn = prefs.smartNotif !== false;
    function inQuiet(d) {
      var hm = pad(d.getHours()) + ':' + pad(d.getMinutes());
      /* start minute itself is still awake time: the 05:00 hourly
         ping lands, silence is after it until 16:00 */
      return quietFrom > quietTo ? (hm > quietFrom || hm < quietTo) : (hm > quietFrom && hm < quietTo);
    }
    /* ── reactive reminders: the duck reacts to what he just did,
       not only to the clock. His example: a 15-minute session at
       6:00, closed at 6:15 — wait 10 minutes, and if he has not
       come back, ping «تعالى نكمل» instead of staying silent until
       the 7:00 hourly. Every item below is derived from current
       state on each recompute (save/open/resume), so coming back
       cancels it by itself: start a session and the come-back ping
       is gone, resume and the forgotten-pause ping is gone, hit
       the goal and all of them are gone. They ride scheduleOne /
       cancelOne (ids 7310-7316, preserved across list replaces
       natively) rather than the replace list, and the hourly ping
       steps aside when one lands within 12 minutes of it. */
    var hadith = 'أَحَبُّ الْأَعْمَالِ إِلَى اللَّهِ أَدْوَمُهَا وَإِنْ قَلَّ';
    var reactiveIds = [7310, 7311, 7312, 7313, 7314, 7315, 7316];
    var reactive = [];
    if (masterOn) {
      var rStudied = studiedMinOn(calendarTodayKey()), rGoal = effectiveGoalMin();
      var rLeft = Math.max(0, rGoal - rStudied);
      var rNext = nextTask();
      function rAdd(id, title, body, atMs, open, leAt) {
        if (atMs <= now() + 30000) {
          /* The moment already passed while the app was closed (or
             the session ended on the other device): catch up once,
             two minutes out, instead of losing the ping forever.
             The catch-up time is remembered per session-end so
             recomputes on every save do not keep pushing it. */
          if (!leAt || now() - atMs > 2 * 3600000) return;
          var key = 'reactiveCatchUp' + id;
          var saved = prefs[key];
          if (saved && saved.leAt === leAt && saved.at > now() + 5000) atMs = saved.at;
          else if (saved && saved.leAt === leAt) return; /* already armed/fired */
          else {
            atMs = now() + 2 * 60000;
            prefs[key] = { leAt: leAt, at: atMs }; savePrefs();
          }
        }
        if (inQuiet(new Date(atMs))) return;
        reactive.push({ id: id, title: title, body: body, at: atMs, notifyId: 7310,
          open: open || '#/focus' });
      }
      if (store.live && store.live.paused && store.live.pausedAt) {
        /* paused and forgotten: 10 minutes, then 30. Resuming (app,
           notification, float, watch) recomputes and cancels both;
           the native service arms the same ids when the pause came
           from the notification with the app closed. */
        var pausedFor = Math.round((now() - store.live.pausedAt) / 60000);
        var pTitle = store.live.title || 'السيشن';
        rAdd(7310, 'واقفين ليه؟', '«' + pTitle + '» واقفة بقالها ١٠ دقايق — نكمّلها ولا نقفلها على كده؟',
          store.live.pausedAt + 10 * 60000);
        rAdd(7311, 'لسه واقفة', 'نص ساعة بوز على «' + pTitle + '» — تعالى كمّلها، أو اقفلها واحسب اللي عملته وخلاص',
          store.live.pausedAt + 30 * 60000);
        if (pausedFor >= 30 && !reactive.length) {
          /* found long-paused on open: one ping shortly after he
             leaves again, not silence */
          rAdd(7310, 'واقفين ليه؟', '«' + pTitle + '» واقفة بقالها ' + pausedFor + ' دقيقة — نكمّلها؟',
            now() + 3 * 60000);
        }
      } else if (!store.live && rLeft > 0) {
        var le = store.lastEnd;
        if (!le || !le.at) {
          /* older data / import: approximate from today's last real
             session so the behaviour works before the next endFocus */
          var lastS = null;
          store.sessions.forEach(function (s) {
            if (s.date === today && !s.manual && s.start &&
                (!lastS || s.start > lastS.start)) lastS = s;
          });
          if (lastS) le = { at: lastS.start + (Number(lastS.secs) || 0) * 1000,
            secs: Number(lastS.secs) || 0, plannedMs: 0, natural: false, title: '' };
        }
        if (le && le.at && logicalDayKeyOf(new Date(le.at)) === today && le.secs >= 60) {
          var leMins = Math.round(le.secs / 60);
          var stoppedEarly = !le.natural ||
            (le.plannedMs && le.secs * 1000 < le.plannedMs * 0.85);
          var abortsToday = store.sessions.filter(function (s) {
            return s.date === today && !s.manual && (Number(s.secs) || 0) < 600;
          }).length;
          if (le.secs < 300 && !le.natural) {
            /* aborted almost immediately: smaller step, sooner */
            rAdd(7315, 'وقفت بدري ليه؟', 'السيشن وقفت بعد ' + leMins + ' دقايق — صعبة عليك؟ جرّب ٥ دقايق بس على أصغر خطوة' +
              (rNext ? ' في ' + rNext.title : '') + ' — «' + hadith + '»', le.at + 5 * 60000, '#/focus', le.at);
          } else if (stoppedEarly) {
            /* his case: short session, closed, goal still open.
               A long session earns a longer rest before the ping. */
            var delay = le.secs >= 2700 ? 25 : 10;
            var close = rLeft <= 15;
            rAdd(7312, 'تعالى نكمّل',
              close
                ? 'فاضل ' + rLeft + ' دقيقة بس على هدف النهاردة — سيشن صغيرة كده وتقفل اليوم وانت مرتاح'
                : abortsToday >= 2
                  ? 'دي تاني سيشن قصيرة النهاردة — عادي، مش لازم كبيرة، ' + Math.min(suggestedMin(), 15) +
                    ' دقيقة على ' + (rNext ? rNext.title : 'أصغر حاجة عندك') + ' وتتحسب'
                  : 'عملت ' + leMins + ' دقيقة ووقفت، وفاضل ' + rLeft + ' على هدفك — تعالى نكمّل سوا' +
                    (rNext ? ' على ' + rNext.title : '') + ' — «' + hadith + '»',
              le.at + delay * 60000, '#/focus', le.at);
            var secondAt = le.at + (delay + 35) * 60000;
            var secondHour = new Date(secondAt).getHours();
            if (secondHour >= 16 || secondHour <= 5) {
              rAdd(7313, 'لسه مستنياك',
                'لسه ما كمّلتش من ساعة ما وقفت — سيشن ' + suggestedMin() +
                ' دقيقة دلوقتي وتقرّب من هدفك، فاضل ' + rLeft + ' بس', secondAt);
            }
          } else if (le.natural) {
            /* finished properly but goal still open: the break ping
               (7301) fires at break end; this one only if he still
               has not come back well after it */
            var breakMin = Number(settings().shortBreakMin) || 5;
            rAdd(7314, 'البريك طول شوية',
              'خدت بريكك وزيادة حبتين — فاضل ' + rLeft + ' دقيقة على هدف النهاردة، سيشن ' +
              suggestedMin() + ' دقيقة ونقرّب سوا', le.at + (breakMin + 15) * 60000, '#/focus', le.at);
          }
        }
        /* evening last chance: studied something, goal still open —
           the 18:00/20:30 warnings only cover not-started days */
        if (rStudied > 0) {
          var eveAt = atTime(today, '20:30').getTime();
          var clash = reactive.some(function (r) { return Math.abs(r.at - eveAt) < 15 * 60000; });
          if (!clash) rAdd(7316, 'آخر فرصة النهاردة',
            'ذاكرت ' + rStudied + ' من ' + rGoal + ' دقيقة — سيشن أخيرة ' +
            Math.min(rLeft, suggestedMin()) + ' دقيقة وتقفل اليوم وانت عامل اللي عليك', eveAt);
        }
      }
      /* never two reactive pings on top of each other */
      reactive.sort(function (a, b) { return a.at - b.at; });
      var keptR = [];
      reactive.forEach(function (r) {
        if (!keptR.length || r.at - keptR[keptR.length - 1].at >= 12 * 60000) keptR.push(r);
      });
      reactive = keptR;
    }
    var reactiveTimes = reactive.map(function (r) { return r.at; });
    /* morning start-of-day: there was NO start ping at all — the first
       possible heads-up was the 21:00 daily reminder, and after a fresh
       wipe (streak 0, no history, no notes) almost every conditional
       ping was off, so the app looked silent all day. This one always
       fires (quiet hours permitting), 7 days armed like the daily. */
    if (masterOn && prefs['toggle:Daily reminder'] !== false) {
      var morningAt = (prefs.morningAt && prefs.morningAt !== '09:30') ? prefs.morningAt : '16:00';
      for (var m = 0; m < 7; m++) {
        var mKey = addDays(today, m);
        if (m === 0 && studiedMinOn(calendarTodayKey()) > 0) continue;
        var mWhen = atTime(mKey, morningAt);
        if (inQuiet(mWhen)) continue;
        var mBody, mOpen = '#/tasks';
        if (m === 0) {
          var mNext = nextTask();
          mBody = mNext
            ? 'صحيت؟ أول حاجة النهاردة: ' + mNext.title + ' — سيشن ' + suggestedMin() + ' دقيقة نبدأ بيها على مهلنا'
            : 'يوم جديد — ضيف تاسك أو ابدأ سيشن ' + suggestedMin() + ' دقيقة على قدك';
          if (mNext) mOpen = '#/tasks?task=' + encodeURIComponent(mNext.id);
        } else {
          mBody = 'يوم جديد — البطه مرتّبالك يومك، افتح وشوف أول حاجة';
        }
        push(7180 + m, 'صحيت؟', mBody, mWhen, { notifyId: 7180, open: mOpen });
      }
    }
    /* hourly reminder: he asked for a ping every hour, and for it to
       be smart — the words follow his actual state (next task, minutes
       left to the goal, sleep/tiredness, streak, missed tasks, due
       follow-ups, weakest note, time of day), never one fixed line.
       On the hour, quiet hours respected, 3 days armed so it keeps
       landing even if he does not open the app. State is read at
       schedule time and the list recomputes on every save/open, so
       the next hours always carry the freshest picture. */
    if (masterOn) {
      var hStudied = studiedMinOn(calendarTodayKey()), hGoal = effectiveGoalMin();
      var hLeft = Math.max(0, hGoal - hStudied);
      var hNext = nextTask(), hStreak = streak();
      var hSleep = sleepMin(), hTired = hSleep !== null && hSleep < 360;
      var hMissed = missedTasks().length;
      var hFollow = apps().filter(function (a) {
        return !appStatusIs(a, 'rejected') && a.followUpDate && a.followUpDate <= today;
      })[0];
      var hWeak = weakestNote();
      var hSug = suggestedMin();
      function sugFor(hd, hh) {
        var base = hSug;
        if (hd > 0) base = base * 0.55 + 30 * 0.45; /* tomorrow's body is unknown yet */
        var f = (hh >= 16 && hh <= 19) ? 0.8 : (hh >= 20 && hh <= 23) ? 1
          : hh === 0 || hh === 1 ? 0.9 : hh === 2 || hh === 3 ? 0.75 : 0.6;
        return Math.max(10, Math.min(75, Math.round(base * f / 5) * 5));
      }
      var hDue = dueNotes().length;
      var hCourse = courses().filter(function (c) { return coursePct(c) < 100; })[0] || null;
      var hOpen = ['البطه بتفكرك', 'لسه معاك', 'خطوة صغيرة وتعدي', 'وقتنا',
        'يلا بينا', 'على قدك', 'لسه اليوم مفتوح', 'البطه جنبك', 'دقيقة تركيز؟',
        'نكمّل على مهلنا'];
      function hourlyBody(hd, hh, slot) {
        var hSug = sugFor(hd, hh);
        var hSmall = Math.max(10, Math.min(25, Math.round(hSug / 2 / 5) * 5));
        /* every ping carries where it came from: tapping it opens
           that exact page/card, never just the app (2026-12-20) */
        function T(body, open) { return { body: body, open: open }; }
        if (hd > 0) {
          /* future days never carry today's streak number: by then
             it has moved, and a stale number contradicts the fresh
             ping beside it (streak 3 vs 0, 2026-12-20) */
          var futureLines = hStreak > 0 ? [
            'يوم جديد والستريك لسه عايش — سيشن ' + hSug + ' دقيقة تحافظ عليه',
            'لسه الستريك عايش — خطوة صغيرة ' + hSug + ' دقيقة وتكمّل، أنا معاك',
            'على قدك النهاردة: سيشن ' + hSug + ' دقيقة تحفظ الستريك من غير ضغط',
            'افتح وشوف أول حاجة — سيشن ' + hSug + ' دقيقة نبدأ بيها اليوم سوا',
            'مش لازم يوم كبير، سيشن ' + hSmall + ' دقيقة وتتحسب',
            '«' + hadith + '» — القليل الدايم بيكسب',
            'في مراجعة مستنياك في Daily — خمس دقايق وتخلص منها',
            'البطه مستنياك — ' + hSug + ' دقيقة تركيز ونقرّب من الهدف'
          ] : [
            'يوم جديد — أول سيشن ' + hSug + ' دقيقة تبدأ بيها الستريك',
            'ابدأ صغير: ' + hSmall + ' دقيقة تركيز وتتحسب بداية',
            'لسه اليوم مفتوح — سيشن ' + hSug + ' دقيقة على قدك',
            'خطوة واحدة النهاردة: ' + hSug + ' دقيقة وتبقى بدأت',
            'افتح وشوف أول حاجة — ' + hSug + ' دقيقة تكفي نبدأ بيها',
            '«' + hadith + '» — ابدأ بقليل يدوم',
            'مراجعة Daily مستنياك — جاوب من دماغك الأول وبعدين شوف الصح',
            'البطه معاك — سيشن ' + hSug + ' دقيقة ونبني الستريك من أوله سوا'
          ];
          var fIdx = slot % futureLines.length;
          return T(futureLines[fIdx], fIdx === 6 ? '#/daily?section=review' : '#/tasks');
        }
        if (hStudied >= hGoal) {
          var doneLines = [
            'خلصت هدف النهاردة (' + hStudied + ' دقيقة) — ارتاح، بكرة نكمّل',
            'هدف النهاردة خلص — أي زيادة دلوقتي بونص، أو ارتاح براحتك',
            'اليوم اتقفل صح — ' + hStudied + ' دقيقة والستريك في أمان',
            'عملت اللي عليك النهاردة — لو حابب مراجعة خفيفة في Daily وخلاص'
          ];
          var dIdx = slot % doneLines.length;
          return T(doneLines[dIdx],
            dIdx === 3 ? '#/daily?section=review' : '#/daily?section=close');
        }
        /* topics rotate by slot; the task name is one topic among
           many, and each topic opens its own place */
        var topics = [];
        topics.push(T(hStudied > 0
          ? (hh <= 5 ? 'قربت تخلص يومك: ' + hStudied + ' دقيقة اتعملت وفاضل ' + hLeft + ' على الهدف'
                     : 'ذاكرت ' + hStudied + ' من ' + hGoal + ' دقيقة — فاضل ' + hLeft + '، سيشن ' + hSug + ' دقيقة وتقرّب')
          : 'هدف النهاردة ' + hGoal + ' دقيقة ولسه ما بدأتش — أول سيشن ' + hSug + ' دقيقة تكسر الجليد',
          '#/tasks'));
        if (hDue > 0) topics.push(T(hh <= 5
          ? 'قبل ما تنام، مراجعة Daily فيها ' + hDue + ' مستنيينك — جاوب من دماغك الأول'
          : 'عندك ' + hDue + (hDue === 1 ? ' نوت مستنية مراجعة' : ' نوتات مستنية مراجعة') +
            ' في Daily — خمس دقايق وجاوب من دماغك الأول', '#/daily?section=review'));
        else if (hWeak) topics.push(T('مراجعة سريعة كده: أضعف نوت عندك «' + (hWeak.title || 'مراجعة') + '» — جاوب من دماغك الأول',
          '#/daily?note=' + encodeURIComponent(hWeak.id)));
        if (hNext) topics.push(T('خطوتك الجاية: ' + hNext.title + ' — سيشن ' + hSug + ' دقيقة عليها تقرّبك من هدف النهاردة',
          '#/tasks?task=' + encodeURIComponent(hNext.id)));
        topics.push(T(hStreak > 0
          ? 'الستريك ' + hStreak + ' يوم ولسه عايش — سيشن واحدة النهاردة تحفظه، مش لازم أكتر'
          : 'لسه الستريك ما بدأش — سيشن ' + hSug + ' دقيقة النهاردة وتبقى بدأته', '#/profile'));
        topics.push(T(hTired
          ? 'نومك كان قليل فالنهاردة خفيف: سيشن ' + hSug + ' دقيقة بس ومن غير ذنب، الباقي بكرة'
          : 'طاقتك تسمح بسيشن ' + hSug + ' دقيقة مركزة — اقفل المشتتات وابدأ على مهلك', '#/focus'));
        if (hCourse) topics.push(T('«' + hCourse.title + '» وصلت ' + coursePct(hCourse) +
          '% — درس واحد كمان النهاردة يقرّبك من آخرها',
          '#/courses?course=' + encodeURIComponent(hCourse.id)));
        topics.push(T('«' + hadith + '» — قليل دايم أحسن من كتير بيقطع', '#/tasks'));
        if (hFollow) topics.push(T('في متابعة شغل مستنياك: ' + hFollow.title + ' — رسالة صغيرة كده وتخلص منها',
          '#/jobs?app=' + encodeURIComponent(hFollow.id)));
        else if (hMissed > 0) topics.push(T('عندك ' + hMissed + (hMissed === 1 ? ' تاسك فايت' : ' تاسكات فايتة') +
          ' — اختار أصغر واحد واقفله في سيشن ' + hSug + ' دقيقة وخلاص', '#/tasks?section=missed'));
        topics.push(T(hh >= 16 && hh <= 19
          ? 'لسه بدري واليوم قدامك — سيشن ' + hSug + ' دقيقة دلوقتي تخلي باقي اليوم أخف'
          : hh >= 20 && hh <= 23
            ? 'الليل لسه في أوله — سيشن ' + hSug + ' دقيقة وبعدها خد بريك براحتك'
            : 'سهرنا — سيشن أخيرة ' + hSug + ' دقيقة وبعدها نهدى ونقفل اليوم', '#/focus'));
        var cheers = [
          'مش لازم تبقى في المود عشان تبدأ — ابدأ خمس دقايق والمود هييجي وراك',
          'أصغر خطوة النهاردة أحسن من خطة كبيرة لبكرة',
          'البطه شايفاك بتحاول — كمّل على قدك وخلاص',
          'لو السيشن تقيلة، قسّمها: ' + Math.max(5, Math.round(hSug / 2)) + ' دقيقة بس وتتحسب'
        ];
        topics.push(T(cheers[slot % cheers.length], '#/focus'));
        return topics[slot % topics.length];
      }
      /* His awake window is 16:00-05:00: he wakes mid-afternoon,
         is up through the night, and sleeps 05:00-16:00. One wake
         period therefore crosses midnight — 16:00..23:00 on its
         start date, then 00:00..05:00 on the next date, with the
         05:00 ping the last one before silence. Period hd=-1 is
         the one already running after midnight, so opening the app
         at 02:00 still arms 03:00/04:00/05:00; push() drops past
         times, so opening at 16:38 arms 17:00 next. Titles and
         bodies keep rotating by hour and every ping shares one
         notifyId, so each new ping replaces the last in the shade
         instead of stacking up. */
      var awakeHours = [16, 17, 18, 19, 20, 21, 22, 23, 0, 1, 2, 3, 4, 5];
      for (var hd = -1; hd < 3; hd++) {
        for (var slot = 0; slot < awakeHours.length; slot++) {
          var hh = awakeHours[slot];
          var hKey = addDays(today, hh >= 16 ? hd : hd + 1);
          var hWhen = atTime(hKey, pad(hh) + ':00');
          if (inQuiet(hWhen)) continue;
          /* a reactive ping landing near this hour says it better */
          if (reactiveTimes.some(function (t) { return Math.abs(t - hWhen.getTime()) < 12 * 60000; })) continue;
          /* a live session already has its timer notification */
          if (store.live && !store.live.paused && hWhen.getTime() - now() < 70 * 60000) continue;
          /* goal met: hourly pings stop for today (the wind-down
             before sleep still lands — it is a different voice) */
          if (hd <= 0 && hStudied >= hGoal) continue;
          var hPing = hourlyBody(Math.max(hd, 0), hh, slot);
          push(7500 + (hd + 1) * 24 + slot, hOpen[slot % hOpen.length],
            hPing.body, hWhen, { notifyId: 7500, open: hPing.open });
        }
      }
    }
    /* daily reminder: today only. Arming seven days baked today's
       streak into every future copy, so a stale «الستريك 0 يوم»
       landed beside the fresh one at the same 21:00 (2026-12-20).
       The list recomputes on every open/save, and the hourly ping
       still covers a day he never opens the app. */
    if (masterOn && prefs['toggle:Daily reminder'] !== false) {
      var dailyAt = prefs.dailyReminderAt || '21:00';
      for (var i = 0; i < 1; i++) {
        var key = addDays(today, i);
        if (i === 0 && studiedMinOn(calendarTodayKey()) >= goalMin()) continue;
        var when = atTime(key, dailyAt);
        var dailyLines = [
          'لسه اليوم مفتوح — سيشن صغيرة كده وتتحسب، والستريك ' + streak() + ' يوم يبقى في أمان',
          'لسه ما قفلتش يومك — ' + suggestedMin() + ' دقيقة تركيز وتقفل على مهلك',
          'مراجعة Daily مستنياك، وسيشن صغيرة بعدها تقفل اليوم صح',
          '«' + hadith + '» — سيشن صغيرة النهاردة أحسن من مفيش'
        ];
        if (!inQuiet(when)) push(7200 + i, 'البطه بتسأل عليك',
          dailyLines[i % dailyLines.length], when,
          { notifyId: 7200, open: i % dailyLines.length === 2 ? '#/daily?section=review' : '#/tasks' });
      }
    }
    /* wind-down an hour before sleep: close the day gently, and
       tomorrow's goal will be tuned to tonight's sleep when he wakes */
    if (masterOn) {
      var qf = quietFrom.split(':');
      var windMin = (+qf[0] * 60 + +qf[1] - 60 + 1440) % 1440;
      var windAt = pad(Math.floor(windMin / 60)) + ':' + pad(windMin % 60);
      for (var wi = 0; wi < 3; wi++) {
        var wKey = addDays(today, wi);
        var wWhen = atTime(wKey, windAt);
        if (inQuiet(wWhen)) continue;
        var wLeft = Math.max(0, effectiveGoalMin() - studiedMinOn(calendarTodayKey()));
        push(7470 + wi, 'قربنا ننام',
          wi > 0
            ? 'اقفل اليوم على مهلك — هدف بكرة هيتظبط على نوم الليلة لما تصحى'
            : (wLeft > 0 ? 'فاضل ' + wLeft + ' دقيقة على هدف النهاردة — سيشن صغيرة وتقفل اليوم على مهلك. '
                     : 'هدف النهاردة خلص — اقفل اليوم على مهلك. ') +
              'هدف بكرة هيتظبط على نوم الليلة لما تصحى',
          wWhen, { notifyId: 7470, open: '#/daily?section=close' });
      }
    }
    /* Friday weekly summary */
    if (masterOn && prefs['toggle:Weekly summary'] !== false) {
      var weeklyAt = prefs.weeklyAt || '21:45';
      for (var j = 0; j < 14; j++) {
        var k2 = addDays(today, j);
        var p2 = k2.split('-');
        if (new Date(+p2[0], +p2[1] - 1, +p2[2]).getDay() === 5) {
          var w2 = atTime(k2, weeklyAt);
          if (!inQuiet(w2)) push(7210, 'أسبوعك عند البطه',
            'الستريك ' + streak() + ' يوم — افتح شوف أحسن سيشن عملتها الأسبوع ده', w2,
            { open: '#/profile' });
          break;
        }
      }
    }
    /* follow-ups */
    if (masterOn && prefs['toggle:Follow-up reminders'] !== false) {
      apps().filter(function (a) { return !appStatusIs(a, 'rejected') && a.followUpDate; })
        .slice(0, 10).forEach(function (a, idx) {
          /* stable slot (10:00, then 18:00): recomputing the list on
             every save/open must never postpone a due follow-up */
          var when;
          if (a.followUpDate > today) when = atTime(a.followUpDate, '16:00');
          else {
            when = atTime(today, '16:00');
            if (when.getTime() <= now() + 30000) when = atTime(today, '18:00');
            if (when.getTime() <= now() + 30000) when = atTime(addDays(today, 1), '16:00');
          }
          if (!inQuiet(when)) push(7401 + idx, 'متابعة شغل مستنياك', a.title + ' — رسالة صغيرة كده تخليك باين قدامهم', when, { notifyId: 7401, open: '#/jobs?app=' + encodeURIComponent(a.id) });
        });
    }
    /* weakest note morning */
    if (masterOn && prefs['toggle:Daily weakest note'] !== false) {
      var weak = weakestNote();
      if (weak) {
        var mw = atTime(today, '16:30');
        if (mw.getTime() <= now() + 30000) mw = atTime(addDays(today, 1), '16:30');
        if (!inQuiet(mw)) push(7420, 'سؤال البطه ليك', 'أضعف نوت عندك: ' + (weak.title || 'مراجعة') + ' — جاوب من دماغك الأول', mw,
          { open: '#/daily?note=' + encodeURIComponent(weak.id) });
      }
    }
    /* no separate 18:00/20:30 streak warning: the hourly ping at
       18:00/20:00 already carries that exact line, and arming both
       put two same-meaning notifications in his shade in the same
       minute (2026-12-19 18:00). One voice per moment. */
    if (masterOn && prefs['toggle:Follow-up reminders'] !== false) {
      apps().filter(function (a) {
        return !appStatusIs(a, 'rejected') && a.followUpDate === addDays(today, 1);
      }).slice(0, 5).forEach(function (a, idx) {
        var w = atTime(today, '18:00');
        if (!inQuiet(w)) push(7450 + idx, 'متابعة بكرة',
          a.title + ' — جهّز رسالتك من النهاردة على مهلك عشان ما تفوتكش', w, { notifyId: 7401, open: '#/jobs?app=' + encodeURIComponent(a.id) });
      });
    }
    /* session nudge at his learned real focus hour */
    if (masterOn && studiedMinOn(calendarTodayKey()) === 0) {
      var bh3 = bestFocusHour();
      if (bh3 !== null && (bh3 >= 16 || bh3 <= 5)) {
        var bw = atTime(bh3 <= 5 && new Date(now()).getHours() >= 16 ? addDays(today, 1) : today,
          pad(bh3) + ':00');
        if (!inQuiet(bw)) push(7460, 'ده وقت تركيزك',
          'عادة بتذاكر حوالين دلوقتي — سيشن ' + suggestedMin() + ' دقيقة على قدك ونخلص', bw,
          { open: '#/focus' });
      }
    }
    /* tomorrow's plan ready at day's end */
    if (masterOn) {
      var planItems = tomorrowPlanItems();
      var pw = atTime(today, '21:30');
      if (planItems.length && !inQuiet(pw)) push(7458, 'خطة بكرة جاهزة',
        planItems.slice(0, 3).join(' · ') + (planItems.length > 3 ? ' وغيرها' : '') +
        ' — وهدف بكرة هيتظبط على نوم الليلة', pw, { open: '#/tasks?section=tomorrow' });
    }
    /* task reminders: the sheet's reminder choice decides when the duck pings.
       Explicit reminders ignore quiet hours — he asked for that exact time. */
    if (masterOn && prefs['toggle:Task reminders'] !== false) {
      store.tasks.map(function (t) { return { t: t, at: reminderAt(t) }; })
        .filter(function (x) { return x.at && x.at.getTime() > now() + 30000; })
        .sort(function (a, b) { return a.at - b.at; })
        .slice(0, 12).forEach(function (x, idx) {
          var mode = effectiveRemind(x.t);
          var body = mode === '15m' ? 'كمان ربع ساعة — البطه مجهزالك السيشن'
            : mode === '1h' ? 'كمان ساعة — البطه مجهزالك السيشن'
            : mode === 'tonight21' ? 'لسه عليك النهاردة — سيشن صغيرة كده وتتقفل'
            : 'وقتها دلوقتي — البطه مجهزالك السيشن';
          push(7430 + idx, 'عليك: ' + x.t.title, body, x.at,
            { notifyId: 7430 + idx, open: '#/tasks?task=' + encodeURIComponent(x.t.id) });
        });
    }
    /* one voice per moment: anything landing within 12 minutes of
       a more specific ping steps aside — the hourly ping yields to
       a follow-up / daily / task reminder at the same minute, and
       same-slot pings (follow-ups) collapse to one. Reactive pings
       already made the hourly step aside above; this covers the
       rest of the list against itself and against reactive times. */
    function pingPriority(id) {
      if (id >= 7430 && id < 7445) return 100;          /* task reminder he set */
      if (id >= 7401 && id < 7420) return 80;           /* follow-up due */
      if (id === 7420) return 70;                       /* weakest note */
      if (id >= 7180 && id < 7200) return 60;           /* wake ping */
      if (id === 7458 || id === 7210) return 60;        /* tomorrow plan / weekly */
      if (id >= 7450 && id < 7458) return 55;           /* follow-up prep */
      if (id >= 7470 && id < 7475) return 65;           /* wind-down before sleep */
      if (id === 7460) return 50;                       /* learned focus hour */
      if (id >= 7200 && id < 7210) return 40;           /* daily reminder */
      return 10;                                        /* hourly */
    }
    /* pass 1: reactive clashes drop first, so a ping that will be
       dropped can never evict a kept one on its way out */
    nativeItems = nativeItems.filter(function (it) {
      return pingPriority(it.id) >= 100 || !reactiveTimes.some(function (t) {
        return Math.abs(t - it.at) <= 12 * 60000;
      });
    });
    nativeItems.sort(function (a, b) {
      return a.at - b.at || pingPriority(b.id) - pingPriority(a.id);
    });
    var keptItems = [];
    nativeItems.forEach(function (it) {
      keptItems = keptItems.filter(function (k) {
        return !(Math.abs(k.at - it.at) <= 12 * 60000 &&
          pingPriority(it.id) > pingPriority(k.id));
      });
      var clash = keptItems.some(function (k) {
        return Math.abs(k.at - it.at) <= 12 * 60000 &&
          (k.notifyId === it.notifyId || pingPriority(it.id) <= pingPriority(k.id));
      });
      if (!clash) keptItems.push(it);
    });
    nativeItems = keptItems;
    list = list.filter(function (n) {
      return nativeItems.some(function (k) { return k.id === n.id; });
    });
    /* show the next armed reminder in Settings so "when will it ping?"
       has a visible answer instead of silence */
    guard('nextNotifLine', function () {
      var el = $('#nextNotifLine');
      if (!el) return;
      var next = nativeItems.concat(reactive).sort(function (a, b) { return a.at - b.at; })[0];
      if (!masterOn) el.textContent = 'Smart heads-up is off — nothing will pop up';
      else if (!next) el.textContent = 'No reminders scheduled';
      else {
        var d = new Date(next.at);
        var day = dayKeyOf(d) === today ? 'today'
          : dayKeyOf(d) === addDays(today, 1) ? 'tomorrow' : dayKeyOf(d);
        el.textContent = 'Next: ' + next.title + ' · ' + day + ' ' +
          pad(d.getHours()) + ':' + pad(d.getMinutes());
      }
    });
    guard('notifSchedule', function () {
      if (dr && dr.replace) {
        cancelLegacyLocalNotifications();
        dr.replace({ items: nativeItems }).then(function (r) {
          /* real permission state into the settings UI — it defaulted
             to false forever, so the smart heads-up toggle looked
             blocked even when Android had granted notifications */
          if (r) applyPermState({
            'Notifications': !!r.granted,
            'Battery unrestricted': !!r.batteryExempt,
            'Exact alarms': r.exact === undefined ? undefined : !!r.exact
          });
          /* reminders are local exact alarms — no net needed — but
             Samsung sleeping-apps can swallow them while the app is
             closed unless the app is battery-unrestricted */
          if (r && r.granted && r.batteryExempt === false && !batteryWarnedThisSession) {
            batteryWarnedThisSession = true;
            toast('الإشعارات محلية ومش محتاجة نت، بس سامسونج ممكن تنيّم التطبيق وهو مقفول — اسمح بـ Battery unrestricted من الإعدادات ← Permissions');
          }
          if (r && r.granted === false) {
            /* ask once per cold open, ignoring the 24h throttle: one
               dismissed prompt used to silence reminders for a day */
            if (!notifPermAskedThisSession) { notifPermAskedThisSession = true; ensureNotifPermission(true); }
            else ensureNotifPermission();
          }
        }).catch(function (e) { logErr('notifSchedule', e); });
        return;
      }
      var ids = [];
      for (var n = 7150; n < 7600; n++) {
        if (n === 7299 || n === 7301 || (n >= 7310 && n <= 7316)) continue;
        ids.push({ id: n });
      }
      ln.cancel({ notifications: ids }).catch(function () {}).then(function () {
        if (list.length) ln.schedule({ notifications: list }).catch(function (e) { logErr('notifSchedule', e); });
      });
    });
    /* apply the reactive set: arm what the current state calls for,
       cancel the rest — coming back is what cancels them */
    guard('reactiveNotifs', function () {
      reactiveIds.forEach(function (id) {
        var item = null;
        reactive.forEach(function (r) { if (r.id === id) item = r; });
        if (item) scheduleOneNative(item.id, item.title, item.body, item.at, item.notifyId, item.open);
        else cancelOneNative(id);
      });
    });
  }
  var notifPermAskedThisSession = false;
  var batteryWarnedThisSession = false;
  function ensureNotifPermission(force) {
    /* automatic asks at most once a day — a single dismissed/denied
       prompt used to silence reminders forever with no way back */
    if (!force && prefs.notifAsked && now() - prefs.notifAsked < 24 * 3600000) return;
    prefs.notifAsked = now(); savePrefs();
    var dr = capPlugin('DuckReminders');
    if (dr && dr.requestPermission) {
      guard('notifPerm', function () {
        dr.requestPermission().then(function (r) {
          applyPermState({ 'Notifications': !!(r && r.granted) });
          if (r && !r.granted) toast('اسمح للإشعارات من إعدادات أندرويد عشان التذكير يوصلك');
          else { delete prefs.notifAsked; savePrefs(); scheduleNotifications(); }
        }).catch(function () {});
      });
      return;
    }
    var ln = capPlugin('LocalNotifications');
    if (!ln || !ln.requestPermissions) return;
    guard('notifPerm', function () {
      ln.requestPermissions().then(function (r) {
        if (r && r.display && r.display !== 'granted') {
          toast('اسمح للإشعارات من إعدادات أندرويد عشان التذكير يوصلك');
        }
      }).catch(function () {});
    });
  }
  function testNotification() {
    if (!capPlugin('DuckReminders') && !capPlugin('LocalNotifications')) {
      toast('دي شكل تنبيهات البطه بالظبط'); return;
    }
    ensureNotifPermission(true);
    guard('testNotif', function () {
      scheduleOneNative(7299, 'البطه وصلت', 'كده الإشعارات شغالة وتمام، ما تقلقش', now() + 3000, 7299, '#/settings?section=notifications');
      toast('هيوصلك تنبيه تجريبي كمان ٣ ثواني — اقفل التطبيق وشوفه');
    });
  }

  /* ════════════════ notification deep links ════════════════
     Every notification carries where it came from (2026-12-20:
     «الإشعار مش مربوط بالمكان اللي جاي منه»). Tapping one opens
     that exact page and card — the task row, the application
     sheet, the Daily note itself, the course page, the focus
     screen — with a brief ring so his eye lands on it. Routes:
       #/tasks?task=ID · #/tasks?section=missed|tomorrow
       #/jobs?app=ID · #/daily?note=ID · #/daily?section=review|close|lessons
       #/courses?course=ID · #/focus · #/profile
       #/settings?section=notifications · #/new · #/drafts */
  function routeHit(el) {
    if (!el) return;
    var wrap = el.closest ? el.closest('.collapse') : null;
    if (wrap && !wrap.classList.contains('open')) {
      wrap.classList.add('open');
      var btn = $('[data-collapse="' + wrap.id + '"]');
      if (btn) btn.setAttribute('aria-expanded', 'true');
    }
    setTimeout(function () {
      try { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) {}
      el.classList.add('route-hit');
      setTimeout(function () { el.classList.remove('route-hit'); }, 2600);
    }, 90);
  }
  function goScreen(name) {
    var nav = $('.bottomnav [data-go="' + name + '"]') || $('[data-go="' + name + '"]');
    if (nav) { nav.click(); return true; }
    return false;
  }
  function handleOpenRoute(url) {
    var raw = String(url || '');
    var m = raw.match(/#\/?([A-Za-z]+)(?:\?([^#]*))?/);
    if (!m) {
      if (/capture=1/.test(raw) && window.__openSheet) window.__openSheet('capture');
      return;
    }
    var page = m[1].toLowerCase();
    var q = {};
    String(m[2] || '').split('&').forEach(function (pair) {
      var kv = pair.split('=');
      if (kv[0]) q[decodeURIComponent(kv[0])] = decodeURIComponent(kv.slice(1).join('=') || '');
    });
    if (/capture=1/.test(raw) && window.__openSheet) {
      goScreen('tasks');
      setTimeout(function () { window.__openSheet('capture'); }, 120);
      return;
    }
    if (page === 'applications') page = 'jobs';
    if (page === 'statistics' || page === 'stats') page = 'profile';
    renderAll();
    if (page === 'focus') { openFocusUI(); return; }
    if (page === 'new') {
      goScreen('tasks');
      if (window.__openSheet) setTimeout(function () { window.__openSheet('newtask'); }, 120);
      return;
    }
    if (page === 'tasks') {
      goScreen('tasks');
      if (q.task) {
        var row = $('[data-task-row="' + q.task + '"]');
        if (row) { routeHit(row.querySelector('.task') || row); return; }
        var t = store.tasks.filter(function (x) { return x.id === q.task; })[0];
        if (t) { setTimeout(function () { openTaskView(t); }, 120); return; }
      }
      if (q.section === 'missed') routeHit($('#missedWrap'));
      else if (q.section === 'tomorrow') routeHit($('#tomWrap'));
      else if (q.section === 'done') routeHit($('#doneWrap'));
      return;
    }
    if (page === 'jobs') {
      goScreen('jobs');
      if (q.app) {
        var card = $('.job[data-app-id="' + q.app + '"]');
        if (card) routeHit(card);
        var a = apps().filter(function (x) { return x.id === q.app; })[0];
        if (a) setTimeout(function () { openAppSheet(a, true); }, card ? 650 : 120);
      }
      return;
    }
    if (page === 'daily') {
      goScreen('daily');
      if (q.note) {
        var due = dueNotes();
        var idx = -1;
        due.forEach(function (d, i) { if (d.id === q.note) idx = i; });
        if (idx >= 0) {
          recallIdx = idx; renderDaily();
          var qa = $('#qaCard');
          if (qa) {
            qa.classList.remove('open');
            var flip = $('#flipBtn'); if (flip) flip.style.display = '';
          }
        }
        routeHit($('#qaCard'));
        return;
      }
      if (q.section === 'words') { routeHit($('#wordMemCard')); return; }
      if (q.section === 'close' || q.section === 'lessons') {
        var bodyId = q.section === 'close' ? 'dailyCloseBody' : 'dailyLessonsBody';
        var fold = $('[data-daily-fold="' + bodyId + '"]');
        var body = document.getElementById(bodyId);
        if (body && !body.classList.contains('open')) {
          body.classList.add('open');
          if (fold) { fold.classList.add('open'); fold.setAttribute('aria-expanded', 'true'); }
        }
        routeHit(body || fold);
        return;
      }
      routeHit($('#qaCard'));
      return;
    }
    if (page === 'courses') {
      goScreen('courses');
      if (q.course) {
        var c = findCourse(q.course);
        if (c) { setTimeout(function () { openCourseDetail(q.course); }, 120); return; }
        routeHit($('.course[data-course-id="' + q.course + '"]'));
      }
      return;
    }
    if (page === 'settings') {
      goScreen('settings');
      if (q.section === 'notifications') {
        var secs = $$('[data-screen="settings"] .sec');
        var target = secs.filter(function (sec) {
          var h = sec.querySelector('h3');
          return h && h.textContent.trim() === 'Notifications';
        })[0];
        routeHit(target);
      }
      return;
    }
    goScreen(page);
  }

  /* ════════════════ widget + bubble ════════════════ */
  function writeWidgetSummary() {
    var pref = capPlugin('Preferences');
    var today = todayKey();
    var open = openTasksOn(today), done = doneTasksOn(today);
    var nt = nextTask();
    var summary = {
      date: calendarTodayKey(), done: done.length, total: open.length + done.length,
      next: nt ? nt.title : '', nextId: nt ? nt.id : '',
      queue: open.slice().sort(taskOrder).slice(0, 8).map(function (t) { return { id: t.id, title: t.title, sub: [t.tag, t.time].filter(Boolean).join(' · ') }; }),
      dailyDue: dueNotes().length, at: now(), mood: mood(),
      theme: document.documentElement.dataset.theme || 'pond',
      studied: studiedMinOn(calendarTodayKey()), goal: effectiveGoalMin(), streak: streak(),
      freezes: freezesLeft(), sleepMin: sleepMin() || 0, sessionMin: sessionMin(),
      week: (function () {
        var calToday = calendarTodayKey();
        var tp = calToday.split('-'), td = new Date(+tp[0], +tp[1] - 1, +tp[2]);
        var sat = addDays(calToday, -((td.getDay() + 1) % 7)), out = [];
        for (var i = 0; i < 7; i++) {
          var key = addDays(sat, i), kp = key.split('-');
          var kd = new Date(+kp[0], +kp[1] - 1, +kp[2]);
          out.push({ dow: DOW[kd.getDay()], day: kd.getDate(),
                     state: dayState(key), today: key === calToday });
        }
        return out;
      })(),
      moodLine: (SAY[mood()] || SAY.steady)[0],
      /* live-session fallback for the Live widget (native session wins) */
      liveId: store.live ? store.live.id || '' : '',
      liveEndsAt: store.live && !store.live.paused
        ? (Number(store.live.startedAt) || 0) + (Number(store.live.totalMs) || 0)
          + (Number(store.live.pausedAccum) || 0) : 0,
      livePaused: !!(store.live && store.live.paused),
      livePauseLeftMs: store.live && store.live.paused ? liveLeftSecs() * 1000 : 0,
      liveTotalMs: store.live ? store.live.totalMs : 0,
      liveTitle: store.live ? store.live.title : '',
      liveBreakEndsAt: activeBreak() ? Number(store.break.endsAt) : 0,
      liveBreakKind: activeBreak() ? store.break.kind || 'short' : ''
    };
    if (pref) guard('widgetPref', function () {
      var sig = JSON.stringify(Object.assign({}, summary, { at: 0 }));
      if (sig === writeWidgetSummary._sig) return;
      var seq = (writeWidgetSummary._seq = (writeWidgetSummary._seq || 0) + 1);
      pref.set({ key: 'wia.widget', value: JSON.stringify(summary) }).then(function () {
        /* cache the signature only on success: a failed write
           must be retried, not remembered as done */
        writeWidgetSummary._sig = sig;
        if (seq !== writeWidgetSummary._seq) return;
        var wb = capPlugin('WidgetBridge');
        if (wb) wb.refresh().catch(function () {});
      }).catch(function () {});
    });
    return summary;
  }

  function applyShieldPrefs() {
    var S = window.__settingsState;
    if (!S) return;
    if (prefs.shieldOn !== undefined) S.shield = prefs.shieldOn !== false;
    if (prefs.shieldApps && typeof prefs.shieldApps === 'object')
      S.shieldApps = Object.assign({}, S.shieldApps, prefs.shieldApps);
    if (prefs.shieldMode === 'gentle' || prefs.shieldMode === 'strict')
      S.shieldMode = prefs.shieldMode;
    if (prefs.shieldBreak !== undefined) S.shieldBreak = prefs.shieldBreak !== false;
    ['#setShield', '#shieldToggle'].forEach(function (sel) {
      var el = $(sel); if (el) el.classList.toggle('on', S.shield !== false);
    });
  }
  var shieldPermWarned = false;
  function shieldMissing(st) {
    var miss = [];
    if (st && !st.usageGranted) miss.push('Usage access');
    if (st && !st.overlayGranted) miss.push('العرض فوق التطبيقات');
    return miss;
  }
  /* Every variant of each app he picked: Facebook Lite and the
     other TikTok package were missing, so the shield watched a
     package he does not use and let the real one through. */
  var SHIELD_PACKAGES = {
    'Instagram': ['com.instagram.android'],
    'Facebook': ['com.facebook.katana', 'com.facebook.lite'],
    'TikTok': ['com.zhiliaoapp.musically', 'com.ss.android.ugc.trill'],
    'YouTube Shorts': ['com.google.android.youtube'],
    'YouTube': ['com.google.android.youtube']
  };
  function shieldPackages() {
    var S = window.__settingsState || {};
    var apps = S.shieldApps || {};
    var out = [];
    Object.keys(apps).forEach(function (a) {
      if (!apps[a]) return;
      (SHIELD_PACKAGES[a] || []).forEach(function (pkg) {
        if (out.indexOf(pkg) < 0) out.push(pkg);
      });
    });
    return out; /* empty stays empty: unpicking every app means none */
  }
  var shieldCfgSig = '';
  function syncShield(force) {
    var fs = capPlugin('FocusShield');
    if (!fs || !fs.status) return;
    var S = window.__settingsState || {};
    var packages = shieldPackages();
    var auto = S.shield !== false;
    var shouldRun = auto && packages.length > 0 && !!store.live &&
      !store.live.paused && liveLeftSecs() > 0;
    guard('shieldSync', function () {
      fs.status().then(function (st) {
        if (st) applyPermState({
          'Usage access': !!st.usageGranted,
          'Display over apps': !!st.overlayGranted
        });
        var miss = shieldMissing(st);
        if (auto && miss.length && !shieldPermWarned) {
          shieldPermWarned = true;
          toast('الديستراكشن شيلد مش هيشتغل: ناقص إذن ' + miss.join(' و') + ' — ابدأ سيشن وهنفتحلك مكانه');
        }
        if (!miss.length) shieldPermWarned = false;
        var sig = packages.join(',') + '|' + auto + '|' +
          (S.shieldMode || 'gentle') + '|' + (S.shieldBreak !== false);
        var configured = (force || sig !== shieldCfgSig) && fs.configure
          ? fs.configure({ packages: packages, autoWithFocus: auto,
              shieldMode: S.shieldMode === 'strict' ? 'strict' : 'gentle',
              shieldBreak: S.shieldBreak !== false })
          : Promise.resolve(st);
        shieldCfgSig = sig;
        return configured.then(function (st2) {
          st = st2 || st;
          /* Reconcile with the live session right now, not only at
             the next native start: turning the shield on mid-session
             (or a session adopted from the laptop) arms it, turning
             it off / pausing / ending lifts it at once. */
          if (shouldRun && st && !st.running && !miss.length && fs.start) {
            return fs.start({ packages: packages,
              endsAt: now() + liveLeftSecs() * 1000,
              title: (store.live && store.live.title) || '' });
          }
          if (!shouldRun && st && st.running && fs.stop) return fs.stop();
          return null;
        });
      }).catch(function () {});
    });
  }
  /* On an explicit session start, ask for the missing special access
     instead of letting the shield fail silently. */
  function ensureShieldPerms() {
    var fs = capPlugin('FocusShield');
    var S = window.__settingsState || {};
    if (!fs || !fs.status || S.shield === false) return;
    guard('shieldPerms', function () {
      fs.status().then(function (st) {
        var miss = shieldMissing(st);
        if (!miss.length) return;
        toast('الشيلد محتاج إذن ' + miss.join(' و') + ' عشان يحجب — اسمحه وارجع');
        if (!st.usageGranted && fs.requestUsageAccess) fs.requestUsageAccess();
        else if (!st.overlayGranted && fs.requestOverlayAccess) fs.requestOverlayAccess();
      }).catch(function () {});
    });
  }
  function consumeWidgetPending() {
    var wb = capPlugin('WidgetBridge');
    if (!wb) return Promise.resolve();
    return wb.consumePending().then(function (r) {
      var actions = (r && r.actions) || [];
      var changed = false;
      actions.forEach(function (a) {
        if (a.action === 'complete-next' && a.taskId) {
          var t = store.tasks.filter(function (x) { return x.id === a.taskId; })[0];
          var aAt = Number(a.at) || 0;
          /* stale queue entry: he un-ticked it since, or it is a
             day old — never re-complete behind his back */
          if (t && !t.done && !(aAt && t.undoneAt && aAt < t.undoneAt)
              && !(aAt && now() - aAt > 24 * 3600000)) {
            t.done = true; t.doneDate = a.date || todayKey(); t.doneAt = a.at || now();
            rollRepeat(t); stamp(t); mirrorTaskToCourse(t); changed = true;
          }
        }
      });
      if (changed) { save(); renderAll(); }
    }).catch(function () {});
  }
  function bubbleContext(nt) {
    var open = openTasksOn(todayKey()).slice().sort(taskOrder);
    var weak = weakestNote();
    var studied = studiedMinOn(calendarTodayKey()), goal = goalMin();
    var sl = sleepMin(), es = energyScore();
    var follow = followUpsDue().length, missed = missedTasks().length;
    var done = doneTasksOn(todayKey()).length;
    var say, why;
    if (store.live && !store.live.paused) {
      say = 'Session is running and I am counting with you — keep going.';
      why = Math.ceil(liveLeftSecs() / 60) + ' min left on "' + store.live.title + '".';
    } else if (store.live && store.live.paused) {
      say = 'Paused for now — shall we get back to it?';
      why = Math.ceil(liveLeftSecs() / 60) + ' min left to finish the session.';
    } else if (studied >= goal) {
      say = 'Today\'s goal is done — the rest is bonus.';
      why = 'You studied ' + fmtMin(studied) + ' and the day already counts.';
    } else if (badDay()) {
      say = 'Today is a light day, and that is fine.';
      why = 'A ' + suggestedMin() + '-minute session and one review is enough.';
    } else if (sl !== null && sl < 360) {
      say = 'Sleep was short, so no pressure today.';
      why = 'A short session that fits today.';
    } else if (follow > 0) {
      say = 'A job follow-up is waiting for your reply — this is its moment.';
      why = follow + ' follow-up waiting, and ' +
        fmtMin(Math.max(0, goal - studied)) + ' left on today\'s goal.';
    } else if (missed > 0) {
      say = 'Something slipped and is waiting — not forgotten.';
      why = missed + ' missed task(s) — start with the most important one.';
    } else if (done > 0) {
      say = 'Nice, you finished ' + done + ' — keep going at your pace.';
      why = fmtMin(Math.max(0, goal - studied)) + ' left on today\'s goal.';
    } else {
      say = 'Your day is just starting — begin with a solid session?';
      why = 'Suggested ' + suggestedMin() + ' minutes for today.';
    }
    /* Menu state drives the bubble menu order (Yousef 2026-12-21:
       the menu changes with his state — running hero is pause,
       paused hero is continue, finished hero is new tasks). */
    var menuState = store.live
      ? (store.live.paused ? 'paused' : 'running')
      : (open.length ? 'idle' : 'finished');
    /* «هات تاسكات جديدة» is real only when every daily task is
       finished (2027-01-02): an empty slot beside open ones
       refills tomorrow by itself, never early by hand. */
    var slotSet = {}, openSlotSet = {};
    courses().forEach(function (c) {
      var s = rotationSlot(c);
      if (s && coursePct(c) < 100) (slotSet[s] = slotSet[s] || []).push(c.id);
    });
    store.tasks.forEach(function (t) {
      if (!t.done && t.src === 'daily-rotation' && t.trackCourseId)
        openSlotSet[t.trackCourseId] = 1;
    });
    var emptySlotKeys = Object.keys(slotSet).filter(function (s) {
      return !slotSet[s].some(function (id) { return openSlotSet[id]; });
    });
    var emptySlots = emptySlotKeys.length;
    var emptySlotNames = emptySlotKeys.map(function (k) {
      return k === 'book' ? 'Book' : k.toUpperCase();
    }).join(', ');
    /* Day trace: today's sessions as [startMin, durMin] on the
       calendar day (12-to-12 counter), clipped to today, so the
       bubble can draw his day as a heartbeat line. */
    var dayStart = new Date(); dayStart.setHours(0, 0, 0, 0);
    var trace = [];
    store.sessions.forEach(function (s) {
      var st = Number(s.start) || 0, secs = Number(s.secs) || 0;
      if (!st || !secs) return;
      var a = Math.max(st, dayStart.getTime());
      var b = Math.min(st + secs * 1000, dayStart.getTime() + 86400000);
      if (b > a) trace.push([Math.round((a - dayStart.getTime()) / 60000),
        Math.max(1, Math.round((b - a) / 60000))]);
    });
    if (store.live && liveElapsedSecs() > 0) {
      var liveEnd = store.live.paused ? store.live.pausedAt : now();
      var liveStart = liveEnd - liveElapsedSecs() * 1000;
      var la = Math.max(liveStart, dayStart.getTime());
      if (liveEnd > la) trace.push([
        Math.round((la - dayStart.getTime()) / 60000),
        Math.max(1, Math.round((liveEnd - la) / 60000))]);
    }
    trace.sort(function (x, y) { return x[0] - y[0]; });
    /* Rail bubble (2026-12-29 preview): the three fixed daily
       slots with their real state — open task title, or empty
       with the next lesson that Bring new tasks would land.
       Same course-per-slot pick as ensureRotation, read-only. */
    var railSlots = ['book', 'ccna', 'mcsa'].map(function (slot) {
      var label = slot === 'book' ? 'Book' : slot.toUpperCase();
      var pool = courses().filter(function (c) {
        return rotationSlot(c) === slot && coursePct(c) < 100;
      }).sort(function (a, b) {
        function rank(c) {
          return (c.dailyTrack != null ? 0 : 2) +
            (c.src === 'soc-manual' ? 1 : 0);
        }
        return rank(a) - rank(b) || (a.created || 0) - (b.created || 0);
      });
      var course = pool[0] || null;
      if (!course) return { key: slot, label: label, state: 'missing',
        title: '', nextTitle: '' };
      var openTask = store.tasks.filter(function (t) {
        return !t.done && t.src === 'daily-rotation' &&
          t.trackCourseId === course.id;
      }).sort(function (a, b) {
        return (a.date === todayKey() ? 0 : 1) -
          (b.date === todayKey() ? 0 : 1) ||
          (a.created || 0) - (b.created || 0);
      })[0] || null;
      var item = nextLesson(course);
      var nextTitle = course.type === 'book' && !item
        ? 'pages ' + ((course.pagesDone || 0) + 1) + '–' +
          Math.min(course.pagesTotal || 9999,
            (course.pagesDone || 0) + (course.bookPace || 8))
        : item ? itemTitle(item) : '';
      return { key: slot, label: label,
        state: openTask ? 'open' : 'empty',
        title: openTask ? openTask.title : '',
        nextTitle: nextTitle };
    });
    /* Word-memory quiz for the rail: the first due bubble word
       with a meaning, plus real distractors from his other
       saved words / Daily definitions. No invented meanings;
       fewer than two choices = no quiz (the rail opens Daily). */
    var wordQuiz = (function () {
      var dueWords = dailyItems().filter(function (d) {
        return d.src === 'bubble-word' && d.sr &&
          d.sr.due <= todayKey() && d.en && d.en.def;
      }).sort(function (a, b) {
        return String(a.sr.due) < String(b.sr.due) ? -1 : 1;
      });
      var card = dueWords[0];
      if (!card) return null;
      var correct = String(card.en.def).trim();
      var pool = [];
      dailyItems().forEach(function (d) {
        if (d.id === card.id || !d.en || !d.en.def) return;
        var def = String(d.en.def).trim();
        if (def && def !== correct && pool.indexOf(def) < 0 &&
            def.length <= 80) pool.push(def);
      });
      /* bubble words first — they are the same kind of meaning */
      pool.sort(function (a, b) { return a.length - b.length; });
      var choices = [correct].concat(pool.slice(0, 2));
      if (choices.length < 2) return null;
      /* stable shuffle from the card id, so the answer is not
         always in the same place and never jumps between opens */
      var h = 0, idStr = String(card.id || '');
      for (var i = 0; i < idStr.length; i++)
        h = (h * 31 + idStr.charCodeAt(i)) >>> 0;
      choices = choices.map(function (c, i) {
        return { c: c, k: (h >> (i * 5)) % 97 + i };
      }).sort(function (a, b) { return a.k - b.k; })
        .map(function (x) { return x.c; });
      return { id: card.id, term: card.en.term || card.title || '',
        choices: choices, answer: choices.indexOf(correct) };
    })();
    var breakReady = !store.live && !!(store.lastEnd &&
      store.lastEnd.natural && store.lastEnd.at &&
      now() - store.lastEnd.at < 45 * 60000);
    return {
      say: say, why: why, doneCount: done, openCount: open.length,
      state: menuState,
      canNew: emptySlots > 0 && !store.tasks.some(function (t) {
        return t.src === 'daily-rotation' && !t.done && !t.parked;
      }), emptySlots: emptySlots, emptySlotNames: emptySlotNames,
      elapsedMin: store.live ? Math.floor(liveElapsedSecs() / 60) : 0,
      totalMin: store.live ? Math.round(store.live.totalMs / 60000) : 0,
      trace: trace.slice(-40),
      nowMin: Math.floor((now() - dayStart.getTime()) / 60000),
      /* Context awareness: the bubble pulses gently over the apps
         he chose to shield (distraction) and stays silent over
         study apps. His shield picks are the source of truth. */
      distractPkgs: shieldPackages(),
      /* Rescue session (bubble learns from his reaction, 2026-12-21):
         if he stays distracted the orb offers ONE short rescue
         session on the current task — a quarter of the suggested
         length, never under 10 or over 15 minutes. */
      rescueMins: Math.max(10, Math.min(15,
        Math.round(suggestedMin() / 4 / 5) * 5)),
      /* smart do-not-disturb: his quiet hours travel to the bubble
         so it dims itself and never pulses while he sleeps */
      quietFrom: prefs.quietFrom || '05:00',
      quietTo: prefs.quietTo || '16:00',
      /* the bubble reads his day (2026-12-21): one summary line,
         no raw sleep/score numbers, no justification list */
      dayRead: (function () {
        var pct = goal > 0 ? studied / goal : 0;
        var due = dueNotes().length;
        if (menuState === 'finished')
          return 'Your day closed right — the rest is easy bonus.';
        if (pct >= 0.85) return 'Almost at today\'s goal — one more step closes the day.';
        if (store.live && !store.live.paused && pct >= 0.4)
          return 'Your day is on track — finish this session and you are close.';
        if (badDay()) return 'Today is naturally light — a small step is enough.';
        if (due >= 5) return 'Words and notes are waiting for review — the fastest win now.';
        if (follow > 0) return 'A job follow-up is waiting, then your day is clear for studying.';
        if (studied === 0) return 'The day is just starting — the first session opens the door.';
        return 'You studied part of your day — what is next fits your energy.';
      })(),
      /* word memory: translated words waiting in Daily review */
      wordDue: dailyItems().filter(function (d) {
        return d.src === 'bubble-word' && d.sr && d.sr.due <= todayKey();
      }).length,
      wordNext: (function () {
        var w = dailyItems().filter(function (d) {
          return d.src === 'bubble-word';
        }).sort(function (a, b) {
          return String((a.sr || {}).due || '') <
            String((b.sr || {}).due || '') ? -1 : 1;
        })[0];
        return w ? w.title : '';
      })(),
      /* careful distraction-risk inputs (background only, never
         shown as a number or an accusation): how deep into the
         session/day he is and whether today is a light day. The
         native side blends this with his own episode history and
         only ever adjusts pulse/rescue timing gently. */
      riskLevel: (function () {
        var r = 0.25;
        if (store.live && store.live.totalMs > 0)
          r += 0.35 * Math.min(1, liveElapsedSecs() * 1000 / store.live.totalMs);
        if (goal > 0 && studied / goal > 0.8) r += 0.15;
        if (badDay()) r += 0.15;
        var hr = new Date().getHours();
        if (hr >= 1 && hr < 5) r += 0.15;
        return Math.max(0, Math.min(1, Math.round(r * 100) / 100));
      })(),
      studyPkgs: ['com.google.android.youtube', 'com.udemy.android',
        'org.coursera.android', 'org.khanacademy.android',
        'com.duolingo', 'com.ichi2.anki', 'com.adobe.reader',
        'org.mozilla.firefox', 'com.microsoft.office.word'],
      slots: railSlots, wordQuiz: wordQuiz,
      /* «ليه؟» on the rail: one light qualitative reason from
         the same analysis that sized the suggestion — never a
         raw sleep/energy/score number (sessionWhy's contract) */
      whyLight: sessionWhy(nt || null),
      lighterMins: Math.max(10,
        Math.round(suggestedMin() / 2 / 5) * 5),
      breakReady: breakReady || !!activeBreak(),
      breakEndsAt: activeBreak() ? Number(store.break.endsAt) : 0,
      breakKind: activeBreak() ? store.break.kind || 'short' : '',
      breakMin: Number(settings().shortBreakMin) || 5,
      breakNext: open[0] ? open[0].title : '',
      now: store.live ? store.live.title : (nt ? nt.title : ''),
      nowTaskId: store.live ? (store.live.taskId || '') : (nt ? nt.id : ''),
      next: open[1] ? open[1].title : (followUpsDue().length ? 'Job follow-up waiting' : ''),
      nextTaskId: open[1] ? open[1].id : '',
      night: weak ? 'Weakest note: ' + (weak.title || 'Review') : 'Light review and the day line',
      mins: suggestedMin(),
      studied: studiedMinOn(calendarTodayKey()), goal: goalMin(), streak: streak(),
      tasks: open.slice(0, 5).map(function (t) { return { id: t.id, title: t.title, done: !!t.done }; }),
      follows: followUpsDue().slice(0, 5).map(function (a) { return { id: a.id, title: a.title || '' }; }),
      weak: weak ? { id: weak.id, title: weak.title || weak.en || '', body: weak.body || weak.ar || '', due: dueNotes().length } : null,
      live: store.live ? { title: store.live.title, leftMin: Math.ceil(liveLeftSecs() / 60), leftSecs: Math.max(0, Math.round(liveLeftSecs())), paused: !!store.live.paused } : null
    };
  }
  function pushBubblePlan() {
    var bubble = capPlugin('DuckBubble');
    if (!bubble) return;
    var nt = nextTask();
    guard('bubblePlan', function () {
      bubble.setPlan({
        title: nt ? nt.title : 'Light review',
        mins: suggestedMin(), reaction: bubbleReaction(),
        theme: document.documentElement.dataset.theme || 'pond',
        menuStyle: bubbleMenuStyle(),
        context: JSON.stringify(bubbleContext(nt))
      }).catch(function () {});
    });
  }
  function bubbleReaction() {
    if (store.live && !store.live.paused) return 'sitting';
    var sl = sleepMin(), hour = new Date().getHours();
    if ((sl !== null && sl < 300) || hour >= 23) return 'sleepy';
    if (studiedMinOn(calendarTodayKey()) >= goalMin()) return 'happy';
    if (followUpsDue().length || missedTasks().length) return 'tilt';
    return 'idle';
  }
  /* One save path for a bubble word, whether it arrives already
     translated-and-approved from the new preview (word-save: he
     saw the meaning first and chose to keep it) or from an old
     queued translate-note. Same word never duplicates: it
     refreshes and re-enters review tomorrow. */
  function saveBubbleWord(word, tr, example) {
    var existing = dailyItems().filter(function (d) {
      return d.src === 'bubble-word' &&
        String(d.title || '').toLowerCase() === word.toLowerCase();
    })[0];
    if (existing) {
      existing.body = word + ': ' + (tr || '');
      existing.en = { term: word, def: tr || '', points: [],
        example: example || '' };
      existing.sr = existing.sr || { interval: 1, ease: 2.5,
        reps: 0, lapses: 0, reviews: 0, last: '' };
      existing.sr.due = addDays(todayKey(), 1);
      stamp(existing);
      return existing;
    }
    var wn = addDailyNote(word + ': ' + (tr || ''));
    wn.src = 'bubble-word';
    wn.en = { term: word, def: tr || '', points: [],
      example: example || '' };
    return wn;
  }
  function consumeBubbleQueue() {
    var bubble = capPlugin('DuckBubble');
    if (!bubble) return Promise.resolve();
    return bubble.consume().then(function (r) {
      var notes = (r && r.notes) || [];
      var changed = false;
      notes.forEach(function (n) {
        var text = typeof n === 'string' ? n : (n.text || '');
        var kind = (n && (n.kind || n.dest)) || 'draft';
        /* actions with no text (new-tasks) must still happen —
           this guard used to swallow them silently */
        if (!text && !(n && n.action) &&
            kind !== 'new-tasks' && kind !== 'photo-draft' &&
            kind !== 'break-start') return;
        var nAt = Number(n && (n.at || n.ts)) || 0;
        if (n && n.action === 'tick' && n.taskId) {
          var t = store.tasks.filter(function (x) { return x.id === n.taskId; })[0];
          if (t && !t.done && !(nAt && t.undoneAt && nAt < t.undoneAt)
              && !(nAt && now() - nAt > 24 * 3600000)) { t.done = true; t.doneDate = todayKey(); t.doneAt = nAt || now(); rollRepeat(t); stamp(t); mirrorTaskToCourse(t); changed = true; }
        } else if (kind === 'done-task') {
          var dt = findTask(text);
          if (dt && !dt.done) { setTaskDone(dt, true); changed = true; }
        } else if (kind === 'undone-task') {
          /* bubble undo: he tapped «خلّصت» by mistake and took it
             back from the confirmation row itself */
          var ut = findTask(text);
          if (ut && ut.done) { setTaskDone(ut, false); changed = true; }
        } else if (kind === 'follow-done') {
          var app = apps().filter(function (a) { return a.id === text; })[0];
          if (app && !(nAt && (Number(app.statusU) || 0) > nAt)) {
            app.followUpDate = addDays(todayKey(), 7);
            app.statusU = stampNow(); app.localEdit = true;
            stamp(app); changed = true;
          }
        } else if (kind === 'weak-grade') {
          try {
            var g = JSON.parse(text);
            var note = dailyItems().filter(function (d) { return d.id === g.id; })[0];
            if (note && !(nAt && note.sr && (Number(note.sr.u) || 0) > nAt)) {
              if (gradeNote(note, g.ok ? 'good' : 'again')) changed = true;
            }
          } catch (e) { }
        } else if (kind === 'new-tasks') {
          /* bubble «هات تاسكات جديدة» (tap or voice): fill only the
             empty daily slots, same as the in-app button */
          bringDailyTasks(); /* saves, renders and toasts itself */
        } else if (kind === 'voice-note') {
          if (text) { addDraft(text, 'Later', ''); changed = true; }
        } else if (kind === 'course-link') {
          /* copied playlist/course link pasted in the bubble */
          if (text) { addCourseFromLink(text, ''); changed = true; }
        } else if (kind === 'link-draft') {
          if (text) { addDraft(text, 'Later', text); changed = true; }
        } else if (kind === 'word-save') {
          /* he saw the meaning in the bubble preview and tapped
             Save — only now does the word enter word memory */
          try {
            var ws = JSON.parse(text || '{}');
            if (ws.word) {
              saveBubbleWord(String(ws.word).trim().slice(0, 120),
                String(ws.tr || ''), String(ws.example || ''));
              changed = true;
            }
          } catch (e) { }
        } else if (kind === 'translate-note') {
          /* copied word from the bubble: translate it and file it
             as a Daily note so it enters review like his other
             notes. Arabic <-> English by what he copied. */
          if (text) {
            var word = text.trim().slice(0, 120);
            var isAr = /[\u0600-\u06FF]/.test(word);
            var pair = isAr ? 'ar|en' : 'en|ar';
            fetch('https://api.mymemory.translated.net/get?q=' +
              encodeURIComponent(word) + '&langpair=' + pair)
              .then(function (r) { return r.json(); })
              .then(function (j) {
                var tr = j && j.responseData &&
                  j.responseData.translatedText;
                /* word memory (2026-12-21): the same word never
                   duplicates — it refreshes and re-enters review
                   tomorrow; a usage example rides along when the
                   translator offers one */
                var example = '';
                var matches = (j && j.matches) || [];
                for (var mi = 0; mi < matches.length; mi++) {
                  var seg = matches[mi] && matches[mi].segment;
                  if (seg && seg.length > word.length + 8) {
                    example = seg; break;
                  }
                }
                var existing = dailyItems().filter(function (d) {
                  return d.src === 'bubble-word' &&
                    String(d.title || '').toLowerCase() ===
                      word.toLowerCase();
                })[0];
                if (existing) {
                  existing.body = word + ': ' + (tr || '');
                  existing.en = { term: word, def: tr || '',
                    points: [], example: example };
                  existing.sr = existing.sr || { interval: 1, ease: 2.5,
                    reps: 0, lapses: 0, reviews: 0, last: '' };
                  existing.sr.due = addDays(todayKey(), 1);
                  stamp(existing);
                } else {
                  var wn = addDailyNote(word + ': ' + (tr || ''));
                  wn.src = 'bubble-word';
                  wn.en = { term: word, def: tr || '',
                    points: [], example: example };
                }
                save(); renderAll();
                toast(tr ? 'اترجمت ودخلت ذاكرة الكلمات ✓'
                  : 'اتضافت لذاكرة الكلمات من غير ترجمة');
              }).catch(function () {
                var wn2 = addDailyNote(word);
                wn2.src = 'bubble-word';
                save(); renderAll();
                toast('مفيش نت للترجمة — اتضافت الكلمة لذاكرة الكلمات');
              });
          }
        } else if (kind === 'photo-draft') {
          /* copied image pasted in the bubble (2026-12-21): lands in
             Drafts with the photo on the draft itself, same shape as
             a photo picked in-app, so it syncs like the others */
          var ph = (n && typeof n.photo === 'string') ? n.photo : '';
          if (/^data:image\//.test(ph) && ph.length < 3000000) {
            var pd2 = addDraft(text || 'صورة من البابل', 'Later', '');
            pd2.photo = ph; pd2.photoU = stampNow(); changed = true;
          } else if (text) { addDraft(text, 'Later', ''); changed = true; }
        } else if (kind === 'task') {
          var linkInText = (text.match(/https?:\/\/[^\s]+/) || [''])[0];
          addTaskSilent({ title: text, link: linkInText });
          changed = true;
        }
        else if (kind === 'daily') { addDailyNote(text); changed = true; }
        else if (kind === 'break-start') {
          /* he took the rail's break: it becomes the synced break
             (phone/laptop/widget/bubble all count the same one).
             A stale queued break-start never interrupts a session
             started after it. */
          var bMins = Number(n && n.mins) || parseInt(text, 10) || 0;
          if (!store.live && !(nAt && now() - nAt > 10 * 60000)) {
            startBreak(bMins >= 10 ? 'long' : 'short', bMins || undefined);
            changed = true;
          }
        } else if (kind === 'session-cancel') {
          /* Undo on the rail toast: the just-started bubble session
             is cancelled for real, not only its notification */
          var cancelAt = Number(text) || 0;
          if (store.live && Math.abs((store.live.startedAt || 0) - cancelAt) < 15000) {
            store.liveEnded = store.liveEnded || {};
            if (store.live.id) store.liveEnded[store.live.id] = stampNow();
            store.live = null; touchLive(); changed = true;
          }
        } else if (kind === 'session-native') {
          /* a session started from the bubble (incl. rescue) is
             ADOPTED as the real live session — timer, recording,
             sync and shield all follow it, never a fake countdown
             that the app knows nothing about */
          try {
            var sd = JSON.parse(text || '{}');
            var sMins = Math.max(1, Number(sd.mins) || 25);
            var sStart = Number(sd.startedAt) || now();
            var already = store.live &&
              Math.abs((store.live.startedAt || 0) - sStart) < 5000 &&
              store.live.totalMs === sMins * 60000;
            if (!already && sStart + sMins * 60000 <= now()
                && now() - (sStart + sMins * 60000) < 12 * 3600000
                && !store.live) {
              /* expired while queued: bank it capped at its planned
                 length instead of dropping his studied time */
              var expiredLive = {
                id: 'live-bubble-' + sStart, taskId: sd.taskId || '',
                title: sd.title || 'Free focus', startedAt: sStart,
                totalMs: sMins * 60000, paused: false, pausedAccum: 0,
                pausedAt: 0, segments: [], segStartElapsed: 0,
                runs: [{ from: sStart, to: sStart + sMins * 60000 }]
              };
              if (!store.sessions.some(function (x) {
                return x.id === 's-' + expiredLive.id; })) {
                commitSession(expiredLive, sMins * 60);
                store.lastEnd = { at: sStart + sMins * 60000,
                  secs: sMins * 60, plannedMs: sMins * 60000,
                  natural: true, title: expiredLive.title,
                  taskId: expiredLive.taskId };
                changed = true;
              }
            } else if (!already && sStart + sMins * 60000 > now() - 60000) {
              if (store.live) {
                if (liveElapsedSecs() >= 20)
                  commitSession(store.live, liveElapsedSecs());
                store.liveEnded = store.liveEnded || {};
                if (store.live.id) store.liveEnded[store.live.id] = stampNow();
              }
              store.live = {
                id: uid('live'), taskId: sd.taskId || '',
                title: sd.title || 'Free focus',
                startedAt: sStart, totalMs: sMins * 60000,
                paused: false, pausedAccum: 0, pausedAt: 0,
                segments: [], segStartElapsed: 0, doneTaskIds: [],
                runs: [{ from: sStart, to: 0 }],
                device: 'android',
                devId: localStorage.getItem('wia.devid') || ''
              };
              clearBreak();
              touchLive();
              changed = true;
              setTimeout(function () {
                nativeFocusSync(); syncShield(true);
                guard('notifsNow', scheduleNotifications);
              }, 60);
            }
          } catch (e) { }
        } else if (kind === 'reply') {
          /* plan replies are adopted by their own path; never turn
             them into junk drafts */
        } else if (/youtube\.com|youtu\.be|udemy\.com/.test(text)) {
          var link0 = (text.match(/https?:\/\/[^\s]+/) || [text])[0];
          addCourseFromLink(link0, '');
          changed = true;
        } else {
          /* quick capture from the bubble: anything typed or a link
             lands in Drafts, categorised by what it looks like */
          var url = (text.match(/https?:\/\/[^\s]+/) || [''])[0];
          var low = text.toLowerCase();
          var cat = (n && n.cat) || (
            /youtube|youtu\.be|course|ccna|mcsa|udemy|كورس|مذاكر|درس|فيديو/.test(low) ? 'Study' :
            /linkedin|job|career|cv\b|وظيف|شغل|تقديم/.test(low) ? 'Career' :
            /amazon|shein|shop|buy|price|اشتري|سعر|طلب/.test(low) ? 'Buy' :
            /idea|فكرة|مشروع/.test(low) ? 'Ideas' : 'Later');
          addDraft(text, cat, url);
          changed = true;
        }
      });
      if (changed) { save(); renderAll(); toast('البطه جابت اللي سجلته من بره'); }
    }).catch(function () {});
  }
  function addTaskSilent(fields) {
    var t = stamp({
      id: uid('t'), title: fields.title, tag: fields.tag || 'General', date: fields.date || todayKey(),
      notes: '', done: false, doneDate: null, subs: [], prio: 'medium', est: 25,
      repeat: 'never', created: now(), link: fields.link || ''
    });
    store.tasks.push(t);
    /* auto-link (2026-12-21): a copied lesson title or video link
       that unambiguously names a course lesson links itself, so
       finishing the task finishes the lesson and vice versa */
    try { linkTaskToCourse(t); } catch (e) { }
    return t;
  }
  function addDraft(text, cat, link) {
    var d = stamp({
      id: uid('d'), name: text.slice(0, 80), note: text, cat: cat || 'Later',
      at: now(), src: null, link: link || '', pinned: false, archivedAt: null
    });
    store.drafts.unshift(d);
    return d;
  }
  function bulkMissed(action) {
    var missed = missedTasks();
    if (!missed.length) return 0;
    var today = todayKey(), tomorrow = addDays(today, 1);
    missed.forEach(function (t) {
      if (action === 'clear') {
        store.tasks = store.tasks.filter(function (x) { return x.id !== t.id; });
        tomb('del', t.id);
      } else {
        t.date = action === 'tomorrow' ? tomorrow : today;
        t.schedU = stampNow(); stamp(t);
      }
    });
    save(); renderAll();
    return missed.length;
  }
  function pullTomorrowTask() {
    var tomorrow = addDays(todayKey(), 1);
    var t = store.tasks.filter(function (x) {
      return !x.done && x.date === tomorrow;
    }).sort(taskOrder)[0];
    if (!t) return false;
    t.date = todayKey(); t.schedU = stampNow(); stamp(t);
    save(); renderAll();
    return true;
  }
  function addDailyNote(text) {
    var parts = text.split(/[:：-]/);
    var d = stamp({
      id: uid('n'), title: (parts[0] || text).trim().slice(0, 80),
      sub: '', body: text, status: 'learning', progress: 0, type: 'note',
      date: todayKey(), created: now(), src: 'capture',
      en: parts.length > 1 ? { term: parts[0].trim(), def: parts.slice(1).join(':').trim(), points: [], example: '' } : null,
      sr: { due: addDays(todayKey(), 1), interval: 1, ease: 2.5, reps: 0, lapses: 0, reviews: 0, last: '' }
    });
    store.items.daily.unshift(d);
    return d;
  }

  /* ════════════════ sync (same protocol as before) ════════════════ */
  var SYNC_COLS = [
    ['tasks', 'del'], ['sessions', 'sdel'], ['drafts', 'ddel'],
    ['apps', 'adel'], ['courses', 'cdel'], ['daily', 'dydel']
  ];
  var SYNC_SETTING_KEYS = ['dayStartHour', 'studyAt', 'eveningAt',
    'dayGoalMin', 'sessionMin', 'goalMin', 'shortBreakMin',
    'longBreakMin', 'draftCats', 'dayCloses', 'moodByDay'];
  function colOf(name) {
    if (name === 'tasks') return store.tasks;
    if (name === 'sessions') return store.sessions;
    if (name === 'drafts') return store.drafts;
    return store.items[name];
  }
  function syncDoc() {
    var d = { v: 1, kind: 'flow', at: now() };
    SYNC_COLS.forEach(function (pair) {
      d[pair[0]] = colOf(pair[0]);
      d[pair[1]] = store[pair[1]] || {};
    });
    d.settings = {}; d.setU = {};
    /* every user setting travels, each with its own stamp: goal /
       session / break lengths used to stay on the device that set
       them, so phone and laptop disagreed about his day */
    SYNC_SETTING_KEYS.forEach(function (k) {
      d.settings[k] = settings()[k];
      d.setU[k] = Number((store.setU || {})[k]) || 0;
    });
    d.courseAlias = store.courseAlias || {};
    d.serverBackups = store.serverBackups || [];
    d.dayStart6V1 = store.dayStart6V1 || 0;
    d.dailySetAt = store.dailySetAt || 0;
    d.socRotOff = store.socRotOff || 0;
    d.threeSrcMarked = store.threeSrcMarked || 0;
    d.freezes = freezesLeft(); d.frzAwarded = Number(store.frzAwarded) || 0;
    d.frzU = Number(store.frzU) || 0; d.frozen = store.frozen || [];
    d.frzRun = Number(store.frzRun) || 0; d.frzRunDay = store.frzRunDay || '';
    d.frzSettled = store.frzSettled || ''; d.frzLog = (store.frzLog || []).slice(-12);
    d.live = store.live || null; d.liveU = Number(store.liveU) || 0;
    d.break = store.break || null; d.breakU = Number(store.breakU) || 0;
    d.breakPinged = store.breakPinged || '';
    d.draftCatDel = store.draftCatDel || {};
    d.liveEnded = store.liveEnded || {};
    d.setDayU = store.setDayU || {};
    try { d.appGone = appGone(); } catch (_) { d.appGone = {}; }
    d.lastEnd = store.lastEnd || null;
    d.goalDay = store.goalDay || ''; d.goalAt = Number(store.goalAt) || 0;
    d.goalMins = Number(store.goalMins) || 0; d.goalBy = store.goalBy || '';
    d.distractions = store.distractions || [];
    d.qualityRatings = store.qualityRatings || [];
    d.phoneReports = store.phoneReports || [];
    d.weeklyReviews = store.weeklyReviews || {};
    d.achievements = store.achievements || { earned: {} };
    d.milestones = store.milestones || { seen: {} };
    /* Settings/theme/assistant learning ride the same Cloudflare
       doc — the Worker stores it opaquely, no worker change needed. */
    d.prefs = syncPrefsSnapshot();
    d.prefsU = Number(localStorage.getItem('wia.v3.prefsU')) || 0;
    try { d.prefsKeyU = JSON.parse(localStorage.getItem('wia.v3.prefsKeyU') || '{}') || {}; }
    catch (_) { d.prefsKeyU = {}; }
    return d;
  }
  function cloneJson(x) {
    return x == null ? x : JSON.parse(JSON.stringify(x));
  }
  function unionByKey(a, b, keyFn) {
    var seen = {}, out = [];
    (a || []).concat(b || []).forEach(function (x) {
      if (!x) return;
      var k = keyFn(x);
      if (seen[k]) return;
      seen[k] = 1; out.push(cloneJson(x));
    });
    return out;
  }
  function lessonStamp(i) {
    return Math.max(Number(i && i.u) || 0, Number(i && i.doneAt) || 0,
      Number(i && i.undoneAt) || 0);
  }
  function lessonVid(i) {
    var m = String((i && (i.url || i.link)) || '').match(/[?&]v=([\w-]+)/);
    return m ? m[1] : '';
  }
  function normLesson(i) {
    if (typeof i === 'string') return { title: i, done: false, notes: [] };
    return i && typeof i === 'object' ? i : { title: '', done: false, notes: [] };
  }
  function mergeLesson(a0, b0) {
    var a = normLesson(a0), b = normLesson(b0);
    var sa = lessonStamp(a), sb = lessonStamp(b);
    var newer = pickNewer(a, b, lessonStamp), older = newer === b ? a : b;
    var out = cloneJson(newer);
    /* A finished lesson stays finished. The only thing that may
       un-tick it is an explicit un-tick (undoneAt) newer than the
       tick itself — never a copy that merely carries a newer
       stamp from some other touch (a note, a playlist pull, an
       edit on the stale device). His Networks course showed
       0/42 on the laptop while the phone had the ticks
       (2026-12-21): the laptop copy was newer, so last-write-wins
       per lesson erased progress the phone had already saved. */
    var doneAt = Math.max(a.done ? Number(a.doneAt) || 0 : 0,
      b.done ? Number(b.doneAt) || 0 : 0);
    var undoneAt = Math.max(Number(a.undoneAt) || 0,
      Number(b.undoneAt) || 0);
    if ((a.done || b.done) && undoneAt <= doneAt) {
      out.done = true;
      out.doneAt = doneAt || null;
      delete out.undoneAt;
    } else if (undoneAt > doneAt) {
      out.done = false;
      out.doneAt = null;
      out.undoneAt = undoneAt;
    } else {
      out.done = false;
      out.doneAt = null;
      delete out.undoneAt;
    }
    out.posSec = Math.max(Number(a.posSec) || 0, Number(b.posSec) || 0);
    if (!out.posSec) delete out.posSec;
    /* explicit empty on the newer copy wins for editable fields:
       fillEmpty resurrecting a cleared link/sub was undoing his
       edit on every merge. Only identity fields fall back. */
    if (!out.taskId && older.taskId) out.taskId = older.taskId;
    if (!itemTitle(out) && itemTitle(older) && sa === sb)
      out.title = itemTitle(older);
    out.notes = unionByKey(a.notes, b.notes, function (n) {
      return n.id || ((n.at || '') + '|' + (n.text || ''));
    }).sort(function (x, y) { return (Number(x.at) || 0) - (Number(y.at) || 0); });
    var u = Math.max(sa, sb);
    if (u) out.u = u; else delete out.u;
    return out;
  }
  function mergeCourse(local, remote) {
    var lm = Math.max(Number(local.metaU) || 0, 0);
    var rm = Math.max(Number(remote.metaU) || 0, 0);
    /* meta compares by metaU alone: falling back to whole-course u
       let a lesson tick on a stale copy beat a rename. Equal metaU
       (incl. both legacy 0) -> deterministic content winner. */
    var metaNewer = pickNewer(local, remote, function (c) {
      return Number(c.metaU) || 0; });
    var metaOlder = metaNewer === remote ? local : remote;
    var out = cloneJson(metaNewer);
    if (lm === rm && !lm) {
      /* legacy copies with no meta stamp: an empty field is absence
         of data, not an explicit clear */
      ['title', 'link', 'sub', 'tag', 'status', 'type'].forEach(function (k) {
        if (!out[k] && metaOlder[k]) out[k] = metaOlder[k];
      });
    }
    out.progress = Math.max(Number(local.progress) || 0,
      Number(remote.progress) || 0);
    var ld = Number(local.dailyU) || 0, rd = Number(remote.dailyU) || 0;
    if (ld !== rd) out.dailyTrack = (rd > ld ? remote : local).dailyTrack;
    else if (ld && JSON.stringify(local.dailyTrack) !== JSON.stringify(remote.dailyTrack))
      out.dailyTrack = pickNewer(local, remote, function (c) {
        return Number(c.dailyU) || 0; }).dailyTrack;
    else if (out.dailyTrack == null
        && metaOlder.dailyTrack != null && !(ld || rd))
      out.dailyTrack = metaOlder.dailyTrack;
    out.dailyU = Math.max(ld, rd) || undefined;
    if (!out.dailyU) delete out.dailyU;
    /* lessons: union, merged one by one — never whole-course LWW */
    var itemDel = {};
    [local.itemDel, remote.itemDel].forEach(function (m) {
      Object.keys(m || {}).forEach(function (id) {
        itemDel[id] = Math.max(Number(itemDel[id]) || 0, Number(m[id]) || 0);
      });
    });
    var lo = Number(local.orderU) || 0, ro = Number(remote.orderU) || 0;
    var orderSrc = ro !== lo ? (ro > lo ? remote : local)
      : pickNewer(local, remote, function (c) { return Number(c.orderU) || 0; });
    var otherSrc = orderSrc === remote ? local : remote;
    var otherItems = (Array.isArray(otherSrc.items) ? otherSrc.items : [])
      .map(normLesson);
    var used = otherItems.map(function () { return false; });
    function takeMatch(item) {
      var ix = -1;
      if (item.id) ix = otherItems.findIndex(function (x, i) {
        return !used[i] && x.id === item.id; });
      var vid = lessonVid(item);
      if (ix < 0 && vid) ix = otherItems.findIndex(function (x, i) {
        return !used[i] && lessonVid(x) === vid; });
      /* no title matching: two distinct lessons can share a title
         ("Introduction"), and folding them lost one + its tick */
      if (ix < 0) return null;
      used[ix] = true; return otherItems[ix];
    }
    var items = [];
    (Array.isArray(orderSrc.items) ? orderSrc.items : []).forEach(function (raw) {
      var item = normLesson(raw);
      if (!itemTitle(item)) return;
      var match = takeMatch(item);
      items.push(match ? mergeLesson(item, match) : cloneJson(item));
    });
    otherItems.forEach(function (item, i) {
      if (!used[i] && itemTitle(item)) items.push(cloneJson(item));
    });
    /* the same lesson twice in one copy (pulled again under a new
       id while the ticked copy sat elsewhere) folds into one,
       keeping the tick */
    var folded = [], foldAt = {};
    items.forEach(function (item) {
      /* fold only on identity (id / video id), never on title */
      var k = item.id ? 'i:' + item.id
        : lessonVid(item) ? 'v:' + lessonVid(item) : '';
      if (!k || foldAt[k] === undefined) {
        if (k) foldAt[k] = folded.length;
        folded.push(item);
      } else folded[foldAt[k]] = mergeLesson(folded[foldAt[k]], item);
    });
    items = folded.filter(function (item) {
      var delAt = item.id ? Number(itemDel[item.id]) || 0 : 0;
      /* an explicit deletion (tombstone newer than the lesson's
         own last touch) is honoured even for a finished lesson —
         he deleted it on purpose. A stale tombstone older than
         the tick still cannot erase progress. */
      return !(delAt && delAt >= lessonStamp(item));
    });
    out.items = items;
    out.itemDel = itemDel;
    /* book pages: explicit newer stamp wins (so correcting the
       number down in Edit works); legacy copies keep the furthest
       page reached instead of a stale lower one */
    var lp = Number(local.pagesU) || 0, rp = Number(remote.pagesU) || 0;
    if (lp !== rp) out.pagesDone = (rp > lp ? remote : local).pagesDone || 0;
    else out.pagesDone = Math.max(Number(local.pagesDone) || 0,
      Number(remote.pagesDone) || 0);
    if (lp && rp) {
      /* pageLog entries are deltas: pages logged on the losing
         device that the winner never saw still count, or +10 on
         the phone and +5 on the laptop merge to only one of them */
      var winSrc = rp > lp ? remote : local;
      var loseSrc = rp > lp ? local : remote;
      var winKeys = {};
      (winSrc.pageLog || []).forEach(function (x) {
        winKeys[(x.at || '') + '|' + (x.pages || '')] = 1; });
      var extra = 0;
      (loseSrc.pageLog || []).forEach(function (x) {
        if (!winKeys[(x.at || '') + '|' + (x.pages || '')]
            && Number(x.pages) > 0) extra += Number(x.pages);
      });
      if (extra) out.pagesDone = Math.min(
        Number(out.pagesTotal) || 99999, (Number(out.pagesDone) || 0) + extra);
    }
    out.pagesU = Math.max(lp, rp) || undefined;
    if (!out.pagesU) delete out.pagesU;
    out.pageLog = unionByKey(local.pageLog, remote.pageLog, function (x) {
      return (x.at || '') + '|' + (x.pages || '');
    }).sort(function (x, y) { return (Number(x.at) || 0) - (Number(y.at) || 0); });
    out.companionNotes = unionByKey(local.companionNotes,
      remote.companionNotes, function (n) {
        return n.id || ((n.at || '') + '|' + (n.text || ''));
      });
    out.metaU = Math.max(lm, rm) || undefined;
    if (!out.metaU) delete out.metaU;
    out.orderU = Math.max(lo, ro) || undefined;
    if (!out.orderU) delete out.orderU;
    out.u = Math.max(Number(local.u) || 0, Number(remote.u) || 0,
      out.metaU || 0, out.pagesU || 0, out.orderU || 0,
      items.reduce(function (m, i) { return Math.max(m, lessonStamp(i)); }, 0));
    return out;
  }
  /* The same course added twice — once on the phone, once on the
     laptop, or pulled again as a new track — is two entities with
     two ids, so ticks saved on one copy never show on the other
     (his Networks course: done on the phone, 0/42 on the laptop,
     2026-12-21). Fold copies of the same playlist (or same title
     with the same lessons) into one, keeping every tick, and
     tombstone the folded id so the other device drops it too. */
  function courseListId(c) {
    var m = String((c && (c.link || c.sub)) || '').match(/[?&]list=([\w-]+)/);
    return m ? m[1] : '';
  }
  function resolveCourseId(id) {
    var alias = (store && store.courseAlias) || {}, seen = {}, cur = id;
    while (cur && alias[cur] && alias[cur] !== cur && !seen[cur]) {
      seen[cur] = 1; cur = alias[cur];
    }
    return cur;
  }
  /* one playlist = one course id, on every device, forever:
     random ids per add were how the same course became two */
  function courseIdForLink(link) {
    var m = String(link || '').match(/[?&]list=([\w-]+)/);
    if (!m) return '';
    var h1 = 5381, h2 = 52711;
    for (var i = 0; i < m[1].length; i++) {
      var ch = m[1].charCodeAt(i);
      h1 = (((h1 << 5) + h1 + ch) | 0);
      h2 = (((h2 << 5) + h2) ^ ch);
    }
    return 'c-pl-' + (h1 >>> 0).toString(36) + (h2 >>> 0).toString(36);
  }
  function sameCourse(a, b) {
    if (!a || !b || a.id === b.id) return false;
    if (a.type === 'book' || b.type === 'book') {
      return a.type === 'book' && b.type === 'book'
        && String(a.title || '').trim().toLowerCase()
           === String(b.title || '').trim().toLowerCase()
        && Number(a.pagesTotal) > 0
        && Number(a.pagesTotal) === Number(b.pagesTotal);
    }
    var la = courseListId(a), lb = courseListId(b);
    if (la && lb) return la === lb;
    var ta = String(a.title || '').trim().toLowerCase();
    var tb = String(b.title || '').trim().toLowerCase();
    if (!ta || ta !== tb) return false;
    var titles = function (c) {
      var set = {};
      (Array.isArray(c.items) ? c.items : []).forEach(function (i) {
        var t = itemTitle(i).toLowerCase(); if (t) set[t] = 1;
      });
      return set;
    };
    var sa = titles(a), sb = titles(b);
    var ka = Object.keys(sa), kb = Object.keys(sb);
    if (Math.min(ka.length, kb.length) < 3) return false;
    var shared = ka.filter(function (t) { return sb[t]; }).length;
    return shared >= Math.ceil(Math.min(ka.length, kb.length) * 0.8);
  }
  function dedupeCourses(base) {
    var list = base.items.courses, changed = false;
    for (var i = 0; i < list.length; i++) {
      for (var j = list.length - 1; j > i; j--) {
        if (!sameCourse(list[i], list[j])) continue;
        var keep = list[i], drop = list[j];
        var merged = mergeCourse(keep, drop);
        merged.id = keep.id;
        /* the copy he actually uses keeps its place and rotation */
        if (keep.dailyTrack == null && drop.dailyTrack != null)
          merged.dailyTrack = drop.dailyTrack;
        list[i] = merged;
        list.splice(j, 1);
        /* alias, not just a tombstone: a device still holding the
           dropped copy (or an old build that re-posts it with a
           newer stamp) must fold its ticks into the kept course
           instead of resurrecting an empty twin — his Networks
           course was 6/42 on the laptop and 0/42 on the phone
           after the fold (2026-12-21) */
        base.courseAlias = base.courseAlias || {};
        base.courseAlias[drop.id] = keep.id;
        Object.keys(base.courseAlias).forEach(function (k) {
          if (base.courseAlias[k] === drop.id) base.courseAlias[k] = keep.id;
        });
        base.cdel = base.cdel || {};
        base.cdel[drop.id] = Math.max(Number(base.cdel[drop.id]) || 0, now());
        (base.tasks || []).forEach(function (t) {
          if (t.trackCourseId !== drop.id) return;
          t.trackCourseId = keep.id;
          var oldItem = (drop.items || []).filter(function (x) {
            return x && x.id === t.trackItemId; })[0];
          var newItem = oldItem && (merged.items || []).filter(function (x) {
            return itemTitle(x) === itemTitle(oldItem)
              || (lessonVid(x) && lessonVid(x) === lessonVid(oldItem)); })[0];
          if (newItem) t.trackItemId = newItem.id;
        });
        changed = true;
      }
    }
    return changed;
  }
  /* Same logic as lessons, everywhere: a finished thing stays
     finished unless he explicitly un-finished it later, fields
     merge part by part, and an empty field on the newer copy
     never erases a filled one on the older. Whole-entity
     last-write-wins was the root of the course bug; tasks,
     drafts, applications, Daily notes and sessions had it too. */
  function stickyDone(out, a, b) {
    var doneAt = Math.max(a.done ? Number(a.doneAt) || 0 : 0,
      b.done ? Number(b.doneAt) || 0 : 0);
    var undoneAt = Math.max(Number(a.undoneAt) || 0,
      Number(b.undoneAt) || 0);
    if ((a.done || b.done) && undoneAt <= doneAt) {
      out.done = true;
      out.doneAt = doneAt || null;
      var src = (a.done && (Number(a.doneAt) || 0) === doneAt) ? a : b;
      if (src.doneDate) out.doneDate = src.doneDate;
      delete out.undoneAt;
    } else if (undoneAt > doneAt) {
      out.done = false; out.doneAt = null; out.doneDate = null;
      out.undoneAt = undoneAt;
    } else {
      out.done = false; out.doneAt = null; out.doneDate = null;
      delete out.undoneAt;
    }
    return out;
  }
  function fillEmpty(out, older, keys) {
    keys.forEach(function (k) {
      if ((out[k] === undefined || out[k] === null || out[k] === '')
          && older[k] !== undefined && older[k] !== null && older[k] !== '')
        out[k] = older[k];
    });
    return out;
  }
  function mergeTask(local, remote) {
    var newer = pickNewer(local, remote, function (x) { return Number(x.u) || 0; });
    var other = newer === remote ? local : remote;
    var out = cloneJson(newer);
    /* user-editable fields: explicit empty on the newer copy is
       his clear, not missing data — no fillEmpty resurrection.
       Identity links only fall back when absent entirely. */
    ['trackCourseId', 'trackItemId', 'src'].forEach(function (k) {
      if (out[k] === undefined && other[k] !== undefined) out[k] = other[k];
    });
    /* schedule (date/est/prio) has its own stamps: the rotation
       re-estimating on the laptop must not undo a postpone or a
       finish made on the phone, and vice versa */
    var ls = Math.max(Number(local.schedU) || 0, Number(local.rotU) || 0);
    var rs = Math.max(Number(remote.schedU) || 0, Number(remote.rotU) || 0);
    if (ls !== rs || (ls && (local.date !== remote.date
        || local.est !== remote.est || local.prio !== remote.prio))) {
      var schedSrc = ls !== rs ? (rs > ls ? remote : local)
        : pickNewer(local, remote, function (x) {
            return Math.max(Number(x.schedU) || 0, Number(x.rotU) || 0); });
      ['date', 'est', 'prio'].forEach(function (k) {
        if (schedSrc[k] !== undefined) out[k] = schedSrc[k];
      });
    }
    out.schedU = Math.max(Number(local.schedU) || 0, Number(remote.schedU) || 0) || undefined;
    out.rotU = Math.max(Number(local.rotU) || 0, Number(remote.rotU) || 0) || undefined;
    if (!out.schedU) delete out.schedU;
    if (!out.rotU) delete out.rotU;
    stickyDone(out, local, remote);
    out.postponeCount = Math.max(Number(local.postponeCount) || 0,
      Number(remote.postponeCount) || 0);
    if (!out.postponeCount) delete out.postponeCount;
    var rn = [local.repeatNextDate || '', remote.repeatNextDate || ''].sort();
    if (rn[1]) out.repeatNextDate = rn[1];
    if (local.smallStepAt || remote.smallStepAt)
      out.smallStepAt = Math.max(Number(local.smallStepAt) || 0,
        Number(remote.smallStepAt) || 0);
    if (local.bookAdvanced || remote.bookAdvanced)
      out.bookAdvanced = out.done ? 1 : 0;
    /* steps merge one by one, tick sticky like lessons */
    var otherSubs = Array.isArray(other.subs) ? other.subs : [];
    var used = otherSubs.map(function () { return false; });
    var subs = (Array.isArray(newer.subs) ? newer.subs : []).map(function (s) {
      var ix = otherSubs.findIndex(function (x, i) {
        return !used[i] && ((s.id && x.id === s.id) || x.title === s.title); });
      if (ix < 0) return cloneJson(s);
      used[ix] = true;
      var o = otherSubs[ix], su = Number(s.u) || 0, ou = Number(o.u) || 0;
      var res = cloneJson(pickNewer(s, o, function (x) { return Number(x.u) || 0; }));
      if (!res.title && (ou > su ? s : o).title) res.title = (ou > su ? s : o).title;
      stickyDone(res, s, o);
      if (Math.max(su, ou)) res.u = Math.max(su, ou);
      return res;
    });
    otherSubs.forEach(function (s, i) { if (!used[i]) subs.push(cloneJson(s)); });
    var subDel = {};
    [local.subDel, remote.subDel].forEach(function (m) {
      Object.keys(m || {}).forEach(function (id) {
        subDel[id] = Math.max(Number(subDel[id]) || 0, Number(m[id]) || 0);
      });
    });
    out.subs = subs.filter(function (s) {
      var delAt = s.id ? Number(subDel[s.id]) || 0 : 0;
      /* explicit step deletion honoured even when ticked */
      return !(delAt && delAt >= (Number(s.u) || 0));
    });
    out.subDel = subDel;
    out.u = Math.max(Number(local.u) || 0, Number(remote.u) || 0);
    return out;
  }
  function mergeDailyItem(local, remote) {
    var newer = pickNewer(local, remote, function (x) { return Number(x.u) || 0; });
    var out = cloneJson(newer);
    out.progress = Math.max(Number(local.progress) || 0,
      Number(remote.progress) || 0);
    var a = local.sr || {}, b = remote.sr || {};
    var au = Number(a.u) || 0, bu = Number(b.u) || 0;
    var srWin = au !== bu ? (bu > au ? b : a)
      : pickNewer(a, b, function (x) { return Number(x.u) || 0; });
    out.sr = cloneJson(srWin);
    /* concurrent grades on both devices: neither review is lost.
       Counts take the max (each device counted its own grade from
       the same base, so max = base+1, never a double count), a
       mistake on either side stays sticky until cleared by a
       strictly newer grade. */
    out.sr.reviews = Math.max(Number(a.reviews) || 0, Number(b.reviews) || 0);
    out.sr.lapses = Math.max(Number(a.lapses) || 0, Number(b.lapses) || 0);
    out.sr.reps = Math.max(Number(a.reps) || 0, Number(b.reps) || 0);
    var mistakeSrc = (a.mistake && b.mistake) ? srWin
      : a.mistake ? a : b.mistake ? b : null;
    if (mistakeSrc && !(srWin === (mistakeSrc === a ? b : a)
        && Math.max(au, bu) > Math.min(au, bu) && !srWin.mistake
        && srWin.last && mistakeSrc.mistakeAt
        && srWin.last > mistakeSrc.mistakeAt)) {
      out.sr.mistake = true;
      out.sr.mistakeStage = Math.min(
        Number(a.mistake ? a.mistakeStage : 99) || 0,
        Number(b.mistake ? b.mistakeStage : 99) || 0);
      if (out.sr.mistakeStage > 2) out.sr.mistakeStage = 0;
      out.sr.mistakeAt = [a.mistakeAt || '', b.mistakeAt || '']
        .filter(Boolean).sort().pop() || out.sr.mistakeAt;
      /* a mistake comes back soon, never at the winner's long interval */
      if (out.sr.interval > 7) out.sr.interval = 1;
    }
    out.sr.u = Math.max(au, bu) || undefined;
    if (!out.sr.u) delete out.sr.u;
    out.u = Math.max(Number(local.u) || 0, Number(remote.u) || 0);
    return out;
  }
  function mergeAppItem(local, remote) {
    /* his own edit of a tracker row beats the tracker copy itself,
       whatever the stamps say — the pull used to re-stamp rows
       "now" and overwrite the status he had just set */
    var base;
    if (local.localEdit && !remote.localEdit) base = local;
    else if (remote.localEdit && !local.localEdit) base = remote;
    else base = pickNewer(local, remote, function (x) { return Number(x.u) || 0; });
    var out = cloneJson(base);
    var ls = Number(local.statusU) || 0, rs = Number(remote.statusU) || 0;
    if (ls !== rs || (ls && (local.status !== remote.status
        || local.followUpDate !== remote.followUpDate))) {
      var stSrc = ls !== rs ? (rs > ls ? remote : local)
        : pickNewer(local, remote, function (x) { return Number(x.statusU) || 0; });
      if (stSrc.status) out.status = stSrc.status;
      /* explicit cleared follow-up wins; no resurrection */
      out.followUpDate = stSrc.followUpDate || '';
    }
    out.statusU = Math.max(ls, rs) || undefined;
    if (!out.statusU) delete out.statusU;
    if (local.localEdit || remote.localEdit) out.localEdit = true;
    out.log = unionByKey(local.log, remote.log, function (x) {
      return (x.at || '') + '|' + (x.text || '');
    }).sort(function (x, y) { return (Number(x.at) || 0) - (Number(y.at) || 0); });
    out.u = Math.max(Number(local.u) || 0, Number(remote.u) || 0);
    return out;
  }
  function mergeDraft(local, remote) {
    var newer = pickNewer(local, remote, function (x) { return Number(x.u) || 0; });
    var out = cloneJson(newer);
    var lp = Number(local.pinU) || 0, rp = Number(remote.pinU) || 0;
    if (lp !== rp || (lp && !!local.pinned !== !!remote.pinned)) out.pinned = !!pickNewer(local, remote, function (x) { return Number(x.pinU) || 0; }).pinned;
    out.pinU = Math.max(lp, rp) || undefined;
    if (!out.pinU) delete out.pinU;
    var lph = Number(local.photoU) || 0, rph = Number(remote.photoU) || 0;
    if (lph !== rph || (lph && (local.photo || '') !== (remote.photo || ''))) {
      var phSrc = lph !== rph ? (rph > lph ? remote : local) : pickNewer(local, remote, function (x) { return Number(x.photoU) || 0; });
      out.photo = phSrc.photo || ''; out.src = phSrc.src || null;
    }
    out.photoU = Math.max(lph, rph) || undefined;
    if (!out.photoU) delete out.photoU;
    var la = Number(local.archU) || 0, ra = Number(remote.archU) || 0;
    if (la !== ra || (la && (local.archivedAt || null) !== (remote.archivedAt || null))) out.archivedAt = pickNewer(local, remote, function (x) { return Number(x.archU) || 0; }).archivedAt || null;
    out.archU = Math.max(la, ra) || undefined;
    if (!out.archU) delete out.archU;
    out.u = Math.max(Number(local.u) || 0, Number(remote.u) || 0);
    return out;
  }
  function mergeSession(local, remote) {
    /* deterministic chunk row: the longer banked chunk wins whole
       (its wall interval travels with it); equal length -> hash
       winner. Mixing max-secs with min-start shifted attribution. */
    var ls = Number(local.secs) || 0, rs = Number(remote.secs) || 0;
    var win = ls !== rs ? (rs > ls ? remote : local)
      : pickNewer(local, remote, function (x) { return Number(x.u) || 0; });
    var out = cloneJson(win);
    if (local.manual || remote.manual) out.manual = true;
    out.u = Math.max(Number(local.u) || 0, Number(remote.u) || 0);
    return out;
  }
  function mergeEntity(name, cur, x) {
    if (name === 'courses') return mergeCourse(cur, x);
    if (name === 'tasks') return mergeTask(cur, x);
    if (name === 'daily') return mergeDailyItem(cur, x);
    if (name === 'apps') return mergeAppItem(cur, x);
    if (name === 'drafts') return mergeDraft(cur, x);
    if (name === 'sessions') return mergeSession(cur, x);
    return (Number(x.u) || 0) > (Number(cur.u) || 0) ? x : cur;
  }
  function mergeCol(name, local, remote, localDel, remoteDel) {
    var byId = {}, order = [];
    function put(x) {
      if (!x || typeof x !== 'object') return;
      if (name === 'courses' && x.id) {
        var resolved = resolveCourseId(x.id);
        if (resolved && resolved !== x.id) { x = cloneJson(x); x.id = resolved; }
      }
      if (!x.id) {
        /* an id-less row used to vanish on first merge; give it a
           stable id from its content so both devices agree */
        var seed = JSON.stringify([x.title || x.name || '', x.created || x.at || '']);
        var h = 5381;
        for (var i = 0; i < seed.length; i++) h = (((h << 5) + h + seed.charCodeAt(i)) | 0);
        x = cloneJson(x); x.id = 'x-' + (h >>> 0).toString(36);
      }
      if (!byId[x.id]) { byId[x.id] = x; order.push(x.id); return; }
      /* duplicate copies under the same id fold, keeping progress */
      byId[x.id] = mergeEntity(name, byId[x.id], x);
    }
    (local || []).forEach(put);
    (remote || []).forEach(put);
    var del = {};
    [localDel, remoteDel].forEach(function (m) {
      Object.keys(m || {}).forEach(function (id) {
        del[id] = Math.max(Number(del[id]) || 0, Number(m[id]) || 0);
      });
    });
    Object.keys(del).forEach(function (id) {
      /* A tracker row is never hidden by the shared delete list. That list
         still carries the marks the old app wrote on 8 and 16 December, and
         honouring them hid 191 of the 215 rows the tracker serves - every
         device, every load, with no way back. A row he deletes here is
         remembered in appGone instead, so his own deletes still stick. */
      if (name === 'apps' && String(id).indexOf('trk') === 0) return;
      if (byId[id] && (Number(del[id]) || 0) >= (Number(byId[id].u) || 0)) {
        delete byId[id];
      }
    });
    return { items: order.filter(function (id) { return byId[id]; })
      .map(function (id) { return byId[id]; }), del: del };
  }
  function syncMerge(remote) {
    if (!remote || typeof remote !== 'object') return;
    clampRemoteStamps(remote, 0);
    observeStamps(remote, 0);
    /* his explicit tracker deletes travel too (appGone only ever
       holds rows he deleted in this app, never the old bad marks) */
    if (remote.appGone) {
      var goneMerged = appGone();
      Object.keys(remote.appGone).forEach(function (id) {
        goneMerged[id] = Math.max(Number(goneMerged[id]) || 0,
          Number(remote.appGone[id]) || 0);
      });
      try { localStorage.setItem(APPGONE_KEY, JSON.stringify(goneMerged)); } catch (_) {}
    }
    /* dated server backups union by day, newest snapshot wins */
    var bkByDate = {};
    [].concat(store.serverBackups || [], remote.serverBackups || [])
      .forEach(function (b) {
        if (!b || !b.date) return;
        if (!bkByDate[b.date] || (Number(b.at) || 0) > (Number(bkByDate[b.date].at) || 0))
          bkByDate[b.date] = b;
      });
    store.serverBackups = Object.keys(bkByDate).sort()
      .map(function (d) { return bkByDate[d]; }).slice(-7);
    /* aliases first: they decide which course a copy folds into */
    store.courseAlias = store.courseAlias || {};
    Object.keys(remote.courseAlias || {}).forEach(function (k) {
      var v = remote.courseAlias[k];
      if (v && v !== k && !store.courseAlias[k]) store.courseAlias[k] = v;
    });
    SYNC_COLS.forEach(function (pair) {
      var merged = mergeCol(pair[0], colOf(pair[0]), remote[pair[0]], store[pair[1]], remote[pair[1]]);
      if (pair[0] === 'tasks') store.tasks = merged.items;
      else if (pair[0] === 'sessions') store.sessions = merged.items;
      else if (pair[0] === 'drafts') store.drafts = merged.items;
      else store.items[pair[0]] = merged.items;
      store[pair[1]] = merged.del;
      if (Array.isArray(remote[pair[0]])
          && !(Number(remote.ver) && Number(remote.ver) < lastRemoteVer)) {
        /* one list order on both devices, for every list: mergeCol
           keeps local order first, so phone and laptop each kept
           their own sequence forever and the lists never matched.
           Adopt the cloud order (the last device to post), with
           rows only this device has kept at the front. A doc older
           than the newest ver we have seen never reorders us —
           that was the order flip-flop between two live tabs. */
        var list = pair[0] === 'tasks' ? store.tasks
          : pair[0] === 'sessions' ? store.sessions
          : pair[0] === 'drafts' ? store.drafts : store.items[pair[0]];
        var byId = {}, seen = {};
        list.forEach(function (c) { byId[c.id] = c; });
        var ordered = list.filter(function (c) {
          return !remote[pair[0]].some(function (r) { return r && r.id === c.id; });
        });
        ordered.forEach(function (c) { seen[c.id] = 1; });
        remote[pair[0]].forEach(function (r) {
          if (r && byId[r.id] && !seen[r.id]) { ordered.push(byId[r.id]); seen[r.id] = 1; }
        });
        if (pair[0] === 'tasks') store.tasks = ordered;
        else if (pair[0] === 'sessions') store.sessions = ordered;
        else if (pair[0] === 'drafts') store.drafts = ordered;
        else store.items[pair[0]] = ordered;
      }
    });
    var goneNow = appGone();
    store.items.apps = store.items.apps.filter(function (a) {
      return !goneNow[a.id];
    });
    SYNC_SETTING_KEYS.forEach(function (k) {
      var ru = Number(((remote.setU || {})[k])) || 0;
      var lu = Number(((store.setU || {})[k])) || 0;
      if (!remote.settings || remote.settings[k] === undefined) return;
      if (k === 'dayCloses' || k === 'moodByDay') {
        /* per-day maps merge day by day, each day by its own stamp:
           whole-map stamps let a stale copy of Monday overwrite
           Monday closed on the other device just because Tuesday
           was edited later, and a deleted day always came back */
        var localMap = settings()[k] || {}, remoteMap = remote.settings[k] || {};
        store.setDayU = store.setDayU || {};
        var localDayU = (store.setDayU[k] = store.setDayU[k] || {});
        var remoteDayU = ((remote.setDayU || {})[k]) || {};
        var mergedMap = {};
        var days = {};
        [localMap, remoteMap, localDayU, remoteDayU].forEach(function (m) {
          Object.keys(m).forEach(function (day) { days[day] = 1; });
        });
        Object.keys(days).forEach(function (day) {
          var ls = Number(localDayU[day]) || (localMap[day] !== undefined ? lu : 0);
          var rs = Number(remoteDayU[day]) || (remoteMap[day] !== undefined ? ru : 0);
          var winMap = rs !== ls ? (rs > ls ? remoteMap : localMap)
            : (contentHash(remoteMap[day]) > contentHash(localMap[day])
              ? remoteMap : localMap);
          if (winMap[day] !== undefined) mergedMap[day] = winMap[day];
          localDayU[day] = Math.max(ls, rs);
        });
        settings()[k] = mergedMap;
        store.setU = store.setU || {}; store.setU[k] = Math.max(lu, ru);
      } else if (k === 'draftCats') {
        /* categories are deletable: a tombstone stamped after the
           category list stamp removes it on both devices; re-adding
           stamps draftCats newer than the tombstone and revives it */
        store.draftCatDel = store.draftCatDel || {};
        Object.keys(remote.draftCatDel || {}).forEach(function (c) {
          store.draftCatDel[c] = Math.max(Number(store.draftCatDel[c]) || 0,
            Number(remote.draftCatDel[c]) || 0);
        });
        var cats = (settings()[k] || []).slice();
        (remote.settings[k] || []).forEach(function (c) {
          if (cats.indexOf(c) < 0) cats.push(c);
        });
        var catStamp = Math.max(lu, ru);
        settings()[k] = cats.filter(function (c) {
          return !(Number(store.draftCatDel[c]) > catStamp);
        });
        store.setU = store.setU || {}; store.setU[k] = catStamp;
      } else if (ru > lu || (ru === lu && ru
          && JSON.stringify(remote.settings[k]) !== JSON.stringify(settings()[k])
          && contentHash(remote.settings[k]) > contentHash(settings()[k]))) {
        /* equal-stamp divergence: deterministic hash winner, same
           on both devices — never propagate the stamp onto the
           losing content */
        settings()[k] = remote.settings[k];
        store.setU = store.setU || {}; store.setU[k] = Math.max(lu, ru);
      }
    });
    if (remote.dayStart6V1) store.dayStart6V1 = remote.dayStart6V1;
    if (remote.dailySetAt) store.dailySetAt =
      Math.max(Number(store.dailySetAt) || 0, Number(remote.dailySetAt) || 0);
    if (remote.socRotOff) store.socRotOff = remote.socRotOff;
    if (remote.threeSrcMarked) store.threeSrcMarked = remote.threeSrcMarked;
    /* freezes merge as union/max: whole-block LWW by a stamp
       nothing writes meant one device's frozen days were erased
       by the other's next post */
    store.frozen = Array.from(new Set([].concat(store.frozen || [],
      remote.frozen || []))).sort();
    /* the freeze bank is LWW by frzU: max() resurrected a freeze
       already spent on the other device */
    if ((Number(remote.frzU) || 0) > (Number(store.frzU) || 0)) {
      store.freezes = Number(remote.freezes) || 0;
      store.frzAwarded = Number(remote.frzAwarded) || 0;
      store.frzRun = Number(remote.frzRun) || 0;
      store.frzRunDay = remote.frzRunDay || '';
      store.frzSettled = remote.frzSettled || '';
    } else {
      store.frzAwarded = Math.max(Number(store.frzAwarded) || 0,
        Number(remote.frzAwarded) || 0);
    }
    store.frzU = Math.max(Number(store.frzU) || 0, Number(remote.frzU) || 0);
    store.frzLog = unionByKey(store.frzLog, remote.frzLog, function (x) {
      return (x.at || x.date || '') + '|' + (x.text || x.day || '');
    }).slice(-24);
    store.liveEnded = store.liveEnded || {};
    Object.keys(remote.liveEnded || {}).forEach(function (id) {
      store.liveEnded[id] = Math.max(Number(store.liveEnded[id]) || 0,
        Number(remote.liveEnded[id]) || 0);
    });
    /* prune ended ids older than a week */
    Object.keys(store.liveEnded).forEach(function (id) {
      if (store.liveEnded[id] < now() - 7 * 864e5) delete store.liveEnded[id];
    });
    var localLive = store.live, remoteLive = remote.live || null;
    if (localLive && store.liveEnded[localLive.id]) localLive = null;
    if (remoteLive && store.liveEnded[remoteLive.id]) remoteLive = null;
    if (localLive && remoteLive && localLive.id === remoteLive.id) {
      /* same session touched on both: newer state wins the timer,
         but banked segments / finished tasks union, never vanish */
      var liveNewer = (Number(remote.liveU) || 0) > (Number(store.liveU) || 0)
        ? remoteLive : localLive;
      var liveOlder = liveNewer === remoteLive ? localLive : remoteLive;
      var mergedLive = cloneJson(liveNewer);
      mergedLive.segments = unionByKey(liveOlder.segments, liveNewer.segments,
        function (g) { return (g.taskId || '') + '|' + g.from + '|' + g.to; });
      mergedLive.runs = unionByKey(liveOlder.runs, liveNewer.runs,
        function (r) { return (r.from || '') + '|' + (r.to || ''); });
      syncRuns(mergedLive);
      mergedLive.doneTaskIds = Array.from(new Set([]
        .concat(liveOlder.doneTaskIds || [], liveNewer.doneTaskIds || [])));
      /* the newer state's length wins: max() resurrected a length
         he had deliberately shrunk (−5 on the bubble, a shorter
         duration on the laptop) whenever the stale copy merged */
      mergedLive.totalMs = Number(liveNewer.totalMs)
        || Number(liveOlder.totalMs) || 0;
      store.live = mergedLive;
      store.liveU = Math.max(Number(store.liveU) || 0, Number(remote.liveU) || 0);
    } else if (localLive && remoteLive) {
      /* started on both devices: the earlier session is the real
         one; bank the other's elapsed as its own session row with
         a deterministic id instead of dropping it. Exception: a
         session that already ran past its planned end while its
         device was closed is finished, not "earlier" — it must
         not beat (and bank-and-drop) a newer session the other
         device started after it expired. */
      var liveExpired = function (l) {
        return !l.paused && Number(l.totalMs) > 0
          && now() - (Number(l.startedAt) || 0) - (Number(l.pausedAccum) || 0)
            >= Number(l.totalMs);
      };
      /* a forgotten paused session (>2h paused, or paused since a
         previous calendar day) loses to a newer running session —
         it is banked below, not resurrected over his real work */
      var stalePaused = function (l) {
        if (!l.paused || !l.pausedAt) return false;
        return now() - Number(l.pausedAt) > 2 * 3600000
          || dayKeyOf(new Date(Number(l.pausedAt))) < calendarTodayKey();
      };
      var keepLive;
      if (stalePaused(localLive) && !remoteLive.paused
          && (Number(remoteLive.startedAt) || 0) > (Number(localLive.pausedAt) || 0))
        keepLive = remoteLive;
      else if (stalePaused(remoteLive) && !localLive.paused
          && (Number(localLive.startedAt) || 0) > (Number(remoteLive.pausedAt) || 0))
        keepLive = localLive;
      else if (liveExpired(localLive) !== liveExpired(remoteLive))
        keepLive = liveExpired(localLive) ? remoteLive : localLive;
      else
        keepLive = (Number(localLive.startedAt) || 0)
          <= (Number(remoteLive.startedAt) || 0) ? localLive : remoteLive;
      var dropLive = keepLive === localLive ? remoteLive : localLive;
      var dropSecs = Math.max(0, Math.floor(((dropLive.paused
        ? dropLive.pausedAt : now()) - dropLive.startedAt
        - (dropLive.pausedAccum || 0)) / 1000));
      /* never bank more than the session was planned for: a stale
         copy discovered hours later is not hours of study */
      if (Number(dropLive.totalMs) > 0)
        dropSecs = Math.min(dropSecs, Math.round(Number(dropLive.totalMs) / 1000));
      if (dropSecs >= 20 && !store.sessions.some(function (x) {
        return x.id === 's-' + dropLive.id;
      })) {
        /* bank through commitSession: same 20s threshold, wall-run
           attribution and deterministic chunk rows as a real end */
        commitSession(cloneJson(dropLive), dropSecs);
      }
      store.liveEnded[dropLive.id] = stampNow();
      store.live = keepLive;
      store.liveU = Math.max(Number(store.liveU) || 0,
        Number(remote.liveU) || 0) + 1;
    } else if (!remoteLive && localLive && !store.liveEnded[localLive.id]
        && (Number(remote.liveU) || 0) > (Number(store.liveU) || 0)) {
      /* remote says "no session" with a newer stamp, but this
         session was never marked ended: it started after the
         other device ended an older one (or that device's clock
         runs ahead). Adopting null silently deleted it and its
         elapsed time; keep it and stamp past the remote so it
         posts back. A genuinely ended session carries its id in
         liveEnded and is nulled above, never reaching here. */
      store.live = localLive;
      store.liveU = Math.max(Number(store.liveU) || 0,
        Number(remote.liveU) || 0) + 1;
    } else if ((Number(remote.liveU) || 0) > (Number(store.liveU) || 0)
        || (remoteLive && !localLive)
        || (!remoteLive && localLive && store.liveEnded[localLive.id])) {
      store.live = remoteLive;
      store.liveU = Math.max(Number(store.liveU) || 0, Number(remote.liveU) || 0);
    } else {
      store.live = localLive;
    }
    /* synced break: LWW by breakU, hash tie-break; a live session
       that started after the break began clears it everywhere */
    var rBreakU = Number(remote.breakU) || 0, lBreakU = Number(store.breakU) || 0;
    if (rBreakU > lBreakU || (rBreakU === lBreakU && rBreakU
        && contentHash(remote.break || null) > contentHash(store.break || null))) {
      store.break = remote.break || null;
      store.breakU = rBreakU;
    }
    if (remote.breakPinged && remote.breakPinged !== store.breakPinged
        && store.break && store.break.id === remote.breakPinged) {
      /* the other device already pinged for this break */
      store.breakPinged = remote.breakPinged;
      store.break = null;
    } else if (remote.breakPinged && !store.breakPinged) {
      store.breakPinged = remote.breakPinged;
    }
    if (store.break && store.live
        && (Number(store.live.startedAt) || 0) >= (Number(store.break.startedAt) || 0))
      store.break = null;
    /* lastEnd rides sync too: a session ended on the laptop must
       arm the phone's come-back ping (and vice versa), not vanish */
    if (remote.lastEnd && remote.lastEnd.at &&
        (!store.lastEnd || remote.lastEnd.at > (store.lastEnd.at || 0))) {
      store.lastEnd = remote.lastEnd;
    }
    if ((Number(remote.goalAt) || 0) > (Number(store.goalAt) || 0)) {
      store.goalDay = remote.goalDay; store.goalAt = remote.goalAt;
      store.goalMins = remote.goalMins; store.goalBy = remote.goalBy;
    }
    ['distractions', 'qualityRatings'].forEach(function (k) {
      store[k] = unionByKey(store[k], remote[k], function (x) {
        return (x.at || '') + '|' + (x.taskId || x.title || '')
          + '|' + (x.rating || x.secs || '');
      }).slice(-400);
    });
    /* one phone report per day, the newest reading wins — union
       by timestamp stacked a stale copy of today every sync */
    var reportByDate = {};
    [].concat(store.phoneReports || [], remote.phoneReports || [])
      .forEach(function (x) {
        if (!x || !x.date) return;
        var cur = reportByDate[x.date];
        if (!cur || (Number(x.at) || 0) >= (Number(cur.at) || 0))
          reportByDate[x.date] = x;
      });
    store.phoneReports = Object.keys(reportByDate).sort()
      .map(function (d) { return reportByDate[d]; }).slice(-90);
    /* weekly reviews: later stamp wins per week, not always local */
    store.weeklyReviews = store.weeklyReviews || {};
    Object.keys(remote.weeklyReviews || {}).forEach(function (wk) {
      var lv = store.weeklyReviews[wk], rv = remote.weeklyReviews[wk];
      var lt = Number(lv && (lv.at || lv.updatedAt)) || 0;
      var rt = Number(rv && (rv.at || rv.updatedAt)) || 0;
      if (lv === undefined || rt > lt
          || (!lt && !rt && JSON.stringify(rv).length > JSON.stringify(lv).length))
        store.weeklyReviews[wk] = rv;
    });
    /* Achievements/milestones were uploaded but never merged back —
       union them so a level earned on either device is kept. */
    var rEarned = (remote.achievements && remote.achievements.earned) || {};
    store.achievements = store.achievements || { earned: {} };
    store.achievements.earned = store.achievements.earned || {};
    Object.keys(rEarned).forEach(function (k) {
      var local = store.achievements.earned[k], remoteV = rEarned[k];
      if (local === undefined
          || (typeof local === 'number' && typeof remoteV === 'number' && remoteV > local)) {
        store.achievements.earned[k] = remoteV;
      }
    });
    var rSeen = (remote.milestones && remote.milestones.seen) || {};
    store.milestones = store.milestones || { seen: {} };
    store.milestones.seen = Object.assign({}, rSeen, store.milestones.seen || {});
    /* Synced prefs merge per key (theme, toggles, shield,
       assistant learning): a newer theme on one device must not
       roll back a newer shield choice from the other. Legacy
       docs without per-key stamps fall back to the whole-doc
       timestamp. */
    var remotePrefsU = Number(remote.prefsU) || 0;
    var localPrefsU = Number(localStorage.getItem('wia.v3.prefsU')) || 0;
    if (remote.prefs) {
      var localKeyU = {};
      try { localKeyU = JSON.parse(localStorage.getItem('wia.v3.prefsKeyU') || '{}') || {}; }
      catch (_) {}
      var remoteKeyU = remote.prefsKeyU || {};
      var prefsChanged = false;
      Object.keys(remote.prefs).forEach(function (k) {
        if (SYNC_PREF_KEYS.indexOf(k) < 0 && k.indexOf('toggle:') !== 0) return;
        var rk = Number(remoteKeyU[k]) || 0, lk = Number(localKeyU[k]) || 0;
        var rv = remote.prefs[k], lv = prefs[k];
        /* compound values merge part by part, or learning /
           rejecting / toggling on both devices loses one side */
        if (k === 'assistRejects' && rv && lv) {
          var mergedR = Object.assign({}, lv);
          Object.keys(rv).forEach(function (key) {
            mergedR[key] = Math.max(Number(mergedR[key]) || 0, Number(rv[key]) || 0);
          });
          if (JSON.stringify(mergedR) !== JSON.stringify(lv)) {
            prefs[k] = mergedR; prefsChanged = true;
          }
          localKeyU[k] = Math.max(lk, rk);
          return;
        }
        if (k === 'assistDay' && rv && lv) {
          var mergedD = Object.assign({}, lv);
          Object.keys(rv).forEach(function (day) {
            var a = mergedD[day], b = rv[day];
            if (!a) { mergedD[day] = b; return; }
            var m = Object.assign({}, a, b);
            m.closed = !!(a.closed || b.closed);
            m.learned = !!(a.learned || b.learned);
            if (a.closed && a.ratio != null) m.ratio = a.ratio;
            mergedD[day] = m;
          });
          if (JSON.stringify(mergedD) !== JSON.stringify(lv)) {
            prefs[k] = mergedD; prefsChanged = true;
          }
          localKeyU[k] = Math.max(lk, rk);
          return;
        }
        if (k === 'assistLearn' && rv && lv && rv.v === 2 && lv.v === 2) {
          var mergedL = cloneJson(lv);
          ['day', 'session'].forEach(function (kind) {
            if ((Number((rv[kind] || {}).n) || 0) > (Number((lv[kind] || {}).n) || 0))
              mergedL[kind] = cloneJson(rv[kind]);
          });
          mergedL.ctx = mergedL.ctx || {};
          Object.keys(rv.ctx || {}).forEach(function (ck) {
            if ((Number((rv.ctx[ck] || {}).n) || 0)
                > (Number((mergedL.ctx[ck] || {}).n) || 0))
              mergedL.ctx[ck] = cloneJson(rv.ctx[ck]);
          });
          mergedL.at = Math.max(Number(lv.at) || 0, Number(rv.at) || 0);
          if (JSON.stringify(mergedL) !== JSON.stringify(lv)) {
            prefs[k] = mergedL; prefsChanged = true;
          }
          localKeyU[k] = Math.max(lk, rk);
          return;
        }
        if (k === 'shieldApps' && rv && lv) {
          var rU = (remote.prefs.shieldAppsU) || {};
          var lU = prefs.shieldAppsU || {};
          var mergedS = Object.assign({}, lv);
          Object.keys(rv).forEach(function (app) {
            if ((Number(rU[app]) || 0) > (Number(lU[app]) || 0)
                || mergedS[app] === undefined)
              mergedS[app] = rv[app];
          });
          if (JSON.stringify(mergedS) !== JSON.stringify(lv)) {
            prefs[k] = mergedS; prefsChanged = true;
          }
          localKeyU[k] = Math.max(lk, rk);
          return;
        }
        if (k === 'shieldAppsU' && rv) {
          var mergedU = Object.assign({}, lv || {});
          Object.keys(rv).forEach(function (app) {
            mergedU[app] = Math.max(Number(mergedU[app]) || 0, Number(rv[app]) || 0);
          });
          if (JSON.stringify(mergedU) !== JSON.stringify(lv || {})) {
            prefs[k] = mergedU; prefsChanged = true;
          }
          localKeyU[k] = Math.max(lk, rk);
          return;
        }
        if (k === 'tomorrowPlan' && rv && lv
            && (Number(rv.at) || 0) <= (Number(lv.at) || 0)) return;
        if (rk > lk || (rk === lk && rk
            && JSON.stringify(rv) !== JSON.stringify(lv)
            && contentHash(rv) > contentHash(lv))
            || (!rk && !lk && remotePrefsU > localPrefsU)) {
          if (rv === null) {
            if (prefs[k] !== undefined) { delete prefs[k]; prefsChanged = true; }
          } else if (JSON.stringify(prefs[k]) !== JSON.stringify(rv)) {
            prefs[k] = rv; prefsChanged = true;
          }
          if (rk) localKeyU[k] = rk;
        }
      });
      /* merged per-key stamps always persist, even when no value
         changed: dropping them meant the next post re-sent stale
         stamps and the other device's newer value lost */
      try {
        localStorage.setItem('wia.v3.prefsKeyU', JSON.stringify(localKeyU));
      } catch (_) {}
      if (prefsChanged) {
        try {
          localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
          localStorage.setItem('wia.v3.prefsU',
            String(Math.max(localPrefsU, remotePrefsU)));
        } catch (_) {}
        lastSyncPrefsJson = JSON.stringify(syncPrefsSnapshot());
        applyShieldPrefs();
        if (prefs.pvTheme && prefs.pvTheme !== document.documentElement.dataset.theme) {
          var sw = $('#themeSwatches .swatch[data-theme="' + prefs.pvTheme + '"]');
          if (sw) sw.click();
        }
      }
    }
    store = normalize(store);
    reconcileTaskCourseLinks();
    storeRev++;
  }
  /* Transport: the sync Worker only sends CORS headers for the web
     origin (yousefmuhammad7.github.io), so a plain fetch from the
     Capacitor WebView (origin https://localhost) is blocked by the
     browser and sync silently never worked in the APK. In the app,
     route through the native SyncHttp plugin (no CORS); on the web,
     plain fetch. Key goes in the x-wia-key header and the query. */
  function syncRequest(path, method, body, key) {
    var url = SYNC_API + path;
    var native = capPlugin('SyncHttp');
    if (native && native.request) {
      /* native requests get the same hard timeout as fetch: a hung
         SyncHttp call wedged syncing=true forever */
      var nativeReq = Promise.race([
        native.request({ url: url, method: method || 'GET', body: body || '', key: key || '' }),
        new Promise(function (_, rej) {
          setTimeout(function () { rej(new Error('sync timeout')); }, 15000);
        })
      ]);
      return nativeReq
        .then(function (r) {
          var data = null;
          try { data = r && r.body ? JSON.parse(r.body) : null; } catch (_) {}
          var status = (r && r.status) || 0;
          return { ok: status >= 200 && status < 300, status: status, data: data };
        });
    }
    var headers = {};
    if (key) headers['x-wia-key'] = key;
    if (body) headers['content-type'] = 'application/json';
    /* a hung request used to wedge syncing=true forever: every
       later sync queued behind a promise that never settled */
    var ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = ctl ? setTimeout(function () { ctl.abort(); }, 15000) : 0;
    return fetch(url, { method: method || 'GET', headers: headers,
        body: body || undefined, signal: ctl ? ctl.signal : undefined })
      .then(function (r) { clearTimeout(timer); return r; },
        function (e) { clearTimeout(timer); throw e; })
      .then(function (r) {
        return r.json().catch(function () { return null; })
          .then(function (data) { return { ok: r.ok, status: r.status, data: data }; });
      });
  }
  function syncMeta(err) {
    try { localStorage.setItem('wia.v3.flowsync', JSON.stringify({ at: now(), err: err || '' })); } catch (_) {}
  }
  var syncing = false, syncAgain = false, syncAgainFull = false, syncStartedAt = 0;
  var syncGen = 0;
  function docSig(doc) {
    if (!doc) return '';
    var copy = {};
    Object.keys(doc).forEach(function (k) { if (k !== 'at') copy[k] = doc[k]; });
    var s = JSON.stringify(copy), h1 = 5381, h2 = 52711;
    for (var i = 0; i < s.length; i++) {
      var ch = s.charCodeAt(i);
      h1 = ((h1 << 5) + h1 + ch) | 0;
      h2 = ((h2 << 5) + h2) ^ ch;
    }
    return s.length + ':' + h1 + ':' + h2;
  }
  /* dated backup riding the server doc: one snapshot per logical
     day, last 7 kept, core data only (draft photo bytes stay in
     the live doc, not duplicated into every snapshot) */
  function coreSnapshot() {
    var d = syncDoc();
    delete d.serverBackups; delete d.prefs; delete d.prefsU; delete d.prefsKeyU;
    d.drafts = (d.drafts || []).map(function (x) {
      var c = cloneJson(x);
      if (c.photo) { c.hasPhoto = true; c.photo = ''; }
      return c;
    });
    return d;
  }
  function ensureServerBackup() {
    var today = todayKey();
    store.serverBackups = store.serverBackups || [];
    if (store.serverBackups.some(function (b) { return b.date === today; })) return false;
    if (!store.tasks.length && !courses().length && !store.sessions.length) return false;
    store.serverBackups.push({ date: today, at: now(), doc: coreSnapshot() });
    store.serverBackups = store.serverBackups.slice(-7);
    return true;
  }
  function restoreServerBackup(date) {
    var b = (store.serverBackups || []).filter(function (x) { return x.date === date; })[0];
    if (!b || !b.doc) { toast('الباك أب دا مش موجود'); return; }
    syncMerge(cloneJson(b.doc));
    guard('rotationRestore', ensureRotation);
    save(); renderAll();
    toast('رجعنا بيانات ' + date + ' ودمجناها مع الحالي');
  }
  function openServerBackupsSheet() {
    var list = (store.serverBackups || []).slice().reverse();
    var body = makeSheet('serverbackups', 'Server backups',
      'نسخة بتاريخ كل يوم على السيرفر — آخر ٧ أيام.');
    body.innerHTML = list.length ? list.map(function (b) {
      var n = ((b.doc && b.doc.courses) || []).length;
      var t = ((b.doc && b.doc.tasks) || []).length;
      return '<div class="row"><span class="grow"><h4>' + esc(b.date) + '</h4><p>' +
        n + ' courses · ' + t + ' tasks</p></span>' +
        '<button type="button" class="mini" data-restore-backup="' + esc(b.date) + '">Restore</button></div>';
    }).join('') : '<p class="small-note">لسه مفيش باك أب على السيرفر — أول نسخة هتتاخد مع أول مزامنة النهاردة.</p>';
    body.querySelectorAll('[data-restore-backup]').forEach(function (btn) {
      btn.onclick = function () { restoreServerBackup(btn.dataset.restoreBackup); closeSheets(); };
    });
    if (window.__openSheet) window.__openSheet('serverbackups');
  }
  function deviceId() {
    var id = '';
    try { id = localStorage.getItem('wia.v3.deviceId') || ''; } catch (_) {}
    if (!id) {
      id = 'dev-' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
      try { localStorage.setItem('wia.v3.deviceId', id); } catch (_) {}
    }
    return id;
  }
  /* delta patch: only what changed since the server doc we just
     merged. A stale device therefore cannot even send the fields
     it did not touch — the server merges the patch into its doc
     (same sticky/per-part rules) inside a Durable Object, so two
     devices posting at once are serialised, never clobbering. */
  function diffPatch(local, base) {
    base = base || {};
    var patch = { patch: 1, baseVer: Number(base.ver) || 0, dev: deviceId(),
      cols: {}, dels: {}, order: {}, set: {} };
    var colNames = {};
    SYNC_COLS.forEach(function (pair) {
      colNames[pair[0]] = 1; colNames[pair[1]] = 1;
      var baseById = {};
      (base[pair[0]] || []).forEach(function (x) { if (x && x.id) baseById[x.id] = x; });
      var changed = (local[pair[0]] || []).filter(function (x) {
        return x && x.id && JSON.stringify(x) !== JSON.stringify(baseById[x.id]);
      });
      if (changed.length) patch.cols[pair[0]] = changed;
      var localOrder = (local[pair[0]] || []).map(function (x) { return x && x.id; }).join('|');
      var baseOrder = (base[pair[0]] || []).map(function (x) { return x && x.id; }).join('|');
      if (localOrder !== baseOrder)
        patch.order[pair[0]] = (local[pair[0]] || []).map(function (x) { return x && x.id; }).filter(Boolean);
      var delChanged = {};
      Object.keys(local[pair[1]] || {}).forEach(function (id) {
        if ((local[pair[1]][id] || 0) !== ((base[pair[1]] || {})[id] || 0))
          delChanged[id] = local[pair[1]][id];
      });
      if (Object.keys(delChanged).length) patch.dels[pair[1]] = delChanged;
    });
    Object.keys(local).forEach(function (k) {
      if (colNames[k] || k === 'at' || k === 'ver') return;
      if (JSON.stringify(local[k]) !== JSON.stringify(base[k])) patch.set[k] = local[k];
    });
    patch.empty = !Object.keys(patch.cols).length && !Object.keys(patch.dels).length
      && !Object.keys(patch.order).length && !Object.keys(patch.set).length;
    return patch;
  }
  /* instant push: the server broadcasts every accepted change over
     a WebSocket; the other device pulls at once instead of waiting
     for the poll (the poll stays as a fallback for a dead socket) */
  var syncSocket = null, syncSocketKey = '', syncSocketTimer = 0;
  var syncSocketBackoff = 5000;
  function socketHealthy() {
    return !!(syncSocket && syncSocket.readyState === 1);
  }
  function connectSyncSocket() {
    var key = '';
    try { key = localStorage.getItem('wia.v3.flowkey') || ''; } catch (_) {}
    if (!key || typeof WebSocket === 'undefined') return;
    if (syncSocket && syncSocketKey === key
        && (syncSocket.readyState === 0 || syncSocket.readyState === 1)) return;
    if (syncSocket && syncSocketKey !== key) {
      /* key changed: the old socket is subscribed to the old doc */
      var oldWs = syncSocket;
      syncSocket = null;
      try { oldWs.onclose = null; oldWs.close(); } catch (_) {}
    }
    syncSocketKey = key;
    try {
      var ws = new WebSocket(SYNC_API.replace(/^http/, 'ws')
        + '/sync/ws?k=' + encodeURIComponent(key)
        + '&dev=' + encodeURIComponent(deviceId()));
      syncSocket = ws;
      ws.onmessage = function (e) {
        var m = null;
        try { m = JSON.parse(e.data); } catch (_) {}
        if (m && m.type === 'sync')
          guard('syncWs', function () { syncNow({ liveCheck: true }); });
      };
      ws.onopen = function () { syncSocketBackoff = 5000; };
      ws.onclose = function () {
        if (syncSocket === ws) syncSocket = null;
        clearTimeout(syncSocketTimer);
        /* reconnect with backoff + jitter: a dead server must not
           get a reconnect storm from every open tab */
        var delay = syncSocketBackoff
          + Math.floor(Math.random() * 2000);
        syncSocketBackoff = Math.min(120000, syncSocketBackoff * 2);
        syncSocketTimer = setTimeout(function () {
          guard('syncWsReconnect', connectSyncSocket);
        }, delay);
      };
      ws.onerror = function () { try { ws.close(); } catch (_) {} };
      var ping = setInterval(function () {
        if (ws.readyState !== 1) { clearInterval(ping); return; }
        if (document.hidden) return; /* no pinging from the background */
        try { ws.send(JSON.stringify({ type: 'ping' })); } catch (_) {}
      }, 30000);
    } catch (_) { syncSocket = null; }
  }
  function syncNow(opts) {
    var key = localStorage.getItem('wia.v3.flowkey');
    if (!key) { syncAttempted = true; return Promise.resolve({ ok: false, err: 'nokey' }); }
    guard('syncWsConnect', connectSyncSocket);
    if (syncing && now() - syncStartedAt > 25000) syncing = false;
    if (syncing) {
      syncAgain = true;
      if (!opts || !opts.liveCheck) syncAgainFull = true;
      return Promise.resolve({ ok: false, err: 'busy' });
    }
    if (!navigator.onLine) { syncAttempted = true; return Promise.resolve({ ok: false, err: 'offline' }); }
    syncing = true; syncStartedAt = now();
    var myGen = ++syncGen;
    var path = '/sync?k=' + encodeURIComponent(key);
    function applyRemote(doc) {
      /* signature first: an unchanged doc must not re-render,
         rewrite the widget or re-arm every notification */
      var sig = docSig(doc);
      if (sig && sig === lastRemoteSig && !syncDirty) return false;
      var liveBefore = store.live ? store.live.id + ':' + (store.liveU || 0) : '';
      syncMerge(doc);
      guard('rotationSync', ensureRotation);
      flushSave(); renderAll(); guard('widgetSync', writeWidgetSummary); guard('notifsSync', scheduleNotifications);
      var liveAfter = store.live ? store.live.id + ':' + (store.liveU || 0) : '';
      if (liveAfter !== liveBefore) {
        if (store.live && !settleExpiredLive()) {
          nativeFocusSync(); ensureFocusTick();
          /* a session adopted from the laptop arms the shield and
             cancels any break ping, same as an in-app start */
          guard('shieldSyncAdopt', function () { syncShield(true); });
          if (!store.live.paused) guard('breakCancelAdopt', function () { cancelOneNative(7301); });
        }
        else if (!store.live) { var fl2 = capPlugin('FocusLive');
          if (fl2 && fl2.stop) guard('focusStopSync', function () { fl2.stop(); });
          guard('shieldSyncEnd', function () { syncShield(true); }); }
        renderFocusUI(); pushBubblePlan();
      }
      guard('breakSettleSync', settleBreak);
      return true;
    }
    return syncRequest(path, 'GET', '', key)
      .then(function (res) {
        if (myGen !== syncGen) return { ok: false, err: 'superseded' };
        if (!res.ok) throw new Error('http ' + res.status);
        var remote = res.data;
        var remoteDoc = remote && remote.doc ? remote.doc
          : (remote && remote.kind === 'flow' ? remote : null);
        var remoteVer = Number((remoteDoc && remoteDoc.ver)
          || (remote && remote.ver)) || 0;
        if (opts && opts.liveCheck && remoteDoc && !syncDirty) {
          /* server ver is the cheap truth: unchanged ver means no
             stringify, no merge, no render */
          if (remoteVer && remoteVer === lastRemoteVer)
            return { ok: true, liveCheck: true };
          if (!remoteVer && docSig(remoteDoc) === lastRemoteSig)
            return { ok: true, liveCheck: true };
        }
        if (remoteVer) lastRemoteVer = Math.max(lastRemoteVer, remoteVer);
        if (remoteDoc) lastBaseDoc = cloneJson(remoteDoc);
        var hasDoc = !!remoteDoc;
        var localEmpty = !store.tasks.length && !store.sessions.length
          && !courses().length && !store.drafts.length
          && !store.items.apps.length && !store.items.daily.length;
        if (remoteDoc) applyRemote(remoteDoc);
        if (localEmpty && hasDoc && !syncDirtyGen) {
          lastRemoteSig = docSig(remoteDoc);
          syncDirty = false;
          syncMeta(''); return { ok: true };
        }
        if (ensureServerBackup()) { syncDirty = true; syncDirtyGen++; flushSave(); }
        snapshotWeeklyReport();
        var outDoc = syncDoc();
        var patch = diffPatch(outDoc, remoteDoc || {});
        if (patch.empty) {
          lastRemoteSig = docSig(remoteDoc || outDoc);
          syncDirty = false;
          syncMeta(''); return { ok: true };
        }
        var genAtPost = syncDirtyGen;
        delete patch.empty;
        return syncRequest(path, 'POST', JSON.stringify(patch), key)
          .then(function (res2) {
            if (!res2.ok && (res2.status === 400 || res2.status === 404 || res2.status === 405)) {
              /* an older Worker without patch support: full doc,
                 which the server still merges rather than replaces */
              return syncRequest(path, 'POST', JSON.stringify(outDoc), key);
            }
            return res2;
          })
          .then(function (res2) {
            if (myGen !== syncGen) return { ok: false, err: 'superseded' };
            if (!res2.ok) throw new Error('http ' + res2.status);
            var held = res2.data && res2.data.doc ? res2.data.doc : null;
            var heldVer = Number((held && held.ver)
              || (res2.data && res2.data.ver)) || 0;
            if (heldVer) lastRemoteVer = Math.max(lastRemoteVer, heldVer);
            if (held) lastBaseDoc = cloneJson(held);
            if (held) {
              /* the server's merged doc is the truth: adopt anything
                 the other device landed while we were posting */
              if (docSig(held) !== docSig(outDoc)) applyRemote(held);
              lastRemoteSig = docSig(held);
            }
            if (syncDirtyGen === genAtPost) syncDirty = false;
            syncMeta('');
            guard('pushPing', pingServerPush);
            return { ok: true };
          });
      })
      .catch(function (e) {
        var err = String(e && e.message || e);
        syncMeta(err);
        try {
          var lastWarn = Number(localStorage.getItem('wia.v3.syncWarnAt')) || 0;
          if (now() - lastWarn > 30 * 60 * 1000) {
            localStorage.setItem('wia.v3.syncWarnAt', String(now()));
            guard('syncWarn', function () {
              toast('المزامنة مع السيرفر مش واصلة — اللي تعمله هنا هيوصل أول ما النت يرجع');
            });
          }
        } catch (_) {}
        return { ok: false, err: err };
      })
      .then(function (v) {
        if (myGen === syncGen) syncing = false;
        syncAttempted = true;
        guard('settleAfterSync', settleExpiredLive);
        if (syncAgain) {
          var full = syncAgainFull;
          syncAgain = false; syncAgainFull = false;
          guard('syncAgain', function () {
            syncNow(full ? null : { liveCheck: true });
          });
        }
        return v;
      });
  }
  /* server notifications: the Worker already carries VAPID keys;
     what was missing is this device subscribing and keeping the
     server fed with facts (tz, evening time, last logged day) so
     its cron can nudge him even with the app closed */
  function urlB64ToBytes(s) {
    var pad = '='.repeat((4 - s.length % 4) % 4);
    var raw = atob((s + pad).replace(/-/g, '+').replace(/_/g, '/'));
    var out = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  }
  function pushFacts(extra) {
    var facts = {
      tz: (Intl.DateTimeFormat().resolvedOptions().timeZone) || 'Africa/Cairo',
      eveningAt: prefs.dailyReminderAt || '21:00',
      weeklyAt: prefs.weeklyAt || '21:45',
      lastLoggedDay: studiedMinOn(calendarTodayKey()) > 0 ? calendarTodayKey() : null,
      studiedTodayMin: studiedMinOn(calendarTodayKey()),
      goalMin: goalMin(), streak: streak(),
      quietFrom: prefs.quietFrom || '05:00',
      quietTo: prefs.quietTo || '16:00',
      goalMet: studiedMinOn(calendarTodayKey()) >= goalMin(),
      k: localStorage.getItem('wia.v3.flowkey') || ''
    };
    Object.keys(extra || {}).forEach(function (k) { facts[k] = extra[k]; });
    return facts;
  }
  function subscribeServerPush() {
    if (isNative() || !('serviceWorker' in navigator) || !('PushManager' in window))
      return Promise.resolve(false);
    if (!('Notification' in window) || Notification.permission !== 'granted')
      return Promise.resolve(false);
    return navigator.serviceWorker.ready.then(function (reg) {
      if (!reg.pushManager) return false;
      return reg.pushManager.getSubscription().then(function (existing) {
        if (existing) return existing;
        return fetch(SYNC_API + '/vapid').then(function (r) { return r.json(); })
          .then(function (v) {
            return reg.pushManager.subscribe({
              userVisibleOnly: true,
              applicationServerKey: urlB64ToBytes(v.publicKey)
            });
          });
      }).then(function (sub) {
        return fetch(SYNC_API + '/subscribe', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(pushFacts({
            subscription: sub.toJSON ? sub.toJSON() : sub }))
        }).then(function () {
          prefs.pushSubscribedAt = now(); savePrefs();
          return true;
        });
      });
    }).catch(function () { return false; });
  }
  function pingServerPush() {
    if (isNative() || !('serviceWorker' in navigator)) return;
    if (prefs.pushPingAt && now() - prefs.pushPingAt < 6 * 3600000) return;
    navigator.serviceWorker.ready.then(function (reg) {
      if (!reg.pushManager) return;
      return reg.pushManager.getSubscription().then(function (sub) {
        if (!sub) { subscribeServerPush(); return; }
        prefs.pushPingAt = now(); savePrefs();
        return fetch(SYNC_API + '/ping', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(pushFacts({ endpoint: sub.endpoint }))
        }).catch(function () {});
      });
    }).catch(function () {});
  }

  /* ════════════════ in-app date picker ════════════════
     The native Android date dialog renders huge and white with
     unreadable text over the dark theme, so every input[type=date]
     opens this themed calendar instead and writes the same value. */
  function openDatePicker(input) {
    var old = $('#wiaDatePicker');
    if (old) old.remove();
    if (!$('#wiaDatePickerCss')) {
      var st = document.createElement('style');
      st.id = 'wiaDatePickerCss';
      st.textContent =
        '#wiaDatePicker{position:fixed;inset:0;z-index:9999;display:flex;align-items:flex-end;justify-content:center;background:rgba(0,0,0,.55)}' +
        '#wiaDatePicker .wdp-card{width:min(420px,94vw);margin-bottom:calc(14px + env(safe-area-inset-bottom));background:var(--card,#14201b);color:var(--ink,#eef5f0);border:1px solid var(--line,rgba(255,255,255,.14));border-radius:24px;padding:18px;box-shadow:0 24px 60px rgba(0,0,0,.5);font-family:Manrope,sans-serif}' +
        '#wiaDatePicker .wdp-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:12px}' +
        '#wiaDatePicker .wdp-title{font-size:17px;font-weight:800}' +
        '#wiaDatePicker .wdp-nav{width:40px;height:40px;border-radius:14px;border:1px solid var(--line,rgba(255,255,255,.16));background:rgba(255,255,255,.07);color:var(--ink,#eef5f0);font-size:20px;line-height:1}' +
        '#wiaDatePicker .wdp-grid{display:grid;grid-template-columns:repeat(7,1fr);gap:5px;text-align:center}' +
        '#wiaDatePicker .wdp-dow{font-size:11px;font-weight:700;opacity:.55;padding:4px 0}' +
        '#wiaDatePicker .wdp-day{height:42px;border-radius:13px;border:1px solid transparent;background:rgba(255,255,255,.05);color:var(--ink,#eef5f0);font-size:14.5px;font-weight:650}' +
        '#wiaDatePicker .wdp-day.today{border-color:var(--amber,#f2a93b);color:var(--amber,#f2a93b)}' +
        '#wiaDatePicker .wdp-day.sel{background:var(--amber,#f2a93b);color:#1a1405;font-weight:850}' +
        '#wiaDatePicker .wdp-foot{display:flex;gap:8px;margin-top:14px}' +
        '#wiaDatePicker .wdp-foot button{flex:1;height:44px;border-radius:14px;border:1px solid var(--line,rgba(255,255,255,.16));background:rgba(255,255,255,.07);color:var(--ink,#eef5f0);font-family:Cairo,sans-serif;font-size:14px;font-weight:800}';
      document.head.appendChild(st);
    }
    var sel = /^\d{4}-\d{2}-\d{2}$/.test(input.value || '') ? input.value : todayKey();
    var view = new Date(+sel.slice(0, 4), +sel.slice(5, 7) - 1, 1);
    var wrap = document.createElement('div');
    wrap.id = 'wiaDatePicker';
    function keyOf(y, m, d) { return y + '-' + pad(m + 1) + '-' + pad(d); }
    function render() {
      var y = view.getFullYear(), m = view.getMonth();
      var first = new Date(y, m, 1).getDay();
      var days = new Date(y, m + 1, 0).getDate();
      var title = view.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
      var html = '<div class="wdp-card"><div class="wdp-head">' +
        '<button type="button" class="wdp-nav" data-wdp="prev" aria-label="Previous month">‹</button>' +
        '<span class="wdp-title">' + title + '</span>' +
        '<button type="button" class="wdp-nav" data-wdp="next" aria-label="Next month">›</button></div>' +
        '<div class="wdp-grid">' +
        ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map(function (d) {
          return '<span class="wdp-dow">' + d + '</span>';
        }).join('');
      for (var i = 0; i < first; i++) html += '<span></span>';
      for (var d = 1; d <= days; d++) {
        var k = keyOf(y, m, d);
        html += '<button type="button" class="wdp-day' +
          (k === todayKey() ? ' today' : '') + (k === sel ? ' sel' : '') +
          '" data-wdp-day="' + k + '">' + d + '</button>';
      }
      html += '</div><div class="wdp-foot" dir="rtl" lang="ar">' +
        '<button type="button" data-wdp="today">النهاردة</button>' +
        '<button type="button" data-wdp="clear">مسح</button>' +
        '<button type="button" data-wdp="close">إلغاء</button></div></div>';
      wrap.innerHTML = html;
    }
    function pick(value) {
      input.value = value;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
      wrap.remove();
    }
    wrap.addEventListener('click', function (e) {
      var day = e.target.closest('[data-wdp-day]');
      if (day) { pick(day.dataset.wdpDay); return; }
      var act = e.target.closest('[data-wdp]');
      if (act) {
        var a = act.dataset.wdp;
        if (a === 'prev') { view.setMonth(view.getMonth() - 1); render(); }
        else if (a === 'next') { view.setMonth(view.getMonth() + 1); render(); }
        else if (a === 'today') pick(todayKey());
        else if (a === 'clear') pick('');
        else wrap.remove();
        return;
      }
      if (e.target === wrap) wrap.remove();
    });
    render();
    document.body.appendChild(wrap);
  }
  document.addEventListener('click', function (e) {
    var input = e.target.closest && e.target.closest('input[type="date"]');
    if (!input) return;
    e.preventDefault(); e.stopPropagation();
    input.blur();
    openDatePicker(input);
  }, true);

  /* ════════════════ share today: duck day-card image ════════════════ */
  function arabicDuration(mins) {
    mins = Math.max(0, Math.round(mins));
    var h = Math.floor(mins / 60), m = mins % 60;
    var hp = h === 0 ? '' : h === 1 ? 'ساعة' : h === 2 ? 'ساعتين' : h <= 10 ? h + ' ساعات' : h + ' ساعة';
    var mp = m === 0 ? '' : m === 1 ? 'دقيقة' : m === 2 ? 'دقيقتين' : m <= 10 ? m + ' دقايق' : m + ' دقيقة';
    if (hp && mp) return hp + ' و' + mp;
    return hp || mp || 'لسه بنبدأ';
  }
  function shareDayImage(mode) {
    var studied = studiedMinOn(calendarTodayKey());
    var goal = goalMin();
    var cs = getComputedStyle(document.documentElement);
    function v(name, fallback) {
      var x = (cs.getPropertyValue(name) || '').trim();
      return x || fallback;
    }
    var bg = v('--bg', '#0c1714'), pond = v('--pond', '#0f4a3e'),
        pond2 = v('--pond2', '#4cc2a0'), amber = v('--amber', '#f2a93b'),
        ink = v('--ink', '#eef5f0');
    var W = 1080, H = 1350;
    var canvas = document.createElement('canvas');
    canvas.width = W; canvas.height = H;
    var ctx = canvas.getContext('2d');
    function rr(x, y, w, h, r) {
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.arcTo(x + w, y, x + w, y + h, r);
      ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r);
      ctx.arcTo(x, y, x + w, y, r);
      ctx.closePath();
    }
    function draw(img) {
      var grad = ctx.createLinearGradient(0, 0, W * 0.3, H);
      grad.addColorStop(0, pond); grad.addColorStop(1, bg);
      ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
      /* soft theme glows */
      [[180, 150, 340, pond2], [940, 1180, 380, amber]].forEach(function (c) {
        var g = ctx.createRadialGradient(c[0], c[1], 0, c[0], c[1], c[2]);
        g.addColorStop(0, c[3] + '55'); g.addColorStop(1, c[3] + '00');
        ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      });
      /* card */
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,.45)'; ctx.shadowBlur = 60; ctx.shadowOffsetY = 24;
      rr(70, 70, W - 140, H - 140, 56);
      ctx.fillStyle = 'rgba(255,255,255,.06)'; ctx.fill();
      ctx.restore();
      rr(70, 70, W - 140, H - 140, 56);
      ctx.strokeStyle = 'rgba(255,255,255,.16)'; ctx.lineWidth = 2; ctx.stroke();
      /* duck in an arch, like the home card */
      var dx = 240, dy = 140, dw = W - 480, dh = 560;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(dx, dy + dh);
      ctx.lineTo(dx, dy + dw / 2);
      ctx.arc(dx + dw / 2, dy + dw / 2, dw / 2, Math.PI, 0);
      ctx.lineTo(dx + dw, dy + dh);
      ctx.closePath(); ctx.clip();
      if (img) {
        var scale = Math.max(dw / img.naturalWidth, dh / img.naturalHeight);
        var iw = img.naturalWidth * scale, ih = img.naturalHeight * scale;
        ctx.drawImage(img, dx + (dw - iw) / 2, dy + (dh - ih) / 2, iw, ih);
      } else {
        ctx.fillStyle = '#faf0e6'; ctx.fillRect(dx, dy, dw, dh);
      }
      ctx.restore();
      ctx.textAlign = 'center';
      ctx.fillStyle = ink;
      ctx.font = '800 76px Cairo, sans-serif';
      ctx.fillText('البطه ارتاحت', W / 2, 830);
      ctx.font = '700 58px Cairo, sans-serif';
      ctx.fillStyle = amber;
      ctx.fillText('وخلصت النهاردة', W / 2, 912);
      /* divider */
      ctx.strokeStyle = 'rgba(255,255,255,.18)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(300, 962); ctx.lineTo(W - 300, 962); ctx.stroke();
      ctx.fillStyle = ink;
      ctx.font = '700 40px Cairo, sans-serif';
      ctx.fillText('ذاكرت النهاردة على مدار اليوم', W / 2, 1032);
      ctx.font = '800 92px Cairo, sans-serif';
      ctx.fillStyle = amber;
      ctx.fillText(arabicDuration(studied), W / 2, 1148);
      ctx.font = '600 34px Cairo, sans-serif';
      ctx.fillStyle = 'rgba(255,255,255,.72)';
      var sub = fmtDay(calendarTodayKey()) + ' · goal ' + fmtMin(goal) +
        (studied >= goal ? ' · goal hit' : ' · ' + fmtMin(goal - studied) + ' left');
      ctx.fillText(sub, W / 2, 1216);
      ctx.font = '800 36px Manrope, sans-serif';
      ctx.fillStyle = ink;
      ctx.fillText("where i'm at.", W / 2, 1272);
      return canvas;
    }
    var img = new Image();
    var ready = (document.fonts && document.fonts.load)
      ? Promise.all([document.fonts.load('800 76px Cairo'), document.fonts.load('800 36px Manrope')]).catch(function () {})
      : Promise.resolve();
    return ready.then(function () {
      return new Promise(function (resolve) {
        img.onload = function () { resolve(draw(img)); };
        img.onerror = function () { resolve(draw(null)); };
        img.src = 'assets/duck/img-008991bbf6.webp';
      });
    }).then(function (cv) {
      var dataUrl = cv.toDataURL('image/png');
      var base64 = dataUrl.split(',')[1];
      var filename = 'where-im-at-' + todayKey() + '.png';
      var text = 'البطه ارتاحت وخلصت النهاردة — ذاكرت ' + arabicDuration(studied) + ' النهاردة.';
      var plugin = capPlugin('ShareImage');
      if (mode === 'save' && plugin && plugin.saveOnly) {
        return plugin.saveOnly({ data: base64, filename: filename })
          .then(function () { toast('الصورة اتحفظت في الجاليري'); });
      }
      if (plugin && plugin.saveAndShare) {
        return plugin.saveAndShare({ data: base64, filename: filename, text: text })
          .then(function () { toast('الصورة اتحفظت في المعرض واتفتح الشير'); });
      }
      return new Promise(function (resolve) {
        cv.toBlob(function (blob) {
          var file = blob && window.File ? new File([blob], filename, { type: 'image/png' }) : null;
          if (mode !== 'save' && file && navigator.canShare && navigator.canShare({ files: [file] })) {
            navigator.share({ files: [file], text: text }).catch(function () {});
          } else {
            var a = document.createElement('a');
            a.href = dataUrl; a.download = filename;
            document.body.appendChild(a); a.click(); a.remove();
            toast('الصورة نزلت — شاركها من عندك');
          }
          resolve();
        }, 'image/png');
      });
    }).catch(function () { toast('معرفناش نعمل الصورة — جرّب تاني'); });
  }

  /* ════════════════ backup / restore / share-in ════════════════ */
  function backupText() {
    return JSON.stringify({
      app: "Where I'm At", format: 'wia-export', version: 2,
      exportedAt: new Date().toISOString(), data: store, prefs: prefs, photos: {}
    }, null, 2);
  }
  function downloadBackup() {
    var fs = capPlugin('Filesystem');
    var text = backupText();
    prefs.lastBackup = now(); savePrefs();
    if (fs) {
      guard('backupFs', function () {
        fs.writeFile({ path: 'WhereImAt-backup.json', data: text, directory: 'DOCUMENTS', encoding: 'utf8' })
          .then(function () { toast('الباك أب اتحفظ في Documents'); })
          .catch(function () { downloadTextFile(text); });
      });
    } else downloadTextFile(text);
  }
  function downloadTextFile(text) {
    var blob = new Blob([text], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'WhereImAt-backup.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
    toast('الباك أب نزل — حافظ عليه');
  }
  function autoBackup() {
    if (prefs['toggle:Daily auto backup'] === false) return;
    var today = todayKey();
    /* every 6 hours, not once a day: the Documents copy survives
       even an uninstall, so it should never be a day stale when
       he installs the next APK */
    if (prefs.lastAutoBackup && now() - prefs.lastAutoBackup < 6 * 3600000) return;
    var fs = capPlugin('Filesystem');
    if (!fs) return;
    guard('autoBackup', function () {
      fs.writeFile({ path: 'WhereImAt-backup.json', data: backupText(), directory: 'DOCUMENTS', encoding: 'utf8' })
        .then(function () { prefs.lastAutoBackupDay = today; prefs.lastAutoBackup = now(); savePrefs(); })
        .catch(function () {});
    });
  }
  /* Import accepts every shape his data file may be in:
     wia-export {data:store}, {store}, raw store, localStorage dump
     ({'wia.v3.flow': '...'}), and the old preview export
     ({settings, tasks:[{title,list,done}], drafts:[{title}], profile, journal}). */
  function storeFromImport(parsed) {
    if (!parsed || typeof parsed !== 'object') return null;
    var cand = parsed.data || parsed.store || parsed;
    if (typeof cand === 'string') { try { cand = JSON.parse(cand); } catch (_) { return null; } }
    if (cand && typeof cand === 'object') {
      var dump = cand['wia.v3.flow'] || cand['wia.v3.prefs'];
      if (dump) {
        var inner = typeof dump === 'string' ? JSON.parse(dump) : dump;
        if (inner && (Array.isArray(inner.tasks) || inner.items)) return { store: inner, prefs: null };
      }
      if (Array.isArray(cand.tasks) || Array.isArray(cand.sessions) ||
          (cand.items && typeof cand.items === 'object')) {
        /* old preview export: tasks are {title,list,done}, no sessions/items */
        var looksOld = Array.isArray(cand.tasks) && !Array.isArray(cand.sessions) && !cand.items &&
          cand.tasks.every(function (t) { return t && typeof t.title === 'string' && !t.id; });
        if (!looksOld) return { store: cand, prefs: parsed.prefs || cand.prefs || null };
      }
    }
    if (parsed.settings || Array.isArray(parsed.tasks) || Array.isArray(parsed.drafts)) {
      var st = emptyStore(), today = todayKey(), tom = addDays(today, 1);
      (parsed.tasks || []).forEach(function (t, ti) {
        if (!t || !String(t.title || '').trim()) return;
        st.tasks.push(stamp({
          /* deterministic id: re-importing the same file dedupes
             instead of doubling every row */
          id: 'imp-t-' + contentHash([t.title, t.date || t.list || '', ti]).replace(/\./g, '-'),
          title: String(t.title).trim(), tag: t.tag || 'General',
          date: t.date || (t.list === 'tomorrow' ? tom : today),
          notes: t.notes || '', done: !!(t.done || t.list === 'done'),
          doneDate: (t.done || t.list === 'done') ? today : null,
          subs: Array.isArray(t.subs) ? t.subs : [], prio: t.prio || 'medium',
          est: t.est || 25, kind: '', link: t.link || '', time: t.time || '',
          remind: '', repeat: 'never', trackCourseId: '', trackItemId: '', created: now()
        }));
      });
      (parsed.drafts || []).forEach(function (d, di) {
        var title = typeof d === 'string' ? d : (d && (d.title || d.name));
        if (!title) return;
        st.drafts.push(stamp({
          id: 'imp-d-' + contentHash([title, di]).replace(/\./g, '-'),
          name: String(title).slice(0, 80), note: (d && d.note) || String(title),
          cat: (d && d.cat) || 'Later', at: now(), src: null,
          link: (d && d.link) || '', pinned: false, archivedAt: null
        }));
      });
      if (parsed.journal) {
        st.items.daily.push(stamp({
          id: 'imp-journal', title: 'Journal', sub: '', body: String(parsed.journal),
          status: 'learning', progress: 0, type: 'note', date: today, created: now(), src: 'import'
        }));
      }
      if (parsed.goal) {
        var g = parseInt(parsed.goal, 10);
        if (g > 0) st.settings.dayGoalMin = g;
      }
      return { store: st, prefs: null };
    }
    return null;
  }
  function restoreFromText(text) {
    var parsed = JSON.parse(String(text).replace(/^\uFEFF/, ''));
    var got = storeFromImport(parsed);
    if (!got) throw new Error('bad backup');
    try {
      localStorage.setItem('wia.v3.flow.before-restore', JSON.stringify(store));
    } catch (_) {}
    var localHas = store.tasks.length || store.sessions.length
      || store.drafts.length || courses().length
      || store.items.apps.length || store.items.daily.length;
    if (localHas) {
      /* restoring an old backup over live data used to erase
         everything newer on this device, then sync the erasure;
         merge it in with the same rules as sync instead */
      var imp = normalize(got.store);
      syncMerge({
        tasks: imp.tasks, sessions: imp.sessions, drafts: imp.drafts,
        apps: imp.items.apps, courses: imp.items.courses,
        daily: imp.items.daily,
        del: imp.del, sdel: imp.sdel, ddel: imp.ddel, adel: imp.adel,
        cdel: imp.cdel, dydel: imp.dydel,
        settings: imp.settings, setU: imp.setU, setDayU: imp.setDayU,
        live: imp.live, liveU: imp.liveU, liveEnded: imp.liveEnded,
        freezes: imp.freezes, frozen: imp.frozen,
        frzAwarded: imp.frzAwarded, frzU: imp.frzU, frzLog: imp.frzLog,
        distractions: imp.distractions,
        qualityRatings: imp.qualityRatings,
        phoneReports: imp.phoneReports,
        weeklyReviews: imp.weeklyReviews,
        achievements: imp.achievements, milestones: imp.milestones,
        courseAlias: imp.courseAlias, dailySetAt: imp.dailySetAt,
        appGone: imp.appGone, goalDay: imp.goalDay, goalAt: imp.goalAt,
        goalMins: imp.goalMins, goalBy: imp.goalBy,
        break: imp.break, breakU: imp.breakU,
        breakPinged: imp.breakPinged, draftCatDel: imp.draftCatDel
      });
      /* theme rides prefs; an imported theme only fills a gap,
         never overwrites the theme he is using now */
      if (got.prefs && got.prefs.pvTheme && !prefs.pvTheme)
        prefs.pvTheme = got.prefs.pvTheme;
      if (got.prefs && typeof got.prefs === 'object') {
        Object.keys(got.prefs).forEach(function (k) {
          if (prefs[k] === undefined) prefs[k] = got.prefs[k];
        });
        savePrefs();
      }
    } else {
      store = normalize(got.store);
      if (got.prefs && typeof got.prefs === 'object') { prefs = got.prefs; normalizeAwakeQuiet(); savePrefs(); }
    }
    flushSave(); save(); renderAll();
    return {
      tasks: store.tasks.length, courses: store.items.courses.length,
      drafts: store.drafts.length, sessions: store.sessions.length
    };
  }
  function pickRestoreFile() {
    var input = document.createElement('input');
    input.type = 'file';
    /* no accept filter: Android greys out .json files whose MIME it
       does not recognise, which made his data file unpickable */
    input.style.display = 'none';
    document.body.appendChild(input);
    input.addEventListener('change', function () {
      var file = input.files && input.files[0];
      input.remove();
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function () {
        try {
          var counts = restoreFromText(String(reader.result || ''));
          toast('تم الـimport — ' + counts.tasks + ' تاسك، ' + counts.courses +
            ' كورس، ' + counts.drafts + ' درافت');
        } catch (_) {
          toast('الملف دا مش ملف بيانات سليم — ابعتهولي وأنا أظبطه');
        }
      };
      reader.onerror = function () { toast('معرفناش نقرا الملف — جرّب تاني'); };
      reader.readAsText(file);
    });
    input.click();
  }
  function consumeShareIn() {
    var share = capPlugin('ShareIn');
    if (!share) return;
    guard('shareIn', function () {
      share.getShared().then(function (r) {
        if (!r || (!r.text && !r.title && !r.image)) return;
        var text = [r.title, r.text].filter(Boolean).join(' — ');
        var isLink = /^https?:\/\//.test((r.text || '').trim());
        if (/youtube\.com|youtu\.be|udemy\.com/.test(text)) {
          addCourseFromLink((r.text || '').trim(), r.title || '');
          toast('اللينك بقى كورس في Tracks');
          save(); renderAll();
        } else if (r.image) {
          /* screenshot: OCR it, keep image + text as a draft */
          var cap = capPlugin('Capture');
          var finish = function (ocrText) {
            var d = addDraft(ocrText || text || 'Screenshot', 'Later', '');
            d.src = r.image;
            if (ocrText) d.note = ocrText;
            save(); renderAll();
            toast(ocrText ? 'طلعنا النص واتحفظ درافت' : 'اتحفظت الصورة في الدرافتس');
          };
          if (cap && cap.ocr) cap.ocr({ data: r.image })
            .then(function (o) { finish(o && o.text ? o.text.trim() : ''); })
            .catch(function () { finish(''); });
          else finish('');
        } else {
          var low = text.toLowerCase();
          var cat = /linkedin|job|career|وظيف|شغل/.test(low) ? 'Career'
            : /amazon|shein|shop|buy|اشتري|سعر/.test(low) ? 'Buy'
            : /course|ccna|mcsa|كورس|درس/.test(low) ? 'Study' : (isLink ? 'Later' : 'Ideas');
          addDraft(text || 'Shared', cat, isLink ? r.text.trim() : '');
          toast('اتحفظ في الدرافتس');
          save(); renderAll();
        }
      }).catch(function () {});
      if (share.addListener) share.addListener('shared', function () { consumeShareIn(); });
    });
  }
  function addCourseFromLink(link, name) {
    var detId = courseIdForLink(link);
    var existing = detId ? findCourse(detId) : null;
    if (!existing && detId) existing = courses().filter(function (x) {
      return courseListId(x) && courseListId(x) === courseListId({ link: link });
    })[0];
    if (existing) {
      detailCourseId = existing.id;
      pullPlaylist(existing);
      return existing;
    }
    var c = stamp({
      id: detId || uid('c'), title: name || prettifyLink(link), sub: link, status: 'active',
      progress: 0, type: 'video', link: link, items: [], created: now()
    });
    store.items.courses.unshift(c);
    detailCourseId = c.id;
    pullPlaylist(c);
    return c;
  }
  function prettifyLink(link) {
    if (/youtube|youtu\.be/.test(link)) return 'YouTube course';
    if (/udemy/.test(link)) return 'Udemy course';
    return 'New course';
  }
  function pullPlaylist(course0) {
    var courseId = course0 && course0.id;
    var m = ((course0 && course0.link) || '').match(/[?&]list=([\w-]+)/);
    if (!m) return Promise.resolve(false);
    if (typeof fetch !== 'function') return Promise.resolve(false);
    return fetch('https://wia-yt.yousefmuhammad217.workers.dev/?list=' + encodeURIComponent(m[1]))
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (data) {
        var videos = (data && (data.videos || data.items || data.titles)) || [];
        if (!videos.length) return false;
        /* re-resolve: a sync landing while the fetch was in flight
           replaces the course object, and writing into the stale
           one lost both the pull and any progress that arrived */
        var course = courses().filter(function (c) { return c.id === courseId; })[0];
        if (!course) return false;
        var cur = (course.link || '').match(/[?&]list=([\w-]+)/);
        if (!cur || cur[1] !== m[1]) return false;
        var prevItems = Array.isArray(course.items) ? course.items : [];
        var byTitle = {}, byVid = {};
        prevItems.forEach(function (i) {
          var t = itemTitle(i); if (t && !byTitle[t]) byTitle[t] = i;
          var vm = String((i && (i.url || i.link)) || '').match(/[?&]v=([\w-]+)/);
          if (vm && !byVid[vm[1]]) byVid[vm[1]] = i;
        });
        var keptIds = {}, usedOld = {};
        var prevOrder = prevItems.map(function (i) { return i && i.id; }).join('|');
        course.items = videos.map(function (v, idx) {
          var title = (typeof v === 'string' ? v : (v.title || v.name || v.t || '')).trim() || ('Lesson ' + (idx + 1));
          var url = (typeof v === 'object' && v && (v.url || v.link)) || '';
          var vm = String(url).match(/[?&]v=([\w-]+)/);
          /* match by video id, then exact title — never by index:
             an inserted video used to inherit the done tick of
             whichever lesson previously sat at its position */
          var old = (vm && byVid[vm[1]] && !usedOld[byVid[vm[1]].id]
              ? byVid[vm[1]] : null)
            || (byTitle[title] && !usedOld[byTitle[title].id]
              ? byTitle[title] : null);
          if (old) usedOld[old.id] = 1;
          var rec = { id: (old && old.id) || uid('v'), title: title, done: !!(old && old.done),
            url: url || (old && (old.url || old.link)) || '',
            notes: (old && Array.isArray(old.notes)) ? old.notes : [] };
          if (old && old.doneAt) rec.doneAt = old.doneAt;
          if (old && old.undoneAt) rec.undoneAt = old.undoneAt;
          if (old && old.u) rec.u = old.u;
          if (old && old.taskId) rec.taskId = old.taskId;
          if (old && old.sub) rec.sub = old.sub;
          if (old && old.est) rec.est = old.est;
          if (old && Number(old.posSec)) rec.posSec = Number(old.posSec);
          keptIds[rec.id] = 1;
          return rec;
        });
        course.itemDel = course.itemDel || {};
        prevItems.forEach(function (i) {
          if (i && i.id && !keptIds[i.id] && !i.done) course.itemDel[i.id] = now();
        });
        if (data.title && (!course.title || /course$/.test(course.title))) {
          course.title = data.title; touchCourseMeta(course);
        }
        /* orderU only when the order actually changed: stamping it
           on every pull beat a real reorder from the other device */
        var newOrder = course.items.map(function (i) { return i && i.id; }).join('|');
        if (newOrder !== prevOrder) touchCourseOrder(course);
        else stamp(course);
        save(); renderAll();
        toast('اتسحبت ' + course.items.length + ' دروس بالترتيب');
        return true;
      }).catch(function () { return false; });
  }
  /* ════════════════ render all ════════════════ */
  function renderAll() {
    guard('header', renderHeader);
    guard('duck', renderDuckCard);
    guard('week', renderWeek);
    guard('calPage', renderCalendarPage);
    guard('tasks', renderTasks);
    guard('jobs', renderJobs);
    guard('courses', renderCourses);
    guard('drafts', renderDrafts);
    guard('daily', renderDaily);
    guard('profile', renderProfile);
    guard('settingsVals', renderSettingsValues);
    guard('notifs', renderNotifs);
    guard('bubbleNums', renderBubbleNumbers);
    guard('widgetNums', renderWidgetNumbers);
    guard('picker', fillStartPicker);
    guard('phoneReport', function () { refreshPhoneReport(false); });
  }
  function renderBubbleNumbers() {
    var studied = studiedMinOn(calendarTodayKey()), goal = goalMin();
    $$('*').forEach(function (el) {
      if (el.children.length) return;
      var t = el.textContent.trim();
      if (t === '1h 22m') el.textContent = fmtMin(studied);
      else if (/^مذاكرة النهاردة · فاضل 38m$/.test(t)) el.textContent = 'مذاكرة النهاردة · فاضل ' + fmtMin(Math.max(0, goal - studied));
      else if (t === '2 متابعات مستنية ردك') el.textContent = followUpsDue().length + ' متابعات مستنية ردك';
      else if (t === 'CCNA — OSPF neighbours + lab' && el.closest('#sheet-duckassist, .bubble-stage, #sheet-bubble')) {
        var nt = nextTask(); if (nt) el.textContent = nt.title;
      }
    });
    var daStudied = $('#daStudied'); if (daStudied) daStudied.textContent = fmtMin(studied);
    var daContext = $('#daContext');
    if (daContext) daContext.textContent = (MOOD_LABEL[mood()] || 'Steady duck') + ' · ' +
      (goal - studied > 0 ? fmtMin(goal - studied) + ' left to today\'s ' + fmtMin(goal) + ' goal' : 'goal hit today');
    var bsgTitle = $('#bsgNowTitle');
    if (bsgTitle) { var nt3 = nextTask(); bsgTitle.textContent = nt3 ? nt3.title : 'مراجعة خفيفة'; }
    var daNow = $('#daNowTitle');
    if (daNow) { var nt4 = nextTask(); daNow.textContent = nt4 ? nt4.title : 'مراجعة خفيفة'; }
  }
  function renderWidgetNumbers() {
    var today = todayKey();
    var open = openTasksOn(today), done = doneTasksOn(today);
    var wc = $('#widgetCount');
    if (wc) wc.textContent = done.length + '/' + (open.length + done.length);
    var wm = $('#widgetMood');
    if (wm) wm.textContent = (MOOD_LABEL[mood()] || 'Steady duck') + ' · ' + streak() + '-day streak';
    var wn = $('#widgetNext');
    if (wn) { var nt = nextTask(); wn.textContent = nt ? nt.title : 'All done — today counts'; }
    var wt = $('#widgetTasks');
    if (wt) {
      wt.innerHTML = open.length ? open.slice().sort(taskOrder).slice(0, 5).map(function (t) {
        return '<button type="button" class="widget-task" data-toggle-task="' + t.id + '" data-set-done="' + (t.done ? '0' : '1') + '">' +
          '<span class="check"><svg class="ic" aria-hidden="true"><use href="#np-check"/></svg></span>' +
          '<span class="grow"><h5>' + esc(t.title) + '</h5></span></button>';
      }).join('') : '<p class="small-note">All done — today counts</p>';
    }
    /* preview numbers are real and in the native widget's order;
       the native card is the Glance rendering of the same summary */
    var total = open.length + done.length;
    var arc = $('#widgetArc');
    if (arc) arc.style.strokeDashoffset =
      (138.2 * (1 - (total ? done.length / total : 0))).toFixed(1);
    var wd = $('#widgetDate');
    if (wd) {
      var dp = calendarTodayKey().split('-'), dd = new Date(+dp[0], +dp[1] - 1, +dp[2]);
      var mon = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
      wd.textContent = DOW[dd.getDay()] + ' ' + dd.getDate() + ' ' + mon[dd.getMonth()];
    }
    var studied = studiedMinOn(calendarTodayKey()), goal = effectiveGoalMin();
    var wx = $('#widgetExtraTop');
    if (wx) wx.innerHTML = '<span><b>' + fmtMin(studied) + '</b> studied today</span><span>' +
      (studied >= goal ? 'goal hit' : fmtMin(goal - studied) + ' to the ' + fmtMin(goal) + ' goal') + '</span>';
    var bar = $('#widgetExtraBar');
    if (bar) bar.style.width = (goal ? Math.min(100, Math.round(studied * 100 / goal)) : 0) + '%';
    var wp = $('#widgetPills');
    if (wp) {
      var sl = sleepMin();
      wp.innerHTML =
        '<span class="pill hot"><svg class="ic" aria-hidden="true"><use href="#np-flame"/></svg>' + streak() + '-day streak</span>' +
        '<span class="pill pond"><svg class="ic" aria-hidden="true"><use href="#np-snow"/></svg>' + freezesLeft() + ' freezes</span>' +
        (sl ? '<span class="pill"><svg class="ic" aria-hidden="true"><use href="#np-moon"/></svg>' + (badDay() ? 'Light day' : 'Good day') + '</span>' : '');
    }
    var ww = $('#widgetWeek');
    if (ww) {
      var calToday2 = calendarTodayKey();
      var tp2 = calToday2.split('-'), td2 = new Date(+tp2[0], +tp2[1] - 1, +tp2[2]);
      var sat2 = addDays(calToday2, -((td2.getDay() + 1) % 7)), html = '';
      for (var i = 0; i < 7; i++) {
        var key = addDays(sat2, i), kp = key.split('-');
        var kd = new Date(+kp[0], +kp[1] - 1, +kp[2]), st = dayState(key);
        html += '<span class="ww-day' + (key === calToday2 ? ' today' : '') + '"><small>' +
          DOW[kd.getDay()] + '</small><b>' + kd.getDate() + '</b><i' +
          (st === 'done' || st === 'frozen' || key === calToday2 ? '' : ' style="background:var(--soft2)"') +
          '></i></span>';
      }
      ww.innerHTML = html;
    }
    var wsb = $('#widgetStartBtn');
    if (wsb) wsb.innerHTML = '<svg class="ic" aria-hidden="true"><use href="#np-play"/></svg>Start ' + sessionMin() + 'm';
  }

  /* ════════════════ event wiring (capture: backend wins) ════════════════ */
  function findTask(id) { return store.tasks.filter(function (t) { return t.id === id; })[0]; }
  function findApp(id) { return apps().filter(function (a) { return a.id === id; })[0]; }
  function findCourse(id) { var rid = resolveCourseId(id); return courses().filter(function (c) { return c.id === rid; })[0]; }
  function findDraft(id) { return drafts().filter(function (d) { return d.id === id; })[0]; }
  function segValue(sel) {
    var el = $(sel + ' .on, ' + sel + ' .on-v');
    return el ? el.textContent.trim() : '';
  }
  function chipMinutes(text, fallback) {
    var m = String(text || '').match(/([\d.]+)\s*(h|m)/i);
    if (!m) return fallback;
    return m[2].toLowerCase() === 'h' ? Math.round(parseFloat(m[1]) * 60) : Math.round(parseFloat(m[1]));
  }
  function closeSheets() { if (window.__closeSheets) window.__closeSheets(); }

  /* add a step straight from the task list — same store the sheet
     reads, so it shows there too; panel stays open, input refocused */
  function addInlineStep(taskId) {
    var task = findTask(taskId);
    var input = $('[data-sub-add-input="' + taskId + '"]');
    if (!task || !input) return;
    var v = (input.value || '').trim();
    if (!v) { input.focus(); return; }
    if (!Array.isArray(task.subs)) task.subs = [];
    task.subs.push({ id: uid('s'), title: v, done: false });
    openSubPanels[taskId] = true;
    stamp(task); save(); renderAll(); renderFocusUI(); buzz();
    var again = $('[data-sub-add-input="' + taskId + '"]');
    if (again) again.focus();
  }
  document.addEventListener('keydown', function (e) {
    var input = e.target && e.target.closest && e.target.closest('[data-sub-add-input]');
    if (input && e.key === 'Enter') {
      e.preventDefault(); e.stopPropagation();
      addInlineStep(input.dataset.subAddInput);
    }
  }, true);

  /* one-tap swipe: right = done, left = tomorrow. Delegated so it
     survives re-renders; vertical scroll stays untouched. */
  var swipeState = null, swipeSuppressClickAt = 0;
  document.addEventListener('pointerdown', function (e) {
    var wrap = e.target.closest && e.target.closest('[data-swipe-task]');
    if (!wrap || e.target.closest('button,input,textarea,select,a,.sub-panel,.task-menu')) return;
    var card = wrap.querySelector('.task');
    if (!card) return;
    swipeState = { wrap: wrap, card: card, id: wrap.dataset.swipeTask,
      x: e.clientX, y: e.clientY, dx: 0, active: false, pointerId: e.pointerId };
  });
  document.addEventListener('pointermove', function (e) {
    if (!swipeState || e.pointerId !== swipeState.pointerId) return;
    var dx = e.clientX - swipeState.x, dy = e.clientY - swipeState.y;
    if (!swipeState.active) {
      if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) { swipeState = null; return; }
      if (Math.abs(dx) < 10 || Math.abs(dx) < Math.abs(dy)) return;
      swipeState.active = true;
      swipeState.wrap.classList.add('swiping');
      try { swipeState.card.setPointerCapture(e.pointerId); } catch (err) {}
    }
    swipeState.dx = Math.max(-120, Math.min(120, dx));
    swipeState.card.style.transform = 'translateX(' + swipeState.dx + 'px)';
    swipeState.wrap.classList.toggle('swipe-done', swipeState.dx > 24);
    swipeState.wrap.classList.toggle('swipe-tom', swipeState.dx < -24);
  });
  function endSwipe(e, cancelled) {
    if (!swipeState || (e && e.pointerId !== swipeState.pointerId)) return;
    var st = swipeState; swipeState = null;
    st.wrap.classList.remove('swiping', 'swipe-done', 'swipe-tom');
    st.card.style.transform = '';
    if (!st.active || cancelled) return;
    swipeSuppressClickAt = Date.now();
    var t = findTask(st.id);
    if (!t || t.done) return;
    if (st.dx > 72) { buzz('MEDIUM'); setTaskDone(t, true); }
    else if (st.dx < -72) {
      buzz('LIGHT');
      postponeTask(t, 'tomorrow');
      save(); renderAll();
      toast('اتأجلت لبكرة');
    }
  }
  document.addEventListener('pointerup', function (e) { endSwipe(e, false); });
  document.addEventListener('pointercancel', function (e) { endSwipe(e, true); });
  document.addEventListener('click', function (e) {
    if (Date.now() - swipeSuppressClickAt < 350 && e.target.closest('[data-swipe-task]')) {
      e.preventDefault(); e.stopPropagation();
    }
  }, true);

    /* one-sentence entry: show what was understood before saving */
    document.addEventListener('input', function (e) {
      var map = { taskTitle: '#taskParse', captureText: '#captureParse' };
      var sel = map[e.target && e.target.id];
      if (!sel) return;
      var hint = $(sel); if (!hint) return;
      var parsed = parseTaskSentence(e.target.value);
      if (parsed.matched && parsed.title) {
        hint.textContent = 'فهمتها: ' + parsed.title + ' · ' + parsed.label;
        hint.classList.add('on');
      } else { hint.textContent = ''; hint.classList.remove('on'); }
    });
  function closeTaskMenus() {
    $$('.task-menu').forEach(function (m) {
      m.hidden = true;
      /* an open menu lives on <body> (see below); closing puts it
         back in its card so the ⋮ can open it again, unless a
         re-render already replaced that card — then drop it */
      if (m.parentElement === document.body) {
        var home = m._menuHome;
        if (home && home.parent && document.contains(home.parent)) {
          home.parent.insertBefore(m, home.next && home.next.parentElement === home.parent ? home.next : null);
        } else m.remove();
        delete m._menuHome;
      }
    });
    $$('[data-task-menu]').forEach(function (b) { b.setAttribute('aria-expanded', 'false'); });
  }
  /* the panel is fixed to the viewport, so scrolling the list
     would leave it floating away from its ⋮ — close it instead
     (scrolling inside the panel itself does not count) */
  document.addEventListener('scroll', function (e) {
    if (e.target && e.target.closest && e.target.closest('.task-menu')) return;
    if ($('.task-menu:not([hidden])')) closeTaskMenus();
  }, true);
  window.addEventListener('resize', function () {
    if ($('.task-menu:not([hidden])')) closeTaskMenus();
  });
  function closeAppMenus() {
    $$('.app-menu').forEach(function (m) {
      m.hidden = true;
      var main = m.querySelector('.app-menu-main'), states = m.querySelector('.app-menu-states');
      if (main) main.hidden = false;
      if (states) states.hidden = true;
      var del = m.querySelector('[data-app-act="delete"]');
      if (del) { del.textContent = 'Delete'; delete del.dataset.confirm; }
      if (m.parentElement === document.body) m.remove();
    });
    $$('[data-app-menu]').forEach(function (b) { b.setAttribute('aria-expanded', 'false'); });
  }
  document.addEventListener('click', function (e) {
    var el;
    function stop() { e.preventDefault(); e.stopPropagation(); }

    if ((el = e.target.closest('[data-toggle-task]'))) {
      stop(); var t = findTask(el.dataset.toggleTask);
      if (t) setTaskDone(t, el.dataset.setDone
        ? el.dataset.setDone === '1' : !t.done);
      return;
    }
    if ((el = e.target.closest('[data-bring-daily]'))) {
      stop(); bringDailyTasks(); return;
    }
    if ((el = e.target.closest('[data-carry-task]'))) {
      stop(); var ct = findTask(el.dataset.carryTask);
      if (ct) { ct.date = todayKey(); stamp(ct); save(); renderAll(); toast('رجعتها لنهاردة'); }
      return;
    }
    if ((el = e.target.closest('[data-start-task]'))) {
      stop(); var st = findTask(el.dataset.startTask);
      if (st) startFocus(st, suggestedMin());
      return;
    }
    if ((el = e.target.closest('[data-sub-toggle]'))) {
      stop();
      /* .sub-panel is display:none until .open — toggling `hidden`
         alone never showed it (the reported bug) */
      var open = !openSubPanels[el.dataset.subToggle];
      if (open) openSubPanels[el.dataset.subToggle] = true;
      else delete openSubPanels[el.dataset.subToggle];
      var panel = $('[data-sub-panel="' + el.dataset.subToggle + '"]');
      if (panel) {
        panel.classList.toggle('open', open);
        panel.hidden = !open;
      }
      el.setAttribute('aria-expanded', String(open));
      return;
    }
    if ((el = e.target.closest('[data-sub-add]'))) {
      stop(); addInlineStep(el.dataset.subAdd);
      return;
    }
    if ((el = e.target.closest('[data-sub-add-input]'))) {
      e.stopPropagation();
      return;
    }
    if ((el = e.target.closest('[data-sub]'))) {
      stop();
      var parts = el.dataset.sub.split('|');
      var task = findTask(parts[0]);
      if (task) {
        var sub = (task.subs || []).filter(function (s) { return s.id === parts[1]; })[0];
        if (sub) { sub.done = !sub.done; sub.doneAt = sub.done ? stampNow() : null; if (sub.done) delete sub.undoneAt; else sub.undoneAt = stampNow(); sub.u = stampNow(); stamp(task); save(); renderAll(); renderFocusUI(); }
      }
      return;
    }
    if ((el = e.target.closest('[data-task-menu]'))) {
      stop();
      var panel = $('[data-task-menu-panel="' + el.dataset.taskMenu + '"]');
      var wasOpen = panel && !panel.hidden;
      closeTaskMenus();
      if (panel && !wasOpen) {
        /* move the panel to <body> before showing it, like the
           application ⋮ menu: inside the card its fixed position
           and z-index are trapped by the card / swipe wrapper /
           page-enter animation stacking contexts, so the cards
           below painted over it and only its last rows showed
           (his screenshot 2026-12-21). On <body> it floats above
           every card, whole. */
        panel._menuHome = { parent: panel.parentElement, next: panel.nextSibling };
        document.body.appendChild(panel);
        panel.hidden = false;
        var r = el.getBoundingClientRect();
        var pw = panel.offsetWidth, ph = panel.offsetHeight;
        var left = Math.max(12, Math.min(r.right - pw, window.innerWidth - pw - 12));
        var top = r.bottom + 6;
        if (top + ph > window.innerHeight - 12) top = Math.max(12, r.top - ph - 6);
        panel.style.left = left + 'px';
        panel.style.top = top + 'px';
        el.setAttribute('aria-expanded', 'true');
      }
      return;
    }
    if ((el = e.target.closest('[data-task-act]'))) {
      stop(); closeTaskMenus();
      var mt = findTask(el.dataset.taskId);
      if (!mt) return;
      if (el.dataset.taskAct === 'edit') openTaskSheet(mt);
      else if (el.dataset.taskAct === 'start') startFocus(mt, suggestedMin());
      else if (el.dataset.taskAct === 'done') setTaskDone(mt, !mt.done);
      else if (el.dataset.taskAct === 'duplicate') {
        var copy = JSON.parse(JSON.stringify(mt));
        copy.id = uid('t'); copy.done = false; copy.doneDate = null; copy.doneAt = null;
        copy.date = (mt.done || !mt.date || mt.date < todayKey()) ? todayKey() : mt.date;
        copy.subs = (copy.subs || []).map(function (s) { s.id = uid('s'); s.done = false; return s; });
        copy.trackCourseId = ''; copy.trackItemId = ''; copy.postponeCount = 0;
        copy.created = now(); stamp(copy);
        store.tasks.push(copy); save(); renderAll();
        toast('اتنسخت التاسك' + (copy.date === todayKey() ? ' لنهاردة' : ''));
      }
      else if (el.dataset.taskAct === 'delete') { deleteTask(mt); toast('اتمسحت التاسك'); }
      return;
    }
    if (!e.target.closest('.task-menu')) closeTaskMenus();
    /* application card ⋮ popup: Edit / Change state / Delete */
    if ((el = e.target.closest('[data-app-menu]'))) {
      stop();
      var apanel = $('[data-app-menu-panel="' + el.dataset.appMenu + '"]');
      var awasOpen = apanel && !apanel.hidden;
      closeAppMenus();
      if (apanel && !awasOpen) {
        document.body.appendChild(apanel);
        apanel.hidden = false;
        el.setAttribute('aria-expanded', 'true');
        var r = el.getBoundingClientRect(), mh = apanel.offsetHeight;
        apanel.style.right = Math.max(10, window.innerWidth - r.right) + 'px';
        apanel.style.top = (r.bottom + 6 + mh <= window.innerHeight - 10
          ? r.bottom + 6 : Math.max(10, r.top - mh - 6)) + 'px';
      }
      return;
    }
    if ((el = e.target.closest('[data-app-state]'))) {
      stop(); closeAppMenus();
      setAppState(findApp(el.dataset.appId), el.dataset.appState);
      return;
    }
    if ((el = e.target.closest('[data-app-act]'))) {
      stop();
      var act = el.dataset.appAct, app = findApp(el.dataset.appId);
      var menu = el.closest('.app-menu');
      if (act === 'state' && menu) {
        menu.querySelector('.app-menu-main').hidden = true;
        menu.querySelector('.app-menu-states').hidden = false;
      } else if (act === 'back' && menu) {
        menu.querySelector('.app-menu-main').hidden = false;
        menu.querySelector('.app-menu-states').hidden = true;
      } else if (act === 'duplicate') {
        closeAppMenus();
        if (app) {
          var acopy = JSON.parse(JSON.stringify(app));
          acopy.id = uid('a'); acopy.src = 'local'; acopy.localEdit = true;
          acopy.status = 'applied'; acopy.appliedDate = todayKey();
          acopy.followUpDate = addDays(todayKey(), 4); acopy.created = now();
          acopy.log = [{ at: now(), text: 'Duplicated from ' + (app.title || 'application') }];
          stamp(acopy);
          store.items.apps = apps().concat([acopy]);
          save(); renderAll(); toast('اتنسخ التقديم — متابعته كمان ٤ أيام');
        }
      } else if (act === 'edit') {
        closeAppMenus(); openAppEdit(app);
      } else if (act === 'delete') {
        if (!el.dataset.confirm) {
          el.dataset.confirm = '1';
          el.textContent = 'Tap again to delete';
        } else {
          closeAppMenus(); deleteApp(app);
        }
      }
      return;
    }
    if (!e.target.closest('.app-menu')) closeAppMenus();
    if ((el = e.target.closest('[data-open-task]'))) {
      stop(); openTaskView(findTask(el.dataset.openTask));
      return;
    }
    /* applications */
    if ((el = e.target.closest('[data-app-sent]'))) {
      stop(); var a1 = findApp(el.dataset.appSent);
      if (a1) {
        a1.followUpDate = addDays(todayKey(), 4);
        a1.log = a1.log || []; a1.log.push({ at: now(), text: 'Follow-up sent' });
        stamp(a1); save(); renderAll(); toast('اتسجلت المتابعة — الجاية كمان ٤ أيام');
      }
      return;
    }
    if ((el = e.target.closest('[data-app-remind]'))) {
      stop(); var a2 = findApp(el.dataset.appRemind);
      if (a2) {
        if (!a2.followUpDate || a2.followUpDate <= todayKey()) a2.followUpDate = addDays(todayKey(), 3);
        a2.statusU = stampNow(); a2.localEdit = true;
        stamp(a2); save(); renderAll();
        toast('هنفكرك ' + fmtDay(a2.followUpDate));
      }
      return;
    }
    if ((el = e.target.closest('[data-app-draft]'))) {
      stop(); openAppSheet(findApp(el.dataset.appDraft), true);
      return;
    }
    if ((el = e.target.closest('[data-app-prep]'))) {
      stop(); openPrepSheet(findApp(el.dataset.appPrep));
      return;
    }
    if ((el = e.target.closest('[data-app-edit]'))) {
      stop(); openAppEdit(findApp(el.dataset.appEdit));
      return;
    }
    if ((el = e.target.closest('[data-app-open]'))) {
      stop(); openAppSheet(findApp(el.dataset.appOpen), false);
      return;
    }
    if ((el = e.target.closest('#appFilterPanel button, #appFilterPanel .chip'))) {
      var fl = el.textContent.trim().replace(/\d+$/, '').trim();
      if (['All', 'Follow up', 'Waiting', 'Interview', 'Rejected'].indexOf(fl) >= 0) jobFilter.status = fl;
      else if (['SOC', 'IT Support'].indexOf(fl) >= 0) jobFilter.type = fl;
      setTimeout(applyJobFilter, 30);
      return;
    }
    /* courses */
    if ((el = e.target.closest('[data-course-detail-back]'))) {
      stop(); closeCourseDetail();
      return;
    }
    if ((el = e.target.closest('[data-course-open]'))) {
      stop(); openCourseDetail(el.dataset.courseOpen);
      return;
    }
    if ((el = e.target.closest('[data-course-head]'))) {
      stop();
      openCourseId = openCourseId === el.dataset.courseHead ? null : el.dataset.courseHead;
      renderCourses();
      return;
    }
    if ((el = e.target.closest('[data-lesson-toggle]'))) {
      stop();
      var lp = el.dataset.lessonToggle.split('|');
      var course = findCourse(lp[0]);
      var item = course && (course.items || []).filter(function (i) { return i.id === lp[1]; })[0];
      if (item) {
        setLessonDone(course, item, !item.done);
        save(); renderAll();
        toast(item.done ? 'الدرس خلص — والتاسك اتزامنت' : 'رجعنا الدرس');
      }
      return;
    }
    if ((el = e.target.closest('[data-lesson-open]'))) {
      stop();
      var op = el.dataset.lessonOpen.split('|');
      var oc = findCourse(op[0]);
      var oit = oc && (oc.items || []).filter(function (i) { return i.id === op[1]; })[0];
      var ourl = oit && (oit.url || oit.link);
      if (ourl && /^https?:\/\//.test(ourl)) {
        if (oit.posSec) ourl += (ourl.indexOf('?') >= 0 ? '&' : '?') + 't=' + oit.posSec;
        window.open(ourl, '_blank');
      } else toast('الدرس دا مالوش لينك فيديو محفوظ');
      return;
    }
    if ((el = e.target.closest('[data-lesson-task]'))) {
      stop();
      var tp = el.dataset.lessonTask.split('|');
      var c2 = findCourse(tp[0]);
      var it2 = c2 && (c2.items || []).filter(function (i) { return i.id === tp[1]; })[0];
      if (c2 && it2) {
        var exists = store.tasks.some(function (t) { return t.trackItemId === it2.id && !t.done; });
        if (exists) { toast('هي أصلًا في تاسكات النهاردة'); return; }
        addTask({ title: c2.title + (itemTitle(it2) ? ' — ' + itemTitle(it2) : ''), tag: c2.title, est: 45, trackCourseId: c2.id, trackItemId: it2.id });
        toast('نزلت في تاسكات النهاردة');
      }
      return;
    }
    if ((el = e.target.closest('[data-course-resume]'))) {
      stop();
      var c3 = findCourse(el.dataset.courseResume);
      if (c3) {
        var next = nextLesson(c3);
        var linkedTask = next && store.tasks.filter(function (t) { return t.trackItemId === next.id && !t.done; })[0];
        startFocus(linkedTask || { id: '', title: c3.title + (next && itemTitle(next) ? ' — ' + itemTitle(next) : '') }, suggestedMin());
        if (next && next.url) {
          var url = next.url + (next.posSec ? (next.url.indexOf('?') >= 0 ? '&' : '?') + 't=' + next.posSec : '');
          window.open(url, '_blank');
        }
      }
      return;
    }
    if ((el = e.target.closest('[data-comp-add]'))) {
      stop();
      var c4 = findCourse(el.dataset.compAdd);
      var input = $('[data-comp-input="' + el.dataset.compAdd + '"]');
      var text = input ? input.value.trim() : '';
      if (!text) { toast('اكتب النوت الأول'); return; }
      if (c4) {
        var cur = nextLesson(c4) || (c4.items || [])[0];
        if (!cur) { c4.companionNotes = c4.companionNotes || []; c4.companionNotes.push({ id: uid('cn'), sec: 0, text: text, at: now() }); }
        else { cur.notes = cur.notes || []; cur.notes.push({ id: uid('cn'), sec: cur.posSec || 0, text: text, at: now() }); }
        if (cur) touchLesson(c4, cur); else touchCourseMeta(c4);
        save(); renderAll(); toast('النوت اتحفظت جنب الدرس');
      }
      return;
    }
    if ((el = e.target.closest('[data-book-add]'))) {
      stop();
      var c5 = findCourse(el.dataset.bookAdd);
      var pagesInput = $('[data-book-pages="' + el.dataset.bookAdd + '"]');
      var pages = parseInt(pagesInput && pagesInput.value, 10);
      if (!pages || pages < 1) { toast('اكتب قريت كام صفحة'); return; }
      if (c5) {
        c5.pagesDone = Math.min(c5.pagesTotal || 99999, (c5.pagesDone || 0) + pages);
        reconcileTaskCourseLinks();
        c5.pageLog = c5.pageLog || []; c5.pageLog.push({ at: now(), pages: pages });
        touchCoursePages(c5); save(); renderAll(); toast('اتسجلت ' + pages + ' صفحة');
      }
      return;
    }
    if ((el = e.target.closest('#rotSourcesToggle'))) {
      stop();
      var rotBox = $('#rotSources'), rotBody = $('#rotSourcesBody');
      if (rotBox && rotBody) {
        var rotOpen = rotBody.hidden;
        rotBody.hidden = !rotOpen;
        rotBox.classList.toggle('open', rotOpen);
        el.setAttribute('aria-expanded', rotOpen ? 'true' : 'false');
      }
      return;
    }
    if ((el = e.target.closest('[data-course-daily-real]'))) {
      stop();
      var cc = findCourse(el.dataset.courseDailyReal);
      if (cc) {
        if (cc.dailyTrack != null) cc.dailyTrack = null;
        else {
          var maxT = Math.max.apply(null, courses().map(function (x) { return x.dailyTrack == null ? -1 : x.dailyTrack; }).concat([-1]));
          cc.dailyTrack = maxT + 1;
        }
        cc.dailyU = stampNow(); touchCourseMeta(cc); ensureRotation(); save(); renderAll();
        toast(cc.dailyTrack != null ? 'دخل دوران Daily' : 'خرج من دوران Daily');
      }
      return;
    }
    if ((el = e.target.closest('[data-course-del-real]'))) {
      stop();
      var cd = findCourse(el.dataset.courseDelReal);
      if (cd) {
        if (detailCourseId === cd.id) detailCourseId = null;
        store.items.courses = courses().filter(function (x) { return x.id !== cd.id; });
        tomb('cdel', cd.id); save(); renderAll(); toast('اتمسح الكورس');
      }
      return;
    }
    if ((el = e.target.closest('[data-course-edit-real]'))) {
      stop(); openCourseSheet(findCourse(el.dataset.courseEditReal));
      return;
    }
    if ((el = e.target.closest('[data-open-session-history]'))) {
      stop(); openSessionSheet();
      return;
    }
    /* drafts */
    if ((el = e.target.closest('[data-draft-photo]'))) {
      stop(); openPhotoViewer(draftPhoto(findDraft(el.dataset.draftPhoto)));
      return;
    }
    if ((el = e.target.closest('[data-draft-newcat]'))) {
      stop(); openNewDraftCatSheet(); return;
    }
    if ((el = e.target.closest('[data-draft-delcat]'))) {
      stop(); deleteDraftCat(el.dataset.draftDelcat); return;
    }
    if ((el = e.target.closest('[data-draft-filter]'))) {
      stop(); draftFilter = el.dataset.draftFilter; renderDrafts();
      return;
    }
    if ((el = e.target.closest('[data-draft-id]'))) {
      stop(); openDraftSheet(findDraft(el.dataset.draftId));
      return;
    }
    /* daily folds: mood, quiz/piles, lessons, close */
    if ((el = e.target.closest('[data-mood-toggle]'))) {
      stop();
      var hero = el.closest('.daily-hero');
      if (hero) { hero.classList.toggle('mood-open'); el.setAttribute('aria-expanded', hero.classList.contains('mood-open')); }
      return;
    }
    if ((el = e.target.closest('[data-daily-more]'))) {
      stop();
      var rec = el.closest('.daily-recall');
      if (rec) { rec.classList.toggle('more-open'); el.setAttribute('aria-expanded', rec.classList.contains('more-open')); }
      return;
    }
    if ((el = e.target.closest('[data-daily-fold]'))) {
      stop();
      var body = document.getElementById(el.dataset.dailyFold);
      if (body) {
        body.classList.toggle('open');
        el.classList.toggle('open', body.classList.contains('open'));
        el.setAttribute('aria-expanded', body.classList.contains('open'));
      }
      return;
    }
    /* daily grade */
    if ((el = e.target.closest('#qaCard .grade button'))) {
      stop();
      var qaCard = $('#qaCard');
      var note = dailyItems().filter(function (d) { return d.id === (qaCard && qaCard.dataset.noteId); })[0];
      if (note) {
        var grade = (el.dataset.grade || el.textContent).toLowerCase();
        gradeNote(note, grade.indexOf('again') >= 0 ? 'again' : grade.indexOf('hard') >= 0 ? 'hard' : 'got');
        recallIdx = 0; renderAll();
        toast(grade.indexOf('again') >= 0 ? 'غلطة متسجلة — هترجع بكرة، وبعدها بـ٣ أيام، وبعد أسبوع'
          : 'اتسجلت — هترجعلك في معادها');
      } else toast('مفيش نوت مستنية دلوقتي');
      return;
    }
    if ((el = e.target.closest('#moodRow button'))) {
      var moodName = el.textContent.trim();
      settings().moodByDay = settings().moodByDay || {};
      settings().moodByDay[todayKey()] = moodName;
      stampSettingDay('moodByDay', todayKey());
      save();
      setTimeout(renderDaily, 60);
      return; /* let preview paint verdict */
    }
    if ((el = e.target.closest('#journalSave'))) {
      stop();
      var journal = $('#journalText');
      var line = journal ? journal.value.trim() : '';
      settings().dayCloses = settings().dayCloses || {};
      settings().dayCloses[todayKey()] = line;
      stampSettingDay('dayCloses', todayKey());
      save(); renderAll();
      toast(line ? 'اتحفظ سطر النهاردة' : 'مسحنا سطر النهاردة');
      return;
    }
    /* sheets: capture / new task / templates / goal / new app / profile */
    if ((el = e.target.closest('#captureSave'))) {
      stop();
      var kind = segValue('#captureSeg') || 'Task';
      var capText = ($('#captureText') || {}).value || '';
      capText = capText.trim();
      if (!capText) { toast('اكتب أو قول حاجة الأول'); return; }
      if (kind === 'Task') {
        var capParsed = parseTaskSentence(capText);
        addTask({ title: capParsed.title || capText, tag: 'Captured',
          est: capParsed.est || 25, date: capParsed.date || todayKey(),
          time: capParsed.time || '', remind: capParsed.time ? 'start' : '' });
      }
      else if (kind === 'Draft') {
        var catEl = $('#captureCat .on-v, #captureCat .on');
        addDraft(capText, catEl ? catEl.textContent.trim() : 'Later');
        save(); renderAll();
      } else { addDailyNote(capText); save(); renderAll(); }
      var ct2 = $('#captureText'); if (ct2) ct2.value = '';
      var ch = $('#captureParse'); if (ch) { ch.textContent = ''; ch.classList.remove('on'); }
      closeSheets();
      toast('اتحفظت في ' + (kind === 'Task' ? 'التاسكات' : kind === 'Draft' ? 'الدرافتس' : 'الديلي'));
      return;
    }
    if ((el = e.target.closest('#addTask'))) {
      stop();
      var rawTitle = (($('#taskTitle') || {}).value || '').trim();
      if (!rawTitle) { toast('سمّي التاسك الأول'); return; }
      var parsed = parseTaskSentence(rawTitle);
      var title = parsed.title || rawTitle;
      var track = segValue('#trackChips') || 'General';
      var dur = chipMinutes(segValue('#durChips'), 25);
      var dayPick = segValue('#daySeg') || 'Today';
      var date = parsed.date || (dayPick === 'Tomorrow' ? addDays(todayKey(), 1)
        : dayPick === 'Today' ? todayKey()
        : (($('#taskDate') || {}).value || todayKey()));
      var stepsText = (($('#taskSteps') || {}).value || '').trim();
      var subs = stepsText ? stepsText.split('\n').map(function (s) { return s.trim(); }).filter(Boolean)
        .map(function (s) { return { id: uid('s'), title: s, done: false }; }) : [];
      var prioText = segValue('#prioSeg, #prioChips');
      var remPick = segValue('#newRem') || '';
      var repPick = segValue('#newRep') || '';
      addTask({
        title: title, tag: track, est: parsed.est || dur, date: date, subs: subs,
        time: parsed.time || '',
        remind: /none/i.test(remPick) ? 'none' : /15m/i.test(remPick) ? '15m'
          : /tonight/i.test(remPick) ? 'tonight21' : (parsed.time ? 'start' : ''),
        repeat: /daily/i.test(repPick) ? 'daily' : /weekday/i.test(repPick) ? 'weekdays'
          : /weekly/i.test(repPick) ? 'weekly' : 'never',
        notes: (($('#taskNotes') || {}).value || '').trim(),
        prio: /high/i.test(prioText) ? 'high' : /low/i.test(prioText) ? 'low' : 'medium'
      });
      ['#taskTitle', '#taskSteps', '#taskNotes'].forEach(function (s) { var i = $(s); if (i) i.value = ''; });
      var th = $('#taskParse'); if (th) { th.textContent = ''; th.classList.remove('on'); }
      closeSheets();
      toast('التاسك نزلت ' + (parsed.label || (date === todayKey() ? 'النهاردة' : fmtDay(date))));
      return;
    }
    if ((el = e.target.closest('#templateList [data-template]'))) {
      stop();
      var templates = {
        'Deep day': [['Lesson — deep block', 'Study', 45], ['Lesson — second block', 'Study', 45], ['Book — tonight chapter', 'Book', 30]],
        'Light day': [['One lesson, easy pace', 'Study', 25], ['English — 20 new words', 'English', 15]],
        'SOC day': [['SOC — Splunk search practice', 'SOC', 45], ['SOC — phishing triage drill', 'SOC', 30], ['Write up what you learned', 'SOC', 15]],
        'Review day': [['Daily — weakest notes first', 'Daily', 20], ['Daily — recall quiz', 'Daily', 10], ['Daily — one line for today', 'Daily', 5]]
      };
      var rows = templates[el.dataset.template] || [];
      var nt2 = nextTask();
      rows.forEach(function (r, i) {
        addTaskSilent({ title: i === 0 && nt2 ? nt2.title : r[0], tag: r[1], est: r[2] });
      });
      save(); renderAll(); closeSheets();
      toast(el.dataset.template + ' اترتبت لنهاردة');
      return;
    }
    if ((el = e.target.closest('#goalSave'))) {
      stop();
      var goalCustom = parseInt((($('#goalCustom') || {}).value || ''), 10);
      var sessCustom = parseInt((($('#sessionCustom') || {}).value || ''), 10);
      settings().dayGoalMin = Math.max(10, Math.min(600, goalCustom || chipMinutes(segValue('#goalChips'), goalMin())));
      settings().sessionMin = Math.max(1, Math.min(240, sessCustom || chipMinutes(segValue('#sessionChips'), sessionMin())));
      settings().goalMin = settings().sessionMin;
      stampSetting('dayGoalMin'); stampSetting('sessionMin'); stampSetting('goalMin');
      save(); renderAll(); closeSheets();
      toast('الهدف ' + fmtMin(goalMin()) + ' والسيشن ' + sessionMin() + ' دقيقة');
      return;
    }
    if ((el = e.target.closest('#appSave'))) {
      stop();
      var role = (($('#appRole') || {}).value || '').trim();
      var company = (($('#appCompany') || {}).value || '').trim();
      if (!role && !company) { toast('اكتب الدور أو الشركة'); return; }
      var dup = apps().some(function (a) {
        return (a.title || '').toLowerCase() === (company ? company + ' — ' + role : role).toLowerCase();
      });
      if (dup) { toast('دي متسجلة قبل كده — ما تقدمش مرتين'); return; }
      var cv = segValue('#appCv') || (appType({ title: role }) === 'SOC' ? 'SOC CV' : 'IT CV');
      var followDays = parseInt((($('#appFollow') || {}).value || ''), 10) || 4;
      store.items.apps.unshift(stamp({
        id: uid('a'), title: company ? company + ' — ' + role : role, sub: company,
        method: cv, status: 'applied', progress: 0, type: 'job', created: now(),
        appliedDate: todayKey(), followUpDate: addDays(todayKey(), followDays),
        src: 'mine', url: (($('#appLink') || {}).value || '').trim(), log: [{ at: now(), text: 'Applied with ' + cv }]
      }));
      save(); renderAll(); closeSheets();
      toast('اتسجلت — المتابعة ' + fmtDay(addDays(todayKey(), followDays)));
      return;
    }
    if ((el = e.target.closest('#editProfileSave'))) {
      stop();
      prefs.name = (($('#editName') || {}).value || prefs.name || 'Yousef').trim();
      prefs.role = (($('#editRole') || {}).value || '').trim();
      prefs.line = (($('#editLine') || {}).value || '').trim();
      savePrefs(); renderAll(); closeSheets();
      toast('البروفايل اتحفظ');
      return;
    }
    if ((el = e.target.closest('#courseAdd'))) {
      stop(); submitCourseAdd();
      return;
    }
    /* start picker */
    if ((el = e.target.closest('#pickerStart'))) {
      stop();
      var picked = $('#pickTasks .on, #pickTasks [aria-pressed="true"]');
      var pickedTitle = picked ? picked.textContent.trim() : '';
      var task3 = store.tasks.filter(function (t) { return !t.done && pickedTitle.indexOf(t.title) >= 0; })[0] || nextTask();
      var custom = parseInt((($('#pickCustom') || {}).value || ''), 10);
      var mins = custom || chipMinutes(segValue('#pickDur'), suggestedMin());
      closeSheets();
      startFocus(task3, mins);
      return;
    }
    if ((el = e.target.closest('.cc-start'))) {
      stop();
      if (store.live) {
        if (store.live.paused) resumeFocus();
        openFocusUI(); return;
      }
      /* let preview open the picker, but prefill real tasks */
      fillStartPicker();
      if (window.__openSheet) window.__openSheet('startpicker');
      return;
    }
    /* focus controls */
    if ((el = e.target.closest('[data-focus-close]'))) {
      /* the X (and the ✓ beside play): leave the focus screen and
         land back on the page underneath — the session itself is
         untouched, running or paused exactly as it was. This was
         only bound in the preview script, which bails out when the
         backend owns focus, so the X did nothing at all
         (his screenshot 2026-12-21). */
      stop(); closeFocusUI();
      return;
    }
    if ((el = e.target.closest('#focusMain'))) {
      stop();
      if (!store.live) startFocus(nextTask(), suggestedMin());
      else if (store.live.paused) resumeFocus();
      else pauseFocus();
      return;
    }
    if ((el = e.target.closest('#focusEndEarly, #npEnd'))) {
      stop(); endFocus(false); closeFocusUI();
      return;
    }
    if ((el = e.target.closest('#npPause'))) {
      stop();
      if (store.live) store.live.paused ? resumeFocus() : pauseFocus();
      return;
    }
    if ((el = e.target.closest('#focusPlus5'))) {
      stop();
      if (store.live) {
        store.live.totalMs += 5 * 60000; touchLive();
        save(); syncLiveNow(); nativeFocusSync(); renderFocusUI(); toast('زودنا ٥ دقايق');
      }
      return;
    }
    if ((el = e.target.closest('#focusQueueMore'))) {
      stop(); fqShowAll = !fqShowAll; lastQueueSig = ''; renderFocusQueue();
      return;
    }
    if ((el = e.target.closest('#focusDoneNext'))) {
      stop(); finishFocusTaskAndNext();
      return;
    }
    if ((el = e.target.closest('[data-focus-switch]'))) {
      stop();
      var swTask = findTask(el.dataset.focusSwitch);
      if (swTask && store.live) {
        switchFocusTask(swTask);
        toast('بدّلنا على: ' + swTask.title + ' — السيشن مكملة من غير ما تقف');
      }
      return;
    }
    if ((el = e.target.closest('#focusShareDay'))) {
      stop(); guard('shareDay', function () { shareDayImage('share'); });
      return;
    }
    if ((el = e.target.closest('#focusSaveDay'))) {
      stop(); guard('saveDay', function () { shareDayImage('save'); });
      return;
    }
    if ((el = e.target.closest('#focusDistract'))) {
      stop();
      store.distractions = store.distractions || [];
      store.distractions.push({ at: now(), taskId: store.live ? store.live.taskId : '' });
      save(); toast('اتسجلت — ارجع للسيشن، ما وقفناش الوقت');
      return;
    }
    if ((el = e.target.closest('#focusNoteAdd'))) {
      stop();
      var noteInput = $('#focusNote');
      var noteText = noteInput ? noteInput.value.trim() : '';
      if (!noteText) return;
      var liveTask = store.live && findTask(store.live.taskId);
      var course6 = liveTask && liveTask.trackCourseId ? findCourse(liveTask.trackCourseId) : null;
      if (course6) {
        var curItem = (course6.items || []).filter(function (i) { return i.id === liveTask.trackItemId; })[0];
        if (curItem) {
          curItem.notes = curItem.notes || [];
          curItem.notes.push({ id: uid('cn'), sec: liveElapsedSecs(), text: noteText, at: now() });
          touchLesson(course6, curItem);
        }
      } else addDraft(noteText, 'Study');
      if (noteInput) noteInput.value = '';
      save(); renderAll(); toast('النوت اتحفظت');
      return;
    }
    /* daily history: real days, never the preview's three */
    if ((el = e.target.closest('#histOlder, #histNewer, #histEdit'))) {
      stop();
      var hdays = historyDays(), hidx = hdays.indexOf(histKey);
      if (el.id === 'histOlder' && hidx >= 0 && hidx < hdays.length - 1) histKey = hdays[hidx + 1];
      else if (el.id === 'histNewer' && hidx > 0) histKey = hdays[hidx - 1];
      else if (el.id === 'histEdit') { openHistoryEdit(); return; }
      renderHistory();
      return;
    }
    /* profile: real stats, month days, achievements */
    if ((el = e.target.closest('[data-screen="profile"] [data-pstat]'))) {
      stop();
      toast({
        freezes: freezesLeft() + ' freezes banked — a missed day won\'t break the streak',
        longest: 'Longest streak: ' + longestStreak() + ' days',
        goalpct: 'Goal hit ' + goalHitLast7() + ' of the last 7 days',
        besthour: bestFocusHour() === null ? 'لسه بنتعلم وقت تركيزك من سيشنزك الحقيقية'
          : 'You focus best around ' + hourLabel(bestFocusHour())
      }[el.dataset.pstat] || '');
      return;
    }
    if ((el = e.target.closest('[data-screen="profile"] [data-pday]'))) {
      stop();
      var nowD2 = new Date();
      var pkey = el.dataset.pkey || (nowD2.getFullYear() + '-' + pad(nowD2.getMonth() + 1) + '-' + pad(+el.dataset.pday));
      toast(fmtDay(pkey) + ' · ' + fmtMin(studiedMinOn(pkey)) + ' studied · ' +
        doneTasksOn(pkey).length + ' tasks done');
      return;
    }
    if ((el = e.target.closest('[data-screen="profile"] .ach .row'))) {
      stop(); openAchievementsSheet(); return;
    }
    if ((el = e.target.closest('[data-screen="profile"] .stats > button'))) {
      stop();
      var statLabel = (el.querySelector('span:last-child') || {}).textContent || '';
      if (/streak/.test(statLabel)) openCalendarPage(todayKey());
      else if (/days studied/.test(statLabel)) openWeeklySheet();
      else openSessionSheet();
      return;
    }
    if ((el = e.target.closest('[data-screen="profile"] .sec button'))) {
      if (el.textContent.trim() === 'See all') { stop(); openAchievementsSheet(); return; }
    }
    /* phone report + watch: real state only */
    if ((el = e.target.closest('[data-xset="phonereport"]'))) {
      stop(); openPhoneSheet(); return;
    }
    /* notifications */
    if ((el = e.target.closest('[data-notif-go]'))) {
      stop();
      var read = readNotifIds(); read[el.dataset.notifId] = now();
      try { localStorage.setItem('wia.v3.notifRead', JSON.stringify(read)); } catch (_) {}
      renderNotifs();
      var panel = $('#notifPanel');
      if (panel) { panel.classList.remove('on'); panel.hidden = true; }
      var nscrim = $('#scrim'); if (nscrim) nscrim.classList.remove('on');
      if (el.dataset.notifOpen) handleOpenRoute(el.dataset.notifOpen);
      else {
        var navBtn = $('.bottomnav [data-go="' + el.dataset.notifGo + '"], [data-go="' + el.dataset.notifGo + '"]');
        if (navBtn) navBtn.click();
      }
      return;
    }
    if ((el = e.target.closest('#notifMarkAll'))) {
      stop();
      var readAll = readNotifIds();
      notifItems().forEach(function (n) { readAll[n.id] = now(); });
      try { localStorage.setItem('wia.v3.notifRead', JSON.stringify(readAll)); } catch (_) {}
      renderNotifs(); renderProfile();
      return;
    }
    if ((el = e.target.closest('#setShield, #shieldToggle'))) {
      /* shield on/off was never persisted: every restart reset it
         to on with all apps picked, whatever he had chosen */
      setTimeout(function () {
        var S = window.__settingsState || {};
        prefs.shieldOn = S.shield !== false;
        savePrefs(); save(); syncShield(true); renderAll();
      }, 30);
      return;
    }
    if ((el = e.target.closest('[data-s-toggle^="shield:"]'))) {
      setTimeout(function () {
        var S = window.__settingsState || {};
        prefs.shieldMode = S.shieldMode === 'strict' ? 'strict' : 'gentle';
        prefs.shieldBreak = S.shieldBreak !== false;
        savePrefs(); save(); syncShield(true);
      }, 30);
      return;
    }
    if ((el = e.target.closest('[data-s-toggle^="app:"]'))) {
      setTimeout(function () {
        var S = window.__settingsState || {};
        var prevShield = prefs.shieldApps || {};
        prefs.shieldApps = Object.assign({}, S.shieldApps || {});
        prefs.shieldAppsU = prefs.shieldAppsU || {};
        Object.keys(prefs.shieldApps).forEach(function (app) {
          if (!!prevShield[app] !== !!prefs.shieldApps[app])
            prefs.shieldAppsU[app] = stampNow();
        });
        savePrefs(); save(); syncShield(true);
      }, 30);
      return;
    }
    if ((el = e.target.closest('#setSmart, #notifToggle'))) {
      setTimeout(function () {
        prefs.smartNotif = el.classList.contains('on');
        savePrefs(); save(); renderAll();
      }, 30);
      return;
    }
    /* settings persistence */
    if ((el = e.target.closest('[data-x-toggle], [data-setting]'))) {
      var key = el.dataset.xToggle || el.dataset.setting;
      setTimeout(function () {
        prefs['toggle:' + key] = el.classList.contains('on');
        if (key === 'Energy check') prefs.energyCheck = el.classList.contains('on');
        if (key === 'Tap feedback') prefs.haptics = el.classList.contains('on');
        savePrefs(); save(); renderAll();
      }, 30);
      return; /* preview toggles the class + toast */
    }
    if ((el = e.target.closest('[data-xset]'))) {
      var act = el.dataset.xset;
      if (act === 'testnotif') { stop(); testNotification(); return; }
      if (act === 'restore') { stop(); pickRestoreFile(); return; }
      if (act === 'wipeall') {
        stop();
        if (window.confirm('تمسح كل البيانات وتبدأ من الصفر؟\nالتاسكات والكورسات والدرافتس والتقديمات والستريك كله هيتمسح.')) {
          wipeAllData(true);
          setTimeout(function () { location.reload(); }, 350);
        }
        return;
      }
      if (act === 'watchsync') {
        stop();
        var bub2 = capPlugin('DuckBubble');
    if (bub2 && bub2.status) bub2.status().then(function (r) {
      if (r && r.shotAccess !== undefined)
        applyPermState({ 'Screenshot (no dialog)': !!r.shotAccess });
    }).catch(function () {});
    var hp = capPlugin('HealthState');
        if (hp && hp.requestHealthPermissions) {
          hp.requestHealthPermissions().then(function () { return refreshHealth(true); })
            .then(function () { renderAll(); toast(sleepMin() ? 'اتزامنت — التحليل شغال في الخلفية' : 'لسه مفيش بيانات نوم'); })
            .catch(function () { toast('اسمح لـ Health Connect الأول'); });
        } else { refreshHealth(true).then(function () { renderAll(); }); toast('المزامنة من الساعة على الموبايل'); }
        return;
      }
      if (act === 'update') {
        stop(); checkUpdate(true);
        return;
      }
      if (act === 'quiet' || act === 'times') {
        setTimeout(function () {
          var qf = $('#qFrom'), qt = $('#qTo'), td = $('#tDaily'), tw = $('#tWeekly'), tm = $('#tMorning');
          if (qf) qf.value = prefs.quietFrom || '05:00';
          if (qt) qt.value = prefs.quietTo || '16:00';
          if (tm) tm.value = (prefs.morningAt && prefs.morningAt !== '09:30') ? prefs.morningAt : '16:00';
          if (td) td.value = prefs.dailyReminderAt || '21:00';
          if (tw) tw.value = prefs.weeklyAt || '21:45';
        }, 60);
      }
      return; /* break/quiet/times/shield sheets: preview opens, we persist on save below */
    }
    if ((el = e.target.closest('#breakSave'))) {
      var bv = segValue('#breakChips');
      if (bv) { settings().shortBreakMin = chipMinutes(bv, 5); stampSetting('shortBreakMin'); save(); }
      return;
    }
    if ((el = e.target.closest('#qSave'))) {
      prefs.quietFrom = ($('#qFrom') || {}).value || prefs.quietFrom;
      prefs.quietTo = ($('#qTo') || {}).value || prefs.quietTo;
      prefs.awakeQuietV1 = true;
      normalizeAwakeQuiet();
      savePrefs(); save();
      return;
    }
    if ((el = e.target.closest('#tSave'))) {
      prefs.morningAt = ($('#tMorning') || {}).value || prefs.morningAt;
      prefs.dailyReminderAt = ($('#tDaily') || {}).value || prefs.dailyReminderAt;
      prefs.weeklyAt = ($('#tWeekly') || {}).value || prefs.weeklyAt;
      savePrefs(); save();
      return;
    }
    if ((el = e.target.closest('[data-perm]'))) {
      stop(); requestPermission(el.dataset.perm, el);
      return;
    }
    if ((el = e.target.closest('[data-import-data]'))) { stop(); pickRestoreFile(); return; }
    /* data rows by label */
    var row = e.target.closest('.row, .oneline');
    if (row) {
      var h4 = row.querySelector('h4');
      var label = h4 ? h4.textContent.trim() : '';
      if (label === 'Backup & export') { stop(); downloadBackup(); return; }
      if (label === 'Server backups') { stop(); openServerBackupsSheet(); return; }
      if (label === 'Sync key') { stop(); openSyncSheet(); return; }
      if (label === 'Import my data' || label === 'Restore backup') { stop(); pickRestoreFile(); return; }
      if (label === 'Archive' || label === 'Archived drafts') { stop(); openArchiveSheet(); return; }
      if (label === 'Weekly review') { stop(); openWeeklySheet(); return; }
      if (label === 'Achievements' || label === 'See all') { stop(); openAchievementsSheet(); return; }
      if (label === 'Phone report' || label === 'Phone & distraction report') { stop(); openPhoneSheet(); return; }
      if (label === 'Samsung Watch') {
        stop();
        refreshHealth(true).then(function () {
          renderAll();
          var at = watchSyncLabel();
          toast(at ? 'الساعة متزامنة ' + at : 'لسه مفيش مزامنة من الساعة — اسمح لـ Health Connect');
        });
        return;
      }
    }
    /* duck-card time area + Settings row: the one Goal popup */
    if ((el = e.target.closest('#goalChips .chip'))) { var gc = $('#goalCustom'); if (gc) gc.value = ''; }
    if ((el = e.target.closest('#sessionChips .chip'))) { var sc = $('#sessionCustom'); if (sc) sc.value = ''; }
    if ((el = e.target.closest('[data-open-sheet="goal"]'))) {
      stop();
      [['#goalChips', '#goalCustom', goalMin()], ['#sessionChips', '#sessionCustom', sessionMin()]].forEach(function (cfg) {
        var matched = false;
        $$(cfg[0] + ' .chip').forEach(function (c) {
          var on = Number(c.dataset.min) === cfg[2];
          c.classList.toggle('on-v', on);
          if (on) matched = true;
        });
        var inp = $(cfg[1]); if (inp) inp.value = matched ? '' : cfg[2];
      });
      if (window.__openSheet) window.__openSheet('goal');
      return;
    }
    /* calendar: week card / icon / old sheet entry open the big page */
    if ((el = e.target.closest('[data-calpage-back]'))) { stop(); closeCalendarPage(); return; }
    if ((el = e.target.closest('[data-calpage-prev]'))) { stop(); calMonthOffset--; renderCalendarPage(); return; }
    if ((el = e.target.closest('[data-calpage-next]'))) { stop(); calMonthOffset++; renderCalendarPage(); return; }
    if ((el = e.target.closest('[data-calpage-today]'))) { stop(); openCalendarPage(todayKey()); return; }
    if ((el = e.target.closest('[data-calpage-day]'))) {
      stop(); calSelKey = el.dataset.calpageDay; renderCalendarPage(); return;
    }
    if ((el = e.target.closest('[data-cal-open], [data-open-sheet="calendar"]'))) {
      stop(); openCalendarPage(todayKey()); return;
    }
    if ((el = e.target.closest('[data-week-day]'))) {
      stop();
      if (Date.now() - weekSwipeAt < 350) return; /* that was a swipe */
      weekSelKey = el.dataset.weekDay; renderWeek(); return;
    }
    if ((el = e.target.closest('.weekcard'))) {
      stop(); openCalendarPage(todayKey()); return;
    }
    if ((el = e.target.closest('[data-cal-key]'))) {
      stop();
      $$('#calGrid button').forEach(function (x) { x.classList.remove('sel'); });
      el.classList.add('sel');
      var info = $('#calInfo');
      var ck = el.dataset.calKey;
      if (info) info.textContent = fmtDay(ck) + (ck === todayKey() ? ' — today' : '') +
        ' · ' + fmtMin(studiedMinOn(ck)) + ' studied · ' + dayState(ck);
      return;
    }
    if ((el = e.target.closest('#streakPill'))) {
      stop();
      toast('الستريك ' + streak() + ' يوم — يوم بيتحسب لو ذاكرت أي حاجة');
      return;
    }
    if ((el = e.target.closest('#freezePill'))) {
      stop();
      toast(freezesLeft() ? 'عندك ' + freezesLeft() + ' فريز — بيحفظ يوم فاتك من غير ما يكسر الستريك'
        : 'مفيش فريز دلوقتي — بييجي مع الاستمرار');
      return;
    }
    if ((el = e.target.closest('#heroSay'))) {
      el.dataset.userTouched = '1';
      var lines = SAY[mood()] || SAY.steady;
      el.textContent = lines[Math.floor(Math.random() * lines.length)];
      stop();
      return;
    }
    /* bubble on/off + widget add */
    if ((el = e.target.closest('#setBubbleSide button, #bubbleSide button'))) {
      setBubbleSide(el.dataset.bside);
      return;
    }
    if ((el = e.target.closest('#setBubbleStyle button, #bubbleStyle button'))) {
      setBubbleMenuStyle(el.dataset.bstyle);
      return;
    }
    if ((el = e.target.closest('#bubbleOnToggle, #setBubble'))) {
      setTimeout(function () { syncBubbleNative(el.classList.contains('on')); }, 40);
      return;
    }
    if ((el = e.target.closest('#widgetAdd'))) {
      stop();
      writeWidgetSummary();
      var onKind = $('#widgetKind .on'), onSize = $('#widgetSize .on');
      var kindKey = onKind ? onKind.dataset.wkind : 'today';
      var sizeKey = onSize ? onSize.dataset.wsize : '4x2';
      var kindName = { 'today': 'Today', 'list': 'List', 'counter': 'Counter',
        'quickadd': 'Quick add', 'live': 'Live' }[kindKey] || 'Today';
      var sizeName = sizeKey.replace('x', ' × ');
      var wb2 = capPlugin('WidgetBridge');
      if (isNative() && wb2 && wb2.requestPin) {
        wb2.requestPin({ widget: kindKey, size: sizeKey }).then(function (r) {
          if (r && r.requested) toast('اختار Add في النافذة اللي هتطلع عشان ويدجت ' + kindName + ' ' + sizeName + ' تنزل على شاشتك');
          else toast('دوس مطوّل على الشاشة الرئيسية، اختار Widgets وبعدين Where I\'m At — ' + kindName);
        }).catch(function () {
          toast('دوس مطوّل على الشاشة الرئيسية، اختار Widgets وبعدين Where I\'m At — ' + kindName);
        });
      } else {
        toast('الويدجت بتتزود من التطبيق على الموبايل');
      }
      return;
    }
    /* capture speak / screenshot */
    if ((el = e.target.closest('[data-capture-voice], #captureSpeak, .cap-speak'))) {
      stop(); captureVoice();
      return;
    }
    if ((el = e.target.closest('[data-capture-shot], #captureShot, .cap-shot'))) {
      stop(); captureScreenshot();
      return;
    }
  }, true);

  function fillStartPicker() {
    var box = $('#pickTasks'); if (!box) return;
    var open = openTasksOn(todayKey());
    var nt = nextTask();
    var rows = open.slice(0, 4).map(function (t) {
      return '<button type="button" class="pick-task' + (t === nt ? ' on' : '') + '" data-pick-task="' + t.id + '">' +
        '<span class="grow"><h4>' + esc(t.title) + '</h4><p>' + esc(t.tag || '') + (t.time ? ' · ' + t.time : '') + '</p></span>' +
        '<span class="pill">' + fmtMin(t.est || 25).toUpperCase() + '</span></button>';
    }).join('');
    rows += '<button type="button" class="pick-task' + (!open.length ? ' on' : '') + '" data-pick-task="">' +
      '<span class="grow"><h4>Free focus</h4><p>No task — just the timer and the duck</p></span></button>';
    box.innerHTML = rows;
    var energy = $('#pickerEnergy');
    if (energy) {
      var sl = sleepMin();
      var sug2 = analyzeSuggestion();
      energy.setAttribute('dir', 'rtl'); energy.setAttribute('lang', 'ar');
      energy.textContent = 'اقتراحي: سيشن ' + fmtArMin(suggestedMin()) + '، والنهاردة كله ' +
        fmtArMin(suggestedDayMin()) + ' على قد طاقتك.';
    }
    $$('#pickDur button, #pickDur .chip').forEach(function (b) {
      b.classList.toggle('on', chipMinutes(b.textContent, 0) === suggestedMin());
    });
  }
  document.addEventListener('click', function (e) {
    var pick = e.target.closest('[data-pick-task]');
    if (pick) {
      $$('#pickTasks .pick-task').forEach(function (x) { x.classList.toggle('on', x === pick); });
    }
  });

  function submitCourseAdd() {
    var link = (($('#courseLink') || {}).value || '').trim();
    var manualName = (($('#manualName') || {}).value || '').trim();
    var manualLessons = (($('#manualLessons') || {}).value || '').trim();
    var bookName = (($('#bookName') || {}).value || '').trim();
    var bookPages = parseInt((($('#bookPages') || {}).value || ''), 10);
    var dailyOn = !!($('#optDaily.on, #optDaily[aria-pressed="true"]'));
    var firstToToday = !!($('#optTask.on, #optTask[aria-pressed="true"]'));
    var course = null;
    if (bookName || (bookPages && !link && !manualName)) {
      course = stamp({
        id: uid('c'), title: bookName || 'Book', sub: '', status: 'active', progress: 0,
        type: 'book', link: '', items: [], pagesTotal: bookPages || 0, pagesDone: 0,
        bookPace: parseInt((($('#pagesPerDay') || {}).textContent || '8'), 10) || 8, created: now()
      });
      store.items.courses.unshift(course);
    } else if (manualName || manualLessons) {
      var detId2 = courseIdForLink(link);
      course = detId2 ? findCourse(detId2) : null;
      if (!course) course = stamp({
        id: detId2 || uid('c'), title: manualName || 'New course', sub: '', status: 'active', progress: 0,
        type: 'video', link: link,
        items: manualLessons.split('\n').map(function (s) { return s.trim(); }).filter(Boolean)
          .map(function (s) { return { id: uid('v'), title: s, done: false, notes: [] }; }),
        created: now()
      });
      if (courses().indexOf(course) < 0) store.items.courses.unshift(course);
    } else if (link) {
      var nameEl = $('#linkName');
      course = addCourseFromLink(link, nameEl ? nameEl.value.trim() : '');
    } else {
      toast('حط لينك أو اسم الكورس الأول');
      return;
    }
    if (dailyOn) {
      var maxTrack = Math.max.apply(null, courses().map(function (c) { return c.dailyTrack == null ? -1 : c.dailyTrack; }).concat([-1]));
      course.dailyTrack = maxTrack + 1;
    }
    detailCourseId = course.id;
    ensureRotation();
    if (firstToToday) {
      var first = courseItems(course)[0];
      if (first) addTaskSilent({
        title: course.title + (itemTitle(first) ? ' — ' + itemTitle(first) : ''), tag: course.title, est: 45
      });
      var created = store.tasks[store.tasks.length - 1];
      if (created && first) { created.trackCourseId = course.id; created.trackItemId = first.id; }
    }
    save(); renderAll();
    ['#courseLink', '#manualName', '#manualLessons', '#bookName', '#bookPages'].forEach(function (s) {
      var i = $(s); if (i) i.value = '';
    });
    toast('الكورس نزل في Tracks');
  }

  /* ── detail sheets (built in preview sheet style) ── */
  function makeSheet(id, title, sub) {
    var sheet = document.getElementById('sheet-' + id);
    if (!sheet) {
      sheet = document.createElement('div');
      sheet.className = 'sheet'; sheet.id = 'sheet-' + id;
      ($('.app') || document.body).appendChild(sheet);
    }
    sheet.innerHTML = '<div class="grab"></div><h3>' + esc(title) + '</h3>' +
      (sub ? '<p class="sub">' + esc(sub) + '</p>' : '') + '<div class="sheet-body"></div>';
    return sheet.querySelector('.sheet-body');
  }

  /* tapping a task card = read-only details; editing only via ⋮ → Edit */
  function openTaskView(t) {
    if (!t) return;
    if (!Array.isArray(t.subs)) t.subs = [];
    var subsDone = t.subs.filter(function (x) { return x.done; }).length;
    var studiedSecs = store.sessions.filter(function (x) { return x.taskId === t.id; })
      .reduce(function (a, x) { return a + (Number(x.secs) || 0); }, 0);
    var prioLabel = { low: 'Low', medium: 'Normal', high: 'High' }[t.prio || 'medium'] || 'Normal';
    var remLabel = { none: 'No reminder', start: 'At start', '15m': '15m before', '1h': '1h before', tonight21: 'Tonight 9pm' }[effectiveRemind(t)] || 'No reminder';
    var repLabel = { never: 'Once', daily: 'Daily', weekdays: 'Weekdays', weekly: 'Weekly', every3: 'Every 3 days' }[t.repeat || 'never'] || 'Once';
    var when = fmtDay(t.date || todayKey()) + (t.time ? ' · ' + t.time : '');
    var status = t.done ? 'Done' : (t.date && t.date < todayKey() ? 'Missed' : 'Open');
    function stat(val, label) {
      return '<div class="x-stat"><b>' + esc(val) + '</b><span>' + esc(label) + '</span></div>';
    }
    var body = makeSheet('taskview', 'Task details', (t.tag || 'General') + ' · ' + when);
    body.innerHTML =
      '<h4 class="tv-title">' + esc(t.title) + '</h4>' +
      '<div class="tv-chips"><span class="pill solid">' + esc(status) + '</span>' +
      '<span class="pill">' + esc(t.tag || 'General') + '</span>' +
      '<span class="pill">' + esc(prioLabel) + ' priority</span></div>' +
      '<div class="x-grid4">' +
      stat(fmtMin(t.est || 25), 'planned') +
      stat(studiedSecs ? fmtMin(Math.round(studiedSecs / 60)) : '0m', 'studied on it') +
      stat(t.subs.length ? subsDone + '/' + t.subs.length : '—', 'steps done') +
      stat(when.split(' · ')[0], t.time ? 'at ' + t.time : 'day') +
      '</div>' +
      (t.subs.length
        ? '<div class="field"><label>Steps · ' + subsDone + ' of ' + t.subs.length + '</label>' +
          '<div class="sub-bar tv-bar"><i style="width:' + Math.round(subsDone / t.subs.length * 100) + '%"></i></div>' +
          '<div class="x-steps">' + t.subs.map(function (x) {
            return '<div class="x-step tv-step' + (x.done ? ' done' : '') + '">' +
              '<span class="check"><svg class="ic" aria-hidden="true"><use href="#np-check"/></svg></span>' +
              '<span>' + esc(x.title) + '</span></div>';
          }).join('') + '</div></div>'
        : '') +
      (t.notes ? '<div class="field"><label>Note</label><p class="tv-note">' + esc(t.notes) + '</p></div>' : '') +
      '<div class="tv-rows">' +
      '<div><span>Track</span><b>' + esc(t.tag || 'General') + '</b></div>' +
      '<div><span>Date</span><b>' + esc(when) + '</b></div>' +
      '<div><span>Priority</span><b>' + esc(prioLabel) + '</b></div>' +
      '<div><span>Reminder</span><b>' + esc(remLabel) + '</b></div>' +
      '<div><span>Repeat</span><b>' + esc(repLabel) + '</b></div>' +
      '</div>' +
      '<div class="x-actions"><button type="button" class="mini hot" id="tvStart">Start focus</button>' +
      '<button type="button" class="mini" id="tvDone">' + (t.done ? 'Reopen' : 'Mark done') + '</button>' +
      '<button type="button" class="mini" id="tvEdit">Edit</button></div>';
    if (window.__openSheet) window.__openSheet('taskview');
    var tvId = t.id;
    $('#tvStart').onclick = function () { closeSheets(); startFocus(findTask(tvId) || t, suggestedMin()); };
    $('#tvDone').onclick = function () { var cur = findTask(tvId) || t; closeSheets(); setTaskDone(cur, !cur.done); };
    $('#tvEdit').onclick = function () { openTaskSheet(findTask(tvId) || t); };
  }
  function openTaskSheet(t) {
    if (!t) return;
    var taskId = t.id;
    function curTask() { var cur = findTask(taskId); if (cur) t = cur; return t; }
    if (!Array.isArray(t.subs)) t.subs = [];
    var remind = effectiveRemind(t);
    var repeat = t.repeat || 'never';
    var prio = t.prio || 'medium';
    function chips(id, options, current) {
      return '<div class="chips" id="' + id + '">' + options.map(function (o) {
        return '<button type="button" class="chip' + (o[0] === current ? ' on' : '') +
          '" data-val="' + o[0] + '" aria-pressed="' + (o[0] === current) + '">' + o[1] + '</button>';
      }).join('') + '</div>';
    }
    function field(label, inner) {
      return '<div class="field"><label>' + label + '</label>' + inner + '</div>';
    }
    var sub = (t.tag || 'General') + ' · ' + fmtDay(t.date || todayKey()) + (t.time ? ' · ' + t.time : '');
    var body = makeSheet('taskdetail', 'Edit task', sub);
    body.innerHTML =
      field('Title', '<input type="text" id="tdTitle" value="' + esc(t.title) + '">') +
      '<div class="field"><label>Steps</label><div class="x-steps" id="tdSteps"></div>' +
      '<div class="comp-add"><input type="text" id="tdStepNew" placeholder="Add a step…" aria-label="New step">' +
      '<button type="button" class="mini hot" id="tdStepAdd">Add</button></div></div>' +
      field('Note', '<textarea id="tdNotes" rows="2" placeholder="Anything to remember…">' + esc(t.notes || '') + '</textarea>') +
      '<div class="x-grid2"><div class="field" style="margin-top:0"><label>Date</label>' +
      '<input type="date" id="tdDate" value="' + (t.date || todayKey()) + '"></div>' +
      '<div class="field" style="margin-top:0"><label>Time</label>' +
      '<input type="time" id="tdTime" value="' + esc(t.time || '') + '"></div></div>' +
      field('Reminder', chips('tdRem', [['none', 'None'], ['start', 'At start'], ['15m', '15m before'],
        ['1h', '1h before'], ['tonight21', 'Tonight 9pm']], remind)) +
      field('Repeat', chips('tdRep', [['never', 'Once'], ['daily', 'Daily'],
        ['weekdays', 'Weekdays'], ['weekly', 'Weekly']], repeat)) +
      field('Priority', chips('tdPri', [['low', 'Low'], ['medium', 'Normal'], ['high', 'High']], prio)) +
      field('Postpone', '<div class="chips" id="tdPost">' +
        [['hour', 'In 1 hour'], ['tonight', 'Tonight'], ['tomorrow', 'Tomorrow'], ['nextweek', 'Next week']]
          .map(function (o) {
            return '<button type="button" class="chip" data-post="' + o[0] + '">' + o[1] + '</button>';
          }).join('') + '</div>') +
      '<div class="x-grid2"><div class="field" style="margin-top:0"><label>Minutes</label>' +
      '<input type="number" id="tdEst" value="' + (t.est || 25) + '"></div>' +
      '<div class="field" style="margin-top:0"><label>Track</label>' +
      '<input type="text" id="tdTag" value="' + esc(t.tag || '') + '"></div></div>' +
      '<button type="button" class="btn wide" id="tdSave" style="margin-top:12px">Save task</button>';
    if (window.__openSheet) window.__openSheet('taskdetail');

    /* steps tick/add persist immediately, same as ticking them in the list */
    function renderSteps() {
      curTask();
      var box = $('#tdSteps'); if (!box) return;
      box.innerHTML = t.subs.map(function (s) {
        return '<button type="button" class="x-step' + (s.done ? ' done' : '') + '" data-step="' + s.id +
          '" aria-pressed="' + !!s.done + '"><span class="check"><svg class="ic" aria-hidden="true">' +
          '<use href="#np-check"/></svg></span><span>' + esc(s.title) + '</span></button>';
      }).join('') || '<p class="small-note">No steps yet — break it down.</p>';
    }
    renderSteps();
    $('#tdSteps').onclick = function (e) {
      curTask();
      var b = e.target.closest && e.target.closest('[data-step]'); if (!b) return;
      var s = t.subs.filter(function (x) { return x.id === b.dataset.step; })[0];
      if (!s) return;
      s.done = !s.done; s.doneAt = s.done ? stampNow() : null; if (s.done) delete s.undoneAt; else s.undoneAt = stampNow(); s.u = stampNow(); stamp(t); save(); renderAll(); renderSteps(); buzz();
    };
    function addStep() {
      curTask();
      var input = $('#tdStepNew');
      var v = (input.value || '').trim(); if (!v) return;
      t.subs.push({ id: uid('s'), title: v, done: false });
      input.value = '';
      stamp(t); save(); renderAll(); renderSteps();
      input.focus();
    }
    $('#tdStepAdd').onclick = addStep;
    $('#tdStepNew').onkeydown = function (e) {
      if (e.key === 'Enter') { e.preventDefault(); addStep(); }
    };

    function bindChips(id, onPick) {
      var group = $('#' + id); if (!group) return;
      group.onclick = function (e) {
        var b = e.target.closest && e.target.closest('[data-val]'); if (!b) return;
        $$('.chip', group).forEach(function (c) {
          var on = c === b;
          c.classList.toggle('on', on);
          c.setAttribute('aria-pressed', String(on));
        });
        onPick(b.dataset.val);
      };
    }
    bindChips('tdRem', function (v) {
      remind = v;
      /* a start-relative reminder needs a time — prefill one, still editable */
      var timeInput = $('#tdTime');
      if ((v === 'start' || v === '15m' || v === '1h') && timeInput && !timeInput.value) {
        var at = new Date(now() + 3600000);
        timeInput.value = pad(at.getHours()) + ':' + pad(at.getMinutes());
      }
    });
    bindChips('tdRep', function (v) { repeat = v; });
    bindChips('tdPri', function (v) { prio = v; });

    var taskSnap = { title: t.title, notes: t.notes || '', date: t.date,
      time: t.time || '', est: t.est || 25, tag: t.tag || '',
      prio: prio, repeat: repeat, remind: remind };
    function collect() {
      curTask();
      var next = {
        title: $('#tdTitle').value.trim() || t.title,
        notes: $('#tdNotes').value,
        date: $('#tdDate').value || t.date || todayKey(),
        time: $('#tdTime').value || '',
        est: parseInt($('#tdEst').value, 10) || t.est || 25,
        tag: $('#tdTag').value.trim() || t.tag || 'General',
        prio: prio, repeat: repeat, remind: remind
      };
      if ((remind === 'start' || remind === '15m' || remind === '1h') && !next.time) {
        var at = new Date(now() + 3600000);
        next.time = pad(at.getHours()) + ':' + pad(at.getMinutes());
      }
      /* snapshot-diff like desktop: opening and saving untouched
         must not stamp the task newer than a real edit made on
         the other device meanwhile; schedU only on schedule change */
      var changed = false, schedChanged = false;
      Object.keys(next).forEach(function (k) {
        if (next[k] !== taskSnap[k]) {
          changed = true;
          if (k === 'date' || k === 'est' || k === 'prio' || k === 'time')
            schedChanged = true;
        }
        t[k] = next[k];
      });
      if (schedChanged) t.schedU = stampNow();
      if (changed) stamp(t);
      taskSnap = next;
      return changed;
    }
    function reminderLine() {
      var at = reminderAt(t);
      if (effectiveRemind(t) === 'none' || t.done) return 'التاسك اتحفظت';
      if (!at || at.getTime() <= now()) return 'اتحفظت، بس وقت التذكير عدى خلاص';
      return 'اتحفظت — هنفكرك ' + fmtDay(dayKeyOf(at)) + ' ' +
        pad(at.getHours()) + ':' + pad(at.getMinutes());
    }
    $('#tdPost').onclick = function (e) {
      var b = e.target.closest && e.target.closest('[data-post]'); if (!b) return;
      collect();
      postponeTask(t, b.dataset.post);
      save(); renderAll(); closeSheets();
      if (effectiveRemind(t) !== 'none') ensureNotifPermission();
      toast('اتأجلت لـ ' + fmtDay(t.date) + (t.time ? ' ' + t.time : ''));
    };
    $('#tdSave').onclick = function () {
      collect();
      if (t.done) rollRepeat(t);
      save(); renderAll(); closeSheets();
      if (effectiveRemind(t) !== 'none' && !t.done) ensureNotifPermission();
      toast(reminderLine());
    };
  }
  function followDraftText(a) {
    if (a.followDraft) return a.followDraft;
    return 'Hello,\n\nI applied for the ' + (a.title || 'role') + ' position' +
      (a.appliedDate ? ' on ' + fmtDay(a.appliedDate) : '') +
      ' and wanted to follow up. I\'m very interested in the role and would welcome the chance to discuss how my background fits.\n\nThank you for your time,\nYousef Muhammad';
  }
  function appEmpty(v) {
    var s = String(v == null ? '' : v).trim();
    return (!s || /^not recorded$/i.test(s)) ? 'Not set' : s;
  }
  function appRow(label, value, href) {
    if (!value) return '';
    var v = href ? '<a href="' + esc(href) + '" target="_blank" rel="noopener">' + esc(value) + '</a>' : esc(value);
    return '<div class="ad-row"><span class="ad-k">' + label + '</span><span class="ad-v">' + v + '</span></div>';
  }
  function openAppSheet(a, focusDraft) {
    if (!a) return;
    var st = appStatus(a);
    var pill = st === 'followup' ? '<span class="pill hot">Follow up</span>'
      : st === 'interview' ? '<span class="pill solid">Interview</span>'
      : st === 'rejected' ? '<span class="pill">Rejected</span>'
      : '<span class="pill pond">Waiting</span>';
    var body = makeSheet('appdetail', appCompany(a), appRole(a) || '');
    var row = function (k, v, href) {
      if (!v || /^not recorded$/i.test(String(v))) return '';
      var val = href ? '<a href="' + esc(href) + '" target="_blank" rel="noopener">' + esc(v) + '</a>' : esc(v);
      return '<div class="ad-row"><span class="ad-k">' + k + '</span><span class="ad-v">' + val + '</span></div>';
    };
    var log = (a.log || []).slice(-8).reverse();
    var logHtml = log.length ? '<div class="ad-log">' + log.map(function (x) {
      var d = x && x.at ? new Date(x.at) : null;
      var when = d && !isNaN(d) ? fmtDay(dayKeyOf(d)).slice(4) : '';
      return '<div class="ad-log-line">' + (when ? '<span>' + esc(when) + '</span>' : '') + esc(x && x.text || '') + '</div>';
    }).join('') + '</div>' : '';
    body.innerHTML = '<div class="ad-status">' + pill +
      '<span class="ad-cv">' + esc(appCvTag(a)) + '</span></div><div class="ad-rows">' +
      row('Source', appSource(a)) +
      row('Applied', a.appliedDate ? fmtDay(a.appliedDate).slice(4) : '') +
      row('Applied via', a.method) +
      row('Sent from', a.emailFrom, a.emailFrom ? 'mailto:' + a.emailFrom : '') +
      row('Sent to', a.email, a.email ? 'mailto:' + a.email : '') +
      row('Ad link', a.url ? a.url.replace(/^https?:\/\//, '').slice(0, 46) : '', a.url) +
      row('Follow-up', a.followUpDate ? fmtDay(a.followUpDate).slice(4) : '') +
      '</div>' +
      (a.notes ? '<p class="ad-notes">' + esc(a.notes) + '</p>' : '') +
      logHtml;
    if (window.__openSheet) window.__openSheet('appdetail');
  }
  /* the three dots: every field in one form */
  /* logging one himself: the same fields, the same order and the same styling
     as the three-dot form, plus how it went out, so what he types here is
     exactly what the sheet shows him later */
  function openAppLog() {
    var body = makeSheet('newapp', 'Log an application', 'Logged once, so you never apply twice.');
    var field = function (label, id, value, type) {
      return '<div class="field"><label>' + label + '</label><input type="' + (type || 'text') + '" id="' + id + '" value="' + esc(value || '') + '"></div>';
    };
    var today = todayKey();
    body.innerHTML =
      field('Company', 'alCompany', '') +
      field('Role', 'alRole', '') +
      '<div class="field"><label>Status</label><div class="seg" id="alStatus">' +
        ['applied', 'waiting', 'interview', 'rejected'].map(function (s) {
          return '<button type="button" data-al-status="' + s + '"' + (s === 'applied' ? ' class="on"' : '') + '>' + s + '</button>';
        }).join('') + '</div></div>' +
      field('Source', 'alSource', '') +
      '<div class="field"><label>Applied via</label><div class="seg" id="alMethod" style="display:grid;grid-template-columns:repeat(2,1fr)">' +
        ['Email', 'LinkedIn', 'Wuzzuf', 'Company site'].map(function (m, i) {
          return '<button type="button" data-al-method="' + m + '"' + (i === 0 ? ' class="on"' : '') + '>' + m + '</button>';
        }).join('') + '</div></div>' +
      '<div class="x-grid2">' + field('Applied', 'alApplied', today, 'date') + field('Follow-up', 'alFollow', addDays(today, 4), 'date') + '</div>' +
      field('Ad link', 'alLink', '', 'url') +
      field('Sent to', 'alEmail', '', 'email') +
      field('Sent from', 'alFrom', '', 'email') +
      '<div class="field"><label>Notes</label><textarea id="alNotes" rows="4"></textarea></div>' +
      '<p class="small-note" id="alDupWarn" hidden style="color:#e88a76;font-weight:800"></p>' +
      '<button type="button" class="btn wide" id="alSave">Save</button>';
    if (window.__openSheet) window.__openSheet('newapp');
    var status = 'applied', method = 'Email';
    body.onclick = function (e) {
      var s = e.target.closest('[data-al-status]');
      if (s) {
        status = s.dataset.alStatus;
        $$('#alStatus button').forEach(function (b) { b.classList.toggle('on', b === s); });
        return;
      }
      var m = e.target.closest('[data-al-method]');
      if (m) {
        method = m.dataset.alMethod;
        $$('#alMethod button').forEach(function (b) { b.classList.toggle('on', b === m); });
      }
    };
    function duplicate() {
      var company = String($('#alCompany').value || '').trim().toLowerCase();
      var role = String($('#alRole').value || '').trim().toLowerCase();
      if (!company) return null;
      return apps().filter(function (a) {
        return String(appCompany(a)).trim().toLowerCase() === company &&
          (!role || String(appRole(a)).trim().toLowerCase() === role);
      })[0] || null;
    }
    function warn() {
      var d = duplicate(), el = $('#alDupWarn');
      if (!el) return;
      el.hidden = !d;
      if (d) el.textContent = 'Already in your list - logging it again would be a duplicate.';
    }
    $('#alCompany').addEventListener('input', warn);
    $('#alRole').addEventListener('input', warn);
    $('#alSave').onclick = function () {
      var company = String($('#alCompany').value || '').trim();
      var role = String($('#alRole').value || '').trim();
      if (!company) { toast('Add the company first'); $('#alCompany').focus(); return; }
      if (!role) { toast('Add the role first'); $('#alRole').focus(); return; }
      if (duplicate()) { toast('دي قدمت عليها قبل كده — مش هنسجلها مرتين'); return; }
      var row = {
        id: 'app' + Date.now(),
        title: role + ' · ' + company,
        company: company, role: role, sub: '',
        source: String($('#alSource').value || '').trim(),
        method: method, status: status,
        appliedDate: $('#alApplied').value || todayKey(),
        followUpDate: $('#alFollow').value || '',
        url: String($('#alLink').value || '').trim() || null,
        email: String($('#alEmail').value || '').trim(),
        emailFrom: String($('#alFrom').value || '').trim(),
        notes: String($('#alNotes').value || '').trim(),
        created: Date.now(), src: 'mine', u: Date.now(),
        log: [{ at: now(), text: 'Logged' }]
      };
      store.items.apps = apps().concat([row]);
      save(); renderAll(); closeSheets();
      toast('اتسجلت');
    };
  }

  function openAppEdit(a) {
    if (!a) return;
    var appId = a.id;
    function curApp() { var cur = findApp(appId); if (cur) a = cur; return a; }
    var body = makeSheet('appedit', 'Edit application', a.title || '');
    /* a reminder only makes sense while it is still waiting on them */
    var canRemind = (appStatus(a) === 'waiting' || appStatus(a) === 'followup') &&
      (!a.followUpDate || a.followUpDate <= todayKey());
    var field = function (label, id, value, type) {
      return '<div class="field"><label>' + label + '</label><input type="' + (type || 'text') + '" id="' + id + '" value="' + esc(value || '') + '"></div>';
    };
    body.innerHTML =
      field('Company', 'aeCompany', appCompany(a)) +
      field('Role', 'aeRole', appRole(a)) +
      '<div class="field"><label>Status</label><div class="seg" id="aeStatus">' +
        ['applied', 'waiting', 'interview', 'rejected'].map(function (s) {
          return '<button type="button" data-ae-status="' + s + '"' + (appChip(a) === s ? ' class="on"' : '') + '>' + s + '</button>';
        }).join('') + '</div></div>' +
      field('Source', 'aeSource', appEmpty(appSource(a)) === 'Not set' ? '' : appSource(a)) +
      '<div class="field"><label>Applied via</label><div class="seg" id="aeMethod" style="display:grid;grid-template-columns:repeat(2,1fr)">' +
        ['Email', 'LinkedIn', 'Wuzzuf', 'Company site'].map(function (m) {
          return '<button type="button" data-ae-method="' + m + '"' + (String(a.method || '') === m ? ' class="on"' : '') + '>' + m + '</button>';
        }).join('') + '</div></div>' +
      '<div class="x-grid2">' + field('Applied', 'aeApplied', a.appliedDate, 'date') + field('Follow-up', 'aeFollow', a.followUpDate, 'date') + '</div>' +
      field('Ad link', 'aeLink', a.url, 'url') +
      field('Sent to', 'aeEmail', a.email, 'email') +
      field('Sent from', 'aeFrom', a.emailFrom, 'email') +
      '<div class="field"><label>Notes</label><textarea id="aeNotes" rows="4">' + esc(a.notes || '') + '</textarea></div>' +
      (canRemind ? '<div class="ad-follow"><span id="aeRemindState">' + (a.followUpDate ? 'Follow-up ' + fmtDay(a.followUpDate).slice(4) : 'No follow-up set') + '</span>' +
        '<button type="button" class="mini" id="aeRemind">Remind me in 3 days</button></div>' : '') +
      '<button type="button" class="btn wide" id="aeSave">Save</button>' +
      '<button type="button" class="mini" id="aeDraft" style="margin-top:10px">Copy follow-up draft</button>' +
      '<button type="button" class="ad-del" id="aeDelete">Delete application</button>';
    if (window.__openSheet) window.__openSheet('appedit');
    var picked = appChip(a), pickedMethod = String(a.method || '');
    body.onclick = function (e) {
      var s = e.target.closest('[data-ae-status]');
      if (s) {
        picked = s.dataset.aeStatus;
        $$('#aeStatus button').forEach(function (b) { b.classList.toggle('on', b === s); });
        return;
      }
      var m = e.target.closest('[data-ae-method]');
      if (m) {
        pickedMethod = m.dataset.aeMethod;
        $$('#aeMethod button').forEach(function (b) { b.classList.toggle('on', b === m); });
      }
    };
    var remindBtn = $('#aeRemind');
    if (remindBtn) remindBtn.onclick = function () {
      curApp();
      a.followUpDate = addDays(todayKey(), 3);
      var f = $('#aeFollow'); if (f) f.value = a.followUpDate;
      var s = $('#aeRemindState'); if (s) s.textContent = 'Follow-up ' + fmtDay(a.followUpDate).slice(4);
      a.statusU = stampNow(); a.localEdit = true;
      stamp(a); save(); toast('هنفكرك ' + fmtDay(a.followUpDate));
    };
    $('#aeDraft').onclick = function () {
      var letter = followDraftText(curApp());
      if (navigator.clipboard) navigator.clipboard.writeText(letter).then(function () { toast('الدرافت اتنسخ'); });
      else toast('انسخه يدوي');
    };
    $('#aeDelete').onclick = function () {
      closeSheets(); deleteApp(curApp());
    };
    var appSnap = { status: picked, followUpDate: a.followUpDate || '',
      company: appCompany(a), role: appRole(a), source: appSource(a),
      method: String(a.method || ''), appliedDate: a.appliedDate || '',
      url: a.url || '', email: a.email || '', emailFrom: a.emailFrom || '',
      notes: a.notes || '' };
    $('#aeSave').onclick = function () {
      curApp();
      var wasStatus = appStatus(a);
      var role = $('#aeRole').value.trim(), source = $('#aeSource').value.trim();
      a.company = $('#aeCompany').value.trim() || appCompany(a);
      a.title = [role, a.company].filter(Boolean).join(' · ');
      a.role = role;
      a.source = source;
      a.sub = [role, source].filter(Boolean).join(' · ');
      a.status = picked;
      a.appliedDate = $('#aeApplied').value || a.appliedDate;
      a.followUpDate = $('#aeFollow').value || '';
      a.url = $('#aeLink').value.trim() || null;
      a.method = pickedMethod;
      a.email = $('#aeEmail').value.trim();
      a.emailFrom = $('#aeFrom').value.trim();
      a.notes = $('#aeNotes').value.trim();
      /* statusU only when status/follow-up actually changed, and
         localEdit only on a real change — an untouched save must
         not beat the tracker or the other device */
      var appChanged = a.status !== appSnap.status
        || (a.followUpDate || '') !== appSnap.followUpDate
        || a.company !== appSnap.company || a.role !== appSnap.role
        || a.source !== appSnap.source || a.method !== appSnap.method
        || (a.appliedDate || '') !== appSnap.appliedDate
        || (a.url || '') !== appSnap.url || a.email !== appSnap.email
        || a.emailFrom !== appSnap.emailFrom || a.notes !== appSnap.notes;
      if (a.status !== appSnap.status
          || (a.followUpDate || '') !== appSnap.followUpDate)
        a.statusU = stampNow();
      if (appChanged) a.localEdit = true;
      a.log = a.log || [];
      if (appChanged) {
        if (appStatus(a) !== wasStatus) a.log.push({ at: now(), text: 'Status set to ' + a.status });
        else a.log.push({ at: now(), text: 'Details edited' });
        stamp(a);
      }
      save(); renderAll(); closeSheets(); toast('اتحفظت');
    };
  }

  function openPrepSheet(a) {
    var weak = dailyItems().slice().sort(function (x, y) {
      return ((x.sr || {}).ease || 2.5) - ((y.sr || {}).ease || 2.5);
    }).slice(0, 5);
    var body = makeSheet('prep', 'Interview prep', a ? a.title : '');
    body.innerHTML = weak.length ? weak.map(function (d) {
      return '<div class="qa" style="margin-bottom:10px"><p class="q" style="margin-top:0">' +
        qaQuestionHtml(d) + '</p><div class="a" style="display:block">' +
        qaAnswerHtml(d) + '</div></div>';
    }).join('') : '<p class="small-note">No Daily notes yet — prep builds from your weakest notes.</p>';
    if (window.__openSheet) window.__openSheet('prep');
  }
  function openDraftSheet(d) {
    if (!d) return;
    var draftId = d.id;
    function curDraft() { var cur = findDraft(draftId); if (cur) d = cur; return d; }
    /* a saved link used to repeat in title, note AND link — show it once */
    var isUrl = function (t) { return /^https?:\/\//i.test(String(t || '').trim()); };
    var link = d.link || (isUrl(d.name) ? d.name : (isUrl(d.note) ? d.note : ''));
    var host = '';
    try { host = link ? new URL(link).hostname.replace(/^www\./, '') : ''; } catch (e) {}
    var title = isUrl(d.name) ? (host || 'Saved link') : (d.name || 'Draft');
    var note = (!d.note || d.note === link || isUrl(d.note)) ? '' : d.note;
    var when = draftWhen(d).replace(/^TODAY/, 'Today').replace(/^YESTERDAY$/, 'Yesterday')
      .replace(/^([A-Z]{3}) /, function (m, mon) {
        return mon.charAt(0) + mon.slice(1).toLowerCase() + ' ';
      });
    var body = makeSheet('draftdetail', title, '');
    body.innerHTML =
      '<div class="dd-top"><span class="dd-badge" id="ddBadge">' + esc(d.cat || 'Later') + '</span>' +
      '<span class="dd-when">' + esc(when) + '</span></div>' +
      '<input type="text" class="dd-title" id="ddTitle" aria-label="Title" value="' + esc(title) + '" placeholder="Title…">' +
      '<input type="url" class="dd-link" id="ddLink" aria-label="Link" value="' + esc(link) + '" placeholder="Paste a link…">' +
      '<div class="dd-photo" id="ddPhotoBox"></div>' +
      '<label class="dd-note-card"><span class="dd-note-head"><span>Note</span><span aria-hidden="true">✎</span></span>' +
      '<textarea id="ddNote" rows="2" placeholder="اكتب نوت عليها هنا…">' + esc(note) + '</textarea></label>' +
      '<div class="chips" id="ddCat" aria-label="Category">' +
      draftCats().map(function (c) {
        return '<button type="button" class="chip' + (d.cat === c ? ' on' : '') + '" data-dd-cat="' + esc(c) + '">' + esc(c) + '</button>';
      }).join('') +
      '<button type="button" class="chip" data-dd-newcat>+ New</button></div>' +
      '<button type="button" class="btn wide" id="ddSave">Save</button>' +
      '<div class="dd-actions">' +
      '<button type="button" class="dd-act" id="ddPin">' + (d.pinned ? 'Unpin' : 'Pin') + '</button>' +
      '<button type="button" class="dd-act" id="ddToTask">Task</button>' +
      '<button type="button" class="dd-act" id="ddToDaily">Daily</button>' +
      '<button type="button" class="dd-act" id="ddArchive">' + (d.archivedAt ? 'Restore' : 'Archive') + '</button>' +
      '</div>' +
      '<button type="button" class="dd-del" id="ddDelete">Delete</button>';
    var paintPhoto = function () {
      var box = $('#ddPhotoBox'); if (!box) return;
      var ph = draftPhoto(d);
      box.innerHTML = ph
        ? '<img class="dd-photo-img" src="' + ph + '" alt="">' +
          '<div class="dd-photo-acts"><button type="button" class="dd-act" id="ddPhotoChange">Change photo</button>' +
          '<button type="button" class="dd-act" id="ddPhotoRemove">Remove</button></div>'
        : '<button type="button" class="dd-photo-add" id="ddPhotoAdd">+ Add photo — ضيف صورة</button>';
      var add = $('#ddPhotoAdd'), ch = $('#ddPhotoChange'), rm = $('#ddPhotoRemove');
      var big = box.querySelector('.dd-photo-img');
      if (big) big.onclick = function () { openPhotoViewer(ph); };
      var pick = function () {
        pickDraftPhoto(function (dataUrl) {
          curDraft();
          d.photo = dataUrl; d.src = null; d.photoU = stampNow();
          stamp(d); save(); renderDrafts(); paintPhoto();
          toast('اتحفظت الصورة في الدرافت');
        });
      };
      if (add) add.onclick = pick;
      if (ch) ch.onclick = pick;
      if (rm) rm.onclick = function () {
        curDraft();
        d.photo = ''; d.src = null; d.photoU = stampNow();
        stamp(d); save(); renderDrafts(); paintPhoto();
        toast('اتشالت الصورة');
      };
    };
    paintPhoto();
    if (window.__openSheet) window.__openSheet('draftdetail');
    body.onclick = function (e) {
      if (e.target.closest('[data-dd-newcat]')) {
        openNewDraftCatSheet(function (name) {
          curDraft(); d.cat = name; stamp(d); save(); renderDrafts();
          openDraftSheet(d);
        });
        return;
      }
      var c = e.target.closest('[data-dd-cat]');
      if (c) {
        $$('#ddCat button').forEach(function (b) { b.classList.toggle('on', b === c); });
        curDraft();
        if (d.cat !== c.dataset.ddCat) {
          d.cat = c.dataset.ddCat;
          stamp(d); save(); renderDrafts();
        }
        var badge = $('#ddBadge'); if (badge) badge.textContent = d.cat;
      }
    };
    var draftSnap = { name: title, note: note, link: link };
    $('#ddSave').onclick = function () {
      curDraft();
      var nextName = $('#ddTitle').value.trim() || (isUrl(d.name) ? title : d.name);
      var nextNote = $('#ddNote').value;
      var nextLink = $('#ddLink').value.trim();
      var changed = nextName !== draftSnap.name
        || nextNote !== draftSnap.note || nextLink !== draftSnap.link;
      d.name = nextName; d.note = nextNote; d.link = nextLink;
      if (changed) stamp(d);
      save(); renderAll(); closeSheets(); toast('اتحفظت');
    };
    $('#ddPin').onclick = function () { curDraft(); d.pinned = !d.pinned; d.pinU = stampNow(); stamp(d); save(); renderAll(); closeSheets(); };
    $('#ddToTask').onclick = function () {
      var curTitle = $('#ddTitle').value.trim() || title;
      var curNote = $('#ddNote').value.trim();
      var curLink = $('#ddLink').value.trim();
      addTask({ title: curTitle, tag: d.cat || 'Draft', notes: curNote || curLink || '' });
      closeSheets(); toast('بقت تاسك النهاردة');
    };
    $('#ddToDaily').onclick = function () {
      var curTitle = $('#ddTitle').value.trim() || title;
      var curNote = $('#ddNote').value.trim();
      addDailyNote(curTitle + (curNote ? ': ' + curNote : ''));
      save(); renderAll(); closeSheets(); toast('بقت نوت في Daily');
    };
    $('#ddArchive').onclick = function () {
      curDraft();
      d.archivedAt = d.archivedAt ? null : now(); d.archU = stampNow();
      stamp(d); save(); renderAll(); closeSheets();
      toast(d.archivedAt ? 'راحت الأرشيف' : 'رجعت من الأرشيف');
    };
    $('#ddDelete').onclick = function () {
      curDraft();
      store.drafts = drafts().filter(function (x) { return x.id !== d.id; });
      tomb('ddel', d.id); save(); renderAll(); closeSheets(); toast('اتمسحت');
    };
  }
  function openArchiveSheet() {
    var archived = drafts().filter(function (d) { return d.archivedAt; });
    var doneTasks = store.tasks.filter(function (t) { return t.done; }).slice(-20).reverse();
    var body = makeSheet('archive', 'Archive', 'Finished drafts and tasks, one place — out of the way.');
    body.innerHTML =
      '<div class="field"><label>Archived drafts · ' + archived.length + '</label>' +
      (archived.length ? archived.map(function (d) {
        return '<div class="row"><span class="grow"><h4>' + esc(d.name || '') + '</h4><p>' + esc(d.cat || '') + '</p></span>' +
          '<button type="button" class="mini" data-restore-draft="' + d.id + '">Restore</button></div>';
      }).join('') : '<p class="small-note">Nothing archived yet.</p>') + '</div>' +
      '<div class="field"><label>Finished tasks</label>' +
      (doneTasks.length ? doneTasks.map(function (t) {
        return '<div class="row"><span class="grow"><h4>' + esc(t.title) + '</h4><p>' + fmtDay(t.doneDate || t.date || todayKey()) + '</p></span></div>';
      }).join('') : '<p class="small-note">No finished tasks yet.</p>') + '</div>';
    if (window.__openSheet) window.__openSheet('archive');
    body.onclick = function (e) {
      var r = e.target.closest('[data-restore-draft]');
      if (r) {
        var d = findDraft(r.dataset.restoreDraft);
        if (d) { d.archivedAt = null; d.archU = stampNow(); stamp(d); save(); renderAll(); openArchiveSheet(); toast('رجعت من الأرشيف'); }
      }
    };
  }
  function openSessionSheet() {
    var byDay = {};
    store.sessions.forEach(function (x) {
      sessionCalendarKeys(x).forEach(function (k) {
        if (sessionSecsOn(x, k) > 0) (byDay[k] = byDay[k] || []).push(x);
      });
    });
    var days = Object.keys(byDay).sort().reverse().slice(0, 14);
    var body = makeSheet('sessions', 'Session history', 'Every session logged — add one you did off-app.');
    body.innerHTML =
      '<div class="x-grid2"><div class="field"><label>Minutes</label><input type="number" id="msMins" min="1" placeholder="25"></div>' +
      '<div class="field"><label>Day</label><input type="date" id="msDate" value="' + calendarTodayKey() + '"></div></div>' +
      '<button type="button" class="btn wide" id="msAdd">Add session</button>' +
      days.map(function (day) {
        var total = byDay[day].reduce(function (a, x) { return a + sessionSecsOn(x, day); }, 0);
        return '<div class="field"><label>' + fmtDay(day) + ' · ' + fmtMin(total / 60) + '</label>' +
          byDay[day].map(function (x) {
            var t = findTask(x.taskId);
            return '<div class="row"><span class="grow"><h4>' + esc(t ? t.title : 'Free focus') + '</h4><p>' +
              fmtMin(sessionSecsOn(x, day) / 60) + (x.manual ? ' · manual' : '') + '</p></span>' +
              '<button type="button" class="mini" data-del-session="' + x.id + '">Delete</button></div>';
          }).join('') + '</div>';
      }).join('') || '<p class="small-note">No sessions yet — your first one lands here.</p>';
    if (window.__openSheet) window.__openSheet('sessions');
    $('#msAdd').onclick = function () {
      var mins = parseInt($('#msMins').value, 10);
      if (!mins) { toast('اكتب كام دقيقة'); return; }
      store.sessions.push(stamp({
        id: uid('s'), taskId: '', date: $('#msDate').value || calendarTodayKey(),
        start: now(), secs: mins * 60, manual: true
      }));
      save(); renderAll(); openSessionSheet(); toast('اتسجلت السيشن');
    };
    body.onclick = function (e) {
      var del = e.target.closest('[data-del-session]');
      if (del) {
        store.sessions = store.sessions.filter(function (x) { return x.id !== del.dataset.delSession; });
        tomb('sdel', del.dataset.delSession);
        save(); renderAll(); openSessionSheet();
      }
    };
  }
  function openAchievementsSheet() {
    var body = makeSheet('achievements', 'Achievements', 'Tiered — nearest first. Earned ones are never lost.');
    body.innerHTML = achievements().sort(function (a, b) { return (b.cur / b.target) - (a.cur / a.target); })
      .map(function (a) {
        var pct = Math.min(100, Math.round(a.cur / a.target * 100));
        return '<div class="row"><span class="grow"><h4>' + esc(a.name) + '</h4><p>' +
          Math.min(a.cur, a.target) + ' of ' + a.target + ' ' + a.unit + ' · ' + pct + '%</p>' +
          '<span class="bar" style="display:block;margin-top:6px"><i style="width:' + pct + '%"></i></span></span>' +
          '<span class="pill">' + a.tier + '</span></div>';
      }).join('');
    if (window.__openSheet) window.__openSheet('achievements');
  }
  function weeklyReportData() {
    var today = calendarTodayKey();
    function span(from, to) {
      var mins = 0, tasks = 0, goalDays = 0, bestDay = '', bestMins = 0;
      for (var i = from; i <= to; i++) {
        var key = addDays(today, -i);
        var m = studiedMinOn(key);
        mins += m; tasks += doneTasksOn(key).length;
        if (m >= goalMin()) goalDays++;
        if (m > bestMins) { bestMins = m; bestDay = key; }
      }
      var sessions = store.sessions.filter(function (x) {
        return x.date >= addDays(today, -to) && x.date <= addDays(today, -from);
      }).length;
      return { mins: mins, tasks: tasks, sessions: sessions,
        goalDays: goalDays, bestDay: bestDay, bestMins: bestMins };
    }
    var cur = span(0, 6), prev = span(7, 13);
    cur.prevMins = prev.mins;
    cur.deltaPct = prev.mins > 0
      ? Math.round((cur.mins - prev.mins) / prev.mins * 100) : null;
    cur.streak = streak();
    return cur;
  }
  function snapshotWeeklyReport() {
    var today = todayKey();
    store.weeklyReviews = store.weeklyReviews || {};
    var cur = store.weeklyReviews[today];
    if (cur && now() - (Number(cur.at) || 0) < 6 * 3600000) return;
    var r = weeklyReportData();
    r.at = now();
    store.weeklyReviews[today] = r;
    Object.keys(store.weeklyReviews).sort().slice(0, -12)
      .forEach(function (k) { delete store.weeklyReviews[k]; });
  }
  function openWeeklySheet() {
    var today = calendarTodayKey();
    var weekMins = 0, best = 0, doneCount = 0;
    for (var i = 0; i < 7; i++) {
      var key = addDays(today, -i);
      weekMins += studiedMinOn(key);
      doneCount += doneTasksOn(key).length;
    }
    store.sessions.forEach(function (x) {
      if (x.date >= addDays(today, -7)) best = Math.max(best, Math.floor((x.secs || 0) / 60));
    });
    var body = makeSheet('weekly', 'Weekly review', 'Friday 21:45 — best session & streak.');
    body.innerHTML =
      '<div class="x-grid2">' +
      '<div class="x-stat"><b>' + fmtMin(weekMins) + '</b><span>studied this week</span></div>' +
      '<div class="x-stat"><b>' + streak() + '</b><span>day streak</span></div>' +
      '<div class="x-stat"><b>' + fmtMin(best) + '</b><span>best session</span></div>' +
      '<div class="x-stat"><b>' + doneCount + '</b><span>tasks done</span></div></div>' +
      '<p class="small-note" dir="rtl" lang="ar">أسبوعك في سطرين: ذاكرت ' + fmtMin(weekMins) +
      ' والستريك ' + streak() + ' يوم. أحسن سيشن ' + fmtMin(best) + ' — كمّل كده.</p>' +
      (function () {
        var r = weeklyReportData();
        var delta = r.deltaPct === null ? ''
          : ' (' + (r.deltaPct >= 0 ? '+' : '') + r.deltaPct + '% عن الأسبوع اللي فات)';
        return '<p class="small-note" dir="rtl" lang="ar">' + r.sessions +
          ' سيشن، ' + r.goalDays + ' أيام حققت الهدف' + delta + '.</p>';
      })();
    if (window.__openSheet) window.__openSheet('weekly');
  }
  function openCourseSheet(c0) {
    if (!c0) return;
    var courseId = c0.id;
    /* snapshot of what the sheet shows: on save, only fields he
       actually changed are applied to the CURRENT course object.
       Applying every field from a stale sheet used to roll back
       pages/lessons that synced in while the sheet was open. */
    var snap = {
      title: c0.title || '', link: c0.link || '',
      pagesTotal: c0.pagesTotal || '', pagesDone: c0.pagesDone || 0,
      lessons: courseItems(c0).map(itemTitle).join('\n')
    };
    var body = makeSheet('courseedit', 'Edit course', c0.title);
    body.innerHTML =
      '<div class="field"><label>Name</label><input type="text" id="ceTitle" value="' + esc(c0.title) + '"></div>' +
      '<div class="field"><label>Link</label><input type="url" id="ceLink" value="' + esc(c0.link || '') + '"></div>' +
      (c0.type === 'book'
        ? '<div class="x-grid2"><div class="field"><label>Total pages</label><input type="number" id="cePages" value="' + (c0.pagesTotal || '') + '"></div>' +
          '<div class="field"><label>Pages done</label><input type="number" id="ceDone" value="' + (c0.pagesDone || 0) + '"></div></div>'
        : '<div class="field"><label>Lessons — one per line</label><textarea id="ceLessons" rows="6">' +
          esc(snap.lessons) + '</textarea></div>') +
      '<button type="button" class="btn wide" id="ceSaveReal">Save course</button>';
    if (window.__openSheet) window.__openSheet('courseedit');
    $('#ceSaveReal').onclick = function () {
      var c = findCourse(courseId);
      if (!c) { closeSheets(); toast('الكورس دا اتمسح'); return; }
      var title = $('#ceTitle').value.trim();
      var link = $('#ceLink').value.trim();
      var metaChanged = false;
      if (title && title !== snap.title) { c.title = title; metaChanged = true; }
      if (link !== snap.link) { c.link = link; if (link) c.sub = link; metaChanged = true; }
      if (c.type === 'book') {
        var pagesTotal = parseInt($('#cePages').value, 10);
        var pagesDone = parseInt($('#ceDone').value, 10);
        if (pagesTotal && pagesTotal !== Number(snap.pagesTotal)) {
          c.pagesTotal = pagesTotal; metaChanged = true;
        }
        if (!isNaN(pagesDone) && pagesDone !== Number(snap.pagesDone)) {
          c.pagesDone = Math.max(0, pagesDone); touchCoursePages(c);
        reconcileTaskCourseLinks();
        }
      } else {
        var rawLessons = $('#ceLessons').value;
        var lines = rawLessons.split('\n').map(function (x) { return x.trim(); }).filter(Boolean);
        if (lines.join('\n') !== snap.lessons) {
          if (lines.length) {
            var prev = Array.isArray(c.items) ? c.items : [];
            var usedPrev = prev.map(function () { return false; });
            var picked = lines.map(function (x) {
              var ix = prev.findIndex(function (i, j) {
                return !usedPrev[j] && itemTitle(i) === x; });
              if (ix >= 0) { usedPrev[ix] = true; return prev[ix]; }
              return null;
            });
            var keptIds = {};
            c.items = lines.map(function (x, idx) {
              var o = picked[idx];
              if (!o && prev[idx] && !usedPrev[idx] &&
                  lines.indexOf(itemTitle(prev[idx])) < 0) {
                /* renamed in place: keep its tick and notes */
                o = prev[idx]; usedPrev[idx] = true;
              }
              if (o && itemTitle(o) === x) { keptIds[o.id] = 1; return o; }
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
              return rec;
            });
            c.itemDel = c.itemDel || {};
            prev.forEach(function (i) {
              if (i && i.id && !keptIds[i.id]) c.itemDel[i.id] = now();
            });
            touchCourseOrder(c);
          } else if (c.link) {
            playlistRepairTried[c.id] = false;
            repairCourseLessons(c);
          }
        }
      }
      if (metaChanged) touchCourseMeta(c);
      stamp(c); save(); renderAll(); closeSheets(); toast('الكورس اتحفظ');
    };
  }
  function getSyncKey() { return localStorage.getItem('wia.v3.flowkey') || ''; }
  function setSyncKey(v) { localStorage.setItem('wia.v3.flowkey', String(v || '').trim()); }
  function createSyncKey() {
    return syncRequest('/key/new', 'POST', '', '').then(function (res) {
      if (!res.ok || !res.data || !res.data.k) throw new Error('http ' + res.status);
      setSyncKey(res.data.k);
      return res.data.k;
    });
  }
  function openSyncSheet() {
    var key = localStorage.getItem('wia.v3.flowkey') || '';
    var body = makeSheet('sync', 'Sync key', 'Carry your data to a new phone. Keep this key private.');
    body.innerHTML =
      '<div class="field"><label>Your sync key</label><input type="text" id="syncKeyInput" value="' + esc(key) + '" placeholder="No key yet"></div>' +
      '<button type="button" class="btn wide" id="syncCopy">Copy key</button>' +
      '<button type="button" class="btn wide" id="syncSave" style="margin-top:8px">Save key & sync now</button>' +
      '<button type="button" class="btn wide" id="syncNew" style="margin-top:8px">Create a new key</button>' +
      '<p class="small-note">' + esc(syncStatusLine()) + '</p>';
    if (window.__openSheet) window.__openSheet('sync');
    $('#syncCopy').onclick = function () {
      var v = $('#syncKeyInput').value.trim();
      if (v && navigator.clipboard) navigator.clipboard.writeText(v).then(function () { toast('المفتاح اتنسخ'); });
    };
    $('#syncSave').onclick = function () {
      var v = $('#syncKeyInput').value.trim();
      if (!v) { toast('حط المفتاح الأول أو اعمل واحد جديد'); return; }
      localStorage.setItem('wia.v3.flowkey', v);
      toast('بنزامن…');
      syncNow().then(function (res) {
        renderAll();
        if (res && res.ok) { toast('السينك خلص ✓'); closeSheets(); }
        else toast('السينك فشل (' + ((res && res.err) || '?') + ') — المفتاح اتحفظ، جرّب تاني');
      });
    };
    $('#syncNew').onclick = function () {
      toast('بنعمل مفتاح…');
      syncRequest('/key/new', 'POST', '', '')
        .then(function (res) {
          if (!res.ok || !res.data || !res.data.k) throw new Error('http ' + res.status);
          localStorage.setItem('wia.v3.flowkey', res.data.k);
          $('#syncKeyInput').value = res.data.k;
          return syncNow();
        }).then(function (res) {
          renderAll();
          if (res && res.ok) toast('اتعمل مفتاح جديد واتزامن ✓ — انسخه واحفظه');
          else toast('المفتاح اتعمل واتحفظ، بس أول سينك فشل — دوس Save key & sync now');
        })
        .catch(function () { toast('النت مش واصل للسينك دلوقتي'); });
    };
  }
  /* ── permission state: Android is the truth, never the default ──
     S.perms used to start all-false on every load and only some
     flows refreshed some of them (and nothing repainted the pills
     when they did), so after every update Settings showed every
     permission Off and he had to re-open each one — his words
     2026-12-21: «الإعدادات دي بصلحها كل تحديث... وحاجة متعبة».
     Now the last-known state is persisted and restored before the
     first paint, every permission is re-read from Android on boot,
     on resume and after any request, and the pills repaint from
     that. A grant Android still holds can never look revoked just
     because the bundle updated. */
  var PERM_NAMES = ['Notifications', 'Health Connect', 'Usage access',
    'Display over apps', 'Exact alarms', 'Battery unrestricted',
    'Screenshot (no dialog)'];
  function applyPermState(patch) {
    var S = window.__settingsState;
    if (!S || !S.perms || !patch) return;
    var changed = false;
    PERM_NAMES.forEach(function (n) {
      if (patch[n] !== undefined && !!patch[n] !== !!S.perms[n]) {
        S.perms[n] = !!patch[n]; changed = true;
      }
    });
    var known = prefs.permsKnown || {};
    var knownChanged = PERM_NAMES.some(function (n) { return known[n] !== !!S.perms[n]; });
    if (knownChanged) {
      prefs.permsKnown = {};
      PERM_NAMES.forEach(function (n) { prefs.permsKnown[n] = !!S.perms[n]; });
      savePrefs();
    }
    if (changed && window.__applySettings) guard('permApply', window.__applySettings);
  }
  function restoreKnownPerms() {
    var S = window.__settingsState, known = prefs.permsKnown;
    if (!S || !S.perms || !known) return;
    PERM_NAMES.forEach(function (n) {
      if (known[n] !== undefined) S.perms[n] = !!known[n];
    });
  }
  function refreshPermissions() {
    var dr = capPlugin('DuckReminders');
    if (dr && dr.checkPermission) dr.checkPermission().then(function (r) {
      if (!r) return;
      applyPermState({
        'Notifications': !!r.granted,
        'Battery unrestricted': !!r.batteryExempt,
        'Exact alarms': r.exact === undefined ? undefined : !!r.exact
      });
    }).catch(function () {});
    var fs = capPlugin('FocusShield');
    if (fs && fs.status) fs.status().then(function (st) {
      if (!st) return;
      applyPermState({
        'Usage access': !!st.usageGranted,
        'Display over apps': !!st.overlayGranted
      });
    }).catch(function () {});
    else {
      var us = capPlugin('UsageStats');
      if (us && us.status) us.status().then(function (r) {
        if (r) applyPermState({ 'Usage access': !!r.granted });
      }).catch(function () {});
      var bub = capPlugin('DuckBubble');
      if (bub && bub.status) bub.status().then(function (r) {
        if (r) applyPermState({ 'Display over apps': !!r.granted });
      }).catch(function () {});
    }
    var hp = capPlugin('HealthState');
    if (hp && hp.checkPermissions) hp.checkPermissions().then(function (r) {
      if (r && r.available !== false) applyPermState({ 'Health Connect': !!r.granted });
    }).catch(function () {});
    else if (health && health.granted !== undefined)
      applyPermState({ 'Health Connect': !!health.granted });
  }
  function requestPermission(name, el) {
    var state = el.querySelector('.perm-state');
    function done(ok, msg) {
      var patch = {}; patch[name] = !!ok;
      applyPermState(patch);
      if (state) {
        state.textContent = ok ? 'Allowed' : 'Ask';
        state.className = 'pill ' + (ok ? 'pond' : 'hot') + ' perm-state';
      }
      toast(msg);
    }
    if (name === 'Notifications') {
      var dr = capPlugin('DuckReminders');
      var ln = capPlugin('LocalNotifications');
      if (dr && dr.requestPermission) dr.requestPermission().then(function (r) {
        done(!!(r && r.granted), r && r.granted ? 'الإشعارات مسموحة' : 'اسمح من إعدادات أندرويد');
        if (r && r.granted) scheduleNotifications();
      }).catch(function () { done(false, 'اسمح من إعدادات أندرويد'); });
      else if (ln) ln.requestPermissions().then(function (r) {
        done(r && r.display === 'granted', r && r.display === 'granted' ? 'الإشعارات مسموحة' : 'اسمح من إعدادات أندرويد');
      }).catch(function () { done(false, 'اسمح من إعدادات أندرويد'); });
      else if ('Notification' in window) Notification.requestPermission().then(function (p) { done(p === 'granted', 'الإشعارات ' + p); });
      else done(false, 'الإشعارات من التطبيق على الموبايل');
    } else if (name === 'Health Connect') {
      var hp = capPlugin('HealthState');
      if (hp && hp.requestHealthPermissions) hp.requestHealthPermissions().then(function (r) {
        done(!!(r && r.granted), r && r.granted ? 'Health Connect مسموح' : 'اسمح من Health Connect');
        refreshHealth(true).then(renderAll);
      }).catch(function () { done(false, 'اسمح من Health Connect'); });
      else done(false, 'Health Connect على الموبايل');
    } else if (name === 'Display over apps') {
      syncBubbleNative(true).then(function (ok) { done(ok, ok ? 'البطه هتعوم فوق التطبيقات' : 'اسمح بالعرض فوق التطبيقات'); });
    } else if (name === 'Battery unrestricted') {
      var drb = capPlugin('DuckReminders');
      if (drb && drb.requestBatteryExemption) drb.requestBatteryExemption().then(function (r) {
        done(!!(r && r.batteryExempt), r && r.batteryExempt
          ? 'البطارية مش هتنيّم التطبيق — الإشعارات هتوصل وهو مقفول'
          : 'اسمح من الشاشة اللي فتحت، وارجع هنا');
        scheduleNotifications();
      }).catch(function () { done(false, 'اسمح من إعدادات أندرويد ← البطارية'); });
      else done(false, 'دي على الموبايل بس');
    } else if (name === 'Usage access') {
      var us = capPlugin('UsageStats');
      if (us && us.requestAccess) us.requestAccess().then(function (r) {
        done(!!(r && r.granted), r && r.granted ? 'Usage access مسموح' : 'اسمح من الشاشة اللي فتحت، وارجع هنا');
      }).catch(function () {});
      else done(false, 'Usage access على الموبايل');
    } else if (name === 'Exact alarms') {
      var dre = capPlugin('DuckReminders');
      if (dre && dre.requestExactAlarms) dre.requestExactAlarms().then(function (r) {
        done(!!(r && r.exact), r && r.exact ? 'المنبهات الدقيقة مسموحة' : 'اسمح من الشاشة اللي فتحت، وارجع هنا');
      }).catch(function () { done(false, 'اسمح من إعدادات أندرويد'); });
      else if (dre && dre.checkPermission) dre.checkPermission().then(function (r) {
        done(!!(r && r.exact), r && r.exact ? 'المنبهات الدقيقة مسموحة'
          : 'من إعدادات أندرويد: التطبيقات ← Where I\'m At ← المنبهات والتذكيرات');
      }).catch(function () { done(false, 'اسمح من إعدادات أندرويد'); });
      else done(false, 'دي على الموبايل بس');
    } else if (name === 'Screenshot (no dialog)') {
      /* Optional Accessibility access, his pick 2026-12-22.
         Explanation FIRST, in simple Arabic + English, and only
         his tap on the button opens Android Settings. Nothing
         is requested silently; off keeps the consent dialog. */
      var bub3 = capPlugin('DuckBubble');
      if (!bub3 || !bub3.openShotAccessSettings) { done(false, 'دي على الموبايل بس'); return; }
      var SS = window.__settingsState;
      if (SS && SS.perms && SS.perms[name]) {
        done(true, 'سكرين شوت من غير حوار شغالة — تقفلها من إعدادات أندرويد ← إمكانية الوصول');
        return;
      }
      var body =
        '<p class="small-note"><b>What it can do:</b> take ONE screenshot, only when you tap Screenshot in the duck bubble, and save it to Drafts. No Android dialog.</p>' +
        '<p class="small-note"><b>What it cannot do:</b> it cannot read your screen text, record video, track what you do, or take screenshots by itself. The service is declared screenshot-only, with window-content reading off.</p>' +
        '<p class="small-note" lang="ar" dir="rtl"><b>بيقدر يعمل إيه:</b> لقطة واحدة بس لما تدوس Screenshot، وتروح Drafts، من غير حوار أندرويد.</p>' +
        '<p class="small-note" lang="ar" dir="rtl"><b>مش بيقدر يعمل إيه:</b> ما بيقراش كلام الشاشة، ما بيسجلش فيديو، ما بيتتبعكش، وما بياخدش لقطات لوحده.</p>' +
        '<p class="small-note">You turn it on yourself: Android Settings &rarr; Accessibility &rarr; Installed apps &rarr; Where I\'m At — Screenshot. If it is greyed out, open App info &rarr; &#8942; &rarr; Allow restricted settings first. You can turn it off there any time; off brings back the consent dialog.</p>' +
        '<button type="button" class="btn wide" data-shot-access-go style="margin-top:16px">Open Accessibility settings</button>' +
        '<button type="button" class="btn wide" data-shot-access-no style="margin-top:10px">Not now — keep the dialog</button>';
      if (window.__openCustom) {
        window.__openCustom('shotaccess', 'Screenshot (no dialog)',
          'Optional · لقطة واحدة عند طلبك بس', body, function (e) {
            if (e.target.closest('[data-shot-access-go]')) {
              bub3.openShotAccessSettings().then(function () {
                toast('فعّل Where I\'m At — Screenshot من إمكانية الوصول، وارجع هنا');
              }).catch(function () {});
            } else if (e.target.closest('[data-shot-access-no]')) {
              toast('تمام — الحوار هيفضل يظهر كل مرة');
              if (window.__closeSheets) window.__closeSheets();
            }
          });
      } else done(false, 'افتحها من إعدادات أندرويد ← إمكانية الوصول');
    } else {
      toast(name + ' — من إعدادات أندرويد: التطبيقات ← Where I\'m At');
    }
  }
  function setBubbleSide(side) {
    side = side === 'left' ? 'left' : 'right';
    prefs.bubbleSide = side; savePrefs();
    $$('#setBubbleSide button, #bubbleSide button').forEach(function (b) {
      b.classList.toggle('on', b.dataset.bside === side);
    });
    var bubble = capPlugin('DuckBubble');
    if (bubble && bubble.setSide) bubble.setSide({ side: side }).catch(function () {});
    toast(side === 'left' ? 'البابل هتلزق شمال' : 'البابل هتلزق يمين');
  }
  /* Bubble surface forms (2026-12-29 rail preview): Glass,
     Porcelain (the old cream value, kept so saved prefs keep
     working) and Ink — surface only; the colours always come
     from his current app theme. Switchable in Settings, saved
     in prefs (so it syncs), pushed to the native rail. */
  function bubbleMenuStyle() {
    return prefs.bubbleMenuStyle === 'glass' ? 'glass'
      : prefs.bubbleMenuStyle === 'ink' ? 'ink' : 'cream';
  }
  function paintBubbleMenuStyle() {
    $$('#setBubbleStyle button, #bubbleStyle button').forEach(function (b) {
      b.classList.toggle('on', b.dataset.bstyle === bubbleMenuStyle());
    });
  }
  function setBubbleMenuStyle(style) {
    style = style === 'glass' ? 'glass'
      : style === 'ink' ? 'ink' : 'cream';
    prefs.bubbleMenuStyle = style; savePrefs();
    paintBubbleMenuStyle();
    var bubble = capPlugin('DuckBubble');
    if (bubble && bubble.setMenuStyle)
      bubble.setMenuStyle({ style: style }).catch(function () {});
    else pushBubblePlan();
    toast(style === 'glass' ? 'قايمة البابل بقت زجاجية'
      : style === 'ink' ? 'قايمة البابل بقت غامقة' : 'قايمة البابل بقت فاتحة');
  }
  var bubbleWarnedAt = 0;
  function syncBubbleNative(on, quiet) {
    var bubble = capPlugin('DuckBubble');
    if (!bubble) { if (!quiet) toast('الفلوت شغالة في التطبيق على الموبايل'); return Promise.resolve(false); }
    prefs.bubbleOn = !!on; savePrefs();
    if (!on) return bubble.stop().then(function () { if (!quiet) toast('البطه نزلت من فوق التطبيقات'); return true; }).catch(function () { return false; });
    if (bubble.setSide) bubble.setSide({ side: prefs.bubbleSide === 'left' ? 'left' : 'right' }).catch(function () {});
    function warnOnce(msg) {
      /* never fail silently: he installed 265, opened the app and
         the bubble simply was not there, with no word why */
      var nowMs = Date.now();
      if (nowMs - bubbleWarnedAt < 60000) return;
      bubbleWarnedAt = nowMs;
      toast(msg);
    }
    function startAndVerify(retried) {
      return bubble.start().then(function () {
        pushBubblePlan();
        return new Promise(function (resolve) {
          setTimeout(function () {
            bubble.status().then(function (s2) {
              if (s2 && s2.running) {
                if (!quiet) toast('البطه بقت معاك فوق كل التطبيقات — بتتخبى جوه التطبيق وتظهر بره');
                resolve(true);
              } else if (!retried) {
                resolve(startAndVerify(true));
              } else {
                warnOnce('البابل ما اشتغلتش' +
                  (s2 && s2.error ? ' (' + s2.error + ')' : '') +
                  ' — جرّب تقفلها وتفتحها من الإعدادات');
                resolve(false);
              }
            }).catch(function () { resolve(false); });
          }, 900);
        });
      });
    }
    return bubble.status().then(function (s) {
      applyPermState({ 'Display over apps': !!(s && s.granted) });
      if (s && s.granted) return startAndVerify(false);
      /* overlay grant gone (an update can reset special access):
         say so in the app instead of quietly doing nothing;
         still never open system settings unprompted on launch */
      if (quiet) {
        warnOnce('البابل مش ظاهرة عشان صلاحية العرض فوق التطبيقات مقفولة — فعّلها من الإعدادات ← Display over apps');
        return false;
      }
      return bubble.requestAccess().then(function () {
        toast('اسمح بالعرض فوق التطبيقات وبعدين شغّلها تاني');
        return false;
      });
    }).catch(function () { return false; });
  }
  function captureVoice() {
    var cap = capPlugin('Capture');
    if (!cap) { toast('الصوت شغال في التطبيق — اكتبها دلوقتي'); var i = $('#captureText'); if (i) i.focus(); return; }
    toast('سامعاك… اتكلم بالعربي');
    cap.speech({ lang: 'ar-EG' }).then(function (r) {
      if (r && r.text) { var i = $('#captureText'); if (i) i.value = r.text; }
    }).catch(function () { toast('ما سمعتش حاجة — جرّب تاني'); });
  }
  function captureScreenshot() {
    var input = document.createElement('input');
    input.type = 'file'; input.accept = 'image/*';
    input.onchange = function () {
      var file = input.files && input.files[0];
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function () {
        var cap = capPlugin('Capture');
        if (cap && cap.ocr) {
          cap.ocr({ data: reader.result }).then(function (r) {
            var i = $('#captureText');
            if (r && r.text && r.text.trim()) { if (i) i.value = r.text.trim(); toast('طلعنا النص من السكرين شوت'); }
            else { var sd = addDraft('Screenshot — ' + file.name, 'Later'); sd.photo = reader.result; sd.photoU = stampNow(); save(); renderAll(); toast('النص ما طلعش — اتحفظت الصورة كدرافت'); }
          }).catch(function () { toast('السكرين شوت ما اتقرتش'); });
        } else {
          var pd = addDraft('Screenshot — ' + file.name, 'Later'); pd.photo = reader.result; pd.photoU = stampNow();
          save(); renderAll(); toast('اتحفظت الصورة في الدرافتس');
        }
      };
      reader.readAsDataURL(file);
    };
    input.click();
  }
  /* ── live web updates ──
     His word 2026-12-20: «ايوه هتريحني» — UI updates pull themselves
     from the live site, no APK per change; the APK is only for
     native changes. The native WebUpdater plugin downloads the new
     bundle, verifies it, swaps the WebView to it and rolls back if
     the new bundle never calls bootOk(). */
  function cmpVer(a, b) {
    var pa = String(a || '').split('.'), pb = String(b || '').split('.');
    for (var i = 0; i < Math.max(pa.length, pb.length); i++) {
      var va = parseInt(pa[i], 10) || 0, vb = parseInt(pb[i], 10) || 0;
      if (va !== vb) return va < vb ? -1 : 1;
    }
    return 0;
  }
  var otaApplying = false;
  /* ── update popup (approved preview 2026-12-27) ──
     Same spirit as Glory, in the app's green + amber with the
     sitting duck on the card. Web state: Update now applies the
     OTA bundle. APK state (manifest.apk carries a real published
     URL): Download pulls the APK with real progress through the
     native downloader, then Tap to install opens Android's own
     confirmation. Older APKs without the native downloader open
     the same URL in the system browser instead. Later snoozes
     that version for a day (Undo toast); a newer version replaces
     the reminder. Never shown during a running focus session. */
  var updPending = null, updCurrent = null, updEls = null;
  var updBusy = false, updDownloaded = false, updLastCheck = 0;
  var updToastTimer = 0, updProgressHandle = null;

  function updDuckSrc() {
    var theme = document.documentElement.dataset.theme || 'pond';
    var pose = { pond: 'pond', slate: 'slate', petrol: 'petrol',
      charcoal: 'charcoal' }[theme] || 'pond';
    return 'assets/duck/bubble/' + pose + '-sitting.png';
  }
  function updSnoozeKey(u) { return 'wia.update.snooze.' + u.kind + '.' + u.version; }
  function updSnoozed(u) {
    try { return Number(localStorage.getItem(updSnoozeKey(u)) || 0) > now(); }
    catch (_) { return false; }
  }
  function updEnsureDom() {
    if (updEls) return updEls;
    var wrap = document.createElement('div');
    wrap.className = 'upd-wrap';
    wrap.innerHTML =
      '<div class="upd-card" role="dialog" aria-modal="true" aria-labelledby="updTitle">' +
        '<img class="upd-duck" alt="">' +
        '<span class="upd-chip"><span class="dot"></span><span class="upd-chip-text"></span></span>' +
        '<h2 id="updTitle"></h2>' +
        '<p class="upd-body"></p>' +
        '<div class="upd-meta"><div class="upd-ver"></div><div class="upd-what"></div></div>' +
        '<div class="upd-prog" role="progressbar" aria-valuemin="0" aria-valuemax="100">' +
          '<div class="upd-prog-top"><span class="upd-prog-stage"></span>' +
          '<span class="upd-prog-pct"></span></div>' +
          '<div class="upd-prog-track"><div class="upd-prog-fill"></div></div>' +
          '<div class="upd-prog-sub"></div></div>' +
        '<div class="upd-btns">' +
          '<button type="button" class="upd-later">Later</button>' +
          '<button type="button" class="upd-go"><span class="fill"></span><span class="lbl"></span></button>' +
        '</div>' +
        '<div class="upd-note"></div>' +
      '</div>';
    var toastEl = document.createElement('div');
    toastEl.className = 'upd-toast';
    toastEl.setAttribute('role', 'status');
    toastEl.innerHTML =
      '<img alt=""><div class="tt"><b>Update snoozed</b>' +
      '<span>We’ll remind you tomorrow — not on every open.</span></div>' +
      '<button type="button" class="upd-undo">Undo</button>';
    document.body.appendChild(wrap);
    document.body.appendChild(toastEl);
    updEls = {
      wrap: wrap, toast: toastEl,
      duck: wrap.querySelector('.upd-duck'),
      chip: wrap.querySelector('.upd-chip-text'),
      title: wrap.querySelector('h2'),
      body: wrap.querySelector('.upd-body'),
      ver: wrap.querySelector('.upd-ver'),
      what: wrap.querySelector('.upd-what'),
      later: wrap.querySelector('.upd-later'),
      go: wrap.querySelector('.upd-go'),
      fill: wrap.querySelector('.upd-go .fill'),
      lbl: wrap.querySelector('.upd-go .lbl'),
      note: wrap.querySelector('.upd-note'),
      prog: wrap.querySelector('.upd-prog'),
      progStage: wrap.querySelector('.upd-prog-stage'),
      progPct: wrap.querySelector('.upd-prog-pct'),
      progFill: wrap.querySelector('.upd-prog-fill'),
      progSub: wrap.querySelector('.upd-prog-sub'),
      toastDuck: toastEl.querySelector('img'),
      undo: toastEl.querySelector('.upd-undo')
    };
    updEls.later.addEventListener('click', updLater);
    updEls.go.addEventListener('click', updGo);
    updEls.undo.addEventListener('click', function () {
      if (!updCurrent) return;
      try { localStorage.removeItem(updSnoozeKey(updCurrent)); } catch (_) {}
      updHideToast();
      showUpdatePopup(updCurrent);
    });
    return updEls;
  }
  function updHideToast() {
    if (updEls) updEls.toast.classList.remove('show');
    clearTimeout(updToastTimer);
  }

  /* Real progress only: percent comes from native byte/file counts
     (otaProgress / apkDownloadProgress). Until the first event from
     an older native build, the bar is indeterminate — animated,
     but with no invented percentage. */
  function updProgShow(stage, pct, sub) {
    var els = updEnsureDom();
    els.prog.classList.add('show');
    els.progStage.textContent = stage || '';
    els.progSub.textContent = sub || '';
    if (pct == null || pct < 0) {
      els.prog.classList.add('indet');
      els.progPct.textContent = '';
      els.prog.removeAttribute('aria-valuenow');
    } else {
      var p = Math.max(0, Math.min(100, Math.round(pct)));
      els.prog.classList.remove('indet');
      els.progFill.style.width = p + '%';
      els.progPct.textContent = p + '%';
      els.prog.setAttribute('aria-valuenow', String(p));
    }
  }
  function updProgHide() {
    if (!updEls) return;
    updEls.prog.classList.remove('show', 'indet');
    updEls.progFill.style.width = '0%';
  }
  function updMB(bytes) { return (bytes / 1048576).toFixed(1) + ' MB'; }
  function updLater() {
    if (!updCurrent || updBusy) return;
    try {
      localStorage.setItem(updSnoozeKey(updCurrent),
        String(now() + 24 * 60 * 60 * 1000));
    } catch (_) {}
    var els = updEnsureDom();
    els.wrap.classList.remove('show');
    els.toastDuck.src = updDuckSrc();
    els.toast.classList.add('show');
    clearTimeout(updToastTimer);
    updToastTimer = setTimeout(updHideToast, 6500);
  }
  function updBlocked() {
    /* his call 2027-01-02: a PAUSED session no longer blocks the
       popup — the minutes are already recorded at pause, and the
       paused state is persisted, so it survives the OTA reload
       exactly. Only a session actively RUNNING defers it. */
    if (store.live && !store.live.paused) return true;
    if (document.querySelector('.sheet.on, .scrim.on')) return true;
    var ae = document.activeElement;
    if (ae && /INPUT|TEXTAREA|SELECT/.test(ae.tagName || '')) return true;
    return false;
  }
  function showUpdatePopup(u) {
    if (!u) return false;
    if (updBlocked()) { updPending = u; return false; }
    updPending = null;
    updCurrent = u;
    updBusy = false;
    updDownloaded = false;
    var els = updEnsureDom();
    var current = (window.FLOW_VERSION || {}).app || '';
    var apk = u.apk || {};
    els.duck.src = updDuckSrc();
    els.fill.style.width = '0%';
    updProgHide();
    els.go.disabled = false;
    els.later.disabled = false;
    if (u.kind === 'apk') {
      var mb = apk.sizeBytes ? Math.round(apk.sizeBytes / 1048576) : 0;
      els.chip.textContent = 'New APK' + (mb ? ' · ' + mb + ' MB' : '');
      els.title.textContent = 'Update ' + u.version + ' is out';
      els.body.textContent = 'This one changes native parts, so it needs a new APK. ' +
        'Your data and settings carry over.';
      els.lbl.textContent = 'Download';
      els.note.textContent = 'Download, then Android asks you to install.';
    } else {
      els.chip.textContent = 'Web update ready';
      els.title.textContent = 'Update ' + u.version + ' is ready';
      els.body.textContent = 'A fresh update is waiting. It applies in seconds, and ' +
        'your tasks and settings stay exactly as they are.';
      els.lbl.textContent = 'Update now';
      els.note.textContent = 'No download needed — it arrives over the air.';
    }
    els.ver.innerHTML = (u.kind === 'apk' && u.nativeCode && apk.versionCode)
      ? '<span>APK ' + u.nativeCode + '</span> → <b>APK ' + apk.versionCode + '</b>'
      : '<span>v' + current + '</span> → <b>v' + u.version + '</b>';
    els.what.textContent = u.whatsNew || 'What’s new: small fixes.';
    updHideToast();
    els.wrap.classList.add('show');
    /* APK already downloaded in a previous visit: straight to install. */
    if (u.kind === 'apk') {
      var updater = capPlugin('WebUpdater');
      if (updater && updater.apkStatus) {
        updater.apkStatus().then(function (st) {
          if (st && st.downloaded && st.version === u.version && updCurrent === u) {
            updDownloaded = true;
            els.fill.style.width = '100%';
            els.lbl.textContent = 'Tap to install';
            els.note.textContent = 'Downloaded. Android will ask you to confirm.';
          }
        }).catch(function () {});
      }
    }
    return true;
  }
  function updGo() {
    var u = updCurrent;
    if (!u || updBusy) return;
    /* a session may have started/resumed while the popup sat
       open: never reload/install over a RUNNING session (paused
       is fine — its minutes are already recorded) */
    if (updBlocked()) {
      updPending = u;
      updEnsureDom().wrap.classList.remove('show');
      toast('في سيشن شغالة — التحديث هيظهر بعد ما تخلص');
      return;
    }
    /* persist everything NOW (incl. a paused session, exactly as
       it stands) before the reload/install, so nothing in memory
       is lost when the new bundle boots */
    flushSave();
    var els = updEnsureDom();
    var updater = capPlugin('WebUpdater');
    if (u.kind === 'web') {
      if (!updater || !updater.apply) { location.reload(); return; }
      updBusy = true;
      els.go.disabled = true;
      els.later.disabled = true;
      els.lbl.textContent = 'Updating…';
      updProgShow('Downloading update…', null, '');
      var stageNames = { preparing: 'Preparing…', downloading: 'Downloading update…',
        verifying: 'Verifying files…', installing: 'Installing…', done: 'Done — reopening…' };
      var onOtaProgress = function (p) {
        if (!p) return;
        var sub = '';
        if (p.totalBytes > 0) sub = updMB(p.doneBytes || 0) + ' of ' + updMB(p.totalBytes);
        if (p.filesTotal > 0) sub += (sub ? ' · ' : '') + 'file ' +
          Math.min(p.filesDone || 0, p.filesTotal) + ' of ' + p.filesTotal;
        updProgShow(stageNames[p.stage] || 'Updating…', p.percent, sub);
        if (p.percent >= 0) els.lbl.textContent = 'Updating… ' +
          Math.max(0, Math.min(100, Math.round(p.percent))) + '%';
      };
      var otaListen = updater.addListener
        ? updater.addListener('otaProgress', onOtaProgress) : null;
      Promise.resolve(otaListen).then(function (h) {
        updProgressHandle = h || null;
      }).catch(function () {});
      otaApplying = true;
      /* a hung apply must not wedge updates forever */
      setTimeout(function () {
        if (!otaApplying) return;
        otaApplying = false;
        updBusy = false;
        els.go.disabled = false;
        els.later.disabled = false;
        els.lbl.textContent = 'Update now';
        updProgHide();
        els.note.textContent = 'That took too long — you’re still on the current version. Try again.';
      }, 90000);
      updater.apply({
        manifest: JSON.stringify(u.manifest),
        baseUrl: 'https://yousefmuhammad7.github.io/flow-clean/'
      }).then(function () {
        try { localStorage.removeItem('wia.ota.failed'); } catch (_) {}
        /* Native reloads the WebView into the new bundle. */
      }).catch(function () {
        otaApplying = false;
        updBusy = false;
        els.go.disabled = false;
        els.later.disabled = false;
        els.lbl.textContent = 'Update now';
        updProgHide();
        if (updProgressHandle && updProgressHandle.remove) updProgressHandle.remove();
        els.note.textContent = 'That didn’t finish — you’re still on the current version. Try again.';
        try { localStorage.setItem('wia.ota.failed', u.version); } catch (_) {}
      });
      return;
    }
    /* APK state */
    var apk = u.apk || {};
    if (updDownloaded && updater && updater.installApk) {
      updater.installApk().then(function (res) {
        if (res && res.needsPermission) {
          els.note.textContent = 'Allow “install unknown apps” for Where I’m At, ' +
            'then come back and tap install again.';
        }
      }).catch(function () {
        els.note.textContent = 'Android didn’t open the installer — tap again.';
      });
      return;
    }
    if (!apk.url) {
      /* Honest dead end: no published APK source yet. */
      els.note.textContent = 'The APK link isn’t published yet — nothing to download right now.';
      return;
    }
    if (updater && updater.downloadApk) {
      updBusy = true;
      els.go.disabled = true;
      els.later.disabled = true;
      els.lbl.textContent = 'Downloading… 0%';
      els.fill.style.width = '0%';
      updProgShow('Downloading APK…', 0, apk.sizeBytes ? '0.0 MB of ' + updMB(apk.sizeBytes) : '');
      var onProgress = function (p) {
        if (!p || p.percent < 0) {
          /* server sent no length: show real megabytes instead */
          var mb = ((p && p.downloadedBytes) || 0) / 1048576;
          els.lbl.textContent = 'Downloading… ' + mb.toFixed(1) + ' MB';
          updProgShow('Downloading APK…', null, mb.toFixed(1) + ' MB so far');
          return;
        }
        var pct = Math.max(0, Math.min(100, Math.round(p.percent || 0)));
        els.fill.style.width = pct + '%';
        els.lbl.textContent = 'Downloading… ' + pct + '%';
        updProgShow('Downloading APK…', pct,
          updMB(p.downloadedBytes || 0) + ' of ' + updMB(p.totalBytes || 0));
      };
      var listen = updater.addListener
        ? updater.addListener('apkDownloadProgress', onProgress)
        : null;
      Promise.resolve(listen).then(function (handle) {
        updProgressHandle = handle || null;
      }).catch(function () {});
      updater.downloadApk({
        url: apk.url, sha256: apk.sha256 || '', version: u.version
      }).then(function () {
        updBusy = false;
        updDownloaded = true;
        els.go.disabled = false;
        els.later.disabled = false;
        els.fill.style.width = '100%';
        updProgShow('Downloaded', 100, apk.sizeBytes ? updMB(apk.sizeBytes) : '');
        els.lbl.textContent = 'Tap to install';
        els.note.textContent = 'Downloaded. Android will ask you to confirm.';
        if (updProgressHandle && updProgressHandle.remove) updProgressHandle.remove();
      }).catch(function (err) {
        updBusy = false;
        els.go.disabled = false;
        els.later.disabled = false;
        els.fill.style.width = '0%';
        updProgHide();
        els.lbl.textContent = 'Download';
        els.note.textContent = 'Download didn’t finish' +
          (err && err.message ? ' (' + err.message + ')' : '') + ' — tap to retry.';
        if (updProgressHandle && updProgressHandle.remove) updProgressHandle.remove();
      });
      return;
    }
    /* Older APK without the native downloader: same real URL via
       the system browser; Android downloads it and he taps the
       finished file to install. No fake in-app progress. */
    var browser = capPlugin('Browser');
    if (browser && browser.open) browser.open({ url: apk.url }).catch(function () {});
    else window.open(apk.url, '_blank');
    els.note.textContent = 'Downloading in your browser — tap the finished file to install.';
  }
  /* A pending popup waits out a RUNNING focus session (and an
     open sheet / typing). Pausing releases it at once — his call
     2027-01-02 — so pauseFocus calls this directly; the interval
     covers the sheet/typing cases. */
  function maybeShowPendingUpdate() {
    if (updPending && !updBlocked()) {
      var u = updPending;
      updPending = null;
      if (!updSnoozed(u)) showUpdatePopup(u);
    }
  }
  setInterval(maybeShowPendingUpdate, 15000);

  function checkUpdate(manual) {
    if (typeof fetch !== 'function' || otaApplying) return;
    if (!manual && updLastCheck && now() - updLastCheck < 10 * 60 * 1000) return;
    /* throttle stamps only on a successful check: one failed fetch
       used to silence update checks for ten minutes */
    var current = (window.FLOW_VERSION || {}).app || '';
    fetch('https://yousefmuhammad7.github.io/flow-clean/ota.json?ts=' + now(), { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (manifest) {
        var latest = manifest && manifest.version;
        if (!latest) { if (manual) toast('ما عرفناش نتحقق دلوقتي'); return; }
        updLastCheck = now();
        var updater = capPlugin('WebUpdater');
        var infoP = (updater && updater.info)
          ? updater.info().catch(function () { return null; })
          : Promise.resolve(null);
        return infoP.then(function (info) {
          var nativeCode = (info && info.versionCode) || 0;
          /* Kill any stale bubble service once per native
             version change and start the new one, so an old
             overlay process can never keep showing the old
             shape after an APK update. */
          if (nativeCode && prefs.bubbleOn) {
            var seenNative = 0;
            try { seenNative = Number(localStorage.getItem('wia.bubble.nativeCode') || 0); } catch (_) {}
            if (seenNative && seenNative !== nativeCode) {
              var bub = capPlugin('DuckBubble');
              if (bub && bub.stop && bub.start) {
                bub.stop().then(function () {
                  return new Promise(function (r) { setTimeout(r, 350); });
                }).then(function () { return bub.start(); })
                  .then(function () { pushBubblePlan(); })
                  .catch(function () {});
              }
            }
            try { localStorage.setItem('wia.bubble.nativeCode', String(nativeCode)); } catch (_) {}
          }
          var apk = manifest.apk || {};
          var whatsNew = apk.whatsNew || manifest.whatsNew || '';
          /* The APK offer is decided by the NATIVE versionCode
             alone, never against the web version: web OTA races
             ahead (2.3.216) while the published APK is 2.3.215,
             and comparing apk.version > web current silently
             cancelled the Download offer — so he stayed on the
             old native bubble (arc) while the web said 216. */
          var apkOffer = isNative() && apk.url && apk.version
            && apk.versionCode && nativeCode
            && apk.versionCode > nativeCode;
          var needsNative = !!(manifest.minNativeVersionCode && nativeCode
            && manifest.minNativeVersionCode > nativeCode);
          var u = null;
          if (apkOffer || (needsNative && apk.url && apk.version)) {
            u = { kind: 'apk', version: apk.version, apk: apk,
              nativeCode: nativeCode,
              whatsNew: whatsNew, manifest: manifest };
          } else if (cmpVer(latest, current) > 0) {
            if (needsNative) {
              /* Native change required but no APK published yet:
                 say so plainly instead of a Download that can't. */
              toast('التحديث ' + latest + ' محتاج APK جديد عشان فيه تغيير نيتف');
              return;
            }
            u = { kind: 'web', version: latest, apk: apk,
              whatsNew: whatsNew, manifest: manifest };
          }
          if (!u) {
            if (manual) toast('انت على أحدث نسخة ' + current);
            return;
          }
          if (!manual && updSnoozed(u)) return;
          if (u.kind === 'web' && !manual
              && localStorage.getItem('wia.ota.failed') === latest) return;
          if (updBlocked()) {
            updPending = u;
            if (manual) toast('في تحديث ' + u.version + ' — هيظهر بعد ما تخلص السيشن');
            return;
          }
          showUpdatePopup(u);
        });
      }).catch(function () { if (manual) toast('ما عرفناش نتحقق دلوقتي'); });
  }

  /* theme persistence: preview applies, we remember */
  var themeReady = false;
  new MutationObserver(function () {
    if (!themeReady) return;
    var theme = document.documentElement.dataset.theme;
    if (theme && prefs.pvTheme !== theme) {
      prefs.pvTheme = theme; savePrefs();
      guard('widgetTheme', writeWidgetSummary);
      var sb = capPlugin('SystemBars');
      if (sb) guard('systemBars', function () {
        var bg = { pond: '#0c1714', slate: '#0e151c', petrol: '#08181d', charcoal: '#101012', light: '#f7f2e7', lighttwo: '#f7f2e7' }[theme] || '#0c1714';
        sb.setBars({ statusColor: bg, navColor: bg, lightIcons: theme.indexOf('light') === 0 });
      });
    }
  }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  /* plan box re-renders with example numbers; keep it real */
  var planObserver = new MutationObserver(function () {
    clearTimeout(planObserver._t);
    planObserver._t = setTimeout(function () { guard('patchPlan', patchPlanText); }, 80);
  });

  /* in-app time picker: small, dark, themed — replaces the huge
     white native picker on every input[type=time] in the app */
  function installTimePicker() {
    document.addEventListener('click', function (e) {
      var input = e.target.closest && e.target.closest('input[type="time"]');
      if (!input || input.disabled || input.readOnly) return;
      e.preventDefault();
      input.blur();
      openTimePicker(input);
    }, true);
    function openTimePicker(input) {
      var m = /^(\d{1,2}):(\d{2})/.exec(input.value || '');
      var nowD = new Date();
      var selH = m ? +m[1] : nowD.getHours();
      var selM = m ? +m[2] : Math.round(nowD.getMinutes() / 5) * 5 % 60;
      var mins = [];
      for (var i = 0; i < 60; i += 5) mins.push(i);
      if (mins.indexOf(selM) < 0) { mins.push(selM); mins.sort(function (a, b) { return a - b; }); }
      var wrap = document.createElement('div');
      wrap.className = 'tpick-wrap';
      wrap.setAttribute('role', 'dialog');
      wrap.setAttribute('aria-label', 'Pick a time');
      function col(id, values) {
        return '<div class="tpick-col" id="' + id + '">' + values.map(function (v) {
          return '<button type="button" data-v="' + v + '">' + pad(v) + '</button>';
        }).join('') + '</div>';
      }
      var hours = [];
      for (var h = 0; h < 24; h++) hours.push(h);
      wrap.innerHTML = '<div class="tpick">' +
        '<div class="tpick-head"><span>Time</span><b id="tpickVal"></b></div>' +
        '<div class="tpick-cols">' + col('tpickH', hours) +
        '<span class="tpick-colon">:</span>' + col('tpickM', mins) + '</div>' +
        '<div class="tpick-foot"><button type="button" id="tpickClear">Clear</button>' +
        '<button type="button" class="done" id="tpickDone">Done</button></div></div>';
      document.body.appendChild(wrap);
      requestAnimationFrame(function () { wrap.classList.add('on'); });
      var colH = wrap.querySelector('#tpickH'), colM = wrap.querySelector('#tpickM');
      var val = wrap.querySelector('#tpickVal');
      function paint() {
        val.textContent = pad(selH) + ':' + pad(selM);
        [colH, colM].forEach(function (c, ci) {
          var sel = ci === 0 ? selH : selM;
          $$('button', c).forEach(function (b) {
            b.classList.toggle('on', +b.dataset.v === sel);
          });
        });
      }
      function scrollToSel(c, v, smooth) {
        var b = c.querySelector('[data-v="' + v + '"]');
        if (!b) return;
        c._tpickLock = Date.now() + (smooth ? 450 : 120);
        var top = c.scrollTop + (b.getBoundingClientRect().top -
          c.getBoundingClientRect().top) - c.clientHeight / 2 + b.clientHeight / 2;
        c.scrollTo({ top: top, behavior: smooth ? 'smooth' : 'auto' });
      }
      function bindCol(c, isHour) {
        var t = null;
        c.addEventListener('scroll', function () {
          if (Date.now() < (c._tpickLock || 0)) return;
          clearTimeout(t);
          t = setTimeout(function () {
            if (Date.now() < (c._tpickLock || 0)) return;
            var idx = Math.round(c.scrollTop / 44);
            var btns = $$('button', c);
            idx = Math.max(0, Math.min(btns.length - 1, idx));
            var v = +btns[idx].dataset.v;
            if (isHour) selH = v; else selM = v;
            paint();
          }, 60);
        });
        c.addEventListener('click', function (e) {
          var b = e.target.closest && e.target.closest('[data-v]');
          if (!b) return;
          if (isHour) selH = +b.dataset.v; else selM = +b.dataset.v;
          paint(); scrollToSel(c, +b.dataset.v, true); buzz();
        });
      }
      bindCol(colH, true); bindCol(colM, false);
      paint();
      scrollToSel(colH, selH, false); scrollToSel(colM, selM, false);
      function close() {
        wrap.classList.remove('on');
        setTimeout(function () { wrap.remove(); }, 200);
      }
      function commit(v) {
        input.value = v;
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
        close();
      }
      wrap.querySelector('#tpickDone').onclick = function () {
        commit(pad(selH) + ':' + pad(selM));
      };
      wrap.querySelector('#tpickClear').onclick = function () { commit(''); };
      wrap.addEventListener('click', function (e) { if (e.target === wrap) close(); });
    }
  }


  function duckRoomState() {
    var ach = achievements().slice().sort(function (a, b) { return (b.cur / b.target) - (a.cur / a.target); });
    var nearest = ach.filter(function (a) { return a.cur < a.target; })[0] || ach[0] || null;
    var nt = nextTask();
    return {
      studied: studiedMinOn(calendarTodayKey()), goal: effectiveGoalMin(),
      streak: streak(), freezes: freezesLeft(), sleepMin: null,
      sessions: store.sessions.length, next: nt ? nt.title : '',
      earned: ach.filter(function (a) { return a.cur >= a.target; }).length,
      totalAch: ach.length,
      nearest: nearest ? { name: nearest.name, cur: Math.min(nearest.cur, nearest.target),
        target: nearest.target, unit: nearest.unit, tier: nearest.tier,
        pct: Math.min(100, Math.round(nearest.cur / nearest.target * 100)) } : null
    };
  }

  /* ════════════════ init ════════════════ */
  function init() {
    /* if an APK update cleared WebView storage, bring everything
       back from the native mirror before anything renders */
    restoreFromMirror();
    installTimePicker();
    window.__wiaBackend = {
      store: function () { return store; },
      renderAll: renderAll, save: save, syncNow: syncNow,
      syncKey: getSyncKey, setSyncKey: setSyncKey,
      createSyncKey: createSyncKey, syncStatus: syncStatusLine,
      setJobFilter: setJobFilter, refreshJobFilter: applyJobFilter, jobFilter: jobFilter,
      openAppLog: openAppLog,
      openTaskSheet: openTaskSheet, openTaskView: openTaskView, postponeTask: postponeTask,
      reminderAt: reminderAt, effectiveRemind: effectiveRemind, parseTaskSentence: parseTaskSentence,
      rollRepeat: rollRepeat, ensureRepeats: ensureRepeats,
      scheduleNotifications: scheduleNotifications, taskOrder: taskOrder,
      syncShield: syncShield, settleExpiredLive: settleExpiredLive,
      handleOpenRoute: handleOpenRoute, qaQuestionHtml: qaQuestionHtml, qaAnswerHtml: qaAnswerHtml,
      gradeNote: gradeNote, dueNotes: dueNotes,
      pullPlaylist: pullPlaylist, ensureRotation: ensureRotation,
      bringDailyTasks: bringDailyTasks,
      checkUpdate: checkUpdate, showUpdatePopup: showUpdatePopup,
      courseInfo: courseInfo, coursesOrdered: coursesOrdered,
      resolveCourseId: resolveCourseId, courseIdForLink: courseIdForLink,
      subscribePush: subscribeServerPush, weeklyReport: weeklyReportData,
      serverBackups: function () { return store.serverBackups || []; },
      rev: function () { return storeRev; },
      touchLesson: touchLesson, touchCourseMeta: touchCourseMeta,
      touchCoursePages: touchCoursePages, touchCourseOrder: touchCourseOrder,
      stampSetting: stampSetting, stampNow: stampNow,
      bulkMissed: bulkMissed, pullTomorrowTask: pullTomorrowTask,
      addTaskTitle: function (title, tag) {
        return addTask({ title: title, tag: tag || 'General' }); },
      addDraftText: function (text, cat) {
        var d = addDraft(text, cat); save(); renderAll(); return d; },
      addDailyNoteText: function (text) {
        var d = addDailyNote(text); save(); renderAll(); return d; },
      setBreakMin: function (mins) {
        settings().shortBreakMin = Math.max(1, Number(mins) || 5);
        stampSetting('shortBreakMin'); save(); renderAll(); },
      setReminderTimes: function (daily, weekly) {
        if (daily) prefs.dailyReminderAt = daily;
        if (weekly) prefs.weeklyAt = weekly;
        savePrefs(); save(); },
      setPref: function (k, v) { prefs[k] = v; savePrefs(); },
      getPref: function (k) { return prefs[k]; },
      mirrorTaskToCourse: mirrorTaskToCourse, setLessonDone: setLessonDone,
      linkTaskToCourse: linkTaskToCourse,
      reconcileTaskCourseLinks: reconcileTaskCourseLinks,
      setQuietHours: function (f, t) { prefs.quietFrom = f; prefs.quietTo = t; prefs.awakeQuietV1 = true; normalizeAwakeQuiet(); savePrefs(); save(); },
      refreshHealth: refreshHealth, bodyState: bodyState,
      learnSession: function (secs, suggested) {
        if (secs && suggested) recordLearn('session', secs / 60 / suggested);
        recordDayFeedback();
      },
      assistLearnState: function () { return learnState(); },
      duckRoomState: duckRoomState, openAchievements: openAchievementsSheet,
      sleepState: function () {
        var info = lightDayInfo();
        return { sleepMin: sleepMin(), light: info.light, rough: info.rough,
          suggestedMin: suggestedMin(), suggestedDayMin: suggestedDayMin(),
          mood: mood() };
      },
      commitSession: commitSession, startBreak: startBreak,
      clearBreak: clearBreak, settleBreak: settleBreak,
      activeBreak: activeBreak, deleteDraftCat: deleteDraftCat,
      _test: { syncMerge: syncMerge, syncDoc: syncDoc,
        mergeTask: mergeTask, mergeCourse: mergeCourse,
        mergeDailyItem: mergeDailyItem, mergeDraft: mergeDraft,
        mergeAppItem: mergeAppItem, mergeSession: mergeSession,
        commitSession: commitSession, liveRuns: liveRuns,
        overlapSecs: overlapSecs, studiedSecsOn: studiedSecsOn,
        ensureRotation: ensureRotation, gradeNote: gradeNote,
        achievements: achievements, settleFreezes: settleFreezes,
        restoreFromText: restoreFromText, trackerSig: trackerSig,
        contentHash: contentHash, clampRemoteStamps: clampRemoteStamps,
        draftCats: draftCats, deleteDraftCat: deleteDraftCat,
        startBreak: startBreak,
        settleBreak: settleBreak, clearBreak: clearBreak,
        writeWidgetSummary: writeWidgetSummary,
        consumeNativeFocusAction: consumeNativeFocusAction,
        nativeFocusStart: nativeFocusStart, endFocus: endFocus,
        liveElapsedSecs: liveElapsedSecs, liveLeftSecs: liveLeftSecs,
        updBlocked: updBlocked, pauseFocus: pauseFocus,
        resumeFocus: resumeFocus, flushSave: flushSave,
        docSig: docSig },
      version: (window.FLOW_VERSION || {}).app || ''
    };
    guard('taskCourseLink', function () {
      if (reconcileTaskCourseLinks()) save(); });
    guard('socManual', ensureSocManual);
    guard('rotation', dropSeededRotation);
    guard('rotation', ensureRotation);
    guard('freezes', function () { if (settleFreezes()) save(); });
    guard('tomorrowPlan', ensureTomorrowPlan);
    guard('smallSteps', ensureSmallSteps);
    guard('repeats', ensureRepeats);
    /* restore theme */
    var savedTheme = prefs.pvTheme;
    if (savedTheme === 'night') savedTheme = 'pond';
    if (savedTheme && savedTheme !== document.documentElement.dataset.theme) {
      var sw = $('#themeSwatches .swatch[data-theme="' + savedTheme + '"]');
      if (sw) sw.click();
    }
    themeReady = true;
    guard('settingsSync', function () {
      var S = window.__settingsState;
      if (S) {
        S.energy = prefs.energyCheck !== false;
        S.sleepSync = prefs['toggle:Sleep and focus sync'] !== false;
        S.followup = prefs['toggle:Follow-up reminders'] !== false;
        S.dailyReminder = prefs['toggle:Daily reminder'] !== false;
        S.weekly = prefs['toggle:Weekly summary'] !== false;
        S.weakest = prefs['toggle:Daily weakest note'] !== false;
        S.quietFrom = prefs.quietFrom || '05:00';
        S.quietTo = prefs.quietTo || '16:00';
        S.breakLen = Number(settings().shortBreakMin) || 5;
        S.dailyTime = prefs.dailyReminderAt || S.dailyTime;
        S.weeklyTime = prefs.weeklyAt || S.weeklyTime;
        S.timerWatch = prefs.timerWatch !== false;
        S.smart = prefs.smartHeadsUp !== false;
        S.haptics = prefs.haptics !== false;
        S.bubble = prefs.bubbleOn !== false;
        applyShieldPrefs();
        restoreKnownPerms();
      }
    });
    if (window.__applySettings) guard('permPaint', window.__applySettings);
    renderAll();
    var assist = $('.cc-assist');
    if (assist) planObserver.observe(assist, { childList: true, subtree: true });
    /* native queues before first widget write; the bubble start
       must NOT hang off this chain — a rejected queue read used
       to swallow it and the bubble never appeared (265) */
    consumeWidgetPending().then(function () { return consumeBubbleQueue(); })
      .then(function () { writeWidgetSummary(); pushBubblePlan(); paintBubbleMenuStyle(); $$('#setBubbleSide button, #bubbleSide button').forEach(function (b) { b.classList.toggle('on', b.dataset.bside === (prefs.bubbleSide === 'left' ? 'left' : 'right')); }); })
      .catch(function () {});
    if (prefs.bubbleOn !== false) syncBubbleNative(true, true);
    consumeNativeFocusAction();
    guard('settleExpired', settleExpiredLive);
    if (store.live) ensureFocusTick();
    consumeShareIn();
    guard('sw', function () {
      /* No service worker inside the APK: live updates swap the
         bundle folder natively, and a shell cache could serve the
         old files over the new bundle. */
      if (!isNative() && 'serviceWorker' in navigator && location.protocol.indexOf('http') === 0) {
        navigator.serviceWorker.register('sw.js')
          .then(function () { guard('pushSub', subscribeServerPush); })
          .catch(function () {});
        /* The old app (repo flow, scope /flow/ on this same origin)
           is this app's previous shape with its own backend: it
           subscribed this browser to its own push worker
           (flow-push) with an evening ping at 21:00, so both apps
           could ping the same minute with different numbers
           (2026-12-21). This app is its successor — retire the old
           push subscription so only one voice remains. The old app
           itself is untouched; only its push is unsubscribed. */
        if (navigator.serviceWorker.getRegistrations) {
          navigator.serviceWorker.getRegistrations().then(function (regs) {
            regs.forEach(function (reg) {
              var scopePath = '';
              try { scopePath = new URL(reg.scope).pathname; } catch (e) {}
              if (!/\/flow\/$/.test(scopePath) || !reg.pushManager) return;
              reg.pushManager.getSubscription().then(function (sub) {
                if (sub) sub.unsubscribe().catch(function () {});
              }).catch(function () {});
            });
          }).catch(function () {});
        }
      }
      if (/[?&]shared=1/.test(location.search) && 'caches' in window) {
        caches.open('wia-share-in').then(function (cache) {
          return cache.match(location.origin + '/__wia-share-meta');
        }).then(function (res) { return res ? res.json() : null; }).then(function (meta) {
          if (!meta) return;
          var text = [meta.title, meta.text, meta.url].filter(Boolean).join(' — ');
          if (text) { addDraft(text, 'Later', meta.url || ''); save(); renderAll(); toast('اتحفظت في الدرافتس'); }
        }).catch(function () {});
      }
    });
    refreshHealth(true).then(function () { renderAll(); });
    scheduleNotifications();
    syncShield();
    guard('permRefresh', refreshPermissions);
    if (wipedNow) {
      /* keep today's Documents backup intact for import; resume tomorrow */
      prefs.lastAutoBackupDay = todayKey(); savePrefs();
      setTimeout(function () { toast('اتمسح كل حاجة — بداية جديدة، ضيف أو اعمل import'); }, 600);
    }
    autoBackup();
    syncNow();
    pullTracker(false);
    /* Confirm this bundle booted, or the native updater rolls back
       to the previous one; then look for a newer live bundle. */
    guard('otaBootOk', function () {
      var updater = capPlugin('WebUpdater');
      if (updater && updater.bootOk) {
        updater.bootOk().catch(function () {});
        if (updater.info) updater.info().then(function (info) {
          if (info && info.rolledBack) toast('التحديث ما اشتغلش فرجعنا للنسخة اللي قبلها');
        }).catch(function () {});
      }
    });
    checkUpdate(false);
    /* always land on Tasks; a live/paused session shows as Resume
       on the card and focus opens only on an explicit tap */
    closeFocusUI();
    var tasksNav = $('.bottomnav [data-go="tasks"]');
    if (tasksNav) tasksNav.click();
    if (/^#\//.test(location.hash)) setTimeout(function () { handleOpenRoute(location.hash); }, 150);
    var app = capPlugin('App');
    if (app && app.addListener) {
      guard('appState', function () {
        app.addListener('appStateChange', function (st) {
          if (st && st.isActive) {
            guard('syncResume', syncNow);
            guard('updateResume', function () { checkUpdate(false); });
            guard('healthResume', function () { refreshHealth(true); });
            /* back from a system permission screen: re-read every
               grant from Android so the pill he just allowed flips
               without him reopening Settings */
            guard('permResume', refreshPermissions);
            /* and if he just allowed Display over apps, bring the
               bubble up right away instead of waiting for a relaunch */
            if (prefs.bubbleOn !== false)
              guard('bubbleResume', function () { syncBubbleNative(true, true); });
          }
        });
      });
      guard('appListeners', function () {
        app.addListener('appUrlOpen', function (event) {
          /* notification / widget / shortcut tap: land on the exact
             page and card it came from, not just inside the app */
          handleOpenRoute((event && event.url) || '');
          consumeWidgetPending(); consumeBubbleQueue(); consumeNativeFocusAction();
        });
        /* cold start from a notification tap: the launch URL is the
           route, and it wins over the default Tasks landing above */
        if (app.getLaunchUrl) guard('launchUrl', function () {
          app.getLaunchUrl().then(function (r) {
            if (r && r.url && /#\//.test(r.url)) handleOpenRoute(r.url);
          }).catch(function () {});
        });
        app.addListener('resume', function () {
          guard('permResume', refreshPermissions);
          if (prefs.bubbleOn !== false)
            guard('bubbleResume', function () { syncBubbleNative(true, true); });
          consumeWidgetPending(); consumeBubbleQueue(); consumeNativeFocusAction();
          /* waking up: if 06:00 passed while the app was away, the
             new day's tasks drop now so he finds them ready */
          guard('settleExpiredResume', settleExpiredLive);
          if (store.live) ensureFocusTick();
          guard('shieldResume', function () { syncShield(true); });
          guard('rotationResume', ensureRotation);
          ensureTomorrowPlan();
          guard('widgetResume', writeWidgetSummary);
          refreshHealth(true).then(renderAll);
          renderAll();
          scheduleNotifications();
        });
        /* hardware/gesture back: close sheet/modal first, then go
           back to Tasks, exit only from Tasks with nothing open */
        app.addListener('backButton', function () {
          var cel = document.getElementById('celebrateOv');
          if (cel && cel.classList.contains('on')) { cel.classList.remove('on'); return; }
          var notif = document.getElementById('notifPanel');
          if (notif && !notif.hidden) {
            var nc = document.getElementById('notifClose');
            if (nc) nc.click(); else notif.hidden = true;
            return;
          }
          if (document.querySelector('.sheet.on, .scrim.on')) { closeSheets(); return; }
          var focus = document.getElementById('focusScreen');
          if (focus && focus.classList.contains('on')) {
            /* back leaves the focus screen only; a live session
               keeps running (notification + timer untouched) */
            closeFocusUI(); return;
          }
          if (calPageOpen) { closeCalendarPage(); return; }
          if (detailCourseId) { closeCourseDetail(); return; }
          var cur = document.querySelector('.screen.on');
          if (cur && cur.dataset.screen !== 'tasks') {
            var nav = $('.bottomnav [data-go="tasks"]');
            if (nav) nav.click();
            return;
          }
          if (app.exitApp) app.exitApp();
        });
      });
    }
    var fl = capPlugin('FocusLive');
    if (fl && fl.addListener) guard('focusListener', function () {
      fl.addListener('action', function () { consumeNativeFocusAction(); });
    });
    /* fallback delivery (no DuckReminders): the tap still carries
       its route in extra.open */
    var lnPlugin = capPlugin('LocalNotifications');
    if (lnPlugin && lnPlugin.addListener) guard('lnListener', function () {
      lnPlugin.addListener('localNotificationActionPerformed', function (event) {
        var extra = event && event.notification && event.notification.extra;
        if (extra && extra.open) handleOpenRoute(extra.open);
      });
    });
    /* task-day rollover at 06:00, when he goes to sleep: the new
       day's tasks drop then, ready for when he wakes. The day
       counter rolls separately at midnight (natural day). */
    var lastDay = todayKey(), lastCalendarDay = calendarTodayKey(), syncTicks = 0;
    /* while a session is live, check the other device every few
       seconds: pausing on the desktop must stop the phone timer
       promptly, not on the next minute tick. liveCheck skips the
       merge/re-post when the cloud live state is not newer. Not
       gated on visibility — the phone timer runs in background. */
    var pollTick = 0;
    setInterval(function () {
      pollTick++;
      /* the socket pushes changes instantly; polling the full doc
         every 1.2s on top of it was pure waste. Socket healthy ->
         30s safety poll. Socket down -> fast poll only while a
         session is live, gentle poll while visible. */
      var healthy = socketHealthy();
      var due = healthy ? (pollTick % 25 === 0)
        : store.live ? true
        : (!document.hidden && pollTick % 5 === 0);
      if (due) guard('syncLive', function () {
        syncNow({ liveCheck: true });
      });
      guard('breakTick', settleBreak);
    }, 1200);
    setInterval(function () {
      if (++syncTicks % 2 === 0 && !document.hidden) guard('syncTick', syncNow);
      /* app left open across his afternoon wake-up: pull the new
         sleep when it lands (throttled inside refreshHealth) */
      if (!document.hidden) guard('healthTick', function () { refreshHealth(false); });
      if (todayKey() !== lastDay) {
        lastDay = todayKey();
        ensureRotation(); ensureRepeats(); ensureTomorrowPlan(); renderAll(); scheduleNotifications(); guard('widgetDay', writeWidgetSummary);
      }
      if (calendarTodayKey() !== lastCalendarDay) {
        /* midnight: studied-today / goal / streak start the new
           natural day; tasks keep their 06:00 day untouched */
        lastCalendarDay = calendarTodayKey();
        guard('freezesDay', function () { if (settleFreezes()) save(); });
        renderAll(); scheduleNotifications(); guard('widgetMidnight', writeWidgetSummary);
      }
      if (store.live) { renderFocusUI(); if (syncTicks % 2 === 0) guard('widgetLive', writeWidgetSummary); }
      syncShield();
    }, 30000);
    window.__wiaBackend = {
      store: function () { return store; },
      renderAll: renderAll, save: save, syncNow: syncNow,
      syncKey: getSyncKey, setSyncKey: setSyncKey,
      createSyncKey: createSyncKey, syncStatus: syncStatusLine,
      setJobFilter: setJobFilter, refreshJobFilter: applyJobFilter, jobFilter: jobFilter,
      openAppLog: openAppLog,
      openTaskSheet: openTaskSheet, openTaskView: openTaskView, postponeTask: postponeTask,
      reminderAt: reminderAt, effectiveRemind: effectiveRemind, parseTaskSentence: parseTaskSentence,
      rollRepeat: rollRepeat, ensureRepeats: ensureRepeats,
      scheduleNotifications: scheduleNotifications, taskOrder: taskOrder,
      syncShield: syncShield, settleExpiredLive: settleExpiredLive,
      handleOpenRoute: handleOpenRoute, qaQuestionHtml: qaQuestionHtml, qaAnswerHtml: qaAnswerHtml,
      gradeNote: gradeNote, dueNotes: dueNotes,
      pullPlaylist: pullPlaylist, ensureRotation: ensureRotation,
      bringDailyTasks: bringDailyTasks,
      checkUpdate: checkUpdate, showUpdatePopup: showUpdatePopup,
      courseInfo: courseInfo, coursesOrdered: coursesOrdered,
      resolveCourseId: resolveCourseId, courseIdForLink: courseIdForLink,
      subscribePush: subscribeServerPush, weeklyReport: weeklyReportData,
      serverBackups: function () { return store.serverBackups || []; },
      rev: function () { return storeRev; },
      touchLesson: touchLesson, touchCourseMeta: touchCourseMeta,
      touchCoursePages: touchCoursePages, touchCourseOrder: touchCourseOrder,
      stampSetting: stampSetting, stampNow: stampNow,
      bulkMissed: bulkMissed, pullTomorrowTask: pullTomorrowTask,
      addTaskTitle: function (title, tag) {
        return addTask({ title: title, tag: tag || 'General' }); },
      addDraftText: function (text, cat) {
        var d = addDraft(text, cat); save(); renderAll(); return d; },
      addDailyNoteText: function (text) {
        var d = addDailyNote(text); save(); renderAll(); return d; },
      setBreakMin: function (mins) {
        settings().shortBreakMin = Math.max(1, Number(mins) || 5);
        stampSetting('shortBreakMin'); save(); renderAll(); },
      setReminderTimes: function (daily, weekly) {
        if (daily) prefs.dailyReminderAt = daily;
        if (weekly) prefs.weeklyAt = weekly;
        savePrefs(); save(); },
      setPref: function (k, v) { prefs[k] = v; savePrefs(); },
      getPref: function (k) { return prefs[k]; },
      mirrorTaskToCourse: mirrorTaskToCourse, setLessonDone: setLessonDone,
      linkTaskToCourse: linkTaskToCourse,
      reconcileTaskCourseLinks: reconcileTaskCourseLinks,
      setQuietHours: function (f, t) { prefs.quietFrom = f; prefs.quietTo = t; prefs.awakeQuietV1 = true; normalizeAwakeQuiet(); savePrefs(); save(); },
      refreshHealth: refreshHealth,
      learnSession: function (secs, suggested) {
        if (secs && suggested) recordLearn('session', secs / 60 / suggested);
        recordDayFeedback();
      },
      assistLearnState: function () { return learnState(); },
      duckRoomState: duckRoomState, openAchievements: openAchievementsSheet,
      sleepState: function () {
        var info = lightDayInfo();
        return { sleepMin: sleepMin(), light: info.light, rough: info.rough,
          suggestedMin: suggestedMin(), suggestedDayMin: suggestedDayMin(),
          mood: mood() };
      },
      commitSession: commitSession, startBreak: startBreak,
      clearBreak: clearBreak, settleBreak: settleBreak,
      activeBreak: activeBreak, deleteDraftCat: deleteDraftCat,
      _test: { syncMerge: syncMerge, syncDoc: syncDoc,
        mergeTask: mergeTask, mergeCourse: mergeCourse,
        mergeDailyItem: mergeDailyItem, mergeDraft: mergeDraft,
        mergeAppItem: mergeAppItem, mergeSession: mergeSession,
        commitSession: commitSession, liveRuns: liveRuns,
        overlapSecs: overlapSecs, studiedSecsOn: studiedSecsOn,
        ensureRotation: ensureRotation, gradeNote: gradeNote,
        achievements: achievements, settleFreezes: settleFreezes,
        restoreFromText: restoreFromText, trackerSig: trackerSig,
        contentHash: contentHash, clampRemoteStamps: clampRemoteStamps,
        draftCats: draftCats, deleteDraftCat: deleteDraftCat,
        startBreak: startBreak,
        settleBreak: settleBreak, clearBreak: clearBreak,
        writeWidgetSummary: writeWidgetSummary,
        consumeNativeFocusAction: consumeNativeFocusAction,
        nativeFocusStart: nativeFocusStart, endFocus: endFocus,
        liveElapsedSecs: liveElapsedSecs, liveLeftSecs: liveLeftSecs,
        updBlocked: updBlocked, pauseFocus: pauseFocus,
        resumeFocus: resumeFocus, flushSave: flushSave,
        docSig: docSig },
      version: (window.FLOW_VERSION || {}).app || ''
    };
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
