/* Two-client regression tests loading the real js/backend.js.
   Run: node tools/test-merge.js
   Each "client" is a fresh VM with its own localStorage; clients
   exchange syncDoc() objects through syncMerge(), exactly like
   the phone and the laptop do through the sync server. */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const backendSrc = fs.readFileSync(
  path.join(__dirname, '..', 'js', 'backend.js'), 'utf8');

function makeClient(seed) {
  const map = new Map(Object.entries(seed || {}));
  map.set('wia.wiped.2.3.55', '1');
  const localStorage = {
    getItem: k => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: k => map.delete(k),
    key: i => [...map.keys()][i] || null,
    get length() { return map.size; }
  };
  function el() {
    const e = {
      children: [], style: {}, dataset: {}, className: '',
      innerHTML: '', textContent: '', value: '', checked: false,
      classList: {
        _s: new Set(),
        add(c) { this._s.add(c); }, remove(c) { this._s.delete(c); },
        toggle(c, f) { if (f) this._s.add(c); else this._s.delete(c); },
        contains(c) { return this._s.has(c); }
      },
      querySelector: () => null, querySelectorAll: () => [],
      closest: () => null, addEventListener() {}, removeEventListener() {},
      appendChild(c) { return c; }, remove() {}, setAttribute() {},
      getAttribute: () => null, removeAttribute() {},
      getBoundingClientRect: () => ({ top: 0, left: 0, width: 0, height: 0 }),
      scrollIntoView() {}, focus() {}, blur() {}, click() {}
    };
    return e;
  }
  const document = {
    querySelector: () => null, querySelectorAll: () => [],
    getElementById: () => null, createElement: () => el(),
    body: el(), documentElement: el(), head: el(),
    addEventListener() {}, removeEventListener() {},
    hidden: false, visibilityState: 'visible', activeElement: null,
    title: ''
  };
  const ctx = {
    console, localStorage, sessionStorage: localStorage, document,
    navigator: { onLine: true, userAgent: 'node-test', vibrate() {} },
    location: { hash: '', href: 'http://localhost/', search: '',
      pathname: '/', origin: 'http://localhost', reload() {} },
    history: { replaceState() {}, pushState() {}, back() {} },
    screen: { width: 412, height: 915 }, innerWidth: 412, innerHeight: 915,
    devicePixelRatio: 2,
    setTimeout: (fn, ms) => { const t = setTimeout(fn, Math.min(ms || 0, 5)); t.unref(); return t; },
    clearTimeout, setInterval: () => 0, clearInterval() {},
    requestAnimationFrame: () => 0, cancelAnimationFrame() {},
    matchMedia: () => ({ matches: false, addEventListener() {}, addListener() {} }),
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
    MutationObserver: class { observe() {} disconnect() {} },
    IntersectionObserver: class { observe() {} disconnect() {} },
    ResizeObserver: class { observe() {} disconnect() {} },
    fetch: () => Promise.reject(new Error('offline in tests')),
    WebSocket: class { constructor() { throw new Error('no socket in tests'); } },
    URL, URLSearchParams, TextEncoder, TextDecoder, Blob, FileReader: class {},
    addEventListener() {}, removeEventListener() {},
    dispatchEvent() {}, scrollTo() {}, alert() {}, confirm: () => true,
    FLOW_VERSION: { app: 'test', date: '2027-01-01', changelog: [] },
    Capacitor: { isNativePlatform: () => false, Plugins: {
      FocusLive: {
        queue: [], started: [], stopped: [],
        consumeAction() { return Promise.resolve(this.queue.shift() || {}); },
        clearAction() {}, start(a) { this.started.push(a); },
        stop(a) { this.stopped.push(a); }, sync() {}
      }
    } }
  };
  ctx.window = ctx;
  ctx.self = ctx;
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(backendSrc, ctx, { filename: 'backend.js' });
  const B = ctx.__wiaBackend;
  if (!B || !B._test) throw new Error('backend did not expose _test');
  return { ctx, B, T: B._test, store: B.store(), map,
    fl: ctx.Capacitor.Plugins.FocusLive };
}

let passed = 0, failed = 0;
function ok(cond, name) {
  if (cond) { passed++; console.log('  ok  ' + name); }
  else { failed++; console.log('FAIL  ' + name); }
}
function section(name) { console.log('\n' + name); }
const clone = o => JSON.parse(JSON.stringify(o));
const DAY = 86400000;
function keyOf(d) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0')
    + '-' + String(d.getDate()).padStart(2, '0');
}

/* ── A: native sessionId contract ─────────────────────────── */
section('A native contract');
async function sectionA() {
  const c = makeClient();
  const now = Date.now();
  c.store.live = { id: 'live-A', taskId: '', title: 'Free focus',
    startedAt: now - 60000, totalMs: 25 * 60000, paused: false,
    pausedAccum: 0, pausedAt: 0, segments: [], segStartElapsed: 0,
    runs: [{ from: now - 60000, to: 0 }] };
  const tick = () => new Promise(r => setImmediate(r));
  c.fl.queue.push({ action: 'pause', sessionId: 'live-OLD',
    svcPaused: true, pendingAt: now });
  c.T.consumeNativeFocusAction(); await tick();
  ok(c.store.live && !c.store.live.paused,
    'stale sessionId action dropped');
  c.fl.queue.push({ action: 'pause', sessionId: 'break:123',
    svcPaused: true, pendingAt: now });
  c.T.consumeNativeFocusAction(); await tick();
  ok(c.store.live && !c.store.live.paused,
    'break sessionId action dropped');
  c.fl.queue.push({ action: 'pause', sessionId: 'live-A',
    svcPaused: true, pauseStartedAt: now, pendingAt: now });
  c.T.consumeNativeFocusAction(); await tick();
  ok(c.store.live && c.store.live.paused,
    'matching sessionId action applies');
  ok(c.store.live.runs[0].to > 0, 'pause closes the wall run');
  c.T.nativeFocusStart(true);
  ok(c.fl.started.length && c.fl.started[c.fl.started.length - 1].sessionId === 'live-A',
    'nativeFocusStart carries sessionId');
  c.store.live.paused = false; c.store.live.pausedAt = 0;
  c.store.live.startedAt = now - 10 * 3600000;
  ok(c.T.liveElapsedSecs() === 25 * 60, 'liveElapsed capped at totalMs');
}

/* ── B: wall runs, segments, deterministic rows ───────────── */
section('B sessions');
{
  const c = makeClient();
  /* pause across midnight: run 23:50-23:59, paused, resume 00:10-00:20 */
  const d1 = new Date(); d1.setHours(23, 50, 0, 0);
  const t0 = d1.getTime();
  const live = { id: 'live-mid', taskId: 'task1', title: 'Night',
    startedAt: t0, totalMs: 20 * 60000, paused: false,
    pausedAccum: 11 * 60000, pausedAt: 0,
    segments: [{ taskId: 'task1', from: 0, to: 19 * 60 }],
    segStartElapsed: 19 * 60,
    runs: [{ from: t0, to: t0 + 9 * 60000 },
           { from: t0 + 20 * 60000, to: t0 + 30 * 60000 }] };
  c.T.commitSession(clone(live), 19 * 60);
  const rows = c.store.sessions.filter(s => s.id.indexOf('s-live-mid') === 0);
  const total = rows.reduce((a, s) => a + s.secs, 0);
  ok(total === 19 * 60, 'chunk secs sum to credited secs (' + total + ')');
  const day1 = keyOf(new Date(t0));
  const day2 = keyOf(new Date(t0 + 30 * 60000));
  const onDay1 = rows.filter(s => s.date === day1)
    .reduce((a, s) => a + s.secs, 0);
  const onDay2 = rows.filter(s => s.date === day2)
    .reduce((a, s) => a + s.secs, 0);
  ok(day1 !== day2 && onDay1 === 9 * 60 && onDay2 === 10 * 60,
    'pause-across-midnight attribution 9m/10m (' + onDay1 + '/' + onDay2 + ')');
  ok(rows.every((s, i) => s.id === 's-live-mid' + (i ? '-' + i : '')),
    'deterministic chunk ids');
  /* re-commit is idempotent */
  const before = c.store.sessions.length;
  c.T.commitSession(clone(live), 19 * 60);
  ok(c.store.sessions.length === before, 're-commit adds no rows');
  /* overlapping segments never double count */
  const live2 = { id: 'live-seg', taskId: 'a', title: 'Seg',
    startedAt: Date.now() - 600000, totalMs: 600000, paused: false,
    pausedAccum: 0, pausedAt: 0,
    segments: [{ taskId: 'a', from: 0, to: 600 },
               { taskId: 'b', from: 0, to: 600 }],
    segStartElapsed: 600,
    runs: [{ from: Date.now() - 600000, to: Date.now() }] };
  c.T.commitSession(live2, 600);
  const segTotal = c.store.sessions
    .filter(s => s.id.indexOf('s-live-seg') === 0)
    .reduce((a, s) => a + s.secs, 0);
  ok(segTotal === 600, 'overlapping segments partition capped (' + segTotal + ')');
  /* 20s threshold */
  const live3 = Object.assign(clone(live2), { id: 'live-tiny' });
  c.T.commitSession(live3, 19);
  ok(!c.store.sessions.some(s => s.id === 's-live-tiny'),
    'under 20s not banked');
  /* DST-safe overlap: a 23h or 25h day still counts fully */
  const spring = new Date(2027, 2, 14, 0, 0, 0, 0); /* US DST spring */
  const secs = c.T.overlapSecs(spring.getTime(),
    spring.getTime() + 30 * 3600000, keyOf(spring));
  const dayLen = (new Date(2027, 2, 15) - spring) / 1000;
  ok(secs === dayLen, 'overlapSecs uses next local midnight');
}

/* ── B: synced break ──────────────────────────────────────── */
section('B synced break');
{
  const a = makeClient(), b = makeClient();
  const br = a.T.startBreak('short', 5);
  ok(br && br.endsAt > Date.now(), 'startBreak creates synced break');
  b.T.syncMerge(clone(a.T.syncDoc()));
  ok(b.store.break && b.store.break.id === br.id,
    'break arrives on the other client');
  /* starting a session clears it everywhere */
  b.store.live = { id: 'live-b', taskId: '', title: 'F',
    startedAt: Date.now(), totalMs: 1500000, paused: false,
    pausedAccum: 0, pausedAt: 0, segments: [], segStartElapsed: 0,
    runs: [{ from: Date.now(), to: 0 }] };
  b.T.clearBreak();
  a.T.syncMerge(clone(b.T.syncDoc()));
  ok(!a.store.break, 'clearBreak propagates');
  /* expired break settles once, ping flag sticks */
  const c = makeClient();
  c.store.break = { id: 'break-x', kind: 'short',
    startedAt: Date.now() - 6 * 60000, totalMs: 300000,
    endsAt: Date.now() - 60000 };
  c.store.breakU = Date.now();
  const first = c.T.settleBreak();
  ok(first === true && !c.store.break
    && c.store.breakPinged === 'break-x', 'expired break settles + pinged');
  ok(c.T.settleBreak() === false, 'second settle is a no-op');
}

/* ── B/C: stale paused loses; merge loser 20s ─────────────── */
section('B live merge');
{
  const a = makeClient(), b = makeClient();
  const now = Date.now();
  a.store.live = { id: 'live-stale', taskId: '', title: 'Old',
    startedAt: now - 5 * 3600000, totalMs: 25 * 60000, paused: true,
    pausedAt: now - 3 * 3600000, pausedAccum: 0, segments: [],
    segStartElapsed: 300,
    runs: [{ from: now - 5 * 3600000, to: now - 5 * 3600000 + 300000 }] };
  a.store.liveU = now;
  b.store.live = { id: 'live-fresh', taskId: '', title: 'New',
    startedAt: now - 120000, totalMs: 25 * 60000, paused: false,
    pausedAt: 0, pausedAccum: 0, segments: [], segStartElapsed: 0,
    runs: [{ from: now - 120000, to: 0 }] };
  b.store.liveU = now + 1000;
  a.T.syncMerge(clone(b.T.syncDoc()));
  ok(a.store.live && a.store.live.id === 'live-fresh',
    'forgotten paused session loses to newer running one');
  const banked = a.store.sessions
    .filter(s => s.id.indexOf('s-live-stale') === 0)
    .reduce((x, s) => x + s.secs, 0);
  ok(banked >= 20 && banked <= 300,
    'merge loser banked at 20s threshold (' + banked + 's)');
}

/* ── D: merge tie-breaks and resurrection ─────────────────── */
section('D merge');
{
  const a = makeClient(), b = makeClient();
  const stamp = Date.now() - 100000;
  const tA = { id: 't1', title: 'From A', notes: '', date: '2027-01-02',
    est: 25, prio: 'normal', done: false, u: stamp, schedU: stamp };
  const tB = { id: 't1', title: 'From B', notes: 'note', date: '2027-01-03',
    est: 50, prio: 'high', done: false, u: stamp, schedU: stamp };
  const m1 = a.T.mergeTask(clone(tA), clone(tB));
  const m2 = b.T.mergeTask(clone(tB), clone(tA));
  ok(m1.title === m2.title && m1.date === m2.date,
    'equal-stamp task: both sides pick the same winner');
  /* explicit empty wins when newer */
  const newer = Object.assign(clone(tA), { notes: '', u: stamp + 5000 });
  const older = Object.assign(clone(tA), { notes: 'keep me?', u: stamp });
  ok(a.T.mergeTask(clone(newer), clone(older)).notes === '',
    'explicitly cleared notes stay cleared');
  /* duplicate lesson titles both survive */
  const course = { id: 'c1', title: 'Course', u: stamp, metaU: stamp,
    orderU: stamp, items: [
      { id: 'l1', title: 'Intro', done: false, u: stamp },
      { id: 'l2', title: 'Intro', done: true, u: stamp }] };
  const merged = a.T.mergeCourse(clone(course), clone(course));
  ok(merged.items.length === 2, 'duplicate lesson titles kept');
  /* explicit deletion of a done lesson honoured */
  const delCourse = clone(course);
  delCourse.itemDel = { l2: stamp + 9000 };
  delCourse.items = [clone(course.items[0])];
  const afterDel = a.T.mergeCourse(clone(course), delCourse);
  ok(!afterDel.items.some(i => i.id === 'l2'),
    'done lesson explicit deletion honoured');
  /* future stamps clamped */
  const future = { tasks: [{ id: 'tx', u: Date.now() + 365 * DAY }],
    del: { ty: Date.now() + 365 * DAY }, setU: { sessionMin: Date.now() + 365 * DAY } };
  a.T.clampRemoteStamps(future, 0);
  ok(future.tasks[0].u < Date.now() + DAY
    && future.del.ty < Date.now() + DAY
    && future.setU.sessionMin < Date.now() + DAY,
    'future stamps clamped incl tombstones/setU');
  /* SR concurrent grades */
  const noteA = { id: 'n1', title: 'w', u: stamp,
    sr: { due: '2027-01-02', interval: 6, ease: 2.5, reps: 3,
      lapses: 1, reviews: 5, last: '2027-01-01', u: stamp } };
  const noteB = { id: 'n1', title: 'w', u: stamp,
    sr: { due: '2027-01-02', interval: 1, ease: 2.3, reps: 0,
      lapses: 2, reviews: 5, last: '2027-01-01', u: stamp,
      mistake: true, mistakeAt: stamp } };
  const noteM = a.T.mergeDailyItem(clone(noteA), clone(noteB));
  ok(noteM.sr.reviews === 5 && noteM.sr.lapses === 2
    && noteM.sr.mistake === true && noteM.sr.interval <= 7,
    'SR concurrent grade: max counters, mistake sticky');
  /* double grade same day guard */
  const note = { id: 'n2', title: 'x',
    sr: { due: keyOf(new Date()), interval: 1, ease: 2.5, reps: 1,
      lapses: 0, reviews: 1, last: keyOf(new Date()) } };
  const graded = a.T.gradeNote(note, 'good');
  ok(graded === false && note.sr.reviews === 1,
    'double grade same day refused');
  /* trackerSig sees status/title */
  ok(a.T.trackerSig([{ id: 'a', appliedDate: '2027-01-01',
        status: 'Applied', title: 'X' }])
      !== a.T.trackerSig([{ id: 'a', appliedDate: '2027-01-01',
        status: 'Interview', title: 'X' }]),
    'trackerSig includes status');
}

/* ── D: rotation never mutates on automatic pass ──────────── */
section('D rotation');
{
  const c = makeClient();
  const today = keyOf(new Date(Date.now() - 6 * 3600000));
  c.store.courses = [{ id: 'rot1', title: 'Book', rotation: true,
    rotEst: 25, rotPrio: 'normal', u: 1, metaU: 1, items: [
      { id: 'l1', title: 'Chapter 1', done: false, u: 1 }] }];
  c.store.tasks = [{ id: 'rt1', title: 'Book: Chapter 1', courseId: 'rot1',
    lessonId: 'l1', date: '2020-01-01', est: 99, prio: 'high',
    done: false, u: 5, schedU: Date.now(), rotU: 1 }];
  c.T.ensureRotation(false);
  const t = c.store.tasks.find(x => x.id === 'rt1');
  ok(t && t.date === '2020-01-01' && t.est === 99,
    'automatic rotation pass does not mutate existing task');
  /* future-dated duplicate survives the sweep */
  c.store.tasks.push({ id: 'rt2', title: 'Book: Chapter 1',
    courseId: 'rot1', lessonId: 'l1',
    date: keyOf(new Date(Date.now() + 3 * DAY)), est: 25,
    done: false, u: 5 });
  c.T.ensureRotation(false);
  ok(c.store.tasks.some(x => x.id === 'rt2'),
    'future-dated rotation task not swept');
}

/* ── D: draft categories, prefs stamps, import ────────────── */
section('D drafts/import');
{
  const a = makeClient(), b = makeClient();
  a.store.settings.draftCats = ['MyCatX'];
  a.store.setU = a.store.setU || {};
  a.store.setU.draftCats = Date.now() - 10000;
  b.T.syncMerge(clone(a.T.syncDoc()));
  ok(b.T.draftCats().indexOf('MyCatX') >= 0, 'custom draft cat syncs');
  ok(b.T.deleteDraftCat('MyCatX') === true, 'custom draft cat deletable');
  a.T.syncMerge(clone(b.T.syncDoc()));
  ok(a.T.draftCats().indexOf('MyCatX') < 0,
    'draft cat deletion propagates (tombstone)');
  /* import twice dedupes */
  const c = makeClient();
  const backup = JSON.stringify({
    tasks: [{ title: 'Old task', date: '2026-12-01' }],
    drafts: ['An idea'], journal: 'hello' });
  c.T.restoreFromText(backup, 'test');
  const n1 = c.B.store().tasks.length + c.B.store().drafts.length;
  c.T.restoreFromText(backup, 'test');
  const n2 = c.B.store().tasks.length + c.B.store().drafts.length;
  ok(n1 === n2, 're-import dedupes (' + n1 + ' -> ' + n2 + ')');
}

/* ── D: achievements earned + freezes ─────────────────────── */
section('D achievements/freezes');
{
  const c = makeClient();
  /* 7 studied days ending yesterday -> one freeze earned */
  c.store.sessions = [];
  for (let i = 1; i <= 7; i++) {
    const d = new Date(Date.now() - i * DAY);
    c.store.sessions.push({ id: 's-f' + i, date: keyOf(d),
      secs: 3 * 3600, start: d.getTime(), u: d.getTime() });
  }
  c.store.frzSettled = ''; c.store.frzAwarded = 0;
  c.T.settleFreezes();
  ok((c.store.freezes || 0) >= 1,
    'freeze awarded for 7-day streak (bank=' + c.store.freezes + ')');
  const list = c.T.achievements();
  const earnedBefore = Object.keys(c.store.achievements.earned || {}).length;
  ok(list.some(x => x.earned) && earnedBefore > 0,
    'earned achievements persisted');
  c.store.sessions = [];
  const list2 = c.T.achievements();
  ok(list2.some(x => x.earned),
    'earned achievement never lost when data drops');
  /* missed day spends a freeze instead of breaking the run */
  const c2 = makeClient();
  c2.store.freezes = 1; c2.store.frzAwarded = 1;
  c2.store.frzRun = 7;
  c2.store.frzRunDay = keyOf(new Date(Date.now() - 2 * DAY));
  c2.store.frzSettled = keyOf(new Date(Date.now() - 2 * DAY));
  c2.store.frozen = []; c2.store.frzLog = [];
  c2.T.settleFreezes();
  const yday = keyOf(new Date(Date.now() - DAY));
  ok(c2.store.frozen.indexOf(yday) >= 0
    && c2.store.freezes === 0,
    'missed day spends a freeze automatically');
}

/* ── C: settings equal-stamp tie-break two clients ────────── */
section('C settings tie-break');
{
  const a = makeClient(), b = makeClient();
  const stamp = Date.now() - 50000;
  a.store.settings.sessionMin = 25;
  b.store.settings.sessionMin = 50;
  a.store.setU = { sessionMin: stamp };
  b.store.setU = { sessionMin: stamp };
  const docA = clone(a.T.syncDoc()), docB = clone(b.T.syncDoc());
  a.T.syncMerge(clone(docB));
  b.T.syncMerge(clone(docA));
  ok(a.store.settings.sessionMin === b.store.settings.sessionMin,
    'equal-stamp setting converges (' + a.store.settings.sessionMin + ')');
}


/* ── E: daily three in parallel (corrected 2027-01-02) ─────
   3 slots Book/CCNA/MCSA. Finish 1, day closes -> next day the
   2 unfinished roll in untouched AND the finished source drops
   its next task automatically. Finish 1 today -> no same-day
   refill. Bring new tasks only once ALL of today's are done. */
section('E daily three parallel');
{
  const today = keyOf(new Date(Date.now() - 6 * 3600000));
  const shift = (key, n) => {
    const q = key.split('-');
    return keyOf(new Date(+q[0], +q[1] - 1, +q[2] + n));
  };
  const yesterday = shift(today, -1);
  function dailyClient() {
    const c = makeClient();
    const lessons = p => [1, 2, 3, 4].map(i => ({
      id: p + i, title: 'Lesson ' + i, done: false, u: 1 }));
    c.store.items.courses = [
      { id: 'book1', title: 'Book', type: 'book', dailyTrack: 0,
        created: 1, u: 1, metaU: 1, pagesDone: 0, pagesTotal: 100,
        bookPace: 8, items: [] },
      { id: 'ccna1', title: 'CCNA', dailyTrack: 1, created: 2,
        u: 1, metaU: 1, items: lessons('cl') },
      { id: 'mcsa1', title: 'MCSA', dailyTrack: 2, created: 3,
        u: 1, metaU: 1, items: lessons('ml') }
    ];
    c.store.dailySetAt = Date.now() - DAY;
    c.store.threeSrcMarked = 1;
    c.store.tasks = [];
    return c;
  }
  function rot(id, course, item, title, date, done, doneDate) {
    return { id, title, tag: course === 'book1' ? 'Book'
        : course.toUpperCase().replace('1', ''),
      date, notes: '', done: !!done, doneDate: doneDate || null,
      doneAt: done ? Date.now() - DAY : null, subs: [], prio: 'medium',
      est: 25, repeat: 'never', src: 'daily-rotation',
      trackCourseId: course, trackItemId: item || '',
      created: Date.now() - DAY, u: Date.now() - DAY };
  }
  /* B.store() fresh each time: syncMerge may replace the store
     object, and the captured c.store would go stale */
  const openRot = c => c.B.store().tasks.filter(
    t => t.src === 'daily-rotation' && !t.done && !t.parked);
  const byCourse = (c, id) => openRot(c).find(t => t.trackCourseId === id);

  /* his scenario: 3 yesterday, 1 finished, day closed */
  {
    const c = dailyClient();
    c.store.items.courses[1].items[0].done = true;
    c.store.tasks = [
      rot('rot-book1-p1', 'book1', '', 'Book — pages 1–8', yesterday),
      rot('rot-ccna1-cl1', 'ccna1', 'cl1', 'CCNA — Lesson 1',
        yesterday, true, yesterday),
      rot('rot-mcsa1-ml1', 'mcsa1', 'ml1', 'MCSA — Lesson 1', yesterday),
      { id: 'manual1', title: 'Manual thing', date: yesterday,
        done: false, u: 7, est: 10, prio: 'low' }
    ];
    c.T.ensureRotation();
    const open = openRot(c);
    ok(open.length === 3,
      'next day: 2 rolled + 1 new = 3 open (' + open.length + ')');
    ok(byCourse(c, 'book1').id === 'rot-book1-p1'
      && byCourse(c, 'book1').date === yesterday
      && byCourse(c, 'mcsa1').id === 'rot-mcsa1-ml1'
      && byCourse(c, 'mcsa1').date === yesterday,
      'unfinished two roll in untouched (same id, same date)');
    const fresh = byCourse(c, 'ccna1');
    ok(fresh && fresh.id === 'rot-ccna1-cl2' && fresh.date === today,
      'finished source drops its next lesson today');
    const manual = c.store.tasks.find(t => t.id === 'manual1');
    ok(manual && manual.date === yesterday && !manual.done,
      'manual task never touched');
    c.T.ensureRotation();
    ok(openRot(c).length === 3
      && new Set(openRot(c).map(t => t.id)).size === 3,
      'second automatic pass creates no duplicate');
  }

  /* finished 2 days ago, app opened late: refill once */
  {
    const c = dailyClient();
    const twoAgo = shift(today, -2);
    c.store.items.courses[1].items[0].done = true;
    c.store.tasks = [
      rot('rot-book1-p1', 'book1', '', 'Book — pages 1–8', today),
      rot('rot-ccna1-cl1', 'ccna1', 'cl1', 'CCNA — Lesson 1',
        twoAgo, true, twoAgo),
      rot('rot-mcsa1-ml1', 'mcsa1', 'ml1', 'MCSA — Lesson 1', today)
    ];
    c.T.ensureRotation(); c.T.ensureRotation();
    ok(openRot(c).length === 3
      && byCourse(c, 'ccna1').id === 'rot-ccna1-cl2',
      'slot finished 2 days ago refills exactly once');
  }

  /* slot missing entirely fills even beside open slots */
  {
    const c = dailyClient();
    c.store.tasks = [
      rot('rot-book1-p1', 'book1', '', 'Book — pages 1–8', today),
      rot('rot-mcsa1-ml1', 'mcsa1', 'ml1', 'MCSA — Lesson 1', today)
    ];
    c.T.ensureRotation();
    ok(openRot(c).length === 3 && byCourse(c, 'ccna1'),
      'missing slot fills automatically');
  }

  /* finish 1 today: no early refill, Bring refused */
  {
    const c = dailyClient();
    c.store.items.courses[1].items[0].done = true;
    c.store.tasks = [
      rot('rot-book1-p1', 'book1', '', 'Book — pages 1–8', today),
      rot('rot-ccna1-cl1', 'ccna1', 'cl1', 'CCNA — Lesson 1',
        today, true, today),
      rot('rot-mcsa1-ml1', 'mcsa1', 'ml1', 'MCSA — Lesson 1', today)
    ];
    c.T.ensureRotation();
    ok(openRot(c).length === 2 && !byCourse(c, 'ccna1'),
      'finished today: slot stays empty today');
    const brought = c.B.bringDailyTasks();
    ok(brought === 0 && openRot(c).length === 2,
      'Bring with daily tasks still open fills nothing');
  }

  /* postponed slot: no twin, Bring refused */
  {
    const c = dailyClient();
    const tomorrow = shift(today, 1);
    c.store.tasks = [
      rot('rot-book1-p1', 'book1', '', 'Book — pages 1–8', today),
      rot('rot-ccna1-cl1', 'ccna1', 'cl1', 'CCNA — Lesson 1', tomorrow),
      rot('rot-mcsa1-ml1', 'mcsa1', 'ml1', 'MCSA — Lesson 1', today)
    ];
    c.store.tasks[1].schedU = Date.now();
    c.T.ensureRotation();
    ok(openRot(c).length === 3
      && byCourse(c, 'ccna1').date === tomorrow,
      'postponed daily task keeps his date, no twin created');
    ok(c.B.bringDailyTasks() === 0 && openRot(c).length === 3,
      'Bring refused while a daily task is postponed open');
  }

  /* finish ALL today + Bring = 3 new; cycle repeats */
  {
    const c = dailyClient();
    c.store.items.courses[0].pagesDone = 8;
    c.store.items.courses[1].items[0].done = true;
    c.store.items.courses[2].items[0].done = true;
    c.store.tasks = [
      rot('rot-book1-p1', 'book1', '', 'Book — pages 1–8',
        today, true, today),
      rot('rot-ccna1-cl1', 'ccna1', 'cl1', 'CCNA — Lesson 1',
        today, true, today),
      rot('rot-mcsa1-ml1', 'mcsa1', 'ml1', 'MCSA — Lesson 1',
        today, true, today)
    ];
    c.T.ensureRotation();
    ok(openRot(c).length === 0,
      'all finished today: automatic pass refills nothing');
    ok(c.B.bringDailyTasks() === 3 && openRot(c).length === 3
      && byCourse(c, 'ccna1').id === 'rot-ccna1-cl2'
      && byCourse(c, 'mcsa1').id === 'rot-mcsa1-ml2'
      && byCourse(c, 'book1').id === 'rot-book1-p9',
      'finish all + Bring = 3 new next lessons same day');
    /* finish one of the new set: Bring refused again */
    const ccna = byCourse(c, 'ccna1');
    ccna.done = true; ccna.doneDate = today; ccna.doneAt = Date.now();
    c.store.items.courses[1].items[1].done = true;
    ok(c.B.bringDailyTasks() === 0 && openRot(c).length === 2,
      'one of new set finished: Bring refused until all done');
    openRot(c).forEach(t => {
      t.done = true; t.doneDate = today; t.doneAt = Date.now();
    });
    c.store.items.courses[0].pagesDone = 16;
    c.store.items.courses[2].items[1].done = true;
    ok(c.B.bringDailyTasks() === 3 && openRot(c).length === 3
      && byCourse(c, 'ccna1').id === 'rot-ccna1-cl3',
      'finish all again + Bring = next 3 again');
  }

  /* two clients roll over independently, then sync: no dupes */
  {
    const a = dailyClient();
    a.store.items.courses[1].items[0].done = true;
    a.store.items.courses[1].items[0].u = Date.now() - DAY;
    a.store.tasks = [
      rot('rot-book1-p1', 'book1', '', 'Book — pages 1–8', yesterday),
      rot('rot-ccna1-cl1', 'ccna1', 'cl1', 'CCNA — Lesson 1',
        yesterday, true, yesterday),
      rot('rot-mcsa1-ml1', 'mcsa1', 'ml1', 'MCSA — Lesson 1', yesterday)
    ];
    const b = makeClient();
    b.T.syncMerge(clone(a.T.syncDoc()));
    a.T.ensureRotation();
    b.T.ensureRotation();
    const docA = clone(a.T.syncDoc()), docB = clone(b.T.syncDoc());
    a.T.syncMerge(clone(docB));
    b.T.syncMerge(clone(docA));
    a.T.ensureRotation(); b.T.ensureRotation();
    [a, b].forEach((c, i) => {
      const open = openRot(c);
      ok(open.length === 3
        && new Set(open.map(t => t.id)).size === 3
        && open.some(t => t.id === 'rot-ccna1-cl2')
        && !open.some(t => t.id === 'rot-ccna1-cl1'),
        'client ' + (i ? 'B' : 'A')
          + ' after sync: exactly 3, no duplicate/resurrection');
    });
  }
}

/* ── G: update popup gating (his call 2027-01-02) ──────────
   Paused session: popup may show, minutes already recorded.
   Running session: popup still deferred. Paused state must
   survive the OTA reload exactly and resume without
   double-counting the paused wall time. */
section('G update popup vs paused session');
{
  const c = makeClient();
  const now = Date.now();
  c.store.tasks = [{ id: 'task-g', title: 'CCNA — Lesson 2',
    date: keyOf(new Date()), done: false, subs: [] }];
  c.store.live = { id: 'live-G', taskId: 'task-g',
    title: 'CCNA — Lesson 2', startedAt: now - 10 * 60000,
    totalMs: 25 * 60000, paused: false, pausedAccum: 0, pausedAt: 0,
    segments: [], segStartElapsed: 0,
    runs: [{ from: now - 10 * 60000, to: 0 }] };
  ok(c.T.liveElapsedSecs() === 600 && c.T.liveLeftSecs() === 900,
    'running: 10:00 elapsed, 15:00 left');
  ok(c.T.updBlocked() === true,
    'popup blocked while session is RUNNING');
  c.T.pauseFocus();
  ok(c.store.live.paused === true, 'pauseFocus pauses the session');
  ok(c.T.updBlocked() === false,
    'popup allowed while session is PAUSED');
  /* other deferrals still hold over a paused session */
  c.ctx.document.activeElement = { tagName: 'INPUT' };
  ok(c.T.updBlocked() === true, 'typing still defers the popup');
  c.ctx.document.activeElement = null;
  const realQS = c.ctx.document.querySelector;
  c.ctx.document.querySelector = () => ({});
  ok(c.T.updBlocked() === true, 'open sheet still defers the popup');
  c.ctx.document.querySelector = realQS;
  ok(c.T.updBlocked() === false, 'paused + idle: popup free to show');

  /* simulated OTA reload: new client booting from the exact
     persisted localStorage the update reload would read */
  c.T.flushSave();
  const seed = Object.fromEntries(c.map);
  const d = makeClient(seed);
  ok(d.store.live && d.store.live.id === 'live-G'
    && d.store.live.paused === true
    && d.store.live.taskId === 'task-g',
    'after reload: same session, still paused, task link intact');
  ok(d.T.liveElapsedSecs() === 600 && d.T.liveLeftSecs() === 900,
    'after reload: elapsed/remaining exactly preserved');
  ok(d.T.updBlocked() === false,
    'after reload: paused session still does not block updates');

  /* five minutes of paused wall time, then resume: the paused
     stretch must not be credited (no double count) */
  /* wall clock moves on 5:00 while paused: start and pause
     points both sit 5:00 further in the past */
  d.store.live.startedAt -= 5 * 60000;
  d.store.live.pausedAt -= 5 * 60000;
  d.store.live.runs.forEach(r => { r.from -= 5 * 60000;
    if (r.to) r.to -= 5 * 60000; });
  d.T.resumeFocus();
  ok(d.store.live.paused === false, 'resume after update works');
  ok(Math.abs(d.T.liveElapsedSecs() - 600) <= 1
    && Math.abs(d.T.liveLeftSecs() - 900) <= 1,
    'resume counts correctly: paused 5:00 not credited ('
    + d.T.liveElapsedSecs() + 's elapsed)');
  ok(d.T.updBlocked() === true,
    'resumed (running) session blocks the popup again');
}

sectionA().then(() => {
  console.log('\n' + passed + ' passed, ' + failed + ' failed');
  process.exit(failed ? 1 : 0);
});
