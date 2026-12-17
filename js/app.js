/* ============================================================
   WHERE I'M AT — Flow
   A soft, rounded take on the same data. Reads wia.v1 when the
   app runs on its real origin; otherwise runs on local demo data.
   ============================================================ */
(function () {
  'use strict';

  const KEY = 'wia.v1';          // the live app's store - READ ONLY, never written here
  const BOOT_HASH = (typeof location !== 'undefined' && location.hash) ? String(location.hash) : '';
  const FLOW_KEY = 'wia.v3.flow'; // Flow's own store - everything Flow writes goes here
  const DEMO_KEY = 'wia.v3.demo1';
  const PREFS_KEY = 'wia.v3.prefs';
  const APP_VER = (typeof window !== 'undefined' && window.FLOW_VERSION && window.FLOW_VERSION.app) || 'unknown';
  let SESSION_MIN = 25;
  const DUCK_WORK = ['uff… one more task.', 'okay. five more pages.', 'not tired. just done.', 'almost there. promise.', 'one more. then a snack.'];
  const DUCK_DONE = ['told you. worth it.', 'the duck is proud.', 'same time tomorrow?'];

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

  /* ── dates ─────────────────────────────────────────────── */
  const pad = n => String(n).padStart(2, '0');
  const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const parseISO = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
  const DOW = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const DOW1 = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
  const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const MONTH_FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

  let TODAY = iso(new Date());
  const dayStartHour = () => {
    const n = Number((store.settings || {}).dayStartHour);
    return Number.isFinite(n) && n > 0 && n <= 12 ? n : 0;
  };
  function recomputeToday() { TODAY = iso(new Date(Date.now() - dayStartHour() * 3600000)); }

  function mondayOf(dateStr) {
    const d = parseISO(dateStr);
    const wd = (d.getDay() + 6) % 7; // Mon = 0
    return addDays(d, -wd);
  }
  const shortDate = s => { const d = parseISO(String(s).slice(0, 10)); return isNaN(d.getTime()) ? '—' : d.getDate() + ' ' + MONTH[d.getMonth()]; };
  const longDate = s => { const d = parseISO(s); return DOW[d.getDay()] + ', ' + d.getDate() + ' ' + MONTH_FULL[d.getMonth()] + ' ' + d.getFullYear(); };
  function stamp(ms) {
    if (!ms) return '—';
    const d = new Date(ms);
    return d.getDate() + ' ' + MONTH[d.getMonth()];
  }

  /* ── store ─────────────────────────────────────────────── */
  let real = false;
  let storeSource = 'demo'; // 'flow' | 'derived' | 'demo'
  let store = null;

  function seed() {
    const t = new Date();
    const day = 86400000;
    const mk = (i, d, title, est, done, subs) => ({
      id: 'demo' + i, title, tag: 'Study', date: iso(d), notes: '', done,
      subs: subs || [], prio: 'medium', est, kind: '', link: '', time: '',
      remind: 'off', repeat: 'never', repeatDays: [], repeatStart: '', repeatEnd: '',
      u: Date.now()
    });
    const sessions = [];
    for (let i = 0; i < 4; i++) {
      sessions.push({
        id: 'demo-s' + i,
        date: iso(addDays(t, -i)),
        start: Date.now() - (i * day) - 3600000,
        secs: i === 0 ? 40 * 60 : 50 * 60,
        manual: true
      });
    }
    const note = (i, title, sub, time, body) => ({
      id: 'demo-d' + i, title, sub, time, status: '', progress: 0, type: 'video', body, src: 'demo'
    });
    return {
      tasks: [
        mk(1, t, 'CCNA — routing fundamentals', 45, true, [
          { id: 'demo-s1', title: 'Watch the OSPF lesson', done: true },
          { id: 'demo-s2', title: 'Build it in Packet Tracer', done: true }
        ]),
        mk(2, t, 'Read 20 pages of Deep Work', 30, false, [
          { id: 'demo-s3', title: 'Pages 1–10', done: true },
          { id: 'demo-s4', title: 'Pages 11–20', done: false }
        ]),
        mk(3, t, 'SOC notes — IOC triage', 15, false),
        mk(4, addDays(t, -1), 'Packet Tracer lab', 45, true)
      ],
      sessions,
      settings: { theme: 'light', font: 'plain', goalMin: 25, dayGoalMin: 120 },
      freezes: 2,
      frozen: [iso(addDays(t, -3))],
      items: {
        apps: [
          { id: 'demo-a1', title: 'SOC Analyst — Acme', sub: 'LinkedIn', status: 'Submitted', progress: 0, time: '', type: 'video', created: Date.now() - 0.4 * day, src: 'mine', u: Date.now() },
          { id: 'demo-a2', title: 'IT Support — Nimbus', sub: 'Wuzzuf', status: 'Planned', progress: 0, time: '', type: 'video', created: Date.now() - 1.2 * day, src: 'mine', u: Date.now() },
          { id: 'demo-a3', title: 'Cybersecurity Intern — Orca', sub: 'Company site', status: 'Interview', progress: 0, time: '', type: 'video', created: Date.now() - 2.5 * day, src: 'mine', u: Date.now() },
          { id: 'demo-a4', title: 'Helpdesk — Delta', sub: 'Indeed', status: 'Rejected', progress: 0, time: '', type: 'video', created: Date.now() - 4.5 * day, src: 'mine', u: Date.now() }
        ],
        courses: [
          { id: 'demo-c1', title: 'CompTIA Security+', sub: 'Professor Messer', status: '', progress: 42, time: '', type: 'video', link: '', created: Date.now() - 6 * day, u: Date.now() },
          { id: 'demo-c2', title: 'CCNA 200-301', sub: "Jeremy's IT Lab", status: '', progress: 18, time: '', type: 'video', link: '', created: Date.now() - 10 * day, u: Date.now() },
          { id: 'demo-c3', title: 'Deep Work', sub: 'Cal Newport', status: '', progress: 65, time: '', type: 'book', link: '', created: Date.now() - 15 * day, u: Date.now() }
        ],
        daily: [
          note(1, 'OSI model', 'Seven layers, one map for every packet.', '7 Dec', 'OSI model\nSeven layers, one map for every packet.\nPhysical, data link, network, transport, session, presentation, application.\nسؤال: طبقة الـIP بتاعة الـrouting رقم كام؟'),
          note(2, 'TCP three-way handshake', 'SYN, SYN-ACK, ACK — before any data moves.', '6 Dec', 'TCP three-way handshake\nSYN, SYN-ACK, ACK — before any data moves.\nلو شفت SYN متكرر من نفس المصدر، فكّر في scan أو محاولة فتح بورتات.'),
          note(3, 'Windows Event ID 4625', 'A failed logon. Count them before you panic.', '5 Dec', 'Windows Event ID 4625\nA failed logon. Count them before you panic.\nخمس محاولات ورا بعض من IP غريب = تستاهل نظرة.')
        ]
      },
      drafts: [
        { id: 'demo-p1', name: 'Desk lamp for the setup', cat: 'Buy later', at: Date.now() - 0.3 * day, src: null, link: null },
        { id: 'demo-p2', name: 'Post idea: SOC notes', cat: 'Ideas', at: Date.now() - 1.4 * day, src: null, link: null },
        { id: 'demo-p3', name: 'Security+ course link', cat: 'Courses', at: Date.now() - 3 * day, src: null, link: 'https://example.com/secplus' }
      ],
      demo: true
    };
  }

  function normalize(o) {
    if (!o || !Array.isArray(o.tasks)) return null;
    o.tasks.forEach(t => { if (t && typeof t === 'object' && !Array.isArray(t.subs)) t.subs = []; });
    if (!o.items || typeof o.items !== 'object') o.items = {};
    for (const k of ['apps', 'courses', 'daily', 'drafts']) {
      if (!Array.isArray(o.items[k])) o.items[k] = [];
    }
    if (!Array.isArray(o.drafts)) o.drafts = [];
    if (!Array.isArray(o.sessions)) o.sessions = [];
    o.sessions = dropGone(o.sessions, o.sdel);
    o.items.apps = dropGone(o.items.apps, o.adel);
    o.items.courses = dropGone(o.items.courses, o.cdel);
    o.items.daily = dropGone(o.items.daily, o.ddel);
    o.drafts = dropGone(o.drafts, o.ddel);
    if (!o.settings || typeof o.settings !== 'object') o.settings = {};
    if (!Array.isArray(o.frozen)) o.frozen = [];
    o.freezes = Math.max(0, Number(o.freezes) || 0);
    o.frzRun = Math.max(0, Number(o.frzRun) || 0);
    if (!Array.isArray(o.frzLog)) o.frzLog = [];
    if (!Array.isArray(o.distractions)) o.distractions = [];
    if (!Array.isArray(o.qualityRatings)) o.qualityRatings = [];
    if (!Array.isArray(o.phoneReports)) o.phoneReports = [];
    o.phoneReports = o.phoneReports.filter(x => x && typeof x === 'object' && x.id);
    o.qualityRatings = o.qualityRatings.filter(x => x && typeof x === 'object' && x.id);
    o.distractions = o.distractions.filter(x => x && typeof x === 'object' && x.id);
    if (!o.weeklyReviews || typeof o.weeklyReviews !== 'object' || Array.isArray(o.weeklyReviews)) o.weeklyReviews = {};
    if (!o.achievements || typeof o.achievements !== 'object' || Array.isArray(o.achievements)) o.achievements = {};
    if (!o.achievements.earned || typeof o.achievements.earned !== 'object' || Array.isArray(o.achievements.earned)) o.achievements.earned = {};
    if (!o.milestones || typeof o.milestones !== 'object' || Array.isArray(o.milestones)) o.milestones = {};
    if (!o.milestones.seen || typeof o.milestones.seen !== 'object' || Array.isArray(o.milestones.seen)) o.milestones.seen = {};
    return o;
  }

  const gone = (map, id) => Array.isArray(map) ? map.indexOf(id) >= 0 : !!(map && map[id]);
  /* A tombstone only hides a row it is at least as new as. The old check ignored
     the dates, so a delete list written once kept hiding rows that were restored
     and updated afterwards - for ever, on every load, with no way back. */
  const goneNow = (map, row) => {
    if (!row || !row.id || !map) return false;
    if (Array.isArray(map)) return map.indexOf(row.id) >= 0;
    const t = map[row.id];
    if (!t) return false;
    const ts = Number(t) || 0;
    const u = Number(row.u) || 0;
    return !(ts && u && ts < u);
  };
  const dropGone = (arr, map) => (Array.isArray(arr) ? arr : []).filter(x => x && !goneNow(map, x));

  function deriveFromLive(src) {
    const s = JSON.parse(JSON.stringify(src || {}));
    const items = (src && src.items && typeof src.items === 'object') ? src.items : {};
    s.tasks = Array.isArray(src && src.tasks) ? src.tasks : [];
    s.items = Object.assign({}, items, {
      apps: dropGone(items.apps, src && src.adel),
      courses: dropGone(items.courses, src && src.cdel),
      daily: dropGone(items.daily, src && src.ddel),
      drafts: dropGone(items.drafts, src && src.ddel)
    });
    s.drafts = dropGone(Array.isArray(src && src.drafts) ? src.drafts
      : (Array.isArray(items.drafts) ? items.drafts : []), src && src.ddel);
    s.sessions = dropGone(src && src.sessions, src && src.sdel);
    s.settings = Object.assign({}, (src && src.settings) || {});
    s.derivedFrom = KEY;
    s.derivedAt = Date.now();
    return s;
  }

  function loadStore() {
    // 1. Flow's own store always wins
    let raw = null;
    try { raw = localStorage.getItem(FLOW_KEY); } catch (e) {}
    if (raw) {
      try {
        const o = normalize(JSON.parse(raw));
        if (o) { real = true; storeSource = 'flow'; return o; }
      } catch (e) {}
    }
    // 2. first run: derive once from the live app's store, read-only
    try {
      const live = localStorage.getItem(KEY);
      if (live) {
        const o = normalize(deriveFromLive(JSON.parse(live)));
        if (o) {
          real = true;
          storeSource = 'derived';
          try { localStorage.setItem(FLOW_KEY, JSON.stringify(o)); } catch (e) {}
          // only a real dark choice carries over; the old app's light was its default
          if (o.settings && o.settings.theme === 'dark') {
            try {
              const pr = JSON.parse(localStorage.getItem(PREFS_KEY) || 'null') || {};
              if (!pr.theme) { pr.theme = 'dark'; localStorage.setItem(PREFS_KEY, JSON.stringify(pr)); }
            } catch (e) {}
          }
          return o;
        }
      }
    } catch (e) {}
    // 3. no demo store is ever shown as his data, on any origin.
    // 4. nothing anywhere: start empty and ask for a backup. Never show sample rows as his.
    real = false;
    storeSource = 'empty';
    return emptyStore();
  }

  const TRACK_NAME = t => {
    const k = String(t || '').toLowerCase();
    if (k === 'soc') return 'SOC / Cyber';
    if (k === 'it support') return 'IT support';
    if (k === 'training') return 'Training';
    return 'Other';
  };

  /* ── the applications list follows the tracker ───────────
     The job tracker keeps a mirror of its rows on the worker. This page reads
     that mirror with the device's own sync key, so the list and its total are
     the tracker's own numbers: nothing to redeploy, no cache to wait out, and
     nothing for him to press. A row he adds here stays here, and when the
     network is down the page keeps exactly what it already holds. */
  const TRACKER_GAP_MS = 60000;
  let trackerBusy = false, trackerAt = 0;
  function trackerApps(rows) {
    return (rows || []).map((x, i) => {
      const key = String((x && x.id) || i);
      return {
        id: 'trk' + key,
        title: String((x && x.title) || 'Unknown').trim(),
        sub: String((x && x.sub) || 'Not recorded'),
        status: (x && x.status) === 'Applied' ? 'Submitted' : String((x && x.status) || 'Submitted'),
        track: String((x && x.track) || ''),
        url: (x && x.url) || null,
        progress: 0,
        time: String((x && x.time) || ''),
        type: 'video',
        created: x && x.date ? Date.parse(x.date + 'T09:00:00') : Date.now(),
        appliedDate: x && x.date ? String(x.date).slice(0, 10) : '',
        followUpDate: '',
        src: 'tracker',
        u: Date.now()
      };
    });
  }
  async function syncTracker(force) {
    if (trackerBusy || !syncLinked()) return 0;
    if (!force && Date.now() - trackerAt < TRACKER_GAP_MS) return 0;
    trackerAt = Date.now();
    trackerBusy = true;
    try {
      const res = await fetch(SYNC_API + '/apps?k=' + encodeURIComponent(syncKey()), { cache: 'no-store' });
      if (!res.ok) return 0;
      const d = await res.json();
      const rows = (d && d.rows) || [];
      if (!Array.isArray(rows) || !rows.length) return 0;
      const rev = Number(d.rev) || 0;
      const have = (store.items.apps || []).some(a => a && a.src === 'tracker');
      if (rev && rev === (Number(store.appsRev) || 0) && have) return 0;
      const mine = (store.items.apps || []).filter(a => a && a.src !== 'tracker');
      /* dates he set here on a tracker row are his, not the tracker's:
         a re-sync must not throw them away */
      const keptDates = {};
      (store.items.apps || []).forEach(a => { if (a && a.src === 'tracker') keptDates[a.id] = a; });
      const fresh = trackerApps(rows).map(a => {
        const old = keptDates[a.id];
        if (old) {
          if (validDay(old.appliedDate)) a.appliedDate = old.appliedDate;
          if (validDay(old.followUpDate)) a.followUpDate = old.followUpDate;
          if (old.method) a.method = old.method;
          if (old.followDraft) a.followDraft = old.followDraft;
          if (Array.isArray(old.log) && old.log.length) a.log = old.log;
          if (old.status && old.status !== a.status && old.u && old.u > (a.u||0)) a.status = old.status;
        }
        return a;
      });
      store.items.apps = mine.concat(fresh);
      store.appsRev = rev;
      store.appsSeed = 'tracker-v2';
      store.appsAt = Date.now();
      save();
      if (S.tab === 'apps') render();
      return rows.length;
    } catch (e) { return 0; }
    finally { trackerBusy = false; }
  }
  function seedApplications() { return syncTracker(true); }

  /* ── the wrapper app's alarms, owned by Flow ─────────────
     The installed app asks this page for the schedule instead of keeping its
     own copy, so stopping the old app cannot leave dead reminders behind.
     Payload (contract v2): { v:2, dayKey, key, context:{...}, alarms:[{ at, tag,
     kind, title, body, open, minutes, taskId, dayKey }] }. at is absolute epoch ms; tag is unique
     per occurrence; the wrapper replaces the whole list on every call and
     drops past entries and anything past 7 days. */
  const NATIVE_FEED = 'https://where-im-at-push.yousefmuhammad217.workers.dev/items';
  const STUDY_SLOTS = ['16:00', '20:00', '00:00'];
  /* one nudge every hour from 4 PM until 6 AM, silent from 6 AM to 4 PM */
  const HOURLY_FROM = 16;
  const HOURLY_TO = 6;
  const PLAN_SLOT = '21:00';
  /* the learning card rides five minutes behind the task line in the same slot.
     Only a card that arrived within the last few hours is worth putting on the
     phone: a card from yesterday is worse than silence. */
  const CARD_GAP = 0;
  const CARD_FRESH = 6 * 3600 * 1000;
  const CARDS_SEEN_KEY = 'wia.v3.cards';

  /* which cards this device has already put on the phone, and which are booked
     for a slot that has not come round yet. Kept out of the store on purpose:
     this is one device's history, not something to sync to the other one. */
  function cardsState() {
    let st = null;
    try { st = JSON.parse(localStorage.getItem(CARDS_SEEN_KEY) || 'null'); } catch (e) { st = null; }
    if (!st || typeof st !== 'object') st = {};
    if (!st.shown || typeof st.shown !== 'object') st.shown = {};
    if (!Array.isArray(st.pend)) st.pend = [];
    return st;
  }
  function cardsSave(st) {
    try { localStorage.setItem(CARDS_SEEN_KEY, JSON.stringify(st)); } catch (e) {}
  }
  /* a booking whose slot has come round counts as shown, so it never repeats */
  function cardsSettle(st) {
    const now = Date.now();
    const keep = [];
    for (let i = 0; i < st.pend.length; i++) {
      const p = st.pend[i];
      if (!p || !p.id) continue;
      if (Number(p.at) <= now) st.shown[p.id] = Number(p.at) || now;
      else keep.push(p);
    }
    st.pend = keep;
    const ids = Object.keys(st.shown);
    if (ids.length > 200) {
      ids.sort((x, y) => st.shown[x] - st.shown[y]).slice(0, ids.length - 200).forEach(id => delete st.shown[id]);
    }
  }
  const NOTIF_COPY = {
    session_start: ["يلا بينا، التايمر قاعد مستنيك", "أول خمس دقايق وبعدها الدنيا بتمشي", "سيب الموبايل واقعد، نص ساعة بس", "القهوة التركي جاهزة؟ يلا نبدأ ☕", "ابدأ بأي حاجة صغيرة، الباقي هيلحق"],
    mid_session: ["لسه فاضل شوية، وانت ماشي صح", "نص الطريق خلص، كمّل عادي", "خد نفس وارجع تاني بنفس التركيز", "البطة بتقولك كمّل، وانا كمان", "الشغل اللي بتعمله دلوقتي هو الفرق"],
    no_session_today: ["النهارده لسه مفيهوش ولا دقيقة، نبدأ؟", "اليوم فاضي من المذاكرة، عشر دقايق تكفي", "لو مش قادر تذاكر، افتح بس واقعد", "لسه في وقت، ابدأ بأي فيديو قصير", "يومك لسه أبيض، نلوّنه شوية؟"],
    missed_two_days: ["وحشتنا، يومين عدّوا من غير ما نقعد", "مش مشكلة، ابدأ من غير ما تحاسب نفسك", "الجلسة الجديدة بتمسح اللي فات", "رجوعك أهم من الغيبة، يلا بينا", "الخطة لسه مستنياك زي ما هي"],
    streak_at_risk: ["النهارده لسه مفيهوش دقايق، والسلسلة لسه واقفة", "لو ناوي تكمّل السلسلة، لسه فيه وقت النهارده", "دقايق قليلة النهارده تكفي عشان السلسلة تفضل زي ما هي", "السلسلة مش هتقع لوحدها، بس محتاجة دقايق منك النهارده", "لسه فيه وقت قبل ما اليوم يقفل، والسلسلة مستنياك"],
    streak_milestone: ["خمس أيام ورا بعض، شغل نضيف يسطا", "عشرة أيام، الاستريك بقى ليه شخصية", "خمسطاشر يوم ورا بعض، ده مش صدفة", "شهر كامل، الاستريك ده بقى حديد", "الرقم ده مكتوب باسمك، متسيبهوش"],
    task_due: ["في تاسك مستنيك النهارده، ابدأ بيه لو تحب", "التاسك بتاع النهارده لسه واقف مستنيك", "خد التاسك ده الأول، وبعدها ريّح", "مهمة واحدة بس النهارده، تقدر عليها", "التاسك ده نص ساعة وخلاص، يلا"],
    evening_plan: ["الساعة تسعة، نرتب بكرة سوا؟", "يلا نكتب خطة بكرة قبل ما تنام", "بكرة عايز إيه؟ اكتبه في دقيقة", "خطة الليل هي اللي بتخلي الصبح أسهل", "قعدة التسعة الصغيرة، خمس دقايق وخلصنا"],
    day_end_empty: ["اليوم خلص من غير ولا دقيقة، عادي", "مفيش حاجة متسجلة، ومفيش حاجة ضاعت", "نام واقفل اليوم، بكرة صفحة جديدة", "لو تعبان للآخر، النوم راحة مش تقصير", "مش كل يوم شغل، وده طبيعي"],
    encourage: ["انت أقرب ما تكون، كمّل بس", "شغل صغير كل يوم بيجمع لرقم كبير", "الـSOC مش بعيدة، كل صفحة بتقربك", "انا معاك، لو قعدت تقرا بصوت واطي", "اللي بتعمله استثمار، مش مذاكرة وبس"]
  };
  /* short Arabic headings, two or three per situation, so the line on top
     changes with the line under it instead of repeating. The plan and the
     midnight slot keep one fixed heading each. */
  const NOTIF_TITLE_COPY = {
    session_start: ['يلا نبدأ', 'وقت القعدة', 'خمس دقايق بس'],
    mid_session: ['كمّل زي ما انت', 'نص الطريق', 'فاضل شوية'],
    no_session_today: ['اليوم لسه فاضي', 'عشر دقايق تكفي', 'نبدأ من هنا'],
    missed_two_days: ['وحشتنا', 'نرجع تاني', 'الخطة مستنياك'],
    streak_at_risk: ['لسه فيه وقت', 'السلسلة لسه واقفة', 'دقايق بسيطة'],
    streak_milestone: ['الاستريك بيكبر', 'رقم يستاهل', 'شغل نضيف'],
    task_due: ['تاسك مستنيك', 'مهمة النهارده', 'خد التاسك ده'],
    evening_plan: ['خطة بكرة'],
    day_end_empty: ['اليوم خلص', 'عادي، بكرة أحسن', 'اقفل اليوم'],
    encourage: ['كمّل بس', 'انت قريب', 'خطوة صغيرة']
  };
  const NOTIF_TITLE_LATE = 'قبل النوم';
  /* the hourly spine's wordings, one pool per state. Short enough to read at a
     glance, in his own register: warm, Egyptian, a bit of cheek, never a
     scolding. The picker walks each pool, so the same sentence never lands twice
     running even when the state repeats. */
  const SPINE_COPY = {
    task_due: [
      { t: 'يلا نبدأ باللي قدامك', b: ['{task}', '{est} دقيقة'] },
      { t: 'أول سطر في القايمة', b: ['{task}', '{est} دقيقة'] },
      { t: 'ده اللي مستنيك', b: ['{task}', '{est} دقيقة'] },
      { t: 'أسهل حاجة تبدأ بيها', b: ['{task}', '{est} دقيقة'] },
      { t: 'السطر الأول أهو', b: ['{task}', '{est} دقيقة'] },
      { t: 'خد أول خطوة', b: ['{task}', '{est} دقيقة'] },
      { t: 'الحاجة اللي في دماغك', b: ['{task}', '{est} دقيقة'] },
      { t: 'قدامك حاجة واحدة', b: ['{task}', '{est} دقيقة'] },
      { t: 'نبدأ بيها؟', b: ['{task}', '{est} دقيقة'] },
    ],
    encourage: [
      { t: 'مش لازم تبدأ من أول السطر', b: ['من أي حتة، والباقي هيمشي'] },
      { t: 'خمس دقايق وهتلاقي نفسك ماشي', b: ['مفيش مذاكرة بتبدأ بحماس، الحماس بييجي بعدها'] },
      { t: 'النهاردة لسه طويل', b: ['فيه وقت تعمل حاجة صغيرة'] },
      { t: 'يلا نكسر السكون', b: ['أول خمس دقايق هما الوحش'] },
      { t: 'الكتاب مش هيعضّك', b: ['افتح صفحة واحدة وشوف'] },
      { t: 'مفيش حد شايفك', b: ['ابدأ زي ما انت'] },
      { t: 'اقرا صفحة واحدة', b: ['مش محتاج تبدأ من الأول'] },
      { t: 'لو مش قادر، افتح الكتاب', b: ['صفحة واحدة كفاية'] },
      { t: 'اقعد عشر دقايق بس', b: ['لو مليت، تقوم. مفيش خسارة'] },
    ],
    catchup: [
      { t: 'فاضل {left} دقيقة للهدف', b: ['الوقت لسه في إيدك'] },
      { t: 'النهاردة {done} من {goal}', b: ['الباقي بيتلم ببلوك واحد'] },
      { t: '{left} دقيقة تفصلك عن هدف النهاردة', b: ['بلوك واحد بيقفل الفرق'] },
      { t: 'باقي {left} دقيقة', b: ['بلوك واحد بيقفلها'] },
      { t: 'لسه فيه {left} دقيقة في النهاردة', b: ['ابدأ ببلوك واحد'] },
      { t: 'بدأت متأخر مش مشكلة', b: ['{left} دقيقة وتبقى في نص الطريق'] },
      { t: '{done} دقيقة خلصتها، والباقي {left}', b: ['مش كتير خالص'] },
      { t: 'الوقت اللي فاضل كفاية', b: ['{left} دقيقة وتبقى تمام'] },
      { t: 'الهدف {goal} دقيقة، وانت على {done}', b: ['الفرق بيتقفل ببلوك'] },
    ],
    progress: [
      { t: '{done} دقيقة النهاردة', b: ['كمّل على نفس النَفَس'] },
      { t: 'بدأت، وده أهم حاجة', b: ['{done} دقيقة في الحساب'] },
      { t: '{done} دقيقة وانت لسه قادر', b: ['بلوك كمان وتبقى أحسن'] },
      { t: 'الحاجة بتمشي', b: ['{done} دقيقة لحد دلوقتي'] },
      { t: 'مش محتاج تقفل كل حاجة', b: ['{done} دقيقة كفاية للنهاردة'] },
      { t: '{done} دقيقة وانت في النص', b: ['مفيش استعجال'] },
      { t: 'سجلت {done} دقيقة', b: ['ده مش قليل'] },
      { t: 'خطوة كمان بس', b: ['{done} دقيقة في الجيب'] },
      { t: 'الشغل بيكبر لوحده', b: ['{done} دقيقة وانت ماشي صح'] },
    ],
    goal_hit: [
      { t: 'هدف النهاردة خلص', b: ['{done} من {goal} دقيقة'] },
      { t: 'وصلت {goal} دقيقة', b: ['خلاص، الباقي زيادة'] },
      { t: 'اليوم تم', b: ['{done} دقيقة، والهدف كان {goal}'] },
      { t: 'كفاية كده', b: ['{goal} دقيقة خلصوا'] },
      { t: 'الهدف اتحقق', b: ['{done} من {goal}، والباقي وقتك'] },
      { t: 'قفلت النهاردة', b: ['{goal} دقيقة في الحساب'] },
      { t: 'تمام كده', b: ['{done} دقيقة، والهدف {goal}'] },
      { t: 'مفيش مطلوب منك تاني', b: ['{goal} دقيقة خلصوا'] },
      { t: 'وصلت للهدف', b: ['{done} من {goal}، ولو عايز تقف اقف'] },
    ],
    overshoot: [
      { t: 'عديت الهدف', b: ['{done} دقيقة، والهدف كان {goal}'] },
      { t: 'زيادة عن المطلوب', b: ['{done} من {goal}'] },
      { t: '{done} دقيقة، وده فوق الهدف', b: ['خدها زيادة، مش التزام'] },
      { t: 'خلصت وزيادة', b: ['{done} دقيقة النهاردة'] },
      { t: 'الهدف وراك', b: ['{done} من {goal} دقيقة'] },
      { t: 'عديت {goal} دقيقة', b: ['الباقي مش مطلوب'] },
      { t: 'شغل زيادة', b: ['{done} دقيقة، والهدف {goal}'] },
      { t: 'أكتر من اللي خططت', b: ['{done} من {goal}'] },
      { t: 'تقدر تقف هنا', b: ['{done} دقيقة خلصت، والباقي راحة'] },
    ],
    streak_save: [
      { t: 'فاضل {left} دقيقة تحفظ السلسلة', b: ['مش كتير'] },
      { t: '{left} دقيقة والسلسلة في أمان', b: ['بلوك واحد'] },
      { t: 'لو قعدت {left} دقيقة', b: ['السلسلة تفضل زي ما هي'] },
      { t: 'محتاج {left} دقيقة بس', b: ['بعدها اريح'] },
      { t: '{left} دقيقة تفصل بينك وبين السلسلة', b: ['وانت قادر عليها'] },
      { t: 'السلسلة محتاجة {left} دقيقة', b: ['مش أكتر'] },
      { t: '{left} دقيقة النهاردة وتحافظ عليها', b: ['اختار أي حاجة'] },
      { t: 'لو مش قادر على كتير', b: ['{left} دقيقة كفاية'] },
      { t: '{left} دقيقة وتبقى محفوظة', b: ['بعدها نام مرتاح'] },
    ],
    missed: [
      { t: 'يومين عدّوا', b: ['النهاردة يوم جديد، مش لازم نفتكرهم'] },
      { t: 'رجعنا', b: ['ابدأ بالحاجة الأسهل'] },
      { t: 'مش لازم تعوّض', b: ['ابدأ من النهاردة بس'] },
      { t: 'الحاجة لسه مكانها', b: ['افتحها واقرا سطر'] },
      { t: 'مفيش حساب مفتوح', b: ['ابدأ زي أول مرة'] },
      { t: 'الكتاب مستني', b: ['صفحة واحدة النهاردة'] },
      { t: 'ابدأ صغير', b: ['عشر دقايق وخلاص'] },
      { t: 'مفيش حد بيعد', b: ['ابدأ من أي حتة'] },
      { t: 'النهاردة مش امتحان', b: ['اقرا حاجة واحدة بس'] },
    ],
  };
  /* one encouragement inside a running session: warm, short, and it never asks
     for anything or reports a number it cannot keep true */
  const SESSION_CHEER = [
    'كمل زي ما انت',
    'انت في النص، تمام',
    'قعدتك شغالة، كمل',
    'دقيقتين كمان وتخلص',
    'ماشي حالك، متوقفش'
  ];
  function sessionCheerLine(id) {
    const s = String(id || '');
    let h = 7;
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 100003;
    return SESSION_CHEER[h % SESSION_CHEER.length];
  }
  /* the four categories a line can belong to. The page names the category and
     nothing else: which channel it lands in is the wrapper's call, so a new
     label or order costs no change here. */
  const NOTIF_CATS = ['plan', 'learn', 'progress', 'streak'];
  function alarmCat(kind, sit) {
    const k = String(kind || '');
    const x = String(sit || '');
    if (k === 'card') return 'learn';
    if (k === 'session') return 'progress';
    if (x === 'streak_save' || x === 'streak_at_risk' || x === 'streak_milestone') return 'streak';
    if (x === 'goal_hit' || x === 'overshoot' || x === 'keep_going') return 'progress';
    return 'plan';
  }
  /* one task is named once a day, and one line goes out a minute. The record
     lives in this device's storage so a reload, a re-pull or a rebuilt schedule
     cannot name the same task a second time on the same day. */
  const NAMED_KEY = 'wia.v3.named';
  function namedState() {
    let st = null;
    try { st = JSON.parse(localStorage.getItem(NAMED_KEY) || 'null'); } catch (e) { st = null; }
    if (!st || typeof st !== 'object' || st.day !== TODAY || !st.ids || typeof st.ids !== 'object') {
      st = { day: TODAY, ids: {} };
    }
    return st;
  }
  function namedSave(st) {
    try { localStorage.setItem(NAMED_KEY, JSON.stringify(st)); } catch (e) {}
  }
  /* what is left of this one task: its own estimate less what he has already
     logged against it today. Never the day's number, never a zero. */
  function taskLeftMinutes(task) {
    const est = Math.round(Number(task && task.est) || 0);
    if (est <= 0) return 0;
    let logged = 0;
    (store.sessions || []).forEach(x => {
      if (!x || dayOf(x.date) !== TODAY) return;
      if (String(x.taskId || '') !== String((task && task.id) || '')) return;
      logged += Math.round((Number(x.secs) || 0) / 60);
    });
    return Math.max(5, Math.round(est - logged));
  }
  /* the last pass before the schedule leaves the page: one alarm a minute, and
     a task named once a day. A second alarm in the same minute is dropped, and
     an alarm that would name a task already named today falls back to its plain
     line, so the same sentence can never land five times in one minute. */
  function tidyAlarms(list) {
    const st = namedState();
    const usedMinute = {};
    const out = [];
    list.slice().sort((a, b) => a.at - b.at).forEach(a => {
      const m = Math.floor(Number(a.at) / 60000);
      if (usedMinute[m]) return;
      usedMinute[m] = 1;
      if (NOTIF_CATS.indexOf(String(a.cat || '')) < 0) a.cat = alarmCat(a.kind, '');
      const tid = String(a.taskId || '');
      if (tid && a.dayKey !== TODAY) { a.taskId = ''; }   /* a later day cannot name today's task */
      else if (tid) {
        if (st.ids[tid]) {
          if (a._plainT) a.title = a._plainT;
          if (a._plainB !== undefined) a.body = a._plainB;
          a.taskId = '';
        } else {
          st.ids[tid] = 1;
        }
      }
      out.push(a);
    });
    namedSave(st);
    return out;
  }
  function notifTitleCopy(sit) { const a = NOTIF_TITLE_COPY[sit]; return Array.isArray(a) && a.length ? a : null; }
  function notifCopy(sit) { const a = NOTIF_COPY[sit]; return Array.isArray(a) && a.length ? a : null; }
  function notifAnchor() {
    const s = store.settings || (store.settings = {});
    let a = s.notifAnchor;
    if (!a || typeof a !== 'object' || !a.day) {
      a = s.notifAnchor = { day: TODAY, idx: {} };
      try { localStorage.setItem(real ? FLOW_KEY : DEMO_KEY, JSON.stringify(store)); } catch (e) {}
    }
    if (!a.idx || typeof a.idx !== 'object') a.idx = {};
    return a;
  }
  /* one line per situation, in turn: the stored index moves one step per day,
     and each further occurrence in the same payload steps on from there */
  /* the heading and the line step together: the same index that picks the line
     picks its heading, so a heading never lands on a line it does not fit */
  function notifPick(sit, k) {
    const lines = notifCopy(sit);
    if (!lines) return null;
    const a = notifAnchor();
    const days = Math.max(0, Math.round((Date.parse(TODAY) - Date.parse(a.day)) / 86400000));
    const base = ((Number(a.idx[sit]) || 0) + days) % lines.length;
    const i = (base + (Number(k) || 0)) % lines.length;
    const titles = notifTitleCopy(sit);
    return { line: lines[i], title: titles ? titles[i % titles.length] : '' };
  }
  function notifLine(sit, k) { const p = notifPick(sit, k); return p ? p.line : ''; }
  function notifTitle(sit, k) { const p = notifPick(sit, k); return p ? p.title : ''; }

  /* ── the two notifications a running session owes on the desk ────
     Five minutes out and at zero, both read off the same remaining clock the
     bar and the focus page read, so this browser cannot drift away from the
     session it is watching. Each fires once per session: the session's own id
     is remembered here, in this browser only, so a refresh, a resume or a
     second device cannot fire it a second time. */
  const SESSION_NOTIF = {
    soon: { title: 'فاضل خمس دقايق', body: 'باقي خمس دقايق وتخلص الجلسة', tag: 'flow-soon' },
    done: { title: 'الجلسة خلصت', body: 'الوقت اللي قعدته اتسجل', tag: 'flow-done' }
  };
  const FIVE_MIN = 5 * 60000;
  const SESS_NOTIF_KEY = 'wia.v3.sessNotif';
  const sessSeen = {};   // last remaining ms this page saw per session
  function sessNotifSeen() {
    try {
      const v = JSON.parse(localStorage.getItem(SESS_NOTIF_KEY) || '{}');
      return v && typeof v === 'object' ? v : {};
    } catch (e) { return {}; }
  }
  function sessNotifMark(id, which) {
    const m = sessNotifSeen();
    m[id] = m[id] || {};
    m[id][which] = 1;
    const ids = Object.keys(m);
    for (let i = 0; i < ids.length - 8; i++) delete m[ids[i]];
    try { localStorage.setItem(SESS_NOTIF_KEY, JSON.stringify(m)); } catch (e) {}
  }
  /* the session this page is watching: the one it is running itself, or the one
     the other device is running and the bar is showing */
  function sessWatched() {
    const l = store.live;
    if (running && (!l || !running.liveId || running.liveId === l.id)) {
      return { id: 'run:' + (running.liveId || running.startedAt), ms: remainingMs(), paused: !!running.paused };
    }
    if (l) return { id: 'live:' + l.id, ms: liveLeft(), paused: !!l.paused };
    return null;
  }
  /* the browser asks once, from the click that starts a session, so the two
     session notifications can actually appear later */
  function askSessionNotif() {
    const ln0 = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.LocalNotifications;
    if (ln0) { ln0.requestPermissions().catch(() => {}); return; }
    if (!real || inWrapper()) return;
    if (!('Notification' in window)) return;
    if (Notification.permission !== 'default') return;
    const ln = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.LocalNotifications;
    if (ln) { ln.requestPermissions().catch(() => {}); return; }
    try { Notification.requestPermission().catch(() => {}); } catch (e) {}
  }
  function sessionNotify() {
    if (!real || inWrapper() || !isDesk()) return;
    const w = sessWatched();
    if (!w) { Object.keys(sessSeen).forEach(k => { delete sessSeen[k]; }); return; }
    const prev = sessSeen[w.id];
    sessSeen[w.id] = w.ms;
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    if (w.paused) return;
    const seen = sessNotifSeen()[w.id] || {};
    if (w.ms <= 0) {
      if (seen.done) return;
      sessNotifMark(w.id, 'done');
      showNotification(SESSION_NOTIF.done.title, SESSION_NOTIF.done.body, SESSION_NOTIF.done.tag);
      return;
    }
    if (seen.soon || w.ms > FIVE_MIN) return;
    /* the crossing is the normal case; a page opened in the last minutes of a
       session still gets the five-minute word once, but not when the end is
       already seconds away */
    const crossed = prev !== undefined && prev > FIVE_MIN;
    const openedLate = prev === undefined && w.ms >= 60000;
    if (!crossed && !openedLate) return;
    sessNotifMark(w.id, 'soon');
    showNotification(SESSION_NOTIF.soon.title, SESSION_NOTIF.soon.body, SESSION_NOTIF.soon.tag);
  }
  /* two notifications in a row never carry the same heading. The walk follows
     the order he will actually receive them; a heading that repeats steps to
     the next one for the same situation, so it still fits its own line, and the
     fixed headings (the plan, the midnight slot) are never rewritten. */
  function spaceNotifTitles(list) {
    const order = list.map((a, i) => i).sort((x, y) => (list[x].at || 0) - (list[y].at || 0));
    let prev = '';
    order.forEach(i => {
      const t = list[i].title;
      const titles = notifTitleCopy(list[i]._sit);
      if (t && t === prev && titles && titles.length > 1) {
        const alt = titles[(titles.indexOf(t) + 1) % titles.length];
        if (alt && alt !== prev) list[i].title = alt;
      }
      prev = list[i].title;
    });
    return list;
  }
  /* the line advances with the hour, not with the situation: two nudges an hour
     apart never carry the same pair, and a payload rebuilt between them lands
     on the same line again instead of drifting */
  function hourIndex(ms) { return Math.floor((Number(ms) || 0) / 3600000); }
  function dayShift(key, n) {
    const d = new Date(String(key) + 'T12:00:00');
    d.setDate(d.getDate() + n);
    return iso(d);
  }
  /* which line a study nudge carries when there is no card to show; only for
     the next 12 hours, because Flow cannot know how a later day will go */
  function studySituation(slot, ms) {
    const mins = minutesOn(TODAY);
    const open = (store.tasks || []).filter(t => t.date === TODAY && !t.done);
    const lateSlot = Number(String(slot).split(':')[0]) === 0;
    /* a line that talks about today's numbers is only trusted for the next few
       hours: the payload carries a week of alarms, and a day can change under a
       line that was written this morning. Anything further out says nothing
       about his numbers at all. */
    if (ms - Date.now() > 4 * 3600 * 1000) return 'encourage';
    if (lateSlot) return mins <= 0 ? 'day_end_empty' : 'encourage';
    if (mins <= 0) {
      const y = minutesOn(dayShift(TODAY, -1));
      if (y <= 0 && streak() === 0) return 'missed_two_days';
      /* the streak is only ever at risk while today is still empty, the streak
         is real, and enough of the day is left to save it */
      const end = new Date();
      end.setHours(24 + dayStartHour(), 0, 0, 0);
      if (streak() > 0 && ms <= end.getTime() - 20 * 60000) return 'streak_at_risk';
      return 'no_session_today';
    }
    /* minutes are already logged today, so nothing is at risk and nothing warns */
    return open.length ? 'task_due' : 'encourage';
  }
  /* the task name is the notification's own title, standing alone, and the
     Arabic sits under it: an English term never runs inside an Arabic sentence.
     Today only, because a week of lines cannot know what tomorrow holds. */
  function notifTaskName(task, dayKey) {
    if (!task || !task.title) return '';
    if (String(dayKey) !== TODAY) return '';
    const name = String(task.title).replace(/\s+/g, ' ').trim();
    if (!name) return '';
    return name.length > 60 ? name.slice(0, 59).trim() + '\u2026' : name;
  }
  function notifTaskBody(task) {
    const est = Math.round(Number(task && task.est) || 0);
    return '\u0627\u0644\u062a\u0627\u0633\u0643 \u0627\u0644\u062c\u0627\u064a' + (est > 0 ? ' \u00b7 ' + est + ' \u062f\u0642\u064a\u0642\u0629' : '');
  }
  /* how far the day has come against his goal, on the one fixed line of the
     day. Today only, and only once the day has minutes: a zero is a scoreboard.
     The number is read when the schedule is built, and the schedule is rebuilt
     on every change, so it is as fresh as this device knows. */
  function notifGoalLine(dayKey) {
    if (String(dayKey) !== TODAY) return '';
    const mins = Math.round(minutesOn(TODAY));
    const g = Math.round(goal());
    if (mins <= 0 || g <= 0) return '';
    return '\u0627\u0644\u0646\u0647\u0627\u0631\u062f\u0647 ' + mins + ' \u0645\u0646 ' + g + ' \u062f\u0642\u064a\u0642\u0629';
  }
  let nativeJson = '';
  let testAlarm = null;   // a one-off alarm that rides along in every payload until it fires
  let nativeTimer = null;

  function nativeBridge() {
    return (typeof window !== 'undefined' && window.WiaAndroid) ? window.WiaAndroid : null;
  }

  /* A crash before the page draws leaves nothing behind, so the next blank
     screen tells us what threw on the phone itself. The last few errors stay on
     the device and each one is handed to the wrapper's logger when this build
     of the wrapper has one; Settings shows them next to the notification log. */
  const ERR_KEY = 'wia.v3.errs';
  function errLogList() {
    try {
      const v = JSON.parse(localStorage.getItem(ERR_KEY) || '[]');
      return Array.isArray(v) ? v : [];
    } catch (e) { return []; }
  }
  function errLogAdd(kind, msg, src, line, col) {
    const rec = {
      t: Date.now(), kind: String(kind || 'error'), msg: String(msg || '').slice(0, 300),
      src: String(src || '').split('/').pop().slice(0, 60), line: Number(line) || 0, col: Number(col) || 0
    };
    try { localStorage.setItem(ERR_KEY, JSON.stringify(errLogList().concat([rec]).slice(-8))); } catch (e) {}
    const b = nativeBridge();
    if (b) {
      const line1 = 'page ' + rec.kind + ': ' + rec.msg + ' @ ' + (rec.src || 'inline') + ':' + rec.line;
      const names = ['log', 'diag', 'note'];
      for (let i = 0; i < names.length; i++) {
        try { if (typeof b[names[i]] === 'function') { b[names[i]](line1); return rec; } } catch (e) {}
      }
    }
    return rec;
  }
  function errLogText() {
    const list = errLogList();
    if (!list.length) return '';
    return list.slice(-5).map(function (r) {
      const d = new Date(Number(r && r.t) || 0);
      const hm = ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
      return hm + ' ' + (r.kind || 'error') + ': ' + (r.msg || '') + ' (' + (r.src || 'inline') + ':' + (r.line || 0) + ')';
    }).join('\n');
  }
  if (typeof window !== 'undefined' && !window.__wiaErrHook) {
    window.__wiaErrHook = true;
    window.addEventListener('error', function (e) {
      try { if (e && e.message) errLogAdd('error', e.message, e.filename, e.lineno, e.colno); } catch (x) {}
    });
    window.addEventListener('unhandledrejection', function (e) {
      try {
        const r = e && e.reason;
        errLogAdd('promise', (r && (r.message || r)) || 'rejected', '', 0, 0);
      } catch (x) {}
    });
  }
  /* inside the installed app the wrapper owns notifications; the browser
     permission path below is meaningless there, so every notification
     decision asks these two first */
  function inWrapper() { return !!nativeBridge() || !!(window.Capacitor && window.Capacitor.Plugins); }
  function bridgeHas(m) { const b = nativeBridge(); return !!(b && typeof b[m] === 'function'); }
  /* the wrapper calls this when the Android permission dialog closes, because
     askNotif's own return can be false while the answer is still pending */
  if (typeof window !== 'undefined') {
    window.WiaNotifResult = function (ok) {
      try { toast(ok ? 'Notifications on' : 'Notifications are still off'); } catch (e) {}
      try { render(); } catch (e) {}
    };
  }
  function studySlots() {
    const a = store.settings && store.settings.studyAt;
    if (Array.isArray(a) && a.length === 3 && a.every(x => /^\d{1,2}:\d{2}$/.test(String(x)))) return a.map(String);
    return STUDY_SLOTS.slice();
  }
  function planSlot() { return String((store.settings && store.settings.eveningAt) || PLAN_SLOT); }
  function hourlySlots() {
    const out = [];
    for (let h = HOURLY_FROM; h !== HOURLY_TO; h = (h + 1) % 24) out.push((h < 10 ? '0' : '') + h + ':00');
    return out;
  }
  function slotMinutes(hhmm) {
    const m = String(hhmm).match(/^(\d{1,2}):(\d{2})$/);
    return m ? [Number(m[1]), Number(m[2])] : [0, 0];
  }
  function nextTimes(hhmm, count) {
    const hm = slotMinutes(hhmm);
    const out = [];
    const d = new Date();
    d.setHours(hm[0], hm[1], 0, 0);
    if (d.getTime() <= Date.now() + 60000) d.setDate(d.getDate() + 1);
    for (let i = 0; i < count; i++) {
      out.push({ ms: d.getTime(), day: iso(d) });
      d.setDate(d.getDate() + 1);
    }
    return out;
  }
  function feedItems() {
    const c = store.itemsCache;
    return c && Array.isArray(c.items) ? c.items : [];
  }
  function feedLine(item) {
    const first = String((item && item.t) || '').split('\n').map(x => x.trim()).filter(Boolean)[0];
    return first ? first.slice(0, 140) : '';
  }
  function syncKey() {
    try { return localStorage.getItem('wia.synck') || ''; } catch (e) { return ''; }
  }
  /* the late guard. In the last hour before the day closes, when he is short of
     the goal but within reach, one line names the number that would finish it.
     No comment on the day, no encouragement, just the number. */
  /* how a number of minutes reads to a person: one minute, two, three to ten,
     then the plain singular. Used by every line that names a count. */
  function arabicMinutes(n) {
    const v = Math.round(Number(n) || 0);
    if (v === 1) return '\u062f\u0642\u064a\u0642\u0629 \u0648\u0627\u062d\u062f\u0629';
    if (v === 2) return '\u062f\u0642\u064a\u0642\u062a\u064a\u0646';
    if (v <= 10) return v + ' \u062f\u0642\u0627\u064a\u0642';
    return v + ' \u062f\u0642\u064a\u0642\u0629';
  }
  function guardHour() { return (23 + dayStartHour()) % 24; }
  function notifGuard() {
    const mins = Math.round(minutesOn(TODAY));
    const g = Math.round(goal());
    if (g <= 0 || mins <= 0) return null;
    const left = g - mins;
    if (left <= 0 || left > 60) return null;
    const w = arabicMinutes(left);
    return { title: '\u0642\u0628\u0644 \u0645\u0627 \u0627\u0644\u064a\u0648\u0645 \u064a\u062e\u0644\u0635', body: '\u0641\u0627\u0636\u0644 ' + w + ' \u0639\u0644\u0649 \u0647\u062f\u0641 \u0627\u0644\u0646\u0647\u0627\u0631\u062f\u0647' };
  }
  const NUDGE_KEY = 'wia.v3.nudge';
  /* what the last check-in named, so the same task is never named twice in a
     row. A booked line counts once its time has come round. */
  function nudgeState() {
    let st = null;
    try { st = JSON.parse(localStorage.getItem(NUDGE_KEY) || 'null'); } catch (e) { st = null; }
    if (!st || typeof st !== 'object') st = {};
    if (typeof st.last !== 'string') st.last = '';
    if (!Array.isArray(st.pend)) st.pend = [];
    return st;
  }
  function nudgeSave(st) {
    try { localStorage.setItem(NUDGE_KEY, JSON.stringify(st)); } catch (e) {}
  }
  function nudgeSettle(st) {
    const now = Date.now();
    const keep = [];
    for (let i = 0; i < st.pend.length; i++) {
      const p = st.pend[i];
      if (!p || !p.id) continue;
      if (Number(p.at) <= now) st.last = String(p.id);
      else keep.push(p);
    }
    st.pend = keep;
  }
  /* every alarm's own words, kept here so the fire-time refresh can hand back
     the line that belongs to the alarm that is firing instead of one global
     sentence. The map is replaced with each payload, the way the wrapper
     replaces the whole schedule. */
  const ARMLINES_KEY = 'wia.v3.armLines';
  function armLinesRead() {
    try { const o = JSON.parse(localStorage.getItem(ARMLINES_KEY) || '{}'); return o && typeof o === 'object' ? o : {}; } catch (e) { return {}; }
  }
  function rememberArmLines(list) {
    const now = Date.now();
    const map = {};
    (list || []).forEach(a => {
      if (!a || !a.tag) return;
      map[a.tag] = { t: a.title || '', b: a.body || '', at: Number(a.at) || 0, k: a.kind || '' };
    });
    const old = armLinesRead();
    Object.keys(old).forEach(k => {
      const v = old[k];
      if (v && Number(v.at) > now - 3600000 && !map[k]) map[k] = v;
    });
    try { localStorage.setItem(ARMLINES_KEY, JSON.stringify(map)); } catch (e) {}
  }
  /* the line armed for this tag, or for whichever alarm is due right now */
  function armLineFor(tag) {
    const map = armLinesRead();
    const now = Date.now();
    if (tag && map[tag]) {
      const v = map[tag];
      const at = Number(v.at) || 0;
      /* its own words for a line that is due or has just gone off; a tag from
         hours away is not what is on the phone right now */
      if (v && at >= now - 3 * 3600000 && at <= now + 10 * 60000) return { title: v.t, body: v.b, open: '#/tasks', state: 'line' };
    }
    if (!tag) {
      let best = null;
      Object.keys(map).forEach(k => {
        const v = map[k];
        if (!v) return;
        const d = Math.abs(Number(v.at) - now);
        if (d <= 300000 && (!best || d < best.d)) best = { d: d, v: v };
      });
      if (best) return { title: best.v.t, body: best.v.b, open: '#/tasks', state: 'line' };
    }
    return null;
  }
  /* one line for right now. The same state the schedule is built from, read at
     the moment it is asked for, with the wording that would come next. It
     changes nothing: no timer, no store, no rotation step. This is the hook a
     wrapper can call just before it fires, so the line is true at fire time
     instead of at build time. */
  function flowLineNow(arg) {
    try {
    /* the alarm that is firing brings its own words */
    const armedTag = typeof arg === 'string' ? arg : (arg && typeof arg === 'object' ? String(arg.tag || '') : '');
    const armed = armLineFor(armedTag);
    if (armed) {
      const head = String(armed.title || '').trim() || String(armed.body || '').trim();
      if (head) return { title: head, body: armed.body || '', open: '#/tasks', state: 'line' };
    }
    if (!store || typeof store !== 'object' || !Array.isArray(store.tasks)) return null;
    const ns = nudgeState();
    const mins = Math.round(minutesOn(TODAY));
    const goalNum = Math.round(Number((store.settings || {}).dayGoalMin) || 120);
    const openList = (store.tasks || []).filter(t => t.date === TODAY && !t.done);
    const task = openList.length ? openList[0] : null;
    const taskName = task ? notifTaskName(task, TODAY) : '';
    const left = Math.round(goalNum - mins);
    const hour = new Date().getHours();
    const closingHour = guardHour();
    const lastActive = (store.sessions || []).reduce((a, x) => {
      if (!x || dayOf(x.date) !== TODAY) return a;
      const end = (Number(x.start) || 0) + (Number(x.secs) || 0) * 1000;
      return end > a ? end : a;
    }, 0);
    let state;
    if (goalNum > 0 && mins >= goalNum + 20) state = 'overshoot';
    else if (goalNum > 0 && mins >= goalNum) state = 'goal_hit';
    else if (mins <= 0 && streak() > 0 && hour === closingHour) state = 'streak_save';
    else if (mins > 0 && lastActive > 0 && Date.now() - lastActive > 3 * 3600 * 1000
             && hour !== HOURLY_FROM && hour !== ((HOURLY_FROM + 1) % 24)) state = 'quiet';
    else state = 'pull';
    const st2 = state === 'pull' ? (openList.length ? 'task_due' : 'encourage')
      : state === 'quiet' ? 'encourage'
      : state === 'keep_going' ? 'progress'
      : state;
    const pickNow = poolPick(st2, {
      task: taskName,
      est: task ? String(Math.round(Number(task.est) || 0)) : '',
      left: String(Math.max(0, left)),
      done: String(Math.max(0, mins)),
      goal: String(Math.max(0, goalNum))
    }, false);
    return { title: pickNow.title, body: pickNow.body, open: '#/tasks', state: st2 };
    } catch (e) { return null; }
  }
  if (typeof window !== 'undefined') {
    window.flowLineNow = flowLineNow;
    /* the notification's own buttons. The wrapper calls this with 'pause',
       'resume' or 'stop' and logs what comes back. It runs the same functions the
       buttons on the screen run, so the wrapper hears the same studyPause,
       studyResume and studyStop it hears when he taps them. It never draws a
       state the page has not taken: it reads the answer back out of the page and
       says whether it acted, and it holds nothing that depends on the focus
       screen being on show. */
    window.WiaAction = function (a) {
      const what = String(a == null ? '' : a).trim().toLowerCase();
      if (!running) return false;
      const was = !!running.paused;
      try {
        if (what === 'pause' && !was) togglePause();
        else if (what === 'resume' && was) togglePause();
        else if (what === 'stop') endFocus();
        else return false;
      } catch (e) {}
      if (what === 'pause') return !!(running && running.paused);
      if (what === 'resume') return !!(running && !running.paused);
      return !running;
    };
    /* a wrapper that loads this page in a hidden WebView must not guess with a
       timer: the store is read synchronously at boot, so the hook is callable
       the moment the load event has passed */
    window.flowReady = false;
    const markFlowReady = () => { window.flowReady = true; };
    if (document.readyState === 'complete') setTimeout(markFlowReady, 0);
    else window.addEventListener('load', () => setTimeout(markFlowReady, 0));
  }



  /* the pool: eight states, one line each fire, and no line that has been used
     in the last seven days. The log lives on the device, so a reload does not
     forget it. A line whose body needs a number or a task name that this fire
     does not have is skipped, never shown half filled. */
  const POOL_KEY = 'wia.v3.poolUsed';
  const POOL_DAYS = 7;
  function poolUsed() {
    try { const o = JSON.parse(localStorage.getItem(POOL_KEY) || '{}'); return o && typeof o === 'object' ? o : {}; } catch (e) { return {}; }
  }
  function poolSave(o) { try { localStorage.setItem(POOL_KEY, JSON.stringify(o)); } catch (e) {} }
  function poolFill(parts, vars) {
    const out = [];
    for (let i = 0; i < parts.length; i++) {
      const p = String(parts[i]);
      const need = p.match(/\{([a-z]+)\}/g) || [];
      let ok = true;
      let line = p;
      need.forEach(tag => {
        const k = tag.slice(1, -1);
        const v = vars[k];
        if (v === '' || v === null || v === undefined) { ok = false; return; }
        line = line.split(tag).join(String(v));
      });
      if (!ok) return null;
      if (String(line).trim()) out.push(line);
    }
    return out.length ? out : null;
  }
  function poolPick(state, vars, record) {
    const rows = SPINE_COPY[state] || SPINE_COPY.encourage;
    const used = poolUsed();
    const now = Date.now();
    const limit = POOL_DAYS * 24 * 3600 * 1000;
    const fresh = [];
    for (let i = 0; i < rows.length; i++) {
      const at = Number(used[state + '#' + i]) || 0;
      if (at && now - at < limit) continue;
      if (!poolFill(rows[i].b, vars)) continue;
      if (!poolFill([rows[i].t], vars)) continue;   // a title we cannot fill is not a candidate
      fresh.push(i);
    }
    let idx = fresh.length ? fresh[Math.floor(Math.random() * fresh.length)] : -1;
    if (idx < 0) {
      /* every line for this state is inside the seven days: the oldest one comes
         back rather than nothing being said */
      let oldest = 0, oldestAt = Infinity;
      for (let i = 0; i < rows.length; i++) {
        const at = Number(used[state + '#' + i]) || 0;
        if (at < oldestAt) { oldestAt = at; oldest = i; }
      }
      idx = oldest;
    }
    if (record) { used[state + '#' + idx] = now; poolSave(used); }
    /* both halves leave here filled: a {left} that reaches the phone is worse
       than a plain line, so a row that cannot be filled is passed over */
    let head = poolFill([rows[idx].t], vars);
    let body = poolFill(rows[idx].b, vars);
    if (!head || !body) {
      for (let i = 0; i < rows.length; i++) {
        const h = poolFill([rows[i].t], vars);
        const bd = poolFill(rows[i].b, vars);
        if (h && bd) { head = h; body = bd; break; }
      }
    }
    return { title: String((head && head[0]) || '').trim(), body: (body || []).join('\n') };
  }

  function nativePayload() {
    /* each situation steps to its next line per occurrence, so no line repeats
       back to back even when two slots share the same situation */
    const seen = {};
    const nextK = sit => (seen[sit] = (seen[sit] || 0) + 1) - 1;
    const open = (store.tasks || []).filter(t => t.date === TODAY && !t.done);
    const mins = minutesOn(TODAY);
    const goalMin = Number((store.settings || {}).dayGoalMin) || 120;
    const sess = Math.max(5, Number((store.settings || {}).sessionMin) || SESSION_MIN);
    const alarms = [];
    studySlots().forEach((slot, si) => {
      nextTimes(slot, 7).forEach((t, k) => {
        const task = open.length ? open[k % open.length] : null;
        const sit = studySituation(slot, t.ms);
        const kk = hourIndex(t.ms);
        const lateSlot = Number(String(slot).split(':')[0]) === 0;
        const tName = notifTaskName(task, t.day);
        alarms.push({
          at: t.ms,
          tag: 'flow:study:' + slot + ':' + t.day,
          kind: 'study',
          cat: alarmCat('study', sit),
          title: (lateSlot ? NOTIF_TITLE_LATE : notifTitle(sit, kk)),
          _sit: lateSlot ? '' : sit,
          _plainT: (lateSlot ? NOTIF_TITLE_LATE : notifTitle(sit, kk)),
          _plainB: notifLine(sit, kk),
          body: tName ? (Math.round(Number(task && task.est) || 0) > 0 ? tName + '\n' + Math.round(Number(task.est)) + ' \u062f\u0642\u064a\u0642\u0629' : tName) : notifLine(sit, kk),
          open: '#/tasks',
          minutes: Math.round(sess),
          taskId: String((task && task.id) || ''),
          dayKey: t.day
        });
      });
    });
    const busy = {};
    studySlots().forEach(x => { busy[x] = 1; });
    busy[planSlot()] = 1;
    const busySlots = studySlots().concat([planSlot()]);
    /* a check-in a few minutes either side of a study line or the plan would say
       the same thing twice in a row, so those hours are left alone */
    const minsOf = hhmm => {
      const p = String(hhmm || '').split(':');
      return (Number(p[0]) * 60 + Number(p[1])) || 0;
    };
    const nearSlot = slot => {
      const m = minsOf(slot);
      for (let i = 0; i < busySlots.length; i++) {
        let d = Math.abs(m - minsOf(busySlots[i]));
        if (d > 720) d = 1440 - d;
        if (d <= 15) return true;
      }
      return false;
    };
    hourlySlots().forEach(slot => {
      if (busy[slot]) return;                 // the study line at that minute is that hour's own line
      nextTimes(slot, 7).forEach((t, k) => {
        const sit = studySituation(slot, t.ms);
        const task = open.length ? open[k % open.length] : null;
        const kk = hourIndex(t.ms);
        alarms.push({
          at: t.ms,
          tag: 'flow:hour:' + t.day + ':' + slot,
          kind: 'hour',
          cat: alarmCat('hour', sit),
          title: notifTitle(sit, kk),
          _sit: sit,
          _plainT: notifTitle(sit, kk),
          _plainB: notifLine(sit, kk),
          body: notifLine(sit, kk),
          open: '#/tasks',
          minutes: 0,
          taskId: String((task && task.id) || ''),
          dayKey: t.day
        });
      });
    });
    nextTimes(planSlot(), 7).forEach((t, k) => {
      alarms.push({
        at: t.ms,
        tag: 'flow:plan:' + planSlot() + ':' + t.day,
        kind: 'plan',
        cat: 'plan',
        title: notifTitle('evening_plan', k) || SPINE_COPY.encourage[0].t,
        _sit: '',
        body: (open.length ? open.map(x => String(x.title || '').trim()).filter(Boolean).join('\n') : notifLine('evening_plan', k)),
        open: '#/tasks',
        minutes: 0,
        taskId: '',
        dayKey: t.day
      });
    });
    /* the hourly spine. One line every hour from 4pm to 6am, always, and the
       line is chosen by his state at that hour: a pull to start, care when he
       has gone quiet, the streak to save when the day is closing with nothing
       logged, the goal reached, praise past it. Wording walks a pool per state,
       so the same sentence never comes twice running even when the state
       repeats. The minutes ride in the title so a collapsed notification still
       shows them, and the English task name sits alone underneath. The state is
       read now, when the page builds the schedule; the wrapper fires it as
       built. */
    const ns = nudgeState();
    nudgeSettle(ns);
    if (!ns.rot || typeof ns.rot !== 'object') ns.rot = {};
    const left = Math.round(goalMin - mins);
    const openTask = open.length ? open[0] : null;
    const taskName = openTask ? notifTaskName(openTask, TODAY) : '';
    const dayMin = Math.round(mins);
    const goalNum = Math.round(goalMin);
    const closingHour = guardHour();
    /* when he last closed a session today: what tells care apart from a chase */
    const lastActive = (store.sessions || []).reduce((a, x) => {
      if (!x || dayOf(x.date) !== TODAY) return a;
      const end = (Number(x.start) || 0) + (Number(x.secs) || 0) * 1000;
      return end > a ? end : a;
    }, 0);
    /* three quiet hours before care speaks, and never in the first two hours of
       the window: an evening that starts late is not an absence */
    const quietGap = 3 * 3600 * 1000;
    const used = {};
    const pickLine = (state, occ) => {
      const pool = SPINE_COPY[state] || SPINE_COPY.encourage;
      return pool[((Number(ns.rot[state]) || 0) + occ) % pool.length];
    };
    const spineTitle = (state, line) => {
      if (state === 'goal_hit' || state === 'keep_going' || state === 'overshoot') {
        return goalNum > 0 ? line + ' \u00b7 ' + dayMin + ' \u0645\u0646 ' + goalNum + ' \u062f\u0642\u064a\u0642\u0629' : line;
      }
      return left > 0 ? line + ' \u00b7 \u0641\u0627\u0636\u0644 ' + arabicMinutes(left) : line;
    };
    let goalSaid = false;
    let taskTurn = 0;
    alarms.filter(a => a.dayKey === TODAY && a.kind === 'hour').sort((x, y) => x.at - y.at).forEach(a => {
      const hnum = new Date(a.at).getHours();
      let state;
      if (goalNum > 0 && dayMin >= goalNum + 20) state = 'overshoot';
      else if (goalNum > 0 && dayMin >= goalNum) state = goalSaid ? 'keep_going' : 'goal_hit';
      else if (dayMin <= 0 && streak() > 0 && hnum === closingHour) state = 'streak_save';
      else if (dayMin > 0 && lastActive > 0 && Date.now() - lastActive > quietGap
               && hnum !== HOURLY_FROM && hnum !== ((HOURLY_FROM + 1) % 24)) state = 'quiet';
      else state = 'pull';
      if (state === 'goal_hit') goalSaid = true;
      const occ = Number(used[state]) || 0;
      used[state] = occ + 1;
      a.cat = alarmCat('hour', state);
      const praise = (state === 'goal_hit' || state === 'keep_going' || state === 'overshoot');
      /* spineTitle takes a finished line, never the row object */
      const lineVars = {
        left: String(Math.max(0, goalNum - dayMin)),
        done: String(dayMin),
        goal: String(goalNum),
        task: '', est: ''
      };
      const lineRow = pickLine(state, occ) || {};
      const lineFill = poolFill([lineRow.t], lineVars);
      const line = lineFill ? lineFill[0] : '';
      /* the minutes on a line about a task are that task's own minutes left, not
         the day's number, and a line that names no task carries no number */
      /* the open tasks take turns, one line each, so the day speaks about the
         work in front of him rather than about the same row all evening */
      const oTask = (praise || !open.length) ? null : open[taskTurn++ % open.length];
      const oName = oTask ? notifTaskName(oTask, TODAY) : '';
      const tLeft = oTask ? taskLeftMinutes(oTask) : 0;
      a.title = praise ? spineTitle(state, line)
        : (tLeft > 0 ? line + ' \u00b7 \u0641\u0627\u0636\u0644 ' + arabicMinutes(tLeft) : line);
      a._plainT = praise ? spineTitle(state, line) : line;
      a._plainB = '';
      a._sit = '';
      /* praise and the optional invitation carry no task name: it would read as
         a push to add more */
      const leftNum = Math.max(0, goalNum - dayMin);
      if (praise) a.body = dayMin + ' \u0645\u0646 ' + goalNum + ' \u062f\u0642\u064a\u0642\u0629';
      else if (state === 'streak_save') a.body = '\u0641\u0627\u0636\u0644 ' + leftNum + ' \u062f\u0642\u064a\u0642\u0629 \u062a\u062d\u0641\u0638 \u0627\u0644\u0633\u0644\u0633\u0644\u0629';
      else if (oName) a.body = (tLeft > 0 ? oName + '\n' + tLeft + ' \u062f\u0642\u064a\u0642\u0629' : oName);
      else {
        const rowsB = SPINE_COPY[state] || SPINE_COPY.encourage;
        const nextB = rowsB[(occ + 1) % rowsB.length] || {};
        const bodyFill = poolFill(nextB.b, lineVars);
        a.body = bodyFill ? bodyFill.join('\n') : '';
      }
      a.taskId = String((oTask && oTask.id) || '');
    });
    Object.keys(used).forEach(k => { ns.rot[k] = (Number(ns.rot[k]) || 0) + used[k]; });
    /* the pool speaks: one line per hour, chosen by the state of the day, and no
       line that has been used in the last seven days */
    const yEmpty = minutesOn(iso(addDays(parseISO(TODAY), -1))) <= 0 && streak() === 0;
    let taskTurn2 = 0;
    alarms.filter(a => a.kind === 'hour' && a.dayKey === TODAY).sort((x, y) => x.at - y.at).forEach(a => {
      const hnum2 = new Date(a.at).getHours();
      let st;
      if (goalNum > 0 && dayMin >= goalNum + 20) st = 'overshoot';
      else if (goalNum > 0 && dayMin >= goalNum) st = 'goal_hit';
      else if (dayMin <= 0 && streak() > 0 && hnum2 === closingHour) st = 'streak_save';
      else if (dayMin <= 0 && !open.length) st = yEmpty ? 'missed' : 'encourage';
      else if (dayMin <= 0) st = 'task_due';
      else if (goalNum > 0 && dayMin < goalNum * 0.7) st = 'catchup';
      else st = 'progress';
      let oTask2 = st === 'task_due' && open.length ? open[taskTurn2++ % open.length] : null;
      if (st === 'task_due' && (!oTask2 || !notifTaskName(oTask2, TODAY))) { st = 'encourage'; oTask2 = null; }
      const pick = poolPick(st, {
        task: oTask2 ? notifTaskName(oTask2, TODAY) : '',
        est: oTask2 ? String(Math.round(Number(oTask2.est) || 0)) : '',
        left: String(Math.max(0, goalNum - dayMin)),
        done: String(dayMin),
        goal: String(goalNum)
      }, true);
      a.cat = alarmCat('hour', st);
      a.title = pick.title;
      a.body = pick.body;
      a._plainT = pick.title;
      a._plainB = pick.body;
      a.taskId = String((oTask2 && oTask2.id) || '');
    });
    nudgeSave(ns);
    /* the spine speaks about today only: another day has no state on this
       device, and its hours are built the next time the page runs */
    for (let i = alarms.length - 1; i >= 0; i--) {
      if (alarms[i].kind === 'hour' && alarms[i].dayKey !== TODAY) alarms.splice(i, 1);
    }

    /* one encouragement inside a running focus session. It rides as its own
       alarm, at the halfway point of what is left, keyed by the session id so a
       rebuild cannot book it twice and a second session gets its own line. It
       only adds an alarm: the timer, the session and the store are untouched. */
    const watched = sessWatched();
    if (watched && !watched.paused && watched.ms > 6 * 60000) {
      const cheerAt = Date.now() + Math.max(4 * 60000, Math.round(watched.ms / 2));
      alarms.push({
        at: cheerAt,
        tag: 'flow:sess:' + watched.id,
        kind: 'session',
        cat: 'progress',
        title: sessionCheerLine(watched.id),
        _sit: '',
        body: '',
        open: '#/focus',
        minutes: 0,
        taskId: '',
        dayKey: iso(new Date(cheerAt))
      });
    }

    /* one learning card per study slot: the weakest Daily note, due ones
       first (most overdue, most forgotten), never the newest unseen thing.
       A note already booked for another slot in this schedule is skipped so
       two slots never repeat it; a booking is written down when it is made,
       so a rebuild before the slot cannot double it. When nothing is due
       and nothing is weak, the slot keeps its own study line. */
    const cs = cardsState();
    cardsSettle(cs);
    const slotTimes = alarms.filter(a => a.kind === 'study').map(a => a.at).sort((x, y) => x - y);
    if (slotTimes.length) {
      const notes = dailyNotes();
      const due = srWeakest(notes.filter(srDue));
      const weak = srWeakest(notes.filter(it => { const sr = srOf(it); return sr.lapses > 0 || !sr.reviews; }));
      const candidates = due.length ? due : weak;
      const booked = {};
      /* a booking belongs to the slot, not to the item: the same slot rebuilt
         five times is still one armed card, never five */
      const bySlot = {};
      for (let i = 0; i < cs.pend.length; i++) {
        const p = cs.pend[i];
        if (!p || !p.id) continue;
        booked[p.id] = 1;
        if (p.slot) bySlot[String(p.slot)] = p;
      }
      for (let i = 0; i < slotTimes.length; i++) {
        const slotAt = slotTimes[i] + CARD_GAP;
        const slotKey = String(slotTimes[i]);
        let pick = null;
        const held = bySlot[slotKey];
        let armed = held;
        if (held) {
          const heldNote = String(held.id).indexOf('note:') === 0
            ? notes.find(x => 'note:' + String(x.id) === String(held.id)) : null;
          if (heldNote) pick = heldNote;
          else {
            /* an old feed booking, or the note is gone: drop it, choose again */
            for (let j = 0; j < cs.pend.length; j++) {
              if (cs.pend[j] && String(cs.pend[j].slot || '') === slotKey) { cs.pend.splice(j, 1); break; }
            }
            delete booked[held.id];
            armed = null;
          }
        }
        if (!pick) {
          for (let j = 0; j < candidates.length; j++) {
            if (booked['note:' + String(candidates[j].id)]) continue;
            pick = candidates[j];
            break;
          }
        }
        if (!pick) continue;
        const n = noteShape(pick);
        const lines = [noteQuestion(pick, n), n.def || n.keyPoints[0] || ''].filter(Boolean);
        if (!lines.length) continue;
        const pickId = 'note:' + String(pick.id);
        alarms.push({
          at: slotAt,
          tag: 'flow:card:' + pickId + ':' + slotKey,
          kind: 'card',
          cat: 'learn',
          title: (poolFill([(SPINE_COPY.encourage[hourIndex(slotAt) % SPINE_COPY.encourage.length] || {}).t],
            { left: String(Math.max(0, goalMin - mins)), done: String(mins), goal: String(goalMin), task: '', est: '' }) || [''])[0],
          _sit: '',
          body: lines.join('\n'),
          open: '#/daily',
          minutes: 0,
          taskId: '',
          dayKey: TODAY
        });
        booked[pickId] = 1;
        if (!armed) cs.pend.push({ id: pickId, at: slotAt, slot: slotKey });
        /* the learning item is what that slot says today: the slot's own line
           steps aside so one slot is one notification, never two */
        for (let q = 0; q < alarms.length; q++) {
          const st = alarms[q];
          if (st && st.kind === 'study' && st.at === slotTimes[i]) { st._slotTaken = true; break; }
        }
      }
      cardsSave(cs);
    }
    for (let i = alarms.length - 1; i >= 0; i--) {
      if (alarms[i] && alarms[i]._slotTaken) alarms.splice(i, 1);
    }
    /* the test rides along in every payload until it has fired, so any apply
       in between cannot wipe it out of the wrapper's list */
    if (testAlarm && Date.now() < testAlarm.at + 8000) { testAlarm.cat = 'plan'; alarms.push(testAlarm); }
    alarms.sort((a, b) => a.at - b.at);
    const finalAlarms = spaceNotifTitles(tidyAlarms(alarms).slice(0, 96));
    /* no alarm ever reaches the phone without a headline: an empty title is what
       makes the wrapper print the app's own name, which is not a line he should
       ever see. The alarm's own line stands in, and a plain pull line stands in
       for an alarm that has neither. */
    finalAlarms.forEach(a => {
      if (!a) return;
      if (!String(a.title || '').trim()) {
        const alt = String(a._plainT || '').trim()
          || String(a.body || '').split('\n').map(x => x.trim()).filter(Boolean)[0]
          || SPINE_COPY.encourage[0].t;
        a.title = String(alt || '').slice(0, 90);
      }
      if (!String(a.body || '').trim()) {
        let b = '';
        if (a.kind === 'plan') {
          const rows = (store.tasks || []).filter(t => t && t.date === TODAY && !t.done).map(t => String(t.title || '').trim()).filter(Boolean);
          b = rows.length ? rows.join('\n') : String(a._plainB || '').trim();
        } else if (a.kind === 'study') {
          const tt = (store.tasks || []).filter(x => x && String(x.id) === String(a.taskId))[0];
          b = tt ? String(tt.title || '').trim() : String(a._plainB || '').trim();
        } else {
          b = String(a._plainB || '').trim();
        }
        a.body = String(b || SPINE_COPY.encourage[0].b[0] || SPINE_COPY.encourage[0].t).slice(0, 400);
      }
    });
    /* no line leaves this device with an unfilled token in it. A title or a body
       still holding {left} or {task} is swapped for a finished line from the same
       state; if nothing there can be filled, the alarm is dropped rather than
       shown with a hole in it. */
    const safeVars = {
      left: String(Math.max(0, goalMin - mins)),
      done: String(mins),
      goal: String(goalMin),
      task: '', est: ''
    };
    const hasToken = v => String(v || '').indexOf('{') >= 0 && /\{[a-z]+\}/.test(String(v || ''));
    for (let i = finalAlarms.length - 1; i >= 0; i--) {
      const a = finalAlarms[i];
      if (!a) { finalAlarms.splice(i, 1); continue; }
      if (!hasToken(a.title) && !hasToken(a.body)) continue;
      const rowsT = SPINE_COPY[String(a._sit || '')] || SPINE_COPY.encourage;
      let fixedT = '', fixedB = '';
      for (let j = 0; j < rowsT.length && !fixedT; j++) {
        const h = poolFill([rowsT[j].t], safeVars);
        if (!h) continue;
        fixedT = h[0];
        const bd = poolFill(rowsT[j].b, safeVars);
        fixedB = bd ? bd.join('\n') : '';
      }
      for (let j = 0; j < SPINE_COPY.encourage.length && !fixedT; j++) {
        const h = poolFill([SPINE_COPY.encourage[j].t], safeVars);
        if (!h) continue;
        fixedT = h[0];
        const bd = poolFill(SPINE_COPY.encourage[j].b, safeVars);
        fixedB = bd ? bd.join('\n') : '';
      }
      if (!fixedT) { finalAlarms.splice(i, 1); continue; }
      if (hasToken(a.title) || !String(a.title || '').trim()) a.title = fixedT;
      if (hasToken(a.body) || !String(a.body || '').trim()) a.body = fixedB || fixedT;
    }
    rememberArmLines(finalAlarms);
    return {
      v: 2,
      dayKey: TODAY,
      key: syncKey(),
      context: {
        goalMin: goalMin,
        minutesToday: mins,
        quietFrom: -1,
        quietTo: -1,
        awayDays: 0,
        sessionRunning: !!running
      },
      alarms: finalAlarms.map(a => { delete a._sit; delete a._plainT; delete a._plainB; return a; })
    };
  }

  function flowNativeSchedule() {
    const b = nativeBridge();
    if (!b || typeof b.setAlarms !== 'function') return false;
    let json = '';
    try { json = JSON.stringify(nativePayload()); } catch (e) { try { console.error('flowNativeSchedule', e && (e.message + ' @ ' + String(e.stack || '').split('\n').slice(1, 4).join(' | '))); } catch (e2) {} return false; }
    if (json === nativeJson) return false;
    nativeJson = json;
    try { b.setAlarms(json); } catch (e) { return false; }
    return true;
  }
  function queueNativeSchedule() {
    if (!nativeBridge()) return;
    clearTimeout(nativeTimer);
    nativeTimer = setTimeout(flowNativeSchedule, 800);
  }
  function refreshFeed() {
    if (typeof fetch !== 'function') return;
    fetch(NATIVE_FEED, { cache: 'no-store' })
      .then(r => r.json())
      .then(d => {
        if (!d || !Array.isArray(d.items)) return;
        store.itemsCache = {
          at: Date.now(),
          items: d.items.slice(0, 12).map(x => ({ id: String(x.id || ''), t: String(x.t || ''), at: String(x.at || '') }))
        };
        save();
        feedToTasks(d.items);
      })
      .catch(() => {});
  }
  /* one payload for every studyStart the page makes. The wrapper keeps the
     session's own words so the shade and the end alarm do not invent their own,
     and the id is the session's own, so a second announce for a session the
     wrapper already holds refreshes it instead of starting another. The time
     sent is what is left of the block: at the start that is the whole block, on
     a restore or a resume it is the part that is actually still to come. */
  function sessionPayload(task) {
    const title = task ? String(task.title || '')
      : String((store.live && store.live.title) || '');
    const left = running ? Math.max(1000, Math.round(remainingMs())) : 0;
    return {
      sessionId: String((running && running.sid) || (store.live && store.live.id) || ''),
      durationMs: left,
      subject: title,
      taskId: (running && running.taskId) || '',
      paused: !!(running && running.paused),
      doneTitle: 'الجلسة خلصت',
      doneBody: 'الوقت اللي قعدته اتسجل',
      runText: 'جلسة تركيز',
      pausedText: 'متوقفة',
      actPause: 'Pause',
      actResume: 'Resume',
      actEnd: 'End session'
    };
  }

  function nativeSession(fn, arg) {
    const b = nativeBridge();
    if (!b || typeof b[fn] !== 'function') return;
    /* an @JavascriptInterface method takes a String, and a bare object does not
       throw across the bridge: Android turns it into "[object Object]". So an
       object is stringified before the call, never after a failure. */
    try {
      if (arg === undefined) b[fn]();
      else if (typeof arg === 'string') b[fn](arg);
      else b[fn](JSON.stringify(arg));
    } catch (e) {}
  }

  /* launcher icon faces, owned by the installed app; the page only asks it to switch */
  const ICON_FACES = ['dark', 'green'];
  function iconBridge() {
    const b = nativeBridge();
    return (b && typeof b.setIcon === 'function' && typeof b.iconState === 'function') ? b : null;
  }
  function currentIcon() {
    const b = iconBridge();
    if (!b) return '';
    try { const v = String(b.iconState()); return ICON_FACES.indexOf(v) >= 0 ? v : 'dark'; } catch (e) { return 'dark'; }
  }
  function iconRow() {
    if (!iconBridge()) return '';
    const cur = currentIcon();
    const one = (v, l) => `<button class="s-chip${cur === v ? ' on' : ''}" data-icon="${v}">${l}</button>`;
    return '<div class="set-line"><span class="set-lbl">Launcher icon</span><span class="set-chips">'
      + one('dark', 'Dark') + one('green', 'Green') + '</span></div>';
  }

  /* ── sync between his devices ─────────────────────────────
     One document per key on the worker. Every record carries u (when it last
     changed) and every delete leaves a tombstone, so a stale copy on one device
     can never resurrect or wipe what the other device did. Settings that
     describe the device (session length, goal, breaks, look) never leave it. */
  const SYNC_API = 'https://where-im-at-push.yousefmuhammad217.workers.dev';
  const KEY_STORE = 'wia.v3.flowkey';
  const META_STORE = 'wia.v3.flowsync';
  const IDS_STORE = 'wia.v3.flowids';
  const REMOTE_IDS_STORE = 'wia.v3.remoteids';
  const PRESYNC_STORE = 'wia.v3.flow.presync';
  const GOALNOTE_STORE = 'wia.v3.goalnote';
  const SYNC_COLS = [['tasks', 'del'], ['sessions', 'sdel'], ['drafts', 'ddel'], ['apps', 'adel'], ['courses', 'cdel'], ['daily', 'dydel']];
  const SYNC_SETTINGS = ['dayStartHour', 'studyAt', 'eveningAt'];
  let syncTimer = 0, syncBusy = false, syncApplying = false, syncForceOnce = false, liveTimer = 0;
  const SYNC_UI = true;  // sync is live: the Sync row in Settings, the live bar, the 3-second poll

  function syncKey() { try { return localStorage.getItem(KEY_STORE) || ''; } catch (e) { return ''; } }
  function syncStoreKey(k) { try { localStorage.setItem(KEY_STORE, String(k || '')); } catch (e) {} }
  function syncMeta() { try { return JSON.parse(localStorage.getItem(META_STORE) || '{}') || {}; } catch (e) { return {}; } }
  function syncSetMeta(o) { try { localStorage.setItem(META_STORE, JSON.stringify(o)); } catch (e) {} }
  function syncIds() { try { return JSON.parse(localStorage.getItem(IDS_STORE) || '{}') || {}; } catch (e) { return {}; } }
  function syncSetIds(o) { try { localStorage.setItem(IDS_STORE, JSON.stringify(o)); } catch (e) {} }
  function syncRemoteIds() { try { return JSON.parse(localStorage.getItem(REMOTE_IDS_STORE) || '{}') || {}; } catch (e) { return {}; } }
  function syncSetRemoteIds(o) { try { localStorage.setItem(REMOTE_IDS_STORE, JSON.stringify(o)); } catch (e) {} }
  function syncLinked() { return !!syncKey(); }
  /* ── pairing this device with Instinct ────────────────────
     The device asks the worker for a short code and shows it. An agent claims
     the code once and gets a handle that opens this same document; the sync
     key never leaves this device, and the row can take the access back. */
  let pairAsked = false;
  function pairState() { if (!S.pair || typeof S.pair !== 'object') S.pair = {}; return S.pair; }
  function pairApi(path, method, body) {
    const k = syncKey();
    if (!k) return Promise.resolve({ err: 'nokey' });
    return fetch(SYNC_API + path, {
      method: method || 'GET',
      headers: { 'content-type': 'text/plain', 'x-wia-key': k },
      body: method === 'POST' ? (body || '{}') : undefined,
      cache: 'no-store'
    }).then(r => r.ok ? r.json() : { err: r.status }).catch(() => ({ err: 'offline' }));
  }
  function pairLabel() {
    const p = pairState();
    if (p.paired) return 'Paired with Instinct';
    if (p.waiting) return 'Waiting for Instinct';
    return 'Not paired';
  }
  function pairSub() {
    const p = pairState();
    if (p.paired) return 'Instinct can read and change your plan here. Unpair any time.';
    if (p.waiting) return 'The code is showing below. Instinct claims it once.';
    if (!syncLinked()) return 'Pairing turns sync on for this device first.';
    return 'No one can see or change this device until you pair it.';
  }
  function pairRefresh() {
    if (!syncLinked() || pairAsked) return;
    pairAsked = true;
    pairApi('/pair/status').then(j => {
      const p = pairState();
      if (j && j.ok) { p.paired = !!j.paired; p.handles = Number(j.handles) || 0; }
      if (S.tab === 'settings') render();
    });
  }
  function pairStart() {
    const p = pairState();
    if (p.busy) return;
    p.busy = true; p.err = '';
    const ask = () => pairApi('/pair/device', 'POST').then(j => {
      p.busy = false;
      if (!j || !j.ok) { p.err = 'Could not start pairing'; render(); return; }
      p.code = String(j.code || ''); p.waiting = true; render();
      pairPoll(0);
    });
    if (syncLinked()) { render(); ask(); return; }
    render();
    syncPair().then(j => {
      if (!j || !j.ok || !j.k) { p.busy = false; p.err = 'Could not turn sync on'; render(); return; }
      syncStoreKey(j.k);
      syncNow(); syncWatch();
      ask();
    });
  }
  function pairPoll(n) {
    const p = pairState();
    if (!p.waiting) return;
    if (n > 45) { p.waiting = false; p.code = ''; render(); return; }
    pairApi('/pair/status').then(j => {
      const q = pairState();
      if (j && j.ok && j.paired) { q.paired = true; q.waiting = false; q.code = ''; q.handles = 1; toast('Paired with Instinct'); render(); return; }
      setTimeout(() => pairPoll(n + 1), 2000);
    });
  }
  function pairRevoke() {
    pairApi('/pair/revoke', 'POST').then(j => {
      const p = pairState();
      p.paired = false; p.waiting = false; p.code = ''; p.handles = 0;
      render();
      toast(j && j.ok ? 'Unpaired' : 'Could not unpair');
    });
  }
  function syncDevice() { return (typeof matchMedia === 'function' && matchMedia('(min-width:900px)').matches) ? 'desktop' : 'phone'; }
  function syncCol(name) {
    if (name === 'tasks') return store.tasks || (store.tasks = []);
    if (name === 'sessions') return store.sessions || (store.sessions = []);
    if (name === 'drafts') return store.drafts || (store.drafts = []);
    const it = store.items || (store.items = {});
    return it[name] || (it[name] = []);
  }
  function syncDel(key) { return store[key] || (store[key] = {}); }
  function syncSetU() { if (!store.setU || typeof store.setU !== 'object') store.setU = {}; return store.setU; }
  function syncRows() {
    if (!SYNC_UI) return '';
    let h = '<div class="set-line"><span class="set-lbl">Sync between devices</span><span class="set-val" id="syncState">' + esc(syncLabel()) + '</span></div>';
    if (S.syncLink) h += '<div class="set-line set-link"><input class="f-input" id="syncLinkBox" readonly value="' + esc(S.syncLink) + '"><button class="set-act sm" data-act="sync-copy">Copy</button></div>';
    if (S.syncPaste) h += '<div class="set-line set-link"><input class="f-input" id="syncLinkIn" placeholder="Paste the link here" autocomplete="off"><button class="set-act sm" data-act="sync-connect">Connect</button></div>';
    h += '<button class="set-act" data-act="sync-make">' + (syncLinked() ? 'Make a sync link' : 'Create a sync key') + '</button>';
    h += '<button class="set-act" data-act="sync-paste">Paste a sync link</button>';
    h += '<button class="set-act" data-act="sync-now">Sync now</button>';
    if (presyncHas()) h += '<button class="set-act" data-act="sync-undo">Restore the copy from before sync</button>';
    if (presyncHas()) h += '<button class="set-act" data-act="sync-undo-notes">Bring back notes from the pre-sync copy</button>';
    return h;
  }
  function dataState() {
    if (!syncLinked()) return { t: 'Not linked to another device', when: '', ok: false };
    const m = syncMeta();
    if (m.err) return { t: syncLabel(), when: '', ok: false };
    if (m.at) return { t: 'Synced with the server', when: new Date(m.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }), ok: true };
    return { t: 'Linked, waiting for the first sync', when: '', ok: false };
  }
  function syncLabel() {
    if (!syncLinked()) return 'Off · not linked';
    const m = syncMeta();
    if (m.err === 401) return 'Key rejected by the server';
    if (m.err === 'offline') return 'Offline · showing your last saved copy';
    if (m.err) return 'Server error ' + m.err;
    if (m.at) return 'On · synced ' + new Date(m.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    return 'On · waiting';
  }
  function syncDoc() {
    const d = { v: 1, kind: 'flow', at: Date.now() };
    SYNC_COLS.forEach(pair => { d[pair[0]] = syncCol(pair[0]); d[pair[1]] = syncDel(pair[1]); });
    const st = store.settings || {};
    const su = syncSetU();
    d.settings = {}; d.setU = {};
    SYNC_SETTINGS.forEach(k => { d.settings[k] = st[k]; d.setU[k] = Number(su[k]) || 0; });
    d.freezes = Number(store.freezes) || 0;
    d.frzAwarded = Number(store.frzAwarded) || 0;
    d.frzU = Number(store.frzU) || 0;
    d.frozen = store.frozen || [];
    d.frzRun = Number(store.frzRun) || 0;
    d.frzRunDay = store.frzRunDay || '';
    d.frzSettled = store.frzSettled || '';
    d.frzLog = Array.isArray(store.frzLog) ? store.frzLog.slice(-12) : [];
    d.live = store.live || null;
    d.liveU = Number(store.liveU) || 0;
    d.goalDay = store.goalDay || '';
    d.goalAt = Number(store.goalAt) || 0;
    d.goalMins = Number(store.goalMins) || 0;
    d.goalBy = store.goalBy || '';
    d.distractions = Array.isArray(store.distractions) ? store.distractions : [];
    d.qualityRatings = Array.isArray(store.qualityRatings) ? store.qualityRatings : [];
    d.phoneReports = Array.isArray(store.phoneReports) ? store.phoneReports : [];
    d.weeklyReviews = (store.weeklyReviews && typeof store.weeklyReviews === 'object') ? store.weeklyReviews : {};
    d.achievements = (store.achievements && typeof store.achievements === 'object') ? store.achievements : { earned: {} };
    d.milestones = (store.milestones && typeof store.milestones === 'object') ? store.milestones : { seen: {} };
    return d;
  }
  function storeFromDoc(d) {
    if (!d || typeof d !== 'object') return null;
    return normalize({
      tasks: Array.isArray(d.tasks) ? d.tasks : [],
      sessions: Array.isArray(d.sessions) ? d.sessions : [],
      drafts: Array.isArray(d.drafts) ? d.drafts : [],
      items: {
        apps: Array.isArray(d.apps) ? d.apps : [],
        courses: Array.isArray(d.courses) ? d.courses : [],
        daily: Array.isArray(d.daily) ? d.daily : [],
        drafts: Array.isArray(d.drafts) ? d.drafts : []
      },
      settings: d.settings || {}, setU: d.setU || {},
      del: d.del || {}, sdel: d.sdel || {}, ddel: d.ddel || {}, adel: d.adel || {}, cdel: d.cdel || {}, dydel: d.dydel || {},
      freezes: Number(d.freezes) || 0, frzAwarded: Number(d.frzAwarded) || 0, frzU: Number(d.frzU) || 0,
      frozen: Array.isArray(d.frozen) ? d.frozen : [],
      frzRun: Number(d.frzRun) || 0, frzRunDay: d.frzRunDay || '', frzSettled: d.frzSettled || '',
      frzLog: Array.isArray(d.frzLog) ? d.frzLog.slice(-12) : [],
      live: d.live || null, liveU: Number(d.liveU) || 0,
      goalDay: d.goalDay || '', goalAt: Number(d.goalAt) || 0, goalMins: Number(d.goalMins) || 0, goalBy: d.goalBy || '',
      distractions: Array.isArray(d.distractions) ? d.distractions : [],
      qualityRatings: Array.isArray(d.qualityRatings) ? d.qualityRatings : [],
      phoneReports: Array.isArray(d.phoneReports) ? d.phoneReports : [],
      weeklyReviews: (d.weeklyReviews && typeof d.weeklyReviews === 'object' && !Array.isArray(d.weeklyReviews)) ? d.weeklyReviews : {},
      achievements: (d.achievements && typeof d.achievements === 'object' && !Array.isArray(d.achievements)) ? d.achievements : { earned: {} },
      milestones: (d.milestones && typeof d.milestones === 'object' && !Array.isArray(d.milestones)) ? d.milestones : { seen: {} }
    });
  }
  function syncMerge(remote) {
    if (!remote || typeof remote !== 'object') return false;
    let changed = false;
    const remoteEmpty = SYNC_COLS.every(pair => !(Array.isArray(remote[pair[0]]) && remote[pair[0]].length));
    SYNC_COLS.forEach(pair => {
      const name = pair[0], dk = pair[1];
      const local = syncCol(name);
      const rlist = Array.isArray(remote[name]) ? remote[name] : [];
      const rdel = (remote[dk] && typeof remote[dk] === 'object') ? remote[dk] : {};
      const ldel = syncDel(dk);
      if (!local.length && rlist.length) { Object.keys(ldel).forEach(k => { delete ldel[k]; changed = true; }); }
      if (!remoteEmpty) Object.keys(rdel).forEach(id => {
        if (!(Number(ldel[id]) >= Number(rdel[id]))) { ldel[id] = Number(rdel[id]) || 0; changed = true; }
      });
      const byId = new Map();
      local.forEach(r => { if (r && r.id) byId.set(r.id, r); });
      rlist.forEach(r => {
        if (!r || !r.id) return;
        const mine = byId.get(r.id);
        if (!mine) { byId.set(r.id, r); changed = true; return; }
        if ((Number(r.u) || 0) > (Number(mine.u) || 0)) { byId.set(r.id, r); changed = true; }
      });
      const kept = [];
      byId.forEach(r => {
        if (ldel[r.id] && Number(ldel[r.id]) >= (Number(r.u) || 0)) { changed = true; return; }
        kept.push(r);
      });
      if (kept.length !== local.length) changed = true;
      local.length = 0;
      kept.forEach(r => local.push(r));
    });
    const st = store.settings || (store.settings = {});
    const su = syncSetU();
    const rs = remote.settings || {}, rsu = remote.setU || {};
    SYNC_SETTINGS.forEach(k => {
      if (!(k in rs)) return;
      const rt = Number(rsu[k]) || 0, lt = Number(su[k]) || 0;
      if (rt > lt) { st[k] = rs[k]; su[k] = rt; changed = true; }
    });
    if ((Number(remote.frzU) || 0) > (Number(store.frzU) || 0)) {
      store.freezes = Number(remote.freezes) || 0;
      store.frzAwarded = Number(remote.frzAwarded) || 0;
      store.frozen = Array.isArray(remote.frozen) ? remote.frozen : [];
      store.frzRun = Number(remote.frzRun) || 0;
      store.frzRunDay = String(remote.frzRunDay || '');
      store.frzSettled = String(remote.frzSettled || '');
      store.frzLog = Array.isArray(remote.frzLog) ? remote.frzLog.slice(-12) : [];
      store.frzU = Number(remote.frzU) || 0;
      changed = true;
    }
    const rlu = Number(remote.liveU) || 0;
    if (rlu > (Number(store.liveU) || 0)) {
      store.live = remote.live || null;
      store.liveU = rlu;
      changed = true;
      liveAdopt();
    }
    if (Array.isArray(remote.distractions)) {
      if (!Array.isArray(store.distractions)) store.distractions = [];
      const haveD = new Map(store.distractions.filter(x => x && x.id).map(x => [x.id, x]));
      remote.distractions.forEach(x => {
        if (!x || !x.id) return;
        const mine = haveD.get(x.id);
        if (!mine) { store.distractions.push(x); haveD.set(x.id, x); changed = true; }
        else if ((Number(x.u) || 0) > (Number(mine.u) || 0)) {
          store.distractions[store.distractions.indexOf(mine)] = x; haveD.set(x.id, x); changed = true;
        }
      });
    }
    if (Array.isArray(remote.qualityRatings)) {
      if (!Array.isArray(store.qualityRatings)) store.qualityRatings = [];
      const haveQ = new Set(store.qualityRatings.filter(x => x && x.id).map(x => x.id));
      remote.qualityRatings.forEach(x => { if (x && x.id && !haveQ.has(x.id)) { store.qualityRatings.push(x); changed = true; } });
    }
    if (Array.isArray(remote.phoneReports)) {
      if (!Array.isArray(store.phoneReports)) store.phoneReports = [];
      const haveP = new Map(store.phoneReports.filter(x => x && x.id).map(x => [x.id, x]));
      remote.phoneReports.forEach(x => {
        if (!x || !x.id) return;
        const mine = haveP.get(x.id);
        if (!mine) { store.phoneReports.push(x); haveP.set(x.id, x); changed = true; }
        else if ((Number(x.u) || 0) > (Number(mine.u) || 0)) { store.phoneReports[store.phoneReports.indexOf(mine)] = x; haveP.set(x.id, x); changed = true; }
      });
    }
    if (remote.weeklyReviews && typeof remote.weeklyReviews === 'object' && !Array.isArray(remote.weeklyReviews)) {
      if (!store.weeklyReviews || typeof store.weeklyReviews !== 'object') store.weeklyReviews = {};
      Object.keys(remote.weeklyReviews).forEach(wk => {
        const r = remote.weeklyReviews[wk];
        if (!r || typeof r !== 'object') return;
        const mine = store.weeklyReviews[wk];
        if (!mine || (Number(r.u) || 0) > (Number(mine.u) || 0)) { store.weeklyReviews[wk] = r; changed = true; }
      });
    }
    if (remote.achievements && typeof remote.achievements === 'object' && !Array.isArray(remote.achievements)) {
      if (!store.achievements || typeof store.achievements !== 'object') store.achievements = { earned: {} };
      if (!store.achievements.earned || typeof store.achievements.earned !== 'object') store.achievements.earned = {};
      const rEarn = (remote.achievements.earned && typeof remote.achievements.earned === 'object') ? remote.achievements.earned : {};
      Object.keys(rEarn).forEach(k => {
        const r = rEarn[k]; if (!r || typeof r !== 'object') return;
        const mine = store.achievements.earned[k];
        if (!mine) { store.achievements.earned[k] = r; changed = true; return; }
        const rAt = Number(r.at) || 0, mAt = Number(mine.at) || 0;
        if (rAt && (!mAt || rAt < mAt)) { mine.at = rAt; changed = true; }
        if ((Number(r.u) || 0) > (Number(mine.u) || 0)) mine.u = Number(r.u) || 0;
      });
      if (remote.achievements.seeded && !store.achievements.seeded) { store.achievements.seeded = 1; changed = true; }
      if ((Number(remote.achievements.u) || 0) > (Number(store.achievements.u) || 0)) store.achievements.u = Number(remote.achievements.u) || 0;
    }
    if (remote.milestones && typeof remote.milestones === 'object' && !Array.isArray(remote.milestones)) {
      if (!store.milestones || typeof store.milestones !== 'object') store.milestones = { seen: {} };
      if (!store.milestones.seen || typeof store.milestones.seen !== 'object') store.milestones.seen = {};
      const rSeen = (remote.milestones.seen && typeof remote.milestones.seen === 'object') ? remote.milestones.seen : {};
      Object.keys(rSeen).forEach(k => {
        if (!store.milestones.seen[k]) { store.milestones.seen[k] = Number(rSeen[k]) || 1; changed = true; }
      });
      if (remote.milestones.seeded && !store.milestones.seeded) { store.milestones.seeded = 1; changed = true; }
    }
    const rg = Number(remote.goalAt) || 0;
    if (rg > (Number(store.goalAt) || 0)) {
      store.goalDay = String(remote.goalDay || '');
      store.goalAt = rg;
      store.goalMins = Number(remote.goalMins) || 0;
      store.goalBy = String(remote.goalBy || '');
      changed = true;
      goalNotify(false);
    }
    return changed;
  }
  function syncStamp(remote) {
    const now = Date.now();
    SYNC_COLS.forEach(pair => {
      const rlist = (remote && Array.isArray(remote[pair[0]])) ? remote[pair[0]] : [];
      const rmap = new Map();
      rlist.forEach(r => { if (r && r.id) rmap.set(r.id, r); });
      syncCol(pair[0]).forEach(r => {
        if (!r || !r.id) return;
        const other = rmap.get(r.id);
        if (!other || JSON.stringify(other) !== JSON.stringify(r)) r.u = now;
      });
    });
    const st = store.settings || {};
    const rs = (remote && remote.settings) || {}, rsu = (remote && remote.setU) || {};
    const su = syncSetU();
    SYNC_SETTINGS.forEach(k => {
      if (st[k] === undefined) return;
      if (rs[k] !== st[k]) su[k] = now;
      else if (!su[k]) su[k] = Number(rsu[k]) || 0;
    });
  }
  /* A delete is only ever inferred from an id this device held and then lost.
     Two things are never evidence of a delete: a row the document itself
     carried on the last read (it may simply not have reached this device yet),
     and a list that is empty here (that is a device that has not pulled yet,
     not a device that deleted everything). Both used to mark rows deleted and
     wipe real records on every other device. */
  function syncDetectDeletes(remoteNow) {
    if (storeSource === 'empty') return;
    if (!real) return;
    if (!SYNC_COLS.some(pair => syncCol(pair[0]).length)) return;
    /* The list of what the server holds has to be the one fetched a moment ago.
       Comparing against a remembered list from the last session is what turned a
       short local list into a fresh delete mark for every missing row. */
    const ids = syncIds(), remote = remoteNow || null, now = Date.now();
    if (!remote) return;
    SYNC_COLS.forEach(pair => {
      const prev = Array.isArray(ids[pair[0]]) ? ids[pair[0]] : null;
      if (!prev) return;
      const cur = new Set(syncCol(pair[0]).map(r => r && r.id));
      if (!cur.size) return;
      const fromDoc = new Set(Array.isArray(remote[pair[0]]) ? remote[pair[0]] : []);
      const del = syncDel(pair[1]);
      prev.forEach(id => { if (id && !cur.has(id) && !del[id] && !fromDoc.has(id)) del[id] = now; });
    });
  }
  function syncRememberIds() {
    const o = {};
    SYNC_COLS.forEach(pair => { o[pair[0]] = syncCol(pair[0]).map(r => r && r.id).filter(Boolean); });
    syncSetIds(o);
  }
  function syncFetch(path, method, body) {
    const k = syncKey();
    if (!k || typeof fetch !== 'function') return Promise.resolve(null);
    const url = SYNC_API + path + '?k=' + encodeURIComponent(k) + (method === 'GET' ? '&n=' + Date.now() : '');
    const opt = method === 'GET'
      ? { cache: 'no-store' }
      : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) };
    return fetch(url, opt).then(r => {
      if (r.status === 401) return { err: 401 };
      if (!r.ok) return { err: r.status };
      return r.json().catch(() => ({}));
    }).catch(() => ({ err: 'offline' }));
  }
  function syncNow() {
    if (!syncLinked() || syncBusy) return Promise.resolve(false);
    syncBusy = true;
    if (syncForceOnce) {
      syncForceOnce = false;
      const fdoc = syncDoc();
      if (docRows(fdoc) === 0) { syncBusy = false; toast('Nothing on this device to send'); return; }
      return syncFetch('/sync', 'POST', fdoc).then(p => {
        if (!p || p.err) { syncFailed(p && p.err); return; }
        if (p.doc) { syncApplying = true; syncMerge(p.doc); syncApplying = false; }
        syncRememberIds();
        syncSetMeta({ at: Date.now(), err: 0, ver: Number((p.doc && p.doc.ver) || 0) });
        paintSync();
      }).catch(() => {}).then(() => { syncBusy = false; });
    }
    return syncFetch('/sync', 'GET').then(g => {
      if (!g || g.err) { syncFailed(g && g.err); return null; }
      const remote = (g.ok && g.doc) ? g.doc : null;
      if (remote) {
        const rid = {};
        SYNC_COLS.forEach(pair => {
          const list = Array.isArray(remote[pair[0]]) ? remote[pair[0]] : [];
          rid[pair[0]] = list.map(r => r && r.id).filter(Boolean);
        });
        syncSetRemoteIds(rid);
        syncDetectDeletes(rid);
      }
      if (!real || storeSource === 'demo' || storeSource === 'empty') {
        // a device that is only showing demo or empty data may take the server copy, never send its own
        if (!remote) { paintSync(); return null; }
        const adopted = storeFromDoc(remote);
        if (!adopted) { paintSync(); return null; }
        store = adopted;
        real = true;
        storeSource = 'flow';
        syncApplying = true;
        try { save(); } finally { syncApplying = false; }
        syncRememberIds();
        syncSetMeta({ at: Date.now(), err: 0, ver: Number(remote.ver || 0) });
        render();
        paintSync();
        toast('Took the copy from sync');
        return null;
      }
      if (!syncMeta().at && !presyncHas()) presyncSave();
      syncApplying = true;
      let changed = false;
      try { changed = syncMerge(remote); syncStamp(remote); } finally { syncApplying = false; }
      const doc = syncDoc();
      const same = remote && JSON.stringify(remote) === JSON.stringify(doc);
      if (same) { syncRememberIds(); syncLanded(); syncSetMeta({ at: Date.now(), err: 0, ver: Number((remote && remote.ver) || 0) }); paintSync(); return null; }
      /* read before write: a device that is showing nothing, or an older and
         smaller copy, never replaces what the server already has. */
      if (!syncSafeToPush(doc, remote)) {
        syncSetMeta(Object.assign(syncMeta(), { at: Date.now(), err: 0, ver: Number((remote && remote.ver) || 0) }));
        paintSync();
        return null;
      }
      return syncFetch('/sync', 'POST', doc).then(p => {
        if (!p || p.err) { syncFailed(p && p.err); return; }
        if (p.doc) { syncApplying = true; syncMerge(p.doc); syncApplying = false; }
        syncRememberIds();
        syncSetMeta({ at: Date.now(), err: 0, ver: Number((p.doc && p.doc.ver) || 0) });
        paintSync();
        if (changed) { if (storeSource === 'empty') { storeSource = 'flow'; real = true; } syncApplying = true; save(); syncApplying = false; render(); }
      });
    }).catch(() => {}).then(() => { syncBusy = false; });
  }
  function queueSync() {
    if (!syncLinked() || syncApplying) return;
    clearTimeout(syncTimer);
    syncTimer = setTimeout(syncNow, 2500);
  }
  /* one check every 30 s while he is looking, and nothing at all while the app
     is hidden or the screen is off: a 3 s poll spent his data for no gain.
     Opening the app still checks immediately, so the first look is fresh. */
  const LIVE_EVERY = 30000;
  function syncWatch() {
    clearInterval(liveTimer);
    liveTimer = null;
    if (typeof document !== 'undefined' && document.hidden) return;
    liveTimer = setInterval(livePing, LIVE_EVERY);
  }
  function syncVisible() {
    if (typeof document === 'undefined') return;
    if (document.hidden) { clearInterval(liveTimer); liveTimer = null; return; }
    syncWatch();
    livePing();
  }
  if (typeof document !== 'undefined' && !window.__wiaVisHook) {
    window.__wiaVisHook = true;
    document.addEventListener('visibilitychange', syncVisible);
    window.addEventListener('pageshow', syncVisible);
  }
  function livePing() {
    if (!syncLinked() || typeof fetch !== 'function') return;
    syncFetch('/live', 'GET').then(r => {
      if (!r || r.err) return;
      if (Number(r.liveU) > (Number(store.liveU) || 0)
        || Number(r.goalAt) > (Number(store.goalAt) || 0)
        || Number(r.ver) > (Number(syncMeta().ver) || 0)) syncNow();
    }).catch(() => {});
  }
  function presyncHas() { try { return !!localStorage.getItem(PRESYNC_STORE); } catch (e) { return false; } }
  function presyncSave() {
    try { localStorage.setItem(PRESYNC_STORE, JSON.stringify({ at: Date.now(), data: store })); } catch (e) {}
  }
  function presyncRestore() {
    let o = null;
    try { o = JSON.parse(localStorage.getItem(PRESYNC_STORE) || 'null'); } catch (e) {}
    if (!o || !o.data) { toast('No copy from before sync'); return; }
    try { store = normalize(o.data); } catch (e) { toast('That copy is damaged'); return; }
    real = true;
    if (storeSource === 'empty' || storeSource === 'demo') storeSource = 'flow';
    syncForceOnce = true;
    save(); render(); syncNow(); toast('Restored the copy from before sync');
  }
  function presyncRestoreNotes() {
    let o = null;
    try { o = JSON.parse(localStorage.getItem(PRESYNC_STORE) || 'null'); } catch (e) {}
    const snap = (o && o.data && o.data.items && Array.isArray(o.data.items.daily)) ? o.data.items.daily : null;
    if (!snap) { toast('No notes in the copy from before sync'); return; }
    const cur = syncCol('daily');
    const have = new Set(cur.map(n => n && n.id).filter(Boolean));
    const add = [];
    snap.forEach(n => { if (n && n.id && !have.has(n.id)) { have.add(n.id); add.push(n); } });
    if (!add.length) { toast('No new notes in that copy'); return; }
    add.forEach(n => cur.push(n));
    real = true;
    if (storeSource === 'empty' || storeSource === 'demo') storeSource = 'flow';
    save(); render(); syncNow();
    toast(add.length === 1 ? 'Brought back 1 note' : 'Brought back ' + add.length + ' notes');
  }
  function syncPair() {
    const k = syncKey();
    const url = SYNC_API + (k ? '/pair' : '/key/new');
    const headers = { 'content-type': 'text/plain' };
    if (k) headers['x-wia-key'] = k;
    return fetch(url, { method: 'POST', headers, body: '{}' })
      .then(r => r.ok ? r.json() : null).catch(() => null);
  }
  function syncMakeLink() {
    syncPair().then(j => {
      if (!j || !j.ok || !j.t) { toast('Could not make a link'); return; }
      if (j.k) syncStoreKey(j.k);
      S.syncLink = location.origin + location.pathname + '#connect=' + j.t;
      S.syncPaste = false;
      render(); syncNow(); syncWatch();
      showLinkBox();
    });
  }
  /* the link is useless below the fold: centre it the way the paste field is centred */
  function showLinkBox() {
    const centre = () => { const b = $('#syncLinkBox'); if (b) { try { b.scrollIntoView({ block: 'center' }); } catch (e) {} } };
    centre();
    setTimeout(centre, 340);
  }
  function syncErr(msg) {
    const el = $('#syncLinkErr');
    const f = $('#syncLinkIn');
    if (!el) { toast(msg); return; }
    el.textContent = msg;
    el.hidden = false;
    if (f) { try { f.scrollIntoView({ block: 'center' }); } catch (e) {} }
  }
  function syncConnect(link) {
    const m = String(link || '').match(/connect=([A-Za-z0-9._~-]+)/);
    if (!m) { syncErr('That is not a sync link'); return; }
    fetch(SYNC_API + '/connect', { method: 'POST', headers: { 'content-type': 'text/plain' }, body: JSON.stringify({ t: m[1] }) })
      .then(r => r.ok ? r.json() : null).then(j => {
        if (!j || !j.ok || !j.k) { syncErr('That link expired or was already used'); return; }
        syncStoreKey(j.k);
        S.syncPaste = false; S.syncLink = '';
        toast('Linked');
        syncNow(); syncWatch(); render();
      }).catch(() => syncErr('Could not reach the server'));
  }
  /* ── the live session, so both devices show the same running clock ── */
  function liveElapsed(l) {
    if (!l) return 0;
    const end = l.paused ? (Number(l.pausedAt) || Date.now()) : Date.now();
    return Math.max(0, end - (Number(l.startedAt) || Date.now()) - (Number(l.pausedAccum) || 0));
  }
  /* which device owns a live session is decided once, when it starts, and it
     has to stay decided: the old test compared the record against the current
     window width, so the same session could change owner when the window did */
  function devId() {
    let v = '';
    try { v = localStorage.getItem('wia.devid') || ''; } catch (e) {}
    if (!v) {
      v = 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      try { localStorage.setItem('wia.devid', v); } catch (e) {}
    }
    return v;
  }
  function liveOurs(l) {
    if (!l) return false;
    if (l.devId) return String(l.devId) === devId();
    return String(l.device || '') === syncDevice();
  }
  function liveWrite() { store.liveU = Date.now(); save(); syncNow(); paintLive(); }
  function liveStart() {
    if (!SYNC_UI || !running) return;
    const t = running.taskId ? store.tasks.find(x => x.id === running.taskId) : null;
    store.live = {
      id: 'lv' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      taskId: running.taskId || '',
      title: t ? String(t.title || '') : '',
      startedAt: running.startedAt,
      totalMs: Math.round(running.total),
      paused: false, pausedAccum: 0, pausedAt: 0,
      device: syncDevice(), devId: devId()
    };
    running.liveId = store.live.id;
    liveWrite();
  }
  function livePauseState(paused) {
    if (!SYNC_UI) return;
    const l = store.live;
    if (!l) return;
    if (paused) { l.paused = true; l.pausedAt = Date.now(); }
    else {
      l.pausedAccum = (Number(l.pausedAccum) || 0) + Math.max(0, Date.now() - (Number(l.pausedAt) || Date.now()));
      l.paused = false; l.pausedAt = 0;
    }
    liveWrite();
  }
  function liveAdopt() {
    const l = store.live;
    if (!l) {
      if (running) { stopTicker(); running = null; renderFocus(); render(); }
      paintLive();
      return;
    }
    if (running && running.liveId === l.id) {
      if (!!running.paused !== !!l.paused) {
        if (l.paused) {
          const pausedAt = Number(l.pausedAt) || Date.now();
          running.pauseLeft = Math.max(0, running.endsAt - pausedAt);
          running.pausedAt = pausedAt;
          commitSegment(false, pausedAt);
          running.paused = true;
        } else {
          running.paused = false;
          running.endsAt = Date.now() + running.pauseLeft;
          running.segStart = Date.now();
        }
        syncFocusPause();
        updateTimer();
        render();
      }
      paintLive();
      return;
    }
    /* this device's own record is its own clock: rebuild the run from it rather
       than leaving the same session in the corner while a run sits in memory */
    if (liveOurs(l) && running) { stopTicker(); running = null; }
    if (liveResume()) { render(); renderFocus(); return; }
    if (running) {
      const total = running.total;
      const elapsed = Math.min(total, total - remainingMs());
      const t0 = running.startedAt, tid = running.taskId;
      stopTicker();
      running = null;
      logSession(tid, elapsed / 1000, '', t0);
    }
    render();
    paintLive();
  }
  /* a reload must not lose a running session: the live record already survives
     in the store, so rebuild the in-memory run from it and keep counting from
     its real start. A session started on the other device stays a bar, not a
     run, because it is not this device's clock to hold. */
  function liveResume() {
    const l = store.live;
    if (!l || running) return false;
    if (!liveOurs(l)) return false;
    const total = Math.max(60000, Number(l.totalMs) || SESSION_MIN * 60000);
    const startedAt = Number(l.startedAt) || Date.now();
    running = {
      sid: String(l.id || ''),
      taskId: l.taskId || null,
      startedAt: startedAt,
      endsAt: startedAt + total + (Number(l.pausedAccum) || 0),
      total: total,
      paused: !!l.paused,
      pauseLeft: Math.max(0, total - liveElapsed(l)),
      liveId: l.id,
      loggedSecs: loggedSecsFor(l.id),
      segStart: l.paused ? 0 : Math.min(Date.now(), startedAt + (Number(l.pausedAccum) || 0) + loggedSecsFor(l.id) * 1000)
    };
    startTicker();
    paintLive();
    updateTimer();
    /* the wrapper hears about a restored session, so a session that survived a
       reload still has its countdown in the shade. The id is the record's own,
       so this refreshes rather than restarts. A record he paused is announced
       as paused, never as a start: the shell's start drops the pause, and its
       running broadcast then resumes a session he had stopped. */
    if (l.paused) nativeSession('studyPause');
    else nativeSession('studyStart', sessionPayload(l.taskId ? store.tasks.find(x => x.id === l.taskId) : null));
    return true;
  }
  /* the bar carries the action the session is actually in: pause while it runs,
     resume while it is paused, both without opening the focus page */
  function barTogglePause() {
    const l = store.live;
    if (!l) return;
    if (running && running.liveId === l.id) { togglePause(); paintLive(); return; }
    livePauseState(!l.paused);
    paintLive();
  }
  function stopRemoteLive() {
    const l = store.live;
    if (!l) return;
    /* only the unlogged remainder: segments written at earlier pauses are
       already in the day total and must not be written a second time */
    const delta = Math.round(liveElapsed(l) / 1000) - loggedSecsFor(l.id);
    if (delta > 0) {
      const endMs = l.paused ? (Number(l.pausedAt) || Date.now()) : Date.now();
      logSession(l.taskId || null, delta, l.id + '-settle-' + endMs, endMs - delta * 1000);
    }
    store.live = null;
    liveWrite();
    goalCheck();
    toast('Session stopped');
    render();
  }
  function goalCheck() {
    if (!SYNC_UI) return;
    const g = Number((store.settings || {}).dayGoalMin) || 120;
    const mins = minutesOn(TODAY);
    if (mins < g) return;
    if (store.goalDay === TODAY && Number(store.goalAt)) return;
    store.goalDay = TODAY;
    store.goalAt = Date.now();
    store.goalMins = Math.round(mins);
    store.goalBy = syncDevice();
    save(); syncNow();
    goalNotify(true);
  }
  function goalNotify(local) {
    if (String(store.goalDay || '') !== TODAY || !Number(store.goalAt)) return;
    const stamp = TODAY + ':' + store.goalAt;
    let seen = '';
    try { seen = localStorage.getItem(GOALNOTE_STORE) || ''; } catch (e) {}
    if (seen === stamp) return;
    const mins = Number(store.goalMins) || 0;
    const title = '🏆 هدف النهاردة خلص';
    const body = mins ? ('وصلت ' + mins + ' دقيقة النهاردة، الباقي زيادة') : 'حققت هدف النهاردة، شغل نضيف';
    if (typeof snBook === 'function' && capPlugin('LocalNotifications')) {
      snBook(7410, 'goal', Date.now() + 2000, body, '#/tasks');
      try { localStorage.setItem(GOALNOTE_STORE, stamp); } catch (e) {}
      return;
    }
    const b = nativeBridge();
    if (b && typeof b.notify === 'function') {
      try { b.notify(title, body); }
      catch (e) { try { b.notify(JSON.stringify({ title: title, body: body })); } catch (e2) {} }
    } else if (local) {
      if (!('Notification' in window) || Notification.permission !== 'granted') return;
      showNotification(title, body);
    } else return;
    try { localStorage.setItem(GOALNOTE_STORE, stamp); } catch (e) {}
  }
  /* One failed request is not being offline. The line under the header only
     appears once the sync has failed for a full minute with no success in
     between, and it goes the moment a single request lands again. */
  let syncFails = 0;
  let syncFailAt = 0;
  let syncFailTimer = 0;
  const OFFLINE_AFTER_MS = 60000;
  function syncFailed(err) {
    syncFails += 1;
    if (!syncFailAt) syncFailAt = Date.now();
    syncSetMeta(Object.assign(syncMeta(), { err: err || 'offline' }));
    paintSync();
    if (!syncFailTimer) {
      syncFailTimer = setTimeout(() => { syncFailTimer = 0; paintSync(); }, OFFLINE_AFTER_MS + 500);
    }
  }
  function syncLanded() {
    syncFails = 0;
    syncFailAt = 0;
    if (syncFailTimer) { clearTimeout(syncFailTimer); syncFailTimer = 0; }
  }
  function offlineReal() {
    return syncFails >= 3 && !!syncFailAt && (Date.now() - syncFailAt) >= OFFLINE_AFTER_MS;
  }
  function paintSync() {
    const el = $('#syncState');
    if (el) el.textContent = syncLabel();
    const off = $('#offlineIco');
    if (off) {
      const hasData = docRows(syncDoc()) > 0;
      off.hidden = !(offlineReal() && hasData);
    }
  }
  /* how many rows a document carries. Used only to refuse a push that would
     replace a real copy with an empty or older one: the device shows what it
     last saved and says so, it never overwrites the server to match. */
  function docRows(d) {
    if (!d) return 0;
    let n = 0;
    SYNC_COLS.forEach(pair => { n += Array.isArray(d[pair[0]]) ? d[pair[0]].length : 0; });
    return n;
  }
  function syncSafeToPush(doc, remote) {
    if (!remote) return true;
    if (docRows(doc) === 0 && docRows(remote) > 0) return false;
    if (Number(doc.ver || 0) < Number(remote.ver || 0) && docRows(doc) < docRows(remote)) return false;
    return true;
  }
  // the session bar starts folded into a small bubble so it never covers the list;
  // it folds itself back a few seconds after it opens or after he last touched it
  let liveMini = true;
  let liveFoldTimer = 0;
  function liveLeft() {
    const l = store.live;
    if (!l) return 0;
    return Math.max(0, (Number(l.totalMs) || 0) - liveElapsed(l));
  }
  function livePct() {
    const l = store.live;
    const total = l ? Number(l.totalMs) || 0 : 0;
    if (!total) return 0;
    return Math.max(0, Math.min(100, (1 - liveLeft() / total) * 100));
  }
  function liveFold() {
    if (liveMini) return;
    liveMini = true;
    paintLive();
  }
  function liveArmFold() {
    clearTimeout(liveFoldTimer);
    liveFoldTimer = setTimeout(liveFold, 6000);
  }
  function liveDeviceName() {
    const d = String((store.live && store.live.device) || '').trim();
    if (!d) return 'the phone';
    return /^the\s/i.test(d) ? d : 'the ' + d;
  }
  /* a stretch he sat only counts once it is written down. When a device meets a
     paused session it did not run, the stretch behind that pause is written here,
     so the minutes show on every device instead of waiting for a resume that may
     never come. Writing the same row twice is harmless: it is one row per session. */
  let settlingLive = false;
  function settleLive(l) {
    if (settlingLive || !l || !l.paused) return;
    const have = loggedSecsFor(l.id);
    const secs = Math.round(liveElapsed(l) / 1000);
    const delta = secs - have;
    if (delta < 1) return;
    /* write only the stretch not already logged: earlier pauses wrote their
       own segment rows, so logging the whole elapsed time here would count
       those minutes again. The id is tied to the pause moment, so settling
       the same pause twice updates one row instead of adding another. */
    const endMs = Number(l.pausedAt) || Date.now();
    settlingLive = true;
    try { logSession(l.taskId || null, delta, l.id + '-settle-' + endMs, endMs - delta * 1000); }
    finally { settlingLive = false; }
  }
  function paintLive() {
    let bar = document.getElementById('liveBar');
    const l = store.live;
    if (l) settleLive(l);
    const show = !!l && !(running && running.liveId === l.id);
    if (!show) { if (bar) bar.remove(); document.body.classList.remove('has-live'); return; }
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'liveBar';
      bar.className = liveMini ? 'mini' : '';
      document.body.appendChild(bar);
    }
    const dev = liveDeviceName();
    const paused = !!l.paused;
    const sig = dev + '|' + (l.title || '') + '|' + (paused ? 'p' : 'r');
    // only rebuild the markup when the session itself changed: the nodes stay put
    // so the pill can grow out of the bubble and shrink back into it
    if (!bar.firstChild || bar.dataset.sig !== sig) {
      bar.dataset.sig = sig;
      const clk = clock(liveLeft());
      bar.innerHTML = '<button class="lb-mini" id="liveMiniBtn" type="button" aria-label="Focus session '
          + (paused ? 'paused' : 'running') + ' on '
          + esc(dev) + ', ' + clk + ' left. Open the bar">'
        + '<span class="lb-ring" style="--p:' + livePct().toFixed(1) + '"></span>'
        + '<span class="lb-mini-t' + (clk.length > 5 ? ' long' : '') + '">' + clk + '</span>'
        + '<span class="lb-pip"></span></button>'
        + '<div class="lb-pill">'
        + '<button class="lb-open" id="liveOpenBtn" type="button">'
        + '<span class="lb-dot"></span><span class="lb-txt">'
        + '<span class="lb-verb">' + (paused ? 'Paused' : 'Running') + '</span>'
        + '<span class="lb-dev"> on ' + esc(dev) + '</span>'
        + '<span class="lb-rest"> · <b class="lb-clock">' + clk + '</b><span class="lb-left"> left</span></span></span></button>'
        + '<button class="lb-pause" id="livePauseBtn" type="button" aria-label="'
        + (paused ? 'Resume the session' : 'Pause the session') + '">' + (paused ? 'Resume' : 'Pause') + '</button>'
        + '<button class="lb-stop" id="liveStopBtn" type="button">Stop</button>'
        + '<button class="lb-fold" id="liveFoldBtn" type="button" aria-label="Fold the session bar away">' + icon('chev') + '</button>'
        + '</div>';
      const mini = document.getElementById('liveMiniBtn');
      if (mini) mini.onclick = function (ev) { ev.stopPropagation(); liveMini = false; paintLive(); liveArmFold(); };
      const open = document.getElementById('liveOpenBtn');
      if (open) open.onclick = openLiveFocus;
      const fold = document.getElementById('liveFoldBtn');
      if (fold) fold.onclick = function (ev) { ev.stopPropagation(); liveFold(); };
      const btn = document.getElementById('liveStopBtn');
      if (btn) btn.onclick = stopRemoteLive;
      const pb = document.getElementById('livePauseBtn');
      if (pb) pb.onclick = barTogglePause;
    }
    bar.className = ((liveMini ? 'mini' : '') + (paused ? ' paused' : '')).trim();
    bar.onclick = liveArmFold;
    /* the page keeps a lane clear for the bar, so no card's own buttons can end
       up underneath it whatever the last block on the page is */
    document.body.classList.toggle('has-live', true);
  }
  /* every clock on the page is written from one value in one pass: the bubble,
     the bar, the ring, the button and the focus page never disagree, and a pause
     freezes them all at the same number */
  function paintClocks() {
    if (!running && !(store && store.live)) return;
    const l = store.live;
    const liveMs = l ? Math.max(0, liveLeft()) : 0;
    const localMs = running ? remainingMs() : 0;
    const liveClk = clock(liveMs);
    const localClk = clock(localMs);
    const pct = l ? livePct() : (running && running.total ? Math.max(0, Math.min(100, (1 - localMs / running.total) * 100)) : 0);
    const put = (el, txt) => { if (el && el.textContent !== txt) el.textContent = txt; };
    if (running) {
      const pz = !!running.paused;
      const num = document.getElementById('ringNum');
      if (num) { put(num, localClk); num.classList.add('time'); }
      const cap = document.getElementById('ringCap');
      if (cap && /^(paused|remaining)$/.test(String(cap.textContent || '').trim())) put(cap, pz ? 'paused' : 'remaining');
      const cta = document.getElementById('cta');
      if (cta) cta.classList.toggle('is-paused', pz);
      const heroRing = document.querySelector('.hero .ring');
      if (heroRing) heroRing.classList.toggle('paused', pz);
      const label = document.getElementById('ctaLabel');
      if (label) put(label, (pz ? 'Paused · ' : localMs > 0 ? 'Back to focus · ' : 'Logging · ') + localClk);
      const fc = document.getElementById('focusClock');
      if (fc) put(fc, localClk);
      const fb = document.getElementById('focusBar');
      if (fb && running.total) {
        fb.style.width = (100 * (running.total - localMs) / running.total).toFixed(1) + '%';
        const bar = fb.parentElement;
        if (bar) bar.setAttribute('aria-valuenow', String(Math.round(100 * (running.total - localMs) / running.total)));
        put(document.getElementById('focusElapsed'), clock(Math.max(0, running.total - localMs)) + ' in');
        put(document.getElementById('focusTotal'), Math.round(running.total / 60000) + ' min block');
      }
      /* the hero ring is the day against the goal, so it takes the live day
         figure, not the block's own countdown */
      if (S.date === TODAY && S.tab === 'tasks') {
        const gg = goal();
        paintRing(gg > 0 ? Math.min(1, studiedMin() / gg) : 0);
      }
    }
    if (l) {
      if (!running && S.date === TODAY && S.tab === 'tasks') {
        const lab = document.getElementById('ctaLabel');
        if (lab) put(lab, (l.paused ? 'Paused · ' : 'Back to focus · ') + liveClk);
      }
      put(document.querySelector('#liveBar .lb-clock'), liveClk);
      const mt = document.querySelector('#liveBar .lb-mini-t');
      if (mt) { put(mt, liveClk); mt.classList.toggle('long', liveClk.length > 5); }
      const ring = document.querySelector('#liveBar .lb-ring');
      if (ring) ring.style.setProperty('--p', pct.toFixed(1));
      const lfc = document.getElementById('liveFocusClock');
      if (lfc) put(lfc, liveClk);
      const lfb = document.getElementById('liveFocusBar');
      if (lfb) lfb.style.width = pct.toFixed(1) + '%';
    }
  }
  /* painted just after each wall-clock second, on every device, so two paired
     devices flip the same digit at the same moment instead of half a second apart */
  setTimeout(function tickClock() {
    /* nothing to paint and nobody to notify without a session: the chain
       stays alive (cheap) so a session starting later is picked up, but the
       DOM work only happens when a clock is actually on screen. A hidden
       page still runs sessionNotify, which is how the desktop tab warns
       about the last five minutes and the end. */
    const hasSession = !!(running || (store && store.live));
    if (hasSession && !document.hidden) paintClocks();
    if (hasSession || Object.keys(sessSeen).length) sessionNotify();
    setTimeout(tickClock, 1000 - (Date.now() % 1000) + 8);
  }, 1000 - (Date.now() % 1000) + 8);

  /* the focus ticker: one aligned tick a second is all a mm:ss clock can
     show. It pauses while the page is hidden (the native end alarm and the
     break notification are already booked, and every figure is derived from
     wall-clock endsAt, so resuming is just painting again) and an overdue
     session or break is collected on the first tick back. */
  let tickerWanted = false;
  function stopTicker() {
    tickerWanted = false;
    clearTimeout(ticker);
    ticker = 0;
  }
  function startTicker() {
    tickerWanted = true;
    clearTimeout(ticker);
    ticker = 0;
    if (document.hidden) return;
    const step = () => {
      /* schedule first: if this tick ends the session, stopTicker clears it */
      ticker = setTimeout(step, 1000 - (Date.now() % 1000) + 8);
      updateTimer();
    };
    ticker = setTimeout(step, 1000 - (Date.now() % 1000) + 8);
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      flushSave();
      clearTimeout(ticker);
      ticker = 0;
      return;
    }
    if (tickerWanted && (running || breakRun)) {
      startTicker();
      updateTimer();
      paintClocks();
    }
  });
  window.addEventListener('pagehide', flushSave);
  window.addEventListener('beforeunload', flushSave);

  /* storeRev moves on every save() call, before any render that follows it,
     so cached markup keyed on it can never outlive a change. The write
     itself is coalesced: a burst of edits becomes one stringify+setItem
     ~300 ms after the last one, flushed immediately when the page hides or
     unloads. The side effects keep their old timing (each is already
     debounced or throttled on its own, and all read the in-memory store). */
  let storeRev = 0;
  let saveTimer = 0;
  let smartNotifTimer = 0;
  let savePending = false;
  function flushSave() {
    clearTimeout(saveTimer);
    saveTimer = 0;
    if (!savePending) return;
    savePending = false;
    if (storeSource === 'empty' || !store) return;
    try { localStorage.setItem(real ? FLOW_KEY : DEMO_KEY, JSON.stringify(store)); }
    catch (e) {
      /* storage full (photos are dataURLs) — never fail silently */
      if (!save._warned || Date.now() - save._warned > 60000) {
        save._warned = Date.now();
        try { toast('Storage is full — the last change may not be saved. Remove some photos.'); } catch (e2) {}
      }
    }
  }
  function save() {
    // Flow never writes to wia.v1 or anything else the live app owns.
    if (storeSource === 'empty') return;
    storeRev++;
    savePending = true;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flushSave, 300);
    queueNativeSchedule();
    queueSync();
    writeWidgetSummary();
    /* smart notifications follow the real state: any change rebooks them
       (debounced, fixed ids, cancel-before-book so nothing stacks) */
    clearTimeout(smartNotifTimer);
    smartNotifTimer = setTimeout(() => { try { dailyStateNotifs(); } catch (e) {} }, 2500);
    try { queueAchCheck(); } catch (e) {}
  }

  function loadPrefs() {
    const base = {
      theme: 'auto', shade: 'pond', name: '', tagline: '',
      font: 'hand', textSize: 'm', motion: false, haptics: true, pvTheme: 'night',
      about: { email: '', location: '', role: '', linkedin: '', github: '' }
    };
    try {
      const o = JSON.parse(localStorage.getItem(PREFS_KEY) || 'null');
      if (o && typeof o === 'object') {
        if (o.theme === 'dark' || o.theme === 'light' || o.theme === 'auto') base.theme = o.theme;
        if (typeof o.name === 'string') base.name = o.name.slice(0, 24);
        if (typeof o.tagline === 'string') base.tagline = o.tagline.slice(0, 48);
        if (['hand', 'clean', 'plain'].includes(o.font)) base.font = o.font;
        if (['s', 'm', 'l'].includes(o.textSize)) base.textSize = o.textSize;
        if (['pond', 'dawn', 'sky', 'dusk', 'rose', 'gold'].includes(o.shade)) base.shade = o.shade;
        if (['slate','petrol','charcoal','night'].includes(o.pvTheme)) base.pvTheme = o.pvTheme;
        base.motion = !!o.motion;
        base.haptics = o.haptics !== false;
        if (typeof o.lastBackup === 'string') base.lastBackup = o.lastBackup;
        if (typeof o.lastAutoBackup === 'string') base.lastAutoBackup = o.lastAutoBackup;
        if (o.about && typeof o.about === 'object') base.about = Object.assign(base.about, o.about);
      }
    } catch (e) {}
    return base;
  }

  /* theme shades unlock with achievement tiers, like her room */
  const SHADES = [
    { id: 'pond', name: 'Pond', need: 0, sw: '#0f9f7a' },
    { id: 'dawn', name: 'Dawn', need: 6, sw: '#c47a1e' },
    { id: 'sky', name: 'Sky', need: 12, sw: '#2e7fc2' },
    { id: 'dusk', name: 'Dusk', need: 22, sw: '#6a5acd' },
    { id: 'rose', name: 'Rose', need: 36, sw: '#c2507a' },
    { id: 'gold', name: 'Gold', need: 45, sw: '#a8841c' }
  ];
  const shadeUnlocked = (id, earned) => {
    const sh = SHADES.find(x => x.id === id) || SHADES[0];
    return (Number(earned) || 0) >= sh.need;
  };
  function earnedTiersSafe() {
    try { return achievementsData().earnedTiers; } catch (e) { return 0; }
  }
  function shadeRowMarkup() {
    const earned = earnedTiersSafe();
    const cur = shadeUnlocked(prefs.shade, earned) ? prefs.shade : 'pond';
    return `<div class="set-line shade-line"><span class="set-lbl">Colour<small>New shades unlock as her world grows · ${earned} tiers</small></span>
      <span class="shade-swatches">${SHADES.map(sh => {
        const on = shadeUnlocked(sh.id, earned);
        return `<button type="button" class="shade-sw${cur === sh.id ? ' on' : ''}${on ? '' : ' locked'}"
          ${on ? `data-pref="shade" data-val="${sh.id}"` : `data-shade-locked="${sh.need}"`}
          aria-label="${sh.name}${on ? '' : ', unlocks at ' + sh.need + ' tiers'}"
          title="${sh.name}${on ? '' : ' · ' + sh.need + ' tiers'}">
          <i style="background:${sh.sw}"></i><small>${on ? sh.name : sh.need}</small></button>`;
      }).join('')}</span></div>`;
  }

  function applyPrefs() {
    const r = document.documentElement;
    r.dataset.shade = shadeUnlocked(prefs.shade, earnedTiersSafe()) ? prefs.shade : 'pond';
    r.dataset.font = prefs.font || 'hand';
    r.dataset.size = prefs.textSize || 'm';
    r.dataset.motion = prefs.motion ? 'reduce' : 'full';
    r.dataset.haptics = prefs.haptics === false ? 'off' : 'on';
    r.dataset.pv = ['slate','petrol','charcoal','night'].includes(prefs.pvTheme) ? prefs.pvTheme : 'night';
  }

  function savePrefs() {
    try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch (e) {}
  }

  function setPref(key, val) {
    if (key === 'motion') prefs.motion = !prefs.motion;
    else if (key === 'haptics') { prefs.haptics = prefs.haptics === false; if (prefs.haptics) setTimeout(() => haptic('selection'), 30); }
    else if (key === 'shade') {
      if (!shadeUnlocked(val, earnedTiersSafe())) { toast('That shade is still locked'); return; }
      prefs.shade = val;
    }
    else prefs[key] = val;
    savePrefs();
    applyPrefs();
    applyTheme();
    render();
  }

  function playAlarm() {
    if (!(store.settings && store.settings.alarmOn)) return;
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx();
      const now = ctx.currentTime;
      [0, 0.32, 0.64].forEach((t, i) => {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = 'sine';
        o.frequency.value = i === 2 ? 880 : 660;
        g.gain.setValueAtTime(0.0001, now + t);
        g.gain.exponentialRampToValueAtTime(0.2, now + t + 0.03);
        g.gain.exponentialRampToValueAtTime(0.0001, now + t + 0.26);
        o.connect(g); g.connect(ctx.destination);
        o.start(now + t); o.stop(now + t + 0.3);
      });
      setTimeout(() => { try { ctx.close(); } catch (e) {} }, 1500);
    } catch (e) {}
    try { if (navigator.vibrate) navigator.vibrate([120, 70, 120]); } catch (e) {}
  }

  function systemDark() {
    try { return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches); } catch (e) { return false; }
  }
  // 'light' and 'dark' are chosen by hand; anything else follows the phone.
  function themeMode() {
    const t = prefs.theme;
    return (t === 'light' || t === 'dark') ? t : 'auto';
  }
  /* Reduce motion, either his own switch in Settings or the phone's setting */
  const prefersReduce = () => !!((prefs && prefs.motion) || (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches));
  let themeFadeTimer = null;
  /* the theme goes over as one dissolve of the whole screen, never a flash: the
     platform's own cross-fade where it exists, and a colour transition on
     everything where it does not. Reduce motion makes it an instant change. */
  function applyTheme() {
    const dark = true; // approved preview: four dark themes only
    const root = document.documentElement;
    const next = dark ? 'dark' : 'light';
    const was = root.dataset.theme;
    const paint = () => { root.dataset.theme = next; };
    if (was && was !== next && !prefersReduce()) {
      if (typeof document.startViewTransition === 'function') {
        try { document.startViewTransition(paint); } catch (e) { paint(); }
      } else {
        root.classList.add('theme-fade');
        clearTimeout(themeFadeTimer);
        themeFadeTimer = setTimeout(() => root.classList.remove('theme-fade'), 520);
        paint();
      }
    } else paint();
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', ({slate:'#0d1420',petrol:'#07181d',charcoal:'#101114',night:'#0a1712'})[prefs.pvTheme] || '#0a1712');
    syncSystemBars();
  }

  /* ── derives ───────────────────────────────────────────── */
  const tasksOn = d => {
    if (d && d > TODAY) {
      try { if (d === iso(addDays(parseISO(TODAY), 1))) return projectedFor(d); } catch (e) { return []; }
    }
    return store.tasks.filter(t => t.date === d);
  };
  const dayOf = v => String(v == null ? '' : v).slice(0, 10);
  const sessionSecs = s => {
    if (!s) return 0;
    const n = Number(s.secs);
    if (Number.isFinite(n) && n > 0) return n;
    const a = Number(s.start), b = Number(s.end);
    if (Number.isFinite(a) && Number.isFinite(b) && b > a) return Math.round((b - a) / 1000);
    return 0;
  };
  const sessionsOn = d => (store.sessions || []).filter(s => s && dayOf(s.date) === d);
  const minutesOn = d => Math.round(sessionsOn(d).reduce((a, s) => a + sessionSecs(s), 0) / 60);
  /* the minutes he has actually sat today: what is written down, plus the stretch
     of a session that is running right now, which the card's Left column already
     counts down against. Same figure the ring's arc is drawn from. */
  /* the first moment of the day a timestamp falls in, at the hour the Day starts
     setting draws */
  function dayStartOf(ms) {
    const h = dayStartHour();
    const d = new Date(ms);
    d.setHours(h, 0, 0, 0);
    let t = d.getTime();
    if (t > ms) { const p = new Date(t); p.setDate(p.getDate() - 1); t = p.getTime(); }
    return t;
  }
  function liveSegMin() {
    if (!running) return 0;
    /* the unwritten stretch, placed on the wall clock: a running block ends now,
       a paused one ends at the moment it was paused, so it cannot keep climbing.
       What is already written is the floor, so nothing is counted twice. */
    const logged = Math.max(0, Number(running.loggedSecs) || 0);
    let from, to;
    if (running.paused) {
      const rem = Math.max(0, remainingMs());
      const elapsed = Math.max(0, (running.total - rem) / 1000);
      to = (Number(running.endsAt) || Date.now()) - rem;
      from = to - Math.max(0, elapsed - logged) * 1000;
    } else {
      if (!running.segStart) return 0;
      from = running.segStart;
      to = Date.now();
    }
    if (to <= from) return 0;
    /* only the stretch inside today belongs on today's card: a block that started
       before the day boundary already gave the day before its minutes */
    const liveFrom = Math.max(from, dayStartOf(to));
    const secs = Math.max(0, (to - liveFrom) / 1000);
    const cap = running.total ? running.total / 1000 : secs;
    return Math.min(secs, cap) / 60;
  }
  const studiedMin = () => Math.max(0, Math.round(minutesOn(TODAY) + liveSegMin()));
  function fmtStudied(m) {
    const n = Math.max(0, Math.round(Number(m) || 0));
    if (n < 60) return n + '<small>m</small>';
    const h = Math.floor(n / 60), r = n % 60;
    return h + '<small>h</small> ' + (r < 10 ? '0' + r : r) + '<small>m</small>';
  }
  const totalSecs = () => (store.sessions || []).reduce((a, s) => a + sessionSecs(s), 0);
  const goal = () => Number(store.settings && store.settings.dayGoalMin) || 120;
  const freezes = () => Number(store.freezes) || 0;
  const FREEZE_CAP = 3;

  /* ── streak freezes ──────────────────────────────────────
     A day that ends with no session spends one freeze instead of
     breaking the chain. One is earned every five studied days, up to
     three at a time. Nothing is ever spent twice on the same day, and
     nothing is spent on a day that is still running. */
  const frozenDays = () => (Array.isArray(store.frozen) ? store.frozen : []);
  const isFrozen = d => !!d && frozenDays().indexOf(d) >= 0;

  function freezeLog(dateStr, auto) {
    const log = (Array.isArray(store.frzLog) ? store.frzLog : []).filter(x => x && x.date !== dateStr);
    log.push({ date: dateStr, at: Date.now(), auto: !!auto });
    store.frzLog = log.slice(-12);
  }

  // the day itself has to be over, have no session, not be frozen already,
  // and there has to be a freeze left to spend
  function canFreeze(dateStr) {
    if (!dateStr || dateStr >= TODAY) return false;
    if (isFrozen(dateStr)) return false;
    if (sessionsOn(dateStr).length) return false;
    return freezes() > 0;
  }

  function spendFreeze(dateStr, auto) {
    if (!canFreeze(dateStr)) return false;
    store.frozen = frozenDays().concat([dateStr]).sort();
    store.freezes = freezes() - 1;
    store.frzU = Date.now();
    freezeLog(dateStr, auto);
    return true;
  }

  // the most recent day that broke the chain, for the manual spend
  function freezeCandidate() {
    for (let i = 1; i <= 60; i++) {
      const ds = iso(addDays(new Date(), -i));
      if (ds >= TODAY) continue;
      if (isFrozen(ds)) return '';
      if (sessionsOn(ds).length) return '';
      return ds;
    }
    return '';
  }

  function earnFreeze() {
    store.frzRun = Number(store.frzRun) || 0;
    store.frzRun += 1;
    if (store.frzRun < 5) return false;
    store.frzRun -= 5;
    if (freezes() >= FREEZE_CAP) return false;
    store.freezes = freezes() + 1;
    store.frzEarned = (Number(store.frzEarned) || 0) + 1;
    return true;
  }

  // walk every finished day since the last settle: study earns, a frozen day
  // counts for nothing, a missed day spends a freeze or breaks the run
  function settleFreezes() {
    if (!store || typeof store !== 'object') return;
    const live = iso(new Date(Date.now() - dayStartHour() * 3600000));
    if (live !== TODAY) recomputeToday();
    if (!store.frzSettled) {
      // first run on this build: start the clock today, never backfill
      store.frzSettled = TODAY;
      save();
      return;
    }
    let changed = false, spent = [];
    let d = addDays(parseISO(String(store.frzSettled).slice(0, 10)), 1);
    for (let guard = 0; guard < 400; guard++) {
      const ds = iso(d);
      if (ds >= TODAY) break;
      if (sessionsOn(ds).length) {
        if (store.frzRunDay !== ds) { store.frzRunDay = ds; earnFreeze(); }
        changed = true;
      } else if (isFrozen(ds)) {
        // protected: keeps the chain but never counts as a studied day
      } else if (freezes() > 0) {
        if (spendFreeze(ds, true)) { spent.push(ds); changed = true; }
      } else if ((Number(store.frzRun) || 0) !== 0) {
        store.frzRun = 0;
        changed = true;
      }
      store.frzSettled = ds;
      changed = true;
      d = addDays(d, 1);
    }
    if (sessionsOn(TODAY).length && store.frzRunDay !== TODAY) {
      store.frzRunDay = TODAY;
      earnFreeze();
      changed = true;
    }
    if (changed) { store.frzU = Date.now(); save(); }
    if (spent.length) toast('Freeze used on ' + shortDate(spent[spent.length - 1]) + ' · streak kept');
  }

  /* a day is kept when he sat a session on it, when he froze it, or when he
     ticked everything it held. His rule, Dec 16: a finished day is a finished
     day, timer or no timer, so the flame agrees with the calendar instead of
     contradicting it. */
  function allTicked(ds) {
    const list = tasksOn(ds).filter(t => t && !t.skipped && !isDayMarker(t));
    /* three rows is what a day holds. A day left with fewer has had work moved
       off it by the old rollover, and what is left over is only the ticked part,
       so it must never pass for a finished day. */
    return list.length >= 3 && list.every(t => t.done);
  }
  function streak() {
    let n = 0;
    let d = parseISO(TODAY);
    const kept = ds => sessionsOn(ds).length > 0 || (ds === TODAY && studiedMin() > 0) || isFrozen(ds) || allTicked(ds);
    if (!kept(iso(d))) d = addDays(d, -1);
    for (let i = 0; i < 400; i++) {
      if (kept(iso(d))) { n++; d = addDays(d, -1); }
      else break;
    }
    return n;
  }

  function dayStatus(dateStr) {
    const tasks = tasksOn(dateStr).filter(t => t && !t.skipped && !isDayMarker(t));
    const min = dateStr === TODAY ? studiedMin() : minutesOn(dateStr);
    if (isFrozen(dateStr)) return 'frozen';
    if (dateStr > TODAY) return tasks.length ? 'planned' : '';
    const allDone = tasks.length > 0 && tasks.every(t => t.done);
    if (dateStr === TODAY) {
      if (allDone || min > 0) return 'done';
      return (tasks.length || running) ? 'planned' : '';
    }
    if (allDone || min > 0) return 'done';
    if (tasks.length) return 'miss';
    return '';
  }

  /* ── items ─────────────────────────────────────────────── */
  const items = () => store.items;
  const apps = () => items().apps || [];
  const courses = () => items().courses || [];
  const dailyItems = () => items().daily || [];
  const drafts = () => store.drafts || [];


  /* ── native pack 2 ────────────────────────────────────────
     home-screen widget summary, automatic backup file, draft photos in
     IndexedDB, a native alarm for the end of a focus session, text shared
     in from other apps, and the weekly numbers card. Every native call is
     guarded: on the plain web page each piece quietly does nothing or
     falls back to the browser way. */
  const capPlugin = name => (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins[name]) || null;

  /* Heads-up channel: the plugin's default channel is low importance, so
     reminders landed silently in the shade instead of popping on screen
     like other apps. A fresh channel id with importance 5 (high) makes
     Android treat these as heads-up; importance is locked at creation,
     hence the new id rather than reusing the default. Created once,
     before the first schedule that uses it. */
  const HEADS_UP_CHANNEL = 'wia-reminders-headsup';
  let headsUpReady = null;
  function ensureHeadsUpChannel(ln) {
    if (!ln || !ln.createChannel) return Promise.resolve();
    if (!headsUpReady) {
      headsUpReady = ln.createChannel({
        id: HEADS_UP_CHANNEL,
        name: 'Reminders',
        description: 'Study reminders and encouragement',
        importance: 5,
        visibility: 1,
        vibration: true,
        sound: 'default'
      }).catch(() => { headsUpReady = null; });
    }
    return headsUpReady;
  }

  /* ── native feel: system bars, widget contract, notification actions ──
     Pure decisions first (extracted verbatim by the logic harness), then
     the guarded plugin calls. On the plain web page every piece quietly
     does nothing. */
  /*NATIVEFEEL-START pure helpers: no DOM, extracted verbatim by the logic harness*/
  /* item 4: which colours the status/nav bars wear. lightIcons means
     light-coloured icons (for dark bars); a sheet or menu dims the page
     behind it, so the bars dim with it. Focus is near-black. */
  function barsForState(dark, focus, sheet) {
    if (focus) return { statusColor: '#0A1A14', navColor: '#050D09', lightIcons: true };
    if (dark) return sheet
      ? { statusColor: '#070E0B', navColor: '#070E0B', lightIcons: true }
      : { statusColor: '#0D1714', navColor: '#0D1714', lightIcons: true };
    return sheet
      ? { statusColor: '#C7D1CA', navColor: '#C7D1CA', lightIcons: false }
      : { statusColor: '#EEF3F0', navColor: '#EEF3F0', lightIcons: false };
  }
  /* item 9: which action set a smart-notification category carries.
     Start / Snooze / Done / Review, only where each one makes sense:
     a task nudge can finish its task, a Daily nudge reviews, a session
     already running (start/half/last5) gets no buttons at all. */
  function notifActionTypeFor(kind) {
    if (kind === 'dailyDue') return 'wia-review';
    if (kind === 'taskDue' || kind === 'overdue') return 'wia-task';
    if (kind === 'start' || kind === 'half' || kind === 'last5' ||
        kind === 'goal' || kind === 'cheer' || kind === 'achievement') return '';
    if (kind === 'weekly' || kind === 'appFollow') return 'wia-snooze';
    return 'wia-start';
  }
  /* item 5: a keyboard height the layout can trust. Native events may
     report device pixels on some shells; anything taller than most of
     the screen is divided back down before it lifts a sheet. */
  function kbClamp(height, innerH, dpr) {
    let h = Math.max(0, Math.round(Number(height) || 0));
    const ih = Math.max(0, Number(innerH) || 0);
    if (ih && h > ih * 0.8 && Number(dpr) > 1) h = Math.round(h / Number(dpr));
    if (ih) h = Math.min(h, Math.round(ih * 0.75));
    return h;
  }
  /* item 8: pull distance with resistance, and the release threshold */
  function ptrDamped(dy) {
    const d = Math.max(0, Number(dy) || 0);
    return d <= 72 ? d * 0.62 : 72 * 0.62 + (d - 72) * 0.24;
  }
  const PTR_THRESHOLD = 48;
  /* item 10/11: the open queue the widget and shortcuts read, capped */
  function widgetQueue(list, titleOf) {
    return (list || []).filter(t => t && !t.done).slice(0, 8)
      .map(t => ({ id: String(t.id), title: String(titleOf(t) || '') }));
  }
  /*NATIVEFEEL-END*/
  try { window.__wiaNativeFeel = { barsForState, notifActionTypeFor, kbClamp, ptrDamped, widgetQueue, PTR_THRESHOLD }; } catch (e) {}

  /* item 4: SystemBars only, per the native contract. Deduped, so
     calling it on every render/theme/focus/sheet change costs nothing
     when nothing actually changed. */
  let barsLast = '';
  function syncSystemBars() {
    try {
      const sb = capPlugin('SystemBars');
      if (!sb || typeof sb.setBars !== 'function') return;
      const dark = document.documentElement.dataset.theme === 'dark';
      let focus = false, sheet = false;
      try {
        focus = !!(S && S.focusOpen);
        sheet = !!(S && S.sheet) || document.body.classList.contains('ctx-open');
      } catch (e) {}
      const bars = barsForState(dark, focus, sheet);
      const key = bars.statusColor + '|' + bars.navColor + '|' + bars.lightIcons;
      if (key === barsLast) return;
      barsLast = key;
      const r = sb.setBars(bars);
      if (r && r.catch) r.catch(() => { barsLast = ''; });
    } catch (e) {}
  }

  /* 1. widget: a tiny summary the Android widget reads from the
     CapacitorStorage shared-prefs file (key wia.widget). nextId, the
     capped open queue and dailyDue are the contract the widget and the
     launcher shortcuts read; after the write lands the native side is
     told to redraw. Until the boot consume below has run, writes are
     held back so the widget never paints a task he already finished
     from the widget itself. */
  let widgetAt = 0;
  let widgetTimer = 0;
  let widgetConsumed = false;
  let widgetWriteHeld = false;
  function writeWidgetSummary(force) {
    const pref = capPlugin('Preferences');
    if (!pref || !store) return;
    if (!widgetConsumed) {
      const wb = capPlugin('WidgetBridge');
      if (wb && typeof wb.consumePending === 'function') { widgetWriteHeld = true; return; }
      widgetConsumed = true;
    }
    if (!force && Date.now() - widgetAt < 1500) {
      if (!widgetTimer) {
        widgetTimer = setTimeout(() => { widgetTimer = 0; writeWidgetSummary(true); },
          1550 - (Date.now() - widgetAt));
      }
      return;
    }
    widgetAt = Date.now();
    try {
      const list = tasksOn(TODAY).filter(t => t && !t.skipped && !isDayMarker(t));
      const done = list.filter(t => t.done).length;
      const next = list.find(t => !t.done);
      let dailyDue = 0;
      try { dailyDue = dueNotes().length; } catch (e) {}
      const summary = {
        date: TODAY, done, total: list.length,
        next: next ? tTitle(next) : '', nextId: next ? String(next.id) : '',
        queue: widgetQueue(list, tTitle), dailyDue, at: Date.now()
      };
      try {
        const studied = Math.round(studiedMin()), g = goal();
        const mood = duckMoodFor({ studied, goal: g, running: !!(running || store.live),
          healthKind: healthDay() ? healthDay().kind : '',
          sleepMin: healthState && healthState.sleepMin });
        const moodAr = { sleepy: 'البطه نعسانه', focused: 'البطه مركزة',
          goal: 'البطه فخورة بيك', tired: 'البطه تعبانه' }[mood] || 'البطه معاك';
        summary.mood = mood;
        summary.studied = studied; summary.goal = g; summary.streak = streak();
        summary.moodLine = moodAr + ' · ' + studied + '/' + g + ' دقيقة'
          + (streak() > 1 ? ' · ' + streak() + ' أيام ورا بعض' : '');
      } catch (e) {}
      Promise.resolve(pref.set({ key: 'wia.widget', value: JSON.stringify(summary) }))
        .then(() => {
          const wb = capPlugin('WidgetBridge');
          if (wb && typeof wb.refresh === 'function') {
            const r = wb.refresh();
            if (r && r.catch) r.catch(() => {});
          }
        }).catch(() => {});
    } catch (e) {}
  }

  /* item 10: actions the widget queued while the app was closed.
     complete-next marks that task done (by id, else by title among the
     open tasks of the day the widget showed), stamps doneDate with the
     action's own date, and skips anything already done. Runs before
     the first summary write of the boot; a slow bridge never holds
     the widget hostage, and a late answer still lands. */
  function applyWidgetActions(result) {
    const actions = result && Array.isArray(result.actions) ? result.actions
      : (Array.isArray(result) ? result : []);
    if (!actions.length || !store) return false;
    let changed = false;
    actions.forEach(a => {
      if (!a || a.action !== 'complete-next') return;
      const date = /^\d{4}-\d{2}-\d{2}$/.test(String(a.date || '')) ? String(a.date) : TODAY;
      let t = a.taskId ? (store.tasks || []).find(x => x && String(x.id) === String(a.taskId)) : null;
      if (!t && a.title) {
        const want = String(a.title).trim().toLowerCase();
        const openOn = d => (store.tasks || []).find(x => x && x.date === d && !x.done && !x.skipped &&
          (String(x.title || '').trim().toLowerCase() === want ||
           String(tTitle(x) || '').trim().toLowerCase() === want));
        t = openOn(date) || (date !== TODAY ? openOn(TODAY) : null);
      }
      if (!t || t.done) return;
      t.done = true;
      t.doneDate = date;
      t.u = Number(a.at) || Date.now();
      try { mirrorToCourse(t); } catch (e) {}
      changed = true;
    });
    if (changed) {
      save();
      try { render(); } catch (e) {}
      writeWidgetSummary(true);
    }
    return changed;
  }
  function consumeWidgetPending() {
    const wb = capPlugin('WidgetBridge');
    if (!wb || typeof wb.consumePending !== 'function') {
      widgetConsumed = true;
      writeWidgetSummary(true);
      return Promise.resolve(false);
    }
    let settled = false;
    const finish = result => {
      if (settled) { applyWidgetActions(result); return; }
      settled = true;
      applyWidgetActions(result);
      widgetConsumed = true;
      widgetWriteHeld = false;
      writeWidgetSummary(true);
    };
    let pending;
    try { pending = Promise.resolve(wb.consumePending()); }
    catch (e) { pending = Promise.resolve(null); }
    pending.then(finish).catch(() => finish(null));
    /* the summary must not wait on a stuck bridge: after a breath the
       gate opens anyway, and finish() above still applies a late
       answer and rewrites the summary then */
    return Promise.race([
      pending.then(() => true).catch(() => false),
      new Promise(res => setTimeout(() => {
        if (!settled) { settled = true; widgetConsumed = true; widgetWriteHeld = false; writeWidgetSummary(true); }
        res(false);
      }, 2500))
    ]);
  }

  /* item 9: notification action buttons. Types are registered once,
     before anything that carries them is scheduled; the listener
     handles the buttons and the plain tap (extra.open). Wording stays
     Egyptian Arabic like every other notification line. */
  let notifActionsReady = null;
  function ensureNotifActions(ln) {
    if (!ln || typeof ln.registerActionTypes !== 'function') return Promise.resolve();
    if (!notifActionsReady) {
      notifActionsReady = ln.registerActionTypes({ types: [
        { id: 'wia-start', actions: [
          { id: 'start', title: 'ابدأ دلوقتي' },
          { id: 'snooze', title: 'أجّل ٣٠ دقيقة' } ] },
        { id: 'wia-task', actions: [
          { id: 'start', title: 'ابدأ دلوقتي' },
          { id: 'done', title: 'خلصتها ✓' },
          { id: 'snooze', title: 'أجّل ٣٠ دقيقة' } ] },
        { id: 'wia-review', actions: [
          { id: 'review', title: 'راجع دلوقتي' },
          { id: 'snooze', title: 'أجّل ٣٠ دقيقة' } ] },
        { id: 'wia-snooze', actions: [
          { id: 'snooze', title: 'أجّل ٣٠ دقيقة' } ] },
        { id: 'wia-watch', actions: [
          { id: 'start', title: 'ابدأ / كمّل' },
          { id: 'pause', title: 'إيقاف مؤقت' },
          { id: 'end', title: 'إنهاء' } ] }
      ] }).catch(() => { notifActionsReady = null; });
    }
    return notifActionsReady;
  }
  function goToRoute(open, extra) {
    const h = (String(open || '').split('#/')[1] || '').split(/[?/]/)[0];
    if (h === 'focus') {
      if (running) { openFocus(); return; }
      try { if (breakRun) endBreak(false); } catch (e) {}
      const id = extra && extra.taskId;
      const t = id ? (store.tasks || []).find(x => x && String(x.id) === String(id) && !x.done) : null;
      startTimer(t ? t.id : null);
      return;
    }
    if (h === 'new') { openSheet('task'); return; }
    if (ROUTES.includes(h)) {
      S.tab = h;
      S.openMenu = null;
      S.openSubs = null;
      render();
      pageTop(true);
    }
  }
  let notifListenerWired = false;
  function wireNotifActions() {
    const ln = capPlugin('LocalNotifications');
    if (!ln) return;
    ensureNotifActions(ln);
    if (notifListenerWired || typeof ln.addListener !== 'function') return;
    notifListenerWired = true;
    ln.addListener('localNotificationActionPerformed', ev => {
      try {
        const notif = (ev && ev.notification) || {};
        const extra = notif.extra || {};
        const actionId = String((ev && ev.actionId) || 'tap');
        if (actionId === 'snooze') {
          /* a fresh id in its own range: rebooking the original would
             replace a repeating reminder, and the smart categories
             cancel/rebook their own ids on every state change */
          const snoozeId = 7600 + ((Math.abs(Number(notif.id) || 0) * 7) % 300);
          Promise.all([ensureHeadsUpChannel(ln), ensureNotifActions(ln)])
            .then(() => ln.schedule({ notifications: [{
              id: snoozeId,
              title: notif.title || '⏰ تذكير',
              body: notif.body || '',
              channelId: HEADS_UP_CHANNEL,
              schedule: { at: new Date(Date.now() + 30 * 60000), allowWhileIdle: true },
              sound: 'default',
              actionTypeId: notif.actionTypeId || undefined,
              extra: Object.assign({}, extra, { snoozedFrom: notif.id || 0 })
            }] })).catch(() => {});
          toast('Snoozed 30 min');
          return;
        }
        if (actionId === 'done' && extra.taskId) {
          const t = (store.tasks || []).find(x => x && String(x.id) === String(extra.taskId));
          if (t && !t.done) {
            t.done = true;
            t.doneDate = TODAY;
            t.u = Date.now();
            try { mirrorToCourse(t); } catch (e) {}
            save();
            toast('Task done');
          }
          goToRoute(extra.open || '#/tasks', extra);
          return;
        }
        if (actionId === 'start') {
          if (running && running.paused) { togglePause(); openFocus(); return; }
          if (running) { openFocus(); return; }
          try { if (breakRun) endBreak(false); } catch (e) {}
          const t = extra.taskId
            ? (store.tasks || []).find(x => x && String(x.id) === String(extra.taskId) && !x.done) : null;
          startTimer(t ? t.id : null);
          return;
        }
        if (actionId === 'pause') { if (running && !running.paused) togglePause(); openFocus(); return; }
        if (actionId === 'end') { if (running) endFocus(); else goToRoute('#/tasks', extra); return; }
        if (actionId === 'review') { goToRoute('#/daily', extra); return; }
        goToRoute(extra.open || '#/tasks', extra);
      } catch (e) {}
    });
  }

  /* 2. automatic backup: one JSON file in Documents, refreshed once a day.
     The manual buttons live in Settings > Your data. */
  /* photos referenced as idb:<key> travel inside the backup as dataURLs,
     so a restore on another device brings the pictures back too */
  function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve(fr.result);
      fr.onerror = () => reject(fr.error);
      fr.readAsDataURL(blob);
    });
  }
  function photoRecordRefs() {
    const out = [];
    drafts().forEach(d => { if (d) out.push({ rec: d, field: 'src' }); });
    (store.tasks || []).forEach(t => { if (t) out.push({ rec: t, field: 'photoSrc' }); });
    courses().forEach(c => { if (c) out.push({ rec: c, field: 'photoSrc' }); });
    dailyItems().forEach(n => { if (n) out.push({ rec: n, field: 'photoSrc' }); });
    return out;
  }
  async function collectBackupPhotos() {
    const photos = {};
    const refs = photoRecordRefs().filter(x => String(x.rec[x.field] || '').indexOf('idb:') === 0);
    for (const d of refs) {
      const key = d.rec[d.field].slice(4);
      if (photos[key]) continue;
      try {
        const blob = await idbGet(key);
        if (blob) photos[key] = await blobToDataUrl(blob);
      } catch (e) { /* missing photo: backup still goes out without it */ }
    }
    return photos;
  }
  async function restoreBackupPhotos(photos) {
    if (!photos || typeof photos !== 'object') return;
    for (const key of Object.keys(photos)) {
      const dataUrl = photos[key];
      if (typeof dataUrl !== 'string' || dataUrl.indexOf('data:image') !== 0) continue;
      try {
        await idbPut(key, dataUrlToBlob(dataUrl));
        if (photoUrls[key]) { URL.revokeObjectURL(photoUrls[key]); delete photoUrls[key]; }
      } catch (e) {}
    }
    await loadPhotoUrls().catch(() => false);
  }
  async function backupText() {
    const photos = await collectBackupPhotos().catch(() => ({}));
    return JSON.stringify({
      app: "where i'm at", format: 'wia-export', version: 2,
      exportedAt: new Date().toISOString(), data: store, photos
    }, null, 2);
  }
  async function backupNow(manual) {
    const fs = capPlugin('Filesystem');
    if (!fs) { if (manual) exportStore(); return false; }
    try {
      await fs.writeFile({ path: 'WhereImAt-backup.json', data: await backupText(), directory: 'DOCUMENTS', encoding: 'utf8' });
      prefs.lastAutoBackup = TODAY;
      prefs.lastBackup = new Date().toISOString();
      savePrefs();
      if (manual) { toast('Backup saved to Documents'); if (S.tab === 'settings') render(); }
      return true;
    } catch (e) {
      if (manual) toast('Could not save the backup file');
      return false;
    }
  }
  function autoBackup() {
    if (!real || storeSource === 'empty') return;
    if (prefs.lastAutoBackup === TODAY) return;
    backupNow(false);
  }
  async function restoreAutoBackup() {
    const fs = capPlugin('Filesystem');
    if (!fs) { toast('The automatic backup lives in the installed app'); return; }
    try {
      const r = await fs.readFile({ path: 'WhereImAt-backup.json', directory: 'DOCUMENTS', encoding: 'utf8' });
      const text = typeof r.data === 'string' ? r.data : '';
      if (!text) { toast('That backup file is empty'); return; }
      askConfirm({
        title: 'Restore the automatic backup?',
        body: 'This replaces everything on this device with the copy saved in Documents. Nothing is deleted from your other copy.',
        ok: 'Restore it', cancel: 'Not now',
        run: () => applyRestoreText(text)
      });
    } catch (e) { toast('No automatic backup file found yet'); }
  }

  /* 3. draft photos live in IndexedDB as blobs; the store keeps only an
     "idb:<key>" reference, so localStorage stays small. Old dataURL photos
     are migrated on load; if anything fails the dataURL stays put. */
  const photoUrls = {};
  let idbPromise = null;
  function idbOpen() {
    if (!('indexedDB' in window)) return Promise.reject(new Error('no idb'));
    if (!idbPromise) {
      idbPromise = new Promise((resolve, reject) => {
        const req = indexedDB.open('wia-photos', 1);
        req.onupgradeneeded = () => { req.result.createObjectStore('photos'); };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    }
    return idbPromise;
  }
  function idbTx(mode, fn) {
    return idbOpen().then(db => new Promise((resolve, reject) => {
      const tx = db.transaction('photos', mode);
      const req = fn(tx.objectStore('photos'));
      tx.oncomplete = () => resolve(req && req.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    }));
  }
  const idbPut = (key, blob) => idbTx('readwrite', st => st.put(blob, key));
  const idbGet = key => idbTx('readonly', st => st.get(key));
  const idbDel = key => idbTx('readwrite', st => st.delete(key)).catch(() => {});
  function dataUrlToBlob(dataUrl) {
    const parts = String(dataUrl).split(',');
    const mime = (parts[0].match(/data:([^;]+)/) || [])[1] || 'image/jpeg';
    const bin = atob(parts[1] || '');
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: mime });
  }
  /* what an <img> should show for a draft: the object URL once loaded,
     the old dataURL until migration, '' while the blob is on its way */
  function recordImg(src) {
    if (!src) return '';
    if (String(src).indexOf('idb:') === 0) return photoUrls[src.slice(4)] || '';
    return src;
  }
  function draftImg(d) { return recordImg(d && d.src); }
  function loadPhotoUrls() {
    const refs = photoRecordRefs().filter(x => String(x.rec[x.field] || '').indexOf('idb:') === 0);
    if (!refs.length) return Promise.resolve(false);
    return Promise.all(refs.map(d => {
      const key = d.rec[d.field].slice(4);
      if (photoUrls[key]) return Promise.resolve(false);
      return idbGet(key).then(blob => {
        if (blob) { photoUrls[key] = URL.createObjectURL(blob); return true; }
        return false;
      }).catch(() => false);
    })).then(list => list.some(Boolean));
  }
  async function migratePhotos() {
    let changed = false;
    for (const ref of photoRecordRefs()) {
      const d = ref.rec;
      if (typeof d[ref.field] !== 'string' || d[ref.field].indexOf('data:image') !== 0) continue;
      try {
        const key = 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
        await idbPut(key, dataUrlToBlob(d[ref.field]));
        const check = await idbGet(key);
        if (!check) continue;              // not safely stored: keep the dataURL
        d[ref.field] = 'idb:' + key;
        changed = true;
      } catch (e) { /* keep the old dataURL, try again next open */ }
    }
    if (changed) save();
    const loaded = await loadPhotoUrls().catch(() => false);
    if (changed || loaded) { render(); renderViewer(); }
  }
  /* a fresh photo from the sheet: into IndexedDB, reference back.
     Falls back to the dataURL itself if IndexedDB refuses. */
  function storePhoto(dataUrl) {
    if (!dataUrl || String(dataUrl).indexOf('data:image') !== 0) return Promise.resolve(dataUrl || null);
    const key = 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    return idbPut(key, dataUrlToBlob(dataUrl))
      .then(() => idbGet(key))
      .then(blob => {
        if (!blob) return dataUrl;
        photoUrls[key] = URL.createObjectURL(blob);
        return 'idb:' + key;
      })
      .catch(() => dataUrl);
  }
  function dropPhoto(src) {
    if (src && String(src).indexOf('idb:') === 0) {
      const key = src.slice(4);
      if (photoUrls[key]) { URL.revokeObjectURL(photoUrls[key]); delete photoUrls[key]; }
      idbDel(key);
    }
  }

  /* 4. the end of a focus session rings even with the app closed:
     a LocalNotification booked for endsAt, moved on pause/resume/+5,
     cancelled when the session ends by hand. */
  const FOCUS_END_ID = 7102;
  function scheduleFocusEnd() {
    if (!running) return;
    const t = running.taskId ? store.tasks.find(x => x.id === running.taskId) : null;
    const title = '🎯 خلصت الجلسة';
    const mins = Math.max(1, Math.round((running.total || 0) / 60000));
    const body = (t ? tTitle(t) + ' · ' : '') + mins + ' دقيقة خلصت، خد بريك';
    /* native path: the FocusService owns the end alarm, so pause/resume/
       stop from the notification cancel/reschedule the very same alarm */
    const fl = capPlugin('FocusLive');
    if (fl && fl.scheduleEnd) {
      if (running.paused || !running.endsAt || running.endsAt <= Date.now()) {
        if (fl.cancelEnd) fl.cancelEnd().catch(() => {});
      } else {
        fl.scheduleEnd({ endsAt: running.endsAt, title, body }).catch(() => {});
      }
      return;
    }
    const ln = capPlugin('LocalNotifications');
    if (!ln) return;
    ln.cancel({ notifications: [{ id: FOCUS_END_ID }] }).catch(() => {});
    if (running.paused) return;
    const at = running.endsAt;
    if (!at || at <= Date.now()) return;
    Promise.all([ensureHeadsUpChannel(ln), ensureNotifActions(ln)]).then(() => ln.schedule({
      notifications: [{
        id: FOCUS_END_ID, title, body, channelId: HEADS_UP_CHANNEL,
        schedule: { at: new Date(at), allowWhileIdle: true },
        sound: 'default', actionTypeId: 'wia-start',
        extra: { open: '#/focus', kind: 'focusEnd' }
      }]
    })).catch(() => {});
  }

  /* daily reminder notifications, native: study slots + evening plan,
     repeating every day even with the app closed */
  function scheduleReminders() {
    const ln = capPlugin('LocalNotifications');
    if (!ln) return;
    const items = [];
    studySlots().forEach((slot, i) => {
      const hm = slotMinutes(slot);
      items.push({ id: 7200 + i, title: '📚 وقت المذاكرة', body: 'افتح Where I\'m At وابدأ جلسة فوكس',
        channelId: HEADS_UP_CHANNEL, schedule: { on: { hour: hm[0], minute: hm[1] }, allowWhileIdle: true },
        actionTypeId: 'wia-start', extra: { open: '#/focus', kind: 'studySlot' } });
    });
    const pm = slotMinutes(planSlot());
    items.push({ id: 7210, title: '🌙 خطة بكرة', body: 'راجع مهام النهاردة وجهّز بكرة',
      channelId: HEADS_UP_CHANNEL, schedule: { on: { hour: pm[0], minute: pm[1] }, allowWhileIdle: true },
      actionTypeId: 'wia-start', extra: { open: '#/tasks', kind: 'plan' } });
    Promise.all([ensureHeadsUpChannel(ln), ensureNotifActions(ln)])
      .then(() => ln.cancel({ notifications: items.map(x => ({ id: x.id })) }).catch(() => {}))
      .then(() => ln.schedule({ notifications: items })).catch(() => {});
  }


  /* ── state notifications ───────────────────────────────────
     One fixed id per situation, always cancelled before it is rebooked, so a
     state can never stack copies of itself. Session ones follow the running
     clock (pause cancels halfway/last-5 and books the paused-too-long word,
     resume rebooks them from the new endsAt, stop cancels the lot). Daily
     ones ride the user's own study slots and evening plan time, offset a few
     minutes so they never land on top of the repeating reminders, and are
     rebooked on boot, on return to the app, after a session and when the
     reminder times change — so a state that has passed cancels itself.
     Wording rotates by day so the same situation never reads the same twice
     running. UI stays English; these lines are Egyptian Arabic. */
  /* one fixed id per category: morning/start, no-study, midday progress,
     goal close, goal reached, course next video, Daily due/weak, tasks
     due/overdue, application follow-up, streak risk, evening/tomorrow
     plan, encouragement, break, paused-long, weekly */
  const SN = { start: 7401, half: 7402, last5: 7403, paused: 7404, breakEnd: 7405,
    goal: 7410, taskDue: 7420, course: 7421, overdue: 7422, streak: 7423, weekly: 7424,
    preSlot: 7430, away: 7433, progress: 7434, dayEnd: 7435, cheer: 7436,
    morning: 7440, noStudy: 7441, midday: 7442, dailyDue: 7443, appFollow: 7444,
    nextStep: 7445, goalClose: 7446, tomorrow: 7447, achievement: 7450 };
  const SN_COPY = {
    start: [['🎯 يلا بينا', 'الجلسة بدأت، سيب الموبايل واقعد'], ['🎯 بدأنا', 'أول خمس دقايق وبعدها الدنيا بتمشي'], ['🎯 وقت القعدة', 'ركّز في حاجة واحدة بس']],
    half: [['⏳ نص الطريق', 'عدّيت النص، كمّل زي ما انت'], ['⏳ ماشي صح', 'النص الأول خلص، الباقي أسهل'], ['⏳ قربت', 'خد نفس وارجع بنفس التركيز']],
    last5: [['🔔 فاضل خمس دقايق', 'آخر خمس دقايق وتخلص الجلسة'], ['🔔 قربت تخلص', 'خمس دقايق وتبقى خلصت'], ['🔔 آخر شوية', 'ركّز في آخر خمس دقايق']],
    paused: [['⏸ لسه واقف؟', 'الجلسة واقفة من عشر دقايق، نكمّل ولا ننهي؟'], ['⏸ البطه مستنياك', 'عدّى عشر دقايق على الإيقاف، ارجع كمّل'], ['⏸ نرجع؟', 'الإيقاف طول شوية، دوس استكمال وكمّل']],
    breakEnd: [['☕ البريك خلص', 'يلا نرجع، جلسة جديدة مستنياك'], ['☕ رجعنا', 'البريك انتهى، ابدأ على طول'], ['☕ كفاية راحة', 'وقت الشغل رجع، يلا بينا']],
    goal: [['🏆 هدف النهاردة خلص', 'وصلت لهدفك، الباقي زيادة'], ['🏆 اليوم تم', 'حققت هدف النهاردة، شغل نضيف'], ['🏆 كفاية كده', 'الهدف اتحقق، تقدر ترتاح']],
    taskDue: [['📌 مهام النهاردة', ''], ['📌 صباح الشغل', ''], ['📌 عندك شغل النهاردة', '']],
    course: [['🎬 فيديو مستنيك', ''], ['🎬 كمّل الكورس', ''], ['🎬 الفيديو الجاي', '']],
    overdue: [['⏰ مهام متأخرة', ''], ['⏰ لسه في حاجات واقفة', ''], ['⏰ نخلّص القديم؟', '']],
    streak: [['🔥 السلسلة في خطر', 'لسه مفيش دقايق النهاردة، دقايق قليلة تحفظ السلسلة'], ['🔥 لسه فيه وقت', 'اقعد شوية النهاردة عشان السلسلة تفضل واقفة'], ['🔥 متضيّعش السلسلة', 'جلسة صغيرة النهاردة تكفي']],
    preSlot: [['📚 قرب ميعاد المذاكرة', ''], ['📚 جهّز نفسك', ''], ['📚 ربع ساعة ونبدأ', '']],
    away: [['👀 فينك النهارده؟', ''], ['👀 اليوم بيعدي', ''], ['👀 البطه بتدور عليك', '']],
    progress: [['💪 ماشي كويس', ''], ['💪 كمّل على كده', ''], ['💪 قربت من الهدف', '']],
    dayEnd: [['🌙 اليوم بيخلص', ''], ['🌙 آخر فرصة النهارده', ''], ['🌙 قبل ما اليوم يقفل', '']],
    cheer: [['🦆 شغل حلو', ''], ['🦆 البطه مبسوطة', ''], ['🦆 دي القعدة الصح', '']],
    weekly: [['📊 ملخص الأسبوع', ''], ['📊 أسبوعك في سطر', ''], ['📊 حصاد الأسبوع', ''], ['📊 أسبوعك عامل إيه؟', '']],
    morning: [['☀️ صباح الشغل', ''], ['☀️ يوم جديد', ''], ['☀️ خطة النهاردة', ''], ['☀️ البطه صحيت', '']],
    noStudy: [['👀 لسه مبدأناش', ''], ['👀 اليوم لسه في أوله', ''], ['👀 أول جلسة؟', ''], ['👀 نبدأ بحاجة صغيرة', '']],
    midday: [['🕛 نص اليوم', ''], ['🕛 وصلنا لفين؟', ''], ['🕛 مراجعة سريعة', ''], ['🕛 لسه فيه وقت', '']],
    dailyDue: [['🧠 مراجعة Daily', ''], ['🧠 ملحوظات مستنية', ''], ['🧠 متنساش اللي ذاكرته', ''], ['🧠 أضعف ملحوظة عندك', '']],
    appFollow: [['💼 متابعة تقديمات', ''], ['💼 فيه رد مستني', ''], ['💼 Follow-up النهاردة', ''], ['💼 متسيبش التقديم ينام', '']],
    nextStep: [['➡️ الخطوة الجاية', ''], ['➡️ نكمّل بإيه؟', ''], ['➡️ اللي بعده جاهز', ''], ['➡️ جلسة كمان؟', '']],
    goalClose: [['🎯 قربت أوي من الهدف', ''], ['🎯 فاضل حتة صغيرة', ''], ['🎯 الهدف على بعد جلسة', ''], ['🎯 آخر دفعة النهاردة', '']],
    tomorrow: [['🌙 خطة بكرة', ''], ['🌙 بكرة شكله إيه؟', ''], ['🌙 جهّز بكرة من دلوقتي', ''], ['🌙 قبل ما تقفل اليوم', '']],
    achievement: [['🏆 إنجاز جديد', ''], ['🏆 البطه فخورة بيك', ''], ['🏆 كسبت واحدة جديدة', '']]
  };
  function snPick(kind) {
    const pool = SN_COPY[kind] || SN_COPY.start;
    const day = Math.floor(Date.now() / 86400000);
    return pool[Math.abs(day + (SN[kind] || 0)) % pool.length];
  }
  function snBook(id, kind, at, body, open, extra) {
    const ln = capPlugin('LocalNotifications');
    if (!ln) return;
    ln.cancel({ notifications: [{ id }] }).catch(() => {});
    if (!at || at <= Date.now() + 5000) return;
    const c = snPick(kind);
    const actionTypeId = notifActionTypeFor(kind);
    Promise.all([ensureHeadsUpChannel(ln), ensureNotifActions(ln)])
      .then(() => ln.schedule({ notifications: [Object.assign({ id, title: c[0], body: body || c[1],
        channelId: HEADS_UP_CHANNEL,
        schedule: { at: new Date(at), allowWhileIdle: true },
        sound: 'default',
        extra: Object.assign({ open: open || '#/tasks', kind }, extra || {}) },
        actionTypeId ? { actionTypeId } : {})] })).catch(() => {});
  }
  function snCancel(ids) {
    const ln = capPlugin('LocalNotifications');
    if (ln) ln.cancel({ notifications: ids.map(id => ({ id })) }).catch(() => {});
  }
  function sessionStateNotifs(started) {
    if (!running) { snCancel([SN.start, SN.half, SN.last5, SN.paused]); return; }
    const t = running.taskId ? store.tasks.find(x => x.id === running.taskId) : null;
    const name = t ? tTitle(t) : '';
    if (started) { snCancel([SN.cheer]); snBook(SN.start, 'start', Date.now() + 2000,
      name ? name + ' · ' + Math.round(running.total / 60000) + ' دقيقة' : '', '#/focus'); }
    if (running.paused) {
      snCancel([SN.half, SN.last5]);
      const since = Number(running.pausedAt) || Date.now();
      snBook(SN.paused, 'paused', since + 10 * 60000, name, '#/focus');
      return;
    }
    snCancel([SN.paused]);
    const total = running.total || 0;
    if (total >= 15 * 60000) {
      snBook(SN.half, 'half', running.endsAt - total / 2, name, '#/focus');
      snBook(SN.last5, 'last5', running.endsAt - 5 * 60000, name, '#/focus');
    } else { snCancel([SN.half, SN.last5]); }
  }
  function breakStateNotif() {
    if (!breakRun) { snCancel([SN.breakEnd]); return; }
    snBook(SN.breakEnd, 'breakEnd', breakRun.endsAt, '', '#/focus');
  }
  function slotToday(hhmm, plusMin) {
    const hm = slotMinutes(hhmm);
    const d = new Date();
    d.setHours(hm[0], hm[1] + (plusMin || 0), 0, 0);
    return d.getTime() > Date.now() + 60000 ? d.getTime() : 0;
  }
  function dailyStateNotifs() {
    try {
      const slots = studySlots().slice().sort();
      const plan = planSlot();
      const studied = studiedMin();
      const goalLeft = Math.max(0, goal() - studied);
      const openToday = (store.tasks || []).filter(t => t && t.date === TODAY && !t.done && !t.skipped && !isDayMarker(t));
      const doneToday = (store.tasks || []).filter(t => t && t.done && dayOf(t.doneDate || t.date) === TODAY);
      const overdue = (store.tasks || []).filter(t => t && t.date && t.date < TODAY && !t.done && !t.skipped && !isDayMarker(t));
      let courseBody = '';
      const cs = courses().filter(c => { const pc = coursePct(c); return pc > 0 && pc < 100; });
      for (let i = 0; i < cs.length && !courseBody; i++) {
        const next = courseItems(cs[i]).find(x => !x.done);
        if (next) courseBody = String(cs[i].title || '') + ' · ' + String(next.title || '');
      }
      const stateLine = () => {
        const bits = [];
        if (studied > 0) bits.push('ذاكرت ' + studied + ' دقيقة');
        if (goalLeft > 0) bits.push('فاضل ' + goalLeft + ' على الهدف');
        else bits.push('هدف النهاردة خلص');
        if (openToday.length) bits.push(openToday.length + (openToday.length === 1 ? ' مهمة مفتوحة' : ' مهام مفتوحة'));
        else if (doneToday.length) bits.push('مهام النهاردة خلصت');
        return bits.join('، ');
      };
      /* quiet hours: daily nudges only land 07:00-22:30 */
      const atHM = (h, m) => {
        const d = new Date(); d.setHours(h, m, 0, 0);
        const mins = h * 60 + m;
        return (mins >= 420 && mins <= 1350 && d.getTime() > Date.now() + 60000) ? d.getTime() : 0;
      };
      const slotAt = (hhmm, plus) => { const hm = slotMinutes(hhmm); return atHM(hm[0], hm[1] + (plus || 0)); };

      /* ── category schedule ──────────────────────────────────
         12-15 possible a day, every one condition-gated on the real
         state and rebooked on any data change, so a state that has
         passed cancels itself. Candidates compete: nothing lands
         within 40 minutes of another daily category, and the same
         category never repeats inside 3 hours — the more specific
         category wins (goal-close replaces evening progress, the
         afternoon next-step replaces the away check once he has
         studied). Quiet hours 07:00-22:30 via atHM. Session
         categories (start/half/last-5/paused/break/cheer/goal) ride
         the running clock separately, above. */
      const pm = slotMinutes(plan);
      const cand = [];
      const add = (id, kind, at, body, open, prio, extra) => {
        if (at) cand.push({ id, kind, at, body, open, prio: prio || 5, extra: extra || null });
      };
      const dueList = (() => { try { return dueNotes(); } catch (e) { return []; } })();
      const followList = (() => { try { return followDueApps(); } catch (e) { return []; } })();
      const tmr = (() => { try { return tomorrowPlan(); } catch (e) { return null; } })();
      const weakNote = dueList[0]
        ? String((dueList[0].en && dueList[0].en.term) || dueList[0].title || '') : '';

      /* 08:30 morning/start: the day in one line */
      add(SN.morning, 'morning',
        (goalLeft > 0 || openToday.length || courseBody) ? atHM(8, 30) : 0,
        'هدف النهاردة ' + Math.round(goal()) + ' دقيقة' +
        (openToday.length ? '، و' + openToday.length + (openToday.length === 1 ? ' مهمة مفتوحة أولها: ' : ' مهام مفتوحة أولها: ') + tTitle(openToday[0]) : '') +
        (courseBody ? '. الفيديو الجاي: ' + courseBody.slice(0, 70) : '') +
        (dueList.length ? '. و' + dueList.length + ' ملحوظة Daily للمراجعة' : ''),
        '#/tasks', 4, openToday.length ? { taskId: String(openToday[0].id) } : null);
      /* 09:30 tasks due today */
      add(SN.taskDue, 'taskDue', openToday.length ? atHM(9, 30) : 0,
        openToday.length + (openToday.length === 1 ? ' مهمة النهاردة: ' : ' مهام النهاردة، أولها: ') + tTitle(openToday[0]) +
        (doneToday.length ? '، وخلصت ' + doneToday.length : ''), '#/tasks', 5,
        openToday.length ? { taskId: String(openToday[0].id) } : null);
      /* 10:30 no study yet */
      add(SN.noStudy, 'noStudy', studied <= 0 && !running && goalLeft > 0 ? atHM(10, 30) : 0,
        'لسه مفيش دقايق النهاردة، وهدفك ' + Math.round(goal()) + ' دقيقة. جلسة صغيرة تفتح اليوم' +
        (courseBody ? '. ابدأ بـ: ' + courseBody.slice(0, 70) : ''), '#/focus', 6);
      /* 11:30 overdue tasks */
      add(SN.overdue, 'overdue', overdue.length ? atHM(11, 30) : 0,
        overdue.length + (overdue.length === 1 ? ' مهمة متأخرة: ' : ' مهام متأخرة، أقدمها: ') + tTitle(overdue[0]) +
        '. خلّص واحدة بس وخفف الحمل', '#/tasks', 6,
        overdue.length ? { taskId: String(overdue[0].id) } : null);
      /* 12:30 midday progress */
      add(SN.midday, 'midday', goalLeft > 0 && !running ? atHM(12, 30) : 0,
        stateLine() + (studied > 0 ? '. ماشي، كمّل على نفس الإيقاع' : '. لسه اليوم مفتوح، ابدأ بجلسة واحدة'),
        '#/focus', 5);
      /* 13:30 Daily due/weak review */
      add(SN.dailyDue, 'dailyDue', dueList.length ? atHM(13, 30) : 0,
        dueList.length + (dueList.length === 1 ? ' ملحوظة مستنية المراجعة' : ' ملحوظات مستنية المراجعة') +
        (weakNote ? '، أضعفها: ' + weakNote.slice(0, 60) : '') + '. خمس دقايق تثبّتها',
        '#/daily', 6);
      /* 14:30 application follow-up due */
      add(SN.appFollow, 'appFollow', followList.length ? atHM(14, 30) : 0,
        followList.length + (followList.length === 1 ? ' تقديم مستني متابعة: ' : ' تقديمات مستنية متابعة، أولها: ') +
        String(followList[0].title || followList[0].sub || '') +
        '، بقاله ' + appWaitDays(followList[0]) + ' يوم من غير رد', '#/apps', 7);
      /* 15 min before each study slot (the repeating slot reminder
         itself stays as the safety net) */
      slots.forEach((slot, i) => {
        add(SN.preSlot + i, 'preSlot', goalLeft > 0 ? slotAt(slot, -15) : 0,
          'ميعاد ' + slot + ' قرب. ' + stateLine() +
          (courseBody ? '. الفيديو الجاي: ' + courseBody.slice(0, 80) : ''), '#/focus', 8);
      });
      /* 17:15 afternoon: away check if nothing yet, else next step */
      if (studied <= 0 && !running) {
        add(SN.away, 'away', atHM(17, 15),
          'لسه مفيش مذاكرة النهاردة. ' + stateLine() +
          (streak() > 0 ? '، وسلسلة ' + streak() + ' يوم على المحك' : ''), '#/focus', 7);
      } else if (goalLeft > 0 && (courseBody || openToday.length)) {
        add(SN.nextStep, 'nextStep', atHM(17, 15),
          stateLine() + '. اللي بعده: ' +
          (courseBody ? courseBody.slice(0, 80) : tTitle(openToday[0])), '#/focus', 6);
      }
      /* 18:30 streak risk earlier (nothing studied) or evening
         progress (studied, goal open) — mutually exclusive */
      if (streak() > 0 && studied <= 0) {
        add(SN.streak, 'streak', atHM(18, 30),
          'سلسلة ' + streak() + ' يوم، ولسه مفيش دقايق النهاردة. جلسة صغيرة تحفظها', '#/focus', 9);
      } else if (studied > 0 && goalLeft > 45 && !running) {
        add(SN.progress, 'progress', atHM(18, 30),
          stateLine() + '. جلسة واحدة وتقرب أوي', '#/focus', 6);
      }
      /* 19:00 goal close: within one short session of the goal;
         replaces evening progress because it is more specific */
      add(SN.goalClose, 'goalClose',
        studied > 0 && goalLeft > 0 && goalLeft <= 45 && !running ? atHM(19, 0) : 0,
        'ذاكرت ' + studied + ' دقيقة وفاضل ' + goalLeft + ' بس على هدف النهاردة. جلسة واحدة وتقفل اليوم',
        '#/focus', 9);
      /* 20:35 course next video, after the second slot */
      add(SN.course, 'course', courseBody && goalLeft > 0 ? atHM(20, 35) : 0,
        courseBody.slice(0, 110) + ' · ' + stateLine(), '#/courses', 7);
      /* 21:15 evening/tomorrow plan */
      add(SN.tomorrow, 'tomorrow', atHM(21, 15),
        !tmr || !tmr.list.length
          ? 'بكرة لسه فاضي. حط أول مهمة دلوقتي واصحى عارف هتعمل إيه'
          : 'بكرة ' + tmr.list.length + (tmr.list.length === 1 ? ' مهمة' : ' مهام') +
            '، حوالي ' + tmr.total + ' من ' + tmr.goal + ' دقيقة' +
            (tmr.over ? '، محمّل زيادة بـ' + (tmr.total - tmr.goal) + ' دقيقة' : '') +
            '. تبدأ بـ: ' + tTitle(tmr.list[0]),
        '#/tasks', 7);
      /* 22:15 day ending, only if something is still open */
      add(SN.dayEnd, 'dayEnd',
        (goalLeft > 0 || openToday.length || overdue.length) && !running ? atHM(22, 15) : 0,
        stateLine() +
        (overdue.length ? '، و' + overdue.length + ' متأخرة' : '') +
        (streak() > 0 && studied <= 0 ? '، والسلسلة هتروح لو اليوم قفل كده' : ''), '#/focus', 8);
      /* weekly summary Friday night */
      const fri = new Date();
      fri.setDate(fri.getDate() + ((5 - fri.getDay() + 7) % 7));
      fri.setHours(21, 45, 0, 0);
      if (fri.getTime() <= Date.now() + 60000) fri.setDate(fri.getDate() + 7);
      let wkMin = 0, wkDone = 0;
      for (let i = 0; i < 7; i++) {
        const ds = iso(addDays(new Date(), -i));
        wkMin += minutesOn(ds);
        wkDone += (store.tasks || []).filter(t => t && t.done && dayOf(t.doneDate || t.date) === ds).length;
      }
      cand.push({ id: SN.weekly, kind: 'weekly', at: fri.getTime(), prio: 8, open: '#/profile',
        body: 'أسبوعك لحد ليلة الجمعة: ' + wkMin + ' دقيقة فوكس، ' + wkDone + ' مهمة خلصت، سلسلة ' + streak() + ' يوم' });

      /* compete: highest priority first; drop anything within
         25 min of a kept one, or the same category within 3 hours.
         Everything not kept is cancelled, so stale states die. */
      const kept = [];
      cand.slice().sort((a, b) => b.prio - a.prio || a.at - b.at).forEach(c => {
        const clash = kept.some(k =>
          Math.abs(k.at - c.at) < 25 * 60000 ||
          (k.kind === c.kind && Math.abs(k.at - c.at) < 3 * 3600000));
        if (!clash) kept.push(c);
      });
      const keptIds = {};
      kept.forEach(c => { keptIds[c.id] = 1; snBook(c.id, c.kind, c.at, c.body, c.open, c.extra); });
      [SN.morning, SN.taskDue, SN.noStudy, SN.overdue, SN.midday, SN.dailyDue,
       SN.appFollow, SN.preSlot, SN.preSlot + 1, SN.preSlot + 2, SN.away,
       SN.nextStep, SN.streak, SN.progress, SN.goalClose, SN.course,
       SN.tomorrow, SN.dayEnd]
        .forEach(id => { if (!keptIds[id]) snCancel([id]); });
    } catch (e) {}
  }

  function cancelFocusEnd() {
    const fl = capPlugin('FocusLive');
    if (fl && fl.cancelEnd) fl.cancelEnd().catch(() => {});
    const ln = capPlugin('LocalNotifications');
    if (ln) ln.cancel({ notifications: [{ id: FOCUS_END_ID }] }).catch(() => {});
  }

  /* 6. share/save from any app: text, a link, or an image is classified
     first, then shown in one editable confirmation sheet. Nothing is saved
     until he confirms, and he can move it to another destination there. */
  const SHARE_DESTS = [['task', 'Task'], ['draft', 'Draft'], ['daily', 'Daily note'], ['course', 'Course']];
  const pendingSharedIn = [];
  function classifySharedIn(input) {
    const rawTitle = String((input && input.title) || '').trim();
    const rawText = String((input && (input.text || input.url)) || '').trim();
    const joined = [rawTitle, rawText].filter(Boolean).join('\n').trim();
    const urlMatch = joined.match(/https?:\/\/[^\s<>"']+/i);
    const link = urlMatch ? urlMatch[0].replace(/[),.;!?]+$/, '') : '';
    const host = link ? hostOf(link) : '';
    const withoutLink = joined.replace(link, ' ').replace(/[ \t]+/g, ' ').trim();
    const lines = withoutLink.split(/\n+/).map(x => x.trim()).filter(Boolean);
    let title = (rawTitle.replace(link, '').trim() || lines[0] || (link ? host : '') || 'Shared image')
      .replace(/\s+/g, ' ').slice(0, 100);
    let details = lines.filter((x, i) => !(i === 0 && x.replace(/\s+/g, ' ') === title)).join('\n').trim();
    if (!details && rawText && rawText !== title && rawText !== link) details = rawText.replace(link, '').trim();
    const hay = (title + '\n' + details + '\n' + host).toLowerCase();
    const hasImage = !!(input && input.image);
    const courseHost = /(^|\.)(udemy|coursera|edx|pluralsight|linkedin|skillshare|domestika|alison|futurelearn|khanacademy|codecademy|datacamp)\./.test(host)
      || /learn\.microsoft\.com|cloudskillsboost\.google|tryhackme\.com|hackthebox\.com/.test(host);
    const playlist = /[?&]list=[a-z0-9_-]{10,}/i.test(link) || /\/playlist\b/i.test(link);
    const courseWords = /\b(course|playlist|tutorial series|full course|complete guide|learning path|bootcamp|masterclass)\b|(?:كورس|دورة|بلاي\s*ليست|شرح كامل|سلسلة شرح|مسار تعليمي)(?=\s|:|$)/.test(hay);
    const shopping = /\b(buy|price|sale|discount|shop|store|product|order now|add to cart)\b|(?:اشتري|للبيع|السعر|خصم|منتج|اطلب)(?=\s|:|$)/.test(hay)
      || /(^|\.)(amazon|ebay|etsy|aliexpress|noon|jumia|souq|shein)\./.test(host) || /\b\d[\d,.]*\s*(egp|usd|\$|جنيه)\b/.test(hay);
    const taskWords = /^(todo|to do|remind me|remember to|do|finish|watch|read|call|send|apply|review|study|practice|book|pay|fix|write|prepare|check)\b|^(?:اعمل|خلص|خلّص|ذاكر|راجع|ابعت|قدم|قدّم|اتصل|اكتب|جهز|ادفع|شوف|اسمع|اقرأ|اقرا)(?=\s|:|$)/.test(hay)
      || /\b(deadline|due|tomorrow|today|tonight|next week)\b|(?:بكرة|بكره|النهاردة|النهارده|الليلة|آخر ميعاد|الديدلاين)(?=\s|:|$)/.test(hay);
    const dailyWords = /\b(definition|means|is defined as|key points?|remember:|note:|q:|a:|question:|answer:)\b|(?:يعني|تعريف|ملحوظة|ملاحظة|سؤال:|الإجابة|الاجابة)(?=\s|:|$)/.test(hay)
      || /^[^:\n]{2,60}:\s+\S.{15,}/.test(withoutLink)
      || (lines.length >= 3 && lines[0].length <= 60 && details.length >= 60);
    let dest = 'draft', reason = link ? 'A link to keep for later' : 'Saved for later';
    if (courseHost || playlist || courseWords) { dest = 'course'; reason = playlist ? 'Looks like a playlist' : 'Looks like a course'; }
    else if (taskWords && !shopping) { dest = 'task'; reason = 'Sounds like something to do'; }
    else if (dailyWords && !shopping) { dest = 'daily'; reason = 'Looks like a learning note'; }
    else if (hasImage && !withoutLink) { dest = 'draft'; reason = 'Image saved for later'; }
    else if (shopping) { dest = 'draft'; reason = 'Looks like something to buy later'; }
    else if (/youtube\.com|youtu\.be/.test(host)) { dest = 'draft'; reason = 'A video to keep for later'; }
    const cat = dest === 'course' || courseWords || /youtube\.com|youtu\.be/.test(host) ? 'Study' : shopping ? 'Buy' : 'Ideas';
    const type = /\b(book|pdf|ebook)\b|كتاب/.test(hay) ? 'book' : /\b(path|roadmap)\b|مسار/.test(hay) ? 'path' : 'video';
    if (dest === 'daily' && !details && withoutLink && withoutLink !== title) details = withoutLink;
    return { dest, reason, title, details: details.slice(0, 2000), link, cat, type, image: (input && input.image) || '' };
  }
  function openSharedIn(input) {
    const item = classifySharedIn(input || {});
    if (!item.title && !item.details && !item.link && !item.image) return;
    if (S.sheet) { pendingSharedIn.push(input); toast('Shared item waiting'); return; }
    openSheet('sharein', item);
  }
  function sheetMarkupShareIn() {
    const s = S.sheet || {};
    const dest = SHARE_DESTS.some(x => x[0] === s.dest) ? s.dest : 'draft';
    return sheetTitle('Save shared item') + `
      <p class="sharein-reason"><b>${esc((SHARE_DESTS.find(x => x[0] === dest) || [])[1] || 'Draft')}</b><span>${esc(s.reason || 'Check it, then save')}</span></p>
      <div class="sharein-dests" role="tablist" aria-label="Save to">
        ${SHARE_DESTS.map(([v, l]) => `<button type="button" class="f-chip${dest === v ? ' on' : ''}" data-share-dest="${v}" aria-selected="${dest === v}">${l}</button>`).join('')}
      </div>
      ${s.image ? `<img class="capture-img sharein-img" src="${esc(s.image)}" alt="Shared image">` : ''}
      <label class="f-field"><span class="f-label">Title</span>
        <input class="f-input" id="shareInTitle" type="text" dir="auto" maxlength="100" autocomplete="off" value="${esc(s.title || '')}" placeholder="Title">
      </label>
      <label class="f-field"><span class="f-label">Details<b>optional</b></span>
        <textarea class="f-input f-area f-area-sm" id="shareInDetails" dir="auto" rows="3" placeholder="Anything worth keeping">${esc(s.details || '')}</textarea>
      </label>
      <label class="f-field"><span class="f-label">Link<b>optional</b></span>
        <input class="f-input" id="shareInLink" type="url" inputmode="url" autocomplete="off" value="${esc(s.link || '')}" placeholder="https://…">
      </label>
      <div class="sheet-actions">
        <button type="button" class="btn-main" data-act="sharein-save">Save to ${esc((SHARE_DESTS.find(x => x[0] === dest) || [])[1] || 'Draft')}</button>
        <button type="button" class="btn-ghost" data-act="sheet-close">Discard</button>
      </div>`;
  }
  function readShareInSheet() {
    if (!S.sheet || S.sheet.kind !== 'sharein') return;
    S.sheet.title = (($('#shareInTitle') || {}).value || '').trim();
    S.sheet.details = (($('#shareInDetails') || {}).value || '').trim();
    S.sheet.link = (($('#shareInLink') || {}).value || '').trim();
  }
  function saveSharedIn() {
    readShareInSheet();
    const s = Object.assign({}, S.sheet || {});
    const dest = SHARE_DESTS.some(x => x[0] === s.dest) ? s.dest : 'draft';
    const link = safeLink(s.link);
    if (s.link && !link) { toast('That link does not look right'); shakeEl($('#shareInLink')); return; }
    const title = String(s.title || '').trim() || (link ? hostOf(link) : s.image ? 'Shared image' : '');
    if (!title && !s.details && !link && !s.image) { toast('Add a title first'); shakeEl($('#shareInTitle')); return; }
    const finish = photoRef => {
      const now = Date.now();
      if (dest === 'task') {
        const tag = /\bccna\b/i.test(title + ' ' + s.details) ? 'CCNA' : /\bsoc\b|security/i.test(title + ' ' + s.details) ? 'SOC'
          : /english|إنجليزي|انجليزي/i.test(title + ' ' + s.details) ? 'English' : /\bbook\b|كتاب/i.test(title + ' ' + s.details) ? 'Book' : 'General';
        store.tasks = Array.isArray(store.tasks) ? store.tasks : [];
        store.tasks.push({ id: uid(), title, tag, date: TODAY, notes: [s.details, link].filter(Boolean).join('\n'), done: false,
          subs: [], prio: 'medium', est: 25, kind: '', link: '', time: '', remind: 'off', repeat: 'never', repeatDays: [],
          repeatStart: '', repeatEnd: '', photoSrc: photoRef || null, created: now, u: now });
        S.tab = 'tasks'; S.date = TODAY;
      } else if (dest === 'daily') {
        const body = [s.details, link].filter(Boolean).join('\n');
        const lines = String(s.details || '').split(/\n+/).map(x => x.trim()).filter(Boolean);
        const rec = { id: uid(), title, sub: (lines[0] || '').slice(0, 120), body, date: TODAY, created: now, u: now,
          photoSrc: photoRef || null, sr: { due: iso(addDays(parseISO(TODAY), 1)), interval: 0, ease: 2.5, reps: 0, lapses: 0, reviews: 0, last: 0 } };
        if (!hasArabic(title + ' ' + body)) {
          const paras = lines.filter(x => !/[?؟]\s*$/.test(x));
          rec.en = { term: title, def: paras[0] || '', points: paras.slice(1), example: '' };
        }
        dailyItems().unshift(rec);
        S.tab = 'daily';
      } else if (dest === 'course') {
        const course = { id: uid(), title, sub: String(s.details || '').split(/\n+/)[0].slice(0, 160) || (link ? hostOf(link) : ''),
          status: '', progress: 0, time: '', type: s.type || 'video', link, photoSrc: photoRef || null, created: now, u: now };
        courses().push(course);
        S.courseId = course.id; S.tab = 'course';
      } else {
        drafts().push({ id: uid(), name: title, note: String(s.details || '').slice(0, 500), cat: s.cat || 'Ideas',
          at: now, u: now, src: photoRef || null, link: link || null });
        S.draftCat = 'all'; S.draftArchived = false; S.tab = 'drafts';
      }
      save(); closeSheet(); render();
      toast(dest === 'task' ? 'Task added' : dest === 'daily' ? 'Daily note added' : dest === 'course' ? 'Course added' : 'Saved to drafts');
    };
    if (s.image) storePhoto(s.image).then(finish).catch(() => finish(s.image));
    else finish(null);
  }
  async function consumeWebShareIn() {
    if (!('caches' in window)) return;
    try {
      const cache = await caches.open('wia-share-in');
      const metaRes = await cache.match(location.origin + '/__wia-share-meta');
      if (!metaRes) return;
      const meta = await metaRes.json().catch(() => ({}));
      let image = '';
      const imgRes = await cache.match(location.origin + '/__wia-share-image');
      if (imgRes) {
        const blob = await imgRes.blob();
        image = await new Promise(resolve => {
          const fr = new FileReader();
          fr.onload = () => resolve(String(fr.result || ''));
          fr.onerror = () => resolve('');
          fr.readAsDataURL(blob);
        });
      }
      await cache.delete(location.origin + '/__wia-share-meta');
      await cache.delete(location.origin + '/__wia-share-image');
      if (meta.title || meta.text || meta.url || image) openSharedIn({ title: meta.title, text: meta.text, url: meta.url, image });
    } catch (e) {}
  }
  function wireShareIn() {
    const sh = capPlugin('ShareIn');
    if (sh) {
      if (sh.addListener) sh.addListener('shared', e => openSharedIn(e || {}));
      if (sh.getShared) sh.getShared().then(r => { if (r && (r.text || r.title || r.image)) openSharedIn(r); }).catch(() => {});
    }
    consumeWebShareIn();
    const app = capPlugin('App');
    if (app) {
      const openUrl = url => {
        const u = String(url || '');
        const h = (u.split('#/')[1] || '').split(/[?/]/)[0];
        const taskParam = (u.match(/[?&]task=([^&#]+)/) || [])[1];
        const taskId = taskParam ? decodeURIComponent(taskParam) : '';
        if (h === 'focus' || taskId) {
          if (running) openFocus();
          else {
            const t = taskId ? (store.tasks || []).find(x => x && String(x.id) === taskId && !x.done) : null;
            startTimer(t ? t.id : null);
          }
        }
        else if (h === 'new') openSheet('task');
        else if (ROUTES.includes(h)) { S.tab = h; render(); }
      };
      if (app.addListener) app.addListener('appUrlOpen', e => openUrl(e && e.url));
      /* cold start from a shortcut or the widget: the launch URL carries it */
      if (app.getLaunchUrl) app.getLaunchUrl().then(r => { if (r && r.url) openUrl(r.url); }).catch(() => {});
    }
  }

  /* 7. weekly numbers: focus minutes and finished tasks per day,
     last 7 days against the 7 before them */
  function weeklyStatsCard() {
    const byDay = focusByDay();
    const doneOn = ds => (store.tasks || []).filter(t => t.done && dayOf(t.doneDate || t.date) === ds).length;
    const days = [];
    let focusNow = 0, focusPrev = 0, doneNow = 0, donePrev = 0, maxMin = 0;
    for (let i = 13; i >= 0; i--) {
      const ds = iso(addDays(parseISO(TODAY), -i));
      const mins = Math.round((byDay[ds] || 0) / 60);
      const done = doneOn(ds);
      if (i < 7) { focusNow += mins; doneNow += done; days.push({ ds, mins, done }); if (mins > maxMin) maxMin = mins; }
      else { focusPrev += mins; donePrev += done; }
    }
    const AR_DOW = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
    const diff = (now, prev, unit) => {
      if (!prev && !now) return 'Same as last week';
      if (!prev) return 'New start this week';
      const pct = Math.round((now - prev) / prev * 100);
      if (!pct) return 'Same as last week';
      return (pct > 0 ? pct + '% more ' : Math.abs(pct) + '% less ') + unit;
    };
    const cal = weekTotals();
    return `
    <div class="sec"><span class="sec-n">✦</span>Focus this week</div>
    <div class="week-card wk-stats" dir="ltr">
      <div class="wk-totals">
        <div><b>${fmtDur(cal.secs)}</b><span>this week</span><small>${cal.best ? 'Best ' + DOW[parseISO(cal.bestAt).getDay()] + ' · ' + fmtDur(cal.best) : 'No focus logged this week yet'}</small></div>
        <div><b>${focusNow}</b><span>focus minutes, last 7 days</span><small>${diff(focusNow, focusPrev, 'than last week')}</small></div>
        <div><b>${doneNow}</b><span>tasks done</span><small>${diff(doneNow, donePrev, 'than last week')}</small></div>
      </div>
      <div class="wk-bars">
        ${days.map(d => `
        <span class="wk-col${d.ds === TODAY ? ' today' : ''}" title="${d.ds} · ${d.mins} min · ${d.done} tasks">
          <b>${d.mins || ''}</b>
          <span class="wk-track"><i style="height:${maxMin ? Math.max(4, Math.round(d.mins / maxMin * 64)) : 4}px"></i></span>
          <small>${AR_DOW[parseISO(d.ds).getDay()]}</small>
          <em>${d.done ? '✓' + d.done : ''}</em>
        </span>`).join('')}
      </div>
      <p>Bar = focus minutes per day, ✓ = tasks done. Last week: ${focusPrev} min and ${donePrev} tasks.</p>
    </div>`;
  }

  const uid = () => 'v3' + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
  const createdOf = it => Number(it.created || it.u || it.at || 0);

  /* the coloured mark on a task row: one small icon in the row's own colour,
     taken from the app's palette and its own icon set. The chip and the done
     circle are left exactly as they are, and the colour follows the tag he
     writes on the task, so the same tag always reads the same way. */
  const TRACK_TONES = ['var(--brand)', 'var(--indigo)', 'var(--amber)', 'var(--coral)'];
  function taskTone(t) {
    const tag = String((t && t.tag) || '').toLowerCase() + ' ' + String((t && t.title) || '').toLowerCase();
    if (/ccna|network|switch|route|lab|subnet/.test(tag)) return { c: 'var(--indigo)', i: 'path' };
    if (/book|page|read|pdf|chapter/.test(tag)) return { c: 'var(--brand)', i: 'book' };
    if (/video|lecture|watch|course/.test(tag)) return { c: 'var(--amber)', i: 'video' };
    if (/soc|cyber|security|siem|threat/.test(tag)) return { c: 'var(--coral)', i: 'gear' };
    const key = String((t && t.tag) || (t && t.title) || '');
    let h = 0;
    for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) % 997;
    return { c: TRACK_TONES[h % TRACK_TONES.length], i: 'tasks' };
  }
  function trackMark(t) {
    const tone = taskTone(t);
    return `<span class="tmark" style="color:${tone.c}" aria-hidden="true">${icon(tone.i)}</span>`;
  }

  function trackOf(title) {
    const s = String(title || '').toLowerCase();
    if (/(soc|cyber|security|siem|threat|pentest|penetration)/.test(s)) return 'SOC / Cyber';
    if (/(train|instructor|teacher|coach|mentor)/.test(s)) return 'Training';
    if (/(support|help ?desk|service desk|desktop|it specialist|network|sysadmin|system admin)/.test(s)) return 'IT support';
    return 'Other';
  }

  const statusKey = s => String(s || '').toLowerCase();

  function catClass(cat) {
    const k = String(cat || '').toLowerCase();
    if (k.startsWith('buy')) return 'cat-buy';
    if (k.startsWith('idea')) return 'cat-ideas';
    if (k.startsWith('course')) return 'cat-courses';
    return '';
  }

  const COURSE_TYPES = { video: 'Videos', book: 'Books', path: 'Paths' };
  const APP_STATUSES = ['Planned', 'Submitted', 'Interview', 'Rejected', 'Offer'];
  const PV_DRAFT_CATS = ['Study','Buy','Later','Ideas','Career'];
  const DRAFT_CATS = PV_DRAFT_CATS;
  function pvDraftCatOf(d) {
    const c = (d && d.cat) || 'Ideas';
    return c === 'Buy later' ? 'Buy' : c === 'Courses' ? 'Study' : c;
  }
  function pvAllDraftCats() {
    const custom = ((store.settings || {}).draftCats || []).filter(c => c && !PV_DRAFT_CATS.includes(c));
    return PV_DRAFT_CATS.concat(custom);
  }

  function sortedApps() { return [...apps()].sort((a, b) => createdOf(b) - createdOf(a)); }

  /* ── application follow-up ───────────────────────────────
     Every application carries an applied date and a follow-up date
     (applied + 7 days until he changes it). Both ride on the record
     itself, so sync and backup carry them with no format change, and
     old rows simply derive them from when they were logged. A row is
     due when it is still Submitted and its follow-up day has come:
     a week or more with no reply. */
  const validDay = v => {
    const d = String(v || '').slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(d) && !isNaN(parseISO(d).getTime()) ? d : '';
  };
  function appApplied(a) {
    return validDay(a && a.appliedDate) || (createdOf(a || {}) ? iso(new Date(createdOf(a))) : TODAY);
  }
  function appFollowUp(a) {
    return validDay(a && a.followUpDate) || iso(addDays(parseISO(appApplied(a)), 7));
  }
  const appFollowDue = a => !!a && statusKey(a.status) === 'submitted' && appFollowUp(a) <= TODAY;
  const appWaitDays = a => Math.max(0, Math.round((parseISO(TODAY) - parseISO(appApplied(a))) / 86400000));
  /* due first, most overdue at the top */
  const followDueApps = list => (list || apps()).filter(appFollowDue)
    .sort((a, b) => appFollowUp(a) < appFollowUp(b) ? -1 : appFollowUp(a) > appFollowUp(b) ? 1
      : appApplied(a) < appApplied(b) ? -1 : 1);

  /* ── interview prep ──────────────────────────────────────
     One short session from what he already has: the weakest Daily
     notes first (due, then forgotten, then never reviewed), then
     course material if any exists — a course's own note text, else
     its finished items as recall prompts, courses matching the role
     first. Daily cards grade the spaced repetition like the quiz;
     course cards just advance. Nothing new is stored. */
  function prepQueue(app) {
    const seen = {};
    const daily = [];
    const take = list => (list || []).forEach(it => {
      if (!it || seen[it.id] || daily.length >= 8) return;
      seen[it.id] = 1;
      daily.push({ kind: 'daily', id: String(it.id) });
    });
    take(dueNotes());
    take(srWeakest(dailyNotes().filter(it => srOf(it).lapses > 0)));
    take(srWeakest(dailyNotes().filter(it => !srOf(it).reviews)));
    take(srWeakest(dailyNotes()));

    const words = String((app && app.title) || '').toLowerCase().split(/[^a-z0-9+#]+/)
      .filter(w => w.length >= 3);
    const courseCards = [];
    courses().slice()
      .sort((a, b) => {
        const hit = c => words.some(w => String(c.title || '').toLowerCase().includes(w)) ? 0 : 1;
        return hit(a) - hit(b) || coursePct(b) - coursePct(a);
      })
      .forEach(c => {
        if (courseCards.length >= 4) return;
        const noteText = [c.notes, c.note, c.body].find(v => typeof v === 'string' && v.trim());
        if (noteText) {
          courseCards.push({ kind: 'course', label: en(c.title) || c.title, prompt: 'From ' + (en(c.title) || c.title) + ' — what do you remember?', body: String(noteText).trim() });
          return;
        }
        courseItems(c).filter(i => i.done).slice(-2).forEach(i => {
          if (courseCards.length >= 4) return;
          courseCards.push({ kind: 'course', label: en(c.title) || c.title, prompt: 'Explain: ' + (en(i.title) || i.title), body: 'You finished this in ' + (en(c.title) || c.title) + '. Say the key points out loud, like an interview answer.' });
        });
      });
    return daily.concat(courseCards);
  }

  /* ── smarter time estimate ───────────────────────────────
     Done tasks that had an estimate and real focus minutes logged
     against them say how far his estimates usually land for that
     kind of task. A title pattern is its words with numbers stripped
     ("CCNA video 12" and "CCNA video 13" are one pattern); near
     matches share most of their words. The suggestion is the median
     actual/estimate ratio of the matches, and it only shows when it
     would move the estimate by a real amount. */
  const EST_STOP = { the: 1, and: 1, for: 1, with: 1, from: 1, into: 1, this: 1, that: 1, day: 1, part: 1 };
  function estTokens(title) {
    return String(title || '').toLowerCase()
      .replace(/[\u064B-\u0652\u0640]/g, '')
      .split(/[^a-z0-9\u0600-\u06FF+#]+/)
      .filter(w => w.length >= 3 && !/^\d+$/.test(w) && !EST_STOP[w]);
  }
  function estSamples() {
    const actual = {};
    (store.sessions || []).forEach(x => {
      if (!x || !x.taskId) return;
      actual[x.taskId] = (actual[x.taskId] || 0) + sessionSecs(x) / 60;
    });
    return (store.tasks || []).filter(t => t && t.done && Number(t.est) > 0 && actual[t.id] >= 5)
      .map(t => {
        const ratio = actual[t.id] / Number(t.est);
        return { id: t.id, tokens: estTokens(tTitle(t)), tag: String(t.tag || '').toLowerCase(), est: Number(t.est), actual: actual[t.id], ratio };
      })
      .filter(x => x.tokens.length && x.ratio >= 0.25 && x.ratio <= 4);
  }
  const estMedian = list => {
    const v = list.slice().sort((a, b) => a - b);
    return v.length ? (v.length % 2 ? v[(v.length - 1) / 2] : (v[v.length / 2 - 1] + v[v.length / 2]) / 2) : 0;
  };
  function estSuggest(title, est, tag, excludeId, samples) {
    const tokens = estTokens(title);
    if (!tokens.length) return null;
    const key = tokens.join(' ');
    const matched = (samples || estSamples()).filter(x => {
      if (excludeId && String(x.id) === String(excludeId)) return false;
      if (x.tokens.join(' ') === key) return true;
      const shared = x.tokens.filter(w => tokens.includes(w)).length;
      const union = new Set(tokens.concat(x.tokens)).size;
      if (shared >= 2 && shared / union >= 0.5) return true;
      return !!(tag && x.tag === String(tag).toLowerCase() && shared >= 1 && tokens[0] === x.tokens[0]);
    });
    const exact = matched.some(x => x.tokens.join(' ') === key);
    if (matched.length < 2 && !(matched.length === 1 && exact)) return null;
    const ratio = estMedian(matched.map(x => x.ratio));
    const round5 = n => Math.max(5, Math.min(180, Math.round(n / 5) * 5));
    const cur = Math.round(Number(est) || 0);
    if (cur > 0) {
      if (ratio < 1.3 && ratio > 0.75) return null;
      const min = round5(cur * ratio);
      if (Math.abs(min - cur) < 10) return null;
      return { min, n: matched.length, ratio };
    }
    const min = round5(estMedian(matched.map(x => x.actual)));
    return min >= 10 ? { min, n: matched.length, ratio } : null;
  }
  function sortedCourses() { return [...courses()].sort((a, b) => createdOf(b) - createdOf(a)); }
  function sortedDrafts() { return [...drafts()].sort((a, b) => (!!b.pinned - !!a.pinned) || ((b.u || b.at || 0) - (a.u || a.at || 0))); }

  function dailyParagraphs(it) {
    const raw = String(it.body || '').split('\n').map(s => s.trim()).filter(Boolean);
    if (raw[0] && raw[0] === it.title) raw.shift();
    if (raw[0] && raw[0] === it.sub) raw.shift();
    return raw;
  }

  /* A note is one fixed shape: definition, key points, one example.
     Junk rows (a note whose whole title is "Task") never render. */
  function isJunkNote(it) {
    const t = String(it && it.title || '').trim().toLowerCase();
    return !t || t === 'task' || t === 'note' || t === 'daily note';
  }

  function dailyNotes() {
    return dailyItems().filter(it => !isJunkNote(it));
  }

  /* ── spaced repetition ───────────────────────────────────
     Review state rides inside the note record itself (it.sr), so sync and
     backup carry it with no format change and old notes simply have no sr
     yet: never reviewed means due now. Grading stamps u, so the newest
     grade wins the sync merge like any other edit. */
  const SR_STEPS = [1, 3, 7, 14, 30, 60, 90];
  function srOf(it) {
    const sr = it && it.sr && typeof it.sr === 'object' ? it.sr : {};
    return {
      due: /^\d{4}-\d{2}-\d{2}$/.test(String(sr.due || '')) ? sr.due : '',
      interval: Math.max(0, Number(sr.interval) || 0),
      ease: Math.min(2.8, Math.max(1.3, Number(sr.ease) || 2.5)),
      reps: Math.max(0, Number(sr.reps) || 0),
      lapses: Math.max(0, Number(sr.lapses) || 0),
      reviews: Math.max(0, Number(sr.reviews) || 0),
      last: Math.max(0, Number(sr.last) || 0)
    };
  }
  const srDue = it => { const d = srOf(it).due; return !d || d <= TODAY; };
  /* weakest first: most overdue, then most lapses, lowest ease, longest
     since the last review (never reviewed counts as longest) */
  function srWeakest(list) {
    return [...(list || [])].sort((a, b) => {
      const sa = srOf(a), sb = srOf(b);
      const da = sa.due || TODAY, db = sb.due || TODAY;
      if (da !== db) return da < db ? -1 : 1;
      if (sb.lapses !== sa.lapses) return sb.lapses - sa.lapses;
      if (sa.ease !== sb.ease) return sa.ease - sb.ease;
      return (sa.last || 0) - (sb.last || 0);
    });
  }
  const dueNotes = () => srWeakest(dailyNotes().filter(srDue));
  function srNextDue() {
    const upcoming = dailyNotes().map(it => srOf(it).due).filter(d => d && d > TODAY).sort();
    return upcoming[0] || '';
  }
  function gradeNote(id, remembered) {
    const it = dailyItems().find(x => String(x.id) === String(id));
    if (!it) return null;
    const sr = srOf(it);
    if (remembered) {
      const step = SR_STEPS.findIndex(v => v > sr.interval);
      sr.interval = step >= 0 ? SR_STEPS[step] : Math.min(180, Math.round(sr.interval * sr.ease) || 90);
      sr.ease = Math.min(2.8, sr.ease + 0.05);
      sr.reps += 1;
    } else {
      sr.interval = 1;
      sr.ease = Math.max(1.3, sr.ease - 0.2);
      sr.reps = 0;
      sr.lapses += 1;
    }
    sr.reviews += 1;
    sr.last = Date.now();
    sr.due = iso(addDays(parseISO(TODAY), sr.interval));
    it.sr = sr;
    it.u = Date.now();
    save();
    return sr;
  }
  /* the question a note already carries (a line ending in ? or starting
     Question:) is the quiz prompt; otherwise the term itself is */
  function noteQuestion(it, n) {
    const paras = dailyParagraphs(it);
    for (let i = 0; i < paras.length; i++) {
      const bare = paras[i].replace(/^[-*\u2022]\s*/, '');
      const m = bare.match(/^(?:question|\u0633\u0624\u0627\u0644)\s*[:\uFF1A]\s*(.+)$/i);
      if (m) return m[1].trim();
      if (/[?\u061F]\s*$/.test(bare)) return bare;
    }
    return 'What is ' + ((n && n.term) || it.title || 'this') + '?';
  }
  function noteSearchText(it) {
    const n = noteShape(it);
    return [n.term, n.def, (n.keyPoints || []).join(' '), n.example, it.title, it.sub, it.body, topicOf(it)]
      .join(' ').toLowerCase();
  }

  // Notes live in topics so related ones sit together. The filter on the list
  // and the Previous/Next walk both use this order.
  const NOTE_TOPICS = [
    { name: 'English', re: /english|إنجليزي/i },
    { name: 'Networking', re: /\bOSI\b|\bARP\b|\bDNS\b|\bDHCP\b|\bTCP\b|\bUDP\b|\bOSPF\b|subnet|layer\s*\d|طبقة/i },
    { name: 'Security', re: /SEC504|SIEM|phish|\bIOC\b|event id|\bMFA\b|\bCIA\b|false positive|malware|brute|4625|4740/i }
  ];

  // Every topic gets a filter chip, whether or not it holds a note yet, so the
  // filter is never narrower than the list.
  const NOTE_ORDER = ['Security', 'Networking', 'English', 'General'];

  function topicOf(it) {
    const n = noteShape(it);
    const hay = [n.term, n.def, (n.keyPoints || []).join(' ')].join(' ');
    for (let i = 0; i < NOTE_TOPICS.length; i++) {
      if (NOTE_TOPICS[i].re.test(hay)) return NOTE_TOPICS[i].name;
    }
    return 'General';
  }

  const topicClass = name => 'topic-' + String(name || 'General').toLowerCase();
  /* one honest state per note: Weak (forgotten often / ease collapsed) wins
     over Due, Mastered needs a long interval, anything still settling and
     not yet due is Learning rather than pretending it is mastered. */
  function noteState(it) {
    const sr = srOf(it);
    if (sr.lapses >= 2 || (sr.reviews >= 2 && sr.ease <= 2.0)) return { key: 'weak', label: 'Weak' };
    if (sr.interval >= 30 || (sr.reps >= 4 && sr.interval >= 14)) return { key: 'mastered', label: 'Mastered' };
    if (srDue(it)) return { key: 'due', label: 'Due' };
    return { key: 'learning', label: 'Learning' };
  }
  const noteBadge = it => {
    const st = noteState(it);
    return `<span class="note-badge is-${st.key}">${st.label}</span>`;
  };

  function noteGroups(list) {
    const map = {};
    (list || dailyNotes()).forEach(it => {
      const tp = topicOf(it);
      (map[tp] = map[tp] || []).push(it);
    });
    return NOTE_ORDER.filter(n => map[n]).map(n => ({ name: n, items: map[n] }));
  }

  function noteSeq() {
    const f = S.noteFilter || 'all';
    const groups = noteGroups();
    const picked = f === 'all' ? groups : groups.filter(g => g.name === f);
    return picked.reduce((acc, g) => acc.concat(g.items), []);
  }

  const hasArabic = t => /[\u0600-\u06FF]/.test(String(t || ''));

  // Notes the app wrote in Arabic before the English-only rule. The English
  // body is authored here, term for term, and fills in once on load.
  const NOTE_EN = {
  "2026-12-08-soc-layer2": {
    "term": "OSI Layer 2",
    "def": "The Data Link layer.",
    "points": [
      "Works with the MAC address.",
      "The switch operates at this layer.",
      "Two devices on the same network share it."
    ],
    "example": ""
  },
  "2026-12-07-soc-dhcp": {
    "term": "DHCP",
    "def": "Hands out IP addresses to devices when they join the network.",
    "points": [
      "The four steps are called DORA: Discover, Offer, Request, Ack.",
      "A device asks for an address before it can use the network."
    ],
    "example": ""
  },
  "2026-12-07-soc-4740": {
    "term": "Event ID 4740",
    "def": "An account locked after too many failed sign-ins.",
    "points": [
      "It follows a run of Event ID 4625 failures.",
      "A lockout can be the attack or the protection, depending on the source."
    ],
    "example": ""
  },
  "2026-12-07-soc-ioc": {
    "term": "IOC",
    "def": "An artifact or sign that an intrusion actually happened.",
    "points": [
      "A connection to a strange domain, or a file that changed on its own.",
      "An indicator is evidence to investigate, not proof by itself."
    ],
    "example": ""
  },
  "2026-12-06-soc-false-positive": {
    "term": "False positive",
    "def": "An alert that fires without a real attack, so it costs the analyst time.",
    "points": [
      "A real attack that fires an alert is a true positive.",
      "Tune the rule that fired instead of ignoring the alert."
    ],
    "example": ""
  },
  "2026-12-06-osi-l4": {
    "term": "Layer 4: Transport",
    "def": "The transport layer carries data between hosts.",
    "points": [
      "TCP is reliable and ordered, but slower.",
      "UDP is fast with no guarantee."
    ],
    "example": ""
  },
  "2026-12-06-osi-arp": {
    "term": "ARP",
    "def": "Layer 2.",
    "points": [
      "It asks who holds an IP address, and the owner answers with its MAC address.",
      "A forged reply that steals the address is ARP spoofing."
    ],
    "example": ""
  },
  "2026-12-05-siem-alert": {
    "term": "SIEM alert",
    "def": "A rule in the SIEM fired.",
    "points": [
      "Rule: repeated failed sign-ins followed by a success.",
      "15 failures on one account, then a successful sign-in from the same host."
    ],
    "example": ""
  },
  "2026-12-05-4625": {
    "term": "Windows Event ID 4625",
    "def": "A failed sign-in attempt.",
    "points": [
      "Twenty of them in a minute from one host is a brute-force pattern.",
      "Check the source host and the account before locking anything."
    ],
    "example": ""
  },
  "2026-12-05-phishing": {
    "term": "Phishing",
    "def": "A message that gets you to tap a link or type a password on a fake site.",
    "points": [
      "Signs: urgency, a strange sender name, a link that differs from the company's.",
      "Open the site yourself instead of using the link."
    ],
    "example": ""
  },
  "2026-12-04-dns": {
    "term": "DNS",
    "def": "Turns a site name into an IP address, like a phone book for the internet.",
    "points": [
      "If DNS is down, the connection works but sites do not open.",
      "A ping to an IP that answers while sites fail points at DNS."
    ],
    "example": ""
  },
  "2026-12-04-mfa": {
    "term": "MFA",
    "def": "A second step of verification blocks sign-in even when the password is stolen.",
    "points": [
      "The second step is usually a code from an app.",
      "An app code is safer than an SMS code, because SMS can be intercepted."
    ],
    "example": ""
  },
  "2026-12-04-eventid": {
    "term": "Event ID 4740",
    "def": "An account locked after too many failed sign-ins.",
    "points": [
      "The first question is which host the failures came from."
    ],
    "example": ""
  },
  "dl1": {
    "term": "CIA Triad",
    "def": "The three pillars of security.",
    "points": [
      "Confidentiality: only authorised people see the data.",
      "Integrity: data is not changed without permission.",
      "Availability: the data and the systems are there when they are needed."
    ],
    "example": ""
  },
  "dl2": {
    "term": "Event ID 4625",
    "def": "A failed Windows sign-in.",
    "points": [
      "40 failures in two minutes on one account is password guessing.",
      "The source IP shows where the attempts come from."
    ],
    "example": ""
  },
  "dl3": {
    "term": "DHCP",
    "def": "How a device gets its IP.",
    "points": [
      "A device joins the network with no address and asks for one.",
      "The DHCP server answers with an IP, the subnet mask, the gateway and DNS."
    ],
    "example": ""
  }
};

  function migrateNotesEn() {
    const list = (store.items && store.items.daily) || [];
    let changed = false;
    list.forEach(it => {
      if (it && !it.en && NOTE_EN[it.id]) { it.en = NOTE_EN[it.id]; changed = true; }
    });
    if (changed) save();
    return changed;
  }

  function noteShape(it) {
    const stored = it && it.en && typeof it.en === 'object' ? it.en : null;
    const paras = dailyParagraphs(it);
    const exampleFromBody = () => {
      let found = '';
      paras.forEach(p => {
        const bare = p.replace(/^[-*•]\s*/, '');
        if (!found && /^(example|e\.g\.|for example)\b[:：]?/i.test(bare)) {
          found = bare.replace(/^(example|e\.g\.|for example)\b[:：]?\s*/i, '');
        }
      });
      return found;
    };
    const cleanPoints = list => list.filter(p => !/[?\u061F]\s*$/.test(p) && !/^(question|سؤال)\b[:：]?/i.test(p));

    if (stored) {
      return {
        date: it.time || stamp(createdOf(it)),
        term: String(stored.term || it.title || ''),
        def: String(stored.def || ''),
        keyPoints: cleanPoints((stored.points || []).map(String)),
        example: String(stored.example || ''),
        needsEn: false
      };
    }
    // Notes are English only. Anything without an English body says so instead
    // of showing Arabic, which the app never displays.
    return {
      date: it.time || stamp(createdOf(it)),
      term: String(it.title || ''),
      def: '',
      keyPoints: [],
      example: '',
      needsEn: true
    };
  }

  function hostOf(link) {
    try { return new URL(link).hostname.replace(/^www\./, ''); } catch (e) { return 'open link'; }
  }
  function safeLink(raw) {
    const s = String(raw || '').trim();
    return /^https?:\/\//i.test(s) ? s : '';
  }

  /* ── ui state ──────────────────────────────────────────── */
  const ROUTES = ['tasks', 'apps', 'courses', 'drafts', 'daily', 'profile', 'settings', 'calendar', 'course', 'task', 'achievements', 'history', 'review', 'missed'];
  const HELLO = ['Small steps', "Let's begin", 'One thing', 'Steady on', 'Begin here', 'Here we go'];
  const YT_API = 'https://wia-yt.yousefmuhammad217.workers.dev';
  const REAL_TABS = ['tasks', 'apps', 'courses', 'drafts', 'daily'];
  const S = {
    date: TODAY,
    tab: 'tasks',
    lastTab: 'tasks',
    openMenu: null,
    openSubs: null,
    sheet: null,
    viewer: null,
    est: 25,
    appFilter: 'all',
    appTrack: '',
    prep: null,
    draftCat: 'all',
    draftQ: '',
    dailyQ: '',
    quiz: null,
    draftArchived: false,
    courseFilter: 'all',
    focusOpen: false,
    focusDone: false,
    focusInfo: null,
    calMonth: '',
    openCourse: null,
    courseLoad: null,
    courseErr: null,
    courseId: null,
    searchOpen: false,
    searchQ: '',
    startPicker: false,
    doneOpen: false,
    profileDay: '',
    distractOpen: false,
    distractReason: '',
    weeklyOpen: false,
    pvPlanOpen: false, pvReply: '', pvWhy: false, pvLineIx: 0,
    appMethod: '', appFilterOpen: false, draftFilterOpen: false,
    draftSort: 'pinned', courseAddOpen: false, setJumpOpen: false,
    dailyState: '', rescue: false
  };
  let prefs = loadPrefs();
  let running = null;
  let lastCardMin = -1;   /* the minute the card last wrote, so it moves once a minute */
  let breakRun = null;
  let ticker = 0;
  let notifOpen = false;
  let freezeOpen = false;
  let duckTapIdx = 0;
  let duckBoopTimer = 0;

  /* ── copy ──────────────────────────────────────────────── */
  /* ── the two lines under Today's focus ──
     They read the actual day and say something true about it: minutes against
     the goal, ahead or behind for the hour, a session running or paused, tasks
     open against done, the streak, and the hour. Every number a line prints is
     one the app measured; a line whose figure is missing is dropped rather than
     printed as a zero. Within one state the pair moves every twelve minutes and
     never shows the same pair twice running, reload included. */
  const TAG_KEY = 'wia.v3.tagpair';
  function tagPick(list, key) {
    const pairs = (list || []).filter(x => x && x[0] && x[1]);
    if (!pairs.length) return null;
    let memo = {};
    try { memo = JSON.parse(localStorage.getItem(TAG_KEY) || '{}') || {}; } catch (e) { memo = {}; }
    const bucket = Math.floor(Date.now() / (12 * 60000));
    const seed = Math.abs(bucket * 31 + key.length * 17 + (key.charCodeAt(0) || 0)) % pairs.length;
    let pair = pairs[seed];
    if (pairs.length > 1 && memo.last && memo.last[0] === pair[0]) pair = pairs[(seed + 1) % pairs.length];
    if (!memo.last || memo.last[0] !== pair[0]) {
      try { localStorage.setItem(TAG_KEY, JSON.stringify({ last: pair, at: Date.now() })); } catch (e) {}
    }
    return pair;
  }
  function statusFor(dateStr) {
    const tasks = tasksOn(dateStr);
    const min = minutesOn(dateStr);
    const g = goal();
    if (dateStr > TODAY) {
      if (tasks.length) return tagPick([
        ['Tomorrow has a plan.', 'Nothing due yet.'],
        ['Already set.', 'Nothing due today.'],
        ['Planned ahead.', 'Tomorrow can wait.'],
        ['Tomorrow is set.', 'Nothing due today.']
      ], 'planned');
      return ['Still blank.', 'Plan a small step.'];
    }
    if (dateStr < TODAY) {
      if (!min && !tasks.length) return ['A quiet day.', 'Leave it there.'];
      if (min >= g) return ['Goal met.', 'Take the win.'];
      if (min > 0) return ['A day in review.', 'Whatever it held.'];
      return ['A quiet day.', 'Leave it there.'];
    }
    const doneN = tasks.filter(t => t && t.done).length;
    const openN = Math.max(0, tasks.length - doneN);
    const sess = sessionsOn(dateStr).length;
    const st = streak();
    const now = new Date();
    const h = now.getHours();
    const sinceStart = Math.max(0, (h + now.getMinutes() / 60) - dayStartHour());
    const expected = Math.round(g * Math.min(1, sinceStart / 16));
    const ownRun = !!running;
    const paused = ownRun ? !!running.paused : !!(store.live && store.live.paused);
    const going = ownRun ? !running.paused : !!(store.live && !store.live.paused);
    let picked = null;

    if (min >= g) picked = tagPick([
      ['Goal cleared.', 'Rest is earned.'],
      ['Day\'s work done.', 'The rest is bonus.'],
      ['You got there.', 'Now let it sit.'],
      ['Nothing missing.', 'The evening\'s yours.']
    ], 'goal');

    if (!picked && paused) picked = tagPick([
      ['Paused, not out.', 'Thread\'s still there.'],
      ['Held, not gone.', 'Back when ready.'],
      ['A breath, then back.', 'It\'s still yours.'],
      ['Paused where you left it.', 'Nothing lost.']
    ], 'paused');

    if (!picked && tasks.length && openN === 0) picked = tagPick([
      ['List is clear.', 'The evening\'s yours.'],
      ['All done.', 'Nothing left to carry.'],
      ['Every box ticked.', 'Put it down now.'],
      ['Nothing open.', 'Close the laptop.']
    ], 'alldone');

    if (!picked && going) picked = tagPick([
      ['Clock\'s going.', 'Stay in it.'],
      ['In the block.', 'Nothing else now.'],
      ['Deep in it.', 'Don\'t look up.'],
      ['Settled in.', 'Let it run.']
    ], 'running');

    if (!picked && h < 6) picked = tagPick([
      ['Small hours.', 'Sleep counts too.'],
      ['Late and still here.', 'Then bed, properly.'],
      ['The quiet hours.', 'Bed is a task too.'],
      ['Still going.', 'Rest is part of it.']
    ], 'smallhours');

    if (!picked && !tasks.length) picked = tagPick([
      ['Nothing planned.', 'Say what comes next.'],
      ['Empty list.', 'Pick the smallest.'],
      ['A blank day.', 'Start with what you have.'],
      ['Nothing set down.', 'Choose the lightest thing.']
    ], 'noplan');

    if (!picked && !min && !sess && tasks.length) picked = tagPick([
      ['Nothing done yet.', 'The first row is waiting.'],
      ['Day just opened.', 'Take the first row.'],
      ['All still ahead.', 'Start with the top one.'],
      ['Nothing started.', 'First row, then the next.']
    ], 'start');

    if (!picked && min < expected * 0.7) picked = tagPick([
      ['Behind the hour.', 'A short block fixes it.'],
      ['Behind, not out.', 'A little now counts.'],
      ['The hour\'s ahead.', 'Catch it gently.'],
      ['Slipping behind.', 'Turn something over.']
    ], 'behind');

    if (!picked && min > expected * 1.2) picked = tagPick([
      ['Ahead of the hour.', 'Hold the line.'],
      ['Ahead of pace.', 'Keep the thread.'],
      ['Well past pace.', 'Don\'t spend it.'],
      ['Out in front.', 'Steady does it.']
    ], 'ahead');

    if (!picked && st >= 3) picked = tagPick([
      ['Days in a row.', 'Don\'t break it.'],
      ['A run going.', 'That\'s a habit.'],
      ['Still unbroken.', 'Keep the chain.'],
      ['The chain holds.', 'Don\'t drop it.']
    ], 'streak');

    if (!picked && !min && !sess) picked = tagPick([
      ['Nothing logged.', 'Start where you are.'],
      ['Day\'s open.', 'Begin where you are.'],
      ['Fresh start.', 'Small steps count.'],
      ['A clean slate.', 'Pick it up here.']
    ], 'fresh');

    if (!picked) picked = tagPick([
      ['On the hour.', 'Steady as it goes.'],
      ['Right on pace.', 'Same again.'],
      ['Holding pace.', 'Nothing to chase.'],
      ['Keeping up.', 'Nothing to fix.']
    ], 'ontrack');

    return picked || ['The day is open.', 'Begin where you are.'];
  }

  /* EN-START — display-only English for records that hold Arabic text.
     The stored string is never changed; only what the screen shows. */
  const ARX = /[\u0600-\u06FF]/;
  const ARD = v => String(v).replace(/[\u0660-\u0669]/g, c => String.fromCharCode(0x30 + c.charCodeAt(0) - 0x0660));
  const DAY_AR = { 'السبت': 'Sat', 'الأحد': 'Sun', 'الاثنين': 'Mon', 'الثلاثاء': 'Tue', 'الأربعاء': 'Wed', 'الخميس': 'Thu', 'الجمعة': 'Fri' };
  const EN_RULES = [
    [/الترقيم هو رقم الصفحة المطبوع داخل الكتاب، وليس عدّاد PDF\./g, 'Page numbers are the printed numbers inside the book, not the PDF counter.'],
    [/البداية المصححة بناءً على كلامك هي/g, 'The corrected start, per what you said, is'],
    [/والصفحات 124–173 غير مطلوبة في هذه الخطة\./g, 'and pages 124-173 are not part of this plan.'],
    [/حصة القراءة الحالية جزء/g, 'This reading slot is part'],
    [/اقرأ الصفحات ([\d]+) إلى ([\d]+) شاملًا\./g, 'Read pages $1 to $2 inclusive.'],
    [/في النسخة المرسلة تقابل صفحات PDF ([\d]+) إلى ([\d]+)\./g, 'In the copy you sent that is PDF pages $1 to $2.'],
    [/٣٠ دقيقة ملاحظات وتطبيق على موضوع اليوم/g, '30 min of notes and practice on today\'s topic'],
    [/دقيقة ملاحظات وتطبيق على موضوع اليوم/g, 'min of notes and practice on today\'s topic'],
    [/مراجعة الأسبوع/g, 'Weekly review'],
    [/المهام اللي فاتت/g, 'the tasks I missed'],
    [/كتاب مصطفى يحيى/g, 'Mostafa Yahya book'],
    [/نهاية محتوى الكتاب/g, 'end of the book'],
    [/الأجهزة والتحكم عن بعد والصلاحيات/g, 'devices, remote control and permissions'],
    [/استرجاع الباسورد والكلاود/g, 'password and cloud recovery'],
    [/سرقة الباسوردات والهاش/g, 'password and hash theft'],
    [/السيكيوريتي والهجمات/g, 'security and attacks'],
    [/أهم فيديوهات للـ SOC/g, 'key videos for the SOC'],
    [/حماية السويتش/g, 'switch security'],
    [/أول قضية LetsDefend/g, 'first LetsDefend case'],
    [/طبق اللاب/g, 'do the lab'],
    [/لاب شامل/g, 'full lab'],
    [/لابين/g, 'two labs'],
    [/وأول/g, 'and first '],
    [/ويندوز سيرفر/g, 'Windows Server'],
    [/إعداد Active Directory الأولي/g, 'initial Active Directory setup'],
    [/على VM/g, 'on a VM'],
    [/كورس شبكات الجديد من الصفر للاحتراف ٢٠٢٥/g, 'new networking course from zero to pro 2025'],
    [/الكورس الجديد/g, ''],
    [/مينوكسيديل حلو/g, 'Nice minoxidil'],
    [/فيديوهين/g, 'two videos'],
    [/فيديو/g, 'video'],
    [/كتاب/g, 'Book'],
    [/درس/g, 'lesson'],
    [/اختياري/g, 'optional'],
    [/لاب/g, 'lab'],
    [/صفحة/g, 'pages'],
    [/\bص\s/g, 'pp. '],
    [/اليوم/g, 'Day'],
    [/يوم/g, 'Day'],
    [/ إلى /g, ' to '],
    [/ لـ /g, ' to '],
    [/ و /g, ' and '],
    [/،/g, ','],
    [/1 pages/g, '1 page'],
    [/[“”]/g, '"']
  ];
  function enLine(x) {
    let v = ARD(String(x == null ? '' : x));
    if (!ARX.test(v)) return v;
    for (const [re, to] of EN_RULES) v = v.replace(re, to);
    for (const k in DAY_AR) v = v.split(k).join(DAY_AR[k]);
    v = v.replace(/[\u0600-\u06FF\u064B-\u0652]+/g, ' ');
    v = v.replace(/\(\s*\)/g, '').replace(/\s+([,.;:])/g, '$1').replace(/,\s*,/g, ',').replace(/\s{2,}/g, ' ').replace(/^[\s,;:]+|[\s,;:]+$/g, '').trim();
    return v;
  }
  const TITLE_EN = {
    "English يوم 7 | Home phrases + weekly review": "English Day 7 | Home phrases + weekly review",
    "كتاب مصطفى يحيى: ص 219–233 (15 صفحة)": "Mostafa Yahya book: pp. 219-233 (15 pages)",
    "SEC504 كتاب ٢: درس 2.3.3 و 2.3.4 (Nmap) + طبق اللاب": "SEC504 Book 2: lesson 2.3.3 and 2.3.4 (Nmap) + do the lab",
    "كتاب مصطفى يحيى: ص 234–248 (15 صفحة)": "Mostafa Yahya book: pp. 234-248 (15 pages)",
    "SEC504 كتاب ٣: 3.1 و 3.2 و 3.3.1 (سرقة الباسوردات والهاش)": "SEC504 Book 3: 3.1, 3.2 and 3.3.1 (password and hash theft)",
    "Windows Server: فيديو ١ و ٢": "Windows Server: video 1 and 2",
    "Windows Server فيديو ١ و ٢ (Windows Server على VM + إعداد Active Directory الأولي)": "Windows Server video 1 and 2 (Windows Server on a VM + first Active Directory setup)",
    "CCNA: فيديو ٢٠ و ٢١ (السيكيوريتي والهجمات، أهم فيديوهات للـ SOC)": "CCNA: video 20 and 21 (security and attacks, the most important videos for the SOC)",
    "كتاب مصطفى يحيى: ص 249–263 (15 صفحة)": "Mostafa Yahya book: pp. 249-263 (15 pages)",
    "مراجعة الأسبوع + Windows Server فيديو ١ لـ ٣ (ويندوز سيرفر على VM وأول Active Directory)": "Week review + Windows Server video 1 to 3 (Windows Server on a VM and first Active Directory)",
    "CCNA: فيديو ٢٢ و ٢٣ (SSH و Syslog)": "CCNA: video 22 and 23 (SSH and Syslog)",
    "كتاب مصطفى يحيى: ص 264–278 (15 صفحة)": "Mostafa Yahya book: pp. 264-278 (15 pages)",
    "SEC504: 3.3.2 و 3.4 و 3.5 (استرجاع الباسورد والكلاود و NetCat)": "SEC504: 3.3.2, 3.4 and 3.5 (password recovery, the cloud and NetCat)",
    "CCNA: فيديو ٢٤ و ٢٥ (لاب DHCP/NAT و IPv6، و ٢٦-٢٨ اختياري) + أول قضية LetsDefend": "CCNA: video 24 and 25 (DHCP/NAT and IPv6 lab, and 26-28 optional) + first LetsDefend case",
    "كتاب مصطفى يحيى: ص 279–279 (1 صفحة) | نهاية محتوى الكتاب": "Mostafa Yahya book: pp. 279-279 (1 page) | end of the book's content",
    "SEC504 كتاب ٤: 4.1.1 لـ 4.1.3 (Metasploit + لابين)": "SEC504 Book 4: 4.1.1 to 4.1.3 (Metasploit + two labs)",
    "SEC504: 4.2.1 لـ 4.4 (Drive-By و BeEF و SRUM و Command Injection)": "SEC504: 4.2.1 to 4.4 (Drive-By, BeEF, SRUM and Command Injection)",
    "SEC504: 4.5.1 و 4.5.2 (XSS + لاب)": "SEC504: 4.5.1 and 4.5.2 (XSS + lab)",
    "مراجعة الأسبوع + Windows Server فيديو ٤ لـ ٦ (الأجهزة والتحكم عن بعد والصلاحيات)": "Week review + Windows Server video 4 to 6 (hardware, remote control and permissions)",
    "10/12 الخميس | Networks | اليوم 01": "10/12 Thursday | Networks | Day 01",
    "11/12 الجمعة | Networks | اليوم 02": "11/12 Friday | Networks | Day 02",
    "12/12 السبت | Networks | اليوم 03": "12/12 Saturday | Networks | Day 03",
    "13/12 الأحد | Networks | اليوم 04": "13/12 Sunday | Networks | Day 04",
    "14/12 الاثنين | Networks | اليوم 05": "14/12 Monday | Networks | Day 05",
    "15/12 الثلاثاء | Networks | اليوم 06": "15/12 Tuesday | Networks | Day 06",
    "16/12 الأربعاء | Networks | اليوم 07": "16/12 Wednesday | Networks | Day 07",
    "17/12 الخميس | Networks | اليوم 08": "17/12 Thursday | Networks | Day 08",
    "18/12 الجمعة | Networks | اليوم 09": "18/12 Friday | Networks | Day 09",
    "19/12 السبت | Networks | اليوم 10": "19/12 Saturday | Networks | Day 10",
    "20/12 الأحد | Networks | اليوم 11": "20/12 Sunday | Networks | Day 11",
    "21/12 الاثنين | Networks | اليوم 12": "21/12 Monday | Networks | Day 12",
    "22/12 الثلاثاء | Networks | اليوم 13": "22/12 Tuesday | Networks | Day 13",
    "23/12 الأربعاء | Networks | اليوم 14": "23/12 Wednesday | Networks | Day 14",
    "24/12 الخميس | Networks | اليوم 15": "24/12 Thursday | Networks | Day 15",
    "25/12 الجمعة | Networks | اليوم 16": "25/12 Friday | Networks | Day 16",
    "26/12 السبت | Networks | اليوم 17": "26/12 Saturday | Networks | Day 17",
    "27/12 الأحد | Networks | اليوم 18": "27/12 Sunday | Networks | Day 18",
    "28/12 الاثنين | Networks | اليوم 19": "28/12 Monday | Networks | Day 19",
    "29/12 الثلاثاء | Networks | اليوم 20": "29/12 Tuesday | Networks | Day 20",
    "30/12 الأربعاء | Networks | اليوم 21": "30/12 Wednesday | Networks | Day 21",
    "31/12 الخميس | Networks | اليوم 22": "31/12 Thursday | Networks | Day 22",
    "01/01 الجمعة | Networks | اليوم 23": "01/01 Friday | Networks | Day 23",
    "01. Computer Networks- Lecture 1- Introduction | 0:00 إلى 1:15:00": "01. Computer Networks- Lecture 1- Introduction | 0:00 to 1:15:00",
    "01. Computer Networks- Lecture 1- Introduction | 1:15:00 إلى 1:17:11": "01. Computer Networks- Lecture 1- Introduction | 1:15:00 to 1:17:11",
    "03. Computer Networks- Lecture 3- Network Core and Edge | 59:26 إلى 1:39:59": "03. Computer Networks- Lecture 3- Network Core and Edge | 59:26 to 1:39:59",
    "٣٠ دقيقة ملاحظات وتطبيق على موضوع اليوم": "30 minutes of notes and practice on today's topic",
    "02. Computer Networks- Lecture 2- Internet History | 0:00 إلى 13:23": "02. Computer Networks- Lecture 2- Internet History | 0:00 to 13:23",
    "04. Networks Lecture 4 Delays And Performance | 0:00 إلى 20:55": "04. Networks Lecture 4 Delays And Performance | 0:00 to 20:55",
    "03. Computer Networks- Lecture 3- Network Core and Edge | 0:00 إلى 59:26": "03. Computer Networks- Lecture 3- Network Core and Edge | 0:00 to 59:26",
    "05. Networks Lecture 5 Protocol Stack and Security | 0:00 إلى 13:32": "05. Networks Lecture 5 Protocol Stack and Security | 0:00 to 13:32",
    "كتاب مصطفى يحيى: ص 204–218 (15 صفحة)": "Mostafa Yahya book: pp. 204-218 (15 pages)",
    "CCNA: فيديو ١٨ و ١٩ (حماية السويتش + لاب شامل)": "CCNA: video 18 and 19 (switch protection + full lab)",
    "مراجعة الأسبوع | المهام اللي فاتت": "Week review | the tasks I missed"
  };
  /* task titles on screen: an English rendering when one exists, never the Arabic,
     never a single collapsed word. The stored title itself is never touched. */
  function labelFallback(t) {
    const tag = (t.tag && t.tag !== 'General') ? t.tag : null;
    return (tag ? tag + ' task' : 'Task') + ' \u00b7 ' + shortDate(t.date || TODAY);
  }
  // A row already shows its own date, so a leading "10/12 Thursday |" is noise,
  // and a page range that says 279-279 is a typo. Both are fixed at render, so
  // the Arabic he wrote stays exactly as stored.
  const TITLE_FIX = {
    "Windows Server فيديو ١ و ٢ (Windows Server على VM + إعداد Active Directory الأولي)": "Windows Server: videos 1-2 (VM setup + first Active Directory)"
  };
  function fixTitle(s) {
    return String(s == null ? '' : s)
      .replace(/^\s*\d{1,2}\/\d{1,2}\s+[^\s|]+\s*\|\s*/, '')
      .replace(/\bpp?\.\s*(\d+)\s*-\s*\1\s*\(\s*1\s*pages?\s*\)/i, 'p. $1 (last page)')
      .replace(/\s*\|\s*end of the book'?s content\s*$/i, '');
  }
  function tTitle(t) {
    if (!t) return '';
    const raw = String(t.title == null ? '' : t.title);
    if (t.titleEn) return fixTitle(t.titleEn);
    if (TITLE_FIX[raw]) return fixTitle(TITLE_FIX[raw]);
    if (TITLE_EN[raw]) return fixTitle(TITLE_EN[raw]);
    if (ARX.test(raw)) return fixTitle(labelFallback(t));
    return fixTitle(raw);
  }
  function en(x) {
    const raw = String(x == null ? '' : x);
    if (TITLE_EN[raw]) return TITLE_EN[raw];
    if (!ARX.test(raw)) return raw;
    if (raw.indexOf('\n') < 0) return enLine(raw) || 'Task';
    const kept = raw.split('\n').map(l => (ARX.test(l) ? enLine(l) : l.trim())).filter(l => l && l.length);
    return kept.join('\n') || 'Arabic note kept on your device.';
  }
  /* EN-END */

  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  /* only http(s)/mailto links may reach an href; javascript:/data: etc. are dropped */
  const safeUrl = u => { const t = String(u == null ? '' : u).trim(); return /^(https?:|mailto:)/i.test(t) ? t : ''; };
  const reduceMotion = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } };

  /*PHYSICS-START pure helpers: no DOM, extracted verbatim by the logic harness*/
  /* iOS-style rubber band: 1:1 up to the soft limit, then diminishing
     resistance towards soft+maxExtra, never a hard wall. */
  function rubberBand(x, soft, maxExtra) {
    const ax = Math.abs(x);
    if (ax <= soft) return x;
    return Math.sign(x) * (soft + maxExtra * (1 - Math.exp(-(ax - soft) / maxExtra)));
  }
  /* velocity in px/ms from the recent tail of a pointer sample trail */
  function trailVelocity(samples, now) {
    const tail = (samples || []).filter(q => q && now - q.t <= 110);
    if (tail.length < 2) return { vx: 0, vy: 0 };
    const a = tail[0], b = tail[tail.length - 1], dt = Math.max(1, b.t - a.t);
    return { vx: (b.x - a.x) / dt, vy: (b.y - a.y) / dt };
  }
  /* a task swipe commits on distance, or on a shorter flick: the projected
     landing spot (where momentum would carry it) decides, like a native list */
  function swipeDecision(dx, vx) {
    const projected = dx + vx * 180;
    if (dx > 72 || (dx > 26 && vx > 0.45) || (dx > 18 && projected > 118)) return 'done';
    if (dx < -72 || (dx < -26 && vx < -0.45) || (dx < -18 && projected < -118)) return 'later';
    return null;
  }
  /* a sheet closes on distance, or on a downward flick from part-way */
  function sheetShouldClose(dy, vy) {
    return dy > 110 || (dy > 36 && vy > 0.55) || (dy > 24 && dy + vy * 180 > 175);
  }
  /* snap-back takes longer when the finger was barely moving, shorter after
     a flick that just missed: it should feel caught, not replayed */
  function snapDuration(v) {
    return Math.round(Math.max(140, Math.min(320, 300 - Math.abs(v) * 220)));
  }
  const TAB_PARENT = { calendar: 'tasks', task: 'tasks', missed: 'tasks', course: 'courses', profile: 'daily', settings: 'daily', achievements: 'daily', history: 'daily', review: 'daily' };
  function tabDirection(from, to, order) {
    const idx = t => order.indexOf(TAB_PARENT[t] || t);
    const a = idx(from), b = idx(to);
    if (a < 0 || b < 0 || a === b) return 0;
    return b > a ? 1 : -1;
  }
  /* per-tab scroll memory: window Y plus any inner scrollers, by tab name */
  function createScrollMemory() {
    const mem = {};
    return {
      save(tab, y, inner) {
        if (!tab) return;
        const prev = mem[tab] || { y: 0, inner: {} };
        mem[tab] = { y: Math.max(0, Math.round(y || 0)), inner: inner || prev.inner || {} };
      },
      get(tab) { return mem[tab] || { y: 0, inner: {} }; },
      has(tab) { return Object.prototype.hasOwnProperty.call(mem, tab); }
    };
  }
  /*PHYSICS-END*/
  const tabMemory = createScrollMemory();
  try { window.__wiaPhysics = { rubberBand, trailVelocity, swipeDecision, sheetShouldClose, snapDuration, tabDirection, createScrollMemory }; } catch (e) {}

  /* graded haptics: the native plugin where the shell provides it
     (selection tick / impact weight / success notification), a short
     navigator.vibrate pattern everywhere else. The Settings switch and
     Reduce motion both silence it. */
  function haptic(kind) {
    try {
      if (prefs && prefs.haptics === false) return;
      if (prefersReduce()) return;
      const H = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Haptics;
      if (H) {
        const done = r => { if (r && r.catch) r.catch(() => {}); };
        if (kind === 'selection' && window.Capacitor.getPlatform && window.Capacitor.getPlatform() === 'android' && H.impact) { done(H.impact({ style: 'LIGHT' })); return; }
        if (kind === 'selection' && H.selectionChanged) {
          if (H.selectionStart) done(H.selectionStart());
          done(H.selectionChanged());
          if (H.selectionEnd) done(H.selectionEnd());
          return;
        }
        if (kind === 'success' && H.notification) { done(H.notification({ type: 'SUCCESS' })); return; }
        if ((kind === 'warning' || kind === 'error') && H.notification) { done(H.notification({ type: kind.toUpperCase() })); return; }
        if (H.impact) { done(H.impact({ style: kind === 'heavy' ? 'HEAVY' : kind === 'medium' ? 'MEDIUM' : 'LIGHT' })); return; }
      }
      if (navigator.vibrate) {
        navigator.vibrate(kind === 'success' ? [18, 40, 24]
          : kind === 'warning' ? [30, 40, 30]
          : kind === 'error' ? [40, 40, 40]
          : kind === 'heavy' ? 30 : kind === 'medium' ? 18 : kind === 'light' ? 10 : 8);
      }
    } catch (e) {}
  }
  /* the old buzz() call sites keep working, graded by what they asked for:
     a pattern means something finished, a short tap is a light impact */
  const buzz = ms => {
    if (Array.isArray(ms)) haptic('success');
    else haptic(ms > 40 ? 'heavy' : ms > 18 ? 'medium' : 'light');
  };
  /* page change as a view transition where the browser supports it */
  function navRender() {
    /* instant tab switch like a native app; the view-transition snapshot
       made the whole screen shake on the phone */
    render();
  }
  /* sliding active pill behind the tab bar: one element that springs
     between tabs instead of each tab painting its own background.
     Positioned from the active tab's own box, so it tracks rotation,
     resize and the desktop top-bar variant without special cases. */
  let tabPillEl = null;
  let tabPillPlaced = false;
  function moveTabPill(animate) {
    const bar = document.querySelector('.tabbar');
    if (!bar) return;
    if (!tabPillEl) {
      tabPillEl = document.createElement('span');
      tabPillEl.className = 'tab-pill';
      tabPillEl.setAttribute('aria-hidden', 'true');
      bar.prepend(tabPillEl);
      window.addEventListener('resize', () => moveTabPill(false));
    }
    const on = bar.querySelector('.tab.on');
    if (!on || !on.offsetWidth) { bar.classList.remove('pill-ready'); return; }
    const place = () => {
      tabPillEl.style.width = on.offsetWidth + 'px';
      tabPillEl.style.transform = 'translateX(' + on.offsetLeft + 'px)';
    };
    if (!animate || !tabPillPlaced || prefersReduce()) {
      /* first paint / resize / reduced motion: land exactly, no travel */
      tabPillEl.style.transition = 'none';
      place();
      void tabPillEl.offsetWidth;
      tabPillEl.style.transition = '';
    } else {
      place();
    }
    tabPillPlaced = true;
    bar.classList.add('pill-ready');
  }
  /* content answers a tab switch with a whisper, not a reload: a short
     crossfade and a few px in the direction of travel. The DOM cache
     and per-tab scroll restore in renderBody are untouched. */
  let navSoftTimer = 0;
  function softNavContent(prevTab, nextTab) {
    if (!prevTab || prevTab === nextTab || prefersReduce()) return;
    if (!REAL_TABS.includes(prevTab) || !REAL_TABS.includes(nextTab)) return;
    const v = $('#view');
    if (!v) return;
    const dir = tabDirection(prevTab, nextTab, REAL_TABS);
    v.classList.remove('nav-soft-fwd', 'nav-soft-back');
    void v.offsetWidth;
    v.classList.add(dir < 0 ? 'nav-soft-back' : 'nav-soft-fwd');
    clearTimeout(navSoftTimer);
    navSoftTimer = setTimeout(() => v.classList.remove('nav-soft-fwd', 'nav-soft-back'), 260);
  }
  /* numbers climb to their value instead of appearing */
  function countUp(el, to) {
    if (!el) return;
    const from = parseInt(el.textContent, 10);
    if (reduceMotion() || !isFinite(from) || from === to || Math.abs(to - from) > 60) { el.textContent = to; return; }
    const t0 = performance.now(), dur = 450;
    const step = now => {
      const k = Math.min(1, (now - t0) / dur);
      el.textContent = Math.round(from + (to - from) * (1 - Math.pow(1 - k, 3)));
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  const icon = id => `<svg class="ic" aria-hidden="true"><use href="#i-${id}"/></svg>`;
  const iconFor = kind => ({ task: 'tasks', app: 'apps', course: 'courses', draft: 'drafts', daily: 'daily' }[kind] || 'tasks');

  /* ── ring ──────────────────────────────────────────────── */
  const RING_R = 52;
  const RING_C = 2 * Math.PI * RING_R;

  function ringMarkup() {
    return `<svg viewBox="0 0 120 120" aria-hidden="true">
      <circle class="ring-track" cx="60" cy="60" r="${RING_R}"/>
      <circle class="ring-fill" id="ringFill" cx="60" cy="60" r="${RING_R}"
        stroke-dasharray="${RING_C.toFixed(1)}" stroke-dashoffset="${RING_C.toFixed(1)}"/>
    </svg>`;
  }

  function paintRing(p) {
    const f = $('#ringFill');
    if (!f) return;
    const v = Math.max(0, Math.min(1, p));
    f.style.strokeDashoffset = (RING_C * (1 - v)).toFixed(1);
  }

  const clock = ms => {
    const t = Math.max(0, Math.ceil(ms / 1000));
    return pad(Math.floor(t / 60)) + ':' + pad(t % 60);
  };

  /* ── shared view bits ──────────────────────────────────── */
  function pageHead(title, sub, addKind, addLabel) {
    return `
    <header class="page-head">
      <div>
        <h1>${esc(title)}</h1>
        ${sub ? `<p class="head-sub">${esc(sub)}${real ? '' : ' · <span class="pv">preview data</span>'}</p>` : (real ? '' : '<p class="head-sub"><span class="pv">preview data</span></p>')}
      </div>
      ${addKind ? `<button class="add" data-add="${addKind}" aria-label="${esc(addLabel || 'Add')}">${icon('plus')}</button>` : ''}
    </header>`;
  }

  function emptyBlock(title, sub, actionLabel, addKind) {
    const ducky = ['task','course','draft','daily'].includes(addKind) || ['tasks','courses','drafts','daily'].includes(S.tab);
    return `<div class="empty${ducky ? ' empty-duck' : ''}">
      ${ducky ? '<img class="empty-duck-img" src="assets/duck/duck-tired-alpha.webp" alt="" aria-hidden="true">' : `<span class="empty-ico">${icon(addKind ? iconFor(addKind) : iconFor(S.tab === 'tasks' ? 'task' : S.tab))}</span>`}
      <p class="empty-title">${esc(title)}</p>
      <p class="empty-sub">${esc(sub)}</p>
      ${addKind ? `<button class="btn-soft" data-add="${addKind}">${esc(actionLabel)}</button>` : ''}
    </div>`;
  }

  function railChips(options, current, kind, scroll) {
    // More than four options cannot share one row at a readable size without
    // clipping a label, so the segmented track wraps them into a tidy grid.
    const grid = !scroll && options.length > 4;
    return `<div class="pills${scroll ? ' pills-scroll' : ''}${grid ? ' pills-grid' : ''}" role="tablist" aria-label="Filter">` + options.map(op => {
      const val = typeof op === 'string' ? op : op.value;
      const label = typeof op === 'string' ? op : op.label;
      const on = current === val;
      return `<button class="pill${on ? ' on' : ''}" data-${kind}="${esc(val)}" role="tab" aria-selected="${on}">${esc(label)}</button>`;
    }).join('') + `</div>`;
  }

  /* ── tasks ─────────────────────────────────────────────── */
  // One word for the weather where he is, so the line under the date says
  // something real. Cached for two hours, and silent if the answer never comes.
  let weatherWord = '';
  const WEATHER_KEY = 'wia.v3.weather';

  function weatherWordOf(code, temp, wind) {
    const c = Number(code), t = Number(temp), w = Number(wind);
    if (Number.isFinite(w) && w >= 35 && c <= 2) return 'Windy';
    if (c === 95 || c === 96 || c === 99) return 'Storm';
    if ((c >= 71 && c <= 77) || c === 85 || c === 86) return 'Snow';
    if ((c >= 51 && c <= 67) || (c >= 80 && c <= 82)) return 'Rain';
    if (c === 45 || c === 48) return 'Fog';
    if (c === 3 || c === 2) return 'Cloudy';
    if (c === 1) return 'Clear';
    if (c === 0) { if (t >= 35) return 'Hot'; if (t <= 14) return 'Cool'; return 'Clear'; }
    return '';
  }

  function loadWeather() {
    try {
      const c = JSON.parse(localStorage.getItem(WEATHER_KEY) || 'null');
      if (c && c.date === TODAY && c.word && (Date.now() - (c.ts || 0)) < 2 * 3600000) {
        weatherWord = c.word;
        return;
      }
    } catch (e) {}
    const url = 'https://api.open-meteo.com/v1/forecast?latitude=31.0409&longitude=31.3785'
      + '&current=temperature_2m,weather_code,wind_speed_10m&timezone=Africa%2FCairo';
    let done = false;
    const ctl = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = setTimeout(() => { if (ctl) ctl.abort(); }, 4000);
    fetch(url, ctl ? { signal: ctl.signal } : {})
      .then(r => r.json())
      .then(d => {
        done = true;
        clearTimeout(timer);
        const cur = (d && d.current) || {};
        const word = weatherWordOf(cur.weather_code, cur.temperature_2m, cur.wind_speed_10m);
        if (!word) return;
        weatherWord = word;
        try { localStorage.setItem(WEATHER_KEY, JSON.stringify({ date: TODAY, ts: Date.now(), word })); } catch (e) {}
        if (S.tab === 'tasks' && !S.viewer && !S.sheet) render();
      })
      .catch(() => { clearTimeout(timer); });
  }

  // Short lines, written once, picked by the date so a day always shows the
  // same one and it only changes at midnight. No exclamation marks, no cheer.
  const LINES = [
    'One page at a time.',
    'Small hours, real work.',
    'Do the next thing.',
    'Boring reps count.',
    'Show up, then see.',
    'Slow is still forward.',
    'Read it again.',
    'Finish the row.',
    'Half is not nothing.',
    'The list does not shrink itself.',
    'Numbers come from reps.',
    'Quiet work still counts.',
    'Ten minutes beats zero.',
    'Keep it ordinary.',
    'Start with the worst one.',
    'You know the next step.',
    'Close the tab, open the book.',
    'Turn the page.',
    'Progress hides in routine.',
    'Late is still today.'
  ];

  const ARABIC_LINE = '\u0623\u062d\u0628 \u0627\u0644\u0623\u0639\u0645\u0627\u0644 \u0625\u0644\u0649 \u0627\u0644\u0644\u0647 \u0623\u064e\u062f\u0652\u0648\u064e\u0645\u064f\u0647\u064e\u0627 \u0648\u064e\u0625\u0650\u0646\u0652 \u0642\u064e\u0644\u0651\u064e';

  function motivationLine(dateStr) {
    const d = parseISO(dateStr) || new Date();
    const start = new Date(d.getFullYear(), 0, 0);
    const day = Math.floor((d - start) / 86400000);
    return LINES[((day % LINES.length) + LINES.length) % LINES.length];
  }

  function greetingNow() {
    const h = new Date().getHours();
    if (h >= 22 || h < 5) return 'Late night';
    if (h < 12) return 'Good morning';
    if (h < 17) return 'Good afternoon';
    return 'Good evening';
  }

  function tasksHead(dateStr) {
    const d = parseISO(dateStr);
    const isToday = dateStr === TODAY;
    const name = (typeof profileName === 'function' && profileName()) || 'Yousef';
    return `<header class="page-head pv-head">
      <p class="pv-date">${DOW[d.getDay()]} · ${d.getDate()} ${MONTH_FULL[d.getMonth()]}${isToday ? ' · Day ' + Math.max(1, streak()) : ''}</p>
      <h1 class="pv-greet">${isToday ? esc(greetingNow()) + ', ' + esc(name) : d.getDate() + ' ' + MONTH_FULL[d.getMonth()]}</h1>
      ${isToday ? `<p class="day-line" dir="rtl">${esc(ARABIC_LINE)}</p>` : ''}
    </header>`;
  }


  /* ── day state from the watch (Samsung Health → Health Connect) ──
     Sleep last night + steps + heart rate colour the hero card and
     replace the open-tasks pill with one state line. No new card. */
  let healthState = null;
  try { healthState = JSON.parse(localStorage.getItem('wia.health') || 'null'); } catch (e) {}
  let healthFetchedAt = 0;
  function healthDay() {
    const h = healthState;
    if (!h || !h.granted || !h.sleepMin) return null;
    const sleepH = h.sleepMin / 60;
    const hr = h.restingHr || h.avgHr || 0;
    let kind = 'good', suggest = 45;
    if (sleepH < 5.5 || hr >= 85) { kind = 'strain'; suggest = 15; }
    else if (sleepH < 6.75 || hr >= 78) { kind = 'low'; suggest = 25; }
    const hh = Math.floor(h.sleepMin / 60), mm = Math.round(h.sleepMin % 60);
    return { kind, suggest, line: 'Slept ' + hh + 'h' + (mm ? ' ' + mm + 'm' : '') + ' · ' + suggest + 'm sessions' };
  }
  function healthPlugin() {
    const hp = capPlugin('HealthState');
    return hp && hp.getState && hp.requestHealthPermissions ? hp : null;
  }
  function healthNeedsConnect() {
    /* Only prompt once getState has proved Health Connect is available on
       this phone. On the web there is no plugin/state, so the open-tasks
       pill stays exactly as before. */
    return !!healthPlugin() && !!healthState && healthState.available === true &&
      !healthState.granted;
  }
  function refreshHealth(force, afterConnect) {
    const hp = healthPlugin();
    if (!hp) return;
    if (!force && Date.now() - healthFetchedAt < 30 * 60000) return;
    healthFetchedAt = Date.now();
    const before = healthState ? [healthState.available, healthState.granted, healthState.sleepMin].join('|') : '';
    hp.getState().then(r => {
      if (!r) return;
      healthState = r;
      try { localStorage.setItem('wia.health', JSON.stringify(r)); } catch (e) {}
      const after = [r.available, r.granted, r.sleepMin].join('|');
      if (after !== before || (r.granted && r.sleepMin)) render();
      if (afterConnect && r.granted && !r.sleepMin) {
        toast('Watch connected — no sleep data yet. Check Samsung Health sync to Health Connect.');
      }
    }).catch(() => {});
  }
  function connectHealth() {
    const hp = healthPlugin();
    if (!hp) { toast('Health Connect is only in the installed app'); return; }
    hp.requestHealthPermissions().then(r => {
      if (r && r.granted) { toast('Watch connected'); refreshHealth(true, true); return; }
      if (r && r.available === false) {
        healthState = Object.assign({}, healthState || {}, { available: false, granted: false });
        try { localStorage.setItem('wia.health', JSON.stringify(healthState)); } catch (e) {}
        render();
        toast('Health Connect is not available — enable it and Samsung Health sync, then use Settings → Watch day state');
        return;
      }
      toast('Not allowed yet — allow sleep, steps and heart rate in Health Connect, then tap Connect watch again');
      refreshHealth(true);
    }).catch(() => toast('Could not open Health Connect — try Settings → Watch day state'));
  }


  /* ── living duck: same artwork, mood overlays, room from achievements ── */
  const DUCK_LINE_SETS = {
    sleepy: ['نومك قليل، هنمشي على مهلنا.','خطوة صغيرة وتكفي النهارده.','البطه نعسانه بس معاك.'],
    steady: ['يوم عادي؟ نبدأ بخطوة واحدة بس.','ثابتة، واحدة واحدة.','أحب الأعمال إلى الله أدومها وإن قلّ.'],
    focused: ['مركزين، كمّل كده.','دي بتاعتنا، خلّصها.','البطه مركزة معاك.'],
    goal: ['هدف النهارده خلص، فخورة بيك.','عملتها يا بطل.','البطه فخورة بيك.'],
    tired: ['تعبان؟ راحة وبعدين نكمل.','النهارده على القد.','البطه تعبانه، نام بدري.']
  };
  const DUCK_MOOD_AR = { sleepy:'نعسانه', steady:'ثابتة', focused:'مركزة', goal:'هدف خلص', tired:'تعبانه' };
  const DUCK_LINES = { sleepy: DUCK_LINE_SETS.sleepy[0], steady: DUCK_LINE_SETS.steady[0],
    focused: DUCK_LINE_SETS.focused[0], goal: DUCK_LINE_SETS.goal[0], tired: DUCK_LINE_SETS.tired[0] };
  function duckMoodImg(mood) { return 'assets/duck/mood-' + (DUCK_LINE_SETS[mood] ? mood : 'steady') + '.webp'; }
  function duckLineNow(mood) {
    const set = DUCK_LINE_SETS[mood] || DUCK_LINE_SETS.steady;
    return set[Math.abs(S.pvLineIx || 0) % set.length];
  }
  function duckMoodFor(o) {
    o = o || {};
    const hour = o.hour == null ? new Date().getHours() : o.hour;
    const studied = Number(o.studied) || 0;
    const g = Number(o.goal) || 0;
    if (g > 0 && studied >= g) return 'goal';
    if (o.running) return 'focused';
    if (hour >= 23 || hour < 5) return 'tired';
    const sleepMin = Number(o.sleepMin) || 0;
    if ((sleepMin > 0 && sleepMin < 405) || o.healthKind === 'low' || o.healthKind === 'strain') return 'sleepy';
    if (studied > 0) return 'focused';
    return 'steady';
  }
  function duckStageMarkup(mood) {
    return `<span class="duck-stage mood-${mood}" aria-hidden="true">
      <span class="duck-inner">
        <img src="${duckMoodImg(mood)}" alt="">
        <svg class="duck-overlay" viewBox="0 0 720 323" preserveAspectRatio="xMidYMid meet" focusable="false">
          <g class="duck-ov duck-ov-sleepy">
            <ellipse cx="337" cy="103" rx="32" ry="23" fill="#fff8ea"/>
            <ellipse cx="418" cy="103" rx="32" ry="23" fill="#fff8ea"/>
            <path d="M314 103q23 17 46 0M395 103q23 17 46 0" fill="none" stroke="#26332d" stroke-width="8" stroke-linecap="round"/>
            <text x="486" y="72" class="duck-zzz">Z</text>
            <text x="522" y="46" class="duck-zzz duck-zzz-sm">z</text>
            <text x="548" y="28" class="duck-zzz duck-zzz-xs">z</text>
          </g>
          <g class="duck-ov duck-ov-focused">
            <ellipse cx="337" cy="103" rx="35" ry="31" fill="rgba(255,255,255,.08)" stroke="#26332d" stroke-width="7"/>
            <ellipse cx="418" cy="103" rx="35" ry="31" fill="rgba(255,255,255,.08)" stroke="#26332d" stroke-width="7"/>
            <path d="M372 98q5-8 11 0M302 96l-20-9M453 96l17-9" fill="none" stroke="#26332d" stroke-width="7" stroke-linecap="round"/>
          </g>
          <g class="duck-ov duck-ov-goal">
            <path d="M350 2l42 78h-84z" fill="#63e6be" stroke="#26332d" stroke-width="7" stroke-linejoin="round"/>
            <circle cx="350" cy="8" r="14" fill="#f4c95d" stroke="#26332d" stroke-width="6"/>
            <path d="M188 190q-58-58-92-44 34 54 78 76zM514 190q58-58 92-44-34 54-78 76z" fill="#f07d1a" stroke="#26332d" stroke-width="7" stroke-linejoin="round"/>
            <g class="duck-confetti"><circle cx="150" cy="58" r="9" fill="#f4c95d"/><circle cx="560" cy="52" r="9" fill="#63e6be"/><rect x="205" y="34" width="18" height="9" rx="4" fill="#e88ca0" transform="rotate(28 214 38)"/><rect x="492" y="96" width="18" height="9" rx="4" fill="#f4c95d" transform="rotate(-24 501 100)"/><circle cx="610" cy="132" r="8" fill="#e88ca0"/><circle cx="104" cy="138" r="8" fill="#63e6be"/></g>
          </g>
          <g class="duck-ov duck-ov-tired">
            <path d="M596 34a42 42 0 1 0 30 72 52 52 0 0 1-30-72z" fill="#f4c95d" stroke="#26332d" stroke-width="6" stroke-linejoin="round"/>
            <ellipse cx="351" cy="151" rx="17" ry="22" fill="#7a3b2e" stroke="#26332d" stroke-width="6"/>
            <path d="M196 252q154-42 310 0l-8 62q-147 30-294 0z" fill="#2f7f76" stroke="#26332d" stroke-width="7" stroke-linejoin="round"/>
            <path d="M214 272q137-34 274 0M226 296q125-28 250 0" fill="none" stroke="#63e6be" stroke-width="7" stroke-linecap="round" opacity=".65"/>
          </g>
        </svg>
      </span>
    </span>`;
  }
  const DUCK_ROOM_ITEMS = [
    { id: 'plant', name: 'Plant', need: 1, note: 'first achievement tier' },
    { id: 'lamp', name: 'Lamp', need: 6, note: '6 achievement tiers' },
    { id: 'lights', name: 'String lights', need: 12, note: '12 achievement tiers' },
    { id: 'frame', name: 'Frame', need: 22, note: '22 achievement tiers' },
    { id: 'trophy', name: 'Trophy', need: 36, note: '36 achievement tiers' }
  ];
  function duckRoomIcon(id) {
    const paths = {
      plant: '<path d="M24 42v-14M24 28c0-9-7-13-15-13 1 9 6 13 15 13zm0-4c0-9 7-13 15-13-1 9-6 13-15 13z"/><path d="M15 42h18l-3 8H18z"/>',
      lamp: '<path d="M17 8h14l6 16H11zM24 24v18M15 50h18M24 42v8"/>',
      lights: '<path d="M6 10q18 14 36 0"/><circle cx="14" cy="17" r="4"/><circle cx="24" cy="20" r="4"/><circle cx="34" cy="17" r="4"/><path d="M14 13v-3M24 16v-4M34 13v-3"/>',
      frame: '<rect x="9" y="7" width="30" height="36" rx="3"/><circle cx="19" cy="19" r="4"/><path d="M11 39l10-11 7 7 5-5 4 9"/>',
      trophy: '<path d="M15 8h18v10a9 9 0 0 1-18 0zM15 12H8a7 7 0 0 0 8 8M33 12h7a7 7 0 0 1-8 8M24 27v9M16 44h16M20 36h8l2 8H18z"/>'
    };
    return `<svg viewBox="0 0 48 56" aria-hidden="true" focusable="false">${paths[id] || paths.plant}</svg>`;
  }
  /* her room reads the day: sky by the hour, lamp and string lights
     when it is dim, the plant grows with the streak, books stack up
     as today's study climbs toward the goal */
  function duckRoomState(o) {
    o = o || {};
    const hour = o.hour == null ? new Date().getHours() : Number(o.hour);
    const phase = hour >= 5 && hour < 8 ? 'dawn' : hour >= 8 && hour < 17 ? 'day'
      : hour >= 17 && hour < 20 ? 'dusk' : 'night';
    const dim = phase !== 'day';
    const earned = Number(o.earnedTiers) || 0;
    const studied = Number(o.studied) || 0, g = Number(o.goal) || 0;
    const goalDone = g > 0 && studied >= g;
    return {
      phase, goalDone,
      lampOn: earned >= 6 && dim,
      lightsOn: earned >= 12 && (dim || goalDone),
      plantStage: earned >= 1 ? Math.min(3, 1 + Math.floor((Number(o.streak) || 0) / 7)) : 0,
      books: g > 0 ? Math.min(5, Math.round(studied / g * 5)) : 0,
      skyPct: Math.round(Math.max(6, Math.min(94, (hour - 5) / 15 * 100))),
      /* her world grows past the room: flowers for streak days, a tree
         and a pond at higher tiers, stars she has earned, a rainbow
         on goal days */
      flowers: Math.min(7, Math.max(0, Number(o.streak) || 0)),
      tree: earned >= 18,
      pond: earned >= 28,
      stars: phase === 'night' || phase === 'dusk' ? Math.min(12, earned) : 0,
      rainbow: goalDone
    };
  }
  function sheetMarkupDuckRoom() {
    const ach = achievementsData();
    const mood = duckMoodFor({ studied: studiedMin(), goal: goal(), running: !!(running || store.live), healthKind: healthDay() ? healthDay().kind : '', sleepMin: healthState && healthState.sleepMin });
    const items = DUCK_ROOM_ITEMS.map(it => {
      const on = ach.earnedTiers >= it.need;
      return `<div class="duck-room-item${on ? ' on' : ' locked'}">
        <span class="duck-room-ico">${duckRoomIcon(it.id)}</span>
        <b>${it.name}</b>
        <small>${on ? 'in her room' : ach.earnedTiers + ' / ' + it.need + ' tiers'}</small>
      </div>`;
    }).join('');
    const room = duckRoomState({ studied: studiedMin(), goal: goal(), streak: streak(), earnedTiers: ach.earnedTiers });
    const hd = healthDay();
    const tks = tasksOn(TODAY);
    const chips = [
      hd ? hd.line.split(' · ')[0] : '',
      fmtStudied(studiedMin()) + ' studied',
      streak() + ' day streak',
      tks.filter(t => t.done).length + '/' + tks.length + ' tasks'
    ].filter(Boolean).map(c => `<span>${esc(c)}</span>`).join('');
    const books = Array.from({ length: room.books }, (_, i) =>
      `<i style="height:${26 + (i % 3) * 7}px"></i>`).join('');
    return `${sheetTitle('Her room')}
      <div class="duck-room-scene mood-${mood} room-${room.phase}${room.lampOn ? ' lamp-on' : ''}${room.lightsOn ? ' lights-on' : ''}">
        <span class="room-window" aria-hidden="true"><i class="room-orb" style="left:${room.skyPct}%"></i>${Array.from({ length: room.stars }, (_, i) => `<i class="room-star" style="left:${8 + (i * 37) % 84}%;top:${10 + (i * 23) % 55}%"></i>`).join('')}${room.rainbow ? '<i class="room-rainbow"></i>' : ''}</span>
        ${ach.earnedTiers >= 12 ? '<span class="room-lights" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i><i></i></span>' : ''}
        ${ach.earnedTiers >= 22 ? `<span class="room-frame" aria-hidden="true">${duckRoomIcon('frame')}</span>` : ''}
        ${ach.earnedTiers >= 36 ? `<span class="room-trophy" aria-hidden="true">${duckRoomIcon('trophy')}</span>` : ''}
        ${room.plantStage ? `<span class="room-plant stage-${room.plantStage}" aria-hidden="true">${duckRoomIcon('plant')}</span>` : ''}
        ${ach.earnedTiers >= 6 ? `<span class="room-lamp" aria-hidden="true">${duckRoomIcon('lamp')}</span>` : ''}
        ${books ? `<span class="room-books" aria-hidden="true">${books}</span>` : ''}
        ${duckStageMarkup(mood)}
        <span class="room-rug" aria-hidden="true"></span>
        <span class="room-garden" aria-hidden="true">${room.tree ? '<i class="room-tree"></i>' : ''}${Array.from({ length: room.flowers }, (_, i) => `<i class="room-flower f${i % 3}"></i>`).join('')}${room.pond ? '<i class="room-pond"></i>' : ''}</span>
        <p class="duck-room-line">${DUCK_LINES[mood]}</p>
        <div class="room-chips">${chips}</div>
      </div>
      <div class="duck-room-items">${items}</div>
      <p class="duck-room-note">${ach.earnedTiers} of ${ach.totalTiers} achievement tiers earned. Her world grows with you — flowers for streak days, a tree at 18 tiers, a pond at 28, stars in her sky.</p>
      <span class="duck-room-bar"><i style="width:${ach.totalTiers ? Math.round(ach.earnedTiers / ach.totalTiers * 100) : 0}%"></i></span>`;
  }

  function pvPlan() {
    const e = energySuggestion();
    const open = tasksOn(TODAY).filter(t => t && !t.done && !t.skipped && !t.proj);
    let mins = e.mins;
    let nowTask = open.find(t => String(t.id) === String(e.taskId)) || open[0] || null;
    if (S.pvReply === 'tired' || S.rescue) mins = 15;
    if (S.pvReply === 'hour') mins = Math.max(45, Math.min(60, mins));
    if (S.pvReply === 'later' && open.length > 1) {
      nowTask = open.find(t => !nowTask || String(t.id) !== String(nowTask.id)) || nowTask;
    }
    const later = open.find(t => !nowTask || String(t.id) !== String(nowTask.id)) || null;
    const follow = followDueApps(apps())[0] || null;
    const due = dueNotes();
    const rot = selectedTrackCourses();
    const night = follow ? 'Follow up: ' + follow.title
      : due.length ? 'Daily review · ' + due.length + ' due'
      : rot.length ? 'Rotation: ' + rot.map(c => trackLabel(c)).join(' · ')
      : 'Close the day with one line';
    const why = [];
    const hd = healthDay();
    if (hd) why.push(hd.line);
    why.push(e.why);
    why.push('Studied ' + fmtStudied(studiedMin()) + ' of ' + fmtStudied(goal()) + ' goal');
    if (follow) why.push('Follow-up due: ' + follow.title);
    if (due.length) why.push(due.length + ' Daily notes due, weakest first');
    return {
      mins,
      now: { taskId: nowTask ? nowTask.id : null, title: nowTask ? tTitle(nowTask) : e.taskTitle, mins },
      next: later ? tTitle(later) : 'Daily review',
      night, why
    };
  }

  function heroMarkup(dateStr) {
    if (dateStr !== TODAY) return '';
    const plan = pvPlan();
    const studied = studiedMin(), g = goal();
    const pct = g > 0 ? Math.min(100, Math.round(studied / g * 100)) : 0;
    const left = Math.max(0, g - studied);
    const mood = duckMoodFor({ studied, goal: g, running: !!(running || store.live),
      healthKind: healthDay() ? healthDay().kind : '', sleepMin: healthState && healthState.sleepMin });
    const moodEn = { sleepy:'Sleepy duck', steady:'Steady duck', focused:'Focused duck', goal:'Goal hit', tired:'Tired duck' }[mood] || 'Steady duck';
    const hd = healthDay();
    const open = !!S.pvPlanOpen;
    return `<section class="pv-duck${open ? ' open' : ''}">
      <div class="pv-duck-main">
        <button type="button" class="pv-duck-face" data-act="duck-room" aria-label="Open the duck's room"><img src="${duckMoodImg(mood)}" alt=""></button>
        <div class="pv-duck-mid">
          <span class="pv-duck-badge">${moodEn}</span>
          <button type="button" class="pv-duck-line" dir="rtl" data-act="pv-line">${esc(duckLineNow(mood))}</button>
          ${hd ? `<span class="pv-duck-sleep">${esc(hd.line)}</span>` : ''}
          <span class="pv-duck-studied">Studied ${fmtStudied(studied)} today · ${pct}% of goal</span>
          <span class="pv-goal-bar"><i style="width:${pct}%"></i></span>
          <span class="pv-duck-left">${left > 0 ? fmtStudied(left) + ' left to goal' : 'Goal done for today'}</span>
        </div>
      </div>
      <div class="pv-duck-actions">
        <button type="button" class="pv-start" data-act="pv-start">▶ Start focus · ${plan.mins}m</button>
        <button type="button" class="pv-plan-btn" data-act="pv-plan" dir="rtl" aria-expanded="${open}">${open ? 'اقفل الخطة' : 'البطه مرتّبة يومك · الخطة'}</button>
      </div>
      ${open ? `<div class="pv-plan">
        <ol class="pv-steps">
          <li class="now"><span>دلوقتي</span><b dir="auto">${esc(plan.now.title)}</b><small>${plan.mins}m</small></li>
          <li><span>بعدها</span><b dir="auto">${esc(plan.next)}</b></li>
          <li><span>بالليل</span><b dir="auto">${esc(plan.night)}</b></li>
        </ol>
        <div class="pv-replies" dir="rtl">
          ${[['tired','تعبان'],['hour','عندي ساعة'],['later','مش دلوقتي'],['done','خلّصت']].map(([v,l]) =>
            `<button type="button" class="pv-reply${S.pvReply === v ? ' on' : ''}" data-act="pv-reply" data-val="${v}">${l}</button>`).join('')}
          <button type="button" class="pv-reply" data-act="pv-why">ليه دي؟</button>
        </div>
        ${S.pvWhy ? `<p class="pv-why" dir="rtl">${plan.why.map(esc).join(' · ')}</p>` : ''}
        ${healthNeedsConnect() ? '<button type="button" class="pv-watch" data-act="connect-health">Connect watch</button>' : ''}
      </div>` : ''}
    </section>`;
  }

  function nextStepMarkup() {
    if (S.date !== TODAY) return '';
    const open = tasksOn(TODAY).filter(t => !t.done);
    const course = sortedCourses().find(c => { const pc = coursePct(c); return pc > 0 && pc < 100; });
    const title = open.length ? tTitle(open[0]) : course ? course.title : 'Plan the next thing';
    const sub = open.length ? (open[0].est ? open[0].est + ' min · ' : '') + 'next open task'
      : course ? coursePct(course) + '% · pick up the course' : 'Add one task and start small';
    return `<section class="next-step">
      <span class="ns-kicker">NEXT STEP</span>
      <b dir="auto">${esc(title)}</b>
      <span class="ns-sub">${esc(sub)}</span>
      <button type="button" class="ns-start" data-act="start">${icon('play')}<span>${running || store.live ? 'Back to focus' : 'Start focus'}</span></button>
    </section>`;
  }

  function searchMarkup() {
    if (!S.searchOpen) return '';
    const q = (S.searchQ || '').trim().toLowerCase();
    const hit = txt => q && String(txt || '').toLowerCase().includes(q);
    const rows = [];
    if (q) {
      (store.tasks || []).filter(t => hit(tTitle(t)) || hit(t.tag)).slice(0, 8)
        .forEach(t => rows.push(`<button type="button" class="search-row" data-search-go="task:${esc(t.id)}"><span class="sr-kind">Task</span><b dir="auto">${esc(tTitle(t))}</b><small>${esc(t.date || '')}${t.done ? ' · done' : ''}</small></button>`));
      sortedCourses().filter(c => hit(c.title)).slice(0, 6)
        .forEach(c => rows.push(`<button type="button" class="search-row" data-search-go="course:${esc(c.id)}"><span class="sr-kind">Course</span><b dir="auto">${esc(c.title)}</b><small>${coursePct(c)}%</small></button>`));
      sortedDrafts().filter(d => !d.archivedAt && (hit(d.name) || hit(d.cat) || hit(d.note))).slice(0, 6)
        .forEach(d => rows.push(`<button type="button" class="search-row" data-search-go="draft:${esc(d.id)}"><span class="sr-kind">Draft</span><b dir="auto">${esc(en(d.name) || 'Untitled')}</b><small>${esc(d.cat || '')}</small></button>`));
    }
    return `<section class="global-search" role="search">
      <div class="gs-bar">${icon('search')}<input id="globalSearch" type="search" dir="auto" autocomplete="off" placeholder="Search tasks, courses, drafts…" value="${esc(S.searchQ || '')}">
      <button type="button" class="gs-x" data-act="search-close" aria-label="Close search">${icon('x')}</button></div>
      ${q ? (rows.length ? `<div class="gs-list">${rows.join('')}</div>` : '<p class="gs-none">Nothing matches. Try another word.</p>') : '<p class="gs-none">Type to search everything.</p>'}
    </section>`;
  }

  /* ── tomorrow plan, day templates, course finish forecast ──────────
     Read-only views over data already in the store, plus additive stamps
     (item.doneAt / course.pageLog) written when work is ticked from now on,
     so pace gets more accurate without touching anything already saved. */
  const tomorrowStr = () => iso(addDays(parseISO(TODAY), 1));

  function tomorrowPlan() {
    const date = tomorrowStr();
    const seen = {};
    const list = [];
    const push = t => {
      if (!t || t.done || t.skipped) return;
      const k = normTitle(tTitle(t));
      if (!k || seen[k]) return;
      seen[k] = 1;
      list.push(t);
    };
    /* the projection (book / CCNA / MCSA as today leaves them) plus anything
       he already put on tomorrow himself, de-duplicated by title */
    projectedFor(date).forEach(push);
    (store.tasks || []).filter(t => t && t.date === date).forEach(push);
    const estOf = t => Number(t.est) > 0 ? Math.round(Number(t.est)) : taskMinutes(t);
    const prioW = t => t.prio === 'high' ? 0 : t.prio === 'low' ? 2 : 1;
    /* suggested order: high priority first, then shortest first for a quick win */
    const ordered = list.slice().sort((a, b) => prioW(a) - prioW(b) || estOf(a) - estOf(b));
    const total = ordered.reduce((n, t) => n + estOf(t), 0);
    const g = Math.round(goal());
    return { date, list: ordered, total, goal: g, over: total > g, estOf };
  }

  /* one small line on home in the evening; tapping it opens tomorrow */
  function tomorrowEveningMarkup() {
    if (S.date !== TODAY || new Date().getHours() < 17) return '';
    const p = tomorrowPlan();
    if (!p.list.length) return `<button type="button" class="tmr-line" data-tomorrow-open><b>Tomorrow</b><span>Nothing planned yet</span></button>`;
    return `<button type="button" class="tmr-line${p.over ? ' over' : ''}" data-tomorrow-open>
      <b>Tomorrow</b><span>${p.list.length} task${p.list.length === 1 ? '' : 's'} · ~${p.total} of ${p.goal} min${p.over ? ' · overloaded' : ''} · start: ${esc(tTitle(p.list[0]))}</span>
    </button>`;
  }

  function tomorrowMarkup() {
    if (S.date !== TODAY) return '';
    const p = tomorrowPlan();
    const open = !!S.tmrOpen;
    const line = `<button type="button" class="tmr-line${p.over ? ' over' : ''}" data-tmr-toggle aria-expanded="${open ? 'true' : 'false'}"><b>Tomorrow</b><span>${p.list.length ? p.list.length + ' task' + (p.list.length === 1 ? '' : 's') + ' · ~' + p.total + ' of ' + p.goal + ' min' + (p.over ? ' · overloaded' : '') : 'Nothing planned yet'}</span><i class="tmr-chev">${icon('chev')}</i></button>`;
    if (!open) return `<section class="block block-compact">${line}</section>`;
    const head = '';
    if (!p.list.length) return `<section class="block block-compact">${line}</section>`;
    const verdict = p.over
      ? `<p class="tmr-warn">Overloaded by ~${p.total - p.goal} min. Move or drop something, or raise the goal.</p>`
      : `<p class="tmr-sum">${p.total === p.goal ? 'Exactly your goal.' : '~' + (p.goal - p.total) + ' min spare against your goal.'} Suggested order:</p>`;
    const rows = p.list.slice(0, 5).map((t, i) =>
      `<li><span class="tmr-n">${i + 1}</span><span class="tmr-t" dir="auto" title="${esc(tTitle(t))}">${esc(tTitle(t))}</span><small>${p.estOf(t)}m</small></li>`).join('');
    const more = p.list.length > 5 ? `<p class="tmr-more">+ ${p.list.length - 5} more</p>` : '';
    return `<section class="block block-compact">${line}<div class="tmr-card${p.over ? ' over' : ''}">${verdict}<ol class="tmr-order">${rows}</ol>${more}</div></section>`;
  }

  const DAY_TEMPLATES = [
    { id: 'ccna', name: 'CCNA day', tasks: [['CCNA video + notes', 60, 'CCNA'], ['CCNA lab / practice questions', 45, 'CCNA'], ['Review yesterday’s CCNA notes', 15, 'CCNA']] },
    { id: 'mcsa', name: 'MCSA day', tasks: [['MCSA video + notes', 60, 'MCSA'], ['MCSA lab practice', 45, 'MCSA'], ['Review yesterday’s MCSA notes', 15, 'MCSA']] },
    { id: 'apps', name: 'Applications day', tasks: [['Apply to 3 jobs', 45, 'Applications'], ['Tailor CV for one role', 25, 'Applications'], ['Follow up on sent applications', 15, 'Applications']] },
    { id: 'light', name: 'Light day', tasks: [['One short study session', 25, 'Study'], ['Review Daily notes', 10, 'Study'], ['Plan tomorrow', 5, 'Study']] }
  ];

  function dayTemplatesMarkup() {
    if (S.date !== TODAY) return '';
    const chips = DAY_TEMPLATES.map(tpl => {
      const mins = tpl.tasks.reduce((n, x) => n + x[1], 0);
      return `<button type="button" class="tpl-chip" data-day-template="${tpl.id}"><b>${esc(tpl.name)}</b><small>${tpl.tasks.length} tasks · ~${mins}m</small></button>`;
    }).join('');
    const open = !!S.tplOpen;
    const line = `<button type="button" class="tmr-line tpl-line" data-tpl-toggle aria-expanded="${open ? 'true' : 'false'}"><b>Day templates</b><span>CCNA · MCSA · Applications · Light</span><i class="tmr-chev">${icon('chev')}</i></button>`;
    return `<section class="block block-compact">${line}${open ? `<div class="tpl-grid">${chips}</div>` : ''}</section>`;
  }

  function applyDayTemplate(id) {
    const tpl = DAY_TEMPLATES.find(x => x.id === id);
    if (!tpl) return;
    store.tasks = Array.isArray(store.tasks) ? store.tasks : [];
    const have = new Set(store.tasks.filter(t => t && t.date === TODAY).map(t => normTitle(tTitle(t))));
    let added = 0, skipped = 0;
    tpl.tasks.forEach(([title, est, tag]) => {
      const k = normTitle(title);
      if (have.has(k)) { skipped++; return; }
      have.add(k);
      store.tasks.push({
        id: uid(), title, tag, date: TODAY, notes: '', done: false, subs: [],
        prio: 'medium', est, kind: '', link: '', time: '', remind: 'off',
        repeat: 'never', repeatDays: [], repeatStart: '', repeatEnd: '',
        src: 'template', u: Date.now()
      });
      added++;
    });
    if (added) { save(); render(); }
    toast(added
      ? tpl.name + ' added · ' + added + ' task' + (added === 1 ? '' : 's') + (skipped ? ' · ' + skipped + ' already there' : '')
      : tpl.name + ' is already on today');
  }

  /* finish forecast from actual recent pace. Completions come from item
     stamps and done tasks (book ranges for pages); the same day counted by
     both sources is taken once, at the larger amount. Pace is measured over
     the last 28 days with a one-week minimum denominator, so a single busy
     day cannot promise an early finish. No completions in that window means
     no honest pace yet. */
  function courseForecast(c) {
    if (!c) return '';
    const pagesTotal = Number(c.pagesTotal) || 0;
    const items = courseItems(c);
    let left = 0, unit = '';
    if (pagesTotal > 0) {
      left = Math.max(0, pagesTotal - Math.min(pagesTotal, Number(c.pagesDone) || 0));
      unit = 'pages';
    } else if (items.length) {
      left = items.filter(i => !i.done).length;
      unit = c.type === 'book' ? 'items' : 'videos';
    } else return '';
    if (left <= 0) return '';

    const byDayA = {}, byDayB = {};
    const add = (map, day, n) => { if (day && n > 0) map[day] = (map[day] || 0) + n; };
    if (pagesTotal > 0) {
      (Array.isArray(c.pageLog) ? c.pageLog : []).forEach(x => {
        const at = Number(x && x.at);
        if (at) add(byDayA, iso(new Date(at)), Number(x.pages) || 0);
      });
      (store.tasks || []).forEach(t => {
        if (!t || !t.done) return;
        const m = String(t.title || '').match(/^\s*book\s*p\.?\s*(\d+)\s*[-\u2013]\s*(\d+)/i);
        if (m) add(byDayB, dayOf(t.doneDate || t.date), Math.max(1, Number(m[2]) - Number(m[1]) + 1));
      });
    } else {
      items.forEach(i => { if (i.done && Number(i.doneAt)) add(byDayA, iso(new Date(Number(i.doneAt))), 1); });
      const titles = {}, ids = {};
      items.forEach(i => { titles[normTitle(i.title)] = 1; if (i.taskId) ids[String(i.taskId)] = 1; });
      const kw = /ccna/i.test(String(c.title || '')) ? /^\s*ccna\s+video/i
        : /mcsa/i.test(String(c.title || '')) ? /^\s*mcsa\s+video/i : null;
      (store.tasks || []).forEach(t => {
        if (!t || !t.done) return;
        if (ids[String(t.id)] || titles[normTitle(t.title)] || (kw && kw.test(String(t.title || ''))))
          add(byDayB, dayOf(t.doneDate || t.date), 1);
      });
    }

    const from = iso(addDays(parseISO(TODAY), -27));
    let amount = 0, earliest = '';
    const days = {};
    [byDayA, byDayB].forEach(map => Object.keys(map).forEach(d => { days[d] = Math.max(days[d] || 0, map[d]); }));
    Object.keys(days).forEach(d => {
      if (d < from || d > TODAY) return;
      amount += days[d];
      if (!earliest || d < earliest) earliest = d;
    });
    if (!amount || !earliest) return 'Need a week of data for a finish forecast';
    const spanDays = Math.round((parseISO(TODAY) - parseISO(earliest)) / 86400000) + 1;
    const perWeek = amount / Math.max(7, Math.min(28, spanDays)) * 7;
    if (!(perWeek > 0)) return 'Need a week of data for a finish forecast';
    const finish = addDays(parseISO(TODAY), Math.ceil(left / perWeek * 7));
    const pace = perWeek >= 10 ? String(Math.round(perWeek)) : String(Math.round(perWeek * 10) / 10).replace(/\.0$/, '');
    const when = finish.getDate() + ' ' + MONTH[finish.getMonth()]
      + (finish.getFullYear() !== parseISO(TODAY).getFullYear() ? ' ' + finish.getFullYear() : '');
    return 'At ~' + pace + ' ' + unit + '/week, finish ~' + when;
  }

  function tasksMarkup(dateStr) {
    const tasks = tasksOn(dateStr);
    const done = tasks.filter(t => t.done).length;
    const isToday = dateStr === TODAY;
    const samples = estSamples();

    const row = t => {
      const subs = t.subs || [];
      const sdone = subs.filter(s => s.done).length;
      const open = S.openSubs === t.id;
      const proj = !!(t && t.proj);
      const hint = (!proj && !t.done && Number(t.estHintAccepted) !== Number(t.est))
        ? estSuggest(tTitle(t), t.est, t.tag, t.id, samples) : null;
      return `
      <li class="task${t.done ? ' done' : ''}" data-id="${esc(t.id)}">
        <div class="swipe-action swipe-action-done" aria-hidden="true"><span class="swipe-action-in">${icon('check')}<b>Done</b></span></div>
        <div class="swipe-action swipe-action-later" aria-hidden="true"><span class="swipe-action-in">${icon('cal')}<b>Tomorrow</b></span></div>
        <div class="task-row">
          <button class="tcheck" data-act="toggle"${proj ? ' disabled' : ''} aria-pressed="${t.done}" aria-label="${proj ? 'Planned for tomorrow' : (t.done ? 'Mark not done' : 'Mark done')}">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.2 4.2L19 6.8"/></svg>
          </button>
          <div class="tmain">
            <span class="ttitle" dir="auto">${esc(tTitle(t))}</span>
            <div class="tmeta">
              ${proj ? '<span class="ttag">Projected</span><i class="tdot" aria-hidden="true"></i>' : (t.tag && t.tag !== 'General' ? `<span class="ttag${t.prio === 'high' ? ' hi' : ''}" dir="auto">${esc(t.tag)}</span><i class="tdot" aria-hidden="true"></i>` : (t.prio === 'high' ? '<span class="ttag hi">High</span><i class="tdot" aria-hidden="true"></i>' : ''))}
              ${trackMark(t)}${t.est ? `<span class="test">${t.est}m</span>${proj ? '' : '<i class="tdot" aria-hidden="true"></i>'}` : ''}
              ${hint ? `<button type="button" class="est-hint" data-est-accept="${hint.min}" data-est-task="${esc(t.id)}" aria-label="Similar tasks took about ${hint.ratio.toFixed(1)} times their estimate, from ${hint.n} done tasks. Set this estimate to ${hint.min} minutes">usually ~${hint.min}m</button><i class="tdot" aria-hidden="true"></i>` : ''}
              ${proj ? '' : `<button class="tsubs${subs.length ? ' has' : ''}${open ? ' open' : ''}" data-act="subs" aria-expanded="${open}" aria-label="${subs.length ? sdone + ' of ' + subs.length + ' subtasks' : 'Add a subtask'}">
                ${subs.length ? `<span>${sdone}/${subs.length}</span>${icon('chev')}` : `<span>Steps</span>${icon('chev')}`}
              </button>`}
            </div>
          </div>
          ${proj ? '' : `<button class="tmore" data-act="menu" aria-label="Task options" aria-expanded="${S.openMenu === t.id}">${icon('more')}</button>`}
        </div>
        ${open ? `<div class="subs">
          ${subs.map(s => `<div class="sub-row${s.done ? ' done' : ''}" data-sub="${esc(s.id)}">
            <button class="subcheck" data-act="sub-toggle" aria-pressed="${s.done}" aria-label="${s.done ? 'Mark step not done' : 'Mark step done'}">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.2 4.2L19 6.8"/></svg>
            </button>
            <span class="sub-t" dir="auto">${esc(en(s.title))}</span>
            <button class="sub-x" data-act="sub-del" aria-label="Remove step">${icon('x')}</button>
          </div>`).join('')}
          <div class="sub-add">
            <input class="sub-input" data-sub-input="${esc(t.id)}" type="text" dir="auto" maxlength="80" autocomplete="off" enterkeyhint="done" placeholder="${subs.length ? 'Add another step…' : 'Add a step…'}">
            <button data-act="sub-add" aria-label="Add subtask">${icon('plus')}</button>
            <button class="sub-cancel" data-act="sub-cancel" aria-label="Cancel">${icon('x')}</button>
          </div>
        </div>` : ''}
      </li>`;
    };
    const openTasks = tasks.filter(t => !t.done);
    const doneTasks = tasks.filter(t => t.done);
    const body = tasks.length
      ? (isToday
        ? (openTasks.length ? `<ul class="tasklist">` + openTasks.map(row).join('') + `</ul>` : '')
          + (doneTasks.length ? `<button type="button" class="done-toggle" data-act="done-toggle" aria-expanded="${!!S.doneOpen}"><span>Done · ${doneTasks.length}</span>${icon('chev')}</button>`
            + (S.doneOpen ? `<ul class="tasklist done-list">` + doneTasks.map(row).join('') + `</ul>` : '') : '')
        : `<ul class="tasklist">` + tasks.map(row).join('') + `</ul>`)
      : emptyBlock('Nothing here yet', 'Add the first task for this day.', 'Add task', 'task');

    return `
    <section class="block pv-tasks">
      <div class="block-head">
        <h2>Today's tasks</h2>
        <span class="bh-right">
          <span class="count">${done} / ${tasks.length}</span>
          <button type="button" class="add add-inline capture-add" data-act="quick-capture" aria-label="Quick capture" title="Quick capture"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg></button>
          <button class="add add-inline" data-add="task" aria-label="Add task">${icon('plus')}</button>
        </span>
      </div>
      <span class="pv-day-bar" aria-label="Day progress ${tasks.length ? Math.round(done / tasks.length * 100) : 0}%"><i style="width:${tasks.length ? Math.round(done / tasks.length * 100) : 0}%"></i></span>
      ${body}
    </section>` + (isToday ? missedMarkup() + tomorrowMarkup() + dayTemplatesMarkup() : '');
  }

  function applyPlan() {
    const picks = $$('#sheetBody [data-plan]').filter(el => el.checked).map(el => el.dataset.plan);
    if (!picks.length) { toast('Pick at least one'); return; }
    const moved = [];
    picks.forEach(id => {
      const t = (store.tasks || []).find(x => x.id === id);
      if (t) { moved.push({ id: t.id, from: t.date }); t.date = TODAY; t.carried = true; t.u = Date.now(); }
    });
    S.lastPlan = moved; store.lastPlan = moved;
    save(); closeSheet(); S.tab = 'tasks'; render();
    toast(moved.length + (moved.length === 1 ? ' added to today' : ' added to today'));
  }

  /* ── the pile: duplicates, wording, and where missed work lands ─────────
     His own data, so: a full copy goes into localStorage before anything
     moves, nothing he typed is dropped except a task that is the same task
     written twice, and wording fixes stay at render time. Missed study work
     moves forward a little at a time instead of stacking on one night. */
  const TIDY_COPY_KEY = 'wia.v3.flow.before-tidy-2026-12-09';
  const TIDY_FLAG = 'tasksTidied1';
  const NIGHT_BUDGET = 210;   // minutes of open work one night can carry

  function taskMinutes(t) {
    if (!t) return 30;
    if (Number(t.est) > 0) return Math.max(2, Math.min(180, Math.round(Number(t.est))));
    const s = String(t.title || '');
    const r = s.match(/(\d{1,2}:\d{2}(?::\d{2})?)\s*(?:إلى|–|-|to)\s*(\d{1,2}:\d{2}(?::\d{2})?)/);
    if (r) {
      const secs = x => { const q = x.split(':').map(Number); return q.length === 3 ? q[0] * 3600 + q[1] * 60 + q[2] : q[0] * 60 + q[1]; };
      const mins = Math.round((secs(r[2]) - secs(r[1])) / 60);
      if (mins > 0) return Math.max(2, Math.min(180, mins));
    }
    const pg = s.match(/ص\s*(\d+)\s*[–-]\s*(\d+)/);
    if (pg) return Math.max(20, (Math.abs(Number(pg[2]) - Number(pg[1])) + 1) * 2);
    if (/lecture|فيديو|video/i.test(s)) return 60;
    if (/SEC504/.test(s)) return 45;
    return 30;
  }

  const isDayMarker = t => {
    const s = String((t && t.title) || '');
    return /^\s*\d{1,2}\/\d{1,2}\b/.test(s) || /\|\s*Networks\s*\|/.test(s);
  };
  const isStudyTask = t => ['course', 'book', 'study'].indexOf(String((t && t.kind) || '')) >= 0 || !!(t && t.link);
  const dayCost = t => {
    const subs = (t && t.subs) || [];
    if (isDayMarker(t)) return subs.length ? subs.reduce((n, x) => n + taskMinutes({ title: x && x.title }), 0) : 0;
    return taskMinutes(t);
  };

  function openMinutesByDay() {
    const by = {};
    (store.tasks || []).forEach(t => {
      if (!t || !t.date || t.done || t.skipped) return;
      by[t.date] = (by[t.date] || 0) + dayCost(t);
    });
    return by;
  }

  // Missed work moves forward a few at a time so no night gets crushed.
  // Study items only: anything else stays on its day until he moves it himself.
  /* the plan spans two days at most, today and tomorrow. Unfinished work from
     yesterday may move once, into today; a row that was already carried once
     does not move again, and anything older is expired rather than rolled
     forward. Nothing is parked on a future date any more. */
  const planFrom = () => iso(addDays(parseISO(TODAY), -1));
  function isCurrentPlan(t) {
    const m = String((t && t.feedId) || '').match(/^(\d{4}-\d{2}-\d{2})-\d+$/);
    return !!m && m[1] >= planFrom();
  }
  function carryMissed(opts) {
    const all = !!(opts && opts.all);
    const from = planFrom();
    const missed = (store.tasks || []).filter(t => t && t.date === from && !t.done && !t.skipped
      && !t.carried && !isDayMarker(t) && (all || isStudyTask(t)));
    if (!missed.length) return [];
    missed.sort((a, b) => taskMinutes(a) - taskMinutes(b));
    const moves = [];
    missed.forEach(t => {
      moves.push({ id: t.id, from: t.date });
      t.date = TODAY;
      t.carried = true;
      t.u = Date.now();
    });
    return moves;
  }
  /* rows the plan left behind. A row from the plan feed that is dated before
     today and is not part of the current plan is removed with a tombstone, so a
     sync from the other device cannot bring it back. His own rows (no feedId),
     finished work and anything he skipped are left alone. */
  function expireOld() {
    if (!store.tasks) return 0;
    if (!store.del || typeof store.del !== 'object') store.del = {};
    const gone = [];
    store.tasks = store.tasks.filter(t => {
      if (!t || !t.date) return true;
      if (t.date >= TODAY) return true;
      if (t.done || t.skipped) return true;
      if (isCurrentPlan(t)) return true;
      if (!t.feedId) return true;
      gone.push(String(t.id));
      return false;
    });
    if (!gone.length) return 0;
    const now = Date.now();
    gone.forEach(id => { store.del[id] = now; });
    return gone.length;
  }
  function housekeepTasks() {
    const moved = carryMissed().length;
    const gone = expireOld();
    if (moved || gone) save();
    return moved + gone;
  }

  const normTitle = s => String(s || '').toLowerCase()
    .replace(/[\u064B-\u0652\u0640]/g, '')
    .replace(/[|:،,.\-–—_()]+/g, ' ')
    .replace(/\s+/g, ' ').trim();

  function sameTask(a, b) {
    if (!a || !b || !a.id || !b.id || a.id === b.id) return false;
    if (a.date !== b.date) return false;
    if (String(a.kind || '') !== String(b.kind || '')) return false;
    const x = normTitle(a.title), y = normTitle(b.title);
    if (!x || !y) return false;
    if (x === y) return true;
    const short = x.length <= y.length ? x : y;
    const long = x.length <= y.length ? y : x;
    return short.length >= 12 && long.indexOf(short) === 0;
  }

  function mergeInto(into, out) {
    if (out.done && !into.done) { into.done = true; into.doneDate = out.doneDate || TODAY; }
    const have = {};
    (into.subs || []).forEach(x => { if (x) have[normTitle(x.title)] = 1; });
    (out.subs || []).forEach(x => {
      const k = x && normTitle(x.title);
      if (k && !have[k]) { into.subs = (into.subs || []).concat([x]); have[k] = 1; }
    });
    if (!into.notes && out.notes) into.notes = out.notes;
    if (!into.est && out.est) into.est = out.est;
    if (!into.prio && out.prio) into.prio = out.prio;
    into.u = Date.now();
  }

  // the same task written twice on the same day
  function mergeDuplicates() {
    const list = (store.tasks || []).slice();
    const gone = {};
    let changed = false;
    list.forEach(a => {
      if (!a || gone[a.id]) return;
      const b = list.find(x => x && !gone[x.id] && sameTask(a, x));
      if (!b) return;
      const keepA = String(a.title || '').length >= String(b.title || '').length;
      mergeInto(keepA ? a : b, keepA ? b : a);
      gone[(keepA ? b : a).id] = 1;
      changed = true;
    });
    if (changed) store.tasks = (store.tasks || []).filter(t => t && !gone[t.id]);
    return changed;
  }

  // a two-minute tail of a lecture is not its own night's work
  function mergeLectureTails() {
    const list = (store.tasks || []).filter(t => t && t.date && !t.done && !t.skipped);
    const gone = {};
    let changed = false;
    list.forEach(t => {
      const m = String(t.title || '').match(/^(.*?)\|\s*(\d{1,2}:\d{2}(?::\d{2})?)\s*(?:إلى|–|-|to)\s*(\d{1,2}:\d{2}(?::\d{2})?)\s*$/);
      if (!m || taskMinutes(t) > 5) return;
      const name = normTitle(m[1]);
      const prev = list.find(o => o && o.id !== t.id && !gone[o.id] && o.date < t.date
        && normTitle(String(o.title || '').replace(/\|.*$/, '')) === name
        && String(o.title || '').indexOf(m[2]) >= 0);
      if (!prev) return;
      const prevEn = TITLE_EN[String(prev.title || '')] || String(prev.title || '');
      prev.titleEn = prevEn.replace(/(\d{1,2}:\d{2}(?::\d{2})?)\s*$/, m[3]);
      prev.u = Date.now();
      gone[t.id] = 1;
      changed = true;
    });
    if (changed) store.tasks = (store.tasks || []).filter(t => !gone[t.id]);
    return changed;
  }

  function tidyTasks() {
    store.settings = store.settings || {};
    if (store.settings[TIDY_FLAG]) { housekeepTasks(); return; }
    try { if (!localStorage.getItem(TIDY_COPY_KEY)) localStorage.setItem(TIDY_COPY_KEY, JSON.stringify(store)); } catch (e) {}
    mergeDuplicates();
    mergeLectureTails();
    const moves = carryMissed({ all: true });
    if (moves.length) store.lastPlan = moves;
    store.settings[TIDY_FLAG] = true;
    save();
  }

  /* The task menu lives on <body>, not inside the row: inside the row it was
     clipped by the list and the Missed block painted over its last item. It is
     positioned against the ⋯ button, flipped above when the bottom is close,
     and the page cannot scroll behind it. */
  function taskMenuItems(t, isToday) {
    return (!t.done && isToday ? `<button data-act="rowstart" data-task="${esc(t.id)}" role="menuitem">Focus ${SESSION_MIN} min</button>` : '')
      + `<button data-act="move" data-task="${esc(t.id)}" role="menuitem">Move to another day</button>`
      + `<button class="danger" data-act="delete" data-task="${esc(t.id)}" role="menuitem">Delete task</button>`;
  }

  function closeTaskMenu() {
    const old = document.querySelector('.tmenu');
    if (old) old.remove();
    document.body.classList.remove('menu-open');
  }

  function syncTaskMenu() {
    const id = S.openMenu;
    if (!id) { closeTaskMenu(); return; }
    const li = document.querySelector('.task[data-id="' + id + '"]');
    const btn = li && li.querySelector('.tmore');
    const t = (store.tasks || []).find(x => x && x.id === id);
    if (!btn || !t) { S.openMenu = null; closeTaskMenu(); return; }
    let m = document.querySelector('.tmenu');
    if (!m) {
      m = document.createElement('div');
      m.className = 'tmenu';
      m.setAttribute('role', 'menu');
      document.body.appendChild(m);
      m.addEventListener('click', onTaskMenuClick);
    }
    m.innerHTML = taskMenuItems(t, S.date === TODAY);
    const r = btn.getBoundingClientRect();
    const w = m.offsetWidth, h = m.offsetHeight, gap = 6, edge = 10;
    const left = Math.min(Math.max(edge, Math.round(r.right - w)), window.innerWidth - w - edge);
    let top = Math.round(r.bottom + gap);
    if (top + h > window.innerHeight - edge) top = Math.max(edge, Math.round(r.top - h - gap));
    m.style.left = left + 'px';
    m.style.top = top + 'px';
    document.body.classList.add('menu-open');
  }

  function onTaskMenuClick(e) {
    const b = e.target.closest('button[data-act]');
    if (!b) return;
    e.stopPropagation();
    const id = b.dataset.task;
    const act = b.dataset.act;
    S.openMenu = null;
    if (act === 'delete') { closeTaskMenu(); render(); askDelete('task', () => deleteTask(id), true); return; }
    if (act === 'rowstart') {
      S.openSubs = null;
      closeTaskMenu();
      if (running) { openFocus(); render(); } else startTimer(id);
      return;
    }
    if (act === 'move') { S.moveTask = id; render(); closeTaskMenu(); toast('Tap a day below to move it'); return; }
  }

  function missedTasks() {
    return (store.tasks || [])
      .filter(t => t && t.date && t.date < TODAY && !t.done && !t.skipped)
      .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  }

  function missedMarkup() {
    const list = missedTasks();
    const canUndo = !!((store.lastPlan || S.lastPlan || []).length);
    /* the section always exists: its heading is the way to the full Missed page,
       and the batch actions only mean something when there are rows */
    const open = !!S.missedOpen;
    // collapsed is one header row only; expanding shows up to five.
    const cap = open ? 5 : 0;
    const rows = list.slice(0, cap).map(t => `<div class="missed-row" data-missed="${esc(t.id)}">
        <span class="mr-main"><b dir="auto">${esc(tTitle(t))}</b><small>${esc(shortDate(t.date))}${t.tag && t.tag !== 'General' ? ' · ' + esc(t.tag) : ''}</small></span>
        <button type="button" class="mr-btn" data-act="bring" data-id="${esc(t.id)}">Bring to today</button>
      </div>`).join('');
    const more = open && list.length > 5 ? `<button type="button" class="mr-see" data-act="missed-open">See all ${list.length}${icon('chev')}</button>` : '';
    return `<section class="block missed-block${open ? ' open' : ''}">
      <div class="block-head missed-head">
        <h2><button type="button" class="mh-title" data-act="missed-open">Missed</button></h2>
        <span class="mh-right">
          ${list.length ? `<span class="count">${list.length}</span>` : ''}
          <button type="button" class="mh-toggle" data-act="missed-toggle" aria-expanded="${open ? 'true' : 'false'}" aria-label="${open ? 'Collapse missed tasks' : 'Expand missed tasks'}">${icon('chev')}</button>
        </span>
      </div>
      ${open && list.length ? `<div class="list-card">
        ${rows}
        ${more}
      </div>` : ''}
      ${open && list.length ? `<div class="missed-acts">
        <button type="button" class="miss-act" data-act="plan">Plan my day</button>
        ${canUndo ? `<button type="button" class="miss-act quiet" data-act="plan-undo">Undo last plan</button>` : ''}
      </div>` : ''}
      ${open && !list.length ? `<div class="list-card"><p class="missed-empty">Nothing slipped, and everything found its day.</p></div>` : ''}
    </section>`;
  }

  function missedView() {
    const list = missedTasks();
    const byDay = {};
    list.forEach(t => { (byDay[t.date] = byDay[t.date] || []).push(t); });
    const days = Object.keys(byDay).sort();
    const dayAction = d => isFrozen(d)
      ? '<span class="mv-frozen">Frozen</span>'
      : (canFreeze(d) ? `<button type="button" class="mr-btn fz-mini" data-act="freeze-day" data-date="${esc(d)}">Freeze</button>` : '');
    const body = days.map(d => `<div class="mv-day">
      <div class="mv-dayhead"><span class="mv-date">${esc(shortDate(d))}</span>${dayAction(d)}</div>
      ${byDay[d].map(t => `<div class="missed-row">
        <span class="mr-main"><b dir="auto">${esc(tTitle(t))}</b><small>${t.tag && t.tag !== 'General' ? esc(t.tag) : 'Task'}</small></span>
        <button type="button" class="mr-btn" data-act="bring" data-id="${esc(t.id)}">Bring to today</button>
      </div>`).join('')}
    </div>`).join('');
    return `<header class="page-head">
      <div>
        <button class="mv-back" data-act="missed-back" aria-label="Back">${icon('back')}</button>
        <h1>Missed</h1>
        <p class="head-sub">${list.length} waiting · study items move forward on their own</p>
      </div>
    </header>
    ${(list.length || ((store.lastPlan || S.lastPlan) || []).length) ? `<div class="mv-actions">
      ${list.length ? `<button type="button" class="btn-main" data-act="plan">Plan my day</button>` : ''}
      ${((store.lastPlan || S.lastPlan) || []).length ? `<button type="button" class="btn-ghost" data-act="plan-undo">Undo last plan</button>` : ''}
    </div>` : ''}
    <p class="muted-note mv-note">Study items that slip move forward a few at a time, so no night gets crushed. Anything else stays on its day until you bring it forward.</p>
    ${list.length ? `<section class="block"><div class="list-card mv-card">${body}</div></section>`
      : emptyBlock('Nothing missed', 'Every day is clear. Bring a task here only when you want to.', 'Add task', 'task')}`;
  }

  function sheetMarkupPlan() {
    const list = missedTasks();
    if (!list.length) return sheetTitle('Plan my day') + '<p class="f-hint">Nothing is missed. Today is clear.</p>';
    const rows = list.map(t => `<label class="plan-row">
        <input type="checkbox" data-plan="${esc(t.id)}">
        <span class="pl-main"><b dir="auto">${esc(tTitle(t))}</b><small>${esc(shortDate(t.date))}${t.est ? ' · ' + t.est + 'm' : ''}</small></span>
      </label>`).join('');
    return sheetTitle('Plan my day') + `
      <p class="f-hint">Pick what comes to today. Nothing else moves.</p>
      <div class="plan-list">${rows}</div>
      <div class="sheet-actions">
        <button type="button" class="btn-main" data-act="plan-apply">Add the ones I picked</button>
      </div>`;
  }

  /* The strip is a window of 181 days that stays where it is while he moves
     between days: tapping another day moves the dark pill, not the row. The
     window only slides when the selected day reaches its edge, and when it
     does the scroll is compensated so nothing moves on screen. */
  let wkAnchor = '';        // first cell of the window on screen
  let wkScroll = null;      // the strip's scrollLeft, carried across renders
  let wkPillX = null;       // where the selected day sat on screen last render
  let wkSel = '';           // the day the row was last placed for
  let wkPrevAnchor = '';    // the window the previous render drew
  let wkCacheKey = '';      // what the cached strip below was built for
  let wkCacheHtml = '';
  const dayDiff = (a, b) => Math.round((b - a) / 86400000);

  function weekMarkup() {
    const base = parseISO(S.date);
    let start = wkAnchor ? parseISO(wkAnchor) : null;
    if (!start) start = addDays(base, -90);
    else {
      const at = dayDiff(start, base);
      /* slide the window a week when he walks to its edge, re-centre only when
         he jumps somewhere far. Either way the row does not move on screen. */
      if (at < 14 || at > 166) start = addDays(base, -90);
    }
    wkAnchor = iso(start);
    /* rebuilding 181 cells (each filtering every task and session) on every
       home render was the priciest markup in the app. The strip only depends
       on the window, the selected day, today, the day-start setting, whether
       a session is running, and the store itself — and every store change
       goes through save(), which bumps storeRev before the render. */
    const cacheKey = [wkAnchor, S.date, TODAY, dayStartHour(), storeRev, running ? 1 : 0].join('|');
    if (cacheKey === wkCacheKey && wkCacheHtml) return wkCacheHtml;
    const cells = [];
    for (let i = 0; i < 181; i++) {
      const d = addDays(start, i);
      const ds = iso(d);
      const st = dayStatus(ds);
      const cls = ['day'];
      if (st) cls.push('s-' + st);
      if (ds === S.date) cls.push('on');
      if (ds > TODAY) cls.push('future');
      if (ds === TODAY) cls.push('today');
      cells.push(`<button class="${cls.join(' ')}" data-date="${ds}" aria-label="${longDate(ds)}"${ds === S.date ? ' aria-current="date"' : ''}>
        <span class="dow">${DOW1[(d.getDay() + 6) % 7]}</span>
        <span class="num">${d.getDate()}</span>
        <span class="dot ${st}"></span>
      </button>`);
    }
    wkCacheKey = cacheKey;
    wkCacheHtml = `
    <section class="block">
      <div class="block-head days-head">
        <h2 class="days-month"><span id="weekMonth">${MONTH_FULL[base.getMonth()]}</span> <small id="weekYear">${base.getFullYear()}</small><span class="pv-thisweek"> · This week</span></h2>
        <div class="days-tools">
          <button type="button" class="days-today" id="daysToday" hidden>Today</button>
          <button class="cal-btn" data-cal="open" aria-label="Open calendar">${icon('cal')}</button>
        </div>
      </div>
      <div class="week" id="weekStrip">${cells.join('')}</div>
      <div class="week-legend" aria-hidden="true">
        <span><i class="done"></i>Done</span>
        <span><i class="miss"></i>Missed</span>
        <span><i class="frozen"></i>Frozen</span>
        <span><i class="planned"></i>Planned</span>
      </div>
    </section>`;
    return wkCacheHtml;
  }

  function centerWeek() {
    const strip = $('#weekStrip');
    if (!strip) return;
    const on = strip.querySelector('.day.on');
    if (!on) return;
    const sr = strip.getBoundingClientRect();
    const br = on.getBoundingClientRect();
    const want = strip.scrollLeft + (br.left - sr.left) - (strip.clientWidth - br.width) / 2;
    const cell = br.width || 46;
    strip.scrollLeft = Math.max(0, Math.round(want / cell) * cell);
  }

  // The month label follows the days actually visible in the strip, not the
  // selected day, so scrolling the strip rewrites the header as it moves.
  function syncWeekHead() {
    const strip = $('#weekStrip');
    if (!strip) return;
    const sr = strip.getBoundingClientRect();
    const mid = sr.left + strip.clientWidth / 2;
    let best = null, bestD = Infinity;
    strip.querySelectorAll('.day').forEach(el => {
      const r = el.getBoundingClientRect();
      const d = Math.abs((r.left + r.width / 2) - mid);
      if (d < bestD) { bestD = d; best = el; }
    });
    if (best && best.dataset.date) {
      const dt = parseISO(best.dataset.date);
      const m = $('#weekMonth'), y = $('#weekYear');
      const name = MONTH_FULL[dt.getMonth()];
      if (m && m.textContent !== name) m.textContent = name;
      if (y && y.textContent !== String(dt.getFullYear())) y.textContent = String(dt.getFullYear());
    }
    const tEl = strip.querySelector('.day.today');
    const tBtn = $('#daysToday');
    if (tBtn) {
      let inView = false;
      if (tEl) {
        const r = tEl.getBoundingClientRect();
        inView = r.right > sr.left + 10 && r.left < sr.right - 10;
      }
      if (tBtn.hidden !== inView) tBtn.hidden = inView;
    }
  }

  function calMonthDate() {
    if (!S.calMonth) S.calMonth = S.date.slice(0, 7);
    const p = S.calMonth.split('-');
    return new Date(Number(p[0]), Number(p[1]) - 1, 1);
  }

  function calendarView() {
    const first = calMonthDate();
    const y = first.getFullYear();
    const m = first.getMonth();
    const pad = (first.getDay() + 6) % 7;
    const total = new Date(y, m + 1, 0).getDate();
    const cells = [];
    for (let i = 0; i < pad; i++) cells.push('<span class="cal-pad" aria-hidden="true"></span>');
    for (let d = 1; d <= total; d++) {
      const ds = iso(new Date(y, m, d));
      const st = dayStatus(ds);
      const n = tasksOn(ds).length;
      const cls = ['cal-day'];
      if (st) cls.push('s-' + st);
      if (ds === S.date) cls.push('on');
      if (ds === TODAY) cls.push('today');
      if (ds > TODAY) cls.push('future');
      if (ds === TODAY) cls.push('today');
      const goalMin = Math.max(5, Number((store.settings || {}).dayGoalMin) || 120);
      const mins = Math.max(0, minutesOn(ds));
      const frac = Math.min(1, mins / goalMin);
      const C = 100.531;
      const ring = `<svg viewBox="0 0 36 36" aria-hidden="true"><circle class="tr" cx="18" cy="18" r="16"></circle>` + (frac > 0 ? `<circle class="fg" cx="18" cy="18" r="16" stroke-dasharray="${(C * frac).toFixed(2)} ${C.toFixed(2)}" transform="rotate(-90 18 18)"></circle>` : '') + `</svg>`;
      cells.push(`<button class="${cls.join(' ')}" data-cal-day="${ds}" aria-label="${longDate(ds)}"${ds === S.date ? ' aria-current="date"' : ''}>
        <span class="cring ${st || 'none'}">${ring}<span class="cnum">${d}</span></span>
      </button>`);
    }
    const monthDays = [];
    for (let dd = 1; dd <= total; dd++) monthDays.push(iso(new Date(y, m, dd)));
    const goalMinS = Math.max(5, Number((store.settings || {}).dayGoalMin) || 120);
    const monthMin = monthDays.reduce((n, ds) => n + Math.max(0, minutesOn(ds)), 0);
    const goalDays = monthDays.filter(ds => minutesOn(ds) >= goalMinS).length;
    let runDays = 0, curDay = parseISO(TODAY);
    if (minutesOn(TODAY) <= 0) curDay = addDays(curDay, -1);
    for (let k = 0; k < 400; k++) { if (minutesOn(iso(curDay)) > 0) { runDays++; curDay = addDays(curDay, -1); } else break; }
    const sel = tasksOn(S.date);
    const rows = sel.length ? sel.map(t => `
      <li class="cal-task${t.done ? ' done' : ''}">
        <span class="cal-check${t.done ? ' on' : ''}">${t.done ? icon('check') : ''}</span>
        <span class="cal-tt" dir="auto">${esc(tTitle(t))}</span>
      </li>`).join('') : '<li class="cal-empty">Nothing planned for this day.</li>';
    return `<header class="page-head cal-page-head">
      <div>
        <h1>Calendar</h1>
        <p class="head-sub">${longDate(S.date)}</p>
      </div>
      <button class="back-btn" data-nav="back" aria-label="Back">${icon('back')}<span>Back</span></button>
    </header>
    <section class="block">
      <div class="cal-head">
        <button class="cal-arrow" data-cal="prev" aria-label="Previous month">${icon('back')}</button>
        <b class="cal-title">${MONTH_FULL[m]} ${y}</b>
        <button class="cal-arrow" data-cal="next" aria-label="Next month">${icon('chev')}</button>
      </div>
      <div class="cal-dow">${DOW1.map(x => `<span>${x}</span>`).join('')}</div>
      <div class="cal-grid">${cells.join('')}</div>
    </section>
    <section class="block cal-sum">
      <div class="cal-card-one">
        <div><b>${monthMin}</b><span>min this month</span></div>
        <div><b>${goalDays}</b><span>${goalDays === 1 ? 'day' : 'days'} at 2 hours</span></div>
        <div><b>${runDays}</b><span>${runDays === 1 ? 'day' : 'days'} in a row</span></div>
      </div>
    </section>
    <section class="block">
      <div class="block-head">
        <h2>Tasks</h2>
        <span class="count">${sel.filter(t => t.done).length} / ${sel.length}</span>
      </div>
      <ul class="cal-tasks">${rows}</ul>
    </section>`;
  }

  function shiftMonth(dir) {
    const d = parseISO(S.date);
    const t = new Date(d.getFullYear(), d.getMonth() + dir, 1);
    const dim = new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate();
    S.date = iso(new Date(t.getFullYear(), t.getMonth(), Math.min(d.getDate(), dim)));
    S.openMenu = null;
    S.openSubs = null;
    render();
    pageTop(true);
  }

  function wireWeekSwipe() {
    // The strip is a free horizontal scroller: dragging it never changes the
    // selected day. Only tapping a chip does that.
    const strip = $('#weekStrip');
    if (!strip || strip.dataset.wired) return;
    strip.dataset.wired = '1';
    strip.addEventListener('touchmove', e => { e.stopPropagation(); }, { passive: true });
    let raf = 0;
    strip.addEventListener('scroll', () => {
      if (raf) return;
      raf = requestAnimationFrame(() => { raf = 0; syncWeekHead(); });
    }, { passive: true });
    const back = $('#daysToday');
    if (back) back.addEventListener('click', () => {
      if (S.date === TODAY) { centerWeek(); syncWeekHead(); return; }
      S.date = TODAY;
      S.openMenu = null;
      S.openSubs = null;
      render();
    });
  }

  function tasksView() {
    if (isDesk()) return deskView();
    return tasksHead(S.date) + heroMarkup(S.date) + weekMarkup() + tasksMarkup(S.date);
  }

  /* ── desktop: the timer page, ported from the old Where I'm At file ── */
  const DESK_MQ = '(min-width: 900px)';
  function isDesk() { return !!(window.matchMedia && window.matchMedia(DESK_MQ).matches); }

  function deskView() {
    const tasks = tasksOn(TODAY);
    const done = tasks.filter(t => t.done).length;
    const open = tasks.length - done;
    const min = minutesOn(TODAY);
    const g = goal();
    const d = parseISO(TODAY);
    const live = running ? (running.paused ? 'paused' : 'live') : 'ready';
    const cap = running ? 'left in this block' : 'ready when you are';
    return `
    <section class="desk" id="desk" aria-label="Today's focus">
      <header class="desk-head">
        <span class="desk-date">${DOW[d.getDay()]} · ${d.getDate()} ${MONTH[d.getMonth()]}</span>
        <button class="desk-add" data-add="task" aria-label="Add task">${icon('plus')}</button>
      </header>
      <section class="tp" aria-label="Focus timer">
        <div class="tp-top">
          <span class="tp-kicker">Focus block · ${SESSION_MIN} min</span>
          <span class="tp-live ${live}"><i></i>${live}</span>
        </div>
        <div class="tp-row">
          <div class="tp-num">
            <b id="ringNum">${running ? clock(remainingMs()) : SESSION_MIN + ':00'}</b>
            <span id="ringCap">${cap}</span>
          </div>
          <button class="tp-go${running ? ' is-run' : ''}${running && running.paused ? ' is-paused' : ''}" data-act="desk-start" id="cta">
            ${icon(running ? 'chev' : 'play')}
            <span id="ctaLabel">${running ? (running.paused ? 'Paused · ' : 'Back to focus · ') + clock(remainingMs()) : 'Start ' + SESSION_MIN + ' min'}</span>
          </button>
        </div>
        <div class="tp-foot">
          <span>${min} of ${g} min today</span>
          <span>${open ? open + ' left' : tasks.length ? 'all done' : 'no tasks'}</span>
        </div>
      </section>
      ${tomorrowEveningMarkup()}
      ${tasksMarkup(TODAY)}
    </section>`;
  }

  /* ── apps ──────────────────────────────────────────────── */
  function pvFilterBar(kind, open, summary, activeCount, panelHtml) {
    return `<div class="pv-filter${open ? ' open' : ''}">
      <div class="pv-filter-bar" role="button" tabindex="0" data-act="pv-filter-toggle" data-kind="${kind}" aria-expanded="${!!open}">
        <span class="pv-f-summary">${esc(summary)}</span>
        ${activeCount ? `<span class="pv-f-badge">${activeCount}</span>` : ''}
        ${activeCount ? `<button type="button" class="pv-f-clear" data-act="pv-filter-clear" data-kind="${kind}">Clear</button>` : ''}
        <span class="chev">${icon('chev')}</span>
      </div>
      <div class="pv-filter-panel">${panelHtml}</div>
    </div>`;
  }
  function pvChips(items, cur, attr) {
    return `<div class="pv-f-chips">` + items.map(it =>
      `<button type="button" class="pv-f-chip${String(cur) === String(it.value) ? ' on' : ''}" ${attr}="${esc(it.value)}">${esc(it.label)}${it.count != null ? ' · ' + it.count : ''}</button>`).join('') + `</div>`;
  }
  function appMethodOf(a) {
    if (a && a.method) return a.method;
    const sub = String((a && a.sub) || '').toLowerCase();
    if (sub.includes('linkedin')) return 'LinkedIn';
    if (sub.includes('wuzzuf')) return 'Wuzzuf';
    if (sub.includes('mail')) return 'Email';
    if (sub.includes('site') || sub.includes('careers')) return 'Company site';
    return sub ? 'Other' : 'Not set';
  }
  function appTypeOf(a) {
    const t = trackOf((a && a.title) || '');
    return t === 'SOC / Cyber' ? 'SOC' : t === 'IT support' ? 'IT Support' : 'Other';
  }
  function pvAppFollow(id) {
    const a = apps().find(x => String(x.id) === String(id));
    if (!a) return;
    if (!a.followDraft) {
      a.followDraft = 'Hello,\n\nI hope you are well. I applied for the ' + a.title +
        ' role on ' + shortDate(appApplied(a)) + ' and wanted to follow up on my application. ' +
        'I remain very interested in the position and would welcome the chance to discuss how my background fits.\n\nThank you for your time.\n\nBest regards,\n' +
        ((typeof profileName === 'function' && profileName()) || 'Yousef Muhammad');
      a.u = Date.now(); save();
    }
    openSheet('appfollow', { id: a.id });
  }
  function pvAppCopy(id) {
    const a = apps().find(x => String(x.id) === String(id));
    if (!a) return;
    if (!a.followDraft) { pvAppFollow(id); return; }
    copyText(a.followDraft);
  }
  function pvAppFollowDone(id) {
    const a = apps().find(x => String(x.id) === String(id));
    if (!a) return;
    a.log = Array.isArray(a.log) ? a.log : [];
    a.log.push({ at: Date.now(), text: 'Follow-up sent' });
    a.followUpDate = iso(addDays(parseISO(TODAY), 7));
    a.u = Date.now(); save(); render();
    toast('اتسجلت المتابعة، الجاية بعد أسبوع');
  }

  function appsView() {
    if (S.prep) return prepView();
    const all = sortedApps();
    const due = followDueApps(all);
    const needs = all.filter(a => appFollowDue(a) || a.status === 'Interview');
    const awaiting = all.filter(a => a.status === 'Submitted' && !appFollowDue(a));
    const rejected = all.filter(a => a.status === 'Rejected');
    const offers = all.filter(a => a.status === 'Offer');
    const planned = all.filter(a => a.status === 'Planned');
    const methods = ['LinkedIn','Wuzzuf','Email','Company site','Other','Not set'];
    const types = ['SOC','IT Support','Other'];
    const filtered = all.filter(a =>
      (S.appFilter === 'all' || (S.appFilter === 'followup' ? appFollowDue(a) : a.status === S.appFilter)) &&
      (!S.appTrack || appTypeOf(a) === S.appTrack) &&
      (!S.appMethod || appMethodOf(a) === S.appMethod));
    const isFiltered = S.appFilter !== 'all' || S.appTrack || S.appMethod;
    const activeCount = (S.appFilter !== 'all' ? 1 : 0) + (S.appTrack ? 1 : 0) + (S.appMethod ? 1 : 0);
    const summary = isFiltered
      ? [S.appFilter !== 'all' ? (S.appFilter === 'followup' ? 'Follow-up due' : S.appFilter) : '', S.appTrack, S.appMethod].filter(Boolean).join(' · ') + ' · ' + filtered.length
      : 'Filter · status, type, method';
    const panel =
      `<div class="pv-f-group"><b>Status</b>` + pvChips(
        [{value:'all',label:'All',count:all.length},{value:'followup',label:'Follow-up due',count:due.length}]
        .concat(APP_STATUSES.map(st => ({value:st,label:st,count:all.filter(a=>a.status===st).length}))),
        S.appFilter, 'data-filter') + `</div>` +
      `<div class="pv-f-group"><b>Job type</b>` + pvChips(
        [{value:'',label:'All types',count:all.length}].concat(types.map(t=>({value:t,label:t,count:all.filter(a=>appTypeOf(a)===t).length}))),
        S.appTrack, 'data-apptype') + `</div>` +
      `<div class="pv-f-group"><b>Application method</b>` + pvChips(
        [{value:'',label:'All methods',count:all.length}].concat(methods.map(m=>({value:m,label:m,count:all.filter(a=>appMethodOf(a)===m).length}))),
        S.appMethod, 'data-appmethod') + `</div>`;
    const row = a => {
      const k = statusKey(a.status);
      const initial = (a.title || '?').trim().charAt(0).toUpperCase() || '?';
      return `<div class="app-row pv-app-row">
        <button type="button" class="app-open" data-app="${esc(a.id)}">
          <span class="ini">${esc(initial)}</span>
          <span class="app-main"><b dir="auto">${esc(a.title)}</b>
          <small dir="auto">${esc(a.sub || 'No source')}</small></span>
          <span class="st st-${k || 'planned'}"><i></i>${esc(a.status || 'Planned')}</span>
        </button>
        <p class="pv-app-meta">${esc(appTypeOf(a))} · ${esc(appMethodOf(a))} · Applied ${shortDate(appApplied(a))} · Follow up ${shortDate(appFollowUp(a))}${appFollowDue(a) ? ' · due ' + appWaitDays(a) + 'd' : ''}</p>
        <div class="pv-app-actions">
          <button type="button" data-act="pv-app-follow" data-id="${esc(a.id)}">Follow-up draft</button>
          ${a.followDraft ? `<button type="button" data-act="pv-app-copy" data-id="${esc(a.id)}">Copy</button>` : ''}
          ${appFollowDue(a) ? `<button type="button" data-act="pv-app-done-follow" data-id="${esc(a.id)}">Sent ✓</button>` : ''}
          ${a.status === 'Interview' ? `<button type="button" class="prep-btn" data-prep="${esc(a.id)}">Prep</button>` : ''}
        </div>
      </div>`;
    };
    const section = (title, list) => list.length
      ? `<section class="block"><div class="pv-sec-head"><h2>${title}</h2><span class="pv-count">${list.length}</span></div>
         <div class="list-card"><div class="list-stack">${list.map(row).join('')}</div></div></section>` : '';
    const logEntries = [];
    all.forEach(a => (Array.isArray(a.log) ? a.log : []).forEach(e => logEntries.push({ a, e })));
    logEntries.sort((x, y) => (y.e.at || 0) - (x.e.at || 0));
    const before = (store.settings || {}).beforeApply || {};
    const beforeItems = [['cv','CV matches the role'],['dup','Link checked, not a duplicate'],['salary','Salary expectation ready'],['intro','English intro rehearsed']];
    return pageHead('Applications', all.length ? all.length + ' logged' : 'The pipeline is open', 'app', 'Add application')
      + `<div class="pv-overview">
          <button type="button" class="pv-ov" data-filter="all"><b>${all.length}</b><span>Total</span></button>
          <button type="button" class="pv-ov" data-filter="followup"><b>${needs.length}</b><span>Needs you</span></button>
          <button type="button" class="pv-ov" data-filter="Submitted"><b>${awaiting.length}</b><span>Awaiting</span></button>
          <button type="button" class="pv-ov" data-filter="Rejected"><b>${rejected.length}</b><span>Rejected</span></button>
        </div>`
      + pvFilterBar('apps', S.appFilterOpen, summary, activeCount, panel)
      + (isFiltered
          ? (filtered.length ? section(summary, filtered)
              : emptyBlock('No applications here', 'Nothing matches this filter yet. Clear a filter to see more.', '', ''))
          : section('Needs you', needs) + section('Awaiting', awaiting) + section('Offers', offers)
            + section('Rejected', rejected) + section('Planned', planned)
            + (!all.length ? emptyBlock('No applications yet', 'Log the first one and follow-ups will watch themselves.', 'Add application', 'app') : ''))
      + `<section class="block"><div class="pv-sec-head"><h2>Log</h2><span class="pv-count">${logEntries.length}</span></div>
          <div class="card pad">${logEntries.length
            ? logEntries.slice(0, 8).map(({a, e}) => `<p class="pv-log-line"><b dir="auto">${esc(a.title)}</b> · ${esc(e.text || '')} <small>${stamp(e.at)}</small></p>`).join('')
            : '<p class="muted-note">Follow-ups you send will land here.</p>'}</div></section>`
      + `<section class="block"><div class="pv-sec-head"><h2>Before you apply</h2></div>
          <div class="card pad">${beforeItems.map(([k, l]) =>
            `<button type="button" class="pv-check-line${before[k] ? ' on' : ''}" data-before="${k}" aria-pressed="${!!before[k]}"><span>${before[k] ? '✓' : '○'}</span>${l}</button>`).join('')}</div></section>`;
  }

  /* ── interview prep session ────────────────────────────── */
  function startPrep(appId) {
    const a = apps().find(x => String(x.id) === String(appId));
    if (!a) return;
    S.prep = { appId: a.id, queue: prepQueue(a), i: 0, revealed: false, done: false };
    S.tab = 'apps';
    render();
    pageTop(true);
  }

  function prepView() {
    const q = S.prep;
    const a = apps().find(x => String(x.id) === String(q.appId));
    const head = pageHead('Interview prep', a ? a.title : 'Your weakest notes first', null, '');
    const foot = `<div class="quiz-foot"><button type="button" class="nav-btn" data-prep-exit>Back to applications</button></div>`;
    if (!q.queue.length) {
      return head + `<section class="block"><div class="note-card quiz-card">
        <h1 class="viewer-title">Nothing to prep from yet</h1>
        <p class="quiz-hint">Add a Daily note or finish a course item, and this session will gather your weakest material here.</p>
      </div>${foot}</section>`;
    }
    if (q.done || q.i >= q.queue.length) {
      return head + `<section class="block"><div class="note-card quiz-card">
        <h1 class="viewer-title">Prep done</h1>
        <p class="quiz-hint">${q.queue.length} card${q.queue.length === 1 ? '' : 's'} covered, weakest first. Daily grades already moved their next review.</p>
        <button type="button" class="btn-main quiz-reveal" data-prep-again>Go again</button>
      </div>${foot}</section>`;
    }
    const card = q.queue[q.i];
    let label = '', prompt = '', answer = '';
    if (card.kind === 'daily') {
      const it = dailyItems().find(x => String(x.id) === String(card.id));
      if (!it) { q.i += 1; return prepView(); }
      const n = noteShape(it);
      const sr = srOf(it);
      label = topicOf(it) + (sr.lapses ? ` · forgotten ${sr.lapses}×` : srDue(it) ? ' · due' : '');
      prompt = noteQuestion(it, n);
      answer = `${n.def ? `<section class="note-block"><span class="nb-label">What it is</span><p dir="auto">${esc(n.def)}</p></section>` : ''}
          ${n.keyPoints.length ? `<section class="note-block"><span class="nb-label">Key points</span>
            <div class="nb-list">${n.keyPoints.map(pt => `<div class="nb-item"><span class="nb-dot" aria-hidden="true"></span><p class="nb-text" dir="auto">${esc(pt)}</p></div>`).join('')}</div></section>` : ''}
          ${n.example ? `<section class="note-block nb-example"><span class="nb-label">Example</span><p dir="auto">${esc(n.example)}</p></section>` : ''}
          ${n.needsEn ? `<section class="note-block"><p class="nb-pending">No English text for this note yet.</p></section>` : ''}`;
    } else {
      label = card.label || 'Course';
      prompt = card.prompt;
      answer = `<section class="note-block"><p dir="auto">${esc(card.body)}</p></section>`;
    }
    return head + `<section class="block"><div class="note-card quiz-card">
        <span class="viewer-date">${esc(label)} · ${q.i + 1} of ${q.queue.length}</span>
        <h1 class="viewer-title" dir="auto">${esc(prompt)}</h1>
        ${q.revealed ? answer + `
          <div class="sr-grade">
            <button type="button" class="sr-btn forgot" data-prep-grade="forgot">${card.kind === 'daily' ? 'Forgot' : 'Still shaky'}</button>
            <button type="button" class="sr-btn remembered" data-prep-grade="remembered">${card.kind === 'daily' ? 'Remembered' : 'Got it'}</button>
          </div>`
        : `<p class="quiz-hint">Answer out loud, like the interview, then reveal.</p>
          <button type="button" class="btn-main quiz-reveal" data-prep-reveal>Reveal</button>`}
      </div>${foot}</section>`;
  }

  /* ── courses ───────────────────────────────────────────── */
  function pvCourseSource(link) {
    const u = String(link || '').toLowerCase();
    if (/youtube\.com\/playlist|list=/.test(u)) return 'YouTube playlist';
    if (/youtube\.com|youtu\.be/.test(u)) return 'YouTube video';
    if (u.includes('udemy.com')) return 'Udemy';
    if (u.includes('coursera.org')) return 'Coursera';
    return u ? 'Link' : '';
  }
  function pvCourseComposer() {
    const open = !!S.courseAddOpen;
    return `<section class="pv-addtrack${open ? ' open' : ''}">
      <button type="button" class="pv-addtrack-head" data-act="pv-course-add-toggle" aria-expanded="${open}">
        <span>Add a track</span><span class="chev">${icon('chev')}</span></button>
      <div class="pv-addtrack-body">
        <label class="pv-field"><span>Link</span>
          <input class="f-input" id="pvCourseLink" type="url" inputmode="url" autocomplete="off" placeholder="YouTube playlist, Udemy, any link…"></label>
        <p class="pv-src" id="pvCourseSrc"></p>
        <label class="pv-field"><span>Title (optional)</span>
          <input class="f-input" id="pvCourseTitle" type="text" dir="auto" autocomplete="off" placeholder="Course or book name"></label>
        <label class="pv-field"><span>Lessons, one per line</span>
          <textarea class="f-input" id="pvCourseLessons" rows="3" dir="auto" placeholder="Lesson one&#10;Lesson two"></textarea></label>
        <div class="pv-field-row">
          <label class="pv-field"><span>Book pages</span>
            <input class="f-input" id="pvCoursePages" type="number" inputmode="numeric" min="0" placeholder="0"></label>
          <label class="pv-field"><span>Pages / day</span>
            <input class="f-input" id="pvCoursePace" type="number" inputmode="numeric" min="1" value="15"></label>
        </div>
        <label class="pv-field"><span>Companion notes</span>
          <textarea class="f-input" id="pvCourseNotes" rows="2" dir="auto" placeholder="Notes that travel with this track"></textarea></label>
        <label class="pv-check-line"><input type="checkbox" id="pvCourseDaily"> Add to Daily rotation</label>
        <label class="pv-check-line"><input type="checkbox" id="pvCourseFirst" checked> First lesson to today's tasks</label>
        <button type="button" class="btn-main" data-act="pv-course-add">Add track</button>
      </div>
    </section>`;
  }
  function pvAddCourse() {
    const val = id => { const el = document.getElementById(id); return el ? el.value.trim() : ''; };
    const link = safeLink(val('pvCourseLink'));
    const lessons = val('pvCourseLessons').split(/\n+/).map(x => x.trim()).filter(Boolean);
    const pages = Math.max(0, Number(val('pvCoursePages')) || 0);
    let title = val('pvCourseTitle');
    if (!title && link) title = pvCourseSource(link) + ' · ' + hostOf(link);
    if (!title && lessons.length) title = lessons[0];
    if (!title) { toast('حط لينك أو عنوان الأول'); return; }
    const items = lessons.map(t => ({ id: uid(), title: t, done: false }));
    const c = { id: uid(), title, sub: pvCourseSource(link), type: pages ? 'book' : 'video',
      link: link || '', items, pagesTotal: pages, pagesDone: 0,
      bookPace: Math.max(1, Number(val('pvCoursePace')) || 15),
      companionNotes: val('pvCourseNotes'), progress: 0, created: Date.now(), u: Date.now() };
    const dailyEl = document.getElementById('pvCourseDaily');
    if (dailyEl && dailyEl.checked) c.dailyTrack = Date.now();
    courses().unshift(c);
    const firstEl = document.getElementById('pvCourseFirst');
    if (firstEl && firstEl.checked && items.length && typeof addItemToToday === 'function') {
      try { addItemToToday(c.id, items[0].id); } catch (e) {}
    }
    S.courseAddOpen = false;
    S.openCourse = c.id; S.courseId = c.id; S.tab = 'course';
    save(); render(); pageTop(true);
    toast('اتضاف التراك');
  }

  function coursesView() {
    const all = sortedCourses();
    const total = all.length;
    const avg = total ? Math.round(all.reduce((a, c) => a + (coursePct(c)), 0) / total) : 0;
    const active = all.filter(c => (coursePct(c)) > 0 && (coursePct(c)) < 100).length;
    const list = S.courseFilter === 'all' ? all : all.filter(c => (c.type || 'video') === S.courseFilter);
    const featured = S.courseFilter === 'all' ? all.find(c => { const p = coursePct(c); return p > 0 && p < 100; }) : null;

    const featureMarkup = featured ? `<button class="continue" data-course="${esc(featured.id)}">
      <span class="continue-top">
        <span class="continue-ico">${icon('book')}</span>
        <span class="continue-kn">Pick up where you left off</span>
        <span class="continue-pct">${coursePct(featured)}%</span>
      </span>
      <b dir="auto">${esc(featured.title)}</b>
      ${courseLine(featured) ? `<span class="continue-sub" dir="auto">${esc(courseLine(featured))}</span>` : ''}
      <span class="continue-bar"><i style="width:${coursePct(featured)}%"></i></span>
    </button>` : '';

    const tracks = selectedTrackCourses();
    const trackNote = total ? `<section class="track-note"><b>Daily rotation · ${tracks.length} ${tracks.length === 1 ? 'source' : 'sources'}</b><span>${tracks.length ? tracks.map(c => esc(trackLabel(c)) + (courseFinished(c) ? ' (finished)' : '')).join(' · ') : 'Mark any courses Daily.'} One task from each source every day; unfinished work rolls to tomorrow.</span></section>` : '';
    const listMarkup = list.length ? `<div class="list-card"><div class="list-stack">` + list.map(c => {
      const type = c.type || 'video';
      const p = coursePct(c);
      const inTrack = !!c.dailyTrack;
      const finished = courseFinished(c);
      return `<div class="course-row${inTrack ? ' in-track' : ''}">
        <button type="button" class="course-main" data-course="${esc(c.id)}">
          <span class="type-ico ${type}">${icon(type === 'book' ? 'book' : type === 'path' ? 'path' : 'video')}</span>
          <span class="cbody">
            <b dir="auto">${esc(c.title)}</b>
            ${courseLine(c) ? `<small dir="auto">${esc(courseLine(c))}</small>` : ''}
            ${inTrack ? `<small class="track-state">${finished ? 'Finished · no daily task' : 'In daily rotation · ' + esc(trackLabel(c))}</small>` : (finished ? '<small class="track-state finished">Finished</small>' : '')}
            ${courseForecast(c) ? `<small class="course-fc">${esc(courseForecast(c))}</small>` : ''}
            <span class="bar"><i style="width:${p}%"></i></span>
          </span>
          <span class="cpct${p >= 100 ? ' done' : ''}">${p >= 100 ? 'Done' : p + '%'}</span>
          <span class="cchev">${icon('chev')}</span>
        </button>
        <button type="button" class="track-toggle${inTrack ? ' on' : ''}" data-track-toggle="${esc(c.id)}" aria-pressed="${inTrack}" aria-label="${inTrack ? 'Remove from' : 'Add to'} daily rotation">${inTrack ? 'Daily ✓' : '+ Daily'}</button>
      </div>`;
    }).join('') + `</div></div>`
      : emptyBlock(total ? 'Nothing in this shelf' : 'The shelf is empty',
          total ? 'No courses of this type yet.' : 'Add the first course you are working through.',
          total ? '' : 'Add course', total ? '' : 'course');

    return pageHead('Courses', total ? `${active} in progress · ${avg}% average` : 'Books, videos, and paths', null, '')
      + pvCourseComposer()
      + featureMarkup
      + trackNote
      + (total ? `<div class="pills-wrap">${railChips([{ value: 'all', label: 'All' }, { value: 'video', label: 'Videos' }, { value: 'book', label: 'Books' }, { value: 'path', label: 'Paths' }], S.courseFilter, 'ctype')}</div>` : '')
      + listMarkup;
  }

  /* ── drafts ────────────────────────────────────────────── */
  function pvNewDraftCat() {
    const name = (window.prompt('Category name') || '').trim().slice(0, 24);
    if (!name) return;
    store.settings = store.settings || {};
    const cats = store.settings.draftCats || (store.settings.draftCats = []);
    if (!pvAllDraftCats().includes(name)) cats.push(name);
    S.draftCat = name;
    save(); render();
  }
  function pvDraftToDaily(id) {
    const d = drafts().find(x => String(x.id) === String(id));
    if (!d) return;
    dailyItems().push({ id: uid(), title: d.name || 'Draft', sub: pvDraftCatOf(d),
      body: [d.name, d.note, d.link].filter(Boolean).join('\n'),
      date: TODAY, created: Date.now(), u: Date.now(),
      sr: { due: TODAY, interval: 0, ease: 2.5, reps: 0, lapses: 0, reviews: 0, last: 0 } });
    d.archivedAt = Date.now(); d.u = Date.now();
    save(); render();
    toast('راحت Daily واتأرشفت من الدرافتس');
  }

  function draftsView() {
    const all = sortedDrafts();
    const active = all.filter(d => !d.archivedAt);
    const archived = all.filter(d => d.archivedAt);
    const base = S.draftArchived ? archived : active;
    const cats = pvAllDraftCats();
    let filtered = S.draftCat === 'all' ? base.slice() : base.filter(d => pvDraftCatOf(d) === S.draftCat);
    const sort = S.draftSort || 'pinned';
    if (sort === 'newest') filtered.sort((a, b) => (b.u || b.at || 0) - (a.u || a.at || 0));
    else if (sort === 'oldest') filtered.sort((a, b) => (a.u || a.at || 0) - (b.u || b.at || 0));
    else if (sort === 'name') filtered.sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
    const activeCount = (S.draftCat !== 'all' ? 1 : 0) + (sort !== 'pinned' ? 1 : 0);
    const summary = (S.draftCat === 'all' ? 'All categories' : S.draftCat) + ' · ' +
      ({pinned:'Pinned first',newest:'Newest',oldest:'Oldest',name:'Name'})[sort] + ' · ' + filtered.length;
    const panel =
      `<div class="pv-f-group"><b>Category</b>` + pvChips(
        [{value:'all',label:'All',count:base.length}].concat(cats.map(c => ({value:c,label:c,count:base.filter(d=>pvDraftCatOf(d)===c).length}))),
        S.draftCat, 'data-cat') +
      `<button type="button" class="pv-f-chip" data-act="pv-draft-cat-new">+ Category</button></div>` +
      `<div class="pv-f-group"><b>Sort</b>` + pvChips(
        [{value:'pinned',label:'Pinned first'},{value:'newest',label:'Newest'},{value:'oldest',label:'Oldest'},{value:'name',label:'Name'}],
        sort, 'data-draftsort') + `</div>`;
    const grid = filtered.length ? `<div class="drafts-grid">` + filtered.map(d => {
      const initial = (d.name || '·').trim().charAt(0).toUpperCase() || '·';
      const cat = pvDraftCatOf(d);
      return `<div class="pv-draft-wrap">
        <button class="draft${d.archivedAt ? ' is-archived' : ''}" data-draft="${esc(d.id)}">
          <span class="draft-thumb ${catClass(cat)}">
            ${draftImg(d) ? `<img src="${esc(draftImg(d))}" alt="" loading="lazy">` : `<span class="init">${esc(initial)}</span>`}
            <span class="draft-cat">${esc(cat)}</span>
            ${d.pinned ? '<span class="draft-pin" aria-label="Pinned">📌</span>' : ''}
          </span>
          <span class="draft-body">
            <span class="draft-name" dir="auto">${esc(en(d.name) || 'Untitled')}</span>
            ${d.note ? `<span class="draft-note" dir="auto">${esc(d.note)}</span>` : ''}
            <span class="draft-meta"><span>${stamp(d.u || d.at)}</span>${safeLink(d.link) ? `<span class="draft-link">${icon('link')}${esc(hostOf(d.link))}</span>` : ''}</span>
          </span>
        </button>
        ${d.archivedAt ? '' : `<button type="button" class="pv-draft-daily" data-act="pv-draft-daily" data-id="${esc(d.id)}">To Daily</button>`}
      </div>`;
    }).join('') + `</div>`
      : emptyBlock(S.draftArchived ? 'Nothing archived' : (active.length ? 'Nothing in this category' : 'No drafts yet'),
          S.draftArchived ? 'Archived things live here, restorable any time.' : 'Save anything: study, buy, later, ideas, career.',
          (!S.draftArchived && !active.length) ? 'Save draft' : '', (!S.draftArchived && !active.length) ? 'draft' : '');
    return pageHead('Drafts', active.length ? active.length + ' kept' : 'Your vault for everything', 'draft', 'Save draft')
      + `<div class="pv-overview pv-overview-3">
          <div class="pv-ov"><b>${active.length}</b><span>Kept</span></div>
          <div class="pv-ov"><b>${active.filter(d => d.pinned).length}</b><span>Pinned</span></div>
          <div class="pv-ov"><b>${archived.length}</b><span>Archived</span></div>
        </div>`
      + pvFilterBar('drafts', S.draftFilterOpen, summary, activeCount, panel)
      + `<div class="draft-archive-row"><button type="button" class="draft-archive-toggle${S.draftArchived ? ' on' : ''}" data-draft-archive>${S.draftArchived ? '← Back to kept things' : 'Archived · ' + archived.length}</button></div>`
      + `<section class="block"><div class="pv-sec-head"><h2>${S.draftArchived ? 'Archived' : 'Kept things'}</h2><span class="pv-count">${filtered.length}</span></div>
         <div class="drafts-wrap">${grid}</div></section>`;
  }

  /* ── daily ─────────────────────────────────────────────── */
  function quizView() {
    const q = S.quiz;
    const it = dailyItems().find(x => String(x.id) === String(q.queue[q.i]));
    if (!it) { S.quiz = null; return dailyView(); }
    const n = noteShape(it);
    const sr = srOf(it);
    const head = pageHead('Daily', `Review ${q.i + 1} of ${q.queue.length}`, 'daily', 'Add note');
    const card = `<section class="block"><div class="note-card quiz-card flashcard ${topicClass(topicOf(it))}">
        <span class="viewer-date">${esc(topicOf(it))}${sr.lapses ? ` · forgotten ${sr.lapses}×` : ''}</span>
        <h1 class="viewer-title" dir="auto">${esc(noteQuestion(it, n))}</h1>
        ${q.revealed ? `
          ${n.def ? `<section class="note-block"><span class="nb-label">What it is</span><p dir="auto">${esc(n.def)}</p></section>` : ''}
          ${n.keyPoints.length ? `<section class="note-block"><span class="nb-label">Key points</span>
            <div class="nb-list">${n.keyPoints.map(pt => `<div class="nb-item"><span class="nb-dot" aria-hidden="true"></span><p class="nb-text" dir="auto">${esc(pt)}</p></div>`).join('')}</div></section>` : ''}
          ${n.example ? `<section class="note-block nb-example"><span class="nb-label">Example</span><p dir="auto">${esc(n.example)}</p></section>` : ''}
          ${n.needsEn ? `<section class="note-block"><p class="nb-pending">No English text for this note yet.</p></section>` : ''}
          <div class="sr-grade">
            <button type="button" class="sr-btn forgot" data-quiz-grade="forgot">Forgot</button>
            <button type="button" class="sr-btn remembered" data-quiz-grade="remembered">Remembered</button>
          </div>`
        : `<p class="quiz-hint">Say the definition in your head, then reveal it.</p>
          <button type="button" class="btn-main quiz-reveal" data-quiz-reveal>Reveal</button>`}
      </div>
      <div class="quiz-foot"><button type="button" class="nav-btn" data-quiz-exit>Exit review</button></div>
    </section>`;
    return head + card;
  }

  function pvDailyClose() {
    const el = document.getElementById('pvDayLine');
    const line = el ? el.value.trim() : '';
    store.settings = store.settings || {};
    const closes = store.settings.dayCloses || (store.settings.dayCloses = {});
    closes[TODAY] = { line, at: Date.now(), studied: studiedMin() };
    save(); render();
    toast('اليوم اتقفل، برافو');
  }

  function dailyView() {
    if (S.quiz && S.quiz.queue && S.quiz.i < S.quiz.queue.length) return quizView();
    if (S.quiz) S.quiz = null;
    const all = dailyNotes();
    const due = dueNotes();
    const piles = { due: [], weak: [], learning: [], mastered: [] };
    all.forEach(it => { const k = noteState(it).key; if (piles[k]) piles[k].push(it); });
    const mood = duckMoodFor({ studied: studiedMin(), goal: goal(), running: !!(running || store.live),
      healthKind: healthDay() ? healthDay().kind : '', sleepMin: healthState && healthState.sleepMin });
    const hd = healthDay();
    const verdict = studiedMin() >= goal() ? 'هدف النهارده خلص، يومك محسوب.'
      : due.length ? 'عندك ' + due.length + ' نوت مستنية، أضعف واحدة الأول.'
      : 'يوم هادي، خطوة واحدة تكفي.';
    const state = S.dailyState || '';
    const shown = state ? (piles[state] || []) : all;
    const rowFor = it => {
      const n = noteShape(it);
      const line = n.def || n.keyPoints[0] || '';
      const topic = topicOf(it);
      return `<button type="button" class="daily-card ${topicClass(topic)}" data-daily="${esc(it.id)}">
        <span class="dc-top"><span class="dc-topic">${esc(topic)}</span><span class="dc-date">${esc(n.date)}</span>${noteBadge(it)}</span>
        <b dir="auto">${esc(n.term)}</b>
        ${line ? `<small dir="auto">${esc(line)}</small>` : ''}
      </button>`;
    };
    const rot = selectedTrackCourses();
    const rotTasks = tasksOn(TODAY).filter(t => t && (t.trackCourseId || t.feedId));
    const closes = (store.settings || {}).dayCloses || {};
    const closeDays = Object.keys(closes).sort().reverse().slice(0, 7);
    return pageHead('Daily', all.length + ' notes · ' + due.length + ' due', 'daily', 'Add note')
      + `<section class="pv-zone pv-verdict">
          <img class="pv-verdict-duck" src="${duckMoodImg(mood)}" alt="">
          <div class="pv-verdict-mid">
            <span class="pv-duck-state" dir="rtl">${esc(DUCK_MOOD_AR[mood] || '')}${hd ? ' · ' + esc(hd.line) : ''}</span>
            <p class="pv-verdict-line" dir="rtl">${esc(verdict)}</p>
            <small>Studied ${fmtStudied(studiedMin())} of ${fmtStudied(goal())}</small>
          </div>
          <button type="button" class="pv-plan-btn" data-act="pv-rescue" dir="rtl">${S.rescue ? 'رجوع' : 'إنقاذ اليوم'}</button>
        </section>`
      + `<section class="block pv-zone"><div class="pv-sec-head"><h2>Recall</h2>
          <span class="pv-count">${due.length} due</span></div>
          <div class="pv-piles">
            ${[['due','Due'],['weak','Weak'],['learning','Learning'],['mastered','Mastered']].map(([k,l]) =>
              `<button type="button" class="pv-pile${state === k ? ' on' : ''}" data-dailystate="${k}"><b>${piles[k].length}</b><span>${l}</span></button>`).join('')}
          </div>
          <div class="pv-zone-actions">
            <button type="button" class="btn-main" data-quiz-start${due.length ? '' : ' disabled'}>Start review · weakest first</button>
            ${state ? '<button type="button" class="btn-ghost" data-dailystate="">All</button>' : ''}
          </div>
          ${shown.length ? `<div class="daily-cards">${shown.map(rowFor).join('')}</div>`
            : emptyBlock(all.length ? 'Nothing in this pile' : 'No notes yet',
                all.length ? 'Try another pile.' : 'Write the first thing worth keeping.',
                all.length ? '' : 'Add note', all.length ? '' : 'daily')}
        </section>`
      + `<section class="block pv-zone"><div class="pv-sec-head"><h2>Rotation</h2>
          <span class="pv-count">${rot.length} ${rot.length === 1 ? 'source' : 'sources'}</span></div>
          <div class="card pad">
            ${rotTasks.length ? rotTasks.map(t => `<p class="pv-rot-line"><span>${t.done ? '✓' : '○'}</span><b dir="auto">${esc(tTitle(t))}</b></p>`).join('')
              : '<p class="muted-note">No rotation tasks today yet.</p>'}
            ${rot.length ? rot.map(c => `<p class="pv-rot-line"><span>↻</span><b dir="auto">${esc(trackLabel(c))}</b><small>${coursePct(c)}%</small></p>`).join('')
              : '<p class="muted-note">Mark any courses Daily and they feed one task each, every day.</p>'}
          </div></section>`
      + `<section class="block pv-zone"><div class="pv-sec-head"><h2>Close the day</h2></div>
          <div class="card pad">
            <label class="pv-field"><span>One line about today</span>
              <input class="f-input" id="pvDayLine" type="text" dir="auto" maxlength="120"
                value="${esc((closes[TODAY] || {}).line || '')}" placeholder="What did today teach you?"></label>
            <button type="button" class="btn-main" data-act="pv-daily-close">Close today</button>
            ${closeDays.length ? closeDays.map(d => `<p class="pv-log-line"><b>${shortDate(d)}</b> · <span dir="auto">${esc(closes[d].line || '')}</span> <small>${fmtStudied(closes[d].studied || 0)}</small></p>`).join('') : ''}
            <button type="button" class="btn-ghost" data-nav="history">Session history</button>
          </div>
          ${weeklyReviewMarkup()}
        </section>`;
  }

  /* ── profile / settings ────────────────────────────────── */
  function profileName() {
    const fromPrefs = (prefs.name || '').trim();
    if (fromPrefs) return fromPrefs;
    const fromStore = store && store.settings && typeof store.settings.name === 'string'
      ? store.settings.name.trim() : '';
    if (fromStore) return fromStore;
    return 'Yousef';
  }

  function focusByDay() {
    const map = {};
    (store.sessions || []).forEach(s => {
      const d = dayOf(s.date);
      if (!d) return;
      const secs = sessionSecs(s);
      if (secs <= 0) return;
      map[d] = (map[d] || 0) + secs;
    });
    /* the stretch still being sat belongs in today's stats now, not only
       after pause/stop writes it; liveSegMin is exactly the unwritten part,
       so committed segments are never counted twice */
    const liveSecs = Math.round(liveSegMin() * 60);
    if (liveSecs > 0) map[TODAY] = (map[TODAY] || 0) + liveSecs;
    return map;
  }

  const fmtDur = secs => {
    const m = Math.round(secs / 60);
    if (m < 60) return m + 'm';
    const h = Math.floor(m / 60);
    const r = m % 60;
    return r ? h + 'h ' + r + 'm' : h + 'h';
  };

  function heatGrid(weeks, metric) {
    const today = parseISO(TODAY);
    const dow = (today.getDay() + 6) % 7;
    const end = addDays(today, 6 - dow);
    const start = addDays(end, -(weeks * 7 - 1));
    const byDay = focusByDay();
    const cells = [];
    let max = 0;
    for (let i = 0; i < weeks * 7; i++) {
      const d = addDays(start, i);
      const ds = iso(d);
      let v = -1;
      if (ds <= TODAY) {
        if (metric === 'focus') v = Math.round((byDay[ds] || 0) / 60);
        else if (metric === 'study') v = tasksOn(ds).filter(t => t.done && t.tag && t.tag !== 'General').length;
        else v = tasksOn(ds).filter(t => t.done).length;
        if (v > max) max = v;
      }
      cells.push({ ds, v });
    }
    const lvlOf = v => {
      if (v < 0) return 'x';
      if (!v) return 0;
      if (max <= 0) return 1;
      if (v <= max * 0.25) return 1;
      if (v <= max * 0.5) return 2;
      if (v <= max * 0.8) return 3;
      return 4;
    };
    const cols = [];
    const months = [];
    let lastMonth = -1;
    for (let w = 0; w < weeks; w++) {
      const first = parseISO(cells[w * 7].ds);
      if (first.getMonth() !== lastMonth) {
        lastMonth = first.getMonth();
        months.push({ w, label: MONTH[lastMonth] });
      }
      const col = [];
      for (let k = 0; k < 7; k++) {
        const c = cells[w * 7 + k];
        col.push(c.v < 0
          ? `<span class="hm-c lx" aria-hidden="true"></span>`
          : `<button type="button" class="hm-c l${lvlOf(c.v)}${S.profileDay === c.ds ? ' sel' : ''}" data-hm-day="${c.ds}" title="${c.ds}${c.v > 0 ? ' · ' + c.v : ''}" aria-label="Show ${c.ds} details" aria-pressed="${S.profileDay === c.ds}"></button>`);
      }
      cols.push(`<span class="hm-w">${col.join('')}</span>`);
    }
    const monthRow = `<div class="hm-months">${months.map(m => `<span style="left:${(m.w / weeks) * 100}%">${m.label}</span>`).join('')}</div>`;
    return { grid: `<div class="hm-scroll"><div class="hm">${cols.join('')}</div>${monthRow}</div>`, months };
  }


  /* profile insights: longest run, goal-day rate, best hour, month trend.
     All derived from the same sessions/tasks the rest of the page reads. */
  function profileInsights(byDay) {
    const kept = ds => (byDay[ds] || 0) > 0 || isFrozen(ds) || allTicked(ds);
    let longest = 0, run = 0;
    for (let i = 729; i >= 0; i--) {
      const ds = iso(addDays(parseISO(TODAY), -i));
      if (kept(ds)) { run++; if (run > longest) longest = run; } else run = 0;
    }
    const focusDays = Object.keys(byDay).filter(d => byDay[d] > 0).sort();
    let goalPct = 0, goalHit = 0, goalSpan = 0;
    if (focusDays.length) {
      const first = focusDays[0];
      const spanAll = Math.round((parseISO(TODAY) - parseISO(first)) / 86400000) + 1;
      goalSpan = Math.max(1, Math.min(30, spanAll));
      const need = goal() * 60;
      for (let i = goalSpan - 1; i >= 0; i--) {
        const ds = iso(addDays(parseISO(TODAY), -i));
        if ((byDay[ds] || 0) >= need) goalHit++;
      }
      goalPct = Math.round(goalHit / goalSpan * 100);
    }
    const byHour = new Array(24).fill(0);
    (store.sessions || []).forEach(x => {
      const start = Number(x && x.start) || 0;
      const secs = sessionSecs(x);
      if (!start || secs <= 0) return;
      byHour[new Date(start).getHours()] += secs;
    });
    let bestHour = -1, bestHourSecs = 0;
    byHour.forEach((v, h) => { if (v > bestHourSecs) { bestHourSecs = v; bestHour = h; } });
    const hourLabel = h => h < 0 ? '—' : ((h % 12) || 12) + ' ' + (h < 12 ? 'AM' : 'PM');
    const todayD = parseISO(TODAY);
    const monthSecs = (y, m, uptoDay) => Object.keys(byDay).reduce((a, ds) => {
      const d = parseISO(ds);
      return (d.getFullYear() === y && d.getMonth() === m && d.getDate() <= uptoDay) ? a + byDay[ds] : a;
    }, 0);
    const prevM = new Date(todayD.getFullYear(), todayD.getMonth() - 1, 1);
    const thisMonth = monthSecs(todayD.getFullYear(), todayD.getMonth(), todayD.getDate());
    const lastMonth = monthSecs(prevM.getFullYear(), prevM.getMonth(), todayD.getDate());
    let monthLine = 'No focus yet this month';
    if (thisMonth || lastMonth) {
      if (!lastMonth) monthLine = fmtDur(thisMonth) + ' this month · new start';
      else {
        const pct = Math.round((thisMonth - lastMonth) / lastMonth * 100);
        monthLine = fmtDur(thisMonth) + ' vs ' + fmtDur(lastMonth) + ' · ' +
          (pct === 0 ? 'same pace' : (pct > 0 ? pct + '% up' : Math.abs(pct) + '% down'));
      }
    }
    return { longest, goalPct, goalHit, goalSpan, bestHourLabel: hourLabel(bestHour), bestHourSecs, monthLine };
  }

  function profileInsightsMarkup(ins) {
    return `<div class="g4 pr-insights">
      <div class="g4-cell"><b>${ins.longest} ${ins.longest === 1 ? 'day' : 'days'}</b><span>Longest streak</span></div>
      <div class="g4-cell"><b>${ins.goalSpan ? ins.goalPct + '%' : '—'}</b><span>Goal days${ins.goalSpan ? ' · ' + ins.goalHit + '/' + ins.goalSpan : ''}</span></div>
      <div class="g4-cell"><b>${ins.bestHourLabel}</b><span>Best study hour${ins.bestHourSecs ? ' · ' + fmtDur(ins.bestHourSecs) : ''}</span></div>
      <div class="g4-cell"><b class="pr-month">${esc(ins.monthLine.split(' · ')[0])}</b><span>This month vs last${ins.monthLine.includes(' · ') ? ' · ' + esc(ins.monthLine.split(' · ').slice(1).join(' · ')) : ''}</span></div>
    </div>`;
  }

  function profileDayMarkup(byDay) {
    const ds = S.profileDay;
    if (!ds || ds > TODAY) return '<p class="hm-hint">Tap a day for its details.</p>';
    const tasks = tasksOn(ds).filter(t => t && !t.skipped && !isDayMarker(t));
    const done = tasks.filter(t => t.done);
    const sess = sessionsOn(ds).length;
    const status = dayStatus(ds);
    return `<div class="hm-detail" role="status">
      <b>${esc(shortDate(ds))}${ds === TODAY ? ' · Today' : ''}</b>
      <span>${fmtDur(byDay[ds] || 0)} focused · ${sess} session${sess === 1 ? '' : 's'} · ${done.length}/${tasks.length} tasks done${status ? ' · ' + status : ''}</span>
      ${done.length ? `<small dir="auto">${done.slice(0, 3).map(t => esc(tTitle(t))).join(' · ')}${done.length > 3 ? ' · +' + (done.length - 3) + ' more' : ''}</small>` : ''}
    </div>`;
  }

  function courseNextLine(c) {
    const pagesTotal = Number(c && c.pagesTotal) || 0;
    if (pagesTotal > 0) {
      const done = Math.min(pagesTotal, Number(c.pagesDone) || 0);
      return done >= pagesTotal ? 'Finished' : 'Next: pages ' + (done + 1) + '–' + Math.min(pagesTotal, done + 15);
    }
    const items = courseItems(c);
    const next = items.find(i => !i.done);
    if (next) return 'Next: ' + en(next.title);
    return items.length ? 'Finished' : courseLine(c);
  }

  function profileCourseRows(rows) {
    return rows.map(c => {
      const pc = coursePct(c);
      return `<button class="course-prog" data-course="${esc(c.id)}">
        <span class="cp-ring" style="--p:${pc}%"><b>${pc}</b></span>
        <span class="cp-name"><b dir="auto">${esc(en(c.title))}</b><small dir="auto">${esc(courseNextLine(c))}</small></span>
        ${icon('chev')}
      </button>`;
    }).join('');
  }

  function profileAppButtons(appCount) {
    const cell = (filter, n, label) => `<button type="button" class="app-cell" data-profile-app="${filter}" aria-label="Show ${label} applications"><b>${n}</b><span>${label}</span></button>`;
    return `<div class="app3 four">
      ${cell('Submitted', appCount('submitted') + appCount('applied'), 'Submitted')}
      ${cell('Interview', appCount('interview'), 'Interview')}
      ${cell('Offer', appCount('offer'), 'Offer')}
      ${cell('Rejected', appCount('rejected'), 'Rejected')}
    </div>`;
  }

  function profileAboutRow(key, label, val) {
    return `<div class="ab-row">
      <button type="button" class="ab-main" data-edit="${key}">
        <span class="ab-lbl">${esc(label)}</span>
        <span class="ab-val" dir="auto">${esc(val || 'Add')}</span>
        ${icon('chev')}
      </button>
      ${val ? `<button type="button" class="ab-copy" data-copy-about="${key}" aria-label="Copy ${esc(label)}">Copy</button>` : ''}
    </div>`;
  }

  function shareProfileCard() {
    const byDay = focusByDay();
    const total = Object.keys(byDay).reduce((a, d) => a + byDay[d], 0);
    const ins = profileInsights(byDay);
    const st = streak();
    const done = store.tasks.filter(t => t.done).length;
    const W = 900, H = 1350;
    const cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    const g = cv.getContext('2d');
    const grad = g.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#fff7ea'); grad.addColorStop(1, '#dbe8f7');
    g.fillStyle = grad; g.fillRect(0, 0, W, H);
    g.fillStyle = '#2f3b4a'; g.font = '600 22px Sora, system-ui, sans-serif';
    g.textAlign = 'left'; g.fillText('• PROFILE', 60, 82);
    g.textAlign = 'right'; g.fillText(shareDateLabel(), W - 60, 82);
    g.textAlign = 'center'; g.fillStyle = '#1f2d40';
    g.font = '700 120px Sora, system-ui, sans-serif';
    g.fillText(shareTotalText(total), W / 2, 290);
    g.fillStyle = '#7b8798'; g.font = '600 22px Sora, system-ui, sans-serif';
    g.fillText('TOTAL FOCUS', W / 2, 335);
    const finish = () => {
      g.fillStyle = '#d9701f'; g.font = '700 54px Caveat, "Segoe Script", cursive';
      g.fillText(profileName() + ' — where i’m at', W / 2, 1010);
      g.fillStyle = '#1f2d40'; g.font = '700 40px Sora, system-ui, sans-serif';
      g.fillText(String(st), 200, 1170);
      g.fillText(String(ins.longest), W / 2, 1170);
      g.fillText(String(done), W - 200, 1170);
      g.fillStyle = '#7b8798'; g.font = '600 18px Sora, system-ui, sans-serif';
      g.fillText('DAY STREAK', 200, 1205);
      g.fillText('LONGEST', W / 2, 1205);
      g.fillText('TASKS DONE', W - 200, 1205);
      cv.toBlob(blob => {
        if (!blob) { toast('Could not make the image'); return; }
        const file = new File([blob], 'where-im-at-profile.png', { type: 'image/png' });
        if (navigator.canShare && navigator.canShare({ files: [file] }) && navigator.share) {
          navigator.share({ files: [file], title: "Where I'm At" }).catch(err => {
            if (!err || err.name !== 'AbortError') downloadBlob(blob, 'where-im-at-profile.png');
          });
        } else downloadBlob(blob, 'where-im-at-profile.png');
      }, 'image/png');
    };
    const img = new Image();
    img.onload = () => {
      const w = 460, h = Math.round(img.height * (w / img.width));
      g.drawImage(img, (W - w) / 2, 430, w, h);
      finish();
    };
    img.onerror = finish;
    img.src = 'assets/duck/duck-tired.webp';
  }

  /* profile as it was before the desktop work: mobile keeps exactly this */
  /* ── distraction log ─────────────────────────────────────
     One tap in focus, no pause: reason chip + optional words, stamped with
     the day and the running session so Profile can name the biggest one. */
  const DISTRACT_REASONS = ['Phone', 'People', 'Noise', 'Tired', 'Thoughts', 'Other'];
  const currentSessionId = () => running ? String(running.sid || '') : (store.live && store.live.id ? String(store.live.id) : '');
  function distractions() {
    if (!Array.isArray(store.distractions)) store.distractions = [];
    return store.distractions;
  }
  function distractionButtonMarkup() {
    const todayN = distractions().filter(x => x && x.date === TODAY).length;
    return `<button type="button" class="fround distract-icon" data-fact="distract-open" aria-label="Log distraction${todayN ? ' (' + todayN + ' today)' : ''}" title="Log distraction">
      <svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13 2 4.5 13.5H11L9.5 22 19 10h-6.5L13 2z"/></svg>${todayN ? `<span class="distract-count">${todayN}</span>` : ''}
    </button>`;
  }
  function distractionPanelMarkup() {
    if (!S.distractOpen) return '';
    return `<div class="distract-panel" role="group" aria-label="Log a distraction">
        <p>What pulled you away? <small>The session keeps running.</small></p>
        <div class="distract-chips">${DISTRACT_REASONS.map(r =>
          `<button type="button" class="distract-chip${S.distractReason === r ? ' on' : ''}" data-fact="distract-chip" data-reason="${esc(r)}" aria-pressed="${S.distractReason === r}">${esc(r)}</button>`).join('')}</div>
        <input class="distract-note" id="distractNote" type="text" dir="auto" maxlength="80" autocomplete="off" placeholder="Optional · a few words" aria-label="Distraction note">
        <div class="distract-acts">
          <button type="button" class="distract-cancel" data-fact="distract-cancel">Cancel</button>
          <button type="button" class="distract-save" data-fact="distract-save">Log it</button>
        </div>
      </div>`;
  }
  function logDistraction(reason, note) {
    const r = DISTRACT_REASONS.includes(reason) ? reason : 'Other';
    const now = Date.now();
    distractions().push({
      id: uid(), at: now, date: TODAY,
      sessionId: currentSessionId(),
      taskId: running ? (running.taskId || null) : ((store.live && store.live.taskId) || null),
      reason: r, note: String(note || '').trim().slice(0, 80), u: now
    });
    S.distractOpen = false;
    S.distractReason = '';
    save();
    renderFocus();
    toast('Logged · back to it');
  }
  function distractionSummaryMarkup() {
    const from = iso(addDays(parseISO(TODAY), -6));
    const week = distractions().filter(x => x && x.date >= from && x.date <= TODAY);
    const byReason = {};
    week.forEach(x => { const r = DISTRACT_REASONS.includes(x.reason) ? x.reason : 'Other'; byReason[r] = (byReason[r] || 0) + 1; });
    const top = Object.keys(byReason).sort((a, b) => byReason[b] - byReason[a])[0] || '';
    const todayN = week.filter(x => x.date === TODAY).length;
    return `<div class="distract-sum">
      <span class="ds-ico">${icon('bell')}</span>
      <span class="ds-txt"><b>${top ? 'Biggest distraction: ' + esc(top) : 'No distractions logged'}</b>
      <small>${week.length ? week.length + ' in the last 7 days' + (todayN ? ' · ' + todayN + ' today' : '') + (top ? ' · ' + esc(top) + ' ×' + byReason[top] : '') : 'Log one from the focus screen when something pulls you away.'}</small></span>
    </div>`;
  }


  /* ── quick capture, watch control, session quality, time picker ── */
  function captureParse(raw) {
    const text = String(raw || '').trim();
    const link = (text.match(/https?:\/\/[^\s]+/) || [null])[0];
    const lines = text.split(/\n+/).map(x => x.trim()).filter(Boolean);
    const title = (lines[0] || (link ? hostOf(link) : '')).replace(link || '', '').trim().slice(0, 120) || (link ? hostOf(link) : 'Quick capture');
    return { text, link, title };
  }
  function sheetMarkupCapture() {
    const dest = (S.sheet && S.sheet.dest) || 'task';
    const text = (S.sheet && S.sheet.text) || '';
    return sheetTitle('Quick capture') + `
      <p class="f-hint">Say it in Arabic, or pick a screenshot. Text and links are pulled out, then you choose where it goes.</p>
      <div class="capture-acts">
        <button type="button" class="btn-main" data-act="capture-voice">🎙 Speak</button>
        <button type="button" class="btn-ghost" data-act="capture-shot">🖼 Screenshot</button>
        <input type="file" id="captureFile" accept="image/*" hidden>
      </div>
      ${S.sheet && S.sheet.photo ? `<img class="capture-img" src="${S.sheet.photo}" alt="Screenshot">` : ''}
      ${S.sheet && S.sheet.status ? `<p class="f-hint">${esc(S.sheet.status)}</p>` : ''}
      <label class="f-label" for="captureText">Text</label>
      <textarea class="f-input f-area" id="captureText" rows="5" dir="auto" placeholder="قول أو اكتب هنا…">${esc(text)}</textarea>
      <div class="capture-dests" role="tablist" aria-label="Save to">
        ${[['task','Task'],['draft','Draft'],['daily','Daily note']].map(([v,l]) => `<button type="button" class="f-chip${dest===v?' on':''}" data-cap-dest="${v}">${l}</button>`).join('')}
      </div>
      <div class="sheet-foot"><button type="button" class="btn-main" data-act="capture-save">Save</button></div>`;
  }
  async function captureVoice() {
    const setText = t => { if (!S.sheet) return; S.sheet.text = String(t || '').trim(); S.sheet.status = S.sheet.text ? 'Heard you. Check it, then save.' : 'Nothing heard.'; renderSheet(); };
    const cap = capPlugin('Capture');
    if (cap && cap.speech) {
      try { if (S.sheet) { S.sheet.status = 'Listening… speak Arabic'; renderSheet(); } const r = await cap.speech({ lang: 'ar-EG' }); setText(r && r.text); return; }
      catch (e) { if (S.sheet) { S.sheet.status = 'Voice was cancelled or unavailable. Type it instead.'; renderSheet(); } return; }
    }
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { toast('Voice is not available here'); return; }
    const rec = new SR(); rec.lang = 'ar-EG'; rec.interimResults = false;
    rec.onresult = e => setText(e.results && e.results[0] && e.results[0][0] && e.results[0][0].transcript);
    rec.onerror = () => { if (S.sheet) { S.sheet.status = 'Voice failed. Type it instead.'; renderSheet(); } };
    try { rec.start(); if (S.sheet) { S.sheet.status = 'Listening… speak Arabic'; renderSheet(); } } catch (e) {}
  }
  function captureScreenshot(file) {
    const reader = new FileReader();
    reader.onload = async () => {
      if (!S.sheet) return;
      S.sheet.photo = String(reader.result || '');
      S.sheet.status = 'Reading the screenshot…';
      renderSheet();
      let text = '';
      const cap = capPlugin('Capture');
      try {
        if (cap && cap.ocr) { const r = await cap.ocr({ data: S.sheet.photo }); text = (r && r.text) || ''; }
        else if (window.TextDetector) {
          const img = new Image(); await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = S.sheet.photo; });
          const blocks = await new window.TextDetector().detect(img);
          text = (blocks || []).map(b => b.rawValue).filter(Boolean).join('\n');
        }
      } catch (e) {}
      if (!S.sheet) return;
      if (text.trim()) { S.sheet.text = text.trim(); S.sheet.status = 'Text pulled from the screenshot. Check it, then save.'; }
      else { S.sheet.dest = 'draft'; S.sheet.status = 'No readable text found, so this will save as a Draft photo. Add words if you want.'; }
      renderSheet();
    };
    reader.readAsDataURL(file);
  }
  function saveCapture() {
    const raw = ($('#captureText') || {}).value || (S.sheet && S.sheet.text) || '';
    const photo = (S.sheet && S.sheet.photo) || '';
    const dest = (S.sheet && S.sheet.dest) || 'task';
    const parsed = captureParse(raw);
    if (!parsed.text && !photo) { toast('Say, write, or pick a screenshot first'); return; }
    if (dest === 'task') {
      store.tasks.push({ id: uid(), title: parsed.title, tag: 'General', date: TODAY, notes: parsed.text, done: false, subs: [], prio: 'medium', est: 25, kind: '', link: parsed.link || '', time: '', remind: 'off', repeat: 'never', repeatDays: [], repeatStart: '', repeatEnd: '', u: Date.now() });
      S.tab = 'tasks'; S.date = TODAY;
    } else if (dest === 'daily') {
      const lines = parsed.text.split(/\n+/).map(x => x.trim()).filter(Boolean);
      dailyItems().push({ id: uid(), title: parsed.title, sub: lines[1] || '', body: parsed.text, date: TODAY, created: Date.now(), u: Date.now(), sr: { due: iso(addDays(parseISO(TODAY), 1)), interval: 0, ease: 2.5, reps: 0, lapses: 0, reviews: 0, last: 0 } });
      S.tab = 'daily';
    } else {
      drafts().push({ id: uid(), name: parsed.title, cat: parsed.link ? 'Courses' : 'Ideas', at: Date.now(), src: photo || null, link: parsed.link, note: parsed.text, u: Date.now() });
      S.tab = 'drafts';
    }
    save(); closeSheet(); render();
    toast(dest === 'task' ? 'Task added' : dest === 'daily' ? 'Daily note added' : 'Saved to drafts');
  }
  async function sendWatchControls() {
    const ln = capPlugin('LocalNotifications');
    const next = tasksOn(TODAY).find(t => !t.done && !t.skipped);
    const body = studiedMin() + ' / ' + goal() + ' min today' + (next ? ' · Next: ' + tTitle(next) : ' · No open tasks');
    if (!ln) { toast('Watch controls need the installed app'); return; }
    try {
      await ln.requestPermissions();
      await Promise.all([ensureHeadsUpChannel(ln), ensureNotifActions(ln)]);
      await ln.schedule({ notifications: [{ id: 7610, title: '⌚ Where I\'m At', body, channelId: HEADS_UP_CHANNEL,
        schedule: { at: new Date(Date.now() + 1000), allowWhileIdle: true }, sound: 'default',
        actionTypeId: 'wia-watch', extra: { open: '#/focus', kind: 'watch', taskId: next ? String(next.id) : '' } }] });
      toast('Sent · check your watch');
    } catch (e) { toast('Could not send to watch'); }
  }
  function qualityRatings() { if (!Array.isArray(store.qualityRatings)) store.qualityRatings = []; return store.qualityRatings; }
  function sheetMarkupQuality() {
    const info = (S.sheet && S.sheet.info) || {};
    return sheetTitle('How was that session?') + `
      <p class="f-hint">${esc(info.source || 'Focus')} · ${Number(info.mins) || 0} min. One tap teaches the app your best length and time.</p>
      ${phoneReportSheetMarkup(info)}
      <div class="quality-row">${[1,2,3,4,5].map(n => `<button type="button" data-act="quality-rate" data-rate="${n}" aria-label="Rate ${n} of 5">${n}<small>${['','Lost','Shaky','Okay','Good','Locked in'][n]}</small></button>`).join('')}</div>
      <button type="button" class="btn-ghost" data-act="quality-skip">Skip</button>`;
  }
  function saveQuality(rate) {
    const info = (S.sheet && S.sheet.info) || {};
    if (rate >= 1 && rate <= 5) {
      qualityRatings().push({ id: uid(), at: Date.now(), date: TODAY, rate, mins: Number(info.mins) || 0,
        plannedMin: Number(info.plannedMin) || 0, source: String(info.source || 'Free focus'),
        hour: new Date(Number(info.startedAt) || Date.now()).getHours(), u: Date.now() });
      save();
    }
    closeSheet(); render(); toast('Saved · the app is learning');
  }
  function qualityInsights() {
    const rows = qualityRatings().filter(x => x.rate >= 1);
    if (rows.length < 3) return null;
    const group = keyFn => { const m = {}; rows.forEach(x => { const k = keyFn(x); (m[k] = m[k] || []).push(x.rate); });
      return Object.entries(m).map(([k,v]) => ({ k, n: v.length, avg: v.reduce((a,b)=>a+b,0)/v.length })).filter(x => x.n >= 2).sort((a,b)=>b.avg-a.avg); };
    const dur = group(x => x.mins <= 20 ? '15–20 min' : x.mins <= 35 ? '25–35 min' : x.mins <= 50 ? '40–50 min' : '50+ min');
    const time = group(x => x.hour < 12 ? 'morning' : x.hour < 17 ? 'afternoon' : x.hour < 22 ? 'evening' : 'night');
    const src = group(x => x.source || 'Free focus');
    const avg = rows.reduce((a,x)=>a+x.rate,0)/rows.length;
    return { n: rows.length, avg, dur: dur[0], time: time[0], src: src[0] };
  }
  function qualityHomeMarkup() {
    const q = qualityInsights(); if (!q || (!q.dur && !q.time)) return '';
    const bits = [q.dur ? 'Best length: ' + q.dur.k : '', q.time ? 'best in the ' + q.time.k : ''].filter(Boolean).join(' · ');
    return `<p class="quality-line">★ ${esc(bits)}</p>`;
  }
  function qualityProfileMarkup() {
    const q = qualityInsights();
    if (!q) return `<div class="distract-sum"><span class="ds-ico">★</span><span class="ds-txt"><b>Session quality</b><small>Rate a few sessions after they end and the app will learn your best length, time and source.</small></span></div>`;
    const line = (label, x) => x ? `<div class="quality-stat"><span>${label}</span><b>${esc(x.k)}</b><small>${x.avg.toFixed(1)}/5 · ${x.n} sessions</small></div>` : '';
    return `<div class="block"><div class="block-head"><h2>Session quality</h2></div><div class="card pad">
      <p class="muted-note">${q.n} rated · average ${q.avg.toFixed(1)}/5</p>
      <div class="quality-grid">${line('Best length', q.dur)}${line('Best time', q.time)}${line('Strongest source', q.src)}</div>
      ${q.dur ? `<p class="f-hint">Suggestion: plan ${esc(q.dur.k)} blocks${q.time ? ' in the ' + esc(q.time.k) : ''}${q.src ? ', especially for ' + esc(q.src.k) : ''}.</p>` : ''}
    </div></div>`;
  }
  /* ── energy-based session suggestion ─────────────────────
     Sleep/watch state sets the ceiling, quality history sets the
     preferred length/source, today's open tasks pick the source.
     It only suggests: Start still uses his session length unless
     he taps the suggestion itself. */
  function energySuggestion(hourOverride) {
    const hd = healthDay();
    const q = qualityInsights();
    const hour = hourOverride == null ? new Date().getHours() : hourOverride;
    const open = tasksOn(TODAY).filter(t => t && !t.done && !t.skipped && !t.proj);
    let level = 'steady', mins = SESSION_MIN, why = 'your usual block';
    if (hd && hd.kind === 'strain') { level = 'low'; mins = 15; why = 'low sleep · light review fits'; }
    else if (hd && hd.kind === 'low') { level = 'low'; mins = 25; why = 'short sleep · keep it light'; }
    else if (hd && hd.kind === 'good') { level = 'high'; mins = 45; why = 'good sleep · hardest thing first'; }
    if (hour >= 23 || hour < 5) { level = level === 'high' ? 'steady' : 'low'; mins = Math.min(mins, 25); why = 'late night · one small block'; }
    if (q && q.dur && level !== 'low') {
      const best = q.dur.k.indexOf('15') === 0 ? 20 : q.dur.k.indexOf('25') === 0 ? 30 : q.dur.k.indexOf('40') === 0 ? 45 : 50;
      mins = Math.round((mins + best) / 2 / 5) * 5;
      why += ' · your best length is ' + q.dur.k;
    }
    const left = Math.max(0, goal() - studiedMin());
    if (left > 0) mins = Math.min(mins, Math.max(10, left));
    mins = Math.max(10, Math.min(60, mins));
    const srcOf = t => (t.tag && t.tag !== 'General') ? t.tag : tTitle(t);
    let task = null;
    if (open.length) {
      if (level === 'low') task = open.slice().sort((a,b) => (Number(a.est)||25) - (Number(b.est)||25))[0];
      else if (level === 'high') task = open.slice().sort((a,b) => (Number(b.est)||25) - (Number(a.est)||25))[0];
      else if (q && q.src) task = open.find(t => srcOf(t) === q.src.k) || open[0];
      else task = open[0];
    }
    const source = task ? srcOf(task) : (level === 'low' ? 'Daily review' : 'Free focus');
    return { level, mins, why, taskId: task ? task.id : null,
      taskTitle: task ? tTitle(task) : source, source,
      label: mins + ' min · ' + (task ? tTitle(task) : source) };
  }
  function energyHomeMarkup() {
    const e = energySuggestion();
    return `<button type="button" class="energy-line energy-${e.level}" data-act="energy-start" aria-label="Start suggested session: ${esc(e.label)}">
      <span class="energy-ico" aria-hidden="true">⚡</span>
      <span class="energy-txt"><b>For your energy now: ${esc(e.label)}</b><small>${esc(e.why)}</small></span>
      <span class="energy-go">Start</span></button>`;
  }
  function energyPickerMarkup() {
    const e = energySuggestion();
    return `<button type="button" class="sp-row sp-energy" data-act="energy-start">${icon('play')}<span>⚡ ${esc(e.label)}<small class="sp-why">${esc(e.why)}</small></span><small>suggested</small></button>`;
  }
  function startEnergy() {
    if (running || store.live) { openFocus(); return; }
    const e = energySuggestion();
    S.startPicker = false;
    startTimer(e.taskId, e.mins);
  }

  /* ── phone distraction report (Android UsageStats) ───────
     Special access only: Android makes him grant "Usage access"
     in system settings; the app can never grant it to itself.
     Without it, no report is invented. */
  let usageState = null;
  try { usageState = JSON.parse(localStorage.getItem('wia.usage') || 'null'); } catch (e) {}
  function usagePlugin() {
    const up = capPlugin('UsageStats');
    return up && up.status && up.report ? up : null;
  }
  function phoneReports() { if (!Array.isArray(store.phoneReports)) store.phoneReports = []; return store.phoneReports; }
  function refreshUsageStatus() {
    const up = usagePlugin(); if (!up) return;
    up.status().then(r => {
      if (!r) return;
      const before = usageState && usageState.granted;
      usageState = r;
      try { localStorage.setItem('wia.usage', JSON.stringify(r)); } catch (e) {}
      if (before !== r.granted && (S.tab === 'settings' || S.tab === 'profile')) render();
    }).catch(() => {});
  }
  async function requestUsageAccess() {
    const up = usagePlugin();
    if (!up) { toast('Usage access is only in the installed app'); return; }
    try {
      const st = await up.status();
      usageState = st;
      if (st && st.granted) { toast('Usage access already allowed'); render(); return; }
      await up.requestAccess();
      toast('Allow Usage access for Where I\'m At, then come back');
    } catch (e) { toast('Could not open Usage access settings'); }
  }
  async function capturePhoneReport(info) {
    const up = usagePlugin();
    if (!up || !info || !info.startedAt) return null;
    try {
      const r = await up.report({ start: Number(info.startedAt), end: Number(info.endedAt) || Date.now() });
      if (!r) return null;
      usageState = { available: true, granted: !!r.granted };
      try { localStorage.setItem('wia.usage', JSON.stringify(usageState)); } catch (e) {}
      if (!r.granted) return null;
      const apps = (Array.isArray(r.apps) ? r.apps : []).slice(0, 12).map(a => ({
        pkg: String(a.pkg || a.package || ''), label: String(a.label || a.pkg || 'App'),
        opens: Number(a.opens) || 0, secs: Number(a.secs) || 0 }));
      const rec = { id: 'pr-' + info.startedAt, at: Date.now(), date: TODAY,
        startedAt: Number(info.startedAt), endedAt: Number(info.endedAt) || Date.now(),
        source: String(info.source || 'Free focus'), mins: Number(info.mins) || 0,
        opens: Number(r.opens) || apps.reduce((n,a) => n + a.opens, 0),
        secs: Number(r.secs) || apps.reduce((n,a) => n + a.secs, 0), apps, u: Date.now() };
      const list = phoneReports();
      const at = list.findIndex(x => x && x.id === rec.id);
      if (at >= 0) list[at] = rec; else list.push(rec);
      save();
      if (S.sheet && S.sheet.kind === 'quality') renderSheet();
      return rec;
    } catch (e) { return null; }
  }
  const fmtPhoneSecs = secs => secs >= 60 ? Math.round(secs / 60) + 'm' : Math.round(secs) + 's';
  function phoneReportLine(rec) {
    if (!rec) return '';
    const top = (rec.apps || [])[0];
    return rec.opens + ' app open' + (rec.opens === 1 ? '' : 's') + ' · ' + fmtPhoneSecs(rec.secs) + ' away' +
      (top ? ' · mostly ' + top.label + ' ×' + top.opens : '');
  }
  function phoneReportSheetMarkup(info) {
    const rec = phoneReports().find(x => x && Number(x.startedAt) === Number(info && info.startedAt));
    if (rec) return `<p class="phone-report">📱 ${esc(phoneReportLine(rec))}</p>`;
    if (usagePlugin() && !(usageState && usageState.granted)) {
      return `<button type="button" class="phone-report phone-report-btn" data-act="usage-access">📱 Allow Usage access to see apps opened during sessions</button>`;
    }
    return '';
  }
  function phoneReportProfileMarkup() {
    const list = phoneReports().slice().sort((a,b) => (b.at||0) - (a.at||0));
    if (!list.length) {
      return `<div class="distract-sum"><span class="ds-ico">📱</span><span class="ds-txt"><b>Phone during sessions</b><small>${usagePlugin() ? 'Allow Usage access in Settings → Phone distraction report, then finish a session to see which apps pulled you away.' : 'Available in the installed app with Android Usage access.'}</small></span></div>`;
    }
    const from = iso(addDays(parseISO(TODAY), -6));
    const week = list.filter(x => x.date >= from && x.date <= TODAY);
    const byApp = {};
    week.forEach(r => (r.apps || []).forEach(a => { byApp[a.label] = (byApp[a.label] || 0) + (Number(a.secs) || 0); }));
    const top = Object.entries(byApp).sort((a,b) => b[1] - a[1])[0];
    const last = list[0];
    return `<div class="block"><div class="block-head"><h2>Phone during sessions</h2></div><div class="card pad">
      <p class="muted-note">Last session: ${esc(phoneReportLine(last))}</p>
      ${(last.apps || []).slice(0, 5).map(a => `<div class="phone-app-row"><span dir="auto">${esc(a.label)}</span><small>×${a.opens} · ${fmtPhoneSecs(a.secs)}</small></div>`).join('') || '<p class="muted-note">No other apps opened. Clean session.</p>'}
      ${top ? `<p class="f-hint">Biggest pull this week: ${esc(top[0])} · ${fmtPhoneSecs(top[1])} across ${week.length} reported session${week.length === 1 ? '' : 's'}.</p>` : ''}
    </div></div>`;
  }

  /* ── floating duck note bubble ───────────────────────────
     Native overlay service; notes saved over other apps queue
     natively and are consumed here into Daily/Drafts. */
  let bubbleState = null;
  try { bubbleState = JSON.parse(localStorage.getItem('wia.bubble') || 'null'); } catch (e) {}
  function bubblePlugin() {
    const bp = capPlugin('DuckBubble');
    return bp && bp.status && bp.start ? bp : null;
  }
  function saveBubbleState(r) {
    if (!r) return;
    bubbleState = r;
    try { localStorage.setItem('wia.bubble', JSON.stringify(r)); } catch (e) {}
  }
  function refreshBubbleStatus() {
    const bp = bubblePlugin(); if (!bp) return;
    bp.status().then(r => {
      const before = bubbleState && (bubbleState.granted + '|' + bubbleState.running + '|' + bubbleState.visible + '|' + bubbleState.error);
      saveBubbleState(r);
      if (before !== (r.granted + '|' + r.running + '|' + r.visible + '|' + r.error) && S.tab === 'settings') render();
    }).catch(() => {});
  }
  async function toggleBubble() {
    const bp = bubblePlugin();
    if (!bp) { toast('Duck bubble is only in the installed app'); return; }
    try {
      let st = await bp.status();
      saveBubbleState(st);
      if (!st.granted) {
        await bp.requestAccess();
        toast('Allow "Display over other apps" for Where I\'m At, then tap Show');
        render(); return;
      }
      if (st.running) {
        st = await bp.stop();
      } else {
        await bp.start();
        await new Promise(r => setTimeout(r, 800));
        st = await bp.status();
      }
      saveBubbleState(st);
      toast(st.running && st.visible ? 'Duck bubble on · it floats over other apps'
        : st.error ? 'Duck bubble failed: ' + st.error : 'Duck bubble hidden');
      render();
    } catch (e) { toast('Could not change the duck bubble'); }
  }
  async function consumeBubbleNotes() {
    const bp = bubblePlugin(); if (!bp || !bp.consume) return;
    try {
      const r = await bp.consume();
      const notes = (r && Array.isArray(r.notes)) ? r.notes.filter(n => n && (String(n.text || '').trim() || n.dest)) : [];
      if (!notes.length) return;
      notes.forEach(n => {
        const parsed = captureParse(n.text || '');
        const cmd = String(n.text || '').trim();
        if (n.dest === 'cmd' || /^(ضيف مهمة|أنا تعبان|تعبان|رتّب يومي|رتب يومي)/.test(cmd)) {
          if (/^ضيف مهمة/.test(cmd)) {
            const title = cmd.replace(/^ضيف مهمة\s*/, '').trim() || 'مهمة جديدة';
            store.tasks.push({ id: uid(), title, tag: 'General', date: TODAY, notes: '', done: false, subs: [], prio: 'medium', est: 25, created: Date.now(), u: Date.now() });
            toast('اتضافت: ' + title);
          } else if (/تعبان/.test(cmd)) { S.pvReply = 'tired'; S.rescue = true; toast('الخطة بقت خفيفة'); }
          else { toast('يومك مترتب في الخطة'); }
          return;
        }
        if (n.dest === 'session-native') {
          /* session already started natively from the floating duck over
             another app: adopt it as the live record, never open focus */
          try {
            const d = JSON.parse(n.text || '{}');
            const startedAt = Number(d.startedAt) || Number(n.at) || Date.now();
            const totalMs = Math.max(60000, (Number(d.mins) || 25) * 60000);
            if (Date.now() < startedAt + totalMs && !running) {
              store.live = { id: 'lv' + startedAt.toString(36), taskId: d.taskId || '',
                title: d.title || '', startedAt, totalMs, paused: false, pausedAccum: 0,
                pausedAt: 0, device: syncDevice(), devId: devId() };
              liveWrite(); liveResume();
            } else if (!running) {
              logSession(d.taskId || null, Math.round(totalMs / 1000),
                'bubble-' + startedAt.toString(36), startedAt);
            }
          } catch (e) {}
          return;
        }
        if (n.dest === 'done-task') { const t = store.tasks.find(x => String(x.id) === String(n.text)); if (t && !t.done) toggleTask(t.id); return; }
        if (n.dest === 'follow-done') { pvAppFollowDone(n.text); return; }
        if (n.dest === 'weak-grade') { try { const d = JSON.parse(n.text || '{}'); gradeNote(d.id, !!d.ok); } catch (e) {} return; }
        if (n.dest === 'reply') {
          if (n.text === 'tired' || n.text === 'rescue') { S.pvReply = 'tired'; S.rescue = true; }
          else if (n.text === 'hour') S.pvReply = 'hour';
          else if (n.text === 'later') S.pvReply = 'later';
          else if (n.text === 'done') S.pvReply = 'done';
          return;
        }
        if (n.dest === 'session') { const plan = pvPlan(); startTimer(plan.now.taskId, plan.mins); return; }
        if (n.dest === 'tired' || n.dest === 'rescue') { S.pvReply = 'tired'; S.rescue = true; return; }
        if (n.dest === 'follow') { return; }
        if (n.dest === 'weakest') { return; }
        if (n.dest === 'capture') { return; }
        if (n.dest === 'task') {
          store.tasks.push({ id: uid(), title: parsed.title, tag: 'General', date: TODAY, notes: parsed.text, done: false, subs: [], prio: 'medium', est: 25, created: Date.now(), u: Date.now() });
          return;
        }
        if (n.dest === 'draft') {
          drafts().push({ id: uid(), name: parsed.title, cat: parsed.link ? 'Later' : 'Ideas',
            at: Number(n.at) || Date.now(), src: null, link: parsed.link, note: parsed.text, u: Date.now() });
        } else if (cmd) {
          const lines = parsed.text.split(/\n+/).map(x => x.trim()).filter(Boolean);
          dailyItems().push({ id: uid(), title: parsed.title, sub: lines[1] || '', body: parsed.text,
            date: TODAY, created: Number(n.at) || Date.now(), u: Date.now(),
            sr: { due: iso(addDays(parseISO(TODAY), 1)), interval: 0, ease: 2.5, reps: 0, lapses: 0, reviews: 0, last: 0 } });
        }
      });
      save(); render();
      toast(notes.length + ' bubble note' + (notes.length === 1 ? '' : 's') + ' saved 🦆');
    } catch (e) {}
  }

  function openTimePick(target) {
    const study = studySlots(); const st = store.settings || {};
    const cur = target && target.startsWith('study:') ? study[Number(target.split(':')[1])] : (st.eveningAt || '21:00');
    const [h, m] = String(cur || '21:00').split(':').map(Number);
    openSheet('timepick', { target: target || 'eveningAt', hour: h || 0, minute: m || 0 });
  }
  function sheetMarkupTimePick() {
    const h = Number(S.sheet.hour) || 0, m = Number(S.sheet.minute) || 0;
    const col = (part, vals, cur) => `<div class="tp-col">${vals.map(v => `<button type="button" class="${v===cur?'on':''}" data-tp="${part}:${v}">${pad(v)}</button>`).join('')}</div>`;
    return sheetTitle('Pick a time') + `
      <div class="tp-display">${pad(h)}<span>:</span>${pad(m)}</div>
      <div class="tp-cols"><div><p>Hour</p>${col('h', Array.from({length:24},(_,i)=>i), h)}</div>
      <div><p>Minute</p>${col('m', [0,5,10,15,20,25,30,35,40,45,50,55], m)}</div></div>
      <div class="sheet-foot"><button type="button" class="btn-main" data-act="timepick-save">Save time</button></div>`;
  }
  function saveTimePick() {
    const value = pad(Number(S.sheet.hour) || 0) + ':' + pad(Number(S.sheet.minute) || 0);
    store.settings = store.settings || {};
    if (String(S.sheet.target).startsWith('study:')) {
      const arr = studySlots(); arr[Number(String(S.sheet.target).split(':')[1])] = value; store.settings.studyAt = arr;
    } else store.settings.eveningAt = value;
    save(); scheduleReminders(); dailyStateNotifs(); closeSheet(); render(); toast('Time saved · ' + value);
  }

  /* ── weekly review ───────────────────────────────────────
     Three quick answers, saved under the Monday of their week. Friday night
     gets the full card; any other day it stays one small row until opened. */
  const weeklyKey = () => iso(mondayOf(TODAY));
  function weeklyEntry() {
    if (!store.weeklyReviews || typeof store.weeklyReviews !== 'object' || Array.isArray(store.weeklyReviews)) store.weeklyReviews = {};
    return store.weeklyReviews[weeklyKey()] || null;
  }
  function weeklyReviewMarkup() {
    const wk = weeklyKey();
    const e = weeklyEntry() || {};
    const friday = parseISO(TODAY).getDay() === 5;
    const has = !!(e.worked || e.change || e.priority);
    const open = friday || has || !!S.weeklyOpen;
    if (!open) {
      return `<button type="button" class="weekly-row" data-weekly-toggle>
        <span class="srl-ico">${icon('cal')}</span>
        <span class="srl-txt"><b>Weekly review</b><small>3 quick questions · week of ${esc(shortDate(wk))}</small></span>
        <span class="srl-chev">${icon('chev')}</span>
      </button>`;
    }
    const taskMade = !!(e.priorityTaskId && (store.tasks || []).some(t => t && t.id === e.priorityTaskId));
    const field = (id, label, val, ph) => `<label class="weekly-field"><span>${label}</span>
      <textarea id="${id}" dir="auto" rows="2" maxlength="240" placeholder="${ph}">${esc(val || '')}</textarea></label>`;
    return `<section class="weekly-card${friday ? ' is-friday' : ''}" aria-label="Weekly review">
      <div class="weekly-head">
        <div><b>Weekly review</b><small>${friday ? 'Friday night · close the week in three lines' : 'Week of ' + shortDate(wk)}</small></div>
        ${friday ? '<img class="weekly-duck" src="assets/duck/duck-tired-alpha.webp" alt="" aria-hidden="true">' : ''}
      </div>
      ${field('weeklyWorked', 'What worked?', e.worked, 'One thing that actually helped')}
      ${field('weeklyChange', 'What will you change?', e.change, 'One small change, not five')}
      ${field('weeklyPriority', "Next week's priority", e.priority, 'The one thing next week is for')}
      <div class="weekly-acts">
        <button type="button" class="weekly-save" data-weekly-save>Save review</button>
        <button type="button" class="weekly-task" data-weekly-task${e.priority && !taskMade ? '' : ' disabled'}>${taskMade ? 'Priority task added' : 'Add priority as task'}</button>
      </div>
    </section>`;
  }
  function saveWeeklyReview() {
    const get = id => { const el = document.getElementById(id); return el ? el.value.trim().slice(0, 240) : ''; };
    const prev = weeklyEntry() || {};
    const priority = get('weeklyPriority');
    const now = Date.now();
    store.weeklyReviews[weeklyKey()] = {
      week: weeklyKey(),
      worked: get('weeklyWorked'),
      change: get('weeklyChange'),
      priority,
      priorityTaskId: priority && priority === prev.priority ? (prev.priorityTaskId || '') : '',
      u: now, updatedAt: now
    };
    S.weeklyOpen = true;
    save(); render();
    toast('Weekly review saved');
  }
  function weeklyPriorityToTask() {
    const e = weeklyEntry();
    if (!e || !e.priority) { toast('Save a priority first'); return; }
    if (e.priorityTaskId && (store.tasks || []).some(t => t && t.id === e.priorityTaskId)) { toast('Priority task already added'); return; }
    const date = iso(addDays(mondayOf(TODAY), 7));
    const task = {
      id: 'v3-' + Date.now().toString(36), title: String(e.priority).slice(0, 90),
      tag: 'General', date, notes: 'Weekly review priority', done: false, subs: [],
      prio: 'high', est: 25, kind: '', link: '', time: '', remind: 'off',
      repeat: 'never', repeatDays: [], repeatStart: '', repeatEnd: '', u: Date.now()
    };
    store.tasks.push(task);
    e.priorityTaskId = task.id;
    e.u = Date.now();
    save(); render();
    toast('Priority added for ' + shortDate(date));
  }

  function profileView() {
    const name = profileName();
    const tagline = (prefs.tagline || '').trim() || 'One line about you';
    const byDay = focusByDay();
    const days = Object.keys(byDay);
    const totalSecs = days.reduce((a, d) => a + byDay[d], 0);
    const bestSecs = days.reduce((a, d) => Math.max(a, byDay[d]), 0);
    const doneTasks = store.tasks.filter(t => t.done).length;
    const st = streak();
    const metric = S.pm || 'focus';
    const hg = heatGrid(22, metric);
    const w = weekTotals();
    const bars = weekBars(byDay);
    const metricLabel = metric === 'focus' ? fmtDur(totalSecs) : metric === 'study'
      ? store.tasks.filter(t => t.done && t.tag && t.tag !== 'General').length
      : doneTasks;
    const metricName = metric === 'focus' ? 'Focused' : metric === 'study' ? 'Study tasks' : 'Tasks done';
    const ach = achievementsData();
    const courseRows = courses().filter(c => (coursePct(c)) < 100).slice(0, 6);
    const appCount = n => apps().filter(a => statusKey(a.status) === n).length;
    const about = prefs.about || {};
    const aboutRow = profileAboutRow;
    const breakdown = courseMinutes(7);

    return `
    <header class="page-head">
      <div><h1>Profile</h1></div>
      <button class="back-btn" data-nav="back" aria-label="Back">${icon('back')}<span>Back</span></button>
    </header>

    <section class="pr-head pv-pr-head">
      <button type="button" class="avatar avatar-duck pv-room-btn" data-act="duck-room" aria-label="Open the duck's room">
        <img src="${duckMoodImg(duckMoodFor({ studied: studiedMin(), goal: goal(), running: !!(running || store.live), healthKind: healthDay() ? healthDay().kind : '', sleepMin: healthState && healthState.sleepMin }))}" alt="">
        <span>Duck's room</span>
      </button>
      <div class="pr-id">
        <h2 data-edit="name" role="button" tabindex="0" dir="auto">${esc(name)}</h2>
        <p dir="rtl" class="pv-pr-line">${esc(duckLineNow(duckMoodFor({ studied: studiedMin(), goal: goal(), running: !!(running || store.live) })))}</p>
        <small>🔥 ${st} day streak · ❄ ${freezes()} freezes</small>
        <div class="pv-pr-row">
          <span>${healthDay() ? esc(healthDay().line) : 'Sleep: connect watch in Settings'}</span>
          <button type="button" class="btn-ghost" data-edit="tagline">Edit profile</button>
        </div>
      </div>
    </section>

    <div class="pv-sec-head"><h2>Progress</h2></div>
    <div class="g4 pv-progress-grid">
      <div class="g4-cell"><b>${st}</b><span>Streak</span></div>
      <div class="g4-cell"><b>${freezes()}</b><span>Freezes</span></div>
      <div class="g4-cell"><b>${fmtDur(totalSecs)}</b><span>Total focus</span></div>
      <div class="g4-cell"><b>${doneTasks}</b><span>Tasks done</span></div>
      <div class="g4-cell"><b>${(store.sessions || []).length}</b><span>Sessions</span></div>
      <div class="g4-cell"><b>${goal() ? Math.round(studiedMin() / goal() * 100) : 0}%</b><span>Today goal</span></div>
      <div class="g4-cell"><b>${bestSecs ? fmtDur(bestSecs) : '0m'}</b><span>Best day</span></div>
    </div>

    ${profileInsightsMarkup(profileInsights(byDay))}
    ${weeklyReviewMarkup()}

    <div class="sec"><span class="sec-n">01</span>Activity</div>
    <div class="act-card">
      <div class="act-top">
        <h3>Daily activity</h3>
        <div class="seg" role="tablist" aria-label="Activity metric">
          ${['tasks', 'focus', 'study'].map(m => `<button class="seg-btn${metric === m ? ' on' : ''}" data-pm="${m}" role="tab" aria-selected="${metric === m}">${m === 'tasks' ? 'Tasks' : m === 'focus' ? 'Focus' : 'Study'}</button>`).join('')}
        </div>
      </div>
      ${hg.grid}
      ${profileDayMarkup(byDay)}
      <div class="act-foot">
        <span>Last 22 weeks</span>
        <span class="hm-legend">Less <i class="hm-c l0"></i><i class="hm-c l1"></i><i class="hm-c l2"></i><i class="hm-c l3"></i><i class="hm-c l4"></i> More</span>
      </div>
      <div class="act-row">
        <div><b>${metricLabel}</b><span>${metricName}</span></div>
        <div><b>${days.length}</b><span>Active days</span></div>
        <div><b>${st}</b><span>Streak now</span></div>
      </div>
    </div>

    ${weeklyStatsCard()}
    ${distractionSummaryMarkup()}
    ${qualityProfileMarkup()}
    ${phoneReportProfileMarkup()}

    <div class="block">
      <div class="block-head"><h2>Last 7 days by course and task</h2></div>
      <div class="card pad">
        ${breakdown.length ? `<div class="brk">${breakdown.map(([label, secs]) => `
          <div class="brk-row">
            <span class="brk-lbl" dir="auto">${esc(label)}</span>
            <span class="brk-bar"><i style="width:${Math.round(secs / breakdown[0][1] * 100)}%"></i></span>
            <span class="brk-val">${fmtDur(secs)}</span>
          </div>`).join('')}</div>`
          : '<p class="muted-note">Nothing logged in the last 7 days.</p>'}
      </div>
    </div>

    <div class="ghost-row">
      <button class="btn-ghost" data-act="log-session">Log a session by hand</button>
      <button class="btn-ghost" data-nav="history">Session history</button>
    </div>

    <div class="sec"><span class="sec-n">03</span>Achievements <span class="sec-count">${ach.earnedTiers}/${ach.totalTiers}</span></div>
    ${achCardMarkup(ach)}
    <button class="week-link" data-nav="review">
      <span class="srl-ico">${icon('cal')}</span>
      <span class="srl-txt"><b>Week in numbers</b><small>Your week in hours, in hours</small></span>
      <span class="srl-chev">${icon('chev')}</span>
    </button>

    <div class="sec"><span class="sec-n">04</span>Courses in progress</div>
    ${courseRows.length ? `<div class="list-card"><div class="list-stack">${profileCourseRows(courseRows)}</div></div>` : '<p class="muted-note">No courses in progress.</p>'}

    <div class="sec"><span class="sec-n">05</span>Applications</div>
    ${profileAppButtons(appCount)}
    ${appCount('planned') ? `<p class="muted-note">${appCount('planned')} planned, not sent yet.</p>` : ''}

    <div class="sec"><span class="sec-n">06</span>About me</div>
    <div class="list-card"><div class="list-stack">
      ${aboutRow('email', 'Email', about.email)}
      ${aboutRow('location', 'Location', about.location)}
      ${aboutRow('role', 'Target role', about.role)}
      ${aboutRow('linkedin', 'LinkedIn', about.linkedin)}
      ${aboutRow('github', 'GitHub', about.github)}
    </div></div>

    <button class="set-row-link" data-nav="settings">
      <span class="srl-ico">${icon('gear')}</span>
      <span class="srl-txt"><b>Settings</b><small>Appearance, focus, reminders, data</small></span>
      <span class="srl-chev">${icon('chev')}</span>
    </button>

    <p class="profile-note">Your data stays on this device.</p>`;
  }

  function statsView() {
    const name = profileName();
    const tagline = (prefs.tagline || '').trim() || 'One line about you';
    const byDay = focusByDay();
    const days = Object.keys(byDay);
    const totalSecs = days.reduce((a, d) => a + byDay[d], 0);
    const bestSecs = days.reduce((a, d) => Math.max(a, byDay[d]), 0);
    const doneTasks = store.tasks.filter(t => t.done).length;
    const st = streak();
    const metric = S.pm || 'focus';
    const hg = heatGrid(22, metric);
    const w = weekTotals();
    const bars = weekBars(byDay);
    const metricLabel = metric === 'focus' ? fmtDur(totalSecs) : metric === 'study'
      ? store.tasks.filter(t => t.done && t.tag && t.tag !== 'General').length
      : doneTasks;
    const metricName = metric === 'focus' ? 'Focused' : metric === 'study' ? 'Study tasks' : 'Tasks done';
    const ach = achievementsData();
    const courseRows = courses().filter(c => (coursePct(c)) < 100).slice(0, 6);
    const appCount = n => apps().filter(a => statusKey(a.status) === n).length;
    const about = prefs.about || {};
    const aboutRow = profileAboutRow;
    const breakdown = courseMinutes(7);
    const sd = statsData();

    return `
    <header class="page-head">
      <div><h1>Profile</h1></div>
      <button class="back-btn" data-nav="back" aria-label="Back">${icon('back')}<span>Back</span></button>
    </header>

    <section class="sum">
      <div class="sum-tiles">
        <div class="sum-tile hero"><span class="sum-ico">${icon('play')}</span><b>${sd.hours}</b><span>Hours focused</span></div>
        <div class="sum-tile"><span class="sum-ico">${icon('cal')}</span><b>${sd.daysAccessed}</b><span>Days accessed</span></div>
        <div class="sum-tile"><span class="sum-ico">${icon('flame')}</span><b>${st}</b><span>Day streak</span></div>
      </div>
      <span class="sum-accent" aria-hidden="true"></span>
      <div class="sum-card">
        <div class="sum-head">
          <h2>Focus Hours</h2>
          <div class="seg" role="tablist" aria-label="Focus period">
            ${STATS_PERIODS.map(([k, l]) => `<button class="seg-btn${statsPeriod() === k ? ' on' : ''}" data-period="${k}" role="tab" aria-selected="${statsPeriod() === k}">${l}</button>`).join('')}
          </div>
        </div>
        <p class="sum-period">This ${statsPeriod() === 'week' ? 'Week' : statsPeriod() === 'month' ? 'Month' : 'Year'}</p>
        ${sd.chart}
      </div>
    </section>

    ${weeklyStatsCard()}
    ${distractionSummaryMarkup()}

    <section class="pr-head">
      <span class="avatar avatar-duck" aria-hidden="true"><img src="assets/duck/duck-tired.webp" alt=""></span>
      <div class="pr-id">
        <h2 class="hand" data-edit="name" role="button" tabindex="0" dir="auto">${esc(name)}</h2>
        <p data-edit="tagline" role="button" tabindex="0" dir="auto">${esc(tagline)}</p>
        <small>${st ? st + ' day streak' : 'no streak yet'} · ${freezes()} freeze${freezes() === 1 ? '' : 's'} left</small>
      </div>
    </section>

    ${profileInsightsMarkup(profileInsights(byDay))}
    ${weeklyReviewMarkup()}

    <div class="sec"><span class="sec-n">✦</span>Activity</div>
    <div class="act-card">
      <div class="act-top">
        <h3>Daily activity</h3>
        <div class="seg" role="tablist" aria-label="Activity metric">
          ${['tasks', 'focus', 'study'].map(m => `<button class="seg-btn${metric === m ? ' on' : ''}" data-pm="${m}" role="tab" aria-selected="${metric === m}">${m === 'tasks' ? 'Tasks' : m === 'focus' ? 'Focus' : 'Study'}</button>`).join('')}
        </div>
      </div>
      ${hg.grid}
      ${profileDayMarkup(byDay)}
      <div class="act-foot">
        <span>Last 22 weeks</span>
        <span class="hm-legend">Less <i class="hm-c l0"></i><i class="hm-c l1"></i><i class="hm-c l2"></i><i class="hm-c l3"></i><i class="hm-c l4"></i> More</span>
      </div>
      <div class="act-row">
        <div><b>${metricLabel}</b><span>${metricName}</span></div>
        <div><b>${days.length}</b><span>Active days</span></div>
        <div><b>${st}</b><span>Streak now</span></div>
      </div>
    </div>

    <div class="block">
      <div class="block-head"><h2>Last 7 days by course and task</h2></div>
      <div class="card pad">
        ${breakdown.length ? `<div class="brk">${breakdown.map(([label, secs]) => `
          <div class="brk-row">
            <span class="brk-lbl" dir="auto">${esc(label)}</span>
            <span class="brk-bar"><i style="width:${Math.round(secs / breakdown[0][1] * 100)}%"></i></span>
            <span class="brk-val">${fmtDur(secs)}</span>
          </div>`).join('')}</div>`
          : '<p class="muted-note">Nothing logged in the last 7 days.</p>'}
      </div>
    </div>

    <div class="ghost-row">
      <button class="btn-ghost" data-act="log-session">Log a session by hand</button>
      <button class="btn-ghost" data-nav="history">Session history</button>
    </div>

    <div class="sec"><span class="sec-n">01</span>Achievements <span class="sec-count">${ach.earnedTiers}/${ach.totalTiers}</span></div>
    ${achCardMarkup(ach)}
    <button class="week-link" data-nav="review">
      <span class="srl-ico">${icon('cal')}</span>
      <span class="srl-txt"><b>Week in numbers</b><small>Your week in hours, in hours</small></span>
      <span class="srl-chev">${icon('chev')}</span>
    </button>

    <div class="sec"><span class="sec-n">02</span>Courses in progress</div>
    ${courseRows.length ? `<div class="list-card"><div class="list-stack">${profileCourseRows(courseRows)}</div></div>` : '<p class="muted-note">No courses in progress.</p>'}

    <div class="sec"><span class="sec-n">03</span>Applications</div>
    ${profileAppButtons(appCount)}
    ${appCount('planned') ? `<p class="muted-note">${appCount('planned')} planned, not sent yet.</p>` : ''}

    <div class="sec"><span class="sec-n">04</span>About me</div>
    <div class="list-card"><div class="list-stack">
      ${aboutRow('email', 'Email', about.email)}
      ${aboutRow('location', 'Location', about.location)}
      ${aboutRow('role', 'Target role', about.role)}
      ${aboutRow('linkedin', 'LinkedIn', about.linkedin)}
      ${aboutRow('github', 'GitHub', about.github)}
    </div></div>

    <button class="set-row-link" data-nav="settings">
      <span class="srl-ico">${icon('gear')}</span>
      <span class="srl-txt"><b>Settings</b><small>Appearance, focus, reminders, data</small></span>
      <span class="srl-chev">${icon('chev')}</span>
    </button>

    <p class="profile-note">Your data stays on this device.</p>`;
  }

  /* ── the old app: its sessions live on this device, and in its own sync doc ── */
  const OLD_SYNC_LS = 'wia.synck';
  const OLD_SYNC_URL = 'https://where-im-at-push.yousefmuhammad217.workers.dev/sync';

  function mergeOldSessions(list, tombstones) {
    const have = new Set((store.sessions || []).map(x => x && x.id).filter(Boolean));
    const mine = (store.sessions || []).slice();
    let added = 0;
    (Array.isArray(list) ? list : []).forEach(x => {
      if (!x || !x.id || have.has(x.id)) return;
      if (tombstones && tombstones[x.id]) return;
      const secs = Math.max(0, Math.round(Number(x.secs) || 0));
      if (!x.date || secs <= 0) return;
      const start = Number(x.start) || 0;
      // the same real session logged in both apps: same day and within two minutes
      if (start && mine.some(y => y && y.date === x.date && y.start && Math.abs(y.start - start) < 120000)) return;
      const row = { id: x.id, taskId: x.taskId || null, date: x.date, start, secs };
      store.sessions.push(row);
      mine.push(row);
      have.add(x.id);
      added++;
    });
    return added;
  }

  function syncOldLocal() {
    let src = null;
    try { src = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { src = null; }
    if (!src) return 0;
    return mergeOldSessions(src.sessions, src.sdel);
  }

  async function syncOldCloud() {
    let k = '';
    try { k = localStorage.getItem(OLD_SYNC_LS) || ''; } catch (e) { k = ''; }
    if (!k) return 0;
    try {
      const res = await fetch(OLD_SYNC_URL + '?k=' + encodeURIComponent(k) + '&n=' + Date.now(), { cache: 'no-store' });
      if (!res.ok) return 0;
      const j = await res.json();
      const doc = j && j.doc;
      if (!doc) return 0;
      return mergeOldSessions(doc.sessions, doc.sdel);
    } catch (e) { return 0; }
  }

  async function syncOldApp(loud) {
    let added = 0;
    try { added += syncOldLocal(); } catch (e) {}
    try { added += await syncOldCloud(); } catch (e) {}
    store.oldSync = { at: Date.now(), added };
    if (added) save();
    if (loud || added) render();
    if (loud) {
      toast(added
        ? added + ' session' + (added === 1 ? '' : 's') + ' brought over from the old app'
        : 'The old app has nothing new to bring over');
    }
    return added;
  }

  function oldSyncLabel() {
    const o = store.oldSync;
    if (!o || !o.at) return 'Not run yet';
    const d = new Date(o.at);
    const when = d.getDate() + ' ' + MONTH[d.getMonth()] + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
    return (o.added ? o.added + ' session' + (o.added === 1 ? '' : 's') + ' brought over' : 'Up to date') + ' · ' + when;
  }

  /* ── stats: the numbers screen, shape from the reference the user approved ── */
  const STATS_PERIODS = [['week', 'Week'], ['month', 'Month'], ['year', 'Year']];
  function statsPeriod() { return STATS_PERIODS.some(p => p[0] === S.statsPeriod) ? S.statsPeriod : 'week'; }

  function statsData() {
    const p = statsPeriod();
    const byDay = focusByDay();
    const today = parseISO(TODAY);
    const buckets = [];
    let from = '', to = '';
    if (p === 'week') {
      const start = addDays(today, -((today.getDay() + 6) % 7));
      from = iso(start); to = iso(addDays(start, 6));
      for (let i = 0; i < 7; i++) {
        const dt = addDays(start, i);
        buckets.push({ label: DOW1[(dt.getDay() + 6) % 7], secs: byDay[iso(dt)] || 0, name: DOW[dt.getDay()] });
      }
    } else if (p === 'month') {
      const y = today.getFullYear(), m = today.getMonth();
      const last = new Date(y, m + 1, 0).getDate();
      from = iso(new Date(y, m, 1)); to = iso(new Date(y, m, last));
      for (let d = 1; d <= last; d++) {
        buckets.push({ label: String(d), secs: byDay[iso(new Date(y, m, d))] || 0, name: d + ' ' + MONTH[m] });
      }
    } else {
      const y = today.getFullYear();
      from = iso(new Date(y, 0, 1)); to = iso(new Date(y, 11, 31));
      for (let m = 0; m < 12; m++) {
        let secs = 0;
        const last = new Date(y, m + 1, 0).getDate();
        for (let d = 1; d <= last; d++) secs += byDay[iso(new Date(y, m, d))] || 0;
        buckets.push({ label: MONTH[m].charAt(0), secs, name: MONTH_FULL[m] });
      }
    }
    const secs = buckets.reduce((a, b) => a + b.secs, 0);
    // the three tiles are all time, counted the way the old app counts them:
    // hours = every logged session, days = days with a session or a finished task, streak = current
    const allSecs = (store.sessions || []).reduce((a, x) => a + sessionSecs(x), 0);
    const allHrs = allSecs / 3600;
    const hours = allSecs <= 0 ? '0' : allHrs >= 100 ? String(Math.round(allHrs)) : allHrs.toFixed(1);
    const daySet = new Set();
    (store.sessions || []).forEach(x => { const dd = dayOf(x.date); if (dd && sessionSecs(x) > 0) daySet.add(dd); });
    (store.tasks || []).forEach(t => { const dd = t.done && t.doneDate ? dayOf(t.doneDate) : null; if (dd) daySet.add(dd); });
    const daysAccessed = daySet.size;
    const max = buckets.reduce((a, b) => Math.max(a, b.secs), 0);
    // pick a tick step whose four quarters land on clean times, so the axis reads 60m / 45m / 30m / 15m
    const steps = [15, 30, 60, 120, 180, 240, 360, 480, 720, 1440].map(m => m * 60);
    let stepSecs = steps[steps.length - 1];
    for (const st of steps) { if (max <= st * 4) { stepSecs = st; break; } }
    const topSecs = stepSecs * 4;
    const tick = v => {
      if (v <= 0) return '0';
      if (v < 3600) return Math.round(v / 60) + 'm';
      const h = v / 3600;
      return (Number.isInteger(h) ? h : h.toFixed(1)) + 'h';
    };
    const yLabels = [topSecs, topSecs * 0.75, topSecs * 0.5, topSecs * 0.25, 0].map(v => `<span>${tick(v)}</span>`).join('');
    const gap = buckets.length > 12 ? 2 : 8;
    const bars = buckets.map(b => {
      const pct = topSecs ? (b.secs / topSecs) * 100 : 0;
      return `<span class="sum-bar" style="height:${pct.toFixed(2)}%" data-tip="${esc(b.name)}" data-dur="${esc(fmtDur(b.secs))}"></span>`;
    }).join('');
    const lastIdx = buckets.length - 1;
    const xLabels = buckets.map((b, i) => {
      const show = buckets.length <= 12 || i === lastIdx || ((i + 1) % 5 === 0 && lastIdx - i > 1);
      return `<span>${show ? esc(b.label) : ''}</span>`;
    }).join('');
    const areaPts = buckets.map((b, i) => {
      const x = ((i + 0.5) / buckets.length) * 100;
      const y = 100 - (topSecs ? (b.secs / topSecs) * 100 : 0);
      return `${x.toFixed(2)},${y.toFixed(2)}`;
    });
    const areaPath = `M0,100 L${areaPts.join(' L')} L100,100 Z`;
    const chart = `<div class="sum-chart">
        <div class="sum-y">${yLabels}</div>
        <div class="sum-plot">
          <div class="sum-grid"><i></i><i></i><i></i><i></i><i></i></div>
          <svg class="sum-area" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <defs><linearGradient id="sumFade" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="currentColor" stop-opacity=".26"/>
              <stop offset="100%" stop-color="currentColor" stop-opacity="0"/>
            </linearGradient></defs>
            <path d="${areaPath}" fill="url(#sumFade)"/>
          </svg>
          <div class="sum-bars" style="gap:${gap}px">${bars}</div>
        </div>
      </div>
      <div class="sum-x" style="gap:${gap}px">${xLabels}</div>
      ${secs ? '' : `<div class="sum-empty">
        <span class="sum-empty-ico">${icon('play')}</span>
        <b>No focus logged this ${p}</b>
        <span>Finish a session and the bars fill in.</span>
      </div>`}`;
    return { hours, daysAccessed, chart, secs };
  }

  /* hover tip on the focus-hours bars: the day and the time he studied that day */
  let sumTipEl = null;
  function sumTip(node, on) {
    if (!sumTipEl) {
      sumTipEl = document.createElement('div');
      sumTipEl.className = 'sum-tip';
      sumTipEl.hidden = true;
      document.body.appendChild(sumTipEl);
    }
    if (!on) { sumTipEl.hidden = true; return; }
    sumTipEl.innerHTML = '<span>' + esc(node.dataset.tip || '') + '</span><b>' + esc(node.dataset.dur || '') + '</b>';
    sumTipEl.hidden = false;
    const r = node.getBoundingClientRect();
    const tw = sumTipEl.offsetWidth, th = sumTipEl.offsetHeight;
    let x = r.left + r.width / 2 - tw / 2;
    x = Math.max(8, Math.min(window.innerWidth - tw - 8, x));
    let y = r.top - th - 8;
    if (y < 8) y = r.bottom + 8;
    sumTipEl.style.left = Math.round(x) + 'px';
    sumTipEl.style.top = Math.round(y) + 'px';
  }
  document.addEventListener('mouseover', e => {
    const b = e.target && e.target.closest ? e.target.closest('.sum-bar') : null;
    if (b) sumTip(b, true);
  });
  document.addEventListener('mouseout', e => {
    const b = e.target && e.target.closest ? e.target.closest('.sum-bar') : null;
    if (b) sumTip(b, false);
  });
  window.addEventListener('scroll', () => { if (sumTipEl && !sumTipEl.hidden) sumTipEl.hidden = true; }, true);

  /* ── achievements ──────────────────────────────────────────
     Five categories from his actual life, three tiers each
     (bronze / silver / gold) so nothing finishes in a week.
     Earned tiers are recorded in store.achievements.earned with
     the date they landed, so sync and backup carry them and a
     tier once earned is never lost — the streak one reads the
     longest run, not the current one. The first run seeds what
     he already has silently (no date, no celebration); anything
     crossed after that gets the duck. */
  const ACH_TIERS = ['Bronze', 'Silver', 'Gold'];
  const ACH_CATS = [
    { id: 'study', name: 'Study', icon: 'play' },
    { id: 'courses', name: 'Courses', icon: 'courses' },
    { id: 'daily', name: 'Daily', icon: 'daily' },
    { id: 'streak', name: 'Streak', icon: 'flame' },
    { id: 'apps', name: 'Applications', icon: 'apps' }
  ];
  const achCat = id => ACH_CATS.find(c => c.id === id) || ACH_CATS[0];
  const achEarned = () => {
    const a = store && store.achievements;
    return (a && a.earned && typeof a.earned === 'object') ? a.earned : {};
  };

  function achievementsData() {
    const byDay = focusByDay();
    const dayKeys = Object.keys(byDay).filter(d => byDay[d] > 0);
    const totalMin = Math.round(dayKeys.reduce((a, d) => a + byDay[d], 0) / 60);
    const sessions = (store.sessions || []).length;
    const doneTasks = store.tasks.filter(t => t.done);
    const goalNeed = goal() * 60;
    const goalDays = dayKeys.filter(d => byDay[d] >= goalNeed).length;

    /* longest streak ever, from the same kept-day rule as the flame:
       a session, a freeze, or every task ticked (3+ rows) */
    const dayTasks = {};
    store.tasks.forEach(t => {
      if (!t || t.skipped || isDayMarker(t) || !t.date) return;
      const e = dayTasks[t.date] || (dayTasks[t.date] = { n: 0, d: 0 });
      e.n++; if (t.done) e.d++;
    });
    const keptDay = ds => (byDay[ds] || 0) > 0 || isFrozen(ds) ||
      (!!dayTasks[ds] && dayTasks[ds].n >= 3 && dayTasks[ds].d === dayTasks[ds].n);
    let longest = 0, run = 0;
    for (let i = 729; i >= 0; i--) {
      if (keptDay(iso(addDays(parseISO(TODAY), -i)))) { run++; if (run > longest) longest = run; }
      else run = 0;
    }

    const cs = courses();
    let bestPct = 0, bestTitle = '', itemsDone = 0, coursesDone = 0;
    cs.forEach(c => {
      const pct = coursePct(c);
      if (pct > bestPct) { bestPct = pct; bestTitle = c.title || ''; }
      if (pct >= 100) coursesDone++;
      itemsDone += courseItems(c).filter(i => i.done).length;
    });
    /* full rotation days: every selected daily source ticked on one day */
    const rotByDay = {};
    doneTasks.forEach(t => {
      const ds = t.doneDate || t.date;
      if (!ds) return;
      const tag = String(t.tag || '').toLowerCase();
      const key = t.trackCourseId ? 'c:' + t.trackCourseId
        : (tag === 'ccna' || tag === 'mcsa' || tag === 'book') ? tag : '';
      if (!key) return;
      (rotByDay[ds] || (rotByDay[ds] = new Set())).add(key);
    });
    const rotationNeed = selectedTrackCourses().filter(c => !courseFinished(c)).length;
    const rotationDays = rotationNeed ? Object.values(rotByDay).filter(set => set.size >= rotationNeed).length : 0;

    const notes = dailyNotes();
    const reviews = notes.reduce((a, it) => a + srOf(it).reviews, 0);
    const mastered = notes.filter(it => srOf(it).interval >= 30).length;

    const allApps = apps();
    const interviews = allApps.filter(a => ['interview', 'offer'].includes(statusKey(a.status))).length;
    const offers = allApps.filter(a => statusKey(a.status) === 'offer').length;
    const followOk = allApps.filter(a => ['submitted', 'interview'].includes(statusKey(a.status)) && !appFollowDue(a)).length;

    const defs = [
      { id: 'sessions', cat: 'study', name: 'Focus sessions', sub: 'Sessions sat, start to finish', have: sessions, tiers: [1, 10, 50], unit: 'sessions' },
      { id: 'focusTime', cat: 'study', name: 'Hours focused', sub: 'Total time in the chair', have: totalMin, tiers: [60, 600, 3000], unit: 'min', fmt: v => fmtDur(v * 60) },
      { id: 'tasks', cat: 'study', name: 'Tasks done', sub: 'Everything you ticked off', have: doneTasks.length, tiers: [10, 50, 200], unit: 'tasks' },
      { id: 'goalDays', cat: 'study', name: 'Goal days', sub: 'Days you hit the daily goal', have: goalDays, tiers: [1, 7, 30], unit: 'days' },
      { id: 'coursePct', cat: 'courses', name: 'Course progress', sub: bestTitle ? 'Furthest along: ' + bestTitle : 'Your furthest course', have: bestPct, tiers: [25, 50, 100], unit: '%', fmt: v => v + '%' },
      { id: 'videos', cat: 'courses', name: 'Lessons finished', sub: 'Videos and items ticked in courses', have: itemsDone, tiers: [10, 50, 150], unit: 'lessons' },
      { id: 'coursesDone', cat: 'courses', name: 'Courses completed', sub: 'Taken all the way to 100%', have: coursesDone, tiers: [1, 2, 3], unit: 'courses' },
      { id: 'rotation', cat: 'courses', name: 'Full rotation days', sub: 'All daily sources done in one day', have: rotationDays, tiers: [1, 7, 30], unit: 'days' },
      { id: 'reviews', cat: 'daily', name: 'Daily reviews', sub: 'Notes graded in review', have: reviews, tiers: [1, 50, 200], unit: 'reviews' },
      { id: 'mastered', cat: 'daily', name: 'Notes mastered', sub: 'Notes on a 30-day review cycle or longer', have: mastered, tiers: [5, 25, 100], unit: 'notes' },
      { id: 'notes', cat: 'daily', name: 'Notes saved', sub: 'Terms kept in Daily', have: notes.length, tiers: [10, 50, 100], unit: 'notes' },
      { id: 'streak', cat: 'streak', name: 'Longest streak', sub: 'Best run ever — it never drops', have: longest, tiers: [3, 7, 30], unit: 'days' },
      { id: 'activeDays', cat: 'streak', name: 'Active days', sub: 'Days with any focus logged', have: dayKeys.length, tiers: [7, 30, 100], unit: 'days' },
      { id: 'apps', cat: 'apps', name: 'Applications sent', sub: 'Every application on the list', have: allApps.length, tiers: [10, 25, 50], unit: 'apps' },
      { id: 'interviews', cat: 'apps', name: 'Interviews reached', sub: 'Applications that got you in the room', have: interviews, tiers: [1, 3, 10], unit: 'interviews' },
      { id: 'offers', cat: 'apps', name: 'Offers', sub: 'The ones that said yes', have: offers, tiers: [1, 2, 3], unit: 'offers' },
      { id: 'followOk', cat: 'apps', name: 'Follow-ups under control', sub: 'Live applications with nothing overdue', have: followOk, tiers: [5, 10, 25], unit: 'apps' }
    ];

    const earned = achEarned();
    const list = defs.map(d => {
      const met = d.tiers.filter(n => d.have >= n).length;
      let recorded = 0;
      d.tiers.forEach((n, i) => { if (earned[d.id + ':' + i]) recorded = i + 1; });
      const level = Math.max(met, recorded);
      const need = level < d.tiers.length ? d.tiers[level] : null;
      const topAt = level > 0 && earned[d.id + ':' + (level - 1)] ? Number(earned[d.id + ':' + (level - 1)].at) || 0 : 0;
      return Object.assign({}, d, {
        met, level, need, got: level > 0, topAt,
        ratio: need ? Math.min(1, d.have / need) : 1,
        left: need ? Math.max(0, need - d.have) : 0
      });
    });
    const earnedTiers = list.reduce((a, x) => a + x.level, 0);
    const totalTiers = list.reduce((a, x) => a + x.tiers.length, 0);
    /* nearest to earn: highest share of the next tier, then fewest to go */
    const next = list.filter(x => x.need)
      .sort((a, b) => (b.ratio - a.ratio) || (a.left - b.left))[0] || null;
    return { list, got: list.filter(x => x.got), next, earnedTiers, totalTiers };
  }

  const achFmt = (a, v) => a.fmt ? a.fmt(v) : String(Math.round(v));

  function achCardMarkup(ach) {
    const n = ach.next;
    const cat = n ? achCat(n.cat) : null;
    return `<div class="ach-card">
      <div class="ach-badge${cat ? ' ach-cat-' + cat.id : ''}">${icon(cat ? cat.icon : 'flame')}</div>
      <div class="ach-main">
        <b>${n ? 'Next: ' + esc(n.name) + ' · ' + ACH_TIERS[n.level] : 'Every tier earned'}</b>
        <small>${n ? achFmt(n, Math.min(n.have, n.need)) + ' / ' + achFmt(n, n.need) + (n.fmt ? '' : ' ' + esc(n.unit)) + ' · ' + achFmt(n, n.left) + ' to go' : ach.earnedTiers + ' of ' + ach.totalTiers + ' tiers'}</small>
        <span class="ach-bar${cat ? ' ach-cat-' + cat.id : ''}"><i style="width:${n ? Math.round(n.ratio * 100) : 100}%"></i></span>
      </div>
      <button class="mini-save" data-nav="achievements">See all</button>
    </div>`;
  }

  /* earn check: runs after saves (debounced) and once after boot.
     First run seeds silently; later crossings record the date and
     celebrate. Recording calls save(), which queues one more check
     that finds nothing new and stops. */
  let achCheckTimer = 0;
  function queueAchCheck() {
    clearTimeout(achCheckTimer);
    achCheckTimer = setTimeout(() => {
      try { checkAchievements(); } catch (e) {}
      try { checkMilestones(); } catch (e) {}
    }, 700);
  }
  function checkAchievements() {
    if (!store || storeSource === 'empty') return;
    if (!store.achievements || typeof store.achievements !== 'object') store.achievements = {};
    const rec = store.achievements;
    if (!rec.earned || typeof rec.earned !== 'object') rec.earned = {};
    const data = achievementsData();
    const fresh = [];
    data.list.forEach(a => {
      for (let i = 0; i < a.met; i++) {
        const key = a.id + ':' + i;
        if (rec.earned[key]) continue;
        rec.earned[key] = { at: rec.seeded ? Date.now() : 0, u: Date.now() };
        if (rec.seeded) fresh.push({ a, tier: i });
      }
    });
    if (!rec.seeded) { rec.seeded = 1; rec.u = Date.now(); save(); return; }
    if (!fresh.length) return;
    rec.u = Date.now();
    save();
    if (document.hidden) {
      const top = fresh[fresh.length - 1];
      const body = fresh.length > 1
        ? fresh.length + ' إنجازات جديدة، آخرها ' + top.a.name + ' · ' + ACH_TIERS[top.tier]
        : top.a.name + ' · ' + ACH_TIERS[top.tier] + ' — البطه فخورة بيك';
      try { snBook(SN.achievement, 'achievement', Date.now() + 8000, body, '#/achievements'); } catch (e) {}
      try { showNotification('🏆 إنجاز جديد', body, 'achievement'); } catch (e) {}
      return;
    }
    celebrateAchievements(fresh);
    if (S.tab === 'profile' || S.tab === 'achievements') render();
  }

  /* small moments, not just tiers: the goal landing, the list clearing,
     a streak number worth naming. Each fires once — per day, or once
     ever for streaks — and the first run seeds silently so an update
     never celebrates yesterday. */
  function milestoneMoments(o) {
    o = o || {};
    const seen = o.seen || {};
    const out = [];
    const studied = Number(o.studied) || 0, g = Number(o.goal) || 0;
    if (g > 0 && studied >= g) out.push({
      key: 'goal:' + o.today, kicker: 'Daily goal done',
      title: 'finally done. proud of us.', sub: 'The duck put the string lights on.'
    });
    if ((Number(o.tasksTotal) || 0) >= 2 && o.tasksDone >= o.tasksTotal) out.push({
      key: 'tasks:' + o.today, kicker: 'List cleared',
      title: 'every task, ticked.', sub: 'Nothing left hanging over today.'
    });
    if ([3, 7, 14, 21, 30, 50, 100].includes(Number(o.streak))) out.push({
      key: 'streak:' + o.streak, kicker: o.streak + ' day streak',
      title: 'still here. still going.', sub: 'The plant in her room grew a little.'
    });
    return out.filter(m => !seen[m.key]);
  }
  function checkMilestones() {
    if (!store || storeSource === 'empty' || document.hidden) return;
    if (!store.milestones || typeof store.milestones !== 'object') store.milestones = {};
    const rec = store.milestones;
    if (!rec.seen || typeof rec.seen !== 'object') rec.seen = {};
    const tks = tasksOn(TODAY);
    const fresh = milestoneMoments({
      today: TODAY, studied: studiedMin(), goal: goal(),
      tasksDone: tks.filter(t => t.done).length, tasksTotal: tks.length,
      streak: streak(), seen: rec.seen
    });
    if (!fresh.length && rec.seeded) return;
    fresh.forEach(m => { rec.seen[m.key] = Date.now(); });
    /* keep the seen list small: streak keys stay, old day keys go */
    Object.keys(rec.seen).forEach(k => {
      if (!k.startsWith('streak:') && !k.endsWith(':' + TODAY)) delete rec.seen[k];
    });
    const first = !rec.seeded;
    rec.seeded = 1; rec.u = Date.now();
    save();
    if (!first && fresh.length) celebrateMoments(fresh);
  }
  function celebrateMoments(moments) {
    moments.forEach(m => achQueue.push({ kicker: m.kicker, title: m.title, sub: m.sub }));
    if (!achCelebrating) showNextAchCelebration();
  }

  let achCelebrating = false;
  const achQueue = [];
  function celebrateAchievements(fresh) {
    if (fresh.length > 2) {
      const top = fresh[fresh.length - 1];
      achQueue.push({ title: fresh.length + ' new achievements', sub: 'Latest: ' + top.a.name + ' · ' + ACH_TIERS[top.tier] });
    } else {
      fresh.forEach(f => achQueue.push({ title: f.a.name + ' · ' + ACH_TIERS[f.tier], sub: f.a.sub }));
    }
    if (!achCelebrating) showNextAchCelebration();
  }
  function showNextAchCelebration() {
    const item = achQueue.shift();
    if (!item) { achCelebrating = false; return; }
    achCelebrating = true;
    const host = document.createElement('div');
    host.className = 'ach-celebrate';
    host.setAttribute('role', 'status');
    host.innerHTML = `<img src="assets/duck/duck-tired-alpha.webp" alt="" aria-hidden="true">
      <div><small>${esc(item.kicker || 'Achievement earned')}</small><b>${esc(item.title)}</b><span>${esc(item.sub)}</span></div>`;
    document.body.appendChild(host);
    try { buzz([90, 60, 90]); } catch (e) {}
    try { burstConfetti(); } catch (e) {}
    let gone = false;
    const dismiss = () => {
      if (gone) return; gone = true;
      host.classList.add('done');
      setTimeout(() => { host.remove(); showNextAchCelebration(); }, 320);
    };
    host.addEventListener('click', dismiss);
    setTimeout(dismiss, 3600);
  }

  function weekBars(byDay) {
    const start = addDays(parseISO(TODAY), -((parseISO(TODAY).getDay() + 6) % 7));
    const vals = [];
    let max = 0;
    for (let i = 0; i < 7; i++) {
      const ds = iso(addDays(start, i));
      const v = byDay[ds] || 0;
      if (v > max) max = v;
      vals.push({ ds, v, letter: DOW1[i] });
    }
    const any = max > 0;
    return {
      any,
      markup: `<div class="wbars">${vals.map(x => {
        const h = any ? Math.max(4, Math.round((x.v / max) * 54)) : 4;
        const today = x.ds === TODAY ? ' today' : '';
        return `<span class="wbar${today}${x.v ? ' has' : ''}"><i style="height:${h}px"></i><b>${x.letter}</b></span>`;
      }).join('')}</div>`
    };
  }

  function weekTotals() {
    const byDay = focusByDay();
    const start = addDays(parseISO(TODAY), -((parseISO(TODAY).getDay() + 6) % 7));
    let secs = 0, best = 0, bestAt = '';
    for (let i = 0; i < 7; i++) {
      const ds = iso(addDays(start, i));
      const v = byDay[ds] || 0;
      secs += v;
      if (v > best) { best = v; bestAt = ds; }
    }
    return { secs, best, bestAt, byDay };
  }

  function courseMinutes(days) {
    const out = {};
    const from = iso(addDays(parseISO(TODAY), -(days - 1)));
    (store.sessions || []).forEach(x => {
      const d = dayOf(x.date);
      if (!d || d < from) return;
      const secs = sessionSecs(x);
      if (secs <= 0) return;
      let label = 'Free focus';
      const t = x.taskId ? store.tasks.find(k => k.id === x.taskId) : null;
      if (t) label = t.tag && t.tag !== 'General' ? t.tag + ' · ' + tTitle(t) : tTitle(t);
      else if (x.courseId) {
        const c = courses().find(k => k.id === x.courseId);
        if (c) label = c.title;
      }
      out[label] = (out[label] || 0) + secs;
    });
    return Object.entries(out).sort((a, b) => b[1] - a[1]).slice(0, 5);
  }

  function achievementsView() {
    const a = achievementsData();
    const row = x => {
      const cat = achCat(x.cat);
      const tierPills = x.tiers.map((n, i) =>
        `<span class="ach-tier t${i}${i < x.level ? ' on' : ''}" title="${ACH_TIERS[i]} · ${achFmt(x, n)}">${ACH_TIERS[i][0]}</span>`).join('');
      const state = x.level >= 3
        ? 'Gold earned' + (x.topAt ? ' · ' + shortDate(iso(new Date(x.topAt))) : '')
        : x.level > 0
          ? ACH_TIERS[x.level - 1] + ' earned' + (x.topAt ? ' · ' + shortDate(iso(new Date(x.topAt))) : '') + ' · next ' + ACH_TIERS[x.level]
          : 'Next: ' + ACH_TIERS[0];
      return `<div class="ach-row${x.got ? ' got' : ''}">
        <span class="ach-ico ach-cat-${cat.id}">${icon(cat.icon)}</span>
        <span class="ach-txt">
          <b>${esc(x.name)}</b>
          <small>${esc(x.sub)}</small>
          <small class="ach-state">${esc(state)}</small>
          <span class="ach-bar ach-cat-${cat.id}"><i style="width:${Math.round(x.ratio * 100)}%"></i></span>
        </span>
        <span class="ach-side">
          <span class="ach-tiers">${tierPills}</span>
          <small>${x.need ? achFmt(x, Math.min(x.have, x.need)) + ' / ' + achFmt(x, x.need) + (x.fmt ? '' : ' ' + esc(x.unit)) : achFmt(x, x.have) + (x.fmt ? '' : ' ' + esc(x.unit))}</small>
        </span>
      </div>`;
    };
    return `
    <header class="page-head">
      <div>
        <h1>Achievements</h1>
        <p class="head-sub">${a.list.length} TOTAL · ${a.earnedTiers} of ${a.totalTiers} tiers earned</p>
      </div>
      <button class="back-btn" data-nav="back" aria-label="Back">${icon('back')}<span>Back</span></button>
    </header>
    ${a.next ? `<div class="ach-next">${achCardMarkup(a)}</div>` : ''}
    ${ACH_CATS.map(cat => {
      const rows = a.list.filter(x => x.cat === cat.id);
      const got = rows.reduce((n, x) => n + x.level, 0);
      const total = rows.reduce((n, x) => n + x.tiers.length, 0);
      return `<div class="ach-group">
        <div class="ach-gl">${esc(cat.name)} <span>${got}/${total}</span></div>
        <div class="ach-list">${rows.map(row).join('')}</div>
      </div>`;
    }).join('')}`;
  }

  function historyView() {
    const list = (store.sessions || []).slice().sort((a, b) => String(b.date).localeCompare(String(a.date)));
    const byDay = {};
    list.forEach(x => { const d = dayOf(x.date) || TODAY; (byDay[d] = byDay[d] || []).push(x); });
    const days = Object.keys(byDay).sort().reverse();
    const todayMin = minutesOn(TODAY);
    const weekMin = days.slice(0, 7).reduce((n, d) => n + minutesOn(d), 0);
    return `
    <header class="page-head">
      <div>
        <h1>Session history</h1>
        <p class="head-sub">${list.length} sessions · today ${fmtStudied(todayMin)} · last 7 days ${fmtStudied(weekMin)}</p>
      </div>
      <button class="back-btn" data-nav="back" aria-label="Back">${icon('back')}<span>Back</span></button>
    </header>
    <button type="button" class="btn-main" data-act="log-session" style="width:100%;margin-bottom:12px">Add a session by hand</button>
    ${days.length ? days.map(d => {
      const rows = byDay[d];
      return `<div class="pv-sec-head"><h2>${esc(shortDate(d))}${d === TODAY ? ' · Today' : ''}</h2><span class="pv-count">${fmtStudied(minutesOn(d))}</span></div>
      <div class="list-card"><div class="list-stack">${rows.map(x => {
        const t = x.taskId ? store.tasks.find(k => k.id === x.taskId) : null;
        return `<div class="hist-row">
          <span class="h-main"><b dir="auto">${esc(t ? tTitle(t) : (x.title || 'Free focus'))}</b><small>${x.manual ? 'Logged by hand' : 'Timer'}</small></span>
          <span class="h-dur">${fmtDur(sessionSecs(x))}</span>
          <button type="button" class="pv-f-clear" data-act="pv-session-del" data-id="${esc(x.id || '')}" aria-label="Delete session">✕</button>
        </div>`;
      }).join('')}</div></div>`;
    }).join('') : emptyBlock('No sessions yet', 'Run the timer once and it lands here.', '', '')}`;
  }

  function weekShareText() {
    const w = weekTotals();
    const done = store.tasks.filter(t => t.done && t.doneDate && t.doneDate >= iso(addDays(parseISO(TODAY), -6))).length;
    const sessions = (store.sessions || []).filter(x => dayOf(x.date) >= iso(addDays(parseISO(TODAY), -6))).length;
    return 'This week: ' + fmtDur(w.secs) + ' focused across ' + sessions + ' session' + (sessions === 1 ? '' : 's') +
      ', ' + done + ' task' + (done === 1 ? '' : 's') + ' done — where i’m at.';
  }
  /* one way out for every share button: the installed app's own share sheet
     first, then the browser's, then the clipboard with a visible confirmation.
     The bridge returns true only when the sheet actually opened. */
  function shareText(title, text) {
    const b = nativeBridge();
    if (b && typeof b.share === 'function') {
      let out = null;
      try { out = b.share(title, text); } catch (e) { out = null; }
      if (out === true) { toast('Share sheet opened'); return; }
    }
    if (navigator.share) {
      navigator.share({ title: title, text: text }).catch(err => {
        if (!err || err.name !== 'AbortError') copyText(text);
      });
      return;
    }
    copyText(text);
  }
  function shareWeek() { shareText("Where I'm At", weekShareText()); }

  function reviewView() {
    const w = weekTotals();
    const done = store.tasks.filter(t => t.done && t.doneDate && t.doneDate >= iso(addDays(parseISO(TODAY), -6))).length;
    const sessions = (store.sessions || []).filter(x => dayOf(x.date) >= iso(addDays(parseISO(TODAY), -6))).length;
    const text = weekShareText();
    return `
    <header class="page-head">
      <div>
        <h1>Weekly review</h1>
        <p class="head-sub">your week in hours</p>
      </div>
      <button class="back-btn" data-nav="back" aria-label="Back">${icon('back')}<span>Back</span></button>
    </header>
    <div class="week-card">
      <b>${fmtDur(w.secs)}</b>
      <span>focused this week</span>
      <p>${sessions} session${sessions === 1 ? '' : 's'} · ${done} task${done === 1 ? '' : 's'} done</p>
      ${weekBars(w.byDay).markup}
    </div>
    <p class="profile-note">${esc(text)}</p>`;
  }

  function notifSW() {
    if (!('serviceWorker' in navigator)) return Promise.resolve(null);
    return navigator.serviceWorker.register('sw.js')
      .then(() => navigator.serviceWorker.ready)
      .catch(() => null);
  }

  const PUSH_WORKER = 'https://flow-push.yousefmuhammad217.workers.dev';
  const VAPID_PUBLIC = 'BAgc_sQMKsNm7mD2O_fcaMYl8rssZNz_Mfzgy4caHPRk9Gw0nCFOdKTRoVihKoFxMMbaV--ay6svtyFOUbQy3Es';

  function urlB64ToBytes(s) {
    const pad = '='.repeat((4 - s.length % 4) % 4);
    const raw = atob((s + pad).replace(/-/g, '+').replace(/_/g, '/'));
    const out = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  }

  function loggedToday() {
    return (store.sessions || []).some(x => dayOf(x.date || x.ts) === TODAY)
      || store.tasks.some(t => t.date === TODAY && t.done);
  }

  function pushPost(path, body) {
    if (PUSH_WORKER.indexOf('http') !== 0) return Promise.resolve(null);
    return fetch(PUSH_WORKER + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    }).then(r => r.json()).catch(() => null);
  }

  function pushFacts(extra) {
    return Object.assign({
      tz: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
      eveningAt: (store.settings || {}).eveningAt || '21:00',
      lastLoggedDay: loggedToday() ? TODAY : null
    }, extra || {});
  }

  function subscribePush() {
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) return Promise.resolve(false);
    return notifSW().then(reg => {
      if (!reg || !reg.pushManager) return false;
      return reg.pushManager.getSubscription().then(existing => existing || reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlB64ToBytes(VAPID_PUBLIC)
      })).then(sub => pushPost('/subscribe', pushFacts({
        subscription: sub.toJSON ? sub.toJSON() : sub
      }))).then(() => true);
    }).catch(() => false);
  }

  function pingPush() {
    if (!('serviceWorker' in navigator)) return;
    notifSW().then(reg => {
      if (!reg || !reg.pushManager) return;
      return reg.pushManager.getSubscription().then(sub => {
        if (!sub) return null;
        return pushPost('/ping', pushFacts({ endpoint: sub.endpoint }));
      });
    }).catch(() => {});
  }

  function showNotification(title, body, tag) {
    return notifSW().then(reg => {
      if (reg && reg.showNotification) {
        return reg.showNotification(title, {
          body, tag: tag || 'flow', renotify: true,
          icon: 'assets/duck/duck-tired.webp',
          badge: 'assets/duck/duck-tired.webp'
        });
      }
      if ('Notification' in window && Notification.permission === 'granted') return new Notification(title, { body });
      return null;
    }).catch(() => null);
  }

  /* live focus notification: one persistent notification that follows the
     session, refreshed as the minutes pass, gone when the session ends */
  let liveNotifAt = 0;
  function liveFocusNotif(force) {
    if (!running) return;
    const cap0 = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.FocusLive;
    if (!cap0 && (!('Notification' in window) || Notification.permission !== 'granted')) return;
    if (!force && Date.now() - liveNotifAt < 30000) return;
    liveNotifAt = Date.now();
    const left = Math.max(0, Math.ceil(remainingMs() / 60000));
    const end = new Date(running.paused ? Date.now() + running.pauseLeft : running.endsAt);
    const hh = String(end.getHours()).padStart(2, '0'), mm = String(end.getMinutes()).padStart(2, '0');
    const t = running.taskId ? store.tasks.find(x => x.id === running.taskId) : null;
    const cap = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.FocusLive;
    if (cap) {
      cap.start({ totalMs: running.total || 0, endsAt: running.paused ? Date.now() + running.pauseLeft : running.endsAt,
        title: running.paused ? 'paused' : clock(remainingMs()) + ' left',
        body: (t ? tTitle(t) + ' · ' : '') + 'فاضل ' + left + ' دقيقة',
        paused: !!running.paused }).catch(() => {});
      return;
    }
    notifSW().then(reg => {
      if (!reg || !reg.showNotification) return;
      reg.showNotification(running.paused ? '⏸ الفوكس واقف' : '🎯 فوكس شغال', {
        body: (t ? tTitle(t) + ' · ' : '') + 'فاضل ' + left + ' دقيقة · بينتهي ' + hh + ':' + mm,
        tag: 'focus-live', renotify: false, silent: true,
        icon: 'assets/duck/duck-tired.webp', badge: 'assets/duck/duck-tired.webp',
        data: { url: './#/focus' }
      });
    }).catch(() => {});
  }
  function clearLiveNotif() {
    liveNotifAt = 0;
    const cap = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.FocusLive;
    if (cap) { cap.stop().catch(() => {}); return; }
    notifSW().then(reg => reg && reg.getNotifications({ tag: 'focus-live' }))
      .then(list => (list || []).forEach(n => n.close())).catch(() => {});
  }
  function askPush() {
    const ln = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.LocalNotifications;
    if (ln) { ln.requestPermissions().then(r => toast(r && r.display === 'granted' ? 'Notifications on' : 'Not allowed')).catch(() => toast('Could not ask')); return; }
    if (!('Notification' in window)) { toast('This browser cannot show notifications'); return; }
    if (Notification.permission === 'granted') {
      notifSW().then(() => { toast('Notifications are already on'); render(); });
      return;
    }
    if (Notification.permission === 'denied') { toast('Notifications are blocked in the browser settings'); return; }
    Notification.requestPermission().then(perm => {
      if (perm === 'granted') { notifSW().then(() => subscribePush()).then(() => { toast('Notifications on'); render(); }); }
      else { toast('Not allowed'); render(); }
    }).catch(() => toast('Could not ask for permission'));
  }

  /* 1.10.x exposes setAlarms and nothing else, so the test is a real alarm
     thirty-five seconds out: the same path, the same notification, and the
     normal list is put back a minute and a half later. The wrapper's
     Scheduler.apply skips anything closer than 20 seconds, so 20 was never
     registered at all. */
  /* the exact title and body of the next notification the app would post, so a
     test shows the real thing instead of a canned line */
  function nextAlarmLine() {
    try {
      const a = (nativePayload().alarms || []).filter(x => x.at > Date.now()).sort((x, y) => x.at - y.at);
      const f = a[0];
      if (f && f.body) return { title: f.title || notifTitle('encourage', 0), body: f.body, at: f.at };
    } catch (e) {}
    return null;
  }

  function nativeTestAlarm() {
    const b = nativeBridge();
    if (!b || typeof b.setAlarms !== 'function') return false;
    const real = nextAlarmLine();
    testAlarm = {
      at: Date.now() + 35000,
      tag: 'flow:test:' + Date.now(),
      kind: 'test',
      title: (real && real.title) || notifTitle('encourage', 0),
      body: (real && real.body) || notifLine('encourage', 0),
      open: '#/tasks',
      minutes: 0,
      taskId: '',
      dayKey: TODAY
    };
    try {
      nativeJson = '';
      flowNativeSchedule();
      setTimeout(() => { testAlarm = null; nativeJson = ''; flowNativeSchedule(); }, 45000);
      return true;
    } catch (e) { testAlarm = null; return false; }
  }

  function testNotif() {
    /* inside the installed app the wrapper posts a real one, built exactly like
       the scheduled ones; the browser path below is only for the plain page */
    const b = nativeBridge();
    if (b) {
      if (typeof b.testNotification === 'function') {
        const real = nextAlarmLine();
        let out = null;
        try {
          out = real ? b.testNotification(real.title, real.body) : b.testNotification();
        } catch (e) {
          try { out = b.testNotification(); } catch (e2) { out = null; }
        }
        const msg = typeof out === 'string' && out ? out : (out === false ? 'The app could not post one' : 'Test notification sent');
        toast(msg.length > 90 ? msg.slice(0, 88) + '\u2026' : msg);
        if (out === false) setTimeout(() => { try { render(); } catch (e) {} }, 300);
        return;
      }
      if (nativeTestAlarm()) { toast('Test notification set for 35 seconds from now'); return; }
      toast('The app could not post one');
      return;
    }
    if (!('Notification' in window)) { toast('This browser cannot show notifications'); return; }
    if (Notification.permission !== 'granted') { askPush(); return; }
    const real = nextAlarmLine();
    showNotification((real && real.title) || notifTitle('encourage', 0), (real && real.body) || notifLine('encourage', 0)).then(() => toast('Test notification sent'));
  }

  function checkEvening() {
    const st = store.settings || (store.settings = {});
    const m = String(st.eveningAt || '21:00').match(/^(\d{1,2}):(\d{2})$/);
    if (!m) return;
    const target = Number(m[1]) * 60 + Number(m[2]);
    const now = new Date();
    if (now.getHours() * 60 + now.getMinutes() < target) return;
    if (st.eveningFiredOn === TODAY) return;
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    const logged = (store.sessions || []).some(x => dayOf(x.date || x.ts) === TODAY)
      || store.tasks.some(t => t.date === TODAY && t.done);
    if (logged) return;
    st.eveningFiredOn = TODAY;
    save();
    showNotification('Nothing logged today', 'A small block now beats a blank day. Even 10 minutes counts.');
  }

  /* the wrapper may answer with a boolean, a word, or a small JSON object;
     anything we cannot read stays unknown and the card says so instead of guessing */
  function nativeNotif() {
    const b = nativeBridge();
    if (!b || typeof b.notifState !== 'function') return { known: false, allowed: null };
    let raw = null;
    try { raw = b.notifState(); } catch (e) { return { known: false, allowed: null }; }
    if (raw === true || raw === false) return { known: true, allowed: raw };
    if (typeof raw === 'number') return { known: true, allowed: raw !== 0 };
    if (typeof raw !== 'string') return { known: false, allowed: null };
    const t = raw.trim().toLowerCase();
    if (t === 'true' || t === 'granted' || t === 'allowed' || t === 'on') return { known: true, allowed: true };
    if (t === 'false' || t === 'denied' || t === 'blocked' || t === 'off') return { known: true, allowed: false };
    if (t === '1' || t === 'yes') return { known: true, allowed: true };
    if (t === '0' || t === 'no') return { known: true, allowed: false };
    if (t.charAt(0) === '{') {
      try {
        const o = JSON.parse(raw);
        if (o && typeof o === 'object') {
          const allowed = typeof o.allowed === 'boolean' ? o.allowed : (typeof o.granted === 'boolean' ? o.granted : null);
          const enabled = typeof o.enabled === 'boolean' ? o.enabled : null;
          if (allowed === null && enabled === null) return { known: false, allowed: null };
          return { known: true, allowed: (allowed !== false) && (enabled !== false) };
        }
      } catch (e) {}
    }
    return { known: false, allowed: null };
  }

  function notifState() {
    if (inWrapper()) {
      const n = nativeNotif();
      if (!n.known) return 'Sent by the app';
      if (n.allowed) return 'On for this app';
      return bridgeHas('askNotif') ? 'Off \u00b7 allow below' : 'Off in Android settings';
    }
    if (!('Notification' in window)) return 'Not available in this browser';
    if (Notification.permission === 'granted') return 'On for this device';
    if (Notification.permission === 'denied') return 'Blocked in Chrome settings';
    return 'Off · tap to allow';
  }

  function settingsView() {
    pairRefresh();
    const name = (prefs.name || '').trim() || profileName();
    const st = store.settings || (store.settings = {});
    const num = (k, d) => Number(st[k]) || d;
    const goal = num('dayGoalMin', 120);
    const block = Math.max(5, Math.min(120, Number(st.sessionMin) || SESSION_MIN));
    const shortB = num('shortBreakMin', 5);
    const longB = num('longBreakMin', 15);
    const dayStart = num('dayStartHour', 0);
    const look = st.focusTheme === 'rings' || st.focusTheme === 'plain' ? 'rings' : 'duck';
    const dark = prefs.theme === 'dark';
    const chip = (attr, key, val, cur, label) => `<button class="s-chip${String(cur) === String(val) ? ' on' : ''}" ${attr}="${key}" data-val="${val}">${label}</button>`;
    const study = studySlots();
    const freezesLeft = freezes();
    const lastBackup = prefs.lastBackup ? shortDate(prefs.lastBackup) : 'never';
    const lastCopy = prefs.lastBackup ? new Date(prefs.lastBackup).toLocaleDateString([], { day: 'numeric', month: 'short' }) : 'never';
    const wrap = inWrapper();
    const nlog = notifLogText();
    const allowBtn = wrap ? '' : '<button class="btn-ghost" data-act="push">' + ((('Notification' in window) && Notification.permission === 'granted') ? 'Notifications on' : 'Allow notifications') + '</button>';
    const nst = wrap ? nativeNotif() : { known: false, allowed: null };
    const askBtn = (wrap && nst.known && !nst.allowed && bridgeHas('askNotif')) ? '<button class="btn-ghost" data-act="ask-notif">Allow notifications</button>' : '';
    const setBtn = (wrap && bridgeHas('notifSettings')) ? '<button class="btn-ghost" data-act="notif-settings">Android settings</button>' : '';
    const notifHint = wrap
      ? (bridgeHas('testNotification')
          ? "The test goes through the app itself, exactly like a scheduled one, and shows up straight away."
          : "The test goes through the app itself and shows up in about 35 seconds. If nothing arrives, allow notifications for Where I'm At in Android settings.")
      : "These come from the browser. Allow them once and this device keeps them.";

    return `
    <header class="page-head ms-head">
      <div><h1>Settings</h1><p class="ms-sub">Focus, reminders, appearance and your data — grouped so everything is easy to find.</p></div>
      <button class="back-btn" data-nav="back" aria-label="Back">${icon('back')}<span>Back</span></button>
    </header>
    <div class="ms-wrap">
    ${pvFilterBar('jump', S.setJumpOpen, 'Jump to a group', 0,
      '<div class="pv-jump-list">' + [['study','Study'],['notifications','Notifications'],['appearance','Appearance'],['home','Home screen'],['watch','Watch & health'],['permissions','Permissions'],['data','Data'],['about','About']]
        .map(([k,l]) => `<button type="button" data-act="pv-jump" data-val="${k}"><span>${l}</span><span>›</span></button>`).join('') + '</div>')}

    <div class="ms-g" id="setg-study">
      <p class="ms-gl">STUDY <span class="pv-gcount">9</span></p>
      <p class="ms-gw">How long a session runs, and what a good day counts as.</p>
      <div class="set-card">
        <div class="set-line">
          <span class="set-lbl">Goal &amp; session<small>${goal} min a day · ${block} min a session — set in the Goal popup</small></span>
          <button type="button" class="btn-ghost" data-act="goal-edit">Edit</button>
        </div>
        <div class="set-line">
          <span class="set-lbl">Short break<small>Between sessions</small></span>
          <span class="set-num"><input type="number" inputmode="numeric" min="1" max="30" step="1" value="${shortB}" data-num="shortBreakMin"><i>min</i></span>
        </div>
        <div class="set-line">
          <span class="set-lbl">Long break<small>After every fourth session</small></span>
          <span class="set-num"><input type="number" inputmode="numeric" min="5" max="60" step="5" value="${longB}" data-num="longBreakMin"><i>min</i></span>
        </div>
        <button class="set-toggle" data-cfg="alarmOn" data-val="${st.alarmOn ? 0 : 1}" role="switch" aria-checked="${!!st.alarmOn}">
          <span class="set-txt"><b>Session alarm</b><small>${st.alarmOn ? 'On · a ping when the block ends' : 'Off'}</small></span>
          <span class="switch${st.alarmOn ? ' on' : ''}" aria-hidden="true"><i></i></span>
        </button>
        <div class="set-line"><span class="set-lbl">Day starts<small>What still counts as last night</small></span><span class="set-chips">${chip('data-cfg', 'dayStartHour', 0, dayStart, 'Midnight')}${chip('data-cfg', 'dayStartHour', 6, dayStart, '6 AM')}</span></div>
        <div class="set-line">
          <span class="set-lbl">Streak freezes<small>Saves a missed day</small></span>
          <span class="set-val">${freezesLeft} left</span>
        </div>
              </div>
      <p class="ms-foot">A long break is offered after every fourth session. A missed day spends a freeze instead of breaking the streak; one is earned every 5 days, up to 3.</p>
    </div>

    <div class="ms-g" id="setg-notifications">
      <p class="ms-gl">NOTIFICATIONS <span class="pv-gcount">9</span></p>
      <p class="ms-gw">What arrives on your phone, and when.</p>
      <div class="set-card">
        <div class="set-line">
          <span class="set-lbl">Notifications<small>Smart reminders through the day</small></span>
          <span class="set-val">${esc(notifState())}</span>
        </div>
        <div class="ghost-row tight">
          ${allowBtn}
          ${askBtn}
          <button class="btn-ghost" data-act="test-notif">Send a test notification</button>
          ${setBtn}
        </div>
        <p class="set-hint">${esc(notifHint)}</p>
        <div class="set-line"><span class="set-lbl">Study item 1<small>First daily reminder</small></span><button type="button" class="set-time-btn" data-act="time-pick" data-target="study:0">${esc(study[0])} <span>↕</span></button></div>
        <div class="set-line"><span class="set-lbl">Study item 2<small>Second daily reminder</small></span><button type="button" class="set-time-btn" data-act="time-pick" data-target="study:1">${esc(study[1])} <span>↕</span></button></div>
        <div class="set-line"><span class="set-lbl">Study item 3<small>Third daily reminder</small></span><button type="button" class="set-time-btn" data-act="time-pick" data-target="study:2">${esc(study[2])} <span>↕</span></button></div>
        <div class="set-line"><span class="set-lbl">Daily plan<small>Evening plan reminder</small></span><button type="button" class="set-time-btn" data-act="time-pick" data-target="eveningAt">${esc(st.eveningAt || '21:00')} <span>↕</span></button></div>
      </div>
      <p class="ms-foot">Smart notifications by category through the day — morning plan, no-study check, midday progress, Daily review, application follow-ups, streak risk, tomorrow plan and more — each only when your real state calls for it, never in quiet hours (10:30 PM–7 AM). All of it fires from the installed app${wrap ? ' as Android notifications' : ''}.</p>
    </div>

    <div class="ms-g" id="setg-appearance">
      <p class="ms-gl">APPEARANCE <span class="pv-gcount">5</span></p>
      <p class="ms-gw">Only this device. Nothing here syncs.</p>
      <div class="set-card">
        <div class="set-line"><span class="set-lbl">Theme<small>Four dark themes · only this device</small></span><span class="set-chips">${chip('data-pref', 'pvTheme', 'slate', prefs.pvTheme, 'أردوازي')}${chip('data-pref', 'pvTheme', 'petrol', prefs.pvTheme, 'بترولي')}${chip('data-pref', 'pvTheme', 'charcoal', prefs.pvTheme, 'فحمي')}${chip('data-pref', 'pvTheme', 'night', prefs.pvTheme, 'أخضر ليلي')}</span></div>
        <div class="set-line"><span class="set-lbl">Font<small>How the app reads</small></span><span class="set-chips">${chip('data-pref', 'font', 'hand', prefs.font, 'Hand')}${chip('data-pref', 'font', 'clean', prefs.font, 'Clean')}${chip('data-pref', 'font', 'plain', prefs.font, 'Plain')}</span></div>
        <div class="set-line"><span class="set-lbl">Text size<small>Comfortable reading</small></span><span class="set-chips">${chip('data-pref', 'textSize', 's', prefs.textSize, 'S')}${chip('data-pref', 'textSize', 'm', prefs.textSize, 'M')}${chip('data-pref', 'textSize', 'l', prefs.textSize, 'L')}</span></div>
        ${iconRow()}
        <button class="set-toggle" data-pref="motion" role="switch" aria-checked="${prefs.motion}">
          <span class="set-txt"><b>Reduce motion</b><small>${prefs.motion ? 'On · calm' : 'Off · duck moves'}</small></span>
          <span class="switch${prefs.motion ? ' on' : ''}" aria-hidden="true"><i></i></span>
        </button>
        <button class="set-toggle" data-pref="haptics" role="switch" aria-checked="${prefs.haptics !== false}">
          <span class="set-txt"><b>Haptics</b><small>${prefs.haptics === false ? 'Off' : 'On · small ticks as you tap and swipe'}</small></span>
          <span class="switch${prefs.haptics === false ? '' : ' on'}" aria-hidden="true"><i></i></span>
        </button>
      </div>
    </div>

    <div class="ms-g" id="setg-home">
      <p class="ms-gl">HOME SCREEN <span class="pv-gcount">4</span></p>
      <p class="ms-gw">Widget sizes 1×1 to 4×4 — long-press the widget to resize; content adapts to size.</p>
      <div class="set-card">
        <div class="set-line"><span class="set-lbl">Widget sizes<small>1×1 duck · 2×1 next task · 2×2 today · 3×2 plan · 4×2 tasks · 3×3 progress · 4×3 full · 4×4 everything</small></span><span class="set-val">8 sizes</span></div>
        <div class="set-line"><span class="set-lbl">Duck assistant bubble<small>Floating duck over other apps · she reacts to your day · tap for «البطه معاك», drag to ✕ to close</small></span>
          <button type="button" class="btn-ghost" data-act="bubble-toggle">${bubbleState && bubbleState.running ? 'Hide' : (bubbleState && bubbleState.granted ? 'Show' : 'Allow')}</button></div>
        <div class="set-line"><span class="set-lbl">Bubble size / side / idle<small>Set from the bubble panel footer</small></span><span class="set-val">In panel</span></div>
        <div class="set-line"><span class="set-lbl">App shortcuts<small>Long-press the app icon: Today, Focus, Daily, New task</small></span><span class="set-val">On</span></div>
      </div>
    </div>

    <div class="ms-g" id="setg-watch">
      <p class="ms-gl">WATCH &amp; HEALTH <span class="pv-gcount">4</span></p>
      <div class="set-card">
        <div class="set-line"><span class="set-lbl">Watch day state<small>Sleep, steps and heart rate colour today's card</small></span>
          <button type="button" class="btn-ghost" data-act="connect-health">${healthState && healthState.granted ? 'Connected' : 'Connect'}</button></div>
        <div class="set-line"><span class="set-lbl">Samsung Watch control<small>Goal + Start/Pause/End in watch notifications</small></span>
          <button type="button" class="btn-ghost" data-act="watch-controls">Send</button></div>
        <div class="set-line"><span class="set-lbl">Sleep line<small>${healthDay() ? esc(healthDay().line) : 'No sleep data yet'}</small></span><span class="set-val">${healthState && healthState.granted ? 'Synced' : 'Off'}</span></div>
        <div class="set-line"><span class="set-lbl">Phone distraction report<small>Needs Android Usage access</small></span>
          <button type="button" class="btn-ghost" data-act="usage-access">${usageState && usageState.granted ? 'Allowed' : 'Allow'}</button></div>
      </div>
    </div>

    <div class="ms-g" id="setg-permissions">
      <p class="ms-gl">PERMISSIONS <span class="pv-gcount">5</span></p>
      <div class="set-card">
        <div class="set-line"><span class="set-lbl">Notifications<small>Reminders and live timer</small></span><span class="set-val">${esc(notifState())}</span></div>
        <div class="set-line"><span class="set-lbl">Display over other apps<small>Duck assistant bubble</small></span><span class="set-val">${bubbleState && bubbleState.granted ? 'Allowed' : 'Ask'}</span></div>
        <div class="set-line"><span class="set-lbl">Health Connect<small>Sleep, steps, heart rate</small></span><span class="set-val">${healthState && healthState.granted ? 'Allowed' : 'Ask'}</span></div>
        <div class="set-line"><span class="set-lbl">Usage access<small>Distraction report</small></span><span class="set-val">${usageState && usageState.granted ? 'Allowed' : 'Ask'}</span></div>
        <div class="set-line"><span class="set-lbl">Exact alarms<small>Session-end heads-up on time</small></span><button type="button" class="btn-ghost" data-act="notif-settings">Android settings</button></div>
      </div>
    </div>

    <div class="ms-g" id="setg-data">
      <p class="ms-gl">DATA <span class="pv-gcount">8</span></p>
      <p class="ms-gw">Where your plan lives, and how to keep a copy.</p>
      <div class="set-card">
        <div class="data-status">
          <div class="data-line"><i class="data-dot${dataState().ok ? '' : ' off'}"></i><b>${esc(dataState().t)}</b>${dataState().when ? `<span class="data-when">${esc(dataState().when)}</span>` : ''}</div>
          <p class="data-sub">On this device: ${store.tasks.length} tasks &middot; ${(store.sessions || []).length} sessions &middot; ${courses().length} courses &middot; ${apps().length} applications</p>
        </div>
        <button class="data-row top" data-act="sync-now"><span class="rt"><b>Sync now</b></span>${icon('chev')}</button>
        ${S.syncLink ? `<div class="data-field">
          <label class="data-flabel" for="syncLinkBox">Your sync link</label>
          <div class="data-frow"><input class="f-input data-lnk" id="syncLinkBox" readonly value="${esc(S.syncLink)}"><button class="data-sm" data-act="sync-copy">Copy</button></div>
          <p class="data-fhint">Paste it on the other device. It works once, for 10 minutes.</p>
        </div>` : ''}
        ${S.syncPaste ? `<div class="data-field">
          <label class="data-flabel" for="syncLinkIn">Paste the link from your other device</label>
          <div class="data-frow"><input class="f-input data-paste" id="syncLinkIn" placeholder="Paste the link here" autocomplete="off"><button class="data-sm" data-act="sync-connect">Connect</button></div>
          <p class="data-err" id="syncLinkErr" hidden></p>
          <p class="data-fhint">The link is the whole key. It works once, for 10 minutes.</p>
        </div>` : ''}
        <button class="data-row" data-act="sync-make"><span class="rt"><b>Add another device</b><small>Shows a link to paste on the other device</small></span>${icon('chev')}</button>
        <button class="data-row" data-act="sync-paste"><span class="rt"><b>Paste a link from another device</b><small>Use the link your other device made</small></span>${icon('chev')}</button>
        <button class="data-row" data-act="export"><span class="rt"><b>Save a copy</b><small>A file you can put back later</small></span>${icon('chev')}</button>
        <button class="data-row" data-act="backup-now"><span class="rt"><b>Back up now</b><small>Writes WhereImAt-backup.json to Documents, same as the daily automatic one</small></span>${icon('chev')}</button>
        <button class="data-row" data-act="restore-auto"><span class="rt"><b>Restore the automatic backup</b><small>Reads WhereImAt-backup.json from Documents</small></span>${icon('chev')}</button>
        <button class="data-row" data-act="restore"><span class="rt"><b>Put a copy back</b><small>Pick a file you saved before</small></span>${icon('chev')}</button>
        <input type="file" id="restoreFile" accept="application/json,.json" hidden>
        <p class="data-foot">Last copy: ${esc(lastCopy)}</p>
      </div>
    </div>

    <div class="ms-g">
      <p class="ms-gl">YOUR DATA · INSTINCT</p>
      <p class="ms-gw">The only thing outside this app that can see or change your plan.</p>
      <div class="set-card">
        <div class="data-status">
          <div class="data-line"><i class="data-dot${pairState().paired ? '' : ' off'}"></i><b>${esc(pairLabel())}</b></div>
          <p class="data-sub">${esc(pairSub())}</p>
        </div>
        ${pairState().waiting ? `<div class="data-field">
          <label class="data-flabel">Code for Instinct</label>
          <div class="data-frow"><b class="pair-code">${esc(pairState().code || '--------')}</b><button class="data-sm" data-act="pair-cancel">Cancel</button></div>
          <p class="data-fhint">The code works once, for ten minutes, and only for this device.</p>
        </div>` : ''}
        ${pairState().paired
          ? `<button class="data-row" data-act="pair-revoke"><span class="rt"><b>Unpair this device</b><small>Access stops straight away</small></span>${icon('chev')}</button>`
          : (pairState().waiting ? '' : `<button class="data-row top" data-act="pair-start"><span class="rt"><b>Pair this device with Instinct</b><small>Lets Instinct read and change your plan here</small></span>${icon('chev')}</button>`)}
        ${pairState().err ? `<p class="data-err">${esc(pairState().err)}</p>` : ''}
      </div>
    </div>

    <div class="ms-g ms-quiet">
      <p class="ms-gl">YOUR DATA · RECOVERY</p>
      <div class="set-card">
        ${presyncHas() ? `<button class="data-row warm" data-act="sync-undo"><span class="rt"><b>Go back to before the last sync</b><small>Puts this device back the way it was</small></span>${icon('chev')}</button>` : ''}
        ${presyncHas() ? `<button class="data-row" data-act="sync-undo-notes"><span class="rt"><b>Bring back notes from before the sync</b><small>Only the notes that are missing now</small></span>${icon('chev')}</button>` : ''}
        <button class="data-row" data-act="old-sync"><span class="rt"><b>Sync from the old app</b><small>Old app sync: ${esc(oldSyncLabel())}</small></span>${icon('chev')}</button>
        <button class="data-row" data-act="reset"><span class="rt"><b class="dang">Replace everything</b><small>Clears this app's copy and re-copies from your live app</small></span>${icon('chev')}</button>
        <p class="data-foot">Replace never deletes anything from your other app.</p>
      </div>
    </div>

    <div class="ms-g ms-quiet" id="setg-about">
      <p class="ms-gl">ABOUT <span class="pv-gcount">2</span></p>
      <div class="set-card">
        <div class="set-line"><span class="set-lbl">Version<small>Page build v${esc(pageBuild())} · ${esc(buildDate())}</small></span><span class="set-val">${esc(APP_VER)}</span></div>
        <div class="set-line"><span class="set-lbl">Installed app</span><span class="set-val">${esc(appVersion() || (inWrapper() ? 'unknown' : 'not detected'))}</span></div>
        <div class="set-line"><span class="set-lbl">Store</span><span class="set-val">${real ? (storeSource === 'derived' ? 'copied from your live app' : 'on this device') : (storeSource === 'empty' ? 'nothing on this device' : 'preview data')}</span></div>
        <div class="set-line fine"><span class="set-lbl">Wrapper</span><span class="set-val">${esc(wrapperCaps().length ? wrapperCaps().join(', ') : 'none')}</span></div>
        <button class="set-act fine" data-act="copy-version">Copy the version line</button>
        ${nlog ? `<button class="set-act fine" data-act="copy-notif-log">Copy the notification log</button>
        <p class="set-hint">${esc(nlog.slice(0, 600))}${nlog.length > 600 ? '\u2026' : ''}</p>` : ''}
        ${errLogText() ? `<button class="set-act fine" data-act="copy-err-log">Copy the page errors</button>
        <p class="set-hint">${esc(errLogText().slice(0, 600))}</p>` : ''}
      </div>
    </div>
    <p class="set-about">Where I'm At</p>
    </div>`;
  }

  /* the page build number is whatever the browser actually loaded */
  function pageBuild() {
    try {
      const list = Array.prototype.slice.call(document.querySelectorAll('script[src]')).filter(x => /\/app\.js/.test(x.src));
      const s = list[list.length - 1];
      const m = s && /[?&]v=(\d+)/.exec(s.src);
      if (m) return m[1];
    } catch (e) {}
    return '0';
  }
  function buildDate() {
    const d = (typeof window !== 'undefined' && window.FLOW_VERSION && window.FLOW_VERSION.date) || '';
    if (!d) return '';
    try { return new Date(d + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }); } catch (e) { return d; }
  }
  /* what the wrapper has recorded about the notifications it posted and what he
     did with them. Empty on a build that cannot answer, so the row never shows
     up as a dead button. */
  function notifLogText() {
    const b = nativeBridge();
    if (!b || typeof b.notifLog !== 'function') return '';
    try { const v = b.notifLog(); return (typeof v === 'string' ? v : '').slice(0, 4000); } catch (e) { return ''; }
  }
  function appVersion() {
    const b = nativeBridge();
    if (!b || typeof b.version !== 'function') return '';
    try { const v = b.version(); return (typeof v === 'string' && v.trim()) ? v.trim().slice(0, 24) : ''; } catch (e) { return ''; }
  }
  /* exactly the bridge methods this installed build answers to, so one paste
     from the phone says which build is on it */
  function wrapperCaps() {
    const b = nativeBridge();
    if (!b) return [];
    const names = ['setAlarms', 'studyStart', 'studyPause', 'studyResume', 'studyStop',
      'notifState', 'askNotif', 'testNotification', 'notifSettings', 'notifLog',
      'version', 'platform', 'pair', 'setSyncKey', 'toast', 'http', 'saveFile'];
    const out = [];
    for (let i = 0; i < names.length; i++) {
      try { if (typeof b[names[i]] === 'function') out.push(names[i]); } catch (e) {}
    }
    return out;
  }

  function versionLine() {
    const caps = wrapperCaps();
    const av = appVersion();
    const appPart = av ? ('app ' + av) : (nativeBridge() ? 'app unknown' : 'app not detected');
    return "Where I'm At \u00b7 page " + APP_VER + ' \u00b7 build v' + pageBuild() + ' \u00b7 ' + buildDate()
      + ' \u00b7 ' + appPart + ' \u00b7 wrapper ' + (caps.length ? caps.join(', ') : 'none');
  }

  function saveName() {
    const input = $('#setName');
    if (!input) return;
    const name = input.value.trim().replace(/\s+/g, ' ').slice(0, 24);
    prefs.name = name;
    savePrefs();
    render();
    toast(name ? 'Name saved' : 'Name cleared');
  }

  function setGoal(n) {
    if (!n) return;
    store.settings = store.settings || {};
    store.settings.dayGoalMin = n;
    save();
    render();
  }

  function toggleTheme() {
    prefs.theme = prefs.theme === 'dark' ? 'light' : 'dark';
    savePrefs();
    applyTheme();
    render();
    toast(prefs.theme === 'dark' ? 'Dark mode on' : 'Light mode on');
  }

  /* ── viewer ────────────────────────────────────────────── */
  function viewerMarkup() {
    if (!S.viewer) return '';
    if (S.viewer.kind === 'daily') {
      const it = dailyItems().find(x => x.id === S.viewer.id);
      if (!it) return '';
      const n = noteShape(it);
      return `
      <div class="viewer-top">
        <button class="vbtn" data-vact="close" aria-label="Back">${icon('back')}</button>
        <span class="vlabel">Daily note</span>
        <button class="vbtn" data-vact="note-menu" aria-label="Note menu">${icon('more')}</button>
      </div>
      ${S.noteMenu ? `<div class="note-menu"><button data-vact="edit-daily">Edit note</button><button class="danger" data-vact="del-daily">Delete note</button></div>` : ''}
      <div class="viewer-body note-body">
        <div class="note-card flashcard ${topicClass(topicOf(it))}">
          <div class="fc-head"><span class="fc-topic">${esc(topicOf(it))}</span><span class="fc-date">${esc(n.date)}</span>${noteBadge(it)}</div>
          <h1 class="viewer-title fc-term" id="viewerTitle" dir="auto">${esc(n.term)}</h1>
          ${recordImg(it.photoSrc) ? `<figure class="viewer-photo shared-photo"><img src="${esc(recordImg(it.photoSrc))}" alt=""></figure>` : ''}
          ${n.def ? `<section class="note-block nb-def">
            <span class="nb-label">What it is</span>
            <p dir="auto">${esc(n.def)}</p>
          </section>` : ''}
          ${n.keyPoints.length ? `<section class="note-block">
            <span class="nb-label">Key points</span>
            <div class="nb-list">${n.keyPoints.map(p => `<div class="nb-item${/[\u0590-\u08FF]/.test(p) ? ' rtl' : ''}"><span class="nb-dot" aria-hidden="true"></span><p class="nb-text" dir="auto">${esc(p)}</p></div>`).join('')}</div>
          </section>` : ''}
          ${n.example ? `<section class="note-block nb-example">
            <span class="nb-label">Example</span>
            <p dir="auto">${esc(n.example)}</p>
          </section>` : ''}
          ${n.needsEn ? `<section class="note-block">
            <p class="nb-pending">No English text for this note yet. Open the note menu and edit it to write one.</p>
          </section>` : ''}
          ${(() => { const sr = srOf(it); return `<section class="note-block sr-block">
            <span class="nb-label">Review</span>
            <p class="sr-state">${srDue(it) ? 'Due now' : 'Next review ' + shortDate(sr.due)}${sr.reviews ? ` · reviewed ${sr.reviews}×` : ''}${sr.lapses ? ` · forgotten ${sr.lapses}×` : ''}</p>
            <div class="sr-grade">
              <button type="button" class="sr-btn forgot" data-vact="note-forgot">Forgot</button>
              <button type="button" class="sr-btn remembered" data-vact="note-remembered">Remembered</button>
            </div>
          </section>`; })()}
        </div>
        ${(() => {
          const list = noteSeq();
          const i = list.findIndex(x => x.id === it.id);
          const total = list.length;
          if (total < 2) return '';
          const prev = i > 0 ? list[i - 1] : null;
          const next = i >= 0 && i < total - 1 ? list[i + 1] : null;
          return `<div class="note-nav">
            <button type="button" class="nav-btn" data-vact="note-prev"${prev ? '' : ' disabled'} aria-label="Previous note">${icon('back')}Previous</button>
            <span class="nav-count">${i + 1} of ${total}</span>
            <button type="button" class="nav-btn next" data-vact="note-next"${next ? '' : ' disabled'} aria-label="Next note">Next${icon('chev')}</button>
          </div>`;
        })()}
      </div>`;
    }
    if (S.viewer.kind === 'draft') {
      const d = drafts().find(x => x.id === S.viewer.id);
      if (!d) return '';
      const link = safeLink(d.link);
      const head = link ? hostOf(link) : '';
      return `
      <div class="viewer-top">
        <button class="vbtn" data-vact="close" aria-label="Back">${icon('back')}</button>
        <span class="vlabel">Draft</span>
        <button class="vpill" data-vact="edit-draft">Edit</button>
      </div>
      <div class="viewer-body">
        ${draftImg(d) ? `<figure class="viewer-photo"><img src="${esc(draftImg(d))}" alt=""></figure>`
          : link ? `<div class="link-card viewer-link">${linkPreviewMarkup(link)}</div>`
          : `<div class="viewer-blank ${catClass(d.cat)}" aria-hidden="true"><span>${esc((d.name || '·').trim().charAt(0).toUpperCase() || '·')}</span></div>`}
        <span class="viewer-date">${esc(d.cat || 'Draft')} · ${stamp(d.at)}</span>
        <h1 class="viewer-title" id="viewerTitle" dir="auto">${esc(en(d.name) || head || 'Untitled')}</h1>
        ${d.note ? `<p class="viewer-note" dir="auto">${esc(d.note)}</p>` : ''}
        ${safeUrl(link) ? `<a class="btn-main vopen" href="${esc(safeUrl(link))}" target="_blank" rel="noopener">${icon('link')}Open link</a>` : ''}
        <div class="draft-actions">
          <button type="button" data-vact="draft-task"${d.taskId ? ' disabled' : ''}>${d.taskId ? '✓ Task added' : 'Make task'}</button>
          <button type="button" data-vact="draft-course"${d.courseId ? ' disabled' : ''}>${d.courseId ? '✓ Course added' : 'Add course'}</button>
          <button type="button" data-vact="draft-pin">${d.pinned ? 'Unpin' : '📌 Pin'}</button>
          <button type="button" data-vact="draft-archive">${d.archivedAt ? 'Restore' : (d.cat === 'Buy later' ? 'Bought ✓' : 'Done ✓')}</button>
        </div>
        <div class="viewer-foot"><button class="btn-danger" data-vact="del-draft">Delete draft</button></div>
      </div>`;
    }
    return '';
  }

  function renderViewer() {
    const v = $('#viewer');
    if (!S.viewer) {
      v.hidden = true;
      v.innerHTML = '';
    } else {
      v.hidden = false;
      v.innerHTML = viewerMarkup();
      v.scrollTop = 0;
    }
    lockScroll();
  }

  function openViewer(kind, id) {
    S.noteMenu = false;
    S.viewer = { kind, id };
    renderViewer();
    pushRoute(S.tab, '#/' + S.tab, { viewer: true });
  }

  function closeViewer() {
    S.noteMenu = false;
    S.viewer = null;
    renderViewer();
  }

  /* ── focus mode ────────────────────────────────────────── */
  /* one clock for every place it is shown: the ring, the button, the focus page,
     the bubble and the bar all read the saved session, so they agree to the
     second instead of each counting on its own */
  function remainingMs() {
    if (!running) return 0;
    const l = store.live;
    if (l && running.liveId && l.id === running.liveId) return liveLeft();
    return running.paused ? Math.max(0, running.pauseLeft) : Math.max(0, running.endsAt - Date.now());
  }

  function focusTaskRecord() {
    const id = running ? running.taskId : S.focusInfo && S.focusInfo.taskId;
    return id ? (store.tasks || []).find(t => t.id === id) : null;
  }

  function breakMarkup() {
    const left = Math.max(0, breakRun.endsAt - Date.now());
    const total = breakRun.total || 1;
    const pct = Math.max(0, Math.min(100, (total - left) / total * 100));
    const long = breakRun.kind === 'long';
    return `
    <div class="focus-shell break-shell is-break">
      <header class="focus-top">
        <span class="focus-top-spacer"></span>
        <button class="fround" data-fact="break-skip" aria-label="Skip break">${icon('x')}</button>
      </header>
      <section class="focus-stage">
        <button type="button" class="focus-duck" data-fact="none" aria-label="On a break">
          <span class="duck-media"><img class="focus-poster" src="assets/duck/duck-tired-alpha.webp" alt="The duck on a break, pen down"></span>
          <span class="focus-whisper">off the desk.</span>
        </button>
      </section>
      <div class="focus-time">
        <b class="focus-clock" id="breakClock">${clock(left)}</b>
        <span class="focus-cap">${long ? 'long break left' : 'short break left'}</span>
      </div>
      <div class="focus-progress"><i id="breakBar" style="width:${pct}%"></i></div>
      <div class="focus-task">
        <h2>Break</h2>
        <p class="focus-sub hand">stand up, look out a window.</p>
      </div>
      <div class="focus-controls"><button class="focus-primary" data-fact="break-end">${icon('play')}<span>Back to work</span></button></div>
      <button class="focus-end" data-fact="break-skip">Skip break</button>
    </div>`;
  }

  function breakPlan() {
    const st = store.settings || {};
    const shortM = Math.max(1, Math.min(30, Number(st.shortBreakMin) || 5));
    const longM = Math.max(5, Math.min(60, Number(st.longBreakMin) || 15));
    const done = (store.sessions || []).filter(x => dayOf(x.date || x.ts) === TODAY).length;
    const kind = done > 0 && done % 4 === 0 ? 'long' : 'short';
    return { kind, mins: kind === 'long' ? longM : shortM };
  }

  function startBreak() {
    const plan = breakPlan();
    breakRun = { endsAt: Date.now() + plan.mins * 60000, total: plan.mins * 60000, kind: plan.kind };
    S.focusOpen = true;
    renderFocus();
    startTicker();
    breakStateNotif();
  }

  function endBreak(finished) {
    breakRun = null;
    breakStateNotif();
    stopTicker();
    if (finished) playAlarm();
    renderFocus();
    render();
    if (finished) toast('Break over · back to it');
  }

  function liveFocusMarkup() {
    const l = store.live || {};
    const device = esc(liveDeviceName());
    const task = l.taskId ? (store.tasks || []).find(t => t.id === l.taskId) : null;
    const title = l.title ? esc(l.title) : task ? esc(tTitle(task)) : '';
    const left = liveLeft();
    const pct = livePct();
    return `
    <div class="focus-shell live-focus is-live">
      <header class="focus-top">
        ${distractionButtonMarkup()}
        <span class="focus-top-spacer"></span>
        <button class="fround" data-fact="close" aria-label="Close focus">${icon('x')}</button>
      </header>
      <section class="focus-stage">
        <div class="focus-duck">
          <span class="duck-media"><img class="focus-poster" src="assets/duck/duck-tired-alpha.webp" alt="Duck studying at a desk"></span>
          <span class="focus-whisper">uff... one more task.</span>
        </div>
      </section>
      <div class="focus-time">
        <b class="focus-clock" id="liveFocusClock">${clock(left)}</b>
        <span class="focus-cap">left on ${device}</span>
      </div>
      <div class="focus-progress"><i id="liveFocusBar" style="width:${pct.toFixed(1)}%"></i></div>
      <div class="focus-task">
        <h2 dir="auto">${title || 'Focus'}</h2>
      </div>
      ${distractionPanelMarkup()}
      <div class="focus-controls"><button class="focus-primary" data-fact="live-stop">${icon('stop')}<span>Stop session</span></button></div>
      <button class="focus-end" data-fact="close">Back to my tasks</button>
    </div>`;
  }

  function focusMarkup() {
    if (breakRun) return breakMarkup();
    if (!running && !S.focusDone && store.live) return liveFocusMarkup();
    const task = focusTaskRecord();
    const done = S.focusDone;
    const total = done ? ((S.focusInfo && S.focusInfo.total) || SESSION_MIN * 60000)
      : running ? running.total : SESSION_MIN * 60000;
    const left = done ? 0 : running ? remainingMs() : total;
    const pct = total ? Math.max(0, Math.min(100, (total - left) / total * 100)) : 0;
    const mins = done ? Math.round((S.focusInfo && S.focusInfo.mins) || 0) : Math.ceil(left / 60000);
    const paused = !!(running && running.paused);
    const whisper = done ? 'finally done.'
      : paused ? 'uff... paused.'
      : 'uff... one more task.';
    const subs = (task && task.subs) || [];
    const subsMarkup = subs.length ? `<div class="fsubs">${subs.map(s => `
      <div class="fsub${s.done ? ' done' : ''}">
        <button class="subcheck" data-fact="sub" data-sub="${esc(s.id)}" aria-pressed="${s.done}" aria-label="${s.done ? 'Mark step not done' : 'Mark step done'}">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.2 4.2L19 6.8"/></svg>
        </button>
        <span class="fsub-t" dir="auto">${esc(en(s.title))}</span>
      </div>`).join('')}</div>` : '';
    const title = done ? 'Finally done.'
      : task ? tTitle(task) : 'Focus';
    const nextBreak = breakPlan();
    const controls = done
      ? `<button class="focus-primary" data-fact="again">${icon('play')}<span>Another ${SESSION_MIN} min</span></button>
         <button class="focus-secondary" data-fact="break-start">${nextBreak.mins} min break</button>`
      : `<button class="focus-primary" data-fact="toggle" id="focusPause">${icon(paused ? 'play' : 'pause')}<span>${paused ? 'Resume' : 'Pause'}</span></button>
         <button class="focus-secondary" data-fact="plus5" aria-label="Add five minutes">+5</button>`;

    return `
    <div class="focus-shell${done ? ' is-done' : paused ? ' is-paused' : ' is-running'}">
      <header class="focus-top">
        ${done ? '<span class="focus-top-spacer"></span>' : distractionButtonMarkup() + '<span class="focus-top-spacer"></span>'}
        <button class="fround" data-fact="close" aria-label="Close focus">${icon('x')}</button>
      </header>

      <section class="focus-stage">
        <button type="button" class="focus-duck" data-fact="duck" aria-label="Tap the duck for a little encouragement">
          <span class="duck-media"><img class="focus-poster" src="assets/duck/duck-tired-alpha.webp" alt="Duck ${done ? 'done for today' : 'studying at a desk'}"></span>
          <span class="focus-whisper" id="focusWhisper">${whisper}</span>
        </button>
      </section>

      <div class="focus-time">
        <b class="focus-clock" id="focusClock">${done ? mins + '<small>m</small>' : clock(left)}</b>
        <span class="focus-cap" id="focusCap">${done ? 'logged' : paused ? 'paused' : 'left'}</span>
      </div>
      <div class="focus-progress" role="progressbar" aria-label="Session progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(pct)}"><i id="focusBar" style="width:${pct}%"></i></div>
      <div class="focus-progress-meta"><span id="focusElapsed">${clock(Math.max(0, total - left))} in</span><span id="focusTotal">${Math.round(total / 60000)} min block</span></div>

      <div class="focus-task">
        <h2 id="focusTitle" dir="auto">${esc(en(title))}</h2>
      </div>

      ${subsMarkup}
      ${done ? '' : distractionPanelMarkup()}

      <div class="focus-controls">${controls}</div>
      <button class="focus-end" data-fact="${done ? 'close' : 'end'}">${done ? 'Back to tasks' : 'End session'}</button>
    </div>`;
  }


  /* ── share today's study ─────────────────────────────────
     A dark card in the focus screen's own clothes, but the number is the
     whole day: every session written down today plus the stretch still
     being sat, against the daily goal. Native share sheet with the image
     file where the wrapper offers it, Web Share where the browser does,
     and a plain download / text share underneath both. */
  let shareBusy = false;
  function fmtDayTotal(mins) {
    const n = Math.max(0, Math.round(Number(mins) || 0));
    if (n < 60) return n + 'm';
    const h = Math.floor(n / 60), r = n % 60;
    return h + 'h' + (r ? ' ' + String(r).padStart(2, '0') + 'm' : '');
  }
  /* the unwritten stretch of a session running on the other device, clipped
     to today the same way liveSegMin clips this device's */
  function remoteLiveTodayMin() {
    const l = store.live;
    if (!l || running) return 0;
    const delta = Math.max(0, liveElapsed(l) / 1000 - loggedSecsFor(l.id));
    if (!delta) return 0;
    const end = l.paused ? (Number(l.pausedAt) || Date.now()) : Date.now();
    const from = Math.max(end - delta * 1000, dayStartOf(end));
    return Math.max(0, (end - from) / 60000);
  }
  function todayShareState() {
    const totalMin = Math.max(0, Math.round(studiedMin() + remoteLiveTodayMin()));
    const goalMin = Math.max(1, goal());
    const pct = Math.max(0, Math.min(100, totalMin / goalMin * 100));
    const liveId = (running && running.liveId) || (store.live && store.live.id) || '';
    let sessions = sessionsOn(TODAY).length;
    if ((running || store.live) && liveId) {
      const base = 's-' + liveId;
      const written = sessionsOn(TODAY).some(x => {
        const id = String((x && x.id) || '');
        return id === base || id.indexOf(base + '-') === 0;
      });
      if (!written) sessions += 1;
    }
    const total = fmtDayTotal(totalMin);
    const goalDone = totalMin >= goalMin;
    return {
      totalMin, goalMin, pct, sessions, streak: streak(),
      clockText: total,
      cap: 'studied today',
      goalText: goalDone
        ? 'daily goal done · ' + fmtDayTotal(goalMin)
        : total + ' of ' + fmtDayTotal(goalMin) + ' goal · ' + Math.round(pct) + '%',
      statsText: sessions + (sessions === 1 ? ' session' : ' sessions')
        + ' · ' + streak() + ' day streak',
      doneTitles: tasksOn(TODAY).filter(t => t.done).slice(0, 3).map(t => tTitle(t)),
      sleepText: healthDay() ? healthDay().line.split(' · ')[0] : '',
      week: (() => {
        const byDay = focusByDay(); const vals = [];
        for (let i = 6; i >= 0; i--) vals.push(Math.round((byDay[iso(addDays(parseISO(TODAY), -i))] || 0) / 60));
        return vals;
      })(),
      dateText: shareDateLabel(),
      text: total + ' studied today' + (goalDone ? ' · daily goal done' : '')
        + " — where i'm at"
    };
  }

  function blobToBase64(blob) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result || '').split(',')[1] || '');
      r.onerror = reject;
      r.readAsDataURL(blob);
    });
  }

  async function deliverShareImage(blob, text) {
    const share = capPlugin('Share');
    const fs = capPlugin('Filesystem');
    if (share && fs) {
      try {
        const path = 'focus-today.png';
        await fs.writeFile({ path, data: await blobToBase64(blob), directory: 'CACHE' });
        const uri = await fs.getUri({ path, directory: 'CACHE' });
        await share.share({ title: "Where I'm At", text, files: [uri.uri], dialogTitle: "Share today's study" });
        return;
      } catch (err) {
        if (err && /cancel|abort/i.test(String(err.message || err))) return;
        /* fall through to the web routes */
      }
    }
    const file = new File([blob], 'focus-today.png', { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [file] }) && navigator.share) {
      try { await navigator.share({ files: [file], title: "Where I'm At", text }); return; }
      catch (err) { if (err && err.name === 'AbortError') return; }
    }
    if (navigator.share) {
      try { await navigator.share({ title: "Where I'm At", text }); return; }
      catch (err) { if (err && err.name === 'AbortError') return; }
    }
    downloadBlob(blob, 'focus-today.png');
  }

  function shareTodayCard() {
    if (shareBusy) return;
    shareBusy = true;
    const st = todayShareState();
    const W = 900, H = 1350;
    const cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    const g = cv.getContext('2d');
    const grad = g.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#0a1a14'); grad.addColorStop(.55, '#07120d'); grad.addColorStop(1, '#050d09');
    g.fillStyle = grad; g.fillRect(0, 0, W, H);
    const glow = g.createRadialGradient(W / 2, 430, 40, W / 2, 430, 460);
    glow.addColorStop(0, 'rgba(99,230,190,.14)'); glow.addColorStop(1, 'rgba(99,230,190,0)');
    g.fillStyle = glow; g.fillRect(0, 0, W, H);
    g.textAlign = 'center';
    const finish = () => {
      g.fillStyle = 'rgba(230,245,238,.55)';
      g.font = '600 26px Sora, system-ui, sans-serif';
      g.fillText(st.dateText, W / 2, 120);
      g.fillStyle = 'rgba(230,245,238,.82)';
      g.font = '600 52px Caveat, "Segoe Script", cursive';
      g.fillText('uff... one more task.', W / 2, 640);
      g.fillStyle = '#ffffff';
      g.font = '700 150px Sora, system-ui, sans-serif';
      g.fillText(st.clockText, W / 2, 800);
      g.fillStyle = 'rgba(230,245,238,.66)';
      g.font = '600 30px Sora, system-ui, sans-serif';
      g.fillText(st.cap, W / 2, 852);
      const bx = 90, bw = W - 180, by = 905;
      g.fillStyle = 'rgba(255,255,255,.16)';
      g.beginPath();
      if (g.roundRect) g.roundRect(bx, by, bw, 8, 4); else g.rect(bx, by, bw, 8);
      g.fill();
      if (st.pct > 0) {
        g.fillStyle = '#63e6be';
        g.beginPath();
        if (g.roundRect) g.roundRect(bx, by, Math.max(8, bw * st.pct / 100), 8, 4); else g.rect(bx, by, bw * st.pct / 100, 8);
        g.fill();
      }
      g.fillStyle = 'rgba(230,245,238,.75)';
      g.font = '600 30px Sora, system-ui, sans-serif';
      g.fillText(st.goalText, W / 2, 972);
      g.fillStyle = 'rgba(230,245,238,.55)';
      g.font = '600 28px Sora, system-ui, sans-serif';
      g.fillText(st.statsText + (st.sleepText ? ' · ' + st.sleepText.toLowerCase() : ''), W / 2, 1032);
      /* the day itself: what got ticked, then the week as seven bars */
      g.font = '600 27px Sora, system-ui, sans-serif';
      g.fillStyle = 'rgba(185,244,223,.85)';
      st.doneTitles.forEach((t, i) => {
        const label = '✓ ' + (t.length > 38 ? t.slice(0, 37) + '…' : t);
        g.fillText(label, W / 2, 1092 + i * 40);
      });
      const wMax = Math.max(1, ...st.week);
      st.week.forEach((v, i) => {
        const bw2 = 34, bh = Math.max(6, v / wMax * 64);
        const x = W / 2 - 3 * 52 - bw2 / 2 + i * 52;
        g.fillStyle = i === 6 ? '#63e6be' : 'rgba(255,255,255,.28)';
        g.beginPath();
        if (g.roundRect) g.roundRect(x, 1230 - bh, bw2, bh, 6); else g.rect(x, 1230 - bh, bw2, bh);
        g.fill();
      });
      g.fillStyle = 'rgba(230,245,238,.55)';
      g.font = '600 44px Caveat, "Segoe Script", cursive';
      g.fillText("where i'm at.", W / 2, 1310);
      cv.toBlob(blob => {
        shareBusy = false;
        if (!blob) { toast('Could not make the image'); return; }
        deliverShareImage(blob, st.text);
      }, 'image/png');
    };
    const img = new Image();
    img.onload = () => {
      const w = 640, h = Math.round(img.height * (w / img.width));
      g.drawImage(img, (W - w) / 2, 300, w, h);
      finish();
    };
    img.onerror = finish;
    img.src = 'assets/duck/duck-tired-alpha.webp';
  }

  function renderFocus() { renderFocusBody(); paintClocks(); }
  function renderFocusBody() {
    const el = $('#focusv');
    syncSystemBars();
    if (!el) return;
    if (!S.focusOpen || (!running && !S.focusDone && !breakRun && !store.live)) {
      el.hidden = true;
      el.innerHTML = '';
      lockScroll();
      return;
    }
    el.hidden = false;
    el.innerHTML = focusMarkup();
    el.scrollTop = 0;
    lockScroll();
  }

  // the bar's pill opens this: the full clock and Stop for a session that is
  // running on the phone
  function openLiveFocus() {
    if (!store.live || running) return;
    liveMini = true;
    paintLive();
    S.focusOpen = true;
    renderFocus();
  }

  function openFocus() {
    if (!running && !S.focusDone && !store.live) return;
    S.focusOpen = true;
    renderFocus();
  }

  function closeFocus() {
    S.distractOpen = false;
    S.distractReason = '';
    breakRun = null;
    if (typeof breakStateNotif === 'function') breakStateNotif();
    S.focusOpen = false;
    S.focusDone = false;
    S.focusInfo = null;
    renderFocus();
    render();   // home/day strip/stats pick up minutes committed by a pause
  }

  let duckLineTimer = null;
  function boopDuck(btn) {
    const line = $('#focusWhisper');
    const lines = S.focusDone ? DUCK_DONE : DUCK_WORK;
    const next = lines[duckTapIdx++ % lines.length];
    const reduce = prefersReduce();
    if (line) {
      if (reduce) line.textContent = next;
      else {
        line.classList.add('whisper-out');
        clearTimeout(duckLineTimer);
        duckLineTimer = setTimeout(() => { line.textContent = next; line.classList.remove('whisper-out'); }, 190);
      }
    }
    if (!btn || reduce) return;
    btn.classList.remove('boop');
    void btn.offsetWidth;
    btn.classList.add('boop');
    clearTimeout(duckBoopTimer);
    duckBoopTimer = setTimeout(() => btn.classList.remove('boop'), 620);
  }

  function syncFocusPause() {
    const paused = !!(running && running.paused);
    const b = $('#focusPause');
    if (b) b.innerHTML = icon(paused ? 'play' : 'pause') + `<span>${paused ? 'Resume' : 'Pause'}</span>`;
    const cap = $('#focusCap');
    if (cap) cap.textContent = paused ? 'paused' : 'left';
    const live = $('.focus-live');
    if (live) { live.textContent = paused ? 'paused' : 'live'; live.className = 'focus-live ' + (paused ? 'paused' : 'live'); }
    const shell = $('.focus-shell');
    if (shell) { shell.classList.toggle('is-paused', paused); shell.classList.toggle('is-running', !paused); }
    const clockEl = $('#focusClock');
    if (clockEl) clockEl.textContent = clock(remainingMs());
  }

  function togglePause(actionAt, nativePauseLeft) {
    if (!running) return;
    if (running.paused) {
      running.paused = false;
      running.endsAt = Date.now() + running.pauseLeft;
      running.segStart = Date.now();
      syncFocusPause();
      updateTimer();
      nativeSession('studyResume');
      nativeSession('studyStart', sessionPayload(running.taskId ? store.tasks.find(x => x.id === running.taskId) : null));
      livePauseState(false);
      liveFocusNotif(true);
      scheduleFocusEnd();
      sessionStateNotifs(false);
    } else {
      /* a pause pressed in the notification while the app was killed is
         reconciled on reopen: commit only up to when he actually pressed
         it, never up to the reopen, or the paused gap counts as study */
      const at = Math.min(Date.now(), Number(actionAt) || Date.now());
      running.pauseLeft = Number(nativePauseLeft) > 0
        ? Number(nativePauseLeft)
        : Math.max(0, running.endsAt - at);
      running.pausedAt = at;
      commitSegment(false, at);
      running.paused = true;
      syncFocusPause();
      goalCheck();
      render();
      nativeSession('studyPause');
      livePauseState(true);
      liveFocusNotif(true);
      scheduleFocusEnd();
      sessionStateNotifs(false);
    }
  }

  function addFive() {
    if (!running) return;
    running.total += 5 * 60000;
    if (running.paused) running.pauseLeft += 5 * 60000;
    else running.endsAt += 5 * 60000;
    const l = store.live;
    if (l && running.liveId && l.id === running.liveId) { l.totalMs = (Number(l.totalMs) || 0) + 5 * 60000; liveWrite(); }
    updateTimer();
    liveFocusNotif(true);
    scheduleFocusEnd();
    sessionStateNotifs(false);
    toast('5 more minutes');
  }

  /* ── sheets ────────────────────────────────────────────── */
  function lockScroll() {
    document.body.classList.toggle('locked', !!(S.sheet || S.viewer || S.focusOpen));
  }

  function emptyStore() {
    return normalize({
      tasks: [], sessions: [], drafts: [],
      items: { apps: [], courses: [], daily: [], drafts: [] },
      settings: { theme: 'light', focusTheme: 'duck', goalMin: 45, dayGoalMin: 120, shortBreakMin: 5, longBreakMin: 15 },
      freezes: 0, frozen: false, frzAwarded: 0
    }) || {
      tasks: [], sessions: [], drafts: [],
      items: { apps: [], courses: [], daily: [], drafts: [] },
      settings: {}, freezes: 0, frozen: false, frzAwarded: 0
    };
  }

  function restoreNeeded() {
    if (storeSource !== 'empty') return false;
    return !(store.tasks || []).length && !(store.sessions || []).length && !courses().length && !drafts().length;
  }

  function resetFlow() {
    let live = null;
    try { live = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { live = null; }
    if (!live || !Array.isArray(live.tasks)) { toast('There is no live app copy on this device to read'); return; }
    const fresh = normalize(deriveFromLive(live));
    if (!fresh) { toast('That copy could not be read'); return; }
    const prev = store || {};
    const keep = (a, b) => (Array.isArray(a) && a.length) ? a : (Array.isArray(b) ? b : a);
    if (fresh.items) {
      fresh.items.apps = keep(fresh.items.apps, prev.items && prev.items.apps);
      fresh.items.drafts = keep(fresh.items.drafts, (prev.items && prev.items.drafts) || prev.drafts);
    }
    fresh.drafts = keep(fresh.drafts, prev.drafts);
    const keptApps = (fresh.items && fresh.items.apps || []).length;
    store = fresh;
    real = true;
    storeSource = 'derived';
    save();
    render();
    toast('Where I\'m At now holds a fresh copy of the live app: ' + store.tasks.length + ' tasks, ' + (store.sessions || []).length + ' sessions' + (keptApps ? ', and your ' + keptApps + ' applications kept' : ''));
  }

  async function exportStore() {
    const blob = new Blob([await backupText()], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'where-im-at-backup-' + TODAY + '.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    prefs.lastBackup = new Date().toISOString();
    savePrefs();
    if (S.tab === 'settings') render();
    toast('Backup saved');
  }

  function restoreBackup() { openSheet('restore'); }
  /* the deliberate way out of the empty state: from here on this device keeps
     what is typed, and the guard in save() lets it through */
  function startFresh() {
    real = true;
    storeSource = 'flow';
    save();
    render();
    toast('This device now keeps what you add');
  }
  function startFreshAsk() {
    askConfirm({
      title: 'Start fresh on this device?',
      body: 'This phone has none of your work, so nothing is lost here. From now on, what you add is kept on this device.',
      ok: 'Start fresh', cancel: 'Not now', safe: true,
      run: startFresh
    });
  }


  function applyRestoreText(text) {
    let parsed = null;
    try { parsed = JSON.parse(String(text || '').trim()); } catch (e) { parsed = null; }
    if (!parsed || typeof parsed !== 'object') { toast('That is not a backup file'); return false; }
    let data = parsed.data && typeof parsed.data === 'object' ? parsed.data : parsed;
    if (data.store && typeof data.store === 'object') data = data.store;
    let o = null;
    if (data && data.items && (data.tasks || data.sessions || data.drafts)) {
      try { o = normalize(deriveFromLive(JSON.parse(JSON.stringify(data)))); } catch (e) { o = null; }
    }
    if (!o) { try { o = normalize(JSON.parse(JSON.stringify(data))); } catch (e) { o = null; } }
    const count = o ? ((o.tasks || []).length + (o.sessions || []).length + (o.drafts || []).length) : 0;
    if (!o || !count) { toast('No tasks or sessions in that backup'); return false; }
    store = o;
    real = true;
    storeSource = 'restored';
    save();
    restoreBackupPhotos(parsed.photos).then(() => { render(); }).catch(() => {});
    closeSheet();
    S.tab = 'tasks';
    render();
    toast('Backup restored');
    return true;
  }

  function applyRestore(file) {
    if (!file) return;
    const fr = new FileReader();
    fr.onload = () => applyRestoreText(fr.result);
    fr.onerror = () => toast('Could not read that file');
    fr.readAsText(file);
  }

  function sheetMarkupRestore() {
    return `
      ${sheetTitle('Restore a backup')}
      <p class="f-hint">Paste the text of a backup file, or choose the file. Nothing is deleted from your other copy.</p>
      <label class="f-label" for="pasteBackup">Paste the backup</label>
      <textarea class="f-input f-area" id="pasteBackup" rows="5" placeholder='{"format":"wia-export", ...}' dir="ltr" spellcheck="false"></textarea>
      <div class="sheet-actions">
        <button type="button" class="btn-main" data-act="restore-paste">Restore this text</button>
        <button type="button" class="btn-ghost" data-act="restore-file">Choose a file</button>
        <input type="file" id="restoreFile" accept="application/json,.json,text/plain" hidden>
      </div>`;
  }

  function openSheet(kind, opts) {
    S.sheet = Object.assign({ kind, mode: 'add' }, opts || {});
    if (kind === 'goal') {
      Object.assign(S.sheet, { gField: 'day', gDay: goal(), gSess: SESSION_MIN });
    }
    if (kind === 'log') {
      Object.assign(S.sheet, { day: TODAY });
    }
    if (kind === 'task') {
      if (S.sheet.mode === 'edit') {
        const t = (store.tasks || []).find(x => x && x.id === S.sheet.id) || {};
        Object.assign(S.sheet, {
          day: t.date || S.date, subs: (t.subs || []).slice(), prio: t.prio || 'medium',
          repeat: t.repeat || 'never', track: t.tag || 'General', title: t.title || '',
          notes: t.notes || '', subDraft: '',
          estAccepted: Number(t.estHintAccepted) || 0
        });
        S.est = Number(t.est) || 0;
      } else {
        Object.assign(S.sheet, {
          day: S.date, subs: [], prio: 'medium', repeat: 'never',
          track: 'General', title: '', notes: '', subDraft: '', estAccepted: 0
        });
      }
    }
    renderSheet();
    $('#sheet').style.transform = '';
    $('#scrim').style.opacity = '';
    $('#scrim').hidden = false;
    $('#sheet').hidden = false;
    lockScroll();
    syncSystemBars();
    pushRoute(S.tab, '#/' + S.tab, { sheet: kind });
    sheetPushed = true;
    if (kind !== 'sharein') setTimeout(() => {
      const f = $('#sheetBody .f-input');
      if (f) f.focus({ preventScroll: true });
    }, 140);
  }

  function closeSheet(fromPop) {
    S.sheet = null;
    const shEl = $('#sheet'), scEl = $('#scrim');
    if (shEl) { shEl.style.transform = ''; shEl.classList.remove('dragging', 'sheet-settle'); }
    if (scEl) scEl.style.opacity = '';
    $('#scrim').hidden = true;
    $('#sheet').hidden = true;
    $('#sheetBody').innerHTML = '';
    lockScroll();
    syncSystemBars();
    if (sheetPushed && !fromPop) { sheetPushed = false; try { history.back(); } catch (e) {} }
    else sheetPushed = false;
    if (pendingSharedIn.length) setTimeout(() => { if (!S.sheet) openSharedIn(pendingSharedIn.shift()); }, 80);
  }

  function sheetTitle(text) {
    return `<div class="sheet-head">
      <h2 class="sheet-title" id="sheetTitle">${esc(text)}</h2>
      <button type="button" class="sheet-x" data-act="sheet-close" aria-label="Close">${icon('x')}</button>
    </div>`;
  }

  const TASK_TRACKS = ['General', 'CCNA', 'SOC', 'Book', 'Reading', 'English'];

  function trackList() {
    const base = TASK_TRACKS.slice();
    courses().forEach(c => {
      const n = String(c.title || '').trim();
      if (n && !base.includes(n) && base.length < 14) base.push(n);
    });
    return base;
  }

  /* the estimate hint reads the title as typed, so it can correct the
     guess before the task exists; accepting pins it, and the same
     suggestion never nags twice for the same number */
  function estHintMarkup() {
    if (!S.sheet || S.sheet.kind !== 'task') return '';
    if (Number(S.sheet.estAccepted) && Number(S.sheet.estAccepted) === Number(S.est)) {
      return `<p class="est-note">Set from similar tasks you finished.</p>`;
    }
    const hint = estSuggest(S.sheet.title || '', S.est, S.sheet.track, S.sheet.id, null);
    if (!hint) return '';
    return `<p class="est-note">Similar tasks took about ${hint.ratio.toFixed(1)}× their estimate (${hint.n} done).
      <button type="button" class="est-use" data-est-suggest="${hint.min}">Use ${hint.min}m</button></p>`;
  }
  function paintEstHint() {
    const box = $('#estHint');
    if (box) box.innerHTML = estHintMarkup();
  }

  function sheetMarkupTask() {
    const ests = [15, 25, 45, 60, 90];
    const estLabel = n => n < 60 ? n + 'm' : n === 60 ? '1h' : '1.5h';
    const sh = S.sheet;
    const subs = sh.subs || [];
    const day = sh.day || S.date;
    const prio = sh.prio || 'medium';
    const rep = sh.repeat || 'never';
    const track = sh.track || 'General';
    const tomorrow = iso(addDays(parseISO(TODAY), 1));
    const dayOpts = [
      { k: TODAY, l: 'Today' },
      { k: tomorrow, l: 'Tomorrow' },
      { k: S.date, l: shortDate(S.date) }
    ].filter((x, i, arr) => arr.findIndex(y => y.k === x.k) === i);
    const prios = [{ k: 'low', l: 'Low' }, { k: 'medium', l: 'Normal' }, { k: 'high', l: 'High' }];
    const reps = [{ k: 'never', l: 'Never' }, { k: 'daily', l: 'Daily' }, { k: 'weekdays', l: 'Weekdays' }, { k: 'weekly', l: 'Weekly' }, { k: 'every3', l: 'Every 3 days' }];

    return sheetTitle(S.sheet.mode === 'edit' ? 'Edit task' : 'New task') + `
      <form id="taskForm" novalidate>
        <label class="f-field">
          <span class="f-label">What is it</span>
          <input class="f-input" id="taskTitle" name="title" type="text" dir="auto" autocomplete="off" placeholder="e.g. CCNA — OSPF neighbours" maxlength="90" value="${esc(sh.title || '')}" required>
        </label>

        <div class="f-field">
          <span class="f-label">Track</span>
          <div class="f-chips" id="trackChips">
            ${trackList().map(n => `<button type="button" class="f-chip f-track${n === track ? ' on' : ''}" data-ttrack="${esc(n)}">${esc(n)}</button>`).join('')}
          </div>
        </div>

        <div class="f-field">
          <span class="f-label">Day</span>
          <div class="f-chips f-dayrow" id="dayChips">
            ${dayOpts.map(o => `<button type="button" class="f-chip${o.k === day ? ' on' : ''}" data-tday="${o.k}">${esc(o.l)}</button>`).join('')}
            <input class="f-date" id="taskDate" type="date" value="${esc(day)}" aria-label="Pick a day">
          </div>
        </div>

        <div class="f-field">
          <span class="f-label">Priority</span>
          <div class="f-chips" id="prioChips">
            ${prios.map(o => `<button type="button" class="f-chip${o.k === prio ? ' on' : ''}" data-tprio="${o.k}">${esc(o.l)}</button>`).join('')}
          </div>
        </div>

        <div class="f-field">
          <span class="f-label">How long</span>
          <div class="f-chips" id="estChips">
            ${ests.map(n => `<button type="button" class="f-chip${S.est === n ? ' on' : ''}" data-est="${n}">${estLabel(n)}</button>`).join('')}
          </div>
          <div id="estHint">${estHintMarkup()}</div>
        </div>

        <div class="f-field">
          <span class="f-label">Steps${subs.length ? ` <b>${subs.length}</b>` : ''}</span>
          ${subs.length ? `<div class="f-sub-list">${subs.map((x, i) => `
            <div class="f-sub">
              <span dir="auto">${esc(x.title)}</span>
              <button type="button" data-tsub-del="${i}" aria-label="Remove step">${icon('x')}</button>
            </div>`).join('')}</div>` : ''}
          <div class="f-add-row">
            <input class="f-input" id="taskSub" type="text" dir="auto" maxlength="80" autocomplete="off" enterkeyhint="done" placeholder="${subs.length ? 'Add another step' : 'Break it into steps'}" value="${esc(sh.subDraft || '')}">
            <button type="button" data-act="tsub-add" aria-label="Add step">${icon('plus')}</button>
          </div>
        </div>

        <label class="f-field">
          <span class="f-label">Notes</span>
          <textarea class="f-input f-area f-area-sm" id="taskNotes" dir="auto" maxlength="600" placeholder="Anything worth remembering">${esc(sh.notes || '')}</textarea>
        </label>

        <div class="f-field">
          <span class="f-label">Repeats</span>
          <div class="f-chips" id="repChips">
            ${reps.map(o => `<button type="button" class="f-chip${o.k === rep ? ' on' : ''}" data-trep="${o.k}">${esc(o.l)}</button>`).join('')}
          </div>
        </div>

        <div class="sheet-foot"><button type="submit" class="btn-main" id="saveTask">${S.sheet.mode === 'edit' ? 'Save changes' : 'Add task'}</button></div>
      </form>`;
  }

  function sheetMarkupAppView() {
    const a = apps().find(x => x.id === S.sheet.id);
    if (!a) return '';
    const k = statusKey(a.status);
    return sheetTitle('Application') + `
      <div class="view-card">
        <h3 class="view-title" dir="auto">${esc(a.title)}</h3>
        <p class="view-sub" dir="auto">${esc(a.sub || 'No source')}</p>
        <dl class="view-rows">
          <div><dt>Status</dt><dd><span class="st st-${k || 'planned'}"><i></i>${esc(a.status || 'Planned')}</span></dd></div>
          <div><dt>Track</dt><dd>${esc(trackOf(a.title))}</dd></div>
          <div><dt>Applied</dt><dd>${shortDate(appApplied(a))}</dd></div>
          <div><dt>Follow up</dt><dd>${shortDate(appFollowUp(a))}${appFollowDue(a) ? ` · due, ${appWaitDays(a)}d waiting` : ''}</dd></div>
        </dl>
        ${k === 'interview' ? '<button class="btn-main view-edit" data-act="app-prep">Interview prep</button>' : ''}
        <button class="btn-ghost view-edit" data-act="app-edit">Edit</button>
      </div>`;
  }

  function sheetMarkupApp() {
    const edit = S.sheet.mode === 'edit';
    const a = edit ? apps().find(x => x.id === S.sheet.id) : null;
    if (edit && !a) return '';
    const status = (a ? a.status : null) || S.sheet.status || 'Submitted';
    const applied = a ? appApplied(a) : TODAY;
    const followUp = a ? appFollowUp(a) : iso(addDays(parseISO(TODAY), 7));
    return sheetTitle(edit ? 'Edit application' : 'New application') + `
      <label class="f-field">
        <span class="f-label">Company or role</span>
        <input class="f-input" id="appTitle" type="text" dir="auto" maxlength="90" autocomplete="off" value="${esc(a ? a.title : '')}" placeholder="e.g. SOC Analyst — Acme">
      </label>
      <label class="f-field">
        <span class="f-label">Platform or note</span>
        <input class="f-input" id="appSub" type="text" dir="auto" maxlength="60" autocomplete="off" value="${esc(a ? a.sub : '')}" placeholder="LinkedIn, referral, email…">
      </label>
      <div class="f-field">
        <span class="f-label">Application method</span>
        <div class="f-chips" id="methodChips">
          ${['LinkedIn','Wuzzuf','Email','Company site','Other'].map(m => `<button type="button" class="f-chip${(S.sheet.method || (a ? appMethodOf(a) : 'LinkedIn')) === m ? ' on' : ''}" data-method="${m}">${m}</button>`).join('')}
        </div>
      </div>
      <div class="f-field">
        <span class="f-label">Status</span>
        <div class="f-chips" id="statusChips">
          ${APP_STATUSES.map(s => `<button type="button" class="f-chip${status === s ? ' on' : ''}" data-status="${s}">${s}</button>`).join('')}
        </div>
      </div>
      <div class="app-dates">
        <label class="f-field">
          <span class="f-label">Applied</span>
          <input class="f-date app-date" id="appApplied" type="date" value="${applied}">
        </label>
        <label class="f-field">
          <span class="f-label">Follow up</span>
          <input class="f-date app-date" id="appFollowUp" type="date" value="${followUp}">
        </label>
      </div>
      <p class="f-hint">Follow-up defaults to a week after applying. Still Submitted on that day, it shows as due.</p>
      <div class="sheet-actions">
        <button class="btn-main" data-act="sheet-save">${edit ? 'Save changes' : 'Add application'}</button>
        ${edit ? '<button class="btn-ghost danger" data-act="sheet-delete">Delete application</button>' : ''}
      </div>`;
  }

  function sheetMarkupAppFollow() {
    const a = apps().find(x => String(x.id) === String(S.sheet.id));
    if (!a) return '';
    return sheetTitle('Follow-up draft') + `
      <p class="f-hint" dir="auto">${esc(a.title)} · applied ${shortDate(appApplied(a))} · follow up ${shortDate(appFollowUp(a))}</p>
      <label class="f-field"><span class="f-label">Draft — edit freely</span>
        <textarea class="f-input f-area" id="followDraft" rows="8" dir="auto">${esc(a.followDraft || '')}</textarea>
      </label>
      <div class="sheet-actions">
        <button class="btn-main" data-act="pv-follow-save" data-id="${esc(a.id)}">Save draft</button>
        <button class="btn-ghost" data-act="pv-follow-copy" data-id="${esc(a.id)}">Copy</button>
        <button class="btn-ghost" data-act="pv-app-done-follow" data-id="${esc(a.id)}">Mark sent</button>
      </div>`;
  }

  function sheetMarkupCourse() {
    const edit = S.sheet.mode === 'edit';
    const c = edit ? courses().find(x => x.id === S.sheet.id) : null;
    if (edit && !c) return '';
    const p = c ? coursePct(c) : 0;
    const type = (c && c.type) || S.sheet.type || 'video';
    return sheetTitle(edit ? 'Edit course' : 'New course') + `
      <label class="f-field">
        <span class="f-label">Course name</span>
        <input class="f-input" id="courseTitle" type="text" dir="auto" maxlength="90" autocomplete="off" value="${esc(c ? c.title : '')}" placeholder="e.g. CompTIA Security+">
      </label>
      <label class="f-field">
        <span class="f-label">Source or author</span>
        <input class="f-input" id="courseSub" type="text" dir="auto" maxlength="60" autocomplete="off" value="${esc(c ? c.sub : '')}" placeholder="Professor Messer, book, path…">
      </label>
      <div class="f-field">
        <span class="f-label">Type</span>
        <div class="f-chips" id="typeChips">
          ${Object.entries(COURSE_TYPES).map(([k, label]) => `<button type="button" class="f-chip${type === k ? ' on' : ''}" data-type="${k}">${label.replace(/s$/, '')}</button>`).join('')}
        </div>
      </div>
      <label class="f-field">
        <span class="f-label">Link (optional)</span>
        <input class="f-input" id="courseLink" type="url" autocomplete="off" value="${esc(c && c.link ? c.link : '')}" placeholder="https://…">
      </label>
      <div class="f-field">
        <span class="f-label">Progress <b id="progVal">${p}%</b></span>
        <input class="range" id="courseProgress" type="range" min="0" max="100" step="5" value="${p}" style="--p:${p}%">
      </div>
      <div class="sheet-actions">
        <button class="btn-main" data-act="sheet-save">${edit ? 'Save changes' : 'Add course'}</button>
        ${edit ? '<button class="btn-ghost danger" data-act="sheet-delete">Delete course</button>' : ''}
      </div>`;
  }

  function linkPreviewMarkup(link) {
    const safe = safeLink(link);
    if (!safe) {
      return `<span class="lk-empty">${icon('link')}<span>Nothing pasted yet. A link on its own is a whole draft.</span></span>`;
    }
    const host = hostOf(safe);
    let path = '';
    try { path = new URL(safe).pathname.replace(/\/$/, ''); } catch (e) {}
    return `<span class="lk-badge">${esc((host[0] || 'l').toUpperCase())}</span>
      <span class="lk-main"><b>${esc(host)}</b><small>${esc(path || 'link')}</small></span>
      <span class="lk-ok">${icon('check')}</span>`;
  }

  function paintLinkPreview() {
    const box = $('#linkPreview');
    if (!box || !S.sheet) return;
    const inp = $('#draftLink');
    box.innerHTML = linkPreviewMarkup(inp ? inp.value : '');
  }

  function sheetMarkupDraft() {
    const edit = S.sheet.mode === 'edit';
    const d = edit ? drafts().find(x => x.id === S.sheet.id) : null;
    if (edit && !d) return '';
    const cat = S.sheet.cat || (d && pvDraftCatOf(d)) || 'Later';
    const photo = S.sheet.photoCleared ? '' : (S.sheet.photo || (d && draftImg(d)) || '');
    const link = S.sheet.link != null ? S.sheet.link : ((d && d.link) || '');
    const name = S.sheet.name != null ? S.sheet.name : (d ? d.name : '');
    const note = S.sheet.note != null ? S.sheet.note : ((d && d.note) || '');
    const host = safeLink(link) ? hostOf(link) : '';
    const photoBody = photo
      ? `<div class="photo-wrap"><img src="${esc(photo)}" alt="">
           <button type="button" class="photo-x" data-act="clear-photo" aria-label="Remove photo">${icon('x')}</button>
         </div>
         <div class="photo-row"><button type="button" class="btn-ghost" data-act="pick-photo">Change photo</button><button type="button" class="btn-ghost" data-act="pick-camera">Retake</button></div>`
      : `<div class="photo-row"><button type="button" class="btn-ghost" data-act="pick-photo">Choose photo</button><button type="button" class="btn-ghost" data-act="pick-camera">Take photo</button></div>`;
    return sheetTitle(edit ? 'Edit draft' : 'New draft') + `
      <input type="file" id="photoInput" accept="image/*" hidden>
      <input type="file" id="camInput" accept="image/*" capture="environment" hidden>
      <label class="f-field">
        <span class="f-label">Name<b>optional</b></span>
        <input class="f-input" id="draftName" type="text" dir="auto" maxlength="80" autocomplete="off" value="${esc(name)}" placeholder="${host ? esc(host) : 'e.g. Standing desk lamp'}">
      </label>
      <label class="f-field">
        <span class="f-label">Note<b>optional</b></span>
        <textarea class="f-input draft-note-in" id="draftNote" dir="auto" maxlength="500" rows="2" placeholder="Why save this? Price, size, next step…">${esc(note)}</textarea>
      </label>
      <label class="f-field">
        <span class="f-label">Link<b>optional</b></span>
        <input class="f-input" id="draftLink" type="url" inputmode="url" autocomplete="off" value="${esc(link)}" placeholder="https://…">
      </label>
      <div class="link-card" id="linkPreview">${linkPreviewMarkup(link)}</div>
      <div class="f-field"><span class="f-label">Photo<b>optional</b></span>${photoBody}</div>
      <div class="f-field">
        <span class="f-label">Category</span>
        <div class="f-chips" id="catChips">
          ${pvAllDraftCats().map(c => `<button type="button" class="f-chip${cat === c ? ' on' : ''}" data-cat="${esc(c)}">${esc(c)}</button>`).join('')}
        </div>
      </div>
      <div class="sheet-actions">
        <button class="btn-main" data-act="sheet-save">${edit ? 'Save changes' : 'Save draft'}</button>
        ${edit ? '<button class="btn-ghost danger" data-act="sheet-delete">Delete draft</button>' : ''}
      </div>`;
  }

  function sheetMarkupDaily() {
    const edit = S.sheet.mode === 'edit';
    const it = edit ? dailyItems().find(x => x.id === S.sheet.id) : null;
    if (edit && !it) return '';
    return sheetTitle(edit ? 'Edit note' : 'New note') + `
      <label class="f-field">
        <span class="f-label">Title</span>
        <input class="f-input" id="dailyTitle" type="text" dir="auto" maxlength="80" autocomplete="off" value="${esc(it ? it.title : '')}" placeholder="e.g. Event ID 4625">
      </label>
      <label class="f-field">
        <span class="f-label">One-line summary</span>
        <input class="f-input" id="dailySub" type="text" dir="auto" maxlength="120" autocomplete="off" value="${esc(it ? it.sub : '')}" placeholder="What is it, in one line?">
      </label>
      <label class="f-field">
        <span class="f-label">Time or date label</span>
        <input class="f-input" id="dailyTime" type="text" dir="auto" maxlength="20" autocomplete="off" value="${esc(it ? it.time : '')}" placeholder="e.g. 7 Dec">
      </label>
      <label class="f-field">
        <span class="f-label">Note</span>
        <textarea class="f-input f-area" id="dailyBody" dir="auto" placeholder="The rest of the note — one idea per line.">${esc(it ? dailyParagraphs(it).join('\n') : '')}</textarea>
      </label>
      <div class="sheet-actions">
        <button class="btn-main" data-act="sheet-save">${edit ? 'Save changes' : 'Add note'}</button>
        ${edit ? '<button class="btn-ghost danger" data-act="sheet-delete">Delete note</button>' : ''}
      </div>`;
  }

  function sheetMarkupOpenTasks() {
    const list = tasksOn(TODAY).filter(t => !t.done);
    const rows = list.map(t => `<label class="ot-row">
      <input type="checkbox" data-ot="${esc(t.id)}">
      <span class="ot-main">
        <b dir="auto">${esc(tTitle(t))}</b>
        <small>${esc(t.tag && t.tag !== 'General' ? t.tag : 'Task')}${t.est ? ' · ' + t.est + 'm' : ''}</small>
      </span>
    </label>`).join('');
    return `<div class="sh-head">
        <span class="sh-title">Open tasks</span>
        <span class="sh-count">${list.length}</span>
        <button type="button" class="sh-x" data-act="sheet-close" aria-label="Close">${icon('x')}</button>
      </div>
      ${list.length ? `<div class="ot-list">${rows}</div>`
        : `<p class="f-hint">Nothing open - you are clear for today.</p>`}`;
  }

  function freezePopMarkup() {
    const have = freezes();
    const last = (store.frzLog || []).slice(-1)[0];
    const rows = [];
    rows.push(have > 0
      ? { ic: 'snow', tone: 'cool', title: have + ' freeze' + (have === 1 ? '' : 's') + ' left', sub: 'for a rough day.' }
      : { ic: 'snow', tone: 'cool', title: 'No freezes left', sub: 'keep five days going to earn one.' });
    rows.push({ ic: 'flame', tone: 'warm', title: 'Earn one every 5 days', sub: 'up to 3 at a time.' });
    rows.push(last
      ? { ic: 'check', tone: '', title: 'Last used ' + shortDate(last.date), sub: 'a missed day spends one automatically.' }
      : { ic: 'check', tone: '', title: 'None used yet', sub: 'a missed day spends one automatically.' });
    const cand = freezeCandidate();
    const act = have > 0 && cand
      ? `<button type="button" class="fz-use" data-frz="${esc(cand)}">Use a freeze on ${esc(shortDate(cand))}</button>`
      : `<p class="fz-quiet">${have > 0 ? 'No missed day to freeze right now.' : 'No freezes left.'}</p>`;
    return `<div class="notif-head fz-head"><b>Streak freezes</b><span>${have} left</span></div>` +
      rows.map(r => `<div class="notif-row"><span class="notif-ico ${r.tone}">${icon(r.ic)}</span><p>${esc(r.title)}<small>${esc(r.sub)}</small></p></div>`).join('') +
      `<div class="fz-act">${act}</div>`;
  }

  function freezeChipEl() {
    const n = document.getElementById('freezeN');
    return n ? n.closest('.chip') : null;
  }

  function setFreeze(open) {
    freezeOpen = open;
    const pop = $('#freezePop'), chip = freezeChipEl();
    if (!pop || !chip) return;
    if (open) {
      pop.innerHTML = freezePopMarkup();
      closeNotif();
      pop.hidden = false;
      // anchored under the snowflake chip the way the notifications popover
      // hangs under the bell, kept inside the screen
      const parent = pop.offsetParent || pop.parentElement;
      const pr = parent.getBoundingClientRect(), cr = chip.getBoundingClientRect();
      const w = pop.offsetWidth || 306;
      const vw = document.documentElement.clientWidth;
      let left = cr.left + cr.width / 2 - w / 2;
      left = Math.max(12, Math.min(left, vw - w - 20));
      pop.style.right = 'auto';
      pop.style.left = Math.round(left - pr.left) + 'px';
    } else {
      pop.hidden = true;
    }
    chip.setAttribute('aria-expanded', open ? 'true' : 'false');
  }

  function toggleFreeze() { setFreeze(!freezeOpen); }
  function closeFreeze() { if (freezeOpen) setFreeze(false); }

  function sheetMarkupDone() {
    const t = (store.tasks || []).find(x => x && x.id === (S.sheet && S.sheet.id)) || {};
    const est = Math.round(Number(t.est) || 0);
    const logged = taskLogged(t).mins;
    const mins = est || logged;
    return `<div class="done-sheet">
      <span class="done-tick">${icon('check')}</span>
      <h2 class="done-title" dir="auto">${esc(tTitle(t) || 'Task')}</h2>
      <p class="done-min">${mins ? mins + ' min' : esc(t.tag && t.tag !== 'General' ? t.tag : '')}</p>
    </div>`;
  }

  function sheetMarkupGoal() {
    const day = Number(S.sheet && S.sheet.gDay) || goal();
    const sess = Number(S.sheet && S.sheet.gSess) || SESSION_MIN;
    const section = (field, title, hint, value, presets, min, max) => `
      <section class="goal-sec" data-goal-sec="${field}">
        <div class="goal-sec-head">
          <div><h3>${title}</h3><p>${hint}</p></div>
          <label class="goal-value"><input class="goal-in" id="goal-${field}-input" data-goal-input="${field}" type="number" inputmode="numeric" min="${min}" max="${max}" step="5" value="${value}" aria-label="${title} in minutes"><span>min</span></label>
        </div>
        <div class="goal-presets" role="group" aria-label="${title} presets">
          ${presets.map(n => `<button type="button" class="goal-preset${n === value ? ' on' : ''}" data-act="goal-preset" data-field="${field}" data-min="${n}" aria-pressed="${n === value}">${n}</button>`).join('')}
        </div>
      </section>`;
    return `<div class="sheet-head goal-head">
        <div><h2 class="sheet-title" id="sheetTitle">Goal</h2><p class="goal-sub">Your day and your session, in one place.</p></div>
        <button type="button" class="sheet-x" data-act="sheet-close" aria-label="Close">${icon('x')}</button>
      </div>
      ${section('day', 'Daily goal', 'Focused minutes that make a full day.', day, [60, 90, 120, 180], 15, 600)}
      ${section('session', 'Session length', 'How long one focus session runs.', sess, [15, 25, 45, 50], 5, 120)}
      <div class="sheet-actions goal-actions">
        <button type="button" class="btn-ghost" data-act="goal-cancel">Cancel</button>
        <button type="button" class="btn-main" data-act="goal-save">Save</button>
      </div>`;
  }

  function sheetMarkupConfirm() {
    const c = S.confirm || {};
    return sheetTitle(c.title || ('Delete ' + (c.label || 'this') + '?')) + `
      <p class="f-hint">${esc(c.body || 'This cannot be undone.')}</p>
      <div class="sheet-actions">
        <button type="button" class="btn-ghost" data-act="confirm-no">${esc(c.cancel || 'Keep it')}</button>
        <button type="button" class="btn-main${c.safe ? '' : ' danger-solid'}" data-act="confirm-yes">${esc(c.ok || 'Delete')}</button>
      </div>`;
  }

  function askConfirm(o) {
    S.confirm = { title: o.title, body: o.body, ok: o.ok, cancel: o.cancel, run: o.run, safe: !!o.safe };
    openSheet('confirm');
  }

  function askDelete(label, run, undoable) {
    askConfirm({ title: 'Delete ' + (label || 'this') + '?', body: undoable ? 'You can undo right after deleting.' : 'This cannot be undone.', ok: 'Delete', cancel: 'Keep it', run });
  }

  function sheetMarkupLog() {
    return sheetTitle('Log a session') + `
      <form id="logForm" novalidate>
        <label class="f-field">
          <span class="f-label">How long</span>
          <input class="f-input" id="logMins" type="number" inputmode="numeric" min="1" max="720" step="5" value="45">
        </label>
        <div class="f-field">
          <span class="f-label">Day</span>
          <div class="f-chips" id="dayChips">
            <button type="button" class="f-chip${S.sheet.day === TODAY ? ' on' : ''}" data-tday="${TODAY}">Today</button>
            <button type="button" class="f-chip${S.sheet.day === iso(addDays(parseISO(TODAY), -1)) ? ' on' : ''}" data-tday="${iso(addDays(parseISO(TODAY), -1))}">Yesterday</button>
            <input class="f-date" id="taskDate" type="date" value="${esc(S.sheet.day || TODAY)}" aria-label="Pick a day">
          </div>
        </div>
        <label class="f-field">
          <span class="f-label">What was it</span>
          <input class="f-input" id="logWhat" type="text" dir="auto" maxlength="80" autocomplete="off" placeholder="Optional · what you worked on">
        </label>
        <button type="submit" class="btn-main">Log it</button>
      </form>`;
  }

  function saveLogSession() {
    const minsEl = $('#logMins');
    const mins = Math.max(1, Math.min(720, Number(minsEl && minsEl.value) || 0));
    if (!mins) { shakeEl(minsEl); return; }
    const what = (($('#logWhat') || {}).value || '').trim();
    let taskId = null;
    if (what) {
      const hit = store.tasks.find(t => String(t.title).toLowerCase() === what.toLowerCase());
      if (hit) taskId = hit.id;
    }
    store.sessions = store.sessions || [];
    store.sessions.push({
      id: 'v3s' + Date.now().toString(36),
      taskId,
      date: (S.sheet && S.sheet.day) || TODAY,
      start: Date.now(),
      secs: mins * 60,
      manual: true,
      note: what || '',
      u: Date.now()
    });
    save(); closeSheet(); render(); toast('Session logged');
  }

  /* ── share today's focus ───────────────────────────────── */
  function shareStats() {
    const list = sessionsOn(TODAY);
    const secs = Math.round((studiedMin() + remoteLiveTodayMin()) * 60);
    const tasks = tasksOn(TODAY);
    return {
      secs, sessions: list.length,
      done: tasks.filter(t => t.done).length, total: tasks.length,
      streak: streak()
    };
  }

  function shareTotalText(secs) {
    const m = Math.round(secs / 60);
    if (m < 60) return m + 'm';
    const h = Math.floor(m / 60), r = m % 60;
    return h + 'h' + (r ? ' ' + r + 'm' : '');
  }

  function shareDateLabel() {
    const d = parseISO(TODAY);
    return DOW[d.getDay()].slice(0, 3).toUpperCase() + ' · ' + MONTH[d.getMonth()].toUpperCase() + ' ' + d.getDate();
  }

  function shareCardMarkup(mode) {
    const st = shareStats();
    const total = shareTotalText(st.secs);
    const art = mode === 'rings'
      ? `<div class="sh-ring"><svg viewBox="0 0 120 120" aria-hidden="true">
           <circle cx="60" cy="60" r="50" fill="none" stroke="#dfe8f4" stroke-width="11"/>
           <circle cx="60" cy="60" r="50" fill="none" stroke="#2f5fa8" stroke-width="11" stroke-linecap="round"
             stroke-dasharray="${Math.round(2 * Math.PI * 50)}" stroke-dashoffset="${Math.round(2 * Math.PI * 50 * (1 - Math.min(1, st.secs / Math.max(1, (store.settings.dayGoalMin || 120) * 60))))}"
             transform="rotate(-90 60 60)"/>
         </svg><b>${total}</b></div>`
      : `<div class="sh-duck"><span class="sh-bubble">I'm tired</span><img src="assets/duck/duck-tired.webp" alt=""></div>`;
    return `
    <div class="sh-card" id="shCard" data-mode="${mode}">
      <div class="sh-top"><span>• TODAY</span><span>${shareDateLabel()}</span></div>
      <div class="sh-total">${total}</div>
      <div class="sh-cap">FOCUSED TODAY</div>
      ${art}
      <div class="sh-hand">Finally done for today</div>
      <div class="sh-foot">
        <div><b>${st.sessions}</b><span>SESSIONS</span></div>
        <div><b>${st.done} of ${st.total}</b><span>TASKS</span></div>
        <div><b>${st.streak}</b><span>DAY STREAK</span></div>
      </div>
    </div>`;
  }

  function sheetMarkupShare() {
    const mode = (S.sheet && S.sheet.mode2) || 'duck';
    const st = shareStats();
    return `
      <div class="sh-head">
        <button type="button" class="sh-x" data-act="sheet-close" aria-label="Close">${icon('x')}</button>
        <span class="sh-mode"><i></i>FOCUS MODE</span>
        <span class="sh-icons"><button type="button" data-act="sheet-close" aria-label="Close share">${icon('x')}</button><button type="button" data-act="share-image" aria-label="Share image">${icon('share')}</button></span>
      </div>
      <h2 class="sh-title hand">Share today's focus</h2>
      <p class="sh-sub">Day total: ${shareTotalText(st.secs)} (all sessions)</p>
      <div class="sh-togs">
        <button type="button" class="sh-tog${mode === 'duck' ? ' on' : ''}" data-act="share-mode" data-mode="duck">Duck card</button>
        <button type="button" class="sh-tog${mode === 'rings' ? ' on' : ''}" data-act="share-mode" data-mode="rings">Rings card</button>
      </div>
      ${shareCardMarkup(mode)}
      <button type="button" class="sh-btn" data-act="share-image">${icon('share')}<span>Share image</span></button>`;
  }

  function shareImage() {
    const mode = (S.sheet && S.sheet.mode2) || 'duck';
    const st = shareStats();
    const total = shareTotalText(st.secs);
    const W = 900, H = 1350;
    const cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    const g = cv.getContext('2d');
    const grad = g.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#fff7ea'); grad.addColorStop(1, '#dbe8f7');
    g.fillStyle = grad; g.fillRect(0, 0, W, H);
    g.textAlign = 'center';
    g.fillStyle = '#2f3b4a';
    g.font = '600 22px Sora, system-ui, sans-serif';
    g.textAlign = 'left'; g.fillText('• TODAY', 60, 82);
    g.textAlign = 'right'; g.fillText(shareDateLabel(), W - 60, 82);
    g.textAlign = 'center';
    g.fillStyle = '#1f2d40';
    g.font = '700 130px Sora, system-ui, sans-serif';
    g.fillText(total, W / 2, 300);
    g.fillStyle = '#7b8798';
    g.font = '600 22px Sora, system-ui, sans-serif';
    g.fillText('FOCUSED TODAY', W / 2, 345);
    const finish = () => {
      g.fillStyle = '#d9701f';
      g.font = '700 54px Caveat, "Segoe Script", cursive';
      g.fillText('Finally done for today', W / 2, 1010);
      g.fillStyle = '#1f2d40';
      g.font = '700 40px Sora, system-ui, sans-serif';
      g.fillText(String(st.sessions), 200, 1170);
      g.fillText(st.done + ' of ' + st.total, W / 2, 1170);
      g.fillText(String(st.streak), W - 200, 1170);
      g.fillStyle = '#7b8798';
      g.font = '600 18px Sora, system-ui, sans-serif';
      g.fillText('SESSIONS', 200, 1205);
      g.fillText('TASKS', W / 2, 1205);
      g.fillText('DAY STREAK', W - 200, 1205);
      cv.toBlob(blob => {
        if (!blob) { toast('Could not make the image'); return; }
        const file = new File([blob], 'focus-today.png', { type: 'image/png' });
        if (navigator.canShare && navigator.canShare({ files: [file] }) && navigator.share) {
          navigator.share({ files: [file], title: "Where I'm At" }).catch(err => {
            if (!err || err.name !== 'AbortError') downloadBlob(blob);
          });
        } else downloadBlob(blob);
      }, 'image/png');
    };
    if (mode === 'rings') {
      const r = 150, cx = W / 2, cy = 700;
      g.lineWidth = 26; g.strokeStyle = '#dfe8f4';
      g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.stroke();
      const goal = Math.max(1, (store.settings.dayGoalMin || 120) * 60);
      g.strokeStyle = '#2f5fa8'; g.lineCap = 'round';
      g.beginPath(); g.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, st.secs / goal)); g.stroke();
      finish();
    } else {
      const img = new Image();
      img.onload = () => {
        const w = 460, h = Math.round(img.height * (w / img.width));
        g.drawImage(img, (W - w) / 2, 430, w, h);
        g.fillStyle = '#fff';
        g.strokeStyle = '#2f3b4a'; g.lineWidth = 3;
        const bx = W / 2 - 150, by = 385, bw = 300, bh = 92;
        g.beginPath();
        if (g.roundRect) g.roundRect(bx, by, bw, bh, 24); else g.rect(bx, by, bw, bh);
        g.fill(); g.stroke();
        g.fillStyle = '#d9701f';
        g.font = '700 46px Caveat, "Segoe Script", cursive';
        g.fillText("I'm tired", W / 2, by + 62);
        finish();
      };
      img.onerror = finish;
      img.src = 'assets/duck/duck-tired.webp';
    }
  }

  function downloadBlob(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name || 'focus-today.png';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    toast('Image saved');
  }

  // One editor for the profile's own fields: the name, the one-line tagline and
  // the five About rows. Every one of them opens the same sheet.
  const EDIT_LABELS = {
    name: 'Your name', tagline: 'One line about you', email: 'Email',
    location: 'Location', role: 'Target role', linkedin: 'LinkedIn', github: 'GitHub'
  };

  function editField(key) {
    const about = prefs.about || {};
    const cur = key === 'name' ? profileName()
      : key === 'tagline' ? (prefs.tagline || '')
        : (about[key] || '');
    openSheet('edit', { key: key, label: EDIT_LABELS[key] || key, value: cur });
  }

  function sheetMarkupEdit() {
    const s = S.sheet || {};
    return sheetTitle(s.label || 'Edit') + `
      <form id="editForm" novalidate>
        <label class="f-field">
          <input class="f-input" id="editVal" type="text" dir="auto" maxlength="120" autocomplete="off" value="${esc(s.value || '')}" placeholder="${esc(s.label || 'Type here')}" aria-label="${esc(s.label || '')}">
        </label>
        <button type="submit" class="btn-main">Save</button>
      </form>`;
  }

  function saveEditField() {
    const s = S.sheet || {};
    const el = $('#editVal');
    const val = ((el && el.value) || '').trim().slice(0, 120);
    if (s.key === 'name') prefs.name = val;
    else if (s.key === 'tagline') prefs.tagline = val;
    else { prefs.about = prefs.about || {}; prefs.about[s.key] = val; }
    savePrefs();
    closeSheet();
    render();
    toast('Saved');
  }

  function sheetMarkup() {
    if (!S.sheet) return '';
    switch (S.sheet.kind) {
      case 'task': return sheetMarkupTask();
      case 'app': return sheetMarkupApp();
      case 'appView': return sheetMarkupAppView();
      case 'appfollow': return sheetMarkupAppFollow();
      case 'course': return sheetMarkupCourse();
      case 'draft': return sheetMarkupDraft();
      case 'daily': return sheetMarkupDaily();
      case 'log': return sheetMarkupLog();
      case 'edit': return sheetMarkupEdit();
      case 'share': return sheetMarkupShare();
      case 'restore': return sheetMarkupRestore();
      case 'plan': return sheetMarkupPlan();
      case 'confirm': return sheetMarkupConfirm();
      case 'goal': return sheetMarkupGoal();
      case 'done': return sheetMarkupDone();
      case 'opentasks': return sheetMarkupOpenTasks();
      case 'capture': return sheetMarkupCapture();
      case 'sharein': return sheetMarkupShareIn();
      case 'quality': return sheetMarkupQuality();
      case 'timepick': return sheetMarkupTimePick();
      case 'duckroom': return sheetMarkupDuckRoom();
      default: return '';
    }
  }

  function renderSheet() {
    const box = $('#sheet');
    if (box) { box.classList.toggle('dialog', !!(S.sheet && S.sheet.kind === 'goal')); box.classList.toggle('capture-sheet', !!(S.sheet && (S.sheet.kind === 'capture' || S.sheet.kind === 'sharein'))); }
    $('#sheetBody').innerHTML = sheetMarkup();
    syncSystemBars();
  }

  /* ── saves / deletes ───────────────────────────────────── */
  function saveApp() {
    const title = ($('#appTitle') || {}).value ? $('#appTitle').value.trim() : '';
    const sub = ($('#appSub') || {}).value ? $('#appSub').value.trim() : '';
    if (!title) { shakeEl($('#appTitle')); return; }
    if (S.sheet.mode !== 'edit') {
      const dup = apps().find(x => String(x.title || '').trim().toLowerCase() === title.toLowerCase());
      if (dup && !S.sheet.dupOk) {
        S.sheet.dupOk = true;
        toast('في تقديم بنفس الاسم أصلًا — دوس تاني لو متأكد إنه مش تكرار');
        return;
      }
    }
    const appliedDate = validDay(($('#appApplied') || {}).value) || TODAY;
    const followUpDate = validDay(($('#appFollowUp') || {}).value)
      || iso(addDays(parseISO(appliedDate), 7));
    if (S.sheet.mode === 'edit') {
      const a = apps().find(x => x.id === S.sheet.id);
      if (a) Object.assign(a, { title, sub, method: S.sheet.method || a.method || appMethodOf(a), status: S.sheet.status || a.status || 'Submitted', appliedDate, followUpDate, u: Date.now() });
      save(); closeSheet(); render(); toast('Changes saved');
    } else {
      apps().push({ title, sub, method: S.sheet.method || 'LinkedIn', status: S.sheet.status || 'Submitted', progress: 0, time: '', type: 'video', id: uid(), created: Date.now(), appliedDate, followUpDate, src: 'mine', u: Date.now() });
      S.appFilter = 'all';
      save(); closeSheet(); render(); toast('Application added');
    }
  }

  function deleteApp(id) {
    store.items.apps = apps().filter(x => x.id !== id);
    store.adel = store.adel || {};
    store.adel[id] = Date.now();
    closeSheet();
    save(); render(); toast('Application deleted');
  }

  function saveCourse() {
    const title = ($('#courseTitle') || {}).value ? $('#courseTitle').value.trim() : '';
    const sub = ($('#courseSub') || {}).value ? $('#courseSub').value.trim() : '';
    const link = safeLink(($('#courseLink') || {}).value || '');
    const progress = Math.max(0, Math.min(100, Number(($('#courseProgress') || {}).value) || 0));
    if (!title) { shakeEl($('#courseTitle')); return; }
    if (S.sheet.mode === 'edit') {
      const c = courses().find(x => x.id === S.sheet.id);
      if (c) Object.assign(c, { title, sub, type: S.sheet.type || c.type || 'video', link, progress, u: Date.now() });
      save(); closeSheet(); render(); toast('Changes saved');
    } else {
      courses().push({ title, sub, status: '', progress, time: '', type: S.sheet.type || 'video', link, id: uid(), created: Date.now(), u: Date.now() });
      S.courseFilter = 'all';
      save(); closeSheet(); render(); toast('Course added');
    }
  }

  function deleteCourse(id) {
    store.items.courses = courses().filter(x => x.id !== id);
    store.cdel = store.cdel || {};
    store.cdel[id] = Date.now();
    closeSheet(); save(); render(); toast('Course deleted');
  }

  function saveDraft() {
    const typed = ($('#draftName') || {}).value ? $('#draftName').value.trim() : String(S.sheet.name || '').trim();
    const note = ($('#draftNote') || {}).value ? $('#draftNote').value.trim() : String(S.sheet.note || '').trim();
    const rawLink = ($('#draftLink') || {}).value != null ? $('#draftLink').value : (S.sheet.link || '');
    const link = safeLink(rawLink);
    if (String(rawLink || '').trim() && !link) { toast('That link does not look right'); return; }
    const current = S.sheet.mode === 'edit' ? drafts().find(x => x.id === S.sheet.id) : null;
    const cat = S.sheet.cat || (current && pvDraftCatOf(current)) || 'Later';
    const photo = S.sheet.photo || '';
    if (!typed && !note && !link && !photo && !(current && current.src && !S.sheet.photoCleared)) { toast('Add a name, note, link, or photo'); return; }
    const name = typed || (link ? hostOf(link) : (note ? note.slice(0, 80) : 'Photo'));
    const finish = photoRef => {
      if (S.sheet.mode === 'edit') {
        const d = drafts().find(x => x.id === S.sheet.id);
        if (d) {
          d.name = name; d.note = note; d.cat = cat; d.link = link || null;
          if (S.sheet.photoCleared) { dropPhoto(d.src); d.src = null; }
          else if (photoRef && photoRef !== d.src) { dropPhoto(d.src); d.src = photoRef; }
          d.u = Date.now();
        }
        closeSheet(); save(); render(); renderViewer(); toast('Changes saved');
      } else {
        drafts().push({ id: uid(), name, note, cat, at: Date.now(), u: Date.now(), src: photoRef || null, link: link || null });
        S.draftCat = 'all'; S.draftArchived = false;
        save(); closeSheet(); render(); toast('Draft saved');
      }
    };
    if (photo) storePhoto(photo).then(finish);
    else finish(null);
  }

  function draftToTask(id) {
    const d = drafts().find(x => x.id === id); if (!d || d.taskId) return;
    const notes = [d.note || '', safeLink(d.link) || ''].filter(Boolean).join('\n');
    const task = { id: uid(), title: en(d.name) || d.name || 'Draft', tag: 'General', date: TODAY, notes, done: false, subs: [], prio: 'medium', est: 25, kind: '', link: safeLink(d.link) || '', time: '', remind: 'off', repeat: 'never', repeatDays: [], repeatStart: '', repeatEnd: '', u: Date.now() };
    store.tasks = Array.isArray(store.tasks) ? store.tasks : []; store.tasks.push(task);
    d.taskId = task.id; d.archivedAt = Date.now(); d.u = Date.now();
    save(); render(); renderViewer(); toast('Task added for today · draft archived');
  }
  function draftToCourse(id) {
    const d = drafts().find(x => x.id === id); if (!d || d.courseId) return;
    const course = { title: en(d.name) || d.name || 'Course', sub: d.note || '', status: '', progress: 0, time: '', type: 'video', link: safeLink(d.link) || '', id: uid(), created: Date.now(), u: Date.now() };
    courses().push(course);
    d.courseId = course.id; d.archivedAt = Date.now(); d.u = Date.now();
    save(); render(); renderViewer(); toast('Course added · draft archived');
  }
  function toggleDraftPin(id) {
    const d = drafts().find(x => x.id === id); if (!d) return;
    d.pinned = !d.pinned; d.u = Date.now(); save(); render(); renderViewer(); toast(d.pinned ? 'Pinned' : 'Unpinned');
  }
  function toggleDraftArchive(id) {
    const d = drafts().find(x => x.id === id); if (!d) return;
    if (d.archivedAt) { delete d.archivedAt; toast('Draft restored'); }
    else { d.archivedAt = Date.now(); toast(d.cat === 'Buy later' ? 'Marked bought' : 'Marked done'); }
    d.u = Date.now(); save(); render(); renderViewer();
  }

  function deleteDraft(id) {
    const at = drafts().findIndex(x => x.id === id);
    const gone = at >= 0 ? cloneSnap(drafts()[at]) : null;
    store.drafts = drafts().filter(x => x.id !== id);
    store.ddel = store.ddel || {};
    store.ddel[id] = Date.now();
    /* the photo waits out the undo window: restoring a draft whose photo was
       already dropped would bring back a broken card */
    if (gone && gone.src) setTimeout(() => {
      if (!drafts().some(x => x && x.id === id)) dropPhoto(gone.src);
    }, 6500);
    S.viewer = null;
    closeSheet(); save(); render(); renderViewer();
    if (gone) toastUndo('Draft deleted', () => {
      if (!drafts().some(x => x && x.id === id)) {
        gone.u = Date.now();
        store.drafts.splice(Math.min(at, store.drafts.length), 0, gone);
      }
      if (store.ddel) delete store.ddel[id];
      save(); render(); toast('Draft restored');
    });
    else toast('Draft deleted');
  }

  function saveDaily() {
    const title = ($('#dailyTitle') || {}).value ? $('#dailyTitle').value.trim() : '';
    const sub = ($('#dailySub') || {}).value ? $('#dailySub').value.trim() : '';
    const time = ($('#dailyTime') || {}).value ? $('#dailyTime').value.trim() : '';
    const body = ($('#dailyBody') || {}).value ? $('#dailyBody').value.trim() : '';
    if (!title) { shakeEl($('#dailyTitle')); return; }
    // A note keeps its own English text. English-authored text becomes the stored
    // English body; Arabic source is kept as-is and stays marked for translation.
    const english = !hasArabic(title + ' ' + sub + ' ' + body);
    const buildEn = () => {
      const paras = body.split('\n').map(x => x.trim()).filter(Boolean)
        .filter(x => !/[?\u061F]\s*$/.test(x));
      let example = '';
      const points = [];
      paras.forEach(x => {
        const bare = x.replace(/^[-*•]\s*/, '');
        if (!example && /^(example|e\.g\.|for example)\b[:：]?/i.test(bare)) {
          example = bare.replace(/^(example|e\.g\.|for example)\b[:：]?\s*/i, '');
        } else points.push(bare);
      });
      return { term: title, def: sub, points, example };
    };
    if (S.sheet.mode === 'edit') {
      const it = dailyItems().find(x => x.id === S.sheet.id);
      if (it) {
        Object.assign(it, { title, sub, time: time || it.time || '', body, u: Date.now() });
        if (english) it.en = buildEn();
        else if (it.en) delete it.en;
      }
      closeSheet(); save(); render(); renderViewer(); toast('Changes saved');
    } else {
      const rec = { title, sub, status: '', progress: 0, time: time || stamp(Date.now()), type: 'video', body, id: uid(), created: Date.now(), src: 'mine',
        sr: { due: iso(addDays(parseISO(TODAY), 1)), interval: 0, ease: 2.5, reps: 0, lapses: 0, reviews: 0, last: 0 } };
      if (english) rec.en = buildEn();
      items().daily.unshift(rec);
      save(); closeSheet(); render(); toast('Note added');
    }
  }

  function deleteDaily(id) {
    const at = dailyItems().findIndex(x => x.id === id);
    const gone = at >= 0 ? cloneSnap(dailyItems()[at]) : null;
    store.items.daily = dailyItems().filter(x => x.id !== id);
    store.dseen = Array.isArray(store.dseen) ? store.dseen : [];
    store.dydel = store.dydel || {};
    store.dydel[id] = Date.now();
    store.ddel = store.ddel || {};
    store.ddel[id] = Date.now();
    S.viewer = null;
    closeSheet(); save(); render(); renderViewer();
    if (gone) toastUndo('Note deleted', () => {
      if (!dailyItems().some(x => x && x.id === id)) {
        gone.u = Date.now();
        store.items.daily.splice(Math.min(at, store.items.daily.length), 0, gone);
      }
      if (store.dydel) delete store.dydel[id];
      if (store.ddel) delete store.ddel[id];
      save(); render(); toast('Note restored');
    });
    else toast('Note deleted');
  }

  function shakeEl(el) {
    if (!el) return;
    el.focus();
    el.classList.add('shake');
    setTimeout(() => el.classList.remove('shake'), 420);
  }

  /* draft photos */
  function shrinkPhoto(file, done) {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const max = 720;
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        let out = canvas.toDataURL('image/webp', 0.68);
        if (out.indexOf('data:image/webp') !== 0) out = canvas.toDataURL('image/jpeg', 0.68);
        done(out);
      };
      img.onerror = () => done(null);
      img.src = reader.result;
    };
    reader.onerror = () => done(null);
    reader.readAsDataURL(file);
  }

  function paintPhotoPreview() {
    if (S.sheet && S.sheet.kind === 'draft') { renderSheet(); return; }
    const btn = $('#photoPick');
    if (!btn) return;
    const photo = S.sheet && S.sheet.photo;
    btn.innerHTML = photo ? `<img src="${esc(photo)}" alt="">` : `<span class="ph">${icon('camera')}Add a photo</span>`;
  }

  /* ── notifications ─────────────────────────────────────── */
  function notifMarkup() {
    const open = tasksOn(TODAY).filter(t => !t.done);
    const rows = [];
    if (running) {
      rows.push({ ic: 'pause', tone: '', title: running.paused ? 'Focus paused' : 'Focus is running', sub: clock(remainingMs()) + ' left' });
    }
    if (open.length) {
      rows.push({ ic: 'tasks', tone: '', title: open.length + ' task' + (open.length === 1 ? '' : 's') + ' still open today', sub: open[0].title });
    } else if (tasksOn(TODAY).length) {
      rows.push({ ic: 'check', tone: '', title: 'All tasks done today', sub: 'the rest can wait.' });
    }
    if (streak() > 0) {
      rows.push({ ic: 'flame', tone: 'warm', title: streak() + '-day streak', sub: 'keep the thread warm.' });
    }
    if (freezes() > 0) {
      rows.push({ ic: 'snow', tone: 'cool', title: freezes() + ' freeze' + (freezes() === 1 ? '' : 's') + ' left', sub: 'for a rough day.' });
    }
    if (!rows.length) {
      rows.push({ ic: 'check', tone: '', title: 'All clear', sub: 'nothing needs you right now.' });
    }
    return `<div class="notif-head"><b>Notifications</b><span>today</span></div>` +
      rows.map(r => `<div class="notif-row"><span class="notif-ico ${r.tone}">${icon(r.ic)}</span><p>${esc(r.title)}<small>${esc(r.sub)}</small></p></div>`).join('');
  }

  function renderNotif() {
    const pop = $('#notifPop');
    if (pop) pop.innerHTML = notifMarkup();
  }

  function setNotif(open) {
    notifOpen = open;
    const pop = $('#notifPop');
    const btn = $('#notifBtn');
    if (!pop || !btn) return;
    pop.hidden = !open;
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) renderNotif();
  }

  function closeNotif() { if (notifOpen) setNotif(false); }

  function updateNotifDot() {
    const dot = $('#notifDot');
    if (dot) dot.hidden = !(running || tasksOn(TODAY).some(t => !t.done));
  }

  /* ── task actions ──────────────────────────────────────── */
  const cloneSnap = o => JSON.parse(JSON.stringify(o == null ? null : o));
  function toast(msg) {
    const el = $('#toast');
    el.textContent = msg;
    el.classList.remove('has-action');
    el.classList.add('show');
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.remove('show'), 2200);
  }
  /* global undo: the caller hands over a snapshot restore; the toast is the
     only place it lives, for six seconds, then the action stands. */
  function toastUndo(msg, restore) {
    const el = $('#toast');
    el.textContent = '';
    const span = document.createElement('span');
    span.textContent = msg;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'toast-undo';
    btn.textContent = 'Undo';
    btn.onclick = () => {
      clearTimeout(el._t);
      el.classList.remove('show', 'has-action');
      try { restore(); } catch (e) {}
    };
    el.appendChild(span);
    el.appendChild(btn);
    el.classList.add('show', 'has-action');
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.remove('show', 'has-action'), 6000);
  }

  function legacyCopy(text) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-999px';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (e) {}
    ta.remove();
    return ok;
  }

  function copyText(text) {
    const done = ok => toast(ok ? 'Copied — share it anywhere' : 'Couldn’t copy this one');
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => done(true), () => done(legacyCopy(text)));
    } else {
      done(legacyCopy(text));
    }
  }

  function shareWin() {
    const info = S.focusInfo || {};
    const task = focusTaskRecord();
    const name = task ? '“' + task.title + '”' : '';
    let text;
    if (S.focusDone) {
      const mins = Math.round(info.mins || 0);
      text = (mins ? mins + ' focused minutes' : 'Focus session') + (name ? ' on ' + name : '') + ' — where i’m at.';
    } else if (running) {
      const block = Math.round((running.total || SESSION_MIN * 60000) / 60000);
      const left = Math.max(0, Math.ceil(remainingMs() / 60000));
      text = 'Focusing' + (name ? ' on ' + name : '') + ' · ' + block + ' min block, ' + left + ' to go — where i’m at.';
    } else {
      text = 'Focus session' + (name ? ' on ' + name : '') + ' — where i’m at.';
    }
    if (navigator.share) {
      navigator.share({ title: "Where I'm At", text }).catch(err => {
        if (!err || err.name !== 'AbortError') copyText(text);
      });
    } else {
      copyText(text);
    }
  }

  /* his rule, Dec 11: a tick made in Tasks writes to Courses. The other way
     round is deliberately not wired, so a tick made in Courses leaves his task
     alone. A book task moves the book's page count by the pages its own title
     names, never by a fixed block. */
  function mirrorToCourse(t) {
    if (!t) return;
    /* courses live in store.items.courses; reading store.courses here meant this
       never found anything, so finishing a task never ticked its course item. */
    const list = courses();
    if (!list.length) return;
    const nm = x => String(x || '').toLowerCase().replace(/\s+/g, ' ').trim();
    const rg = String(t.title || '').match(/^\s*book\s*p\.?\s*(\d+)\s*[-\u2013]\s*(\d+)/i);
    if (rg) {
      const a = Number(rg[1]), b = Number(rg[2]);
      if (b >= a) {
        const pages = b - a + 1;
        const book = list.filter(c => c && t.trackCourseId && String(c.id) === String(t.trackCourseId))[0]
          || list.filter(c => c && Number(c.pagesTotal) > 0)[0]
          || list.filter(c => c && /^book\b/i.test(String(c.title || '')))[0];
        if (book) {
          const total = Number(book.pagesTotal) || 0;
          const cur = Number(book.pagesDone) || 0;
          let next = t.done ? cur + pages : cur - pages;
          next = Math.max(0, total > 0 ? Math.min(total, next) : next);
          if (next !== cur) {
            book.pagesDone = next; book.u = Date.now();
            /* additive pace log for the finish forecast; un-ticking trims it back */
            book.pageLog = Array.isArray(book.pageLog) ? book.pageLog : [];
            if (next > cur) book.pageLog.push({ at: Date.now(), pages: next - cur });
            else {
              let trim = cur - next;
              while (trim > 0 && book.pageLog.length) {
                const last = book.pageLog[book.pageLog.length - 1];
                const take = Math.min(trim, Number(last.pages) || 0);
                last.pages = (Number(last.pages) || 0) - take;
                trim -= take;
                if (last.pages <= 0) book.pageLog.pop(); else break;
              }
            }
            if (book.pageLog.length > 60) book.pageLog = book.pageLog.slice(-60);
          }
        }
        return;
      }
    }
    const hasLinked = list.some(c => (Array.isArray(c && c.items) ? c.items : []).some(it => it && it.taskId && String(it.taskId) === String(t.id)));
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      const items = Array.isArray(c && c.items) ? c.items : [];
      for (let j = 0; j < items.length; j++) {
        const it = items[j];
        if (!it) continue;
        const linked = !!it.taskId && String(it.taskId) === String(t.id);
        const same = !hasLinked && nm(it.title) === nm(t.title) && nm(t.title).length > 2;
        if (linked || same) {
          if (!!it.done !== !!t.done) {
            it.done = !!t.done;
            if (it.done) it.doneAt = Date.now(); else delete it.doneAt;
            c.u = Date.now();
          }
          return;
        }
      }
    }
  }
  function toggleTask(id) {
    const t = store.tasks.find(x => x.id === id);
    if (!t) return;
    const prev = { done: !!t.done, doneDate: t.doneDate || null };
    const prevCourses = cloneSnap((store.items && store.items.courses) || []);
    t.done = !t.done;
    t.doneDate = t.done ? TODAY : null;
    t.u = Date.now();
    mirrorToCourse(t);
    save(); render();
    if (t.done) { haptic('success'); pingPush(); celebrateTask(t); }
    toastUndo(t.done ? 'Task done' : 'Marked not done', () => {
      const cur = store.tasks.find(x => x.id === id);
      if (cur) { cur.done = prev.done; cur.doneDate = prev.doneDate; cur.u = Date.now(); }
      if (store.items) store.items.courses = prevCourses;
      if (S.sheet && S.sheet.kind === 'done') closeSheet();
      save(); render(); toast('Undone');
    });
  }
  /* what finishing a task looks like: the tick draws itself in the row, and a
     small sheet says what was finished and how long it was set for. It closes
     itself after a moment, and a tap closes it sooner. With reduce motion on,
     the row is simply done and nothing moves. */
  let doneSheetTimer = null;
  let confettiTimer = null;
  function celebrateTask(t) {
    if (!t || prefersReduce()) return;
    const row = document.querySelector('.task[data-id="' + String(t.id || '').replace(/"/g, '') + '"]');
    if (row) {
      row.classList.add('just-done');
      setTimeout(() => row.classList.remove('just-done'), 720);
    }
    S.sheet = { kind: 'done', id: t.id };
    renderSheet();
    const sc = $('#scrim'), sh = $('#sheet');
    if (sc) sc.hidden = false;
    if (sh) sh.hidden = false;
    lockScroll();
    sheetPushed = false;
    clearTimeout(doneSheetTimer);
    doneSheetTimer = setTimeout(() => { if (S.sheet && S.sheet.kind === 'done') closeSheet(true); }, 2600);
    burstConfetti();
  }
  function burstConfetti() {
    const host = document.createElement('div');
    host.className = 'confetti';
    const cols = ['#2f9d74', '#63c9a6', '#c69a63', '#7f8ce0', '#e06a5a'];
    for (let i = 0; i < 16; i++) {
      const d = document.createElement('i');
      d.style.background = cols[i % cols.length];
      d.style.borderRadius = i % 3 === 0 ? '50%' : '2px';
      d.style.setProperty('--dx', ((Math.random() * 2 - 1) * 96).toFixed(0) + 'px');
      d.style.setProperty('--up', (54 + Math.random() * 62).toFixed(0) + 'px');
      d.style.setProperty('--spin', ((Math.random() * 2 - 1) * 200).toFixed(0) + 'deg');
      d.style.animationDelay = (Math.random() * 80).toFixed(0) + 'ms';
      host.appendChild(d);
    }
    /* the burst starts just above the sheet, so it never sits on the words */
    const sh = $('#sheet');
    const top = sh && !sh.hidden ? sh.getBoundingClientRect().top : (window.innerHeight - 220);
    host.style.bottom = Math.max(120, Math.round(window.innerHeight - top) + 6) + 'px';
    document.body.appendChild(host);
    clearTimeout(confettiTimer);
    confettiTimer = setTimeout(() => host.remove(), 1300);
  }

  function toggleSub(taskId, subId) {
    const t = store.tasks.find(x => x.id === taskId);
    if (!t) return;
    const s = (t.subs || []).find(x => x.id === subId);
    if (!s) return;
    s.done = !s.done;
    t.u = Date.now();
    save(); render();
    if (S.focusOpen) renderFocus();
  }

  function courseItems(c) {
    const raw = Array.isArray(c && c.items) ? c.items : [];
    return raw.filter(i => i && typeof i.title === 'string' && i.title.trim());
  }

  // One source of truth: with a video list the percentage is the ticks. A course
  // with no list (a finished certificate) keeps its stored number, since there
  // is nothing to derive it from.
  function coursePct(c) {
    const pagesTotal = Number(c && c.pagesTotal) || 0;
    if (pagesTotal > 0) {
      const pagesDone = Number(c && c.pagesDone) || 0;
      return Math.max(0, Math.min(100, Math.round(pagesDone / pagesTotal * 100)));
    }
    const items = courseItems(c);
    if (!items.length) return Math.max(0, Math.min(100, Number(c && c.progress) || 0));
    return Math.round(items.filter(i => i.done).length / items.length * 100);
  }

  // Books record one position: pages read over total pages. This seeds it once
  // from what the record already says, so a refresh can never wipe it.
  const BOOK_PAGES_ONCE = { 'effective threat investigation for soc analysts': 216 };

  function migrateBookPages() {
    if (store.settings && store.settings.bookPagesFix1) return;
    let touched = false;
    ((store.items && store.items.courses) || []).forEach(c => {
      if (!c || !/book/i.test(String(c.title || ''))) return;
      if (Number(c.pagesTotal) > 0) return;
      const sub = String(c.sub || '');
      const total = Number((sub.match(/of\s+(\d{2,4})/) || [])[1]) || 0;
      if (!total) return;
      const key = String(c.title || '').toLowerCase().replace(/^book:\s*/, '').trim();
      const known = BOOK_PAGES_ONCE[key] || Number((sub.match(/p\.\s*(\d{1,4})/) || [])[1]) || 0;
      c.pagesTotal = total;
      c.pagesDone = Math.max(0, Math.min(total, known));
      c.u = Date.now();
      touched = true;
    });
    store.settings = store.settings || {};
    store.settings.bookPagesFix1 = true;
    if (touched) save();
  }

  // A video's own address when we have one, else the playlist it came from, else
  // a YouTube search for its exact title.
  function itemUrl(c, i) {
    const direct = (i && (i.url || i.link)) || '';
    if (/^https?:\/\//i.test(direct)) return direct;
    const pl = (c && c.link) || '';
    if (/^https?:\/\//i.test(pl)) return pl;
    return 'https://www.youtube.com/results?search_query=' + encodeURIComponent(en((i && i.title) || ''));
  }

  /* ── course companion: position + timestamp notes per video ── */
  function parseTimestamp(raw) {
    const t = String(raw || '').trim().toLowerCase().replace(/s$/, '');
    if (!t) return null;
    if (/^\d+$/.test(t)) return Math.max(0, Number(t));
    const parts = t.split(':').map(x => x.trim());
    if (parts.length < 2 || parts.length > 3 || parts.some(x => !/^\d{1,2}$/.test(x))) return null;
    const nums = parts.map(Number);
    if (nums.some((n, i) => i > 0 && n > 59)) return null;
    return nums.reduce((acc, n) => acc * 60 + n, 0);
  }
  const fmtTimestamp = sec => {
    sec = Math.max(0, Math.round(Number(sec) || 0));
    const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), ss = sec % 60;
    return (h ? h + ':' + pad(m) : m) + ':' + pad(ss);
  };
  function itemUrlAt(c, i, sec) {
    const base = itemUrl(c, i);
    const at = Math.max(0, Math.round(Number(sec) || 0));
    if (!at || !/(youtube\.com|youtu\.be)/i.test(base) || /\/results\?/.test(base)) return base;
    const clean = base.replace(/([?&])t=[^&]*/i, '$1').replace(/[?&]$/, '');
    return clean + (clean.indexOf('?') >= 0 ? '&' : '?') + 't=' + at + 's';
  }
  function companionItem(c) {
    if (!S.companion || S.companion.courseId !== c.id) return null;
    return courseItems(c).find(i => String(i.id) === String(S.companion.itemId)) || null;
  }
  function companionMarkup(c) {
    const i = companionItem(c);
    if (!i) return '';
    const pos = Math.max(0, Number(i.posSec) || 0);
    const notes = (Array.isArray(i.notes) ? i.notes : []).slice().sort((a,b) => (a.sec||0) - (b.sec||0));
    return `<section class="companion" aria-label="Course companion">
      <div class="companion-head"><b dir="auto">${esc(en(i.title))}</b>
        <button type="button" class="companion-x" data-companion-close aria-label="Close companion">${icon('x')}</button></div>
      <p class="companion-pos">${pos ? 'Stopped at <b>' + fmtTimestamp(pos) + '</b>' : 'No position saved yet'} · type where you stopped, e.g. 12:34</p>
      <div class="companion-row">
        <input class="f-input companion-time" id="companionTime" type="text" inputmode="numeric" autocomplete="off" placeholder="12:34" value="${pos ? fmtTimestamp(pos) : ''}" aria-label="Video position, minutes and seconds">
        <button type="button" class="btn-ghost" data-companion-save>Save position</button>
        <a class="btn-main companion-resume" href="${esc(safeUrl(itemUrlAt(c, i, pos)) || '#')}" target="_blank" rel="noopener">${pos ? 'Resume at ' + fmtTimestamp(pos) : 'Open video'}</a>
      </div>
      <div class="companion-row">
        <input class="f-input companion-note-in" id="companionNote" type="text" dir="auto" maxlength="180" autocomplete="off" placeholder="Note at this time…" aria-label="Timestamp note">
        <button type="button" class="btn-ghost" data-companion-note>Add note</button>
      </div>
      ${notes.length ? `<ul class="companion-notes">${notes.map(n => `<li>
        <a class="companion-stamp" href="${esc(safeUrl(itemUrlAt(c, i, n.sec)) || '#')}" target="_blank" rel="noopener">${fmtTimestamp(n.sec)}</a>
        <span dir="auto">${esc(n.text)}</span>
        <button type="button" class="companion-del" data-companion-del="${esc(n.id)}" aria-label="Delete note">${icon('x')}</button></li>`).join('')}</ul>`
        : '<p class="citem-note">No timestamp notes yet.</p>'}
    </section>`;
  }
  function companionSave(noteOnly) {
    const c = courses().find(x => x.id === S.courseId);
    const i = c && companionItem(c);
    if (!c || !i) return;
    const timeEl = $('#companionTime');
    const sec = parseTimestamp(timeEl ? timeEl.value : '');
    if (sec == null) { shakeEl(timeEl); toast('Type a time like 12:34'); return; }
    i.posSec = sec;
    if (noteOnly) {
      const noteEl = $('#companionNote');
      const text = noteEl ? noteEl.value.trim() : '';
      if (!text) { shakeEl(noteEl); return; }
      i.notes = Array.isArray(i.notes) ? i.notes : [];
      i.notes.push({ id: uid(), sec, text, at: Date.now() });
    }
    c.u = Date.now();
    save(); render();
    toast(noteOnly ? 'Note saved at ' + fmtTimestamp(sec) : 'Position saved · ' + fmtTimestamp(sec));
  }

  // True once this video has been put into today's tasks.
  function itemInToday(i) {
    const id = i && i.taskId;
    if (!id) return false;
    return (store.tasks || []).some(t => t && t.id === id && t.date === TODAY);
  }

  function addItemToToday(courseId, itemId) {
    const c = courses().find(x => x.id === courseId);
    if (!c) return;
    const it = (c.items || []).find(x => x && x.id === itemId);
    if (!it) return;
    if (itemInToday(it)) { toast('Already in today'); return; }
    const title = en(it.title) || it.title || 'Video';
    store.tasks = Array.isArray(store.tasks) ? store.tasks : [];
    const rec = {
      id: uid(), title, tag: c.dailyTrack ? trackLabel(c) : shortTag(c.title), date: TODAY, notes: '',
      done: false, subs: [], prio: 'medium', est: 25, created: Date.now(), u: Date.now(),
      trackCourseId: c.id, trackItemId: it.id, trackKey: trackLabel(c).toLowerCase()
    };
    store.tasks.push(rec);
    it.taskId = rec.id;
    c.u = Date.now();
    save(); render(); toast('Added to today');
  }

  function shortTag(title) {
    const t = String(title || '').trim();
    const first = (t.match(/^[A-Za-z][A-Za-z0-9+#.]*/) || [''])[0];
    if (first && first.length <= 12) return first;
    return t.split(/[:(\-]/)[0].trim().slice(0, 12) || 'Course';
  }

  // A book is shown as its reading ranges, and each range's tick is the position
  // read back: a range counts as read only when it ends at or before pages done.
  function bookRanges(total, size, done) {
    const out = [];
    let start = 1;
    const step = size || 15;
    const at = Math.max(0, Math.min(total, Number(done) || 0));
    while (start <= total) {
      let end = Math.min(total, start + step - 1);
      // The range that holds the recorded position ends there, so the ticked
      // rows stop exactly where he stopped reading.
      if (at > 0 && start <= at && end > at) end = at;
      out.push([start, end]);
      start = end + 1;
    }
    return out;
  }

  // The furthest ticked position, so "finished through video N" follows the ticks.
  function courseThrough(c) {
    let n = 0;
    courseItems(c).forEach((i, idx) => { if (i.done) n = idx + 1; });
    return n;
  }

  // The description's own "Finished through ..." sentence is dropped; the page
  // prints that line from the ticks instead.
  function courseSub(c) {
    return String((c && c.sub) || '')
      .replace(/Finished through[^.]*\.?\s*/i, '')
      .replace(/Reached p\.\s*\d+\s*of\s*\d+,?\s*/i, '')
      .replace(/\s+/g, ' ').trim();
  }

  // The list card says the same numbers the course page says, derived from the
  // record itself. Stored progress sentences are never printed on the list.
  function courseLine(c) {
    const pagesTotal = Number(c && c.pagesTotal) || 0;
    const pagesDone = Math.min(pagesTotal, Number(c && c.pagesDone) || 0);
    if (pagesTotal > 0) {
      const left = pagesTotal - pagesDone;
      return pagesDone + ' of ' + pagesTotal + ' pages' + (left ? ' · ' + left + ' left' : ' · finished');
    }
    const raw = Array.isArray(c && c.items) ? c.items.filter(Boolean) : [];
    if (raw.length) {
      const doneN = raw.filter(i => i.done).length;
      let through = 0;
      raw.forEach((i, idx) => { if (i.done) through = idx + 1; });
      return doneN + ' of ' + raw.length + ' done' + (through ? ' · finished through video ' + through : '');
    }
    return courseSub(c);
  }

  function courseView() {
    const c = courses().find(x => x.id === S.courseId);
    if (!c) { S.tab = 'courses'; return coursesView(); }
    const p = coursePct(c);
    const items = courseItems(c);
    const doneN = items.filter(i => i.done).length;
    const through = courseThrough(c);
    const pagesTotal = Number(c.pagesTotal) || 0;
    const pagesDone = Math.min(pagesTotal, Number(c.pagesDone) || 0);
    const pagesLeft = Math.max(0, pagesTotal - pagesDone);
    const isBook = pagesTotal > 0 || c.type === 'book' || /^book\b/i.test(String(c.title || ''));
    const pid = playlistId(c);
    const loading = S.courseLoad === c.id;
    const err = S.courseErr === c.id;
    const bookRows = pagesTotal > 0 ? bookRanges(pagesTotal, 15, pagesDone).map(([a, b]) => {
      const read = b <= pagesDone;
      return `
      <li class="ctask${read ? ' done' : ''}">
        <span class="ctask-check${read ? ' on' : ''}" aria-hidden="true">${read ? icon('check') : ''}</span>
        <span class="ctask-t" dir="auto">Pages ${a}-${b}</span>
      </li>`;
    }).join('') : '';
    const rows = items.length ? items.map(i => {
      const url = itemUrl(c, i);
      const taken = itemInToday(i);
      return `
      <li class="ctask${i.done ? ' done' : ''}">
        <button class="ctask-check${i.done ? ' on' : ''}" data-course="${esc(c.id)}" data-course-item="${esc(i.id)}" aria-pressed="${i.done}" aria-label="${i.done ? 'Mark not done' : 'Mark done'}">${i.done ? icon('check') : ''}</button>
        <span class="ctask-t" dir="auto">${esc(en(i.title))}${Number(i.posSec) ? `<small class="ctask-pos">▶ ${fmtTimestamp(i.posSec)}</small>` : ''}</span>
        <span class="ctask-acts">
          <button type="button" class="ctask-ico${S.companion && S.companion.itemId === i.id ? ' taken' : ''}" data-companion="${esc(i.id)}" aria-label="Position and timestamp notes" aria-pressed="${!!(S.companion && S.companion.itemId === i.id)}">◷</button>
          <a class="ctask-ico" href="${esc(safeUrl(itemUrlAt(c, i, i.posSec)) || '#')}" target="_blank" rel="noopener" aria-label="Open this video${Number(i.posSec) ? ' at ' + fmtTimestamp(i.posSec) : ''}">${icon('link')}</a>
          <button type="button" class="ctask-ico${taken ? ' taken' : ''}" data-course="${esc(c.id)}" data-course-item="${esc(i.id)}" data-item-task="1" aria-label="${taken ? 'Already in today\'s tasks' : 'Add to today\'s tasks'}" aria-pressed="${taken ? 'true' : 'false'}">${icon(taken ? 'check' : 'plus')}</button>
        </span>
      </li>`;
    }).join('') : '';

    return `<header class="page-head course-head">
      <div>
        <h1 dir="auto">${esc(en(c.title))}</h1>
        <p class="head-sub">${pagesTotal > 0
          ? pagesDone + ' of ' + pagesTotal + ' pages' + (pagesLeft ? ' · ' + pagesLeft + ' left (p.' + (pagesDone + 1) + '-' + pagesTotal + ')' : ' · finished')
          : (items.length ? doneN + ' of ' + items.length + ' done' + (through ? ' · finished through video ' + through : '') : (pid ? 'Playlist' : 'No items yet'))}</p>
      </div>
      <button class="back-btn" data-nav="back" aria-label="Back">${icon('back')}<span>Back</span></button>
    </header>
    <section class="block">
      <div class="course-meta">
        <span class="type-ico ${c.type || 'video'}">${icon((c.type === 'book') ? 'book' : (c.type === 'path') ? 'path' : 'video')}</span>
        <span class="cbody">
          ${courseSub(c) ? `<small dir="auto">${esc(courseSub(c))}</small>` : '<small>No source</small>'}
          <span class="bar"><i style="width:${p}%"></i></span>
        </span>
        <span class="cpct">${p}%</span>
      </div>
      ${recordImg(c.photoSrc) ? `<figure class="viewer-photo shared-photo"><img src="${esc(recordImg(c.photoSrc))}" alt=""></figure>` : ''}
      ${courseForecast(c) ? `<p class="citem-note course-fc-note">${esc(courseForecast(c))}</p>` : ''}
      <div class="track-detail">
        <span><b>${c.dailyTrack ? (courseFinished(c) ? 'Finished daily source' : 'In daily rotation') : 'Daily rotation'}</b><small>${c.dailyTrack ? (courseFinished(c) ? 'This source is finished, so it adds no daily task.' : 'One ' + esc(trackLabel(c)) + ' task every day. Unfinished rolls to tomorrow.') : 'Add this to your daily sources. Mark as many as you want.'}</small></span>
        <button type="button" class="track-toggle wide${c.dailyTrack ? ' on' : ''}" data-track-toggle="${esc(c.id)}" aria-pressed="${!!c.dailyTrack}">${c.dailyTrack ? 'Daily ✓' : '+ Daily track'}</button>
      </div>
    </section>
    <section class="block">
      <div class="block-head"><h2>${pagesTotal > 0 ? 'Pages' : 'Videos'}</h2><span class="count">${pagesTotal > 0 ? coursePct(c) + '%' : doneN + ' / ' + items.length}</span></div>
      ${pagesTotal > 0 ? `<p class="citem-note">${pagesDone} of ${pagesTotal} pages read · ${pagesLeft} left</p>` : ''}
      ${loading ? '<p class="citem-note">Loading videos…</p>' : ''}
      ${err ? '<p class="citem-note err">Could not read that playlist. Add them by hand below.</p>' : ''}
      ${(!loading && pid && !items.length && !err) ? `<button class="citem-fetch" data-course-fetch="${esc(c.id)}">Pull videos from the playlist</button>` : ''}
      ${bookRows ? `<ul class="ctasks">${bookRows}</ul>` : (rows ? `<ul class="ctasks">${rows}</ul>` : ((loading || pagesTotal > 0) ? '' : '<p class="citem-note">No items yet.</p>'))}
      ${companionMarkup(c)}
      <div class="citem-add">
        <input class="citem-input" data-course-input="${esc(c.id)}" type="text" dir="auto" maxlength="90" autocomplete="off" enterkeyhint="done" placeholder="${isBook ? 'Add a reading range, e.g. 217-231' : 'Add a video or task…'}">
        <button data-course-add="${esc(c.id)}" aria-label="${isBook ? 'Add a range' : 'Add item'}">${icon('plus')}</button>
      </div>
      <button class="btn-ghost view-edit" data-course-edit="${esc(c.id)}">Edit course</button>
    </section>`;
  }

  function playlistId(c) {
    const hay = ((c && c.link) || '') + ' ' + ((c && c.sub) || '');
    const m = hay.match(/[?&]list=([A-Za-z0-9_-]{10,60})/);
    return m ? m[1] : '';
  }

  function loadPlaylist(courseId) {
    const c = courses().find(x => x.id === courseId);
    if (!c) return;
    const pid = playlistId(c);
    if (!pid) return;
    S.courseLoad = c.id;
    S.courseErr = null;
    render();
    fetch(YT_API + '/?list=' + encodeURIComponent(pid))
      .then(r => r.json())
      .then(d => {
        const course = courses().find(x => x.id === courseId);
        if (!course) return;
        const titles = ((d && d.titles) || []).map(t => String(t || '').replace(/\s+/g, ' ').trim()).filter(Boolean);
        if (!titles.length) throw new Error('empty');
        // Merge by position so a refresh never throws away what is ticked.
        const prev = Array.isArray(course.items) ? course.items : [];
        course.items = titles.map((t, idx) => {
          const old = prev[idx] || prev.find(x => x && x.title === t) || null;
          const rec = { id: (old && old.id) || uid(), title: t, done: !!(old && old.done) };
          if (old && old.doneAt) rec.doneAt = old.doneAt;
          if (old && old.taskId) rec.taskId = old.taskId;
          if (old && (old.url || old.link)) rec.url = old.url || old.link;
          if (old && Number(old.posSec)) rec.posSec = Number(old.posSec);
          if (old && Array.isArray(old.notes) && old.notes.length) rec.notes = old.notes;
          return rec;
        });
        course.u = Date.now();
        S.courseLoad = null;
        save(); render(); toast(course.items.length + ' videos added');
      })
      .catch(() => {
        S.courseLoad = null;
        S.courseErr = courseId;
        render();
      });
  }

  function toggleCourseItem(courseId, itemId) {
    const c = courses().find(x => x.id === courseId);
    if (!c) return;
    c.items = Array.isArray(c.items) ? c.items : [];
    const it = c.items.find(x => x.id === itemId);
    if (!it) return;
    it.done = !it.done;
    if (it.done) it.doneAt = Date.now(); else delete it.doneAt;
    c.u = Date.now();
    /* the other direction: the task this item put in today's list follows it too */
    if (it.taskId) {
      const linkedTask = (store.tasks || []).find(x => x && String(x.id) === String(it.taskId));
      if (linkedTask && !!linkedTask.done !== !!it.done) {
        linkedTask.done = !!it.done;
        linkedTask.doneDate = linkedTask.done ? TODAY : null;
        linkedTask.u = Date.now();
      }
    }
    S.openCourse = c.id;
    if (c.dailyTrack) ensureDailyTracks();
    save(); render();
  }

  function addCourseItem(courseId) {
    const c = courses().find(x => x.id === courseId);
    if (!c) return;
    const input = document.querySelector('[data-course-input="' + courseId + '"]');
    const title = input ? input.value.trim() : '';
    if (!title) { if (input) shakeEl(input); return; }
    c.items = Array.isArray(c.items) ? c.items : [];
    c.items.push({ id: uid(), title, done: false });
    c.u = Date.now();
    S.courseId = c.id;
    save(); render(); toast('Item added');
    requestAnimationFrame(() => {
      const next = document.querySelector('[data-course-input="' + courseId + '"]');
      if (next) next.focus({ preventScroll: true });
    });
  }

  function addSubtask(taskId) {
    const t = store.tasks.find(x => x.id === taskId);
    if (!t) return;
    const input = $('#view .sub-input') || $('.sub-input');
    const title = input ? input.value.trim() : '';
    if (!title) { shakeEl(input); return; }
    t.subs = Array.isArray(t.subs) ? t.subs : [];
    t.subs.push({ id: uid(), title, done: false });
    t.u = Date.now();
    S.openSubs = t.id;
    save(); render(); toast('Subtask added');
    requestAnimationFrame(() => {
      const next = $('#view .sub-input');
      if (next) next.focus({ preventScroll: true });
    });
  }

  function deleteSub(taskId, subId) {
    const t = store.tasks.find(x => x.id === taskId);
    if (!t) return;
    t.subs = (t.subs || []).filter(x => x.id !== subId);
    t.u = Date.now();
    save(); render(); toast('Subtask removed');
  }

  function deleteTask(id) {
    const at = store.tasks.findIndex(x => x.id === id);
    const gone = at >= 0 ? cloneSnap(store.tasks[at]) : null;
    const trackCourse = gone ? trackCourseForTask(gone) : null;
    if (trackCourse && gone.date === TODAY) {
      store.settings = store.settings || {};
      store.settings.dailyTrackSkip = store.settings.dailyTrackSkip || {};
      store.settings.dailyTrackSkip[String(trackCourse.id)] = TODAY;
    }
    store.tasks = store.tasks.filter(x => x.id !== id);
    store.del = store.del || {};
    store.del[id] = Date.now();
    S.openMenu = null;
    if (S.openSubs === id) S.openSubs = null;
    save(); render();
    if (gone) toastUndo('Task deleted', () => {
      if (!store.tasks.some(x => x && x.id === id)) {
        gone.u = Date.now();
        store.tasks.splice(Math.min(at, store.tasks.length), 0, gone);
      }
      if (store.del) delete store.del[id];
      if (trackCourse && store.settings && store.settings.dailyTrackSkip) delete store.settings.dailyTrackSkip[String(trackCourse.id)];
      save(); render(); toast('Task restored');
    });
    else toast('Task deleted');
  }

  /* one record per sitting: a live session keeps the same id and its seconds
     grow as each stretch ends, so the day total is what he really sat and a
     sync can never count the same minutes twice. */
  /* every day boundary strictly inside a span, at the hour the Day starts
     setting draws. Midnight when it is off, 6 AM when he switches it. */
  function dayBoundsBetween(fromMs, toMs) {
    const h = dayStartHour();
    const out = [];
    const d = new Date(fromMs);
    d.setHours(h, 0, 0, 0);
    let t = d.getTime();
    if (t <= fromMs) { const nx = new Date(t); nx.setDate(nx.getDate() + 1); t = nx.getTime(); }
    let guard = 0;
    while (t < toMs && guard++ < 400) {
      out.push(t);
      const nx = new Date(t);
      nx.setDate(nx.getDate() + 1);
      t = nx.getTime();
    }
    return out;
  }
  /* a session is written as one row per day it touches. The minutes before a
     boundary go to the earlier day and the minutes after it to the later one, so
     a block from 23:50 to 00:20 is ten minutes yesterday and twenty today
     instead of thirty minutes on the day it started. The split is counted in
     seconds and every boundary is rounded once, so the parts always add up to
     the whole and no minute is lost between them. Each part keeps its own id
     taken from the live id, so a later write updates that part and never the
     other side. */
  function logSession(taskId, secs, liveId, startedAt) {
    const total = Math.round(Number(secs) || 0);
    if (!total || total < 1) return;
    const startMs = Number(startedAt) || (Date.now() - total * 1000);
    const endMs = startMs + total * 1000;
    const edges = [startMs].concat(dayBoundsBetween(startMs, endMs), [endMs]);
    const base = liveId ? 's-' + liveId : 'v3-' + Date.now().toString(36);
    const h = dayStartHour();
    store.sessions = store.sessions || [];
    let cum = 0;
    for (let i = 0; i < edges.length - 1; i++) {
      const a = edges[i], b = edges[i + 1];
      const upto = Math.round((b - startMs) / 1000);   // rounded once, at this edge
      const part = upto - cum;
      cum = upto;
      if (part <= 0) continue;
      const id = i === 0 ? base : base + '-' + i;
      const row = {
        id: id,
        date: iso(new Date(a - h * 3600000)),
        start: a,
        secs: part,
        taskId: taskId || '',
        manual: true,
        u: Date.now()
      };
      const at = store.sessions.findIndex(x => x && x.id === id);
      if (at >= 0) store.sessions[at] = Object.assign({}, store.sessions[at], row);
      else store.sessions.push(row);
    }
    save();
    queueSync();          // a written row is pushed to the shared document, not just kept here
    pingPush();
  }
  /* seconds already written down for this live session, from any device */
  function loggedSecsFor(liveId) {
    if (!liveId) return 0;
    const base = 's-' + liveId;
    /* a session that crossed a boundary is several rows, so every part counts */
    return (store.sessions || []).reduce((n, x) => {
      if (!x) return n;
      const id = String(x.id || '');
      return (id === base || id.indexOf(base + '-') === 0) ? n + (Number(x.secs) || 0) : n;
    }, 0);
  }
  /* the stretch that just ended counts from the moment he pauses or stops, not
     only when the whole session completes */
  function commitSegment(final, atMs) {
    if (!running || running.paused || !running.segStart) return running ? (running.loggedSecs || 0) : 0;
    const now = Math.max(running.segStart,
      Math.min(Date.now(), Number(atMs) || Date.now(), running.endsAt || Date.now()));
    const segStart = running.segStart;
    const segSecs = Math.max(0, (now - segStart) / 1000);
    running.loggedSecs = (running.loggedSecs || 0) + segSecs;
    running.segStart = final ? 0 : now;
    /* log this stretch at its own wall-clock start, not as a continuous span
       from session start: a pause across midnight must not move minutes
       into the wrong day. logSession splits the stretch at day boundaries. */
    logSession(running.taskId, segSecs, running.liveId ? running.liveId + '-' + segStart : '', segStart);
    return running.loggedSecs;
  }

  function startTimer(taskId, minsOverride) {
    if (running) { openFocus(); return; }
    /* a session already in the record is his own clock: bring it back rather
       than start a second one beside it */
    if (store.live && liveOurs(store.live) && liveResume()) { openFocus(); return; }
    askSessionNotif();
    running = {
      sid: 'ss' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      taskId: taskId || null,
      startedAt: Date.now(),
      endsAt: Date.now() + (Number(minsOverride) || SESSION_MIN) * 60000,
      total: (Number(minsOverride) || SESSION_MIN) * 60000,
      paused: false,
      pauseLeft: 0,
      segStart: Date.now(),
      loggedSecs: 0
    };
    S.focusOpen = true;
    S.focusDone = false;
    S.focusInfo = null;
    duckTapIdx = 0;
    render();
    renderFocus();
    startTicker();
    updateTimer();
    const t = running.taskId ? store.tasks.find(x => x.id === running.taskId) : null;
    nativeSession('studyStart', sessionPayload(t));
    liveStart();
    liveFocusNotif(true);
    scheduleFocusEnd();
    scheduleReminders();
    sessionStateNotifs(true);
    dailyStateNotifs();
  }

  function collectSession(actionAt) {
    if (!running) return { mins: 0, taskId: null, elapsed: 0, total: 0 };
    cancelFocusEnd();
    snCancel([SN.start, SN.half, SN.last5, SN.paused]);
    clearLiveNotif();
    nativeSession('studyStop');
    const total = running.total;
    const elapsed = Math.min(total, total - remainingMs());
    const taskId = running.taskId;
    const startedAt = running.startedAt || Date.now();
    const taskObj = taskId ? (store.tasks || []).find(x => x.id === taskId) : null;
    const source = taskObj ? (taskObj.tag && taskObj.tag !== 'General' ? taskObj.tag : tTitle(taskObj)) : 'Free focus';
    const logged = commitSegment(true, actionAt);
    const mins = Math.max(0, Math.round((logged || elapsed / 1000) / 60));
    stopTicker();
    running = null;
    const lv = store.live;
    if (lv) { store.live = null; liveWrite(); }
    goalCheck();
    dailyStateNotifs();
    if (mins >= 5 && studiedMin() < goal()) {
      const left = Math.max(0, goal() - studiedMin());
      const openN = (store.tasks || []).filter(t => t && t.date === TODAY && !t.done && !t.skipped).length;
      snBook(SN.cheer, 'cheer', Date.now() + 3 * 60000,
        'ذاكرت ' + studiedMin() + ' دقيقة النهاردة، فاضل ' + left + ' على الهدف' +
        (openN ? ' و' + openN + (openN === 1 ? ' مهمة مفتوحة' : ' مهام مفتوحة') : '، والمهام خلصت'), '#/focus');
    } else snCancel([SN.cheer]);
    return { mins, taskId, elapsed, total, startedAt, endedAt: Date.now(), source, plannedMin: Math.round(total / 60000) };
  }

  function endFocus(actionAt) {
    const info = collectSession(actionAt);
    S.focusOpen = false;
    S.focusDone = false;
    S.focusInfo = null;
    renderFocus();
    render();
    toast(info.elapsed >= 60000 ? 'Logged · ' + info.mins + ' min' : 'Session ended');
    capturePhoneReport(info);
    if (info.mins >= 1) setTimeout(() => openSheet('quality', { info }), 350);
  }

  function completeTimer() {
    sessionNotify();
    const info = collectSession();
    playAlarm();
    buzz([60, 40, 60]);
    if (S.focusOpen) {
      S.focusDone = true;
      S.focusInfo = info;
      duckTapIdx = 0;
      renderFocus();
    } else {
      S.focusDone = false;
      S.focusInfo = null;
    }
    render();
    if (!S.focusOpen) toast(info.elapsed >= 60000 ? 'Session logged · ' + info.mins + ' min' : 'Session ended');
    capturePhoneReport(info);
    if (info.mins >= 1) setTimeout(() => openSheet('quality', { info }), 600);
  }

  function addTask(title, est, extra) {
    const x = extra || {};
    const date = x.date || S.date;
    store.tasks.push({
      id: 'v3-' + Date.now().toString(36),
      title, tag: x.tag || 'General', date, notes: x.notes || '', done: false,
      subs: x.subs || [], prio: x.prio || 'medium', est, estHintAccepted: x.estHintAccepted || 0, kind: '', link: '', time: '',
      remind: 'off', repeat: x.repeat || 'never', repeatDays: [], repeatStart: '', repeatEnd: '',
      u: Date.now()
    });
    if (date !== S.date) S.date = date;
    save(); render(); toast('Task added');
  }

  function addDraftSub() {
    if (!S.sheet) return;
    const el = $('#taskSub');
    const v = el ? el.value.trim() : String(S.sheet.subDraft || '').trim();
    if (!v) return;
    S.sheet.subs = (S.sheet.subs || []).concat([{ id: uid(), title: v, done: false }]);
    S.sheet.subDraft = '';
    renderSheet();
    const next = $('#taskSub');
    if (next) next.focus({ preventScroll: true });
  }

  function openTaskEdit(id) {
    const t = (store.tasks || []).find(x => x && x.id === id);
    if (!t) return;
    openSheet('task', { mode: 'edit', id: t.id });
  }

  function saveTaskFromSheet() {
    const input = $('#taskTitle');
    const title = (input ? input.value : (S.sheet.title || '')).trim();
    if (!title) { shakeEl(input); return; }
    const notesEl = $('#taskNotes');
    const dayEl = $('#taskDate');
    const day = (dayEl && dayEl.value) || S.sheet.day || S.date;
    if (S.sheet.mode === 'edit') {
      const t = (store.tasks || []).find(x => x && x.id === S.sheet.id);
      if (!t) { closeSheet(); return; }
      const prevTask = cloneSnap(t);
      t.title = title;
      t.tag = S.sheet.track || t.tag || 'General';
      t.date = day;
      t.prio = S.sheet.prio || t.prio || 'medium';
      t.repeat = S.sheet.repeat || t.repeat || 'never';
      t.notes = notesEl ? notesEl.value : (S.sheet.notes || '');
      t.subs = (S.sheet.subs || []).slice();
      if (S.est) t.est = S.est;
      if (Number(S.sheet.estAccepted) === Number(t.est)) t.estHintAccepted = Number(t.est);
      else delete t.estHintAccepted;
      t.u = Date.now();
      save();
      skipPop = true;
      closeSheet();
      S.taskId = null;
      S.tab = 'tasks';
      render();
      if (prevTask.date !== day) {
        toastUndo('Moved to ' + shortDate(day), () => {
          const at = (store.tasks || []).findIndex(x => x && x.id === prevTask.id);
          if (at >= 0) { prevTask.u = Date.now(); store.tasks[at] = prevTask; }
          save(); render(); toast('Move undone');
        });
      } else toast('Task updated');
      return;
    }
    addTask(title, S.est, {
      estHintAccepted: Number(S.sheet.estAccepted) === Number(S.est) ? Number(S.est) : 0,
      tag: S.sheet.track || 'General',
      date: day,
      prio: S.sheet.prio || 'medium',
      repeat: S.sheet.repeat || 'never',
      notes: notesEl ? notesEl.value : (S.sheet.notes || ''),
      subs: (S.sheet.subs || []).slice()
    });
    closeSheet();
  }

  function rollRepeats() {
    const list = store.tasks || [];
    if (!list.length) return;
    const have = new Set(list.map(t => t.date + '|' + String(t.title || '').trim().toLowerCase()));
    const dow = parseISO(TODAY).getDay();
    const add = [];
    list.slice().forEach(t => {
      const rep = t.repeat || 'never';
      if (rep === 'never' || !t.date || t.date >= TODAY) return;
      if (t.lastRoll === TODAY) return;
      let due = null;
      if (rep === 'daily') due = TODAY;
      else if (rep === 'weekdays') due = (dow === 0 || dow === 6) ? null : TODAY;
      else if (rep === 'weekly') due = parseISO(t.date).getDay() === dow ? TODAY : null;
      else if (rep === 'every3') {
        const gap = Math.round((parseISO(TODAY) - parseISO(t.date)) / 86400000);
        due = gap > 0 && gap % 3 === 0 ? TODAY : null;
      }
      if (!due) return;
      const key = due + '|' + String(t.title || '').trim().toLowerCase();
      if (have.has(key)) return;
      have.add(key);
      t.lastRoll = TODAY;
      t.skipped = TODAY;
      add.push(Object.assign({}, t, {
        id: 'v3-' + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4),
        date: due,
        done: false,
        subs: (t.subs || []).map(x => ({ id: uid(), title: x.title, done: false })),
        u: Date.now()
      }));
    });
    if (add.length) { store.tasks.push(...add); save(); }
  }

  /* ── the morning reconcile ───────────────────────────────
     once a day, on the first open at or after six, what he did not finish is
     carried to the next day exactly the way the Missed block carries it, with
     a length set so it has a slot, and one Undo covers the whole move.
     Finished work and the course day headers stay where they are, and a day
     with nothing unfinished does nothing at all. */
  const RECONCILE_FROM = 6;
  function estChip(n) {
    const chips = [15, 25, 45, 60, 90];
    let best = chips[0], bestGap = Infinity;
    chips.forEach(c => { const g = Math.abs(c - Number(n || 0)); if (g < bestGap) { bestGap = g; best = c; } });
    return best;
  }
  /* his rule, Dec 11: if he does not study today, the whole plan moves one day
     forward. Two days, always: the oldest unfinished plan day becomes today and
     the newer one becomes tomorrow, the same rows in the same order. Nothing is
     ever added to a day, two days are never merged into one, and no third day
     ever appears. Rows he typed himself are never moved by this. */
  const PLAN_TAGS = ['ccna', 'english', 'networks', 'book', 'sec504', 'windows server', 'study', 'course'];
  function isPlanRow(t) {
    if (!t) return false;
    if (isDayMarker(t)) return true;
    if (t.feedId && PLAN_ID.test(String(t.feedId))) return true;
    return PLAN_TAGS.indexOf(String(t.tag || '').replace(/\s+/g, ' ').trim().toLowerCase()) >= 0;
  }
  /* ── three sources, one row each, every day ──────────────
     His rule, Dec 11: the day always holds three rows, one from the book, one
     from CCNA and one from MCSA. A source he finished moves on to its next item
     the following day; a source he did not finish carries to the next day
     unchanged; a day where nothing was finished carries all three and adds
     nothing. Tomorrow is built from what he actually finished, never from the
     calendar, and a source never has two rows on one day. */
  const SOURCES = [
    { key: 'ccna', name: 'CCNA', re: /^\s*ccna\s*video\s*(\d+)/i, floor: 21 },
    { key: 'mcsa', name: 'MCSA', re: /^\s*mcsa\s*video\s*(\d+)/i, floor: 18 },
    { key: 'book', name: 'Book', re: /^\s*book\s*p\.?\s*(\d+)\s*[-\u2013]\s*(\d+)/i, floor: 216 }
  ];
  const BOOK_BLOCK = 15;
  function srcOf(t) {
    const s = String((t && t.title) || '');
    for (let i = 0; i < SOURCES.length; i++) { if (SOURCES[i].re.test(s)) return SOURCES[i].key; }
    return '';
  }
  function srcNext(key) {
    const def = SOURCES.filter(s => s.key === key)[0];
    if (!def) return 0;
    let high = 0;
    (store.tasks || []).forEach(t => {
      if (!t || srcOf(t) !== key) return;
      const m = String(t.title || '').match(def.re);
      if (!m) return;
      const v = key === 'book' ? Number(m[2]) : Number(m[1]);
      if (Number(v) > high) high = Number(v);
    });
    const stored = Number((store.src || {})[key]) || 0;
    const base = key === 'book' ? (high ? high + 1 : 0) : (high ? high + 1 : 0);
    return Math.max(base, stored, def.floor);
  }
  function sourceTitle(key, n) {
    if (key === 'book') return 'Book p.' + n + '-' + (n + BOOK_BLOCK - 1);
    if (key === 'ccna') return 'CCNA video ' + n;
    return 'MCSA video ' + n;
  }
  function addSourceRow(key, date) {
    const n = srcNext(key);
    if (!store.src || typeof store.src !== 'object') store.src = {};
    store.src[key] = key === 'book' ? n + BOOK_BLOCK : n + 1;
    store.tasks = Array.isArray(store.tasks) ? store.tasks : [];
    store.tasks.push({
      id: 'v3-src-' + key + '-' + String(date).replace(/-/g, ''),
      title: sourceTitle(key, n),
      tag: key === 'book' ? 'Book' : (key === 'ccna' ? 'CCNA' : 'MCSA'),
      date: date, notes: '', done: false, subs: [], prio: 'medium',
      est: key === 'book' ? 25 : 60, kind: '', link: '', time: '', remind: 'off',
      repeat: 'never', repeatDays: [], repeatStart: '', repeatEnd: '',
      src: 'plan3', feedId: '', u: Date.now()
    });
  }
  /* ── daily rotation: any number of parallel sources, chosen in Courses ──
     Selection lives on the course record (dailyTrack = order), so it syncs and
     backs up with the course itself. CCNA / the book / MCSA are preselected
     once, only when they can be identified; after that the choice is his and
     is never re-imposed. Each selected source holds exactly one task on the
     day: unfinished rolls forward unchanged, finished advances to the next
     unfinished item/range tomorrow, and a finished source simply adds no
     daily task until he unmarks it. */
  function trackSettings() {
    store.settings = store.settings || {};
    if (!store.settings.dailyTrackSkip || typeof store.settings.dailyTrackSkip !== 'object') store.settings.dailyTrackSkip = {};
    return store.settings;
  }
  function courseText(c) {
    return (String((c && c.title) || '') + ' ' + String((c && c.sub) || '')).toLowerCase();
  }
  function isBookCourse(c) {
    return Number(c && c.pagesTotal) > 0 || (c && c.type === 'book') || /^book\b/i.test(String((c && c.title) || ''));
  }
  function legacyKeyOfCourse(c) {
    const text = courseText(c);
    if (/\bccna\b/.test(text)) return 'ccna';
    if (/\bmcsa\b/.test(text) || /windows server/.test(text)) return 'mcsa';
    if (isBookCourse(c)) return 'book';
    return '';
  }
  function trackLabel(c) {
    const key = legacyKeyOfCourse(c);
    if (key === 'ccna') return 'CCNA';
    if (key === 'mcsa') return 'MCSA';
    if (key === 'book') return 'Book';
    return shortTag((c && c.title) || 'Course');
  }
  function detectTrackCourse(key, used) {
    const list = courses().filter(c => c && !used[String(c.id)]);
    if (key === 'ccna') return list.find(c => /\bccna\b/.test(courseText(c))) || null;
    if (key === 'mcsa') return list.find(c => /\bmcsa\b/.test(courseText(c)))
      || list.find(c => /windows server/.test(courseText(c))) || null;
    return list.find(c => Number(c.pagesTotal) > 0)
      || list.find(c => c.type === 'book')
      || list.find(c => /^book\b/i.test(String(c.title || ''))) || null;
  }
  function initDailyTracks() {
    const st = trackSettings();
    if (st.dailyTracksInit) return false;
    st.dailyTracksInit = true;
    if (courses().some(c => c && c.dailyTrack)) return true;
    const used = {};
    let order = 0;
    ['ccna', 'book', 'mcsa'].forEach(key => {
      const c = detectTrackCourse(key, used);
      if (!c) return;
      used[String(c.id)] = 1;
      c.dailyTrack = ++order;
      c.u = Date.now();
    });
    return true;
  }
  function selectedTrackCourses() {
    initDailyTracks();
    return courses().filter(c => c && c.dailyTrack)
      .sort((a, b) => (Number(a.dailyTrack) || 9999) - (Number(b.dailyTrack) || 9999)
        || String(a.title || '').localeCompare(String(b.title || '')));
  }
  function courseFinished(c) {
    if (!c) return false;
    const pagesTotal = Number(c.pagesTotal) || 0;
    if (pagesTotal > 0) return (Number(c.pagesDone) || 0) >= pagesTotal;
    const items = courseItems(c);
    if (items.length) return items.every(i => i.done);
    return (Number(c.progress) || 0) >= 100;
  }
  function srcNum(t) {
    const key = srcOf(t);
    if (!key) return 0;
    const def = SOURCES.filter(s => s.key === key)[0];
    const m = String((t && t.title) || '').match(def.re);
    if (!m) return 0;
    return Number(key === 'book' ? m[2] : m[1]) || 0;
  }
  function trackCourseForTask(t) {
    if (!t) return null;
    if (t.trackCourseId) return courses().find(c => String(c.id) === String(t.trackCourseId)) || null;
    const linked = courses().find(c => courseItems(c).some(i => i.taskId && String(i.taskId) === String(t.id)));
    if (linked) return linked;
    const key = srcOf(t);
    if (key) return selectedTrackCourses().find(c => legacyKeyOfCourse(c) === key) || null;
    return null;
  }
  function trackTasksFor(c) {
    const key = legacyKeyOfCourse(c);
    const itemTaskIds = {};
    courseItems(c).forEach(i => { if (i.taskId) itemTaskIds[String(i.taskId)] = i; });
    return (store.tasks || []).filter(t => t && !t.skipped && (
      (t.trackCourseId && String(t.trackCourseId) === String(c.id))
      || itemTaskIds[String(t.id)]
      || (!t.trackCourseId && key && srcOf(t) === key)
    ));
  }
  function adoptTrackTasks(c, mine) {
    let changed = 0;
    mine.forEach(t => {
      const item = courseItems(c).find(i => i.taskId && String(i.taskId) === String(t.id));
      if (String(t.trackCourseId || '') !== String(c.id)) { t.trackCourseId = c.id; changed++; }
      if (item && String(t.trackItemId || '') !== String(item.id)) { t.trackItemId = item.id; changed++; }
      const label = trackLabel(c);
      if (t.tag !== label) { t.tag = label; changed++; }
      if (t.trackKey !== label.toLowerCase()) { t.trackKey = label.toLowerCase(); changed++; }
      if (changed) t.u = Date.now();
    });
    return changed;
  }
  function nextTrackUnit(c, mine) {
    if (courseFinished(c)) return null;
    const pagesTotal = Number(c.pagesTotal) || 0;
    if (pagesTotal > 0) {
      const start = Math.min(pagesTotal, (Number(c.pagesDone) || 0) + 1);
      const end = Math.min(pagesTotal, start + BOOK_BLOCK - 1);
      return { item: null, title: 'Book p.' + start + '-' + end, est: 25 };
    }
    const items = courseItems(c);
    if (items.length) {
      /* a legacy numbered row (CCNA video 21) is the position even when the
         playlist ticks were never kept: the next item is the one after it */
      const key = legacyKeyOfCourse(c);
      const legacyHigh = (key === 'ccna' || key === 'mcsa')
        ? Math.max(0, ...mine.map(t => srcNum(t))) : 0;
      for (let idx = Math.min(legacyHigh, items.length); idx < items.length; idx++) {
        if (items[idx].done) continue;
        const name = en(items[idx].title) || items[idx].title;
        const title = (key === 'ccna' || key === 'mcsa')
          ? trackLabel(c) + ' video ' + (idx + 1) + ' — ' + name : name;
        return { item: items[idx], title, est: 45 };
      }
      return null;
    }
    const key = legacyKeyOfCourse(c);
    if (key) {
      const n = srcNext(key);
      return { item: null, title: sourceTitle(key, n), est: key === 'book' ? 25 : 60, legacy: key, n };
    }
    return { item: null, title: 'Continue ' + (en(c.title) || c.title || 'course'), est: 45 };
  }
  function parkTrackTask(t) {
    if (!t || t.done || t.pinned || t.parked) return 0;
    t.parked = Date.now();
    t.parkedFrom = t.date || TODAY;
    t.date = '';
    t.u = Date.now();
    return 1;
  }
  function ensureDailyTracks() {
    let changed = initDailyTracks() ? 1 : 0;
    const st = trackSettings();
    Object.keys(st.dailyTrackSkip).forEach(id => {
      if (st.dailyTrackSkip[id] < TODAY) { delete st.dailyTrackSkip[id]; changed++; }
    });
    selectedTrackCourses().forEach(c => {
      const mine = trackTasksFor(c);
      changed += adoptTrackTasks(c, mine);
      /* keep the two ticks in step before deciding what today holds */
      mine.forEach(t => {
        const item = courseItems(c).find(i => String(i.id) === String(t.trackItemId || '')
          || (i.taskId && String(i.taskId) === String(t.id)));
        if (item && item.done && !t.done) {
          t.done = true;
          t.doneDate = item.doneAt ? iso(new Date(item.doneAt)) : TODAY;
          t.u = Date.now(); changed++;
        } else if (item && t.done && !item.done) {
          item.done = true; item.doneAt = Date.now(); c.u = Date.now(); changed++;
        }
      });
      const today = mine.filter(t => t.date === TODAY);
      if (today.length) {
        /* one row per source on the day: a done row plus an open extra parks
           the extra; several open rows keep the earliest and park the rest */
        const open = today.filter(t => !t.done)
          .sort((a, b) => (Number(a.created) || 0) - (Number(b.created) || 0));
        const keep = today.some(t => t.done) ? null : open[0];
        open.forEach(t => { if (t !== keep) changed += parkTrackTask(t); });
        return;
      }
      if (st.dailyTrackSkip[String(c.id)] === TODAY) return;
      if (mine.some(t => !t.done && t.date && t.date > TODAY)) return; /* he moved it himself */
      const pastOpen = mine.filter(t => !t.done && t.date && t.date < TODAY)
        .sort((a, b) => String(a.date).localeCompare(String(b.date))
          || (Number(a.created) || 0) - (Number(b.created) || 0));
      if (pastOpen.length) {
        const row = pastOpen[0];
        row.date = TODAY;
        delete row.parked; delete row.parkedFrom;
        row.u = Date.now(); changed++;
        pastOpen.slice(1).forEach(t => { changed += parkTrackTask(t); });
        return;
      }
      const parked = mine.filter(t => !t.done && (t.parked || !t.date))
        .sort((a, b) => (Number(a.created) || 0) - (Number(b.created) || 0));
      if (parked.length) {
        const row = parked[0];
        row.date = TODAY;
        delete row.parked; delete row.parkedFrom;
        row.u = Date.now(); changed++;
        return;
      }
      const unit = nextTrackUnit(c, mine);
      if (!unit) return;
      if (unit.legacy) {
        if (!store.src || typeof store.src !== 'object') store.src = {};
        store.src[unit.legacy] = unit.legacy === 'book' ? unit.n + BOOK_BLOCK : unit.n + 1;
      }
      const rec = {
        id: uid(), title: unit.title, tag: trackLabel(c), date: TODAY, notes: '',
        done: false, subs: [], prio: 'medium', est: unit.est, kind: 'course', link: '',
        time: '', remind: 'off', repeat: 'never', repeatDays: [], repeatStart: '',
        repeatEnd: '', src: 'daily-track', feedId: '', created: Date.now(), u: Date.now(),
        trackCourseId: c.id, trackItemId: unit.item ? unit.item.id : '',
        trackKey: trackLabel(c).toLowerCase()
      };
      store.tasks = Array.isArray(store.tasks) ? store.tasks : [];
      store.tasks.push(rec);
      if (unit.item) { unit.item.taskId = rec.id; c.u = Date.now(); }
      changed++;
    });
    return changed;
  }
  function toggleDailyTrack(courseId) {
    initDailyTracks();
    const c = courses().find(x => String(x.id) === String(courseId));
    if (!c) return;
    if (c.dailyTrack) {
      delete c.dailyTrack;
      c.u = Date.now();
      selectedTrackCourses().forEach((x, i) => { x.dailyTrack = i + 1; });
      save(); render(); toast(trackLabel(c) + ' removed from daily rotation');
      return;
    }
    c.dailyTrack = selectedTrackCourses().length + 1;
    c.u = Date.now();
    const st = trackSettings();
    delete st.dailyTrackSkip[String(c.id)];
    ensureDailyTracks();
    save(); render();
    toast(trackLabel(c) + ' added to daily rotation');
  }
  /* tomorrow, as a projection of the rotation: an unfinished source carries
     its row, a finished one shows its next item, a finished source shows
     nothing. Never a stored row. */
  function projectedFor(d) {
    if (d !== iso(addDays(parseISO(TODAY), 1))) return [];
    const out = [];
    selectedTrackCourses().forEach(c => {
      const mine = trackTasksFor(c);
      const future = mine.filter(t => !t.done && t.date === d)[0];
      if (future) { out.push(Object.assign({}, future, { proj: true })); return; }
      const todayOpen = mine.filter(t => t.date === TODAY && !t.done)[0];
      if (todayOpen) {
        out.push(Object.assign({}, todayOpen, { id: 'proj-' + c.id, date: d, done: false, proj: true }));
        return;
      }
      const pastOpen = mine.filter(t => !t.done && t.date && t.date < TODAY)[0];
      if (pastOpen) {
        out.push(Object.assign({}, pastOpen, { id: 'proj-' + c.id, date: d, done: false, proj: true }));
        return;
      }
      const unit = nextTrackUnit(c, mine);
      if (!unit) return;
      out.push({
        id: 'proj-' + c.id, title: unit.title, tag: trackLabel(c), date: d,
        notes: '', done: false, subs: [], prio: 'medium', est: unit.est,
        kind: 'course', link: '', proj: true, trackCourseId: c.id
      });
    });
    return out;
  }
  const ROLL_V = 3;   // bump this when the roll's rules change, so it runs once more
  function rollSources() {
    const changed = ensureDailyTracks();
    store.reconDay = TODAY;
    store.rollV = ROLL_V;
    const gone = expireOld();
    save();
    return changed + gone;
  }
  function parkOverflow() { return ensureDailyTracks(); }
  function takeParked(key) {
    const c = selectedTrackCourses().find(x => legacyKeyOfCourse(x) === key);
    if (!c) return false;
    const before = (store.tasks || []).filter(t => t && t.date === TODAY && String(t.trackCourseId || '') === String(c.id)).length;
    ensureDailyTracks();
    return (store.tasks || []).filter(t => t && t.date === TODAY && String(t.trackCourseId || '') === String(c.id)).length > before;
  }
  function reconcileMorning() {
    const wasToday = TODAY;
    recomputeToday();
    if (S.date === wasToday) S.date = TODAY;
    const changed = ensureDailyTracks();
    const gone = expireOld();
    if (changed || gone || String(store.reconDay || '') !== TODAY || Number(store.rollV || 0) !== ROLL_V) {
      store.reconDay = TODAY;
      store.rollV = ROLL_V;
      save();
    }
    return changed + gone;
  }
  /* ── a line from his worker becomes today's task ─────────
     the same list already writes the notification cards. A line never seen
     before becomes one task for today. The first run after this ships only
     marks what is already there as seen, so nothing old lands in his list at
     once, and a line that matches an open task is not added twice. */
  /* an item becomes a task only when its id is the plan shape: the day, a dash,
     the number of that item in the day (2026-12-09-1). The learning cards share
     this same feed and keep to their own job, the notification words, so a card
     never lands in the task list. */
  const PLAN_ID = /^\d{4}-\d{2}-\d{2}-\d+$/;
  function isPlanItem(it) { return !!it && PLAN_ID.test(String(it.id || '')); }
  /* a feed that has items in it and not one plan item is a fault, not a quiet
     day: say it out loud once a day rather than doing nothing */
  function noteNoPlanItems(items) {
    if (!Array.isArray(items) || !items.length) return;
    const key = 'wia.v3.noPlan.' + TODAY;
    try { if (localStorage.getItem(key)) return; localStorage.setItem(key, String(Date.now())); } catch (e) {}
    try {
      console.error('FLOW INTAKE: ' + items.length + ' items in the feed and not one is a plan item'
        + ' (id must be date-dash-number). Ids seen: ' + items.map(x => String((x && x.id) || '')).join(', '));
    } catch (e) {}
  }
  function feedToTasks(items) {
    if (!Array.isArray(items) || !items.length) return 0;
    if (!store.feedSeen || typeof store.feedSeen !== 'object') {
      store.feedSeen = {};
      items.forEach(it => { if (it && it.id) store.feedSeen[String(it.id)] = Date.now(); });
      save();
      return 0;
    }
    const plans = items.filter(isPlanItem);
    if (!plans.length) { noteNoPlanItems(items); return 0; }
    const open = new Set((store.tasks || []).filter(t => t && t.date === TODAY && !t.done)
      .map(t => String(tTitle(t)).trim().toLowerCase()));
    let added = 0;
    plans.forEach(it => {
      const id = it && it.id ? String(it.id) : '';
      const lines = String((it && it.t) || '').split('\n').map(x => x.trim()).filter(Boolean);
      const title = lines.length ? lines[0].slice(0, 140) : '';
      const notes = lines.slice(1).join('\n');
      if (!id || !title || store.feedSeen[id]) return;
      store.feedSeen[id] = Date.now();
      const key = title.toLowerCase();
      if (open.has(key)) return;
      open.add(key);
      store.tasks.push({
        id: 'v3-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        title: title, tag: 'Study', date: TODAY, notes: notes, done: false, subs: [],
        prio: 'medium', est: estChip(taskMinutes({ title: lines.join(' ') })), kind: '', link: '',
        time: '', remind: 'off', repeat: 'never', repeatDays: [], repeatStart: '', repeatEnd: '',
        src: 'feed', feedId: id, u: Date.now()
      });
      added++;
    });
    const ids = Object.keys(store.feedSeen);
    if (ids.length > 400) ids.sort((a, b) => store.feedSeen[a] - store.feedSeen[b]).slice(0, 150)
      .forEach(k => { delete store.feedSeen[k]; });
    save();
    if (added && S.tab === 'tasks' && S.date === TODAY) render();
    return added;
  }
  /* ── render ────────────────────────────────────────────── */
  function updateTimer() {
    liveFocusNotif();
    if (breakRun) {
      const left = Math.max(0, breakRun.endsAt - Date.now());
      const c = $('#breakClock');
      if (c) c.textContent = clock(left);
      const b = $('#breakBar');
      if (b) b.style.width = (100 * (breakRun.total - left) / breakRun.total).toFixed(1) + '%';
      if (left <= 0) endBreak(true);
      return;
    }
    if (!running) return;
    const left = remainingMs();
    if (S.date === TODAY && S.tab === 'tasks') {
      const cap = $('#ringCap');
      if (cap) cap.textContent = running.paused ? 'paused' : 'remaining';
      /* the card writes once a minute, not on every frame: the studied figure is
         whole minutes, so a new minute is the only thing that can change it. Left,
         Studied and the ring are one number against the goal, so they move
         together or not at all. */
      const nowMin = studiedMin();
      if (nowMin !== lastCardMin) {
        lastCardMin = nowMin;
        const le = $('#lgLeft');
        if (le) le.innerHTML = Math.max(0, goal() - nowMin) + '<small>m</small>';
        const sd = $('#lgStudied');
        if (sd) sd.innerHTML = fmtStudied(nowMin);
        const gg = goal();
        paintRing(gg > 0 ? Math.min(1, nowMin / gg) : 0);
      }
    }
    if (left <= 0) completeTimer();
  }

  /* ── one task, on its own page ───────────────────────────
     Tapping a row opens this instead of ticking it; the circle still ticks.
     Everything on it is what the app already holds for that task. */
  function openTask(id) {
    const t = (store.tasks || []).find(x => x && x.id === id);
    if (!t) return;
    S.taskId = id;
    S.openMenu = null;
    S.openSubs = null;
    S.taskNotesOpen = false;
    S.tab = 'task';
    render();
    pageTop(false);
  }

  function taskLogged(t) {
    const rows = (store.sessions || []).filter(s => s && s.taskId === t.id);
    return { mins: Math.round(rows.reduce((n, s) => n + (Number(s.secs) || 0), 0) / 60), sessions: rows.length };
  }

  function taskView() {
    const t = (store.tasks || []).find(x => x && x.id === S.taskId);
    if (!t) { S.tab = 'tasks'; return tasksView(); }
    const subs = t.subs || [];
    const sdone = subs.filter(s => s && s.done).length;
    const log = taskLogged(t);
    const course = t.link ? courses().find(c => c.id === t.link) : null;
    const isToday = t.date === TODAY;
    const state = t.done ? 'Done' : isToday ? 'Open today' : (t.date < TODAY ? 'Missed' : 'Planned');
    const subline = t.done && t.doneDate ? 'marked done ' + shortDate(t.doneDate)
      : log.mins ? log.mins + ' min logged' + (log.sessions > 1 ? ' over ' + log.sessions + ' sessions' : '')
      : 'no time logged yet';
    const estLabel = n => !n ? 'Not set' : (Number(n) < 60 ? n + ' min' : Number(n) === 60 ? '1 hour' : '1.5 hours');
    const repLabel = { daily: 'Every day', weekdays: 'Weekdays', weekly: 'Weekly', every3: 'Every 3 days' }[t.repeat || 'never'] || '';
    const rows = [
      ['Track', (t.tag && t.tag !== 'General') ? t.tag : 'General'],
      ['Day', longDate(t.date)],
      ['Priority', t.prio === 'high' ? 'High' : t.prio === 'low' ? 'Low' : 'Normal'],
      ['Length', estLabel(t.est)]
    ];
    if (repLabel) rows.push(['Repeats', repLabel]);
    if (t.u) rows.push(['Added', shortDate(iso(new Date(Number(t.u))))]);
    return `<header class="page-head task-head">
      <div>
        <h1 dir="auto">${esc(tTitle(t))}</h1>
        <p class="head-sub">${esc(shortDate(t.date))}${t.tag && t.tag !== 'General' ? ' · ' + esc(t.tag) : ''}${t.carried ? ' · moved forward' : ''}</p>
      </div>
      <button class="back-btn" data-nav="back" aria-label="Back">${icon('back')}<span>Back</span></button>
    </header>

    <section class="block">
      <div class="list-card td-status">
        <button class="td-check${t.done ? ' on' : ''}" data-act="toggle" aria-pressed="${t.done}" aria-label="${t.done ? 'Mark not done' : 'Mark done'}">${t.done ? icon('check') : ''}</button>
        <div class="td-status-t"><b>${state}</b><small>${esc(subline)}</small></div>
        ${log.mins ? `<span class="td-total">${log.mins}<i>m</i></span>` : ''}
      </div>
    </section>

    <section class="block">
      <div class="block-head"><h2>Details</h2></div>
      <div class="list-card td-rows">
        ${rows.map(r => `<div><span>${esc(r[0])}</span><b dir="auto">${esc(r[1])}</b></div>`).join('')}
        ${course ? `<div><span>Course</span><button type="button" class="td-link" data-act="open-course" data-id="${esc(course.id)}" dir="auto">${esc(en(course.title))}</button></div>` : ''}
      </div>
    </section>

    ${subs.length ? `<section class="block">
      <div class="block-head"><h2>Steps</h2><span class="bh-right"><span class="count">${sdone} / ${subs.length}</span></span></div>
      <div class="list-card td-steps">
        ${subs.map(x => `<div class="td-step${x.done ? ' done' : ''}">
          <button class="ctask-check${x.done ? ' on' : ''}" data-act="td-step" data-sub="${esc(x.id)}" aria-pressed="${x.done}" aria-label="${x.done ? 'Mark step not done' : 'Mark step done'}">${x.done ? icon('check') : ''}</button>
          <span dir="auto">${esc(en(x.title))}</span>
        </div>`).join('')}
      </div>
    </section>` : ''}

    ${recordImg(t.photoSrc) ? `<section class="block"><figure class="viewer-photo shared-photo"><img src="${esc(recordImg(t.photoSrc))}" alt=""></figure></section>` : ''}
    ${t.notes ? `<section class="block">
      <div class="block-head"><h2>Notes</h2></div>
      <div class="list-card td-notes${S.taskNotesOpen ? ' open' : ''}">
        <p dir="auto">${esc(t.notes)}</p>
        ${String(t.notes).length > 240 ? `<button type="button" class="td-more" data-act="task-notes">${S.taskNotesOpen ? 'Show less' : 'Show all'}</button>` : ''}
      </div>
    </section>` : ''}

    <section class="block td-actions">
      <button type="button" class="btn-main" data-act="task-edit">Edit task</button>
      <button type="button" class="btn-ghost danger" data-act="task-delete">Delete task</button>
    </section>`;
  }

  function currentView() {
    switch (S.tab) {
      case 'calendar': return calendarView();
      case 'course': return courseView();
      case 'apps': return appsView();
      case 'courses': return coursesView();
      case 'drafts': return draftsView();
      case 'daily': return dailyView();
      case 'missed': return missedView();
      case 'task': return taskView();
      case 'profile': return isDesk() ? statsView() : profileView();
      case 'settings': return settingsView();
      case 'achievements': return achievementsView();
      case 'history': return historyView();
      case 'review': return reviewView();
      default: return tasksView();
    }
  }

  let lastPushedTab = null;
  let noPush = false;
  let sheetPushed = false;
  let skipPop = false;   // the sheet step is being removed on purpose

  /* ── one history for both backs ──────────────────────────
     Every screen change pushes an entry that remembers where it is and how far
     down the page it was. The on-screen Back and the phone's back both walk the
     same stack, so they always land in the same place. The first entry has
     depth 0 with a copy of itself above it, so back on the first screen has
     nowhere to go and the app never closes under him. */
  function navDepth() {
    return (history.state && typeof history.state.depth === 'number') ? history.state.depth : 0;
  }
  function saveScroll() {
    try { history.replaceState(Object.assign({}, history.state || {}, { scroll: Math.round(window.scrollY || 0) }), ''); } catch (e) {}
  }
  function pushRoute(route, h, extra) {
    saveScroll();
    const state = Object.assign({ flow: route, depth: navDepth() + 1, scroll: 0 }, extra || {});
    try { history.pushState(state, '', h || ('#/' + route)); } catch (e) {}
  }
  /* one step back: overlays first, then up the stack, then home. Returns false
     only when there is nothing left, which is the wrapper's cue to finish. */
  function backConsume() {
    if (S.sheet) { closeSheet(); return true; }
    if (S.viewer) { S.viewer = null; renderViewer(); return true; }
    if (freezeOpen) { closeFreeze(); return true; }
    if (notifOpen) { closeNotif(); return true; }
    if (S.prep) { S.prep = null; render(); return true; }
    if (S.noteMenu) { S.noteMenu = false; render(); return true; }
    if (S.openMenu) { S.openMenu = null; render(); return true; }
    if (S.focusOpen) { closeFocus(); return true; }
    return false;
  }
  window.flowBack = function () {
    if (backConsume()) return true;
    if (S.tab !== 'tasks' || S.date !== TODAY) {
      if (goBack()) return true;
      S.tab = 'tasks'; S.date = TODAY; S.openMenu = null; S.openSubs = null;
      render(); pageTop(true);
      return true;
    }
    return false;
  };

  /* Android hardware back: walk the app stack first, exit only from home */
  (function () {
    const app = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App;
    if (!app || !app.addListener) return;
    app.addListener('backButton', () => {
      if (!window.flowBack()) app.exitApp();
    });
  })();


  /* notification media actions: pause / resume / stop from the shade */
  (function () {
    const fl = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.FocusLive;
    if (!fl || !fl.addListener) return;
    if (fl.consumeAction) fl.consumeAction().then(r => {
      if (!r || !r.action || !running) return;
      /* pauses completed in the shade while JS was dead: shift the open
         stretch and the end by that gap so it never counts as study */
      const gap = Math.max(0, Number(r.nativePausedMs) || 0);
      if (gap && !running.paused) {
        if (running.segStart) running.segStart += gap;
        running.endsAt += gap;
        const l = store.live;
        if (l && running.liveId && l.id === running.liveId) {
          l.pausedAccum = (Number(l.pausedAccum) || 0) + gap;
          l.paused = false; l.pausedAt = 0;
          liveWrite();
        }
      }
      if (r.action === 'pause' && !running.paused) togglePause(r.pauseStartedAt || r.pendingAt, r.pauseLeft);
      else if (r.action === 'resume' && running.paused) togglePause();
      else if (r.action === 'stop') endFocus(r.pauseStartedAt || r.pendingAt);
      else if (gap) { updateTimer(); render(); }
    }).catch(() => {});
    fl.addListener('action', e => {
      if (fl.clearAction) fl.clearAction().catch(() => {});
      if (!running) return;
      if (e.action === 'pause' && !running.paused) togglePause();
      else if (e.action === 'resume' && running.paused) togglePause();
      else if (e.action === 'stop') endFocus();
    });
  })();

  function goBack() {
    if (navDepth() > 1) { try { history.back(); return true; } catch (e) { return false; } }
    return false;
  }

  let newVer = '';        // a newer build the server has, waiting for a safe moment
  let reloadTimer = 0;    // looks for the safe moment once a newer build is known
  let scrollIntent = 0;   // bumped whenever a tap asks for the top of the page
  function pageTop(smooth) {
    scrollIntent++;
    try { window.scrollTo(smooth ? { top: 0, behavior: 'smooth' } : { top: 0 }); }
    catch (e) { try { window.scrollTo(0, 0); } catch (e2) {} }
  }
  /* Per-tab DOM cache: switching back to a tab whose markup has not
     changed re-attaches the exact nodes that were on screen (images,
     inner scroll, input state included) instead of rebuilding them
     with innerHTML, which read as the page loading again. Markup is
     regenerated every render and compared, so any data/state change
     still produces fresh DOM. */
  const viewNodeCache = new Map();
  let renderedViewKey = null;
  let renderedViewHtml = null;
  function setViewHtml(key, html) {
    const v = $('#view');
    if (renderedViewKey === key && renderedViewHtml === html && v.childNodes.length) return false;
    if (renderedViewKey && renderedViewKey !== key && v.childNodes.length) {
      viewNodeCache.set(renderedViewKey, { html: renderedViewHtml, nodes: Array.from(v.childNodes) });
    }
    const cached = viewNodeCache.get(key);
    if (cached && cached.html === html && cached.nodes.length) {
      v.replaceChildren.apply(v, cached.nodes);
    } else {
      v.innerHTML = html;
      viewNodeCache.delete(key);
    }
    renderedViewKey = key;
    renderedViewHtml = html;
    return true;
  }
  function render() { renderBody(); paintClocks(); }
  function renderBody() {
    settleFreezes();
    paintLive();
    const prevTab = lastPushedTab;
    const tabChanged = S.tab !== lastPushedTab;
    const keepY = Math.round(window.scrollY || window.pageYOffset || 0);
    const intent = scrollIntent;
    /* leaving a tab parks its scroll (window + inner scrollers) under its
       name; coming back lands exactly there. Screen state already lives in
       S (filters, date, open subtasks), so nothing else is reset here. */
    if (tabChanged && prevTab) {
      const inner = {};
      $$('#view .pills-scroll, #view [data-scroll-key]').forEach((el, i) => {
        inner[el.dataset.scrollKey || el.id || ('s' + i)] = { x: el.scrollLeft, y: el.scrollTop };
      });
      tabMemory.save(prevTab, keepY, inner);
    }
    const targetY = tabChanged && prevTab ? tabMemory.get(S.tab).y : keepY;
    lastPushedTab = S.tab;
    document.body.dataset.tab = S.tab;
    if (REAL_TABS.includes(S.tab)) S.lastTab = S.tab;
    countUp($('#streakN'), streak());
    const sdk = $('#streakDeskN');
    if (sdk) countUp(sdk, streak());
    $('#freezeN').textContent = freezes();
    // top bar: Home keeps freezes + bell; every other screen is streak + profile
    const isHome = S.tab === 'tasks';
    const pb = $('#profileBtn');
    if (pb) pb.style.display = (isHome || S.tab === 'profile' || S.tab === 'settings') ? 'none' : '';
    const nb = $('#notifBtn');
    if (nb) nb.style.display = isHome ? '' : 'none';
    const fz = document.querySelector('.topbar-r .chip.counter:not(.warm)');
    if (fz) fz.style.display = isHome ? '' : 'none';
    const warm = document.querySelector('.topbar-r .chip.counter.warm');
    if (warm) warm.style.display = isHome ? '' : 'none';
    document.body.classList.toggle('pv-home', isHome);
    if (restoreNeeded()) {
      const warmChip = document.querySelector('.topbar-r .chip.counter.warm');
      if (fz) fz.style.display = 'none';
      if (warmChip) warmChip.style.display = 'none';
      if (nb) nb.style.display = 'none';
    }
    updateNotifDot();
    if (notifOpen) renderNotif();
    const wkBefore = document.getElementById('weekStrip');
    const onBefore = wkBefore ? wkBefore.querySelector('.day.on') : null;
    wkPillX = onBefore ? Math.round(onBefore.getBoundingClientRect().left) : null;
    wkPrevAnchor = wkAnchor;
    if (wkBefore) wkScroll = wkBefore.scrollLeft;
    /* stable swap: unchanged tabs re-attach their cached DOM, and the
       content only whispers (soft crossfade, few px) on a real switch */
    const viewChanged = setViewHtml(S.tab, currentView());
    if (tabChanged && viewChanged) softNavContent(prevTab, S.tab);
    if (tabChanged && prevTab && viewChanged) {
      const savedInner = tabMemory.get(S.tab).inner || {};
      $$('#view .pills-scroll, #view [data-scroll-key]').forEach((el, i) => {
        const sv = savedInner[el.dataset.scrollKey || el.id || ('s' + i)];
        if (sv) { el.scrollLeft = sv.x || 0; el.scrollTop = sv.y || 0; }
      });
    }
    if ((targetY > 0 || (tabChanged && prevTab)) && intent === scrollIntent) {
      const back = () => { if (intent === scrollIntent && Math.round(window.scrollY || 0) !== targetY) window.scrollTo(0, targetY); };
      back();
      requestAnimationFrame(back);
      setTimeout(back, 80);
    }
    if (restoreNeeded() && S.tab !== 'settings') {
      /* an empty store does not get a day around it: nothing here takes typing
         until he either brings the copy back or asks for an empty one */
      setViewHtml(S.tab + ':restore', `<section class="block"><div class="restore-card empty-store">
        <b>Nothing on this device</b>
        <p>Your tasks, sessions and notes are on the phone that has them. This one has none, so it will not keep anything typed here.</p>
        <button type="button" class="btn-main" data-act="restore">Restore a backup</button>
        <button type="button" class="btn-ghost empty-fresh" data-act="start-fresh">Start fresh on this device</button>
        <span class="empty-note">Only if this is a new phone and the old copy is gone.</span>
      </div></section>`);
    }
    if (S.tab === 'tasks') {
      try { const bp = bubblePlugin(); if (bp && bp.setPlan) { const pl = pvPlan();
        const mood = duckMoodFor({ studied: studiedMin(), goal: goal(), running: !!(running || store.live),
          healthKind: healthDay() ? healthDay().kind : '', sleepMin: healthState && healthState.sleepMin });
        /* floating duck reactions: goal = happy, session = sitting waiting,
           low sleep / late = sleepy, a plan waiting = curious tilt, else idle */
        const reaction = mood === 'goal' ? 'happy' : mood === 'focused' && (running || store.live) ? 'sitting'
          : (mood === 'sleepy' || mood === 'tired') ? 'sleepy'
          : pl.now.taskId ? 'curious' : 'idle';
        const ctx = {
          theme: prefs.pvTheme || 'night',
          now: pl.now.title, nowTaskId: pl.now.taskId || '', mins: pl.now.mins,
          next: pl.next, night: pl.night, why: pl.why,
          studied: studiedMin(), goal: goal(),
          tasks: tasksOn(TODAY).filter(t => t && !t.proj).slice(0, 6)
            .map(t => ({ id: String(t.id), title: tTitle(t), done: !!t.done })),
          follows: followDueApps(apps()).slice(0, 3)
            .map(a => ({ id: String(a.id), title: a.title || a.company || 'Follow up' })),
          weak: (() => { const d = dueNotes()[0]; return d ? { id: String(d.id),
            title: d.title || '', body: d.body || d.sub || '', due: dueNotes().length } : null; })()
        };
        bp.setPlan({ title: pl.now.title, mins: pl.now.mins, reaction,
          theme: ctx.theme, context: JSON.stringify(ctx) }); } } catch (e) {}
    }
    if (S.tab === 'apps') syncTracker(false);
    if (S.tab === 'tasks' && !isDesk()) {
      const g = goal();
      /* the ring is the day against the goal, running or not: a block that is
         running adds its unwritten stretch, so the arc climbs instead of waiting
         for the session to be collected */
      const dayMin = S.date === TODAY ? studiedMin() : minutesOn(S.date);
      paintRing(g > 0 ? Math.min(1, dayMin / g) : 0);
      const wk = $('#weekStrip');
      if (wk) {
        const cells = wk.querySelectorAll('.day');
        const cell = (cells[1] && cells[0]) ? Math.round(cells[1].getBoundingClientRect().left - cells[0].getBoundingClientRect().left) : 46;
        const on = wk.querySelector('.day.on');
        if (wkPillX == null || !on) {
          centerWeek();
        } else if (wkAnchor !== wkPrevAnchor) {
          /* the window slid a week: put the day row back on the same pixels */
          wk.scrollLeft = Math.max(0, Math.round(on.getBoundingClientRect().left - wkPillX));
        } else {
          /* the same window: the row does not move, only the pill does */
          wk.scrollLeft = wkScroll;
        }
        /* and when the day he picked sits against an edge, the row follows by
           one cell so the next day is still reachable */
        if (on && wkSel !== S.date) {
          const sr = wk.getBoundingClientRect(), or = on.getBoundingClientRect();
          if (or.left - sr.left < cell) wk.scrollLeft = Math.max(0, wk.scrollLeft - cell);
          else if (sr.right - or.right < cell) wk.scrollLeft = wk.scrollLeft + cell;
        }
        syncWeekHead();
        wkScroll = wk.scrollLeft;
        wkSel = S.date;
      }
      wireWeekSwipe();
    }
    const tabFor = S.tab === 'calendar' ? 'tasks' : (S.tab === 'course' ? 'courses' : (S.tab === 'task' ? 'tasks' : S.tab));
    $$('.tab').forEach(b => {
      const on = b.dataset.tab === tabFor;
      b.classList.toggle('on', on);
      if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
    moveTabPill(tabChanged && !!prevTab);
    try {
      const h = '#/' + S.tab;
      if (tabChanged && !noPush) pushRoute(S.tab, h);
      else history.replaceState(Object.assign({}, history.state || {}, { flow: S.tab }), '', h);
    } catch (e) {}
    if (newVer) reloadForUpdate();
    syncTaskMenu();
    syncSystemBars();
  }

  /* ── view events ───────────────────────────────────────── */
  $('#view').addEventListener('click', e => {
    const navEl = e.target.closest('[data-nav]');
    if (navEl) {
      const nav = navEl.dataset.nav;
      S.openMenu = null;
      S.openSubs = null;
      if (nav === 'back') {
        // the same single step the phone's back takes
        if (!goBack()) { render(); pageTop(true); }
        return;
      }
      S.tab = nav;
      navRender();
      if (!REAL_TABS.includes(nav)) pageTop(false);
      return;
    }

    const setEl = e.target.closest('[data-set]');
    if (setEl) {
      if (setEl.dataset.set === 'name') saveName();
      else if (setEl.dataset.set === 'theme') toggleTheme();
      return;
    }

    const copyAboutEl = e.target.closest('[data-copy-about]');
    if (copyAboutEl) {
      const val = (prefs.about || {})[copyAboutEl.dataset.copyAbout];
      if (val) copyText(String(val));
      return;
    }

    const hmDayEl = e.target.closest('[data-hm-day]');
    if (hmDayEl) {
      S.profileDay = S.profileDay === hmDayEl.dataset.hmDay ? '' : hmDayEl.dataset.hmDay;
      render();
      return;
    }

    const profileAppEl = e.target.closest('[data-profile-app]');
    if (profileAppEl) {
      S.appFilter = profileAppEl.dataset.profileApp;
      S.appTrack = '';
      S.tab = 'apps';
      S.openMenu = null;
      render();
      pageTop(true);
      return;
    }

    const editEl = e.target.closest('[data-edit]');
    if (editEl) { editField(editEl.dataset.edit); return; }

    const iconEl = e.target.closest('[data-icon]');
    if (iconEl) {
      const b = iconBridge();
      if (!b) return;
      let ok = false;
      try { ok = b.setIcon(iconEl.dataset.icon) !== false; } catch (err) { ok = false; }
      if (ok && iconEl.parentNode) {
        iconEl.parentNode.querySelectorAll('[data-icon]').forEach(x => x.classList.toggle('on', x === iconEl));
      }
      return;
    }

    const lockedShade = e.target.closest('[data-shade-locked]');
    if (lockedShade) { toast('Unlocks at ' + lockedShade.dataset.shadeLocked + ' achievement tiers'); return; }
    const prefEl = e.target.closest('[data-pref]');
    if (prefEl) { setPref(prefEl.dataset.pref, prefEl.dataset.val); return; }

    const actBtn = e.target.closest('[data-act]');
    if (actBtn && actBtn.dataset.act) {
      const a = actBtn.dataset.act;
      if (a === 'pv-plan') { S.pvPlanOpen = !S.pvPlanOpen; render(); return; }
      if (a === 'pv-line') { S.pvLineIx = (S.pvLineIx || 0) + 1; render(); return; }
      if (a === 'pv-why') { S.pvWhy = !S.pvWhy; render(); return; }
      if (a === 'pv-reply') {
        const v = actBtn.dataset.val;
        if (v === 'done') {
          const plan = pvPlan();
          const t = plan.now.taskId ? store.tasks.find(x => String(x.id) === String(plan.now.taskId)) : null;
          if (t && !t.done) { toggleTask(t.id); }
          S.pvReply = '';
          toast('تمام، اللي بعدها');
        } else {
          S.pvReply = S.pvReply === v ? '' : v;
          if (v === 'tired') S.rescue = true;
        }
        render(); return;
      }
      if (a === 'pv-start') {
        if (S.date !== TODAY) { S.date = TODAY; S.tab = 'tasks'; render(); return; }
        if (running || store.live) { openFocus(); return; }
        const plan = pvPlan();
        startTimer(plan.now.taskId, plan.mins);
        return;
      }
      if (a === 'pv-filter-toggle') {
        const k = actBtn.dataset.kind;
        if (k === 'apps') S.appFilterOpen = !S.appFilterOpen;
        else if (k === 'drafts') S.draftFilterOpen = !S.draftFilterOpen;
        else if (k === 'jump') S.setJumpOpen = !S.setJumpOpen;
        render(); return;
      }
      if (a === 'pv-filter-clear') {
        const k = actBtn.dataset.kind;
        if (k === 'apps') { S.appFilter = 'all'; S.appTrack = ''; S.appMethod = ''; }
        if (k === 'drafts') { S.draftCat = 'all'; S.draftSort = 'pinned'; }
        render(); return;
      }
      if (a === 'pv-jump') {
        S.setJumpOpen = false; render();
        const el = document.getElementById('setg-' + actBtn.dataset.val);
        if (el) setTimeout(() => el.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
        return;
      }
      if (a === 'pv-course-add-toggle') { S.courseAddOpen = !S.courseAddOpen; render(); return; }
      if (a === 'pv-course-add') { pvAddCourse(); return; }
      if (a === 'pv-draft-cat-new') { pvNewDraftCat(); return; }
      if (a === 'pv-draft-daily') { pvDraftToDaily(actBtn.dataset.id); return; }
      if (a === 'pv-app-follow') { pvAppFollow(actBtn.dataset.id); return; }
      if (a === 'pv-app-copy') { pvAppCopy(actBtn.dataset.id); return; }
      if (a === 'pv-app-done-follow') { pvAppFollowDone(actBtn.dataset.id); return; }
      if (a === 'pv-daily-close') { pvDailyClose(); return; }
      if (a === 'pv-session-del') {
        const id = actBtn.dataset.id;
        const ix = (store.sessions || []).findIndex(x => String(x.id || '') === String(id));
        if (ix < 0) return;
        const gone = store.sessions.splice(ix, 1)[0];
        save(); render();
        toastUndo('Session deleted', () => { store.sessions.splice(Math.min(ix, store.sessions.length), 0, gone); save(); render(); });
        return;
      }
      if (a === 'pv-follow-save' || a === 'pv-follow-copy') {
        const app = apps().find(x => String(x.id) === String(actBtn.dataset.id));
        const ta = document.getElementById('followDraft');
        if (app && ta) { app.followDraft = ta.value; app.u = Date.now(); save(); }
        if (a === 'pv-follow-copy' && ta) copyText(ta.value);
        else toast('الدرافت اتحفظ');
        if (a === 'pv-follow-save') { closeSheet(); render(); }
        return;
      }
      if (a === 'pv-rescue') { S.rescue = !S.rescue; S.pvReply = S.rescue ? 'tired' : ''; S.tab = 'tasks'; render(); pageTop(true); return; }
      if (a === 'log-session') { openSheet('log'); return; }
      if (a === 'quick-capture') { openSheet('capture', { dest: 'task', text: '', photo: '' }); return; }
      if (a === 'watch-controls') { sendWatchControls(); return; }
      if (a === 'time-pick') { openTimePick(actBtn.dataset.target); return; }
      if (a === 'share-week') { shareWeek(); return; }
      if (a === 'share-profile') { shareProfileCard(); return; }
      if (a === 'share-today') { shareTodayCard(); return; }
      if (a === 'push') { askPush(); return; }
      if (a === 'test-notif') {
        const ln = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.LocalNotifications;
        if (!ln) { toast('Native bridge not available yet'); return; }
        ln.requestPermissions()
          .then(() => Promise.all([ensureHeadsUpChannel(ln), ensureNotifActions(ln)]))
          .then(() => ln.schedule({ notifications: [{
          id: 7300, title: '🔔 تذكير تجريبي', body: 'إشعارات التذكير شغالة تمام', channelId: HEADS_UP_CHANNEL,
          schedule: { at: new Date(Date.now() + 3000), allowWhileIdle: true },
          actionTypeId: 'wia-start', extra: { open: '#/focus', kind: 'test' }
        }]})).then(() => toast('Test reminder in 3 seconds'))
          .catch(err => toast('Error: ' + (err && err.message || err)));
        return;
      }
      if (a === 'connect-health') { connectHealth(); return; }
      if (a === 'backup-now') { backupNow(true); return; }
      if (a === 'restore-auto') { restoreAutoBackup(); return; }
      if (a === 'restore') { restoreBackup(); return; }
      if (a === 'start-fresh') { startFreshAsk(); return; }
      if (a === 'reset') {
        askConfirm({
          title: 'Replace everything?',
          body: "Where I'm At clears its own copy on this device and copies it again from your live app. Anything you changed in Where I'm At that the live app does not have will be gone. Nothing is deleted from your other app.",
          ok: 'Replace everything', cancel: 'Keep it', run: resetFlow
        });
        return;
      }
      if (a === 'sync-make') { syncMakeLink(); return; }
      if (a === 'sync-paste') {
        S.syncPaste = !S.syncPaste;
        render();
        if (S.syncPaste) {
          const f = $('#syncLinkIn');
          if (f) {
            try { f.scrollIntoView({ block: 'center' }); } catch (e) {}
            try { f.focus({ preventScroll: true }); } catch (e) { try { f.focus(); } catch (e2) {} }
            setTimeout(() => { try { f.scrollIntoView({ block: 'center' }); } catch (e) {} }, 340);
          }
        }
        return;
      }
      if (a === 'sync-connect') { const f = $('#syncLinkIn'); syncConnect(f ? f.value : ''); return; }
      if (a === 'sync-now') {
        if (!syncLinked()) { toast('Not linked yet'); return; }
        if (syncBusy) { toast('Already syncing'); return; }
        syncNow();
        toast('Checking');
        return;
      }
      if (a === 'pair-start') { pairStart(); return; }
      if (a === 'pair-cancel') { const p = pairState(); p.waiting = false; p.code = ''; p.err = ''; render(); return; }
      if (a === 'pair-revoke') {
        askConfirm({
          title: 'Unpair this device?',
          body: 'Instinct stops being able to read or change your plan here. You can pair again whenever you want.',
          ok: 'Unpair', cancel: 'Keep it', run: pairRevoke
        });
        return;
      }
      if (a === 'sync-undo') {
        askConfirm({
          title: 'Go back to before the last sync?',
          body: 'This device goes back to the copy Where I\'m At kept before its first sync. Anything you added or changed here since then will be gone. Your other device is not touched.',
          ok: 'Go back', cancel: 'Keep it', run: presyncRestore
        });
        return;
      }
      if (a === 'sync-undo-notes') { presyncRestoreNotes(); return; }
      if (a === 'copy-version') {
        const line = versionLine();
        if (legacyCopy(line)) toast('Version line copied');
        else toast('Select and copy: ' + line);
        return;
      }
      if (a === 'reload') { try { location.reload(); } catch (e) {} return; }
      if (a === 'copy-err-log') {
        const elog = errLogText();
        if (elog && legacyCopy(elog)) toast('Page errors copied');
        else if (elog) toast('Select and copy: ' + elog.slice(0, 90));
        else toast('No page errors on this build');
        return;
      }
      if (a === 'copy-notif-log') {
        const log = notifLogText();
        if (log && legacyCopy(log)) toast('Notification log copied');
        else if (log) toast('Select and copy: ' + log.slice(0, 90));
        else toast('No notification log on this build');
        return;
      }
      if (a === 'sync-copy') {
        const box = $('#syncLinkBox');
        if (box) { try { box.select(); document.execCommand('copy'); toast('Link copied'); } catch (e) { toast('Select and copy the link'); } }
        return;
      }
    }

    if (e.target.closest('[data-weekly-toggle]')) { S.weeklyOpen = true; render(); return; }
    if (e.target.closest('[data-weekly-save]')) { saveWeeklyReview(); return; }
    if (e.target.closest('[data-weekly-task]')) { weeklyPriorityToTask(); return; }

    const pmEl = e.target.closest('[data-pm]');
    if (pmEl) { S.pm = pmEl.dataset.pm; render(); return; }

    const perEl = e.target.closest('[data-period]');
    if (perEl) { S.statsPeriod = perEl.dataset.period; render(); return; }

    const cfgEl = e.target.closest('[data-cfg]');
    if (cfgEl) {
      const key = cfgEl.dataset.cfg;
      const val = cfgEl.dataset.val;
      store.settings = store.settings || {};
      store.settings[key] = /^\d+$/.test(val) ? Number(val) : val;
      if (key === 'dayStartHour') { const wasToday = TODAY; recomputeToday(); if (S.date === wasToday) S.date = TODAY; }
      save(); render(); toast('Saved');
      return;
    }

    const oldSyncEl = e.target.closest('[data-act="old-sync"]');
    if (oldSyncEl) { syncOldApp(true); return; }

    const dataEl = e.target.closest('[data-act="export"], [data-act="reset"]');
    if (dataEl) {
      if (dataEl.dataset.act === 'export') { exportStore(); return; }
      askConfirm({
        title: 'Replace everything?',
        body: "Where I'm At clears its own copy on this device and copies it again from your live app. Anything you changed in Where I'm At that the live app does not have will be gone. Nothing is deleted from your other app.",
        ok: 'Replace everything', cancel: 'Keep it', run: resetFlow
      });
      return;
    }

    const goalEl = e.target.closest('[data-goal]');
    if (goalEl) {
      setGoal(Number(goalEl.dataset.goal));
      return;
    }

    const calBtn = e.target.closest('[data-cal]');
    if (calBtn) {
      const act = calBtn.dataset.cal;
      if (act === 'open') {
        S.calMonth = S.date.slice(0, 7);
        S.tab = 'calendar';
        S.openMenu = null;
        render();
        pageTop(true);
        return;
      }
      const base = calMonthDate();
      if (act === 'prev') base.setMonth(base.getMonth() - 1);
      else if (act === 'next') base.setMonth(base.getMonth() + 1);
      else if (act === 'today') { const n = new Date(); base.setFullYear(n.getFullYear(), n.getMonth(), 1); }
      S.calMonth = base.getFullYear() + '-' + String(base.getMonth() + 1).padStart(2, '0');
      render();
      return;
    }

    const calDay = e.target.closest('[data-cal-day]');
    if (calDay) {
      S.date = calDay.dataset.calDay;
      S.calMonth = S.date.slice(0, 7);
      render();
      return;
    }

    const day = e.target.closest('.day');
    if (day && S.moveTask) {
      const t = (store.tasks || []).find(x => x.id === S.moveTask);
      const prevDate = t ? t.date : '', prevCarried = t ? t.carried : undefined, prevView = S.date;
      if (t) {
        t.date = day.dataset.date;
        t.u = Date.now();
        save();
      }
      S.moveTask = null;
      S.date = day.dataset.date;
      S.openMenu = null;
      render();
      if (t) toastUndo('Moved to ' + shortDate(t.date), () => {
        const cur = (store.tasks || []).find(x => x.id === t.id);
        if (cur) { cur.date = prevDate; if (prevCarried === undefined) delete cur.carried; else cur.carried = prevCarried; cur.u = Date.now(); }
        S.date = prevView;
        save(); render(); toast('Move undone');
      });
      return;
    }
    if (day) {
      S.date = day.dataset.date;
      S.openMenu = null;
      S.openSubs = null;
      render();
      pageTop(false);
      return;
    }

    const shAct = e.target.closest('#sheetBody [data-act]');
    if (shAct) {
      const sa = shAct.dataset.act;
      if (sa === 'share-mode') { S.sheet.mode2 = shAct.dataset.mode === 'rings' ? 'rings' : 'duck'; renderSheet(); return; }
      if (sa === 'share-image') { shareImage(); return; }
      if (sa === 'restore-paste') { applyRestoreText(($('#pasteBackup') || {}).value || ''); return; }
      if (sa === 'restore-file') { const f = $('#restoreFile'); if (f) f.click(); return; }
    }

    const subAct = e.target.closest('.task [data-act], .missed-block [data-act], .mv-actions [data-act], .mv-card [data-act], .hero [data-act]');
    if (subAct) {
      const act = subAct.dataset.act;
      if (act === 'goal-edit') { openSheet('goal'); return; }
      if (act === 'duck-room') { openSheet('duckroom'); return; }
      if (act === 'subs') {
        const id = subAct.closest('.task').dataset.id;
        S.openSubs = S.openSubs === id ? null : id;
        S.openMenu = null;
        render();
        if (S.openSubs) requestAnimationFrame(() => {
          const t = store.tasks.find(x => x.id === S.openSubs);
          const input = $('#view .sub-input');
          if (input && (!t || !(t.subs || []).length)) input.focus({ preventScroll: true });
        });
        return;
      }
      if (act === 'share-mode') {
        S.sheet.mode2 = subAct.dataset.mode === 'rings' ? 'rings' : 'duck';
        renderSheet();
        return;
      }
      if (act === 'share-image') { shareImage(); return; }
      if (act === 'move') {
        const id = subAct.closest('.task').dataset.id;
        S.moveTask = id;
        S.openMenu = null;
        render();
        toast('Tap a day below to move it');
        return;
      }
      if (act === 'open-tasks') { openSheet('opentasks'); return; }
      if (act === 'freezes') { openSheet('freezes'); return; }
      if (act === 'missed-toggle') { S.missedOpen = !S.missedOpen; render(); return; }
      if (act === 'missed-open') { S.tab = 'missed'; render(); pageTop(false); return; }
      if (act === 'missed-back') { S.tab = 'tasks'; render(); return; }
      if (act === 'freeze-day') {
        const ds = subAct.dataset.date;
        if (spendFreeze(ds, false)) { save(); render(); toast('Freeze used on ' + shortDate(ds) + ' · streak kept'); }
        else toast('That day cannot take a freeze');
        return;
      }
      if (act === 'bring') {
        const t = (store.tasks || []).find(x => x.id === subAct.dataset.id);
        if (t) {
          const prevDate = t.date, prevCarried = t.carried;
          t.date = TODAY; t.carried = true; t.u = Date.now(); save(); render();
          toastUndo('Brought to today', () => {
            const cur = (store.tasks || []).find(x => x.id === t.id);
            if (cur) { cur.date = prevDate; if (prevCarried === undefined) delete cur.carried; else cur.carried = prevCarried; cur.u = Date.now(); }
            save(); render(); toast('Move undone');
          });
        }
        return;
      }
      if (act === 'plan') { openSheet('plan'); return; }
      if (act === 'plan-undo') {
        ((store.lastPlan || S.lastPlan) || []).forEach(x => { const t = (store.tasks || []).find(y => y.id === x.id); if (t) t.date = x.from; });
        store.lastPlan = []; S.lastPlan = null; save(); render(); toast('Plan undone');
        return;
      }
      if (act === 'plan-apply') { applyPlan(); return; }
      if (act === 'sub-cancel') { S.openSubs = null; render(); return; }
      if (act === 'sub-toggle' || act === 'sub-del' || act === 'sub-add') {
        const task = subAct.closest('.task');
        const id = (task && task.dataset.id) || S.taskId;
        const row = subAct.closest('.sub-row');
        if (act === 'sub-toggle' && row) toggleSub(id, row.dataset.sub);
        else if (act === 'sub-del' && row) deleteSub(id, row.dataset.sub);
        else if (act === 'sub-add') addSubtask(id);
        return;
      }
    }

    const menuItem = e.target.closest('.tmenu button');
    if (menuItem) {
      const li = menuItem.closest('.task');
      const id = li && li.dataset.id;
      if (menuItem.dataset.act === 'delete') { S.openMenu = null; render(); askDelete('task', () => deleteTask(id), true); return; }
      if (menuItem.dataset.act === 'rowstart') {
        S.openMenu = null;
        S.openSubs = null;
        if (running) { openFocus(); render(); }
        else startTimer(id);
      }
      return;
    }

    const trk = e.target.closest('[data-track]');
    if (trk) { S.appTrack = (S.appTrack === trk.dataset.track ? '' : trk.dataset.track); render(); return; }
    if (e.target.closest('[data-track-clear]')) { S.appTrack = ''; S.appFilter = 'all'; render(); return; }
    const filter = e.target.closest('[data-filter]');
    if (filter) { S.appFilter = filter.dataset.filter; render(); return; }
    const appType = e.target.closest('[data-apptype]');
    if (appType) { S.appTrack = appType.dataset.apptype; render(); return; }
    const appMethod = e.target.closest('[data-appmethod]');
    if (appMethod) { S.appMethod = appMethod.dataset.appmethod; render(); return; }
    const beforeEl = e.target.closest('[data-before]');
    if (beforeEl) {
      store.settings = store.settings || {};
      const b = store.settings.beforeApply || (store.settings.beforeApply = {});
      b[beforeEl.dataset.before] = !b[beforeEl.dataset.before];
      save(); render(); return;
    }
    const draftSort = e.target.closest('[data-draftsort]');
    if (draftSort) { S.draftSort = draftSort.dataset.draftsort; render(); return; }
    const dailyState = e.target.closest('[data-dailystate]');
    if (dailyState) { S.dailyState = dailyState.dataset.dailystate; render(); return; }

    const nf = e.target.closest('[data-notefilter]');
    if (nf) { S.noteFilter = nf.dataset.notefilter; render(); return; }
    const ctype = e.target.closest('[data-ctype]');
    if (ctype) { S.courseFilter = ctype.dataset.ctype; render(); return; }

    const capDest = e.target.closest('[data-cap-dest]');
    if (capDest) { if (S.sheet) { S.sheet.dest = capDest.dataset.capDest; S.sheet.text = ($('#captureText') || {}).value || S.sheet.text || ''; } renderSheet(); return; }
    const shareDest = e.target.closest('[data-share-dest]');
    if (shareDest && S.sheet && S.sheet.kind === 'sharein') {
      readShareInSheet();
      S.sheet.dest = shareDest.dataset.shareDest;
      S.sheet.reason = 'You chose where this goes';
      renderSheet(); return;
    }
    const tp = e.target.closest('[data-tp]');
    if (tp && S.sheet && S.sheet.kind === 'timepick') {
      const [part, val] = tp.dataset.tp.split(':');
      if (part === 'h') S.sheet.hour = Number(val); else S.sheet.minute = Number(val);
      renderSheet(); return;
    }
    const cat = e.target.closest('[data-cat]');
    if (cat) { S.draftCat = cat.dataset.cat; render(); return; }

    const sGo = e.target.closest('[data-search-go]');
    if (sGo) {
      const [kind, id] = sGo.dataset.searchGo.split(/:(.+)/).filter(Boolean);
      S.searchOpen = false; S.searchQ = '';
      if (kind === 'task') { const t = (store.tasks || []).find(x => x.id === id); if (t && t.date) S.date = t.date; S.tab = 'tasks'; render(); openTask(id); }
      else if (kind === 'course') { S.courseId = id; S.tab = 'course'; render(); pageTop(true); }
      else if (kind === 'draft') { S.tab = 'drafts'; render(); openViewer('draft', id); }
      return;
    }

    const prepBtn = e.target.closest('[data-prep]');
    if (prepBtn) { startPrep(prepBtn.dataset.prep); return; }
    if (e.target.closest('[data-prep-exit]')) { S.prep = null; render(); return; }
    if (e.target.closest('[data-prep-again]')) { if (S.prep) startPrep(S.prep.appId); return; }
    if (e.target.closest('[data-prep-reveal]')) { if (S.prep) { S.prep.revealed = true; render(); } return; }
    const prepGrade = e.target.closest('[data-prep-grade]');
    if (prepGrade && S.prep) {
      const card = S.prep.queue[S.prep.i];
      if (card && card.kind === 'daily') gradeNote(card.id, prepGrade.dataset.prepGrade === 'remembered');
      S.prep.i += 1;
      S.prep.revealed = false;
      if (S.prep.i >= S.prep.queue.length) S.prep.done = true;
      render();
      return;
    }

    const appRow = e.target.closest('[data-app]');
    if (appRow) { openSheet('appView', { id: appRow.dataset.app }); return; }


    const trackToggle = e.target.closest('[data-track-toggle]');
    if (trackToggle) { toggleDailyTrack(trackToggle.dataset.trackToggle); return; }

    const cFetch = e.target.closest('[data-course-fetch]');
    if (cFetch) { loadPlaylist(cFetch.dataset.courseFetch); return; }

    const compBtn = e.target.closest('[data-companion]');
    if (compBtn) {
      const open = S.companion && S.companion.itemId === compBtn.dataset.companion;
      S.companion = open ? null : { courseId: S.courseId, itemId: compBtn.dataset.companion };
      render(); return;
    }
    if (e.target.closest('[data-companion-close]')) { S.companion = null; render(); return; }
    if (e.target.closest('[data-companion-save]')) { companionSave(false); return; }
    if (e.target.closest('[data-companion-note]')) { companionSave(true); return; }
    const compDel = e.target.closest('[data-companion-del]');
    if (compDel) {
      const c = courses().find(x => x.id === S.courseId);
      const i = c && companionItem(c);
      if (c && i && Array.isArray(i.notes)) { i.notes = i.notes.filter(n => String(n.id) !== String(compDel.dataset.companionDel)); c.u = Date.now(); save(); render(); }
      return;
    }

    const cItem = e.target.closest('[data-course-item]');
    if (cItem) {
      if (cItem.dataset.itemTask) { addItemToToday(cItem.dataset.course, cItem.dataset.courseItem); return; }
      toggleCourseItem(cItem.dataset.course, cItem.dataset.courseItem); return;
    }

    const cAdd = e.target.closest('[data-course-add]');
    if (cAdd) { addCourseItem(cAdd.dataset.courseAdd); return; }

    const cEdit = e.target.closest('[data-course-edit]');
    if (cEdit) { openSheet('course', { mode: 'edit', id: cEdit.dataset.courseEdit }); return; }

    const courseRow = e.target.closest('[data-course]');
    if (courseRow && !e.target.closest('[data-course-item]')) {
      const id = courseRow.dataset.course;
      S.courseId = id;
      S.tab = 'course';
      S.openMenu = null;
      render();
      pageTop(true);
      const c = courses().find(x => x.id === id);
      if (c && playlistId(c) && !((c.items || []).length)) loadPlaylist(id);
      return;
    }
    if (courseRow) { openSheet('course', { mode: 'edit', id: courseRow.dataset.course }); return; }

    if (e.target.closest('[data-draft-clear]')) { S.draftQ = ''; render(); const i = $('#draftSearch'); if (i) i.focus(); return; }
    if (e.target.closest('[data-draft-archive]')) { S.draftArchived = !S.draftArchived; render(); return; }
    const draftCard = e.target.closest('[data-draft]');
    if (draftCard) { openViewer('draft', draftCard.dataset.draft); return; }

    if (e.target.closest('[data-daily-clear]')) { S.dailyQ = ''; render(); const i = $('#dailySearch'); if (i) i.focus(); return; }
    if (e.target.closest('[data-quiz-start]')) {
      const queue = dueNotes().map(x => String(x.id));
      if (queue.length) { S.quiz = { queue, i: 0, revealed: false }; render(); pageTop(true); }
      return;
    }
    if (e.target.closest('[data-quiz-exit]')) { S.quiz = null; render(); return; }
    if (e.target.closest('[data-quiz-reveal]')) { if (S.quiz) { S.quiz.revealed = true; render(); } return; }
    const qGrade = e.target.closest('[data-quiz-grade]');
    if (qGrade && S.quiz) {
      const sr = gradeNote(S.quiz.queue[S.quiz.i], qGrade.dataset.quizGrade === 'remembered');
      S.quiz.i += 1;
      S.quiz.revealed = false;
      if (S.quiz.i >= S.quiz.queue.length) {
        S.quiz = null;
        render();
        toast('Review done. Nothing due now.');
      } else {
        render();
        if (sr) toast('Next review ' + shortDate(sr.due));
      }
      return;
    }

    const dailyRow = e.target.closest('[data-daily]');
    if (dailyRow) { openViewer('daily', dailyRow.dataset.daily); return; }

    const tplBtn = e.target.closest('[data-day-template]');
    if (tplBtn) { applyDayTemplate(tplBtn.dataset.dayTemplate); return; }
    if (e.target.closest('[data-tmr-toggle]')) { S.tmrOpen = !S.tmrOpen; render(); return; }
    if (e.target.closest('[data-tpl-toggle]')) { S.tplOpen = !S.tplOpen; render(); return; }
    if (e.target.closest('[data-tomorrow-open]')) {
      S.date = tomorrowStr(); S.openMenu = null; S.openSubs = null;
      render(); pageTop(false); return;
    }

    const add = e.target.closest('[data-add]');
    if (add) {
      const kind = add.dataset.add;
      if (kind === 'task') { openSheet('task'); return; }
      if (kind === 'app') { openSheet('app', { mode: 'add', status: 'Submitted' }); return; }
      if (kind === 'course') { openSheet('course', { mode: 'add', type: 'video' }); return; }
      if (kind === 'draft') { openSheet('draft', { mode: 'add', cat: pvAllDraftCats().includes(S.draftCat) ? S.draftCat : 'Later' }); return; }
      if (kind === 'daily') { openSheet('daily', { mode: 'add' }); return; }
    }

    const actEl = e.target.closest('[data-act]');
    if (actEl) {
      const act = actEl.dataset.act;
      if (act === 'toggle') { const row = actEl.closest('.task'); toggleTask((row && row.dataset.id) || S.taskId); return; }
      if (act === 'menu') {
        const id = actEl.closest('.task').dataset.id;
        S.openMenu = S.openMenu === id ? null : id;
        S.openSubs = null;
        render();
        return;
      }
      if (act === 'global-search') { S.searchOpen = true; render(); const i = $('#globalSearch'); if (i) i.focus(); return; }
      if (act === 'search-close') { S.searchOpen = false; S.searchQ = ''; render(); return; }
      if (act === 'start-picker') { S.startPicker = !S.startPicker; render(); return; }
      if (act === 'energy-start') { startEnergy(); return; }
      if (act === 'usage-access') { requestUsageAccess(); return; }
      if (act === 'bubble-toggle') { toggleBubble(); return; }
      if (act === 'start-task') {
        S.startPicker = false;
        if (running || store.live) openFocus(); else startTimer(actEl.dataset.id || null);
        return;
      }
      if (act === 'done-toggle') { S.doneOpen = !S.doneOpen; render(); return; }
      if (act === 'start') {
        if (S.date !== TODAY) { S.date = TODAY; S.tab = 'tasks'; render(); return; }
        if (running || store.live) openFocus(); else startTimer(null);
        return;
      }
      if (act === 'td-step') { toggleSub(S.taskId, actEl.dataset.sub); return; }
      if (act === 'task-notes') { S.taskNotesOpen = !S.taskNotesOpen; render(); return; }
      if (act === 'task-edit') { openTaskEdit(S.taskId); return; }
      if (act === 'task-delete') {
        const gone = S.taskId;
        askDelete('task', () => { deleteTask(gone); S.taskId = null; S.tab = 'tasks'; render(); }, true);
        return;
      }
      if (act === 'open-course') { S.tab = 'course'; S.courseId = actEl.dataset.id; render(); pageTop(false); return; }
      if (act === 'desk-start') {
        // the desk page keeps its own clock, so starting does not throw the focus screen up
        if (running) { openFocus(); return; }
        startTimer(null);
        closeFocus();
        return;
      }
    }

    const estAccept = e.target.closest('[data-est-accept]');
    if (estAccept) {
      const t = (store.tasks || []).find(x => String(x.id) === String(estAccept.dataset.estTask));
      const min = Math.round(Number(estAccept.dataset.estAccept) || 0);
      if (t && min > 0) {
        t.est = min;
        t.estHintAccepted = min;
        t.u = Date.now();
        save(); render();
        toast('Estimate set to ' + min + 'm');
      }
      return;
    }

    const taskRow = e.target.closest('.task-row');
    if (taskRow && !e.target.closest('.tmore, .tsubs, .tmenu')) {
      if (S.openMenu) { S.openMenu = null; render(); return; }
      openTask(taskRow.closest('.task').dataset.id);
    }
  });

  $('#view').addEventListener('change', e => {
    const num = e.target.closest('[data-num]');
    if (num) {
      const v = Math.max(Number(num.min) || 1, Math.min(Number(num.max) || 999, Number(num.value) || 0));
      store.settings = store.settings || {};
      store.settings[num.dataset.num] = v;
      if (num.dataset.num === 'sessionMin') SESSION_MIN = Math.max(5, Math.min(120, v));
      save(); render(); toast('Saved');
      return;
    }
    const stEl = e.target.closest('[data-study]');
    if (stEl) {
      const cfg = store.settings || (store.settings = {});
      const arr = studySlots();
      arr[Number(stEl.dataset.study)] = stEl.value;
      cfg.studyAt = arr;
      save(); scheduleReminders(); dailyStateNotifs(); toast('Saved');
      return;
    }
    const tm = e.target.closest('[data-time]');
    if (tm) {
      store.settings = store.settings || {};
      store.settings[tm.dataset.time] = tm.value;
      save(); pingPush(); scheduleReminders(); dailyStateNotifs(); toast('Saved');
      return;
    }
    if (e.target.id === 'restoreFile' && e.target.files && e.target.files[0]) {
      applyRestore(e.target.files[0]);
    }
  });

  $('#view').addEventListener('keydown', e => {
    if (e.key === 'Enter' && e.target.id === 'setName') {
      e.preventDefault();
      saveName();
      return;
    }
    if (e.key === 'Escape' && e.target.classList.contains('sub-input')) {
      e.preventDefault();
      S.openSubs = null;
      render();
      return;
    }
    if (e.key !== 'Enter' || !e.target.classList.contains('sub-input')) return;
    e.preventDefault();
    addSubtask(e.target.closest('.task').dataset.id);
  });

  /* ── keyboard handling (item 5) ──────────────────────────
     Native first: the Capacitor Keyboard plugin reports the real
     height as it starts to move, resize mode 'none' keeps the web
     view still, and --kb/--kb-dur drive the sheet lift and the
     tabbar slide in step with it. Without the plugin (plain web,
     or a shell that refuses resize mode) visualViewport measures
     the same thing the old way. The return key walks to the next
     field in a sheet, or puts the keyboard away on the last one —
     it never saves anything by itself. */
  function wireKeyboard() {
    window.__kbwired = 'called';
    const vv = window.visualViewport;
    const kbPlugin = capPlugin('Keyboard');
    let prevScroll = window.scrollY;
    let typing = false;
    let kbHeight = 0;
    let kbNative = false;   // plugin events own --kb; viewport must not fight them

    const setKb = (height, durMs) => {
      kbHeight = kbClamp(height, window.innerHeight, window.devicePixelRatio);
      const root = document.documentElement;
      root.style.setProperty('--kb', kbHeight + 'px');
      root.style.setProperty('--kb-dur', Math.max(0, Math.round(Number(durMs) || 250)) + 'ms');
      document.body.classList.toggle('kb-open', kbHeight > 0);
      if (kbHeight > 0) setTimeout(keepFieldVisible, Math.min(320, (Number(durMs) || 250) * 0.7));
    };
    const keepFieldVisible = () => {
      const el = document.activeElement;
      if (!el || !/^(INPUT|TEXTAREA)$/.test(el.tagName)) return;
      const capSheet = el.closest && el.closest('.capture-sheet');
      if (capSheet) { capSheet.scrollTop = 0; return; }
      const r = el.getBoundingClientRect();
      const limit = window.innerHeight - kbHeight - 16;
      if (r.bottom > limit || r.top < 72) {
        try { el.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
        catch (e) { if (r.bottom > limit) window.scrollBy({ top: r.bottom - limit + 28 }); }
      }
    };
    const hideKeyboard = () => {
      if (kbPlugin && typeof kbPlugin.hide === 'function') {
        const r = kbPlugin.hide();
        if (r && r.catch) r.catch(() => {});
      }
      const a = document.activeElement;
      if (a && /^(INPUT|TEXTAREA)$/.test(a.tagName)) a.blur();
    };

    if (kbPlugin) {
      kbNative = true;
      if (typeof kbPlugin.setResizeMode === 'function') {
        try {
          const r = kbPlugin.setResizeMode({ mode: 'none' });
          if (r && r.catch) r.catch(() => {
            /* a shell that will not hold still: fall back to the
               viewport measurement rather than guessing heights */
            kbNative = false;
            try {
              const r2 = kbPlugin.setResizeMode({ mode: 'body' });
              if (r2 && r2.catch) r2.catch(() => {});
            } catch (e) {}
          });
        } catch (e) { kbNative = false; }
      }
      if (typeof kbPlugin.addListener === 'function') {
        const durOf = info => {
          const d = Number(info && (info.animationDuration != null ? info.animationDuration : info.duration));
          if (!isFinite(d) || d <= 0) return 250;
          return d < 10 ? d * 1000 : d;   // seconds on iOS, ms elsewhere
        };
        kbPlugin.addListener('keyboardWillShow', info => setKb(info && info.keyboardHeight, durOf(info)));
        kbPlugin.addListener('keyboardDidShow', info => setKb(info && info.keyboardHeight, 0));
        kbPlugin.addListener('keyboardWillHide', info => setKb(0, durOf(info)));
        kbPlugin.addListener('keyboardDidHide', () => setKb(0, 0));
      } else kbNative = false;
    }

    const applyViewport = () => {
      if (kbNative || !vv) return;
      const coarse = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
      const kb = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
      const typingNow = coarse && document.activeElement && /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName);
      const open = kb > 120 || typingNow;
      if (!open) { if (kbHeight) setKb(0, 200); return; }
      setKb(kb > 120 ? kb : kbHeight, 200);
      keepFieldVisible();
    };
    if (vv) {
      vv.addEventListener('resize', applyViewport);
      vv.addEventListener('scroll', applyViewport);
    }

    /* the return key says what it will do: Search in a search box,
       Next while a sheet still has fields below, Done on the last */
    const paintReturnKey = el => {
      if (!el || el.tagName !== 'INPUT') return;
      if (el.getAttribute('enterkeyhint')) return;
      let hint = 'done';
      if (el.type === 'search') hint = 'search';
      else {
        const scope = el.closest('#sheetBody') || el.closest('form');
        if (scope) {
          const fields = Array.from(scope.querySelectorAll('input:not([type="hidden"]):not([disabled])'))
            .filter(f => f.getClientRects().length);
          if (fields.indexOf(el) >= 0 && fields.indexOf(el) < fields.length - 1) hint = 'next';
        }
      }
      try { el.enterKeyHint = hint; } catch (e) { el.setAttribute('enterkeyhint', hint); }
    };

    document.addEventListener('focusin', e => {
      if (!/^(INPUT|TEXTAREA)$/.test(e.target.tagName)) return;
      if (!typing) prevScroll = window.scrollY;
      typing = true;
      paintReturnKey(e.target);
      if (!kbNative) { setTimeout(applyViewport, 260); setTimeout(applyViewport, 620); }
      else setTimeout(keepFieldVisible, 300);
    });
    document.addEventListener('focusout', e => {
      // only a field that actually had the keyboard open may pull the page back.
      // a tap that re-renders the page removes the focused button, and that focusout
      // must never move the page: it was throwing the settings screen to the top.
      const wasField = !!(e.target && /^(INPUT|TEXTAREA)$/.test(e.target.tagName));
      const hadKb = document.body.classList.contains('kb-open');
      setTimeout(() => {
        const a = document.activeElement;
        if (a && /^(INPUT|TEXTAREA)$/.test(a.tagName)) return;
        typing = false;
        /* native mode: keyboardWillHide owns the closing slide; clearing
           here would snap the sheet down ahead of the keyboard */
        if (!kbNative) setKb(0, 200);
        if (wasField && hadKb && prevScroll >= 0 && Math.abs(window.scrollY - prevScroll) > 4) {
          window.scrollTo({ top: prevScroll });
        }
      }, 140);
    });

    document.addEventListener('keydown', e => {
      const el = e.target;
      if (!el || !/^(INPUT|TEXTAREA)$/.test(el.tagName)) return;
      if (e.key === 'Escape') { hideKeyboard(); return; }
      if (e.key !== 'Enter' || el.tagName === 'TEXTAREA') return;
      /* fields with their own Enter (subtasks, course items, the name
         box, anything inside a real form) keep it */
      if (el.classList.contains('sub-input') || el.hasAttribute('data-course-input') ||
          el.id === 'setName' || el.closest('form')) return;
      if (/^(date|time|file|checkbox|radio)$/.test(el.type || '')) return;
      e.preventDefault();
      const scope = el.closest('#sheetBody');
      if (scope) {
        const fields = Array.from(scope.querySelectorAll('input:not([type="hidden"]):not([disabled])'))
          .filter(f => f.getClientRects().length && !/^(date|time|file|checkbox|radio)$/.test(f.type || ''));
        const next = fields[fields.indexOf(el) + 1];
        if (next) { next.focus(); return; }
      }
      hideKeyboard();   // Done / Search: keyboard away, nothing saved for him
    });
  }

  document.addEventListener('click', e => {
    if (S.openSubs && !e.target.closest('.task') && !e.target.closest('.missed-block')) {
      S.openSubs = null;
      render();
    }
    if (S.openMenu && !e.target.closest('.tmenu') && !e.target.closest('.tmore') && !e.target.closest('#notifBtn')) {
      S.openMenu = null;
      render();
      e.stopPropagation();
    }
  }, true);

  const deskTools = document.getElementById('deskTools');
  if (deskTools) deskTools.addEventListener('click', e => {
    const b = e.target.closest('[data-desk-go]');
    if (!b) return;
    S.tab = b.dataset.deskGo;
    S.openMenu = null;
    S.openSubs = null;
    render();
    pageTop(false);
  });

  $('#notifBtn').addEventListener('click', () => {
    if (S.openMenu) { S.openMenu = null; render(); }
    setNotif(!notifOpen);
  });

  $('#profileBtn').addEventListener('click', () => {
    closeNotif();
    S.tab = 'profile';
    S.openMenu = null;
    S.openSubs = null;
    render();
    pageTop(true);
  });

  document.addEventListener('click', e => {
    if (notifOpen && !e.target.closest('#notifBtn') && !e.target.closest('#notifPop')) closeNotif();
    if (freezeOpen && !e.target.closest('#freezePop')) {
      const fzc = freezeChipEl();
      if (!fzc || !fzc.contains(e.target)) closeFreeze();
    }
  });

  /* ── focus events ──────────────────────────────────────── */
  $('#focusv').addEventListener('click', e => {
    const act = e.target.closest('[data-fact]');
    if (!act) return;
    const fact = act.dataset.fact;
    if (fact === 'close') closeFocus();
    else if (fact === 'break-start') startBreak();
    else if (fact === 'break-end') endBreak(false);
    else if (fact === 'break-skip') endBreak(false);
    else if (fact === 'none') {}
    else if (fact === 'toggle') togglePause();
    else if (fact === 'plus5') addFive();
    else if (fact === 'end') endFocus();
    else if (fact === 'live-stop') { stopRemoteLive(); closeFocus(); }
    else if (fact === 'duck') boopDuck(act);
    else if (fact === 'share') { shareTodayCard(); }
    else if (fact === 'again') {
      const id = S.focusInfo && S.focusInfo.taskId;
      S.focusDone = false;
      S.focusInfo = null;
      startTimer(id || null);
    } else if (fact === 'distract-open') { S.distractOpen = true; renderFocus(); }
    else if (fact === 'distract-cancel') { S.distractOpen = false; S.distractReason = ''; renderFocus(); }
    else if (fact === 'distract-chip') {
      S.distractReason = act.dataset.reason || '';
      $$('.distract-chip').forEach(c => {
        const on = c.dataset.reason === S.distractReason;
        c.classList.toggle('on', on);
        c.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
    }
    else if (fact === 'distract-save') {
      if (!S.distractReason) { toast('Pick what pulled you away'); return; }
      const noteEl = document.getElementById('distractNote');
      logDistraction(S.distractReason, noteEl ? noteEl.value : '');
    }
    else if (fact === 'sub') {
      const task = focusTaskRecord();
      if (task) toggleSub(task.id, act.dataset.sub);
    }
  });

  /* ── sheet events ──────────────────────────────────────── */
  $('#sheet').addEventListener('change', e => {
    if (e.target && e.target.matches('[data-ot]')) {
      const t = (store.tasks || []).find(x => x.id === e.target.dataset.ot);
      if (t) {
        const prevDone = !!t.done, prevDate = t.doneDate || null, nextDone = !!e.target.checked;
        const prevCourses = cloneSnap((store.items && store.items.courses) || []);
        t.done = nextDone; t.doneDate = nextDone ? TODAY : null; t.u = Date.now();
        mirrorToCourse(t);
        save(); render(); renderSheet();
        if (prevDone !== nextDone) toastUndo(nextDone ? 'Task done' : 'Marked not done', () => {
          const cur = (store.tasks || []).find(x => x.id === t.id);
          if (cur) { cur.done = prevDone; cur.doneDate = prevDate; cur.u = Date.now(); }
          if (store.items) store.items.courses = prevCourses;
          save(); render(); renderSheet(); toast('Undone');
        });
      }
      return;
    }
    if (e.target.id === 'restoreFile' && e.target.files && e.target.files[0]) applyRestore(e.target.files[0]);
  });

  $('#sheet').addEventListener('click', e => {
    if (!S.sheet) return;

    const shBtn = e.target.closest('#sheetBody [data-act]');
    if (shBtn) {
      const sa = shBtn.dataset.act;
      if (sa === 'share-mode') { S.sheet.mode2 = shBtn.dataset.mode === 'rings' ? 'rings' : 'duck'; renderSheet(); return; }
      if (sa === 'share-image') { shareImage(); return; }
      if (sa === 'restore-paste') { applyRestoreText(($('#pasteBackup') || {}).value || ''); return; }
      if (sa === 'restore-file') { const rf = $('#restoreFile'); if (rf) rf.click(); return; }
      if (sa === 'plan-apply') { applyPlan(); return; }
      if (sa === 'capture-voice') { captureVoice(); return; }
      if (sa === 'capture-shot') { const f = $('#captureFile'); if (f) f.click(); return; }
      if (sa === 'capture-save') { saveCapture(); return; }
      if (sa === 'sharein-save') { saveSharedIn(); return; }
      if (sa === 'quality-rate') { saveQuality(Number(shBtn.dataset.rate)); return; }
      if (sa === 'quality-skip') { closeSheet(); return; }
      if (sa === 'usage-access') { requestUsageAccess(); return; }
      if (sa === 'timepick-save') { saveTimePick(); return; }
      if (sa === 'confirm-no') { S.confirm = null; closeSheet(); return; }
      if (sa === 'confirm-yes') {
        const fn = S.confirm && S.confirm.run;
        S.confirm = null;
        closeSheet();
        if (fn) fn();
        return;
      }
    }

    const estSug = e.target.closest('[data-est-suggest]');
    if (estSug) {
      S.est = Math.round(Number(estSug.dataset.estSuggest) || 0) || S.est;
      if (S.sheet) S.sheet.estAccepted = S.est;
      $$('#estChips .f-chip').forEach(c => c.classList.toggle('on', Number(c.dataset.est) === S.est));
      paintEstHint();
      return;
    }

    const est = e.target.closest('[data-est]');
    if (est) {
      S.est = Number(est.dataset.est) || 25;
      $$('#estChips .f-chip').forEach(c => c.classList.toggle('on', c === est));
      paintEstHint();
      return;
    }

    const trk = e.target.closest('[data-ttrack]');
    if (trk) {
      S.sheet.track = trk.dataset.ttrack;
      $$('#trackChips .f-chip').forEach(c => c.classList.toggle('on', c === trk));
      paintEstHint();
      return;
    }

    const tday = e.target.closest('[data-tday]');
    if (tday) {
      S.sheet.day = tday.dataset.tday;
      const dEl = $('#taskDate');
      if (dEl) dEl.value = S.sheet.day;
      $$('#dayChips .f-chip').forEach(c => c.classList.toggle('on', c === tday));
      return;
    }

    const tpr = e.target.closest('[data-tprio]');
    if (tpr) {
      S.sheet.prio = tpr.dataset.tprio;
      $$('#prioChips .f-chip').forEach(c => c.classList.toggle('on', c === tpr));
      return;
    }

    const trp = e.target.closest('[data-trep]');
    if (trp) {
      S.sheet.repeat = trp.dataset.trep;
      $$('#repChips .f-chip').forEach(c => c.classList.toggle('on', c === trp));
      return;
    }

    const tsd = e.target.closest('[data-tsub-del]');
    if (tsd) {
      S.sheet.subs = (S.sheet.subs || []).filter((x, i) => String(i) !== tsd.dataset.tsubDel);
      renderSheet();
      return;
    }

    const status = e.target.closest('[data-status]');
    if (status) {
      S.sheet.status = status.dataset.status;
      $$('#statusChips .f-chip').forEach(c => c.classList.toggle('on', c === status));
      return;
    }

    const method = e.target.closest('[data-method]');
    if (method) {
      S.sheet.method = method.dataset.method;
      $$('#methodChips .f-chip').forEach(c => c.classList.toggle('on', c === method));
      return;
    }

    const type = e.target.closest('[data-type]');
    if (type) {
      S.sheet.type = type.dataset.type;
      $$('#typeChips .f-chip').forEach(c => c.classList.toggle('on', c === type));
      return;
    }

    const cat = e.target.closest('[data-cat]');
    if (cat) {
      S.sheet.cat = cat.dataset.cat;
      $$('#catChips .f-chip').forEach(c => c.classList.toggle('on', c === cat));
      return;
    }

    const act = e.target.closest('[data-act]');
    if (!act) return;
    if (act.dataset.act === 'tsub-add') { addDraftSub(); return; }
    if (act.dataset.act === 'pv-follow-save' || act.dataset.act === 'pv-follow-copy') {
      const app = apps().find(x => String(x.id) === String(act.dataset.id));
      const ta = document.getElementById('followDraft');
      if (app && ta) { app.followDraft = ta.value; app.u = Date.now(); save(); }
      if (act.dataset.act === 'pv-follow-copy' && ta) copyText(ta.value);
      else { toast('الدرافت اتحفظ'); closeSheet(); render(); }
      return;
    }
    if (act.dataset.act === 'pv-app-done-follow') { pvAppFollowDone(act.dataset.id); closeSheet(); return; }
    if (act.dataset.act === 'pick-photo') { const f = $('#photoInput'); if (f) f.click(); return; }
    if (act.dataset.act === 'pick-camera') { const f = $('#camInput'); if (f) f.click(); return; }
    if (act.dataset.act === 'goal-preset') {
      const field = act.dataset.field || 'day';
      const inp = document.querySelector('[data-goal-input="' + field + '"]');
      if (inp) inp.value = act.dataset.min;
      if (S.sheet) { if (field === 'day') S.sheet.gDay = Number(act.dataset.min); else S.sheet.gSess = Number(act.dataset.min); }
      $$('.goal-preset[data-field="' + field + '"]').forEach(b => { const on = b === act; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
      return;
    }
    if (act.dataset.act === 'goal-cancel') { closeSheet(); return; }
    if (act.dataset.act === 'goal-save') {
      const dayInp = $('#goal-day-input'), sessInp = $('#goal-session-input');
      const n = Math.max(15, Math.min(600, Math.round(Number(dayInp && dayInp.value) || 0)));
      const sm = Math.max(5, Math.min(120, Math.round(Number(sessInp && sessInp.value) || 0)));
      if (!Number(dayInp && dayInp.value)) { if (dayInp) shakeEl(dayInp); return; }
      if (!Number(sessInp && sessInp.value)) { if (sessInp) shakeEl(sessInp); return; }
      store.settings = store.settings || {};
      store.settings.dayGoalMin = n;
      store.settings.sessionMin = sm;
      SESSION_MIN = sm;
      save();
      closeSheet();
      render();
      toast('Daily goal ' + n + ' min · session ' + sm + ' min');
      return;
    }

    if (act.dataset.act === 'draft-src') { if (S.sheet) { S.sheet.srcMode = act.dataset.mode; renderSheet(); } return; }
    if (act.dataset.act === 'clear-photo') { if (S.sheet) { S.sheet.photo = ''; S.sheet.photoCleared = true; renderSheet(); } return; }
    if (act.dataset.act === 'sheet-close') { closeSheet(); return; }
    if (act.dataset.act === 'app-edit') { openSheet('app', { mode: 'edit', id: S.sheet.id }); return; }
    if (act.dataset.act === 'app-prep') { const id = S.sheet.id; closeSheet(); startPrep(id); return; }
    if (act.dataset.act === 'sheet-save') {
      if (S.sheet.kind === 'app') saveApp();
      else if (S.sheet.kind === 'course') saveCourse();
      else if (S.sheet.kind === 'draft') saveDraft();
      else if (S.sheet.kind === 'daily') saveDaily();
      return;
    }
    if (act.dataset.act === 'sheet-delete') {
      const kind = S.sheet.kind, sid = S.sheet.id;
      if (kind === 'app') askDelete('application', () => deleteApp(sid));
      else if (kind === 'course') askDelete('course', () => deleteCourse(sid));
      else if (kind === 'draft') askDelete('draft', () => deleteDraft(sid), true);
      else if (kind === 'daily') askDelete('note', () => deleteDaily(sid), true);
    }
  });

  $('#sheet').addEventListener('submit', e => {
    if (e.target.id === 'logForm') { e.preventDefault(); saveLogSession(); return; }
    if (e.target.id === 'editForm') { e.preventDefault(); saveEditField(); return; }
    if (e.target.id !== 'taskForm') return;
    e.preventDefault();
    saveTaskFromSheet();
  });

  $('#view').addEventListener('keydown', e => {
    const ci = e.target.closest('[data-course-input]');
    if (ci && e.key === 'Enter') { e.preventDefault(); addCourseItem(ci.dataset.courseInput); }
  });

  $('#view').addEventListener('input', e => {
    if (e.target.id === 'pvCourseLink') {
      const el = document.getElementById('pvCourseSrc');
      if (el) el.textContent = e.target.value.trim() ? 'Source: ' + pvCourseSource(e.target.value) + ' · preview ready, lessons pull when opened' : '';
      return;
    }
    if (e.target.id === 'draftSearch') {
      S.draftQ = e.target.value;
      const pos = e.target.selectionStart;
      render();
      const i = $('#draftSearch');
      if (i) { i.focus(); try { i.setSelectionRange(pos, pos); } catch (err) {} }
      return;
    }
    if (e.target.id === 'dailySearch') {
      S.dailyQ = e.target.value;
      const pos = e.target.selectionStart;
      render();
      const i = $('#dailySearch');
      if (i) { i.focus(); try { i.setSelectionRange(pos, pos); } catch (err) {} }
      return;
    }
    if (e.target.id === 'globalSearch') {
      S.searchQ = e.target.value;
      const pos = e.target.selectionStart;
      render();
      const i = $('#globalSearch');
      if (i) { i.focus(); try { i.setSelectionRange(pos, pos); } catch (err) {} }
    }
  });

  $('#sheet').addEventListener('input', e => {
    if (S.sheet && S.sheet.kind === 'task') {
      if (e.target.id === 'taskTitle') { S.sheet.title = e.target.value; paintEstHint(); return; }
      if (e.target.id === 'taskNotes') { S.sheet.notes = e.target.value; return; }
      if (e.target.id === 'taskSub') { S.sheet.subDraft = e.target.value; return; }
    }
    if (S.sheet && S.sheet.kind === 'draft') {
      if (e.target.id === 'draftName') { S.sheet.name = e.target.value; return; }
      if (e.target.id === 'draftLink') { S.sheet.link = e.target.value; paintLinkPreview(); return; }
      if (e.target.id === 'draftNote') { S.sheet.note = e.target.value; return; }
    }
    if (e.target.id === 'courseProgress') {
      e.target.style.setProperty('--p', e.target.value + '%');
      const v = $('#progVal');
      if (v) v.textContent = e.target.value + '%';
    }
  });

  $('#sheet').addEventListener('keydown', e => {
    if (e.target.id === 'taskSub' && e.key === 'Enter') { e.preventDefault(); addDraftSub(); }
  });

  $('#sheet').addEventListener('change', e => {
    if (e.target && e.target.matches('[data-ot]')) {
      const t = (store.tasks || []).find(x => x.id === e.target.dataset.ot);
      if (t) {
        const prevDone = !!t.done, prevDate = t.doneDate || null, nextDone = !!e.target.checked;
        const prevCourses = cloneSnap((store.items && store.items.courses) || []);
        t.done = nextDone; t.doneDate = nextDone ? TODAY : null; t.u = Date.now();
        mirrorToCourse(t);
        save(); render(); renderSheet();
        if (prevDone !== nextDone) toastUndo(nextDone ? 'Task done' : 'Marked not done', () => {
          const cur = (store.tasks || []).find(x => x.id === t.id);
          if (cur) { cur.done = prevDone; cur.doneDate = prevDate; cur.u = Date.now(); }
          if (store.items) store.items.courses = prevCourses;
          save(); render(); renderSheet(); toast('Undone');
        });
      }
      return;
    }
    if (e.target.id === 'captureFile' && e.target.files && e.target.files[0]) { captureScreenshot(e.target.files[0]); return; }
    if (e.target.id === 'appFollowUp' && S.sheet) { S.sheet.followTouched = true; return; }
    if (e.target.id === 'appApplied' && S.sheet) {
      const f = $('#appFollowUp');
      if (f && !S.sheet.followTouched && validDay(e.target.value)) {
        f.value = iso(addDays(parseISO(e.target.value), 7));
      }
      return;
    }
    if (e.target.id === 'taskDate' && S.sheet) {
      S.sheet.day = e.target.value || S.date;
      $$('#dayChips .f-chip').forEach(c => c.classList.toggle('on', c.dataset.tday === S.sheet.day));
      return;
    }
    if (e.target.id !== 'photoInput' && e.target.id !== 'camInput') return;
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    shrinkPhoto(file, data => {
      if (!data || !S.sheet) return;
      S.sheet.photo = data;
      paintPhotoPreview();
    });
  });

  /* ── viewer events ─────────────────────────────────────── */
  $('#viewer').addEventListener('click', e => {
    const act = e.target.closest('[data-vact]');
    if (!act || !S.viewer) return;
    const id = S.viewer.id;
    if (act.dataset.vact === 'note-menu') { S.noteMenu = !S.noteMenu; renderViewer(); return; }
    if (act.dataset.vact === 'close') { if (!goBack()) closeViewer(); }
    if (act.dataset.vact === 'edit-daily') { S.noteMenu = false; openSheet('daily', { mode: 'edit', id }); }
    if (act.dataset.vact === 'note-prev' || act.dataset.vact === 'note-next') {
      const list = noteSeq();
      const i = list.findIndex(x => x.id === id);
      const j = act.dataset.vact === 'note-prev' ? i - 1 : i + 1;
      if (i >= 0 && j >= 0 && j < list.length) {
        S.viewer = { kind: 'daily', id: list[j].id };
        S.noteMenu = false;
        renderViewer();
        const v = $('#viewer');
        if (v) v.scrollTop = 0;
      }
      return;
    }
    if (act.dataset.vact === 'del-daily') { S.noteMenu = false; askDelete('note', () => deleteDaily(id), true); }
    if (act.dataset.vact === 'note-forgot' || act.dataset.vact === 'note-remembered') {
      const sr = gradeNote(id, act.dataset.vact === 'note-remembered');
      renderViewer();
      if (S.tab === 'daily') render();
      if (sr) toast('Next review ' + shortDate(sr.due));
      return;
    }
    if (act.dataset.vact === 'edit-draft') openSheet('draft', { mode: 'edit', id });
    if (act.dataset.vact === 'del-draft') askDelete('draft', () => deleteDraft(id), true);
    if (act.dataset.vact === 'draft-task') draftToTask(id);
    if (act.dataset.vact === 'draft-course') draftToCourse(id);
    if (act.dataset.vact === 'draft-pin') toggleDraftPin(id);
    if (act.dataset.vact === 'draft-archive') toggleDraftArchive(id);
  });

  /* ── tabs / scrim / keys ───────────────────────────────── */
  document.querySelector('.tabbar').addEventListener('click', e => {
    const b = e.target.closest('.tab');
    if (!b) return;
    /* no haptic on the tab bar: switching tabs stays silent */
    if (b.dataset.tab === S.tab && !S.sheet && !S.viewer) { pageTop(!prefersReduce()); return; }
    S.tab = b.dataset.tab;
    S.openMenu = null;
    if (S.sheet) closeSheet();
    if (S.viewer) { S.viewer = null; renderViewer(); }
    navRender();
  });

  $('#scrim').addEventListener('click', closeSheet);

  document.addEventListener('keydown', e => {
    if ((e.key === ' ' || e.code === 'Space') && !e.metaKey && !e.ctrlKey && !e.altKey) {
      const t = e.target;
      if (t && (t.isContentEditable || /^(input|textarea|select)$/i.test(t.tagName || ''))) return;
      if (S.sheet || S.viewer || freezeOpen || notifOpen) return;
      e.preventDefault();
      if (running) togglePause();
      else { startTimer(null); if (isDesk()) closeFocus(); }
      return;
    }
    if (e.key === 'Escape') {
      if (S.sheet) closeSheet();
      else if (S.viewer) { if (!goBack()) closeViewer(); }
      else if (S.focusOpen) closeFocus();
      else if (freezeOpen) closeFreeze();
      else if (notifOpen) closeNotif();
      else if (S.tab === 'settings' || S.tab === 'profile') {
        if (!goBack()) { S.tab = S.lastTab || 'tasks'; render(); }
      }
      else if (S.openMenu) { S.openMenu = null; render(); }
      else if (S.openSubs) { S.openSubs = null; render(); }
    }
  });

  /* Android's back button. The shell asks this before it closes the app, so it
     has to answer honestly: close the topmost thing, then step back to the root
     tab, and say false only when there is nowhere left to go. Closing the focus
     page this way never touches the session - it keeps running or stays paused
     exactly as it was. */
  window.__wiaBack = function () {
    try {
      if (S.sheet) { closeSheet(); return true; }
      if (S.viewer) { closeViewer(); return true; }
      if (S.focusOpen) { closeFocus(); return true; }
      if (freezeOpen) { closeFreeze(); return true; }
      if (notifOpen) { closeNotif(); return true; }
      if (S.prep) { S.prep = null; render(); return true; }
      if (S.noteMenu) { S.noteMenu = false; render(); return true; }
      if (S.openMenu) { S.openMenu = null; render(); return true; }
      if (S.openSubs) { S.openSubs = null; render(); return true; }
      if (S.tab === 'settings' || S.tab === 'profile') { S.tab = S.lastTab || 'tasks'; render(); return true; }
      if (S.tab !== 'tasks') { S.tab = 'tasks'; render(); return true; }
      return false;
    } catch (e) { return false; }
  };

  window.addEventListener('popstate', e => {
    if (skipPop) { skipPop = false; return; }
    const st = e.state || {};
    const hadSheet = !!S.sheet;
    if (S.sheet) closeSheet(true);
    else if (S.viewer) { S.viewer = null; renderViewer(); }
    else if (freezeOpen) { closeFreeze(); return; }
    else if (notifOpen) { closeNotif(); return; }
    else if (S.noteMenu) { S.noteMenu = false; render(); return; }
    else if (S.openMenu) { S.openMenu = null; render(); return; }
    else if (S.focusOpen) { closeFocus(); return; }
    if (typeof st.depth !== 'number') {
      // a typed or pasted deep link: route from the hash instead of standing still
      const h = (location.hash || '').replace('#/', '');
      if (ROUTES.includes(h) && h !== S.tab) {
        S.tab = h;
        S.openMenu = null;
        S.openSubs = null;
        noPush = true;
        render();
        noPush = false;
        requestAnimationFrame(() => pageTop(false));
        try { history.replaceState({ flow: S.tab, depth: 1, scroll: 0 }, '', '#/' + S.tab); } catch (err) {}
        return;
      }
      // an entry from before this app: stand still instead of leaving
      try { history.pushState({ flow: S.tab, depth: 1, scroll: 0 }, '', '#/' + S.tab); } catch (err) {}
      return;
    }
    const t = st.flow || 'tasks';
    if (!hadSheet && ROUTES.includes(t) && t !== S.tab) {
      S.tab = t;
      S.openMenu = null;
      S.openSubs = null;
      noPush = true;
      render();
      noPush = false;
    }
    const y = typeof st.scroll === 'number' ? st.scroll : 0;
    requestAnimationFrame(() => { scrollIntent++; window.scrollTo({ top: y }); });
    if (st.depth === 0) {
      // the bottom entry: one more back would close the app, so keep a copy above it
      try { history.pushState({ flow: S.tab, depth: 1, scroll: y }, '', '#/' + S.tab); } catch (err) {}
    }
  });

  window.addEventListener('hashchange', () => {
    const h = (location.hash || '').replace('#/', '');
    if (ROUTES.includes(h) && h !== S.tab) {
      S.tab = h;
      S.openMenu = null;
      if (S.sheet) closeSheet();
      if (S.viewer) { S.viewer = null; renderViewer(); }
      render();
    }
  });

  /* ── wide screens: the nav lives at the top of the column ─ */
  const WIDE = window.matchMedia('(min-width: 700px)');
  function placeNav() {
    const nav = document.querySelector('.tabbar');
    const app = document.querySelector('.app');
    const top = app && app.querySelector('.topbar');
    const scrim = document.querySelector('.scrim');
    if (!nav) return;
    if (WIDE.matches) {
      if (top && nav.previousElementSibling !== top) {
        nav.classList.add('tabbar-top');
        top.insertAdjacentElement('afterend', nav);
      }
    } else if (nav.classList.contains('tabbar-top')) {
      nav.classList.remove('tabbar-top');
      if (scrim) scrim.insertAdjacentElement('beforebegin', nav);
      else document.body.appendChild(nav);
    }
  }
  if (WIDE.addEventListener) WIDE.addEventListener('change', placeNav);
  else if (WIDE.addListener) WIDE.addListener(placeNav);
  window.addEventListener('resize', () => { if (S.openMenu) syncTaskMenu(); });
  window.addEventListener('scroll', () => { if (S.openMenu) syncTaskMenu(); }, { passive: true });

  /* ── boot ──────────────────────────────────────────────── */
  store = loadStore();
  flowNativeSchedule();
  refreshFeed();
  (function syncBoot() {
    if (store.live && Date.now() - (Number(store.live.startedAt) || 0) > 12 * 3600000) { store.live = null; store.liveU = Date.now(); }
    const h = BOOT_HASH || location.hash || '';
    if (h.indexOf('#connect=') === 0) {
      syncConnect(h);
      try { history.replaceState(null, '', location.pathname + location.search + '#/' + S.tab); } catch (e) {}
    }
    if (syncLinked()) { syncNow(); syncWatch(); }
  })();
  window.addEventListener('hashchange', function (e) {
    const h = '#' + String((e && e.newURL) || location.href || '').split('#')[1];
    if (h.indexOf('#connect=') !== 0) return;
    syncConnect(h);
    try { history.replaceState(null, '', location.pathname + location.search + '#/' + S.tab); } catch (e) {}
  });
  applyPrefs();
  placeNav();
  rollRepeats();
  seedApplications();
  applyTheme();
  migrateNotesEn();
  migrateBookPages();
  SESSION_MIN = Math.max(5, Math.min(120, Math.round(Number((store.settings || {}).sessionMin) || 25)));
  recomputeToday();
  /* the day the app opens on is the day the Day starts setting draws, which is
     not the calendar date once that setting is on */
  S.date = TODAY;
  tidyTasks();
  reconcileMorning();
  // index.html unregisters every other worker on load; register just after it settles
  if ('Notification' in window && Notification.permission === 'granted') setTimeout(() => { notifSW(); subscribePush(); }, 1500);
  checkEvening();
  setInterval(() => { if (reconcileMorning()) render(); checkEvening(); }, 300000);
  setTimeout(() => { syncOldApp(false); }, 0);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    consumeBubbleNotes();
    refreshBubbleStatus();
    refreshUsageStatus();
    if (reconcileMorning()) render();
    checkEvening();
    dailyStateNotifs();
    flowNativeSchedule();
    refreshFeed();
    if (syncLinked()) { syncNow(); syncWatch(); }
  });

  /* ── a deploy reaches the app by itself ──────────────────────────────
     The page is loaded once and then lives in memory, so without this an app
     left open keeps drawing the build it started with until it is force-closed.
     Every few minutes, and whenever it comes back to the foreground, it asks
     the server which version it has; if that is not the one running it reloads
     itself, but only at a moment where nothing can be lost: never during a
     session, never with a sheet or a menu open, never while he is typing. */
  function busyNow() {
    try {
      if (running) return true;                        // a session this page runs
      if (store.live) return true;                     // a session running elsewhere
      if (typeof breakRun !== 'undefined' && breakRun) return true;
      if (S.focusOpen || S.tab === 'focus') return true;
      if (S.sheet || S.openMenu || S.openSubs || notifOpen) return true;
      const a = document.activeElement;
      if (a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.isContentEditable)) return true;
    } catch (e) { return true; }
    return false;
  }
  function reloadForUpdate() {
    if (!newVer || busyNow()) return false;
    try {
      /* one attempt per version per ten minutes: if the reload somehow comes
         back with the old build, this stops it from trying again in a loop */
      const key = 'wia.v3.reloadFor';
      const raw = String(sessionStorage.getItem(key) || '');
      const at = raw.split('@');
      if (at[0] === newVer && Date.now() - Number(at[1] || 0) < 600000) return false;
      sessionStorage.setItem(key, newVer + '@' + Date.now());
    } catch (e) {}
    try {
      location.replace(location.pathname + '?r=' + Date.now() + (location.hash || ''));
      return true;
    } catch (e) {
      try { location.reload(); } catch (e2) {}
      return false;
    }
  }
  const validVer = v => /^\d+\.\d+\.\d+$/.test(String(v || ''));
  function verNewer(a, b) {
    if (!validVer(a) || !validVer(b)) return false;
    const pa = String(a).split('.').map(Number), pb = String(b).split('.').map(Number);
    for (let i = 0; i < 3; i++) {
      if (pa[i] !== pb[i]) return pa[i] > pb[i];
    }
    return false;
  }
  /* what a fetched version actually means for the build running here:
     only a strictly newer, well-formed version is an update. Equal is
     current, older is a stale cache/CDN answer, anything else is noise -
     none of those may raise the banner. */
  function updateState(remote) {
    if (!validVer(remote) || !validVer(APP_VER)) return 'invalid';
    if (remote === APP_VER) return 'current';
    return verNewer(remote, APP_VER) ? 'newer' : 'stale';
  }
  function seenUpdateVer() {
    try { return String(localStorage.getItem('wia.v3.updateSeen') || ''); } catch (e) { return ''; }
  }
  function showUpdateBanner(ver) {
    const native = inNativeApp();
    /* in the installed app the banner is information, not an action: the
       newer web build reaches him inside a new APK, it cannot install
       itself from here. Say exactly that, once per version - dismissing
       it must not bring it back on the next open. */
    const seen = seenUpdateVer();
    if (native && validVer(seen) && !verNewer(ver, seen)) return;
    let bar = document.getElementById('updateBar');
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'updateBar';
      document.body.appendChild(bar);
      buzz(12);
    }
    bar.innerHTML = native
      ? '<span>في نسخة أحدث ' + ver + ' — هتوصلك مع تحديث APK</span><button type="button" id="updateNow">تمام</button>'
      : '<span>في تحديث جديد ' + ver + '</span><button type="button" id="updateNow">حدّث دلوقتي</button>';
    bar.querySelector('#updateNow').addEventListener('click', () => {
      if (native) {
        try { localStorage.setItem('wia.v3.updateSeen', ver); } catch (e) {}
        bar.remove();
        return;
      }
      try { sessionStorage.removeItem('wia.v3.reloadFor'); } catch (e) {}
      try { location.replace(location.pathname + '?r=' + Date.now() + (location.hash || '')); }
      catch (e) { location.reload(); }
    });
  }
  function clearUpdateBanner() {
    newVer = '';
    if (reloadTimer) { clearInterval(reloadTimer); reloadTimer = 0; }
    const bar = document.getElementById('updateBar');
    if (bar) bar.remove();
  }
  const inNativeApp = () => !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
  let lastVerCheck = 0;
  function checkVersion() {
    if (!window.fetch || !validVer(APP_VER)) return;
    if (Date.now() - lastVerCheck < 60000) return;
    lastVerCheck = Date.now();
    /* installed app: ask the live site what the newest web version is and
       only show the banner - never swap code under the native bridge */
    const url = inNativeApp()
      ? 'https://yousefmuhammad7.github.io/flow-clean/js/version.js?t=' + Date.now()
      : 'js/version.js?t=' + Date.now();
    fetch(url, { cache: 'no-store' })
      .then(r => (r && r.ok ? r.text() : ''))
      .then(t => {
        const m = /app:\s*'([^']+)'/.exec(t || '');
        const remote = m ? m[1] : '';
        if (updateState(remote) !== 'newer') { clearUpdateBanner(); return; }
        newVer = remote;
        showUpdateBanner(remote);
        if (!inNativeApp()) {
          reloadForUpdate();
          /* whatever is holding it back ends at some point - a sheet closing, a
             session finishing, the keyboard going away - so keep looking */
          if (!reloadTimer) reloadTimer = setInterval(reloadForUpdate, 2000);
        }
      })
      .catch(() => {});
  }
  setTimeout(checkVersion, 5000);
  setInterval(() => { if (!document.hidden) checkVersion(); }, 180000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) checkVersion(); });
  let wantFocus = false;
  let wantFocusTask = '';
  const hash = (location.hash || '').replace('#/', '');
  const hashPath = hash.split('?')[0];
  try {
    wantFocusTask = new URLSearchParams(location.search).get('task') ||
      new URLSearchParams(hash.split('?')[1] || '').get('task') || '';
  } catch (e) {}
  if (ROUTES.includes(hashPath) && !wantFocusTask) S.tab = hashPath;
  // the installed app's launcher shortcuts arrive as a hash on the loaded URL:
  // #/focus starts (or reopens) a focus session, #/new opens the task composer.
  // The focus shortcut waits for liveResume() at the end of this file, because a
  // session already in the record has to be back in memory first: acting on the
  // hash here, with nothing restored yet, started a second session beside the
  // one he had paused.
  else if (hashPath === 'focus' || wantFocusTask) {
    wantFocus = true;
    try {
      const q = new URLSearchParams(location.search);
      q.delete('task');
      const qs = q.toString();
      history.replaceState(null, '', location.pathname + (qs ? '?' + qs : '') + '#/' + S.tab);
    } catch (e) {}
  } else if (hashPath === 'new') {
    openSheet('task');
    try { history.replaceState(null, '', '#/' + S.tab); } catch (e) {}
  }
  (function ensureFreezePop() {
    // the freeze popover lives next to the notifications one, built here so
    // index.html stays static across deploys
    if (document.getElementById('freezePop')) return;
    const anchor = document.getElementById('notifPop');
    if (!anchor || !anchor.parentElement) return;
    const pop = document.createElement('div');
    pop.className = 'notif-pop fz-pop';
    pop.id = 'freezePop';
    pop.hidden = true;
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-label', 'Streak freezes');
    pop.addEventListener('click', e => {
      const b = e.target.closest('[data-frz]');
      if (!b) return;
      const ds = b.dataset.frz;
      if (spendFreeze(ds, false)) {
        setFreeze(false);
        save();
        render();
        toast('Freeze used on ' + shortDate(ds) + ' · streak kept');
      }
    });
    anchor.parentElement.appendChild(pop);
  })();
  (function wireFreezeChip() {
    const n = document.getElementById('freezeN');
    const chip = n && n.closest('.chip');
    if (!chip) return;
    chip.setAttribute('role', 'button');
    chip.setAttribute('tabindex', '0');
    chip.setAttribute('aria-label', 'Streak freezes');
    chip.setAttribute('aria-expanded', 'false');
    chip.setAttribute('aria-controls', 'freezePop');
    chip.addEventListener('click', () => toggleFreeze());
    chip.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleFreeze(); } });
  })();
  wireKeyboard();
  /* approved cleanup, Dec 9: four rows out of today's list, exactly these four,
     nothing else. It removes them once, leaves a tombstone for each so a sync
     from the other device cannot bring them back, and then never runs again.
     This block is taken out of the page after it has run. */
  try {
    const CLEAN_ONCE = 'wia.v3.clean.20261209';
    if (storeSource === 'flow' && !localStorage.getItem(CLEAN_ONCE)) {
      const want = [
        'SEC504: 4.2.1 to 4.4',
        'SEC504: 4.5.1 and 4.5.2',
        'English Week 2 Day 5',
        'Week review + Windows Server video 4 to 6'
      ];
      const norm = x => String(x || '').replace(/\s+/g, ' ').trim().toLowerCase();
      const mine = (store.tasks || []).filter(t => t && t.date === TODAY);
      const hits = mine.filter(t => want.some(w => norm(tTitle(t)).indexOf(norm(w)) === 0));
      if (hits.length) {
        if (!store.del || typeof store.del !== 'object') store.del = {};
        const ids = {};
        hits.forEach(t => { ids[String(t.id)] = 1; store.del[String(t.id)] = Date.now(); });
        store.tasks = (store.tasks || []).filter(t => !ids[String(t && t.id)]);
        try { localStorage.setItem(CLEAN_ONCE, String(Date.now())); } catch (e) {}
        save();
      }
    }
  } catch (e) {}
  /* Dec 10, just after midnight: the rows he found on today's list, all plan
     leftovers the old carry-over parked on this date. A row that came from the
     plan feed, carries an old plan tag, and is not part of the current plan goes
     once, with a tombstone. Rows he made himself have no feedId and are never
     touched here. */
  try {
    const EVENING_ONCE = 'wia.v3.evening.20261210';
    if (storeSource === 'flow' && !localStorage.getItem(EVENING_ONCE)) {
      try {
        if (store.settings && String(store.settings.eveningAt || '') === '21:30') {
          store.settings.eveningAt = '21:00';
          localStorage.setItem(EVENING_ONCE, String(Date.now()));
          save();
        } else {
          localStorage.setItem(EVENING_ONCE, String(Date.now()));
        }
      } catch (e) {}
    }
    const CLEAN2_ONCE = 'wia.v3.clean.20261210';
    if (storeSource === 'flow' && !localStorage.getItem(CLEAN2_ONCE)) {
      const norm2 = x => String(x || '').replace(/\s+/g, ' ').trim().toLowerCase();
      const OLD_TAGS = ['ccna', 'english', 'networks', 'windows server', 'sec504', 'study'];
      const hits2 = (store.tasks || []).filter(t => t && !t.done && !t.skipped && !isDayMarker(t)
        && !!t.feedId && OLD_TAGS.indexOf(norm2(t.tag)) >= 0 && !isCurrentPlan(t));
      if (hits2.length) {
        if (!store.del || typeof store.del !== 'object') store.del = {};
        const ids2 = {};
        hits2.forEach(t => { ids2[String(t.id)] = 1; store.del[String(t.id)] = Date.now(); });
        store.tasks = (store.tasks || []).filter(t => !ids2[String(t && t.id)]);
        try { localStorage.setItem(CLEAN2_ONCE, String(Date.now())); } catch (e) {}
        save();
      }
    }
  } catch (e) {}
  /* Dec 11, he asked for a fresh two-day plan: every planned-day row leaves,
     his own rows stay. A full copy of the store goes into localStorage first,
     every removed row leaves a tombstone so a sync cannot bring it back, his own
     open rows move one tap away onto yesterday, and this runs exactly once. */
  try {
    const PLAN2_ONCE = 'wia.v3.plan2day.20261211';
    const PLAN2_BACKUP = 'wia.v3.flow.before-plan2-2026-12-11';
    if (storeSource === 'flow' && !localStorage.getItem(PLAN2_ONCE)) {
      try { localStorage.setItem(PLAN2_BACKUP, JSON.stringify(store)); } catch (e) {}
      const nrm2 = x => String(x || '').replace(/\s+/g, ' ').trim().toLowerCase();
      const PLAN2_TAGS = ['ccna', 'english', 'networks', 'book', 'sec504', 'windows server', 'study', 'course'];
      /* a row he wrote after the rebuild shipped is his, never a leftover: the
         cutoff is the minute this block first went live (11 Dec, 06:38 Cairo). */
      const PLAN2_CUT = 1796963880000;
      const isPlanned2 = t => !!t && !(Number(t.u || 0) > PLAN2_CUT) && (isDayMarker(t)
        || (!!t.feedId && PLAN_ID.test(String(t.feedId)))
        || PLAN2_TAGS.indexOf(nrm2(t.tag)) >= 0);
      if (!store.del || typeof store.del !== 'object') store.del = {};
      const drop2 = {};
      store.tasks = (store.tasks || []).filter(t => {
        if (!t || t.done) return true;
        if (!isPlanned2(t)) return true;
        drop2[String(t.id)] = 1;
        store.del[String(t.id)] = Date.now();
        return false;
      });
      const park2 = iso(addDays(parseISO(TODAY), -1));
      (store.tasks || []).forEach(t => {
        if (!t || t.done || isPlanned2(t)) return;
        /* only work that is not part of a plan gets parked: a study row he added
           himself is his plan, and it stays on the day he put it */
        if (PLAN2_TAGS.indexOf(nrm2(t.tag)) >= 0) return;
        if (t.date === TODAY) { t.date = park2; t.skipped = park2; t.u = Date.now(); }
      });
      const day2 = iso(addDays(parseISO(TODAY), 1));
      const want2 = [
        [TODAY, 'CCNA video 21'],
        [TODAY, 'Book p.216-230'],
        [day2, 'MCSA video 18'],
        [day2, 'CCNA video 22'],
        [day2, 'Book p.231-245']
      ];
      const have2 = {};
      (store.tasks || []).forEach(t => { have2[nrm2(t.title)] = 1; });
      want2.forEach((w, i) => {
        if (have2[nrm2(w[1])]) return;
        have2[nrm2(w[1])] = 1;
        store.tasks.push({
          id: 'v3-p2-' + (i + 1) + '-' + String(TODAY).replace(/-/g, ''),
          title: w[1], tag: 'Study', date: w[0], notes: '', done: false, subs: [],
          prio: 'medium', est: estChip(taskMinutes({ title: w[1] })), kind: '', link: '',
          time: '', remind: 'off', repeat: 'never', repeatDays: [], repeatStart: '',
          repeatEnd: '', src: 'plan2', feedId: '', u: Date.now()
        });
      });
      store.lastPlan = [];
      localStorage.setItem(PLAN2_ONCE, String(Date.now()));
      save();
    }
  } catch (e) {}
  /* Dec 11, he asked what this row was, then said he does not need it: one row
     out, with a tombstone, once. The other four of his own rows are untouched. */
  try {
    const SHEIN_ONCE = 'wia.v3.del.shein.20261211';
    if (storeSource === 'flow' && !localStorage.getItem(SHEIN_ONCE)) {
      if (!store.del || typeof store.del !== 'object') store.del = {};
      const hit = (store.tasks || []).filter(t => t && (String(t.id) === 't6'
        || /^\s*pack\s+shein\s+order/i.test(String(t.title || ''))));
      if (hit.length) {
        const ids = {};
        hit.forEach(t => { ids[String(t.id)] = 1; store.del[String(t.id)] = Date.now(); });
        store.tasks = (store.tasks || []).filter(t => !ids[String(t && t.id)]);
        save();
      }
      localStorage.setItem(SHEIN_ONCE, String(Date.now()));
    }
  } catch (e) {}
  /* Dec 11: three more test rows that were seeded into his store before he ever
     saw them, and that he says he never wrote. Out with a tombstone, once. The
     GPO row he says is his stays, and nothing else is touched. */
  try {
    const SEEDED_ONCE = 'wia.v3.del.seeded.20261211';
    if (storeSource === 'flow' && !localStorage.getItem(SEEDED_ONCE)) {
      if (!store.del || typeof store.del !== 'object') store.del = {};
      const GONE = { t3: 1, t5: 1, t7: 1 };
      const hit = (store.tasks || []).filter(t => t && GONE[String(t.id)]);
      if (hit.length) {
        const ids = {};
        hit.forEach(t => { ids[String(t.id)] = 1; store.del[String(t.id)] = Date.now(); });
        store.tasks = (store.tasks || []).filter(t => !ids[String(t && t.id)]);
        save();
      }
      localStorage.setItem(SEEDED_ONCE, String(Date.now()));
    }
  } catch (e) {}
  /* Dec 11, he put MCSA video 18 on today himself. The plan moves to three on
     today and two on tomorrow. Before any row is written, the day is checked for
     the same work already there and skipped if it is, so his own row stays his
     and nothing appears twice. Only a row this app created is ever removed. */
  try {
    const PLAN3_ONCE = 'wia.v3.plan2day3.20261211';
    if (storeSource === 'flow' && !localStorage.getItem(PLAN3_ONCE)) {
      const nrm3 = x => String(x || '').replace(/\s+/g, ' ').trim().toLowerCase();
      if (!store.del || typeof store.del !== 'object') store.del = {};
      const appOwn = (store.tasks || []).filter(t => t && String(t.id) === 'v3-p2-3-20261211');
      if (appOwn.length) {
        appOwn.forEach(t => { store.del[String(t.id)] = Date.now(); });
        store.tasks = (store.tasks || []).filter(t => String(t && t.id) !== 'v3-p2-3-20261211');
      }
      const tom3 = iso(addDays(parseISO(TODAY), 1));
      const want3 = [
        [TODAY, 'CCNA video 21'],
        [TODAY, 'Book p.216-230'],
        [TODAY, 'MCSA video 18'],
        [tom3, 'CCNA video 22'],
        [tom3, 'Book p.231-245']
      ];
      want3.forEach((w, i) => {
        const key = nrm3(w[1]);
        const onDay = (store.tasks || []).filter(t => t && t.date === w[0] && !t.skipped);
        const there = onDay.some(t => {
          const v = nrm3(t.title);
          return v === key || (key.length >= 6 && v.indexOf(key) === 0);
        });
        if (there) return;
        store.tasks.push({
          id: 'v3-p3-' + (i + 1) + '-' + String(TODAY).replace(/-/g, ''),
          title: w[1], tag: 'Study', date: w[0], notes: '', done: false, subs: [],
          prio: 'medium', est: estChip(taskMinutes({ title: w[1] })), kind: '', link: '',
          time: '', remind: 'off', repeat: 'never', repeatDays: [], repeatStart: '',
          repeatEnd: '', src: 'plan2', feedId: '', u: Date.now()
        });
      });
      save();
      localStorage.setItem(PLAN3_ONCE, String(Date.now()));
    }
  } catch (e) {}
  /* Dec 11: the plan becomes three sources, one row each. Today keeps the three
     rows already there, his own MCSA row included; anything this app had put on
     a later day is removed, because a later day is now built on the morning it
     arrives, from what he actually finished. */
  try {
    const SRC_ONCE = 'wia.v3.sources.20261211';
    if (storeSource === 'flow' && !localStorage.getItem(SRC_ONCE)) {
      if (!store.del || typeof store.del !== 'object') store.del = {};
      const ahead = (store.tasks || []).filter(t => t && t.date > TODAY
        && /^v3-p[23]-/.test(String(t.id)));
      if (ahead.length) {
        const ids = {};
        ahead.forEach(t => { ids[String(t.id)] = 1; store.del[String(t.id)] = Date.now(); });
        store.tasks = (store.tasks || []).filter(t => !ids[String(t && t.id)]);
      }
      ensureDailyTracks();
      store.reconDay = TODAY;
      save();
      localStorage.setItem(SRC_ONCE, String(Date.now()));
    }
  } catch (e) {}
  try {
    history.replaceState({ flow: S.tab, depth: 0, scroll: 0 }, '', '#/' + S.tab);
    history.pushState({ flow: S.tab, depth: 1, scroll: 0 }, '', '#/' + S.tab);
  } catch (e) {}
  lastPushedTab = S.tab;
  liveResume();
  if (wantFocus) {
    if (running) openFocus();
    else {
      const t = wantFocusTask
        ? (store.tasks || []).find(x => x && String(x.id) === String(wantFocusTask) && !x.done) : null;
      startTimer(t ? t.id : null);
    }
  }
  try {
    const mq = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)');
    if (mq && mq.addEventListener) mq.addEventListener('change', () => { if (themeMode() === 'auto') applyTheme(); });
  } catch (e) {}
  /* the first paint never waits on the network and never leaves the screen
     blank: it draws what is stored, and if drawing itself fails it says so
     instead of showing an empty area. */
  function paintSafeShell(msg) {
    try {
      const host = document.getElementById('app') || document.body;
      host.innerHTML = '<div class="page"><header class="page-head"><div><h1>Where I\u2019m At</h1></div></header>'
        + '<div class="empty-block"><b>This screen could not draw</b><p>' + esc(String(msg || '')) + '</p>'
        + '<button class="btn-main" data-act="reload">Reload</button></div></div>';
    } catch (e) {}
  }

  /* ── native pack: pointer gestures, ripple, selection guard ──
     One Pointer Events layer for the task swipe, sheet drag, long-press,
     edge-back and pull-to-refresh, with velocity/fling decisions and
     rubber-band resistance (helpers above). The actions themselves are
     the ones the app already had: swipe right finishes, swipe left moves
     to tomorrow, long-press opens the task menu, sheet drag dismisses. */
  (function nativePack() {
    const view = $('#view'), sheet = $('#sheet'), scrim = $('#scrim');
    let suppressClickUntil = 0;
    const SELECTABLE = 'input, textarea, select, [contenteditable], .allow-select, .copyable, .viewer-note, .viewer-text, .note-body, .td-notes';
    const isSelectable = el => !!(el && el.closest && el.closest(SELECTABLE));
    let suppressNextClick = false;

    /* a swipe or long-press must not also fire the tap underneath it */
    document.addEventListener('click', e => {
      if (suppressNextClick) { suppressNextClick = false; e.preventDefault(); e.stopPropagation(); return; }
      if (Date.now() < suppressClickUntil) { e.preventDefault(); e.stopPropagation(); }
    }, true);

    /* ── item 7: one long-press menu for courses, Daily notes, drafts
       and applications (tasks keep their own row menu). A small
       preview of the thing, then the actions it already had behind
       taps, in one place. ~450ms hold, medium haptic, cancelled by
       moving or scrolling, and the release tap is swallowed. ── */
    const ctxTargetOf = target => {
      if (!target || !target.closest) return null;
      if (target.closest('input, textarea, select, a, [data-track-toggle], [data-prep]')) return null;
      const course = target.closest('[data-course]');
      if (course && !course.hasAttribute('data-course-item') &&
          (course.classList.contains('course-main') || course.classList.contains('continue') ||
           course.classList.contains('course-prog'))) {
        return { kind: 'course', id: course.dataset.course };
      }
      const daily = target.closest('.daily-card[data-daily]');
      if (daily) return { kind: 'daily', id: daily.dataset.daily };
      const draft = target.closest('.draft[data-draft]');
      if (draft) return { kind: 'draft', id: draft.dataset.draft };
      const app = target.closest('.app-open[data-app]');
      if (app) return { kind: 'app', id: app.dataset.app };
      return null;
    };
    let ctxEl = null;
    let ctxActions = [];
    const closeCtx = () => {
      if (!ctxEl || ctxEl.hidden) return;
      ctxEl.hidden = true;
      ctxActions = [];
      document.body.classList.remove('ctx-open');
      syncSystemBars();
    };
    const ensureCtxEl = () => {
      if (ctxEl) return ctxEl;
      ctxEl = document.createElement('div');
      ctxEl.className = 'ctx-scrim';
      ctxEl.hidden = true;
      ctxEl.innerHTML = '<div class="ctx-menu" role="menu" aria-label="Options"></div>';
      document.body.appendChild(ctxEl);
      ctxEl.addEventListener('click', e => {
        if (e.target === ctxEl) { closeCtx(); return; }
        const chip = e.target.closest('[data-ctx-chip]');
        const btn = e.target.closest('[data-ctx-i]');
        const act = chip ? ctxActions[Number(chip.dataset.ctxChip)]
          : btn ? ctxActions[Number(btn.dataset.ctxI)] : null;
        if (!act || act.disabled) return;
        const run = act.run;
        closeCtx();
        haptic('selection');
        if (run) run();
      });
      document.addEventListener('keydown', e => { if (e.key === 'Escape') closeCtx(); });
      return ctxEl;
    };
    const ctxMenuFor = (kind, id) => {
      if (kind === 'course') {
        const c = courses().find(x => String(x.id) === String(id));
        if (!c) return null;
        const next = courseItems(c).find(i => !i.done);
        const actions = [
          { label: 'Open course', run: () => {
              S.courseId = c.id; S.tab = 'course'; S.openMenu = null; render(); pageTop(true);
              if (playlistId(c) && !((c.items || []).length)) loadPlaylist(c.id);
            } },
          { label: 'Edit course', run: () => openSheet('course', { mode: 'edit', id: c.id }) }
        ];
        if (next && !itemInToday(next)) {
          actions.push({ label: 'Add next to today', run: () => addItemToToday(c.id, next.id) });
        }
        actions.push({ label: c.dailyTrack ? 'Remove from daily rotation' : 'Add to daily rotation',
          run: () => toggleDailyTrack(c.id) });
        actions.push({ label: 'Delete course', danger: true,
          run: () => askDelete('course', () => deleteCourse(c.id)) });
        return { title: en(c.title) || c.title,
          sub: coursePct(c) + '% · ' + (courseNextLine(c) || courseLine(c) || 'Course'), actions };
      }
      if (kind === 'daily') {
        const it = dailyItems().find(x => String(x.id) === String(id));
        if (!it) return null;
        const n = noteShape(it);
        const grade = remembered => () => {
          const sr = gradeNote(it.id, remembered);
          render();
          toast(sr ? 'Next review ' + shortDate(sr.due) : 'Reviewed');
        };
        return { title: n.term || it.title,
          sub: topicOf(it) + (srDue(it) ? ' · due now' : ' · next ' + shortDate(srOf(it).due)),
          actions: [
            { label: 'Open note', run: () => openViewer('daily', it.id) },
            { label: 'Review now', run: () => {
                S.quiz = { queue: [String(it.id)], i: 0, revealed: false };
                S.tab = 'daily'; render(); pageTop(true);
              } },
            { label: 'Remembered ✓', run: grade(true) },
            { label: 'Forgot', run: grade(false) },
            { label: 'Edit note', run: () => openSheet('daily', { mode: 'edit', id: it.id }) },
            { label: 'Delete note', danger: true,
              run: () => askDelete('note', () => deleteDaily(it.id), true) }
          ] };
      }
      if (kind === 'draft') {
        const d = drafts().find(x => String(x.id) === String(id));
        if (!d) return null;
        const actions = [
          { label: 'Open draft', run: () => openViewer('draft', d.id) },
          { label: 'Edit draft', run: () => openSheet('draft', { mode: 'edit', id: d.id }) }
        ];
        if (!d.taskId) actions.push({ label: 'Make task for today', run: () => draftToTask(d.id) });
        if (!d.courseId) actions.push({ label: 'Add as course', run: () => draftToCourse(d.id) });
        actions.push({ label: d.pinned ? 'Unpin' : 'Pin', run: () => toggleDraftPin(d.id) });
        actions.push({ label: d.archivedAt ? 'Restore draft'
            : (d.cat === 'Buy later' ? 'Mark bought' : 'Archive draft'),
          run: () => toggleDraftArchive(d.id) });
        actions.push({ label: 'Delete draft', danger: true,
          run: () => askDelete('draft', () => deleteDraft(d.id), true) });
        return { title: en(d.name) || 'Untitled',
          sub: (d.cat || 'Draft') + (d.archivedAt ? ' · archived' : '') +
            (d.note ? ' · ' + String(d.note).slice(0, 60) : ''), actions };
      }
      if (kind === 'app') {
        const a = apps().find(x => String(x.id) === String(id));
        if (!a) return null;
        const actions = [
          { label: 'Open application', run: () => openSheet('appView', { id: a.id }) },
          { label: 'Edit application', run: () => openSheet('app', { mode: 'edit', id: a.id }) },
          { label: 'Interview prep', run: () => startPrep(a.id) },
          { label: 'Status', chips: APP_STATUSES.map(st => ({
              label: st, on: statusKey(a.status) === statusKey(st),
              run: () => {
                a.status = st; a.u = Date.now(); save(); render();
                toast('Marked ' + st);
              } })) },
          { label: 'Delete application', danger: true,
            run: () => askDelete('application', () => deleteApp(a.id)) }
        ];
        return { title: a.title,
          sub: (a.status || 'Planned') + ' · Applied ' + shortDate(appApplied(a)) +
            ' · Follow up ' + shortDate(appFollowUp(a)), actions };
      }
      return null;
    };
    const openCtx = (kind, id) => {
      const menu = ctxMenuFor(kind, id);
      if (!menu) return false;
      ensureCtxEl();
      /* chips flatten into the same action list the click handler reads */
      ctxActions = [];
      const rows = menu.actions.map(act => {
        if (act.chips) {
          const chips = act.chips.map(chip => {
            ctxActions.push(chip);
            return `<button type="button" class="ctx-chip${chip.on ? ' on' : ''}" data-ctx-chip="${ctxActions.length - 1}" aria-pressed="${!!chip.on}">${esc(chip.label)}</button>`;
          }).join('');
          return `<div class="ctx-chips-row"><span>${esc(act.label)}</span><div class="ctx-chips">${chips}</div></div>`;
        }
        ctxActions.push(act);
        return `<button type="button" class="ctx-act${act.danger ? ' danger' : ''}" data-ctx-i="${ctxActions.length - 1}" role="menuitem">${esc(act.label)}</button>`;
      }).join('');
      ctxEl.querySelector('.ctx-menu').innerHTML =
        `<div class="ctx-preview"><b dir="auto">${esc(menu.title)}</b><small dir="auto">${esc(menu.sub)}</small></div>` + rows;
      ctxEl.hidden = false;
      document.body.classList.add('ctx-open');
      syncSystemBars();
      return true;
    };

    /* ── item 8: real pull-to-refresh. The duck rides a progress ring
       down with the pull, a tick at the threshold, then it spins
       while the actual refresh runs: sync when linked (awaited, with
       a timeout), otherwise a re-render plus health/widget refresh.
       Only the five list tabs; never over focus, settings or a sheet. ── */
    const ptrEl = document.createElement('div');
    ptrEl.className = 'ptr';
    ptrEl.setAttribute('aria-hidden', 'true');
    ptrEl.innerHTML = '<span class="ptr-ring"><svg viewBox="0 0 36 36">' +
      '<circle class="ptr-track" cx="18" cy="18" r="15.5"></circle>' +
      '<circle class="ptr-prog" cx="18" cy="18" r="15.5"></circle></svg>' +
      '<img src="assets/duck/duck-tired-alpha.webp" alt=""></span>';
    document.body.appendChild(ptrEl);
    const PTR_CIRC = 2 * Math.PI * 15.5;
    let ptrRefreshing = false;
    const pullEligible = () => REAL_TABS.includes(S.tab) && !S.sheet && !S.viewer &&
      !S.focusOpen && !S.prep && !S.quiz && window.scrollY <= 0 &&
      !document.body.classList.contains('kb-open') &&
      !document.body.classList.contains('ctx-open');
    const paintPtr = (damped, spinning) => {
      const progress = Math.min(1, damped / PTR_THRESHOLD);
      ptrEl.style.opacity = String(progress);
      ptrEl.style.transform = 'translate(-50%, ' + Math.round(damped * 0.9) + 'px)';
      ptrEl.classList.toggle('spinning', !!spinning);
      ptrEl.classList.toggle('ready', progress >= 1);
      const prog = ptrEl.querySelector('.ptr-prog');
      if (prog) {
        prog.style.strokeDasharray = PTR_CIRC.toFixed(1);
        prog.style.strokeDashoffset = (PTR_CIRC * (1 - progress)).toFixed(1);
      }
      const duck = ptrEl.querySelector('img');
      if (duck) duck.style.transform = 'rotate(' + Math.round(progress * 16 - 8) + 'deg) scale(' + (0.82 + progress * 0.18).toFixed(2) + ')';
      view.style.transform = damped > 0 ? 'translateY(' + damped.toFixed(1) + 'px)' : '';
    };
    const settlePtr = () => {
      view.classList.add('ptr-settle');
      ptrEl.classList.add('ptr-settle');
      paintPtr(0, false);
      setTimeout(() => {
        view.classList.remove('ptr-settle');
        ptrEl.classList.remove('ptr-settle');
        view.style.transform = '';
      }, 320);
    };
    const startPullRefresh = async () => {
      if (ptrRefreshing) return;
      ptrRefreshing = true;
      const began = Date.now();
      view.classList.add('ptr-settle');
      paintPtr(PTR_THRESHOLD + 4, true);
      setTimeout(() => view.classList.remove('ptr-settle'), 320);
      haptic('light');
      let timedOut = false;
      try {
        if (syncLinked()) {
          const waitSync = (async () => {
            if (syncBusy) {
              while (syncBusy && Date.now() - began < 10000) {
                await new Promise(res => setTimeout(res, 200));
              }
            } else {
              await syncNow();
            }
          })();
          timedOut = await Promise.race([
            waitSync.then(() => false).catch(() => false),
            new Promise(res => setTimeout(() => res(true), 10000))
          ]);
        } else {
          refreshFeed();
        }
        refreshHealth(true);
        writeWidgetSummary(true);
        render();
        haptic('success');
        toast(timedOut ? 'Still syncing…' : 'Up to date');
      } catch (e) {
        render();
        toast('Up to date');
      } finally {
        const left = Math.max(0, 500 - (Date.now() - began));
        setTimeout(() => { ptrRefreshing = false; settlePtr(); }, left);
      }
    };
    /* the old release-only fallback, kept for shells where pointer
       moves never arrive: same eligibility, same real refresh */
    let pullAt = 0;
    const pullRefresh = () => {
      if (Date.now() - pullAt < 800 || ptrRefreshing || !pullEligible()) return;
      pullAt = Date.now();
      startPullRefresh();
    };

    /* no text selection / touch callout on the chrome; a right-click
       on a course/note/draft/application opens its long-press menu,
       inputs, notes and anything marked copyable keep theirs */
    document.addEventListener('contextmenu', e => {
      const ctx = ctxTargetOf(e.target);
      if (ctx) { e.preventDefault(); haptic('medium'); openCtx(ctx.kind, ctx.id); return; }
      if (!isSelectable(e.target)) e.preventDefault();
    });
    document.addEventListener('dragstart', e => { if (!isSelectable(e.target)) e.preventDefault(); });

    /* park the current tab's scroll continuously, so any route away
       (tab, back, hash) can land back on the same pixels */
    let scrollTick = false;
    window.addEventListener('scroll', () => {
      if (g && g.long && g.mode !== 'ptr') { clearTimeout(g.long); g.long = null; }
      if (scrollTick) return;
      scrollTick = true;
      requestAnimationFrame(() => { scrollTick = false; tabMemory.save(S.tab, window.scrollY); });
    }, { passive: true });

    /* ── theme ripple + press state on every card, row and button ── */
    const PRESSABLE = 'button, [role="button"], a, .task-row, .course-row, .app-row, .daily-card, .note-card, .draft-card, .card, .ach-card, .act-card, .link-card, .week-card, .sum-card, .sum-tile, .tile, .data-row, .set-row-link, .notif-row, .hist-row, .missed-row, .today-row, .tpl-chip, .pill, .s-chip, .f-chip, .tab';
    document.addEventListener('pointerdown', e => {
      if (e.button > 0 || isSelectable(e.target)) return;
      const host = e.target.closest && e.target.closest(PRESSABLE);
      if (!host || host.disabled || host.getAttribute('aria-disabled') === 'true') return;
      host.classList.add('pressing');
      const clear = () => host.classList.remove('pressing');
      host.addEventListener('pointerup', clear, { once: true });
      host.addEventListener('pointercancel', clear, { once: true });
      host.addEventListener('pointerleave', clear, { once: true });
      if (prefersReduce() || host.matches('.notif')) return;   /* press state only, no ripple */
      if (getComputedStyle(host).position === 'static') host.classList.add('ripple-rel');
      const r = host.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const d = Math.max(r.width, r.height) * 2.2;
      const ink = document.createElement('span');
      ink.className = 'ripple-ink';
      ink.setAttribute('aria-hidden', 'true');
      ink.style.width = ink.style.height = d + 'px';
      ink.style.left = (e.clientX - r.left - d / 2) + 'px';
      ink.style.top = (e.clientY - r.top - d / 2) + 'px';
      host.classList.add('ripple-host');
      host.appendChild(ink);
      requestAnimationFrame(() => ink.classList.add('go'));
      setTimeout(() => ink.remove(), 560);
    }, { passive: true });

    /* ── task swipe / long-press / edge-back / pull-to-refresh ── */
    let g = null;
    const swipeFace = row => row && row.querySelector('.task-row');
    const paintSwipe = (row, dx, decision) => {
      const progress = Math.min(1, Math.abs(dx) / 72);
      row.style.setProperty('--swipe-progress', progress.toFixed(3));
      row.classList.toggle('reveal-done', dx > 0);
      row.classList.toggle('reveal-later', dx < 0);
      row.classList.toggle('swipe-done', decision === 'done');
      row.classList.toggle('swipe-later', decision === 'later');
    };
    const clearSwipe = row => {
      row.classList.remove('swipe-done', 'swipe-later', 'reveal-done', 'reveal-later');
      row.style.removeProperty('--swipe-progress');
      row.style.removeProperty('--swipe-face-h');
    };
    const snapRowBack = (row, vx) => {
      const face = swipeFace(row) || row;
      clearSwipe(row);
      if (prefersReduce()) { face.style.transform = ''; row.classList.remove('swiping'); return; }
      row.classList.add('snap');
      face.style.transitionDuration = snapDuration(vx) + 'ms';
      face.style.transform = '';
      setTimeout(() => { row.classList.remove('snap', 'swiping'); face.style.transitionDuration = ''; }, snapDuration(vx) + 30);
    };
    view.addEventListener('pointerdown', e => {
      if ((e.pointerType === 'mouse' && e.button !== 0) || isSelectable(e.target)) return;
      if (ptrRefreshing) return;
      const row = e.target.closest('.task');
      const ctx = row ? null : ctxTargetOf(e.target);
      const now = performance.now();
      g = {
        id: e.pointerId, x0: e.clientX, y0: e.clientY, row, mode: null, crossed: null,
        edge: e.clientX < 24, pull: pullEligible() && e.pointerType !== 'mouse',
        ptrCrossed: false,
        samples: [{ x: e.clientX, y: e.clientY, t: now }], long: null
      };
      if (row && !e.target.closest('button, a, input, textarea, select, .subs')) {
        const id = row.dataset.id;
        g.long = setTimeout(() => {
          if (!g || g.mode === 'swipe' || g.mode === 'ptr') return;
          g = null;
          suppressClickUntil = Date.now() + 450;
          suppressNextClick = true; setTimeout(() => { suppressNextClick = false; }, 1200);
          haptic('medium');
          S.openMenu = id; render();
        }, 450);
      } else if (ctx) {
        g.long = setTimeout(() => {
          if (!g || g.mode === 'swipe' || g.mode === 'ptr' || g.mode === 'scroll') return;
          g = null;
          suppressClickUntil = Date.now() + 450;
          suppressNextClick = true; setTimeout(() => { suppressNextClick = false; }, 1200);
          haptic('medium');
          openCtx(ctx.kind, ctx.id);
        }, 450);
      }
    }, { passive: true });
    view.addEventListener('pointermove', e => {
      if (!g || e.pointerId !== g.id) return;
      const dx = e.clientX - g.x0, dy = e.clientY - g.y0, now = performance.now();
      g.samples.push({ x: e.clientX, y: e.clientY, t: now });
      while (g.samples.length > 2 && now - g.samples[0].t > 160) g.samples.shift();
      if (Math.abs(dx) > 10 || Math.abs(dy) > 10) clearTimeout(g.long);
      if (!g.mode) {
        if (g.row && Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.2) {
          g.mode = 'swipe';
          g.row.classList.add('swiping');
          const face = swipeFace(g.row);
          if (face) g.row.style.setProperty('--swipe-face-h', face.offsetHeight + 'px');
          g.row.querySelectorAll('.ripple-ink').forEach(n => n.remove());
          try { g.row.setPointerCapture(e.pointerId); } catch (err) {}
        } else if (g.pull && dy > 12 && dy > Math.abs(dx) * 1.4) {
          g.mode = 'ptr';
          view.classList.remove('view-enter', 'nav-fwd', 'nav-back', 'nav-fade', 'enter');
        } else if (Math.abs(dy) > 12 && Math.abs(dy) >= Math.abs(dx)) g.mode = 'scroll';
      }
      if (g.mode === 'ptr') {
        const damped = ptrDamped(dy);
        paintPtr(damped, false);
        const crossed = damped >= PTR_THRESHOLD;
        if (crossed && !g.ptrCrossed) haptic('selection');
        g.ptrCrossed = crossed;
      }
      if (g.mode === 'swipe') {
        const vx = trailVelocity(g.samples, now).vx;
        const face = swipeFace(g.row) || g.row;
        face.style.transform = 'translateX(' + rubberBand(dx, 72, 52).toFixed(1) + 'px)';
        const decision = swipeDecision(dx, vx);
        paintSwipe(g.row, dx, decision);
        if (decision && decision !== g.crossed) haptic('selection');
        g.crossed = decision;
      }
    }, { passive: true });
    const finishViewGesture = (e, cancelled) => {
      if (!g || e.pointerId !== g.id) return;
      clearTimeout(g.long);
      const dx = e.clientX - g.x0, dy = e.clientY - g.y0;
      const v = trailVelocity(g.samples, performance.now());
      const row = g.row, mode = g.mode, edge = g.edge, pull = g.pull;
      g = null;
      if (mode === 'swipe' && row) {
        suppressClickUntil = Date.now() + 450;
        const decision = cancelled ? null : swipeDecision(dx, v.vx);
        const task = (store.tasks || []).find(x => x.id === row.dataset.id);
        if (!decision || !task || task.done) { snapRowBack(row, v.vx); return; }
        const act = () => {
          if (decision === 'done') { toggleTask(task.id); return; }
          const prevDate = task.date, prevCarried = task.carried, movedId = task.id;
          task.date = iso(addDays(parseISO(TODAY), 1)); task.u = Date.now();
          haptic('light'); save(); render();
          toastUndo('Moved to tomorrow', () => {
            const cur = store.tasks.find(x => x.id === movedId);
            if (cur) { cur.date = prevDate; if (prevCarried === undefined) delete cur.carried; else cur.carried = prevCarried; cur.u = Date.now(); }
            save(); render(); toast('Move undone');
          });
        };
        const face = swipeFace(row) || row;
        paintSwipe(row, dx, decision);
        if (prefersReduce() || !face.animate) { act(); return; }
        /* carry the card face out with the flick, leaving the action
           label revealed behind it, then do the action */
        const to = (decision === 'done' ? 1 : -1) * Math.max(150, row.offsetWidth * 0.45);
        const anim = face.animate(
          [{ transform: face.style.transform || 'translateX(0px)', opacity: 1 },
           { transform: 'translateX(' + to + 'px)', opacity: 0.35 }],
          { duration: 175, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'forwards' });
        let acted = false;
        const once = () => { if (!acted) { acted = true; act(); } };
        if (anim) anim.onfinish = once;
        setTimeout(once, 230);
        return;
      }
      if (mode === 'ptr') {
        suppressClickUntil = Date.now() + 450;
        suppressNextClick = true; setTimeout(() => { suppressNextClick = false; }, 1200);
        if (!cancelled && ptrDamped(dy) >= PTR_THRESHOLD) startPullRefresh();
        else settlePtr();
        return;
      }
      if (cancelled) return;
      if (edge && dx > 70 && Math.abs(dy) < 60) { suppressClickUntil = Date.now() + 450; goBack(); return; }
      if (pull && dy > 90 && Math.abs(dx) < 50 && window.scrollY <= 0) pullRefresh();
    };
    let touchPull = null;
    view.addEventListener('touchstart', e => {
      const t = e.touches[0];
      touchPull = pullEligible() ? { x: t.clientX, y: t.clientY } : null;
    }, { passive: true });
    view.addEventListener('touchend', e => {
      if (!touchPull) return;
      const t = e.changedTouches[0];
      const dx = t.clientX - touchPull.x, dy = t.clientY - touchPull.y;
      touchPull = null;
      if (dy > 90 && Math.abs(dx) < 50 && window.scrollY <= 0 &&
          !(g && (g.mode === 'swipe' || g.mode === 'ptr'))) pullRefresh();
    }, { passive: true });
    view.addEventListener('pointerup', e => finishViewGesture(e, false), { passive: true });
    view.addEventListener('pointercancel', e => finishViewGesture(e, true), { passive: true });

    /* ── sheet drag: grip / head / top edge, flick or distance to close.
       The centred goal dialog is excluded: its transform is its centring. ── */
    let sg = null;
    sheet.addEventListener('pointerdown', e => {
      if (sheet.hidden || sheet.classList.contains('dialog')) return;
      if ((e.pointerType === 'mouse' && e.button !== 0) || isSelectable(e.target)) return;
      if (e.target.closest('button, a, input, textarea, select')) return;
      const r = sheet.getBoundingClientRect();
      const inHandle = e.target.closest('.sheet-grip, .sheet-head') || (e.clientY - r.top) < 56;
      if (!inHandle) return;
      sg = { id: e.pointerId, y0: e.clientY, samples: [{ x: e.clientX, y: e.clientY, t: performance.now() }] };
      sheet.classList.add('dragging');
      try { sheet.setPointerCapture(e.pointerId); } catch (err) {}
    }, { passive: true });
    sheet.addEventListener('pointermove', e => {
      if (!sg || e.pointerId !== sg.id) return;
      const dy = e.clientY - sg.y0, now = performance.now();
      sg.samples.push({ x: e.clientX, y: e.clientY, t: now });
      while (sg.samples.length > 2 && now - sg.samples[0].t > 160) sg.samples.shift();
      /* 1:1 going down until it is most of the way out, rubber above rest */
      const shown = dy >= 0 ? rubberBand(dy, 260, 90) : rubberBand(dy, 0, 28);
      sheet.style.transform = 'translateY(' + shown.toFixed(1) + 'px)';
      if (scrim) scrim.style.opacity = String(1 - Math.min(0.55, Math.max(0, dy) / 420));
    }, { passive: true });
    const finishSheetGesture = (e, cancelled) => {
      if (!sg || e.pointerId !== sg.id) return;
      const dy = e.clientY - sg.y0;
      const vy = trailVelocity(sg.samples, performance.now()).vy;
      sg = null;
      sheet.classList.remove('dragging');
      if (!cancelled && sheetShouldClose(dy, vy)) {
        haptic('light');
        if (prefersReduce() || !sheet.animate) { closeSheet(); return; }
        const anim = sheet.animate(
          [{ transform: sheet.style.transform || 'translateY(0px)' },
           { transform: 'translateY(' + (sheet.offsetHeight + 40) + 'px)' }],
          { duration: 200, easing: 'cubic-bezier(.4,0,1,1)', fill: 'forwards' });
        if (scrim) scrim.style.opacity = '0';
        let closed = false;
        const once = () => { if (!closed) { closed = true; closeSheet(); } };
        if (anim) anim.onfinish = once;
        setTimeout(once, 260);
        return;
      }
      /* snap back to rest, caught at the speed the finger left it */
      sheet.classList.add('sheet-settle');
      sheet.style.transitionDuration = snapDuration(vy) + 'ms';
      sheet.style.transform = '';
      if (scrim) scrim.style.opacity = '';
      setTimeout(() => { sheet.classList.remove('sheet-settle'); sheet.style.transitionDuration = ''; }, snapDuration(vy) + 30);
    };
    sheet.addEventListener('pointerup', e => finishSheetGesture(e, false), { passive: true });
    sheet.addEventListener('pointercancel', e => finishSheetGesture(e, true), { passive: true });

    /* shared in from another app -> classify, then confirm before saving */
    try {
      const q = new URLSearchParams(location.search);
      const shared = { title: q.get('shared_title') || '', text: q.get('shared_text') || '', url: q.get('shared_url') || '' };
      if (shared.title || shared.text || shared.url) {
        history.replaceState(null, '', location.pathname + location.hash);
        setTimeout(() => openSharedIn(shared), 350);
      }
    } catch (e) {}
  })();

  /* native pack 2 boot: photos, widget, daily backup, share-in.
     Widget actions queued while closed are consumed before the first
     summary write (writes are held until then), and notification
     action types register before reminders are booked. */
  migratePhotos().catch(() => {});
  consumeWidgetPending();
  wireNotifActions();
  autoBackup();
  wireShareIn();
  if (running && !running.paused) scheduleFocusEnd();
  scheduleReminders();
  refreshHealth();
  refreshUsageStatus();
  refreshBubbleStatus();
  consumeBubbleNotes();
  dailyStateNotifs();
  if (running) sessionStateNotifs(false);
  if (breakRun) breakStateNotif();

  try { render(); } catch (e) { errLogAdd('render', (e && e.message) || e, '', 0, 0); paintSafeShell((e && e.message) || e); }
  setTimeout(() => { try { checkAchievements(); } catch (e) {} }, 1400);

  /* opening splash: duck + handwritten wordmark stays clearly visible
     for ~900ms minimum (250ms with reduced motion), then fades.
     The native splash used to cover the first 600ms while this faded
     instantly, so it was never seen. */
  (function dismissSplash() {
    const sp = document.getElementById('splash');
    if (!sp) return;
    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const minMs = reduce ? 250 : 900;
    const started = window.__splashAt || 0;
    const now = (window.performance && performance.now) ? performance.now() : Date.now();
    const wait = Math.max(0, minMs - (now - started));
    setTimeout(() => {
      requestAnimationFrame(() => {
        sp.classList.add('done');
        if (reduce) { sp.remove(); return; }
        sp.addEventListener('transitionend', () => sp.remove(), { once: true });
        setTimeout(() => sp.remove(), 600);
      });
    }, wait);
  })();
})();
