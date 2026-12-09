// OG Skills-Pass: Oberfläche und Logik. Daten kommen aus Firebase (siehe fb.js).
import { FB } from './fb.js';
import { envLabel } from './firebase-config.js';
import { DEF_TASKS, DEF_STAGES, DEF_KINDS, DEF_CATS, DEF_SEMESTER, COMP, GL, LEVELS } from './defaults.js';

const ROLE_LABEL = { coach: 'Coach', lead: 'Lead-Coach', desk: 'Tresen', disabled: 'Gesperrt' };

/* ================= State ================= */
// S = aufbereitete Sicht auf die Daten, R = rohe Daten aus Firebase
const S = {
  auth: 'loading', profile: null, view: 'courses', tab: 'tasks', courseId: null, taskId: null, certKid: null, side: 'front', ui: {},
  tasks: {}, stages: {}, cats: [], kinds: {}, semester: { name: '', from: '', to: '' }, cfgReady: false,
  courses: [], kids: {}, scores: {}, comp: {}, custom: {}, usersList: [], archList: null
};
let R = { cfg: null, courses: {}, cd: {}, users: {} };
let unsubs = [], cdUnsubs = {}, profUnsub = null;

/* ================= Helpers ================= */
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = s => document.querySelector(s);
const fmt = n => String(Math.round(n * 100) / 100).replace('.', ',');
const clone = o => JSON.parse(JSON.stringify(o));
const clean = o => JSON.parse(JSON.stringify(o));
const course = id => S.courses.find(c => c.id === id);
const user = () => S.profile || { role: 'none', name: '', uid: '' };
const taskDef = id => { const d = S.tasks[id] || S.custom[id]; return d ? Object.assign({ id }, d) : null; };
const byOrder = (a, b) => (a.order || 0) - (b.order || 0);
const isCoachOf = c => !!(c.coaches && c.coaches[user().uid]);
const coachNames = c => Object.values(c.coaches || {}).join(', ');

/* Stage-Wert: {st:{gelb:[1,1,0,1,1], blau:[...]}} (mehrere Stages pro Kind) */
const stgInfo = key => S.stages[key] || { label: key, n: 5, col: '#888', video: '' };
function stMap(v) { return !v ? {} : (v.st || (v.s ? { [v.s]: v.c || [] } : {})); }
const stKeys = v => Object.keys(stMap(v));
const stPts = (key, arr) => Object.values(arr || []).slice(0, stgInfo(key).n).reduce((a, b) => a + (b ? 1 : 0), 0);
function stSel(k, v) { const m = stMap(v), ks = Object.keys(m), s = S.ui.stgSel && S.ui.stgSel[k]; return s && m[s] ? s : ks[ks.length - 1]; }

/* Level: mehrere Level pro Kind möglich. Gespeichert als {l:{1:1,3:1}}, alte Einzelwerte (Zahl) werden weiter gelesen. */
function lvSet(v) { if (v === undefined || v === null) return []; if (typeof v === 'number') return [v]; return Object.keys(v.l || {}).map(Number).sort((a, b) => a - b); }
const lvTxt = a => a.map(n => 'L' + n).join(' · ');
function catIdx(c) { const i = S.cats.indexOf(c); return i < 0 ? 999 : i; }
function tasksOf(c) {
  const std = Object.keys(S.tasks).filter(id => S.tasks[id].kinds.includes(c.kind));
  const ids = [...new Set([...std, ...c.extra])];
  return ids.map(taskDef).filter(Boolean).sort((a, b) => catIdx(a.cat) - catIdx(b.cat));
}
function visible() { return user().role === 'coach' ? S.courses.filter(isCoachOf) : S.courses; }
const getV = (c, t, k) => S.scores[c] && S.scores[c][t] ? S.scores[c][t][k] : undefined;
const bestOf = (t, v) => { const a = v && v.a ? Object.values(v.a) : null; if (!a || !a.length) return null; return t.better === 'low' ? Math.min(...a) : Math.max(...a); };
function hasVal(t, v) {
  if (v === undefined || v === null) return false;
  if (t.type === 'num' || t.type === 'time') return !!(v.a && Object.keys(v.a).length);
  if (t.type === 'stage') return stKeys(v).length > 0;
  if (t.type === 'level') return lvSet(v).length > 0;
  return true;
}
function typeLabel(t) {
  return { stars: 'Sterne 1–' + (t.max || 5), level: 'Level 1–' + (t.max || 3) + ' (mehrere möglich)', pm: '+ gekonnt · ~ teilweise · – noch nicht', num: 'Zahl in ' + (t.unit || ''), time: 'Zeit in Sekunden (beste zählt)', stage: 'Stage und Checkpoints' }[t.type] || t.type;
}
function short(t, v) {
  if (!hasVal(t, v)) return null;
  switch (t.type) {
    case 'stars': return v + '/' + (t.max || 5);
    case 'level': return lvTxt(lvSet(v));
    case 'pm': return { p: '+', m: '~', x: '–' }[v];
    case 'num': case 'time': return fmt(bestOf(t, v)) + ' ' + t.unit;
    case 'stage': { const m = stMap(v); return Object.keys(m).map(k => stgInfo(k).label + ' ' + stPts(k, m[k]) + '/' + stgInfo(k).n).join(' · '); }
  }
}
function starsHtml(v, max) { return '<span class="stars">' + '★'.repeat(v) + '<i>' + '★'.repeat(Math.max(0, max - v)) + '</i></span>'; }
/* Wert für die Urkunde: alles, was eingetragen ist, wird gezeigt */
function certVal(t, v) {
  if (!hasVal(t, v)) return null;
  switch (t.type) {
    case 'stars': return { big: starsHtml(v, t.max || 5), sub: v + ' von ' + (t.max || 5) + ' Sternen', compact: starsHtml(v, t.max || 5) };
    case 'level': { const a = lvSet(v), w = (a.length > 1 ? 'Level ' : 'Level ') + a.join(' + '); return { big: w, sub: a.length > 1 ? a.length + ' von ' + (t.max || 3) + ' Leveln' : '', compact: w, txt: true }; }
    case 'pm': { const w = { p: 'gekonnt', m: 'teilweise', x: 'noch nicht' }[v]; return { big: w, sub: '', compact: w, txt: true }; }
    case 'num': case 'time': { const b = fmt(bestOf(t, v)); return { big: b + '<small>' + esc(t.unit) + '</small>', sub: 'Bestwert', compact: b + ' ' + esc(t.unit) }; }
    case 'stage': { const m = stMap(v), ks = Object.keys(m); return { big: ks.map(k => esc(stgInfo(k).label)).join(' · '), sub: ks.map(k => stPts(k, m[k]) + ' von ' + stgInfo(k).n).join(' · ') + ' Checkpoints', compact: ks.map(k => esc(stgInfo(k).label) + ' ' + stPts(k, m[k]) + '/' + stgInfo(k).n).join(', '), txt: true, wrap: true }; }
  }
}
function certItems(c, k) {
  const out = [];
  tasksOf(c).forEach(t => { const cv = certVal(t, getV(c.id, t.id, k)); if (cv) out.push(Object.assign({ cat: t.cat, name: t.name }, cv)); });
  return out;
}
function compRows(c, k) {
  const m = (S.comp[c.id] || {})[k] || {}; const out = [];
  COMP.forEach((s, i) => { const rows = []; s.rows.forEach((r, j) => { const g = m[i + '_' + j]; if (g) rows.push({ label: r, g }); }); if (rows.length) out.push({ cat: s.cat, rows }); });
  return out;
}
const countComp = (c, k) => compRows(c, k).reduce((a, s) => a + s.rows.length, 0);
function dmy(iso) { if (!iso) return ''; const p = iso.split('-'); return p.length === 3 ? p[2] + '.' + p[1] + '.' + p[0] : iso; }
function period(sem) {
  if (!sem.from && !sem.to) return '';
  if (sem.from && sem.to) { const a = sem.from.split('-'), b = sem.to.split('-'); return a[0] === b[0] ? a[2] + '.' + a[1] + '.–' + dmy(sem.to) : dmy(sem.from) + '–' + dmy(sem.to); }
  return dmy(sem.from || sem.to);
}
const semLine = sem => sem.name + (period(sem) ? ' · ' + period(sem) : '');
function toast(msg) {
  const old = document.querySelector('.toast'); if (old) old.remove();
  const d = document.createElement('div'); d.className = 'toast'; d.setAttribute('role', 'status'); d.textContent = msg; document.body.appendChild(d); setTimeout(() => d.remove(), 4500);
}
const safeUrl = u => /^https?:\/\//i.test(u || '') ? u : '';
function errText(e) {
  const c = (e && (e.code || e.message)) || '';
  if (/permission/i.test(c) || /PERMISSION_DENIED/.test(c)) return 'Dazu hast du keine Berechtigung.';
  if (/network|unavailable/i.test(c)) return 'Keine Verbindung. Bitte noch einmal versuchen.';
  return 'Das hat nicht geklappt. Bitte noch einmal versuchen.';
}
function run(p) { return Promise.resolve(p).catch(e => { console.error(e); toast(errText(e)); }); }
function authErr(e) {
  const c = (e && e.code) || '';
  if (/invalid-credential|wrong-password|user-not-found|invalid-email|missing-password/.test(c)) return 'E-Mail oder Passwort stimmt nicht.';
  if (/too-many-requests/.test(c)) return 'Zu viele Versuche. Bitte warte kurz oder setze das Passwort zurück.';
  if (/network/.test(c)) return 'Keine Verbindung. Bitte noch einmal versuchen.';
  if (/email-already-in-use/.test(c)) return 'Für diese E-Mail gibt es schon ein Konto.';
  if (/weak-password/.test(c)) return 'Passwort zu schwach (mindestens 6 Zeichen).';
  return 'Das hat nicht geklappt (' + (c || 'Fehler') + ').';
}

/* ================= Daten aus Firebase aufbereiten ================= */
function normTask(d) { return Object.assign({ cat: '', name: '', type: 'stars', hint: '', video: '', lib: false }, d, { kinds: Object.values((d && d.kinds) || {}) }); }
function normCfg(cfg) {
  cfg = cfg || {};
  const sorted = o => Object.entries(o || {}).sort((a, b) => ((a[1] && a[1].order) || 0) - ((b[1] && b[1].order) || 0));
  return {
    ready: !!cfg.tasks,
    tasks: Object.fromEntries(sorted(cfg.tasks).map(([id, d]) => [id, normTask(d)])),
    stages: Object.fromEntries(sorted(cfg.stages).map(([id, d]) => [id, { label: d.label, n: d.n || 5, col: d.col || '#888', video: d.video || '' }])),
    kinds: Object.fromEntries(sorted(cfg.kinds).map(([id, d]) => [id, d.label])),
    cats: Object.values(cfg.cats || {}),
    semester: Object.assign({ name: '', from: '', to: '' }, cfg.semester || {})
  };
}
function compat(courseMeta, cd) {
  const courses = [], kids = {}, scores = {}, comp = {}, custom = {};
  Object.entries(courseMeta || {}).map(([id, m]) => Object.assign({ id }, m)).sort(byOrder).forEach(m => {
    const data = (cd && cd[m.id]) || {};
    const kk = data.kids || {};
    const ids = Object.keys(kk).sort((a, b) => String(kk[a].name || '').localeCompare(String(kk[b].name || ''), 'de'));
    ids.forEach(k => {
      kids[k] = kk[k].name || '?';
      Object.entries(kk[k].scores || {}).forEach(([t, v]) => { ((scores[m.id] = scores[m.id] || {})[t] = scores[m.id][t] || {})[k] = v; });
      if (kk[k].comp) (comp[m.id] = comp[m.id] || {})[k] = kk[k].comp;
    });
    Object.entries(data.custom || {}).forEach(([id, d]) => { custom[id] = normTask(d); });
    courses.push({ id: m.id, name: m.name || '', when: m.when || '', kind: m.kind, level: m.level || 'Alle Stufen', coaches: m.coaches || {}, kids: ids, extra: Object.keys(data.extra || {}), loaded: !!(cd && cd[m.id]) });
  });
  return { courses, kids, scores, comp, custom };
}
function applyData() {
  const c = normCfg(R.cfg);
  S.cfgReady = c.ready; S.tasks = c.tasks; S.stages = c.stages; S.kinds = c.kinds; S.cats = c.cats; S.semester = c.semester;
  Object.assign(S, compat(R.courses, R.cd));
  S.usersList = Object.entries(R.users || {}).map(([uid, u]) => Object.assign({ uid }, u)).sort((a, b) => String(a.name).localeCompare(String(b.name), 'de'));
  if (S.courseId && !course(S.courseId)) { S.courseId = null; if (S.view === 'course' || S.view === 'task' || S.view === 'cert') S.view = 'courses'; }
  scheduleRender();
}
const softErr = () => {};
function startData() {
  const role = S.profile.role;
  unsubs.push(FB.watch('config', v => { R.cfg = v || null; applyData(); }, softErr));
  unsubs.push(FB.watch('courses', v => { R.courses = v || {}; syncCd(); applyData(); }, softErr));
  if (role === 'lead' || role === 'desk') unsubs.push(FB.watch('courseData', v => { R.cd = v || {}; applyData(); }, softErr));
  if (role === 'lead') unsubs.push(FB.watch('users', v => { R.users = v || {}; applyData(); }, softErr));
}
// Coaches laden nur die Daten ihrer eigenen Kurse
function syncCd() {
  if (user().role !== 'coach') return;
  const want = Object.keys(R.courses).filter(id => R.courses[id] && R.courses[id].coaches && R.courses[id].coaches[user().uid]);
  Object.keys(cdUnsubs).forEach(id => { if (!want.includes(id)) { cdUnsubs[id](); delete cdUnsubs[id]; delete R.cd[id]; } });
  want.forEach(id => { if (!cdUnsubs[id]) cdUnsubs[id] = FB.watch('courseData/' + id, v => { R.cd[id] = v || {}; applyData(); }, softErr); });
}
function stopData() {
  unsubs.forEach(u => u()); unsubs = [];
  Object.values(cdUnsubs).forEach(u => u()); cdUnsubs = {};
  if (profUnsub) { profUnsub(); profUnsub = null; }
  R = { cfg: null, courses: {}, cd: {}, users: {} };
  S.profile = null; S.archList = null; S.ui = {}; S.view = 'courses'; S.courseId = null;
  applyData();
}

/* ================= Anmeldung ================= */
FB.onAuth(u => {
  stopData();
  if (!u) { S.auth = 'out'; render(); return; }
  S.auth = 'wait'; S.authUser = u; render();
  profUnsub = FB.watch('users/' + u.uid, p => {
    const had = S.profile && S.auth === 'in';
    if (!p || !['coach', 'lead', 'desk'].includes(p.role)) {
      // kein Zugriff (nicht freigeschaltet oder gesperrt)
      unsubs.forEach(x => x()); unsubs = []; Object.values(cdUnsubs).forEach(x => x()); cdUnsubs = {};
      S.profile = null; S.auth = 'pending'; S.pendingRole = p ? p.role : null; render(); return;
    }
    const first = !S.profile || S.profile.role !== p.role;
    S.profile = Object.assign({ uid: u.uid, email: u.email }, p);
    S.auth = 'in';
    if (first) { unsubs.forEach(x => x()); unsubs = []; Object.values(cdUnsubs).forEach(x => x()); cdUnsubs = {}; startData(); }
    if (S.view === 'admin' && p.role !== 'lead') S.view = 'courses';
    scheduleRender();
  }, () => { S.profile = null; S.auth = 'pending'; render(); });
});

/* ================= Urkunde ================= */
function sheetHead() { return '<div class="sh-logo">OG <b>SKILLS</b>-PASS</div><div class="sh-stars">★ ★ ★ ★ ★</div>'; }
function sheetFoot() { return '<div class="sh-foot"><div class="ln">Coach</div><div class="sh-seal">OG<span>BASEL</span></div><div class="ln">Unterschrift</div></div>'; }
function sheetFront(c, k) {
  const items = certItems(c, k), n = items.length; let body = '';
  if (!n) body = '<div class="empty-c">Noch keine Skills eingetragen.</div>';
  else if (n <= 3) body = '<div class="sh-label">Das hat ' + esc(String(S.kids[k] || '').split(' ')[0]) + ' geschafft</div><div class="heroes n' + n + '">' + items.map(i => '<div class="hero"><div class="hc">' + esc(i.cat) + '</div><div class="hn">' + esc(i.name) + '</div><div class="hv ' + (i.txt ? 'txt' : '') + '">' + i.big + '</div>' + (i.sub ? '<div class="hs">' + esc(i.sub) + '</div>' : '') + '</div>').join('') + '</div>';
  else {
    const cats = [...new Set(items.map(i => i.cat))];
    body = '<div class="sh-label">Absolvierte Skills</div><div class="boxes">' + cats.map(cat => '<div class="box"><h4>' + esc(cat) + '</h4>' + items.filter(i => i.cat === cat).map(i => '<div class="r"><span>' + esc(i.name) + '</span><b' + (i.wrap ? ' class="w"' : '') + '>' + i.compact + '</b></div>').join('') + '</div>').join('') + '</div>';
  }
  return '<section class="sheet">' + sheetHead() + '<div class="sh-kicker">Urkunde</div><div class="sh-name">' + esc(S.kids[k]) + '</div><div class="sh-course">' + esc(c.name) + '</div><div class="sh-meta">' + esc(semLine(S.semester)) + '</div><div class="sh-meta">' + esc(c.when) + ' · Coach: ' + esc(coachNames(c)) + '</div><span class="sh-lvl">' + esc(c.level) + '</span><div class="sh-body">' + body + '</div>' + sheetFoot() + '</section>';
}
function sheetBack(c, k) {
  const secs = compRows(c, k), total = secs.reduce((a, s) => a + s.rows.length, 0);
  const body = total ? '<div class="cmp ' + (total <= 4 ? 'few' : '') + '">' + secs.map(s => '<div class="cs"><h4>' + esc(s.cat) + '</h4>' + s.rows.map(r => '<div class="r"><span>… ' + esc(r.label) + '</span><span class="g g' + r.g + '">' + GL[r.g] + '</span></div>').join('') + '</div>').join('') + '</div>' : '<div class="empty-c">Noch keine Kompetenzen bewertet.</div>';
  return '<section class="sheet">' + sheetHead() + '<div class="sh-kicker">Kompetenzraster · Ich kann …</div><div class="sh-name">' + esc(S.kids[k]) + '</div><div class="sh-meta">' + esc(semLine(S.semester)) + '</div><div class="sh-body">' + body + (total ? '<div class="legend">✓ ☺ 😐 ☹</div>' : '') + '</div>' + sheetFoot() + '</section>';
}
/* Archiv-Ansicht: die Daten des alten Semesters vorübergehend einsetzen */
function archData(a) {
  if (!a._c) { a._c = compat(a.courses, a.courseData); a._cfg = normCfg({ tasks: a.tasks, stages: a.stages, kinds: a.kinds, cats: a.cats, semester: a.semester }); }
  return a;
}
function inArch(a, fn) {
  archData(a);
  const keys = ['tasks', 'stages', 'cats', 'kinds', 'semester', 'kids', 'scores', 'comp', 'custom'];
  const sv = {}; keys.forEach(k => sv[k] = S[k]);
  const c = a._c, g = a._cfg;
  S.tasks = g.tasks; S.stages = g.stages; S.cats = g.cats; S.kinds = g.kinds; S.semester = g.semester;
  S.kids = c.kids; S.scores = c.scores; S.comp = c.comp; S.custom = c.custom;
  try { return fn(c); } finally { keys.forEach(k => S[k] = sv[k]); }
}

/* ================= Views ================= */
const envBand = () => envLabel ? '<div class="env">' + esc(envLabel) + '</div>' : '';
function header() {
  const u = user();
  const nav = '<div class="nav"><button data-act="home" class="' + (S.view !== 'admin' ? 'on' : '') + '">Kurse</button>' + (u.role === 'lead' ? '<button data-act="admin" class="' + (S.view === 'admin' ? 'on' : '') + '">Verwaltung</button>' : '') + '</div>';
  return envBand() + '<div class="topbar"><div class="logo">OG <b>SKILLS</b>-PASS</div>' + nav + '<div style="width:100%;display:flex;align-items:center;gap:10px;flex-wrap:wrap;font-size:12.5px;color:var(--mut)"><span>' + esc(u.name) + ' · ' + esc(ROLE_LABEL[u.role] || '') + '</span><span style="margin-left:auto;display:flex;gap:12px"><button class="linkbtn" data-act="pwchange">Passwort ändern</button><button class="linkbtn" data-act="logout">Abmelden</button></span></div></div>';
}
function vLogin() {
  return envBand() + '<div class="login"><div class="logo">OG <b>SKILLS</b>-PASS</div><div class="card"><div class="fld"><label for="lg_mail">E-Mail</label><input id="lg_mail" type="email" autocomplete="username" inputmode="email" value="' + esc(S.ui.lgMail || '') + '"></div><div class="fld"><label for="lg_pw">Passwort</label><input id="lg_pw" type="password" autocomplete="current-password"></div>' + (S.ui.lgErr ? '<div class="err" role="alert">' + esc(S.ui.lgErr) + '</div>' : '') + (S.ui.lgOk ? '<div class="okmsg">' + esc(S.ui.lgOk) + '</div>' : '') + '<button class="btn" style="width:100%" data-act="login">Anmelden</button><div style="margin-top:12px"><button class="linkbtn" data-act="forgot">Passwort vergessen?</button></div></div></div>';
}
function vMessage(title, text) {
  return envBand() + '<div class="login"><div class="logo">OG <b>SKILLS</b>-PASS</div><div class="card"><h1 class="h1" style="font-size:26px">' + esc(title) + '</h1><p class="sub" style="margin-top:8px">' + text + '</p><button class="btn ghost" data-act="logout">Abmelden</button></div></div>';
}
function vCourses() {
  const list = visible(), u = user();
  if (!S.cfgReady) {
    return '<h1 class="h1">Einrichtung</h1>' + (u.role === 'lead' ? '<div class="card"><p class="sub">Die Datenbank ist noch leer. Lade einmalig die Standard-Aufgaben, Stages und das Semester aus dem PDF. Danach kannst du alles unter Verwaltung ändern.</p><button class="btn" data-act="seed">Standard aus dem PDF laden</button></div>' : '<div class="card mut">Die App wird gerade eingerichtet. Bitte frag den Lead-Coach.</div>');
  }
  let h = '<h1 class="h1">' + (u.role === 'coach' ? 'Meine Kurse' : 'Alle Kurse') + '</h1><div class="sub">' + esc(semLine(S.semester)) + ' · ' + list.length + ' Kurse</div>';
  h += list.map(c => {
    const tasks = tasksOf(c); let filled = 0; const total = tasks.length * c.kids.length;
    tasks.forEach(t => c.kids.forEach(k => { if (hasVal(t, getV(c.id, t.id, k))) filled++; }));
    return '<button class="ccard" data-act="course" data-id="' + c.id + '"><div class="n">' + esc(c.name) + '<span class="pill">' + esc(c.level) + '</span></div><div class="m">' + esc(c.when) + ' · ' + (c.loaded || u.role !== 'coach' ? c.kids.length + ' Kinder · ' : '') + esc(coachNames(c) || 'ohne Coach') + '</div>' + (total ? '<div class="pbar"><i style="width:' + Math.round(filled / total * 100) + '%"></i></div>' : '') + '</button>';
  }).join('') || '<div class="card mut">Noch keine Kurse' + (u.role === 'coach' ? '. Unten kannst du einen Kurs übernehmen.' : '. Lege sie unter Verwaltung an.') + '</div>';
  if (u.role === 'coach') {
    const others = S.courses.filter(c => !isCoachOf(c));
    h += '<div class="row" style="margin-top:6px"><button class="btn ghost sm" data-act="togglejoin">＋ Kurs übernehmen</button></div>';
    if (S.ui.join) h += '<div class="card" style="margin-top:10px">' + (others.map(c => '<div class="lib"><div><b>' + esc(c.name) + '</b><div class="mut">' + esc(c.when) + ' · ' + esc(coachNames(c) || 'ohne Coach') + '</div></div><button class="btn sm" data-act="join" data-id="' + c.id + '">Übernehmen</button></div>').join('') || '<span class="mut">Keine weiteren Kurse.</span>') + '</div>';
  }
  return h;
}
function vCourse() {
  const c = course(S.courseId), u = user();
  if (!c) return vCourses();
  const tabs = u.role === 'desk' ? [['cert', 'Urkunden']] : [['tasks', 'Aufgaben'], ['comp', 'Kompetenzen'], ['cert', 'Urkunden']];
  if (u.role === 'desk') S.tab = 'cert';
  let h = '<button class="back" data-act="home">← Alle Kurse</button><h1 class="h1">' + esc(c.name) + '</h1><div class="sub">' + esc(c.when) + ' · ' + c.kids.length + ' Kinder<span class="pill">' + esc(c.level) + '</span>' + (u.role === 'coach' ? ' · <button class="mut" style="text-decoration:underline" data-act="leave" data-id="' + c.id + '">Kurs abgeben</button>' : '') + '</div>';
  h += '<div class="tabs">' + tabs.map(([id, l]) => '<button data-act="tab" data-id="' + id + '" class="' + (S.tab === id ? 'on' : '') + '">' + l + '</button>').join('') + '</div>';
  if (S.tab === 'tasks') h += tabTasks(c); else if (S.tab === 'comp') h += tabComp(c); else h += tabCert(c);
  return h;
}
function tabTasks(c) {
  const tasks = tasksOf(c); let h = '';
  const cats = [...new Set(tasks.map(t => t.cat))];
  h += cats.map(cat => '<div class="cat"><h3>' + esc(cat) + '</h3>' + tasks.filter(t => t.cat === cat).map(t => {
    const done = c.kids.filter(k => hasVal(t, getV(c.id, t.id, k))).length, p = c.kids.length ? Math.round(done / c.kids.length * 100) : 0;
    const d = (t.hint || '').split('\n')[0];
    return '<button class="tcard" data-act="task" data-id="' + t.id + '"><span class="tn">' + esc(t.name) + (d && t.type !== 'pm' && t.type !== 'stage' ? '<span class="td">' + esc(d) + '</span>' : '') + '</span><span class="tb">' + esc(typeLabel(t)) + '</span><span class="tc">' + done + '/' + c.kids.length + '</span><span class="tp"><i style="width:' + p + '%"></i></span></button>';
  }).join('') + '</div>').join('');
  if (!tasks.length) h += '<div class="card mut">Für diesen Kurstyp sind keine Standard-Aufgaben hinterlegt. Mit einer Zusatzaufgabe kannst du trotzdem loslegen.</div>';
  h += '<div class="row" style="margin-top:16px"><button class="btn" data-act="addtask">＋ Zusatzaufgabe</button></div>';
  return h;
}
function widget(t, c, k) {
  const v = getV(c.id, t.id, k);
  if (t.type === 'stars') return '<div class="seg stars">' + Array.from({ length: t.max || 5 }, (_, i) => i + 1).map(n => '<button class="' + (v >= n ? 'on' : '') + '" data-act="set" data-k="' + k + '" data-v="' + n + '" aria-label="' + n + ' Sterne">★</button>').join('') + '</div>';
  if (t.type === 'level') { const have = lvSet(v); return '<div class="mut" style="margin-bottom:6px">Alle geschafften Level antippen.</div><div class="seg">' + Array.from({ length: t.max || 3 }, (_, i) => i + 1).map(n => '<button class="' + (have.includes(n) ? 'on' : '') + '" data-act="lvl" data-k="' + k + '" data-v="' + n + '">L' + n + '</button>').join('') + '</div>'; }
  if (t.type === 'pm') return '<div class="seg pm">' + [['p', '+'], ['m', '~'], ['x', '–']].map(([a, l]) => '<button class="' + (v === a ? 'on' : '') + '" data-act="set" data-k="' + k + '" data-v="' + a + '" aria-label="' + l + '">' + l + '</button>').join('') + '</div>';
  if (t.type === 'num' || t.type === 'time') {
    const a = v && v.a ? Object.values(v.a) : [], b = bestOf(t, v), bi = a.indexOf(b);
    return '<div class="numw"><input id="in_' + k + '" data-in="' + k + '" inputmode="decimal" placeholder="' + (t.type === 'time' ? 'Zeit in s' : 'Wert in ' + esc(t.unit)) + '" aria-label="Wert"><button class="btn" data-act="addatt" data-k="' + k + '">Speichern</button></div>' + (a.length ? '<div class="att">Versuche:' + a.map((x, i) => '<span class="chip ' + (i === bi ? 'best' : '') + '">' + fmt(x) + '</span>').join('') + '<button class="btn ghost sm" data-act="delatt" data-k="' + k + '">↶ letzten löschen</button></div>' : '');
  }
  if (t.type === 'stage') {
    const m = stMap(v), sel = stSel(k, v);
    let h = '<div class="mut" style="margin-bottom:6px">Stages antippen. Es sind mehrere pro Kind möglich.</div><div class="seg stg">' + Object.entries(S.stages).map(([key, s]) => '<button class="' + (m[key] ? 'on' : '') + (key === sel ? ' cur' : '') + '" style="--c:' + esc(s.col) + '" data-act="stg" data-k="' + k + '" data-v="' + key + '">' + esc(s.label) + (m[key] ? ' ' + stPts(key, m[key]) + '/' + s.n : '') + '</button>').join('') + '</div>';
    if (sel) {
      const si = stgInfo(sel), arr = Object.values(m[sel] || []);
      h += '<div class="mut" style="margin-top:10px">Checkpoints bei Stage ' + esc(si.label) + ':</div><div class="cps">' + Array.from({ length: si.n }, (_, i) => '<button class="cp ' + (arr[i] ? 'on' : '') + '" data-act="cp" data-k="' + k + '" data-i="' + i + '" aria-label="Checkpoint ' + (i + 1) + '">' + (i + 1) + '</button>').join('') + '</div><div class="row" style="margin-top:8px"><span class="mut">' + stPts(sel, arr) + ' von ' + si.n + ' Checkpoints</span><button class="btn ghost sm" data-act="stgrm" data-k="' + k + '" data-v="' + sel + '">Stage ' + esc(si.label) + ' entfernen</button></div>';
      const vu = safeUrl(si.video); if (vu) h += '<a class="vid" href="' + esc(vu) + '" target="_blank" rel="noopener">▶ Erklärvideo Stage ' + esc(si.label) + '</a>';
    }
    return h;
  }
  return '';
}
function vTask() {
  const c = course(S.courseId), t = taskDef(S.taskId);
  if (!c || !t) return vCourses();
  let h = '<button class="back" data-act="course" data-id="' + c.id + '">← ' + esc(c.name) + '</button><h1 class="h1">' + esc(t.name) + '</h1><div class="sub">' + esc(t.cat) + ' · ' + esc(typeLabel(t)) + '</div>';
  const vu = safeUrl(t.video);
  if (t.hint || vu) h += '<div class="hint">' + esc(t.hint || '') + (vu ? '<div><a class="vid" href="' + esc(vu) + '" target="_blank" rel="noopener">▶ Erklärvideo ansehen</a></div>' : '') + '</div>';
  h += c.kids.map(k => { const v = getV(c.id, t.id, k), s = short(t, v); return '<div class="kid ' + (hasVal(t, v) ? 'done' : '') + '"><div class="top"><div class="kn">' + esc(S.kids[k]) + '</div><div class="kv ' + (s ? '' : 'none') + '">' + (s ? esc(s) : '–') + '</div></div>' + widget(t, c, k) + '</div>'; }).join('') || '<div class="card mut">In diesem Kurs sind noch keine Kinder eingetragen.</div>';
  if (c.extra.includes(t.id) && !S.tasks[t.id]?.kinds?.includes(c.kind)) h += '<div class="row" style="margin-top:14px"><button class="btn danger sm" data-act="rmtask" data-id="' + t.id + '">Zusatzaufgabe aus diesem Kurs entfernen</button></div>';
  return h;
}
function tabComp(c) {
  if (!c.kids.includes(S.ui.compKid)) S.ui.compKid = c.kids[0];
  const k = S.ui.compKid;
  if (!k) return '<div class="card mut">In diesem Kurs sind noch keine Kinder eingetragen.</div>';
  const m = ((S.comp[c.id] || {})[k]) || {};
  let h = '<div class="sub">Kompetenzraster pro Kind: ✓ ☺ 😐 ☹. Alles, was bewertet ist, kommt auf die Urkunde.</div><div class="kidchips">' + c.kids.map(x => '<button class="' + (x === k ? 'on' : '') + '" data-act="compkid" data-k="' + x + '">' + esc(S.kids[x]) + '</button>').join('') + '</div>';
  h += COMP.map((s, i) => '<div class="cat"><h3>' + esc(s.cat) + '</h3>' + s.rows.map((r, j) => '<div class="comp"><div class="l">… ' + esc(r) + '</div><div class="seg">' + [1, 2, 3, 4].map(g => '<button class="' + (m[i + '_' + j] === g ? 'on' : '') + '" data-act="comp" data-r="' + i + '_' + j + '" data-v="' + g + '" aria-label="Stufe ' + g + '">' + GL[g] + '</button>').join('') + '</div></div>').join('') + '</div>').join('');
  return h;
}
function tabCert(c) {
  const ready = c.kids.filter(k => certItems(c, k).length || countComp(c, k));
  let h = '<div class="sub">Auf der Urkunde stehen nur Skills, die bei dem Kind eingetragen sind. Zeitraum: ' + esc(semLine(S.semester)) + '</div>';
  h += c.kids.map(k => { const a = certItems(c, k).length, b = countComp(c, k); return '<div class="kidrow"><div><b>' + esc(S.kids[k]) + '</b><div class="mut">' + a + ' Skills · ' + b + ' Kompetenzen</div></div><button class="btn ghost sm" data-act="cert" data-k="' + k + '">Ansehen</button></div>'; }).join('') || '<div class="card mut">In diesem Kurs sind noch keine Kinder eingetragen.</div>';
  h += '<div class="row" style="margin-top:16px"><button class="btn" data-act="printall">Alle drucken (' + ready.length + ')</button></div>';
  return h;
}
function vCert() {
  const c = course(S.courseId), k = S.certKid;
  if (!c || !c.kids.includes(k)) return vCourses();
  const i = c.kids.indexOf(k), prev = c.kids[i - 1], next = c.kids[i + 1];
  let h = '<button class="back" data-act="course" data-id="' + c.id + '">← ' + esc(c.name) + '</button><div class="row" style="justify-content:space-between;margin-bottom:10px"><div><b>' + esc(S.kids[k]) + '</b><div class="mut">' + certItems(c, k).length + ' Skills auf der Vorderseite</div></div><div class="row"><button class="btn ghost sm" data-act="certnav" data-k="' + (prev || '') + '" aria-label="Vorheriges Kind" ' + (prev ? '' : 'disabled style="opacity:.4"') + '>←</button><button class="btn ghost sm" data-act="certnav" data-k="' + (next || '') + '" aria-label="Nächstes Kind" ' + (next ? '' : 'disabled style="opacity:.4"') + '>→</button></div></div>';
  h += '<div class="tabs"><button class="' + (S.side === 'front' ? 'on' : '') + '" data-act="side" data-id="front">Vorderseite</button><button class="' + (S.side === 'back' ? 'on' : '') + '" data-act="side" data-id="back">Rückseite</button></div>';
  h += '<div class="prevwrap"><div class="sheet-scale">' + (S.side === 'front' ? sheetFront(c, k) : sheetBack(c, k)) + '</div></div>';
  h += '<div class="row" style="margin-top:14px"><button class="btn" data-act="print" data-k="' + k + '">Diese Urkunde drucken</button></div><div class="mut" style="margin-top:8px">Der Semester-Zeitraum steht oben, unterschrieben wird per Hand bei der Übergabe.</div>';
  return h;
}

/* ---------- Verwaltung (nur Lead-Coach) ---------- */
function vAdmin() {
  const tabs = [['courses', 'Kurse & Kinder'], ['tasks', 'Aufgaben'], ['stages', 'Ninja-Stages'], ['sem', 'Semester'], ['arch', 'Archiv'], ['users', 'Coaches']];
  const at = S.ui.adminTab || 'courses';
  let h = '<h1 class="h1">Verwaltung</h1><div class="sub">Nur für den Lead-Coach.</div><div class="tabs">' + tabs.map(([id, l]) => '<button data-act="admintab" data-id="' + id + '" class="' + (at === id ? 'on' : '') + '">' + l + '</button>').join('') + '</div>';
  if (!S.cfgReady && at !== 'users') h += '<div class="card"><p class="sub">Die Datenbank ist noch leer.</p><button class="btn" data-act="seed">Standard aus dem PDF laden</button></div>';
  else if (at === 'courses') h += admCourses(); else if (at === 'tasks') h += admTasks(); else if (at === 'stages') h += admStages(); else if (at === 'sem') h += admSem(); else if (at === 'arch') h += admArch(); else h += admUsers();
  return h;
}
const coachUsers = () => S.usersList.filter(u => u.role === 'coach');
const coachOpts = () => coachUsers().map(u => '<option value="' + u.uid + '">' + esc(u.name) + '</option>').join('');
function admCourses() {
  let h = '<div class="cat"><h3>Kurse und Kinder</h3></div>';
  h += S.courses.map(c => '<div class="card" style="margin-bottom:10px"><div class="row" style="justify-content:space-between"><div><b>' + esc(c.name) + '</b><div class="mut">' + esc(c.when) + ' · ' + esc(S.kinds[c.kind] || c.kind) + ' · ' + esc(coachNames(c) || 'ohne Coach') + '</div></div><button class="btn ghost sm" data-act="editcourse" data-id="' + c.id + '">Bearbeiten</button></div>' + c.kids.map(k => '<div class="kidrow"><span>' + esc(S.kids[k]) + '</span><div class="row" style="flex:0 0 auto;flex-wrap:nowrap"><select data-move="' + k + '" data-from="' + c.id + '" aria-label="Kind verschieben"><option value="">Verschieben nach …</option>' + S.courses.filter(x => x.id !== c.id).map(x => '<option value="' + x.id + '">' + esc(x.name) + '</option>').join('') + '</select><button class="btn danger sm" data-act="rmkid" data-k="' + k + '" data-c="' + c.id + '" aria-label="Kind entfernen">×</button></div></div>').join('') + '<div class="kidrow"><input id="ak_' + c.id + '" placeholder="Kind hinzufügen (Vor- und Nachname)" aria-label="Neues Kind"><button class="btn sm" data-act="addkid" data-c="' + c.id + '">＋</button></div></div>').join('') || '<div class="card mut">Noch keine Kurse.</div>';
  h += '<div class="cat"><h3>Import aus Excel</h3></div><div class="card"><div class="mut" style="margin-bottom:8px">Zwei Spalten aus Excel hier einfügen: Name, dann Kursname (oder ein Teil davon). Kurse, die es noch nicht gibt, kann die App für dich anlegen.</div><div class="fld mono"><textarea id="imp" aria-label="Importliste" placeholder="Anna Beispiel&#9;MoB1&#10;Paul Probe&#9;Acro">' + esc(S.ui.impText || '') + '</textarea></div><label class="chk"><input type="checkbox" id="imp_auto">Fehlende Kurse automatisch anlegen (Kursname = Text aus Spalte 2)</label><div class="fld"><label for="imp_kind">Kurstyp für automatisch angelegte Kurse</label><select id="imp_kind">' + Object.entries(S.kinds).map(([id, l]) => '<option value="' + id + '">' + esc(l) + '</option>').join('') + '</select></div><div class="row"><button class="btn" data-act="import">Importieren</button></div>' + (S.ui.impMsg ? '<div style="margin-top:10px;color:var(--ok)">' + esc(S.ui.impMsg) + '</div>' : '') + '</div>';
  h += '<div class="cat"><h3>Neuer Kurs</h3></div><div class="card"><div class="fld"><label for="nc_name">Name</label><input id="nc_name" placeholder="z. B. SaP Parkour Einsteiger"></div><div class="fld"><label for="nc_when">Tag und Zeit</label><input id="nc_when" placeholder="Sa 10:00"></div><div class="fld"><label for="nc_kind">Kurstyp</label><select id="nc_kind">' + Object.entries(S.kinds).map(([id, l]) => '<option value="' + id + '">' + esc(l) + '</option>').join('') + '</select></div><div class="fld"><label for="nc_coach">Coach</label><select id="nc_coach"><option value="">ohne Coach</option>' + coachOpts() + '</select></div><button class="btn" data-act="newcourse">Kurs anlegen</button></div>';
  return h;
}
function admTasks() {
  let h = '<div class="sub">Hier legst du fest, welche Aufgaben für welchen Kurstyp Standard sind und wie sie bewertet werden. Änderungen gelten für alle Kurse.</div><div class="row" style="margin-bottom:6px"><button class="btn" data-act="edittask" data-id="new">＋ Neue Aufgabe</button></div>';
  const ids = Object.keys(S.tasks).sort((a, b) => catIdx(S.tasks[a].cat) - catIdx(S.tasks[b].cat));
  const cats = [...new Set(ids.map(i => S.tasks[i].cat))];
  h += cats.map(cat => '<div class="cat"><h3>' + esc(cat) + '</h3>' + ids.filter(i => S.tasks[i].cat === cat).map(i => { const t = S.tasks[i]; return '<div class="card" style="margin-bottom:8px"><div class="row" style="justify-content:space-between;flex-wrap:nowrap"><div><b>' + esc(t.name) + '</b><div class="mut">' + esc(typeLabel(t)) + '</div><div>' + t.kinds.map(k => '<span class="kchip">' + esc(S.kinds[k] || k) + '</span>').join('') + (t.lib ? '<span class="kchip lib">Zusatz-Vorschlag</span>' : '') + (!t.kinds.length && !t.lib ? '<span class="kchip">nirgends aktiv</span>' : '') + '</div></div><button class="btn ghost sm" data-act="edittask" data-id="' + i + '">Bearbeiten</button></div></div>'; }).join('') + '</div>').join('');
  h += '<div class="cat"><h3>Kurstypen</h3></div><div class="card">' + Object.entries(S.kinds).map(([id, l]) => '<div class="kidrow"><input data-kn="' + id + '" value="' + esc(l) + '" aria-label="Name Kurstyp"></div>').join('') + '<div class="kidrow"><input id="nk_name" placeholder="Neuer Kurstyp, z. B. Chase Tag" aria-label="Neuer Kurstyp"><button class="btn sm" data-act="addkind">＋</button></div></div>';
  return h;
}
function admStages() {
  let h = '<div class="sub">Ninja-Stages: Name, Anzahl Checkpoints, Farbe und optional ein Link zum Erklärvideo (z. B. OneDrive).</div><div class="card">';
  h += Object.entries(S.stages).map(([id, s]) => '<div class="stgrow"><input data-sn="' + id + '" value="' + esc(s.label) + '" aria-label="Name Stage"><input data-sc="' + id + '" type="number" min="1" max="20" value="' + s.n + '" aria-label="Checkpoints"><input data-scol="' + id + '" type="color" value="' + esc(s.col) + '" aria-label="Farbe"><input class="v" data-sv="' + id + '" value="' + esc(s.video || '') + '" placeholder="Link zum Erklärvideo (https://…)" aria-label="Video-Link"><button class="btn danger sm" data-act="rmstage" data-id="' + id + '">Stage löschen</button></div>').join('');
  h += '<div class="row" style="margin-top:12px"><button class="btn" data-act="addstage">＋ Neue Stage</button></div></div>';
  return h;
}
function admSem() {
  const s = S.semester;
  let h = '<div class="cat"><h3>Datensicherung</h3></div><div class="card"><div class="mut" style="margin-bottom:8px">Lädt alle Kurse, Kinder, Ergebnisse, Aufgaben und das Archiv als Datei herunter. Vor grossen Änderungen und regelmässig machen.</div><button class="btn" data-act="backup">Backup herunterladen</button></div><div class="cat"><h3>Aktuelles Semester</h3></div><div class="card"><div class="fld"><label for="se_name">Name</label><input id="se_name" value="' + esc(s.name) + '"></div><div class="row"><div class="fld" style="flex:1"><label for="se_from">Von</label><input id="se_from" type="date" value="' + esc(s.from) + '"></div><div class="fld" style="flex:1"><label for="se_to">Bis</label><input id="se_to" type="date" value="' + esc(s.to) + '"></div></div><button class="btn" data-act="savesem">Speichern</button><div class="mut" style="margin-top:8px">Auf den Urkunden steht: ' + esc(semLine(s)) + '</div></div>';
  h += '<div class="cat"><h3>Neues Semester starten</h3></div><div class="card"><div class="mut" style="margin-bottom:10px">Das aktuelle Semester wird mit allen Kursen, Kindern, Ergebnissen und den heutigen Aufgaben im Archiv gespeichert. Danach sind Kurse und Kinder leer, Aufgaben und Stages bleiben.</div><div class="fld"><label for="ns_name">Name des neuen Semesters</label><input id="ns_name" placeholder="Frühlingssemester 2027" value="' + esc((S.ui.pendingSem || {}).name || '') + '"></div><div class="row"><div class="fld" style="flex:1"><label for="ns_from">Von</label><input id="ns_from" type="date" value="' + esc((S.ui.pendingSem || {}).from || '') + '"></div><div class="fld" style="flex:1"><label for="ns_to">Bis</label><input id="ns_to" type="date" value="' + esc((S.ui.pendingSem || {}).to || '') + '"></div></div>';
  h += S.ui.confirmArch ? '<div style="color:var(--bad);margin-bottom:8px">Sicher? Alle Kurse und Ergebnisse wandern ins Archiv.</div><div class="row"><button class="btn danger" data-act="archive">Ja, archivieren</button><button class="btn ghost" data-act="cancelarch">Abbrechen</button></div>' : '<button class="btn" data-act="askarch">Archivieren und neu starten</button>';
  return h + '</div>';
}
function admArch() {
  if (S.archList === null) return '<div class="card mut">Archiv wird geladen …</div>';
  if (!S.archList.length) return '<div class="card mut">Noch nichts archiviert. Beim Start eines neuen Semesters landet das alte hier. Nur der Lead-Coach sieht das Archiv.</div>';
  return S.archList.map(a => {
    archData(a);
    const nk = Object.keys(a._c.kids).length;
    let h = '<div class="card" style="margin-bottom:10px"><div class="row" style="justify-content:space-between"><div><b>' + esc(a.semester.name) + '</b><div class="mut">' + esc(period(a.semester)) + ' · ' + a._c.courses.length + ' Kurse · ' + nk + ' Kinder</div></div><button class="btn ghost sm" data-act="archopen" data-id="' + a.id + '">' + (S.ui.arch === a.id ? 'Schliessen' : 'Ansehen') + '</button></div>';
    if (S.ui.arch === a.id) h += a._c.courses.map(c => '<div style="margin-top:14px"><div class="row" style="justify-content:space-between"><div><b>' + esc(c.name) + '</b><div class="mut">' + esc(c.when) + '</div></div><button class="btn sm" data-act="archprintall" data-i="' + a.id + '" data-c="' + c.id + '">Alle drucken</button></div>' + c.kids.map(k => { let n = 0; Object.values(a._c.scores[c.id] || {}).forEach(m => { if (m && m[k] !== undefined) n++; }); return '<div class="kidrow"><div><span>' + esc(a._c.kids[k] || k) + '</span><div class="mut">' + n + ' Ergebnisse</div></div><button class="btn ghost sm" data-act="archcert" data-i="' + a.id + '" data-c="' + c.id + '" data-k="' + k + '">Urkunde</button></div>'; }).join('') + '</div>').join('');
    return h + '</div>';
  }).join('');
}
function admUsers() {
  const me = user().uid;
  let h = '<div class="sub">Hier legst du Konten für Coaches an. Jeder bekommt ein eigenes Konto mit seiner Overground-Mail. Ein Konto ohne Eintrag hier hat keinen Zugriff auf Daten.</div>';
  h += '<div class="card" style="margin-bottom:14px">' + (S.usersList.map(u => '<div class="urow"><div><b>' + esc(u.name) + '</b><div class="mut">' + esc(u.email) + '</div></div><div class="row" style="flex-wrap:nowrap"><select data-urole="' + u.uid + '" aria-label="Rolle" ' + (u.uid === me ? 'disabled' : '') + '>' + ['coach', 'desk', 'lead', 'disabled'].map(r => '<option value="' + r + '" ' + (u.role === r ? 'selected' : '') + '>' + ROLE_LABEL[r] + '</option>').join('') + '</select><button class="btn ghost sm" data-act="pwmail" data-e="' + esc(u.email) + '">Passwort-Mail</button></div></div>').join('') || '<span class="mut">Noch keine Konten.</span>') + '</div>';
  h += '<div class="cat"><h3>Konten anlegen</h3></div><div class="card"><div class="mut" style="margin-bottom:8px">Pro Zeile: Name; E-Mail (aus Excel einfügen geht auch).</div><div class="fld mono"><textarea id="nu_list" aria-label="Neue Konten" placeholder="Anna Beispiel;anna@overground.ch">' + esc(S.ui.nuText || '') + '</textarea></div><div class="fld"><label for="nu_pw">Start-Passwort (mindestens 8 Zeichen)</label><input id="nu_pw" type="text" autocomplete="off" value="' + esc(S.ui.nuPw || '') + '"></div><div class="fld"><label for="nu_role">Rolle</label><select id="nu_role"><option value="coach">Coach</option><option value="desk">Tresen</option><option value="lead">Lead-Coach</option></select></div><button class="btn" data-act="createusers">Konten anlegen</button>' + (S.ui.nuMsg ? '<div style="margin-top:10px;font-size:13.5px">' + S.ui.nuMsg.map(m => '<div style="color:' + (m.ok ? 'var(--ok)' : '#ff8a8a') + '">' + esc(m.t) + '</div>').join('') + '</div>' : '') + '<div class="mut" style="margin-top:10px">Tipp: Schick danach jedem Coach eine „Passwort-Mail“. Dann setzt er sein eigenes Passwort und muss das Start-Passwort nicht kennen.</div></div>';
  return h;
}

/* ---------- Dialoge ---------- */
function modal() {
  const m = S.ui.modal; if (!m) return '';
  if (m === 'addtask') {
    const c = course(S.courseId);
    const avail = Object.keys(S.tasks).filter(id => S.tasks[id].lib && !c.extra.includes(id) && !S.tasks[id].kinds.includes(c.kind)).map(taskDef);
    return '<div class="modal" data-act="closemodal"><div class="sheetm" data-stop="1" role="dialog" aria-label="Zusatzaufgabe"><h2>Zusatzaufgabe</h2><div class="mut" style="margin-bottom:6px">Aus der Liste wählen</div>' + (avail.map(x => '<div class="lib"><div><b>' + esc(x.name) + '</b><div class="mut">' + esc(typeLabel(x)) + '</div></div><button class="btn sm" data-act="piclib" data-id="' + x.id + '">Hinzufügen</button></div>').join('') || '<div class="mut">Alle Vorschläge sind schon im Kurs.</div>') + '<h2 style="margin-top:22px">Eigene erstellen (nur für diesen Kurs)</h2><div class="fld"><label for="nt_name">Name</label><input id="nt_name" placeholder="z. B. Kippe am Reck"></div><div class="fld"><label for="nt_type">Bewertung</label><select id="nt_type"><option value="stars">Sterne 1–5</option><option value="level">Level 1–3</option><option value="pm">+ / ~ / –</option><option value="num">Zahl (z. B. cm, Wiederholungen)</option><option value="time">Zeit in Sekunden</option></select></div><div class="fld"><label for="nt_unit">Einheit (nur bei Zahl)</label><input id="nt_unit" placeholder="cm"></div><div class="fld"><label for="nt_better">Bei Zahl: was ist besser?</label><select id="nt_better"><option value="high">Höher ist besser</option><option value="low">Niedriger ist besser</option></select></div><div class="row"><button class="btn" data-act="newtask">Erstellen</button><button class="btn ghost" data-act="closemodal">Abbrechen</button></div></div></div>';
  }
  if (m === 'edittask') {
    const id = S.ui.edit, isNew = id === 'new', t = isNew ? { cat: S.cats[0] || '', name: '', type: 'stars', max: 5, kinds: [], lib: false, hint: '', video: '', unit: '', better: 'high' } : S.tasks[id];
    if (!t) return '';
    const types = [['stars', 'Sterne'], ['level', 'Level'], ['pm', '+ / ~ / –'], ['num', 'Zahl'], ['time', 'Zeit'], ['stage', 'Ninja-Stage']];
    return '<div class="modal" data-act="closemodal"><div class="sheetm" data-stop="1" role="dialog" aria-label="Aufgabe bearbeiten"><h2>' + (isNew ? 'Neue Aufgabe' : 'Aufgabe bearbeiten') + '</h2>'
      + '<div class="fld"><label for="et_name">Name</label><input id="et_name" value="' + esc(t.name) + '"></div>'
      + '<div class="fld"><label for="et_cat">Kategorie</label><select id="et_cat">' + S.cats.map(x => '<option ' + (x === t.cat ? 'selected' : '') + '>' + esc(x) + '</option>').join('') + '<option value="__new">Neue Kategorie …</option></select></div>'
      + '<div class="fld"><label for="et_newcat">Name der neuen Kategorie (nur wenn „Neue Kategorie“ gewählt)</label><input id="et_newcat"></div>'
      + '<div class="fld"><label for="et_hint">Details (erscheinen neben dem Titel, z. B. „L1 = 50 cm · L2 = 1 m“)</label><textarea id="et_hint">' + esc(t.hint) + '</textarea></div>'
      + '<div class="fld"><label for="et_video">Link zum Erklärvideo (optional)</label><input id="et_video" value="' + esc(t.video || '') + '" placeholder="https://…"></div>'
      + '<div class="fld"><label for="et_type">Bewertung</label><select id="et_type">' + types.map(([v, l]) => '<option value="' + v + '" ' + (v === t.type ? 'selected' : '') + '>' + l + '</option>').join('') + '</select></div>'
      + '<div class="row"><div class="fld" style="flex:1"><label for="et_max">Anzahl Sterne / Level</label><input id="et_max" type="number" min="2" max="10" value="' + (t.max || (t.type === 'level' ? 3 : 5)) + '"></div><div class="fld" style="flex:1"><label for="et_unit">Einheit (bei Zahl)</label><input id="et_unit" value="' + esc(t.unit || '') + '"></div></div>'
      + '<div class="fld"><label for="et_better">Bei Zahl und Zeit: was ist besser?</label><select id="et_better"><option value="high" ' + (t.better !== 'low' ? 'selected' : '') + '>Höher ist besser</option><option value="low" ' + (t.better === 'low' ? 'selected' : '') + '>Niedriger ist besser</option></select></div>'
      + '<div class="mut" style="margin:6px 0 2px">Standard für diese Kurstypen</div>' + Object.entries(S.kinds).map(([k, l]) => '<label class="chk"><input type="checkbox" id="et_k_' + k + '" ' + (t.kinds.includes(k) ? 'checked' : '') + '>' + esc(l) + '</label>').join('')
      + '<label class="chk"><input type="checkbox" id="et_lib" ' + (t.lib ? 'checked' : '') + '>Als Zusatzaufgabe zur Auswahl anbieten</label>'
      + '<div class="row" style="margin-top:14px"><button class="btn" data-act="savetask">Speichern</button><button class="btn ghost" data-act="closemodal">Abbrechen</button>' + (isNew ? '' : (S.ui.confirmDel === id ? '<button class="btn danger" data-act="deltask" data-id="' + id + '">Wirklich löschen</button>' : '<button class="btn danger" data-act="askdel" data-id="' + id + '">Löschen</button>')) + '</div></div></div>';
  }
  if (m === 'editcourse') {
    const c = course(S.ui.edit); if (!c) return '';
    const cu = coachUsers();
    return '<div class="modal" data-act="closemodal"><div class="sheetm" data-stop="1" role="dialog" aria-label="Kurs bearbeiten"><h2>Kurs bearbeiten</h2><div class="fld"><label for="ec_name">Name</label><input id="ec_name" value="' + esc(c.name) + '"></div><div class="fld"><label for="ec_when">Tag und Zeit</label><input id="ec_when" value="' + esc(c.when) + '"></div><div class="fld"><label for="ec_kind">Kurstyp</label><select id="ec_kind">' + Object.entries(S.kinds).map(([id, l]) => '<option value="' + id + '" ' + (id === c.kind ? 'selected' : '') + '>' + esc(l) + '</option>').join('') + '</select></div><div class="fld"><label for="ec_level">Stufe</label><select id="ec_level">' + LEVELS.map(l => '<option ' + (l === c.level ? 'selected' : '') + '>' + l + '</option>').join('') + '</select></div><div class="mut">Coaches</div>' + (cu.map(u => '<label class="chk"><input type="checkbox" id="ec_c_' + u.uid + '" ' + (c.coaches[u.uid] ? 'checked' : '') + '>' + esc(u.name) + '</label>').join('') || '<div class="mut">Noch keine Coach-Konten.</div>') + '<div class="row" style="margin-top:14px"><button class="btn" data-act="savecourse">Speichern</button><button class="btn ghost" data-act="closemodal">Abbrechen</button>' + (S.ui.confirmDel === c.id ? '<button class="btn danger" data-act="delcourse" data-id="' + c.id + '">Kurs mit allen Ergebnissen löschen</button>' : '<button class="btn danger" data-act="askdelcourse" data-id="' + c.id + '">Kurs löschen</button>') + '</div></div></div>';
  }
  return '';
}

/* ================= Rendern ================= */
let rq = false, pend = false;
const editing = () => { const a = document.activeElement; return !!(a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.type !== 'checkbox' && $('#app') && $('#app').contains(a)); };
function scheduleRender() {
  if (rq) return; rq = true;
  requestAnimationFrame(() => { rq = false; if (editing() || S.ui.modal) { pend = true; return; } render(); });
}
document.addEventListener('focusout', () => setTimeout(() => { if (pend && !editing() && !S.ui.modal) { pend = false; render(); } }, 60));
function render() {
  const y = window.scrollY; pend = false;
  const app = $('#app');
  if (S.auth === 'loading' || S.auth === 'wait') { app.innerHTML = envBand() + '<div class="login"><div class="logo">OG <b>SKILLS</b>-PASS</div><p class="sub" style="text-align:center;margin-top:14px">Lädt …</p></div>'; return; }
  if (S.auth === 'out') { app.innerHTML = vLogin(); return; }
  if (S.auth === 'pending') { app.innerHTML = vMessage(S.pendingRole === 'disabled' ? 'Konto gesperrt' : 'Noch nicht freigeschaltet', S.pendingRole === 'disabled' ? 'Dieses Konto ist gesperrt. Bitte melde dich beim Lead-Coach.' : 'Dein Konto ist angelegt, aber noch nicht freigeschaltet. Bitte melde dich beim Lead-Coach.'); return; }
  let v;
  if (S.view === 'admin' && user().role !== 'lead') S.view = 'courses';
  if (S.view === 'admin') v = vAdmin(); else if (S.view === 'archcert') v = vArchCert(); else if (S.view === 'task') v = vTask(); else if (S.view === 'cert') v = vCert(); else if (S.view === 'course') v = vCourse(); else v = vCourses();
  app.innerHTML = header() + v + modal();
  fit(); window.scrollTo(0, y);
}
function vArchCert() {
  const a = (S.archList || []).find(x => x.id === S.ui.archI);
  if (!a) return '<button class="back" data-act="admin">← Verwaltung</button><div class="card mut">Archiv-Eintrag nicht gefunden.</div>';
  return inArch(a, ac => {
    const c = ac.courses.find(x => x.id === S.ui.archC), k = S.certKid;
    if (!c || !c.kids.includes(k)) return '<button class="back" data-act="archback">← Archiv</button><div class="card mut">Nicht gefunden.</div>';
    const i = c.kids.indexOf(k), prev = c.kids[i - 1], next = c.kids[i + 1];
    let h = '<button class="back" data-act="archback">← Archiv: ' + esc(a.semester.name) + '</button><div class="row" style="justify-content:space-between;margin-bottom:10px"><div><b>' + esc(S.kids[k] || k) + '</b><div class="mut">' + esc(c.name) + ' · ' + certItems(c, k).length + ' Skills</div></div><div class="row"><button class="btn ghost sm" data-act="certnav" data-k="' + (prev || '') + '" aria-label="Vorheriges Kind" ' + (prev ? '' : 'disabled style="opacity:.4"') + '>←</button><button class="btn ghost sm" data-act="certnav" data-k="' + (next || '') + '" aria-label="Nächstes Kind" ' + (next ? '' : 'disabled style="opacity:.4"') + '>→</button></div></div>';
    h += '<div class="tabs"><button class="' + (S.side === 'front' ? 'on' : '') + '" data-act="side" data-id="front">Vorderseite</button><button class="' + (S.side === 'back' ? 'on' : '') + '" data-act="side" data-id="back">Rückseite</button></div>';
    h += '<div class="prevwrap"><div class="sheet-scale">' + (S.side === 'front' ? sheetFront(c, k) : sheetBack(c, k)) + '</div></div><div class="row" style="margin-top:14px"><button class="btn" data-act="archprint" data-k="' + k + '">Diese Urkunde drucken</button></div>';
    return h;
  });
}
function fit() {
  document.querySelectorAll('.prevwrap').forEach(w => { const k = Math.min(1, w.clientWidth / 794); w.firstElementChild.style.transform = 'scale(' + k + ')'; w.style.height = (1122 * k) + 'px'; });
}
window.addEventListener('resize', fit);

/* ================= Aktionen ================= */
function go(view, extra) { S.view = view; Object.assign(S, extra || {}); render(); window.scrollTo(0, 0); }
function printHtml(html) {
  $('#print').innerHTML = html;
  try { window.print(); } catch (e) { toast('Drucken ist hier nicht möglich.'); }
}
function doPrint(ids) { const c = course(S.courseId); printHtml(ids.map(k => sheetFront(c, k) + sheetBack(c, k)).join('')); }
function readNum(k) {
  const el = document.getElementById('in_' + k); if (!el) return null;
  const n = parseFloat(String(el.value).replace(',', '.'));
  return isFinite(n) && n >= 0 ? n : null;
}
const scorePath = (c, k, t) => 'courseData/' + c + '/kids/' + k + '/scores/' + t;
const setV = (c, t, k, v) => run(FB.set(scorePath(c, k, t), v === undefined ? null : clean(v)));
function addAtt(k) {
  const n = readNum(k); if (n === null) { toast('Bitte eine Zahl eingeben.'); return; }
  const v = getV(S.courseId, S.taskId, k); const a = v && v.a ? Object.values(v.a) : [];
  setV(S.courseId, S.taskId, k, { a: [...a, n] });
}
const val = id => { const e = document.getElementById(id); return e ? e.value : ''; };
const chk = id => { const e = document.getElementById(id); return !!(e && e.checked); };
function leadOnly() { if (user().role !== 'lead') { toast('Das darf nur der Lead-Coach.'); return false; } return true; }

async function seed() {
  if (!leadOnly()) return;
  const tasks = {}; Object.entries(DEF_TASKS).forEach(([id, t], i) => { tasks[id] = Object.assign({}, t, { order: i + 1 }); });
  const stages = {}; Object.entries(DEF_STAGES).forEach(([id, s], i) => { stages[id] = Object.assign({}, s, { order: i + 1 }); });
  const kinds = {}; Object.entries(DEF_KINDS).forEach(([id, l], i) => { kinds[id] = { label: l, order: i + 1 }; });
  await run(FB.set('config', clean({ tasks, stages, kinds, cats: DEF_CATS, semester: DEF_SEMESTER })));
  toast('Standard geladen.');
}
async function loadArchive() {
  S.archList = null; render();
  try {
    const a = (await FB.get('archive')) || {};
    S.archList = Object.entries(a).map(([id, v]) => Object.assign({ id }, v)).sort((x, y) => (y.created || 0) - (x.created || 0));
  } catch (e) { S.archList = []; toast(errText(e)); }
  render();
}
async function doArchive() {
  const ps = S.ui.pendingSem || { name: 'Neues Semester', from: '', to: '' };
  const snap = { semester: R.cfg.semester || S.semester, tasks: R.cfg.tasks || {}, stages: R.cfg.stages || {}, kinds: R.cfg.kinds || {}, cats: R.cfg.cats || [], courses: R.courses || {}, courseData: R.cd || {}, created: FB.now() };
  const key = FB.key('archive');
  try {
    await FB.update(clean({ ['archive/' + key]: snap, courses: null, courseData: null, 'config/semester': ps }));
    S.ui.confirmArch = false; S.ui.pendingSem = null; S.ui.adminTab = 'arch'; S.courseId = null;
    toast('Archiviert. Das neue Semester ist leer, Kurse und Kinder legst du neu an.');
    await loadArchive();
  } catch (e) { console.error(e); toast(errText(e)); }
}

document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]'); if (!el) return;
  if (el.dataset.act === 'closemodal' && e.target.closest('[data-stop]') && !e.target.closest('button[data-act="closemodal"]')) return;
  const d = el.dataset, a = d.act, c = S.courseId ? course(S.courseId) : null;
  switch (a) {
    case 'login': doLogin(); break;
    case 'forgot': doForgot(); break;
    case 'logout': FB.signOut(); break;
    case 'pwchange': FB.resetPassword(user().email || (S.authUser && S.authUser.email)).then(() => toast('Mail zum Passwort-Ändern ist unterwegs.')).catch(err => toast(authErr(err))); break;
    case 'seed': seed(); break;
    case 'home': S.view = 'courses'; S.courseId = null; render(); window.scrollTo(0, 0); break;
    case 'admin': go('admin'); break;
    case 'admintab': S.ui.adminTab = d.id; if (d.id === 'arch') loadArchive(); else render(); break;
    case 'course': go('course', { courseId: d.id || S.courseId, tab: user().role === 'desk' || S.view === 'cert' ? 'cert' : (S.view === 'task' ? 'tasks' : S.tab) }); break;
    case 'tab': S.tab = d.id; render(); break;
    case 'task': go('task', { taskId: d.id }); break;
    case 'set': { const t = taskDef(S.taskId), cur = getV(S.courseId, S.taskId, d.k); const v = (t.type === 'pm') ? d.v : Number(d.v); setV(S.courseId, S.taskId, d.k, cur === v ? undefined : v); break; }
    case 'lvl': { const have = lvSet(getV(S.courseId, S.taskId, d.k)), n = Number(d.v); const nx = have.includes(n) ? have.filter(x => x !== n) : [...have, n]; setV(S.courseId, S.taskId, d.k, nx.length ? { l: Object.fromEntries(nx.map(x => [x, 1])) } : undefined); break; }
    case 'addatt': addAtt(d.k); break;
    case 'delatt': { const v = getV(S.courseId, S.taskId, d.k); const arr = v && v.a ? Object.values(v.a) : []; arr.pop(); setV(S.courseId, S.taskId, d.k, arr.length ? { a: arr } : undefined); break; }
    case 'stg': { const m = Object.assign({}, stMap(getV(S.courseId, S.taskId, d.k))); if (!m[d.v]) m[d.v] = Array(S.stages[d.v].n).fill(0); (S.ui.stgSel = S.ui.stgSel || {})[d.k] = d.v; setV(S.courseId, S.taskId, d.k, { st: m }); render(); break; }
    case 'cp': { const cur = getV(S.courseId, S.taskId, d.k), m = Object.assign({}, stMap(cur)), sel = stSel(d.k, cur); if (sel) { const arr = Object.values(m[sel] || []); while (arr.length < stgInfo(sel).n) arr.push(0); arr[+d.i] = arr[+d.i] ? 0 : 1; m[sel] = arr; setV(S.courseId, S.taskId, d.k, { st: m }); } break; }
    case 'stgrm': { const m = Object.assign({}, stMap(getV(S.courseId, S.taskId, d.k))); delete m[d.v]; if (S.ui.stgSel) S.ui.stgSel[d.k] = null; setV(S.courseId, S.taskId, d.k, Object.keys(m).length ? { st: m } : undefined); render(); break; }
    case 'compkid': S.ui.compKid = d.k; render(); break;
    case 'comp': { const k = S.ui.compKid, cur = ((S.comp[c.id] || {})[k] || {})[d.r], g = +d.v; run(FB.set('courseData/' + c.id + '/kids/' + k + '/comp/' + d.r, cur === g ? null : g)); break; }
    case 'addtask': S.ui.modal = 'addtask'; render(); break;
    case 'closemodal': S.ui.modal = null; S.ui.confirmDel = null; render(); break;
    case 'piclib': run(FB.set('courseData/' + c.id + '/extra/' + d.id, true)); S.ui.modal = null; render(); break;
    case 'newtask': {
      const name = val('nt_name').trim(); if (!name) { toast('Bitte einen Namen eingeben.'); return; }
      const type = val('nt_type'), id = FB.key('courseData/' + c.id + '/custom');
      const def = { cat: 'Zusatzaufgaben', name, type, hint: 'Eigene Zusatzaufgabe', video: '', lib: false };
      if (type === 'stars') def.max = 5; if (type === 'level') def.max = 3;
      if (type === 'num') { def.unit = val('nt_unit').trim() || 'Wdh'; def.better = val('nt_better'); }
      if (type === 'time') { def.unit = 's'; def.better = 'low'; }
      run(FB.update(clean({ ['courseData/' + c.id + '/custom/' + id]: def, ['courseData/' + c.id + '/extra/' + id]: true })));
      S.ui.modal = null; render(); break;
    }
    case 'rmtask': run(FB.set('courseData/' + c.id + '/extra/' + d.id, null)); S.view = 'course'; S.tab = 'tasks'; render(); window.scrollTo(0, 0); break;
    case 'cert': go('cert', { certKid: d.k, side: 'front' }); break;
    case 'certnav': if (d.k) { S.certKid = d.k; render(); } break;
    case 'side': S.side = d.id; render(); break;
    case 'print': doPrint([d.k]); break;
    case 'printall': doPrint(c.kids.filter(k => certItems(c, k).length || countComp(c, k))); break;
    case 'togglejoin': S.ui.join = !S.ui.join; render(); break;
    case 'join': run(FB.set('courses/' + d.id + '/coaches/' + user().uid, user().name || user().email)); S.ui.join = false; break;
    case 'leave': run(FB.set('courses/' + d.id + '/coaches/' + user().uid, null)); S.view = 'courses'; S.courseId = null; render(); break;
    /* --- Verwaltung --- */
    case 'import': {
      if (!leadOnly()) return;
      const lines = (val('imp') || '').split('\n').map(x => x.trim()).filter(Boolean); let ok = 0, miss = 0, dup = 0, made = 0; const up = {}, newC = {};
      const auto = chk('imp_auto'), kind = val('imp_kind');
      lines.forEach(l => {
        const p = l.split(/\t|;/).map(x => x.trim()); const name = p[0], cn = (p[1] || '').toLowerCase();
        let cid = null;
        if (cn) { const ex = S.courses.find(x => x.name.toLowerCase() === cn) || S.courses.find(x => x.name.toLowerCase().includes(cn)); if (ex) cid = ex.id; else if (newC[cn]) cid = newC[cn]; }
        if (!cid && auto && cn && name) {
          cid = FB.key('courses'); newC[cn] = cid; made++;
          up['courses/' + cid] = { name: p[1], when: '–', kind, level: 'Alle Stufen', order: FB.now() };
        }
        if (!name || !cid) { miss++; return; }
        const have = (S.courses.find(x => x.id === cid) || { kids: [] }).kids.some(k => S.kids[k] === name);
        const dupNew = Object.keys(up).some(pp => pp.startsWith('courseData/' + cid + '/') && up[pp].name === name);
        if (have || dupNew) { dup++; return; }
        up['courseData/' + cid + '/kids/' + FB.key('courseData/' + cid + '/kids')] = { name }; ok++;
      });
      S.ui.impText = ''; S.ui.impMsg = ok + ' Kinder importiert' + (made ? ', ' + made + ' Kurse neu angelegt' : '') + (dup ? ', ' + dup + ' schon vorhanden' : '') + (miss ? ', ' + miss + ' Zeile(n) ohne passenden Kurs (bitte prüfen)' : '') + '.';
      (ok ? run(FB.update(clean(up))) : Promise.resolve()).then(render); break;
    }
    case 'newcourse': {
      if (!leadOnly()) return;
      const name = val('nc_name').trim(); if (!name) { toast('Bitte einen Kursnamen eingeben.'); return; }
      const id = FB.key('courses'), cu = val('nc_coach'), u = S.usersList.find(x => x.uid === cu);
      const meta = { name, when: val('nc_when').trim() || '–', kind: val('nc_kind'), level: 'Alle Stufen', order: FB.now() };
      if (u) meta.coaches = { [u.uid]: u.name };
      run(FB.set('courses/' + id, clean(meta))).then(() => toast('Kurs angelegt.')); break;
    }
    case 'editcourse': S.ui.modal = 'editcourse'; S.ui.edit = d.id; S.ui.confirmDel = null; render(); break;
    case 'savecourse': {
      const cc = course(S.ui.edit); const name = val('ec_name').trim(); if (!name) { toast('Bitte einen Namen eingeben.'); return; }
      const coaches = {}; coachUsers().forEach(u => { if (chk('ec_c_' + u.uid)) coaches[u.uid] = u.name; });
      run(FB.update(clean({ ['courses/' + cc.id + '/name']: name, ['courses/' + cc.id + '/when']: val('ec_when').trim() || '–', ['courses/' + cc.id + '/kind']: val('ec_kind'), ['courses/' + cc.id + '/level']: val('ec_level'), ['courses/' + cc.id + '/coaches']: Object.keys(coaches).length ? coaches : null })));
      S.ui.modal = null; render(); break;
    }
    case 'askdelcourse': S.ui.confirmDel = d.id; render(); break;
    case 'delcourse': run(FB.update({ ['courses/' + d.id]: null, ['courseData/' + d.id]: null })); S.ui.modal = null; S.ui.confirmDel = null; render(); toast('Kurs gelöscht.'); break;
    case 'addkid': { const n = val('ak_' + d.c).trim(); if (!n) { toast('Bitte einen Namen eingeben.'); return; } run(FB.set('courseData/' + d.c + '/kids/' + FB.key('courseData/' + d.c + '/kids'), { name: n })); break; }
    case 'rmkid': run(FB.set('courseData/' + d.c + '/kids/' + d.k, null)); toast((S.kids[d.k] || 'Kind') + ' wurde aus dem Kurs entfernt.'); break;
    case 'edittask': S.ui.modal = 'edittask'; S.ui.edit = d.id; S.ui.confirmDel = null; render(); break;
    case 'savetask': {
      if (!leadOnly()) return;
      const name = val('et_name').trim(); if (!name) { toast('Bitte einen Namen eingeben.'); return; }
      let cat = val('et_cat'); if (cat === '__new') { cat = val('et_newcat').trim(); if (!cat) { toast('Bitte den Namen der neuen Kategorie eingeben.'); return; } }
      const up = {};
      if (!S.cats.includes(cat)) { const cats = S.cats.slice(); const zi = cats.indexOf('Zusatzaufgaben'); if (zi >= 0) cats.splice(zi, 0, cat); else cats.push(cat); up['config/cats'] = cats; }
      const type = val('et_type'), isNew = S.ui.edit === 'new', id = isNew ? FB.key('config/tasks') : S.ui.edit;
      const def = { cat, name, type, hint: val('et_hint'), video: val('et_video').trim(), kinds: Object.keys(S.kinds).filter(k => chk('et_k_' + k)), lib: chk('et_lib'), order: isNew ? FB.now() : ((R.cfg.tasks[id] || {}).order || FB.now()) };
      const mx = parseInt(val('et_max'), 10) || 0;
      if (type === 'stars') def.max = Math.min(10, Math.max(2, mx || 5));
      if (type === 'level') def.max = Math.min(10, Math.max(2, mx || 3));
      if (type === 'num' || type === 'time') { def.unit = val('et_unit').trim() || (type === 'time' ? 's' : 'Wdh'); def.better = val('et_better'); }
      up['config/tasks/' + id] = def;
      run(FB.update(clean(up))).then(() => toast('Gespeichert. Gilt ab sofort für alle Kurse.')); S.ui.modal = null; render(); break;
    }
    case 'askdel': S.ui.confirmDel = d.id; render(); break;
    case 'deltask': run(FB.set('config/tasks/' + d.id, null)); S.ui.modal = null; S.ui.confirmDel = null; render(); toast('Aufgabe gelöscht. Schon erfasste Ergebnisse bleiben gespeichert, werden aber nicht mehr angezeigt.'); break;
    case 'addkind': { const n = val('nk_name').trim(); if (!n) { toast('Bitte einen Namen eingeben.'); return; } run(FB.set('config/kinds/' + FB.key('config/kinds'), { label: n, order: FB.now() })); break; }
    case 'addstage': run(FB.set('config/stages/' + FB.key('config/stages'), { label: 'Neue Stage', n: 5, col: '#a78bfa', video: '', order: FB.now() })); break;
    case 'rmstage': {
      const used = Object.values(S.scores).some(tt => Object.values(tt).some(m => Object.values(m).some(v => v && stKeys(v).includes(d.id))));
      if (used) { toast('Diese Stage ist schon bei Kindern eingetragen und kann nicht gelöscht werden.'); return; }
      run(FB.set('config/stages/' + d.id, null)); break;
    }
    case 'savesem': run(FB.set('config/semester', { name: val('se_name').trim() || S.semester.name, from: val('se_from'), to: val('se_to') })).then(() => toast('Semester gespeichert.')); break;
    case 'askarch': { if (!val('ns_name').trim()) { toast('Bitte zuerst den Namen des neuen Semesters eingeben.'); return; } S.ui.pendingSem = { name: val('ns_name').trim(), from: val('ns_from'), to: val('ns_to') }; S.ui.confirmArch = true; render(); break; }
    case 'cancelarch': S.ui.confirmArch = false; render(); break;
    case 'archive': if (leadOnly()) doArchive(); break;
    case 'archopen': S.ui.arch = S.ui.arch === d.id ? null : d.id; render(); break;
    case 'archcert': S.ui.archI = d.i; S.ui.archC = d.c; go('archcert', { certKid: d.k, side: 'front' }); break;
    case 'archback': S.view = 'admin'; S.ui.adminTab = 'arch'; render(); window.scrollTo(0, 0); break;
    case 'archprint': { const a = S.archList.find(x => x.id === S.ui.archI); printHtml(inArch(a, ac => { const cc = ac.courses.find(x => x.id === S.ui.archC); return sheetFront(cc, d.k) + sheetBack(cc, d.k); })); break; }
    case 'archprintall': { const a = S.archList.find(x => x.id === d.i); printHtml(inArch(a, ac => { const cc = ac.courses.find(x => x.id === d.c); return cc.kids.filter(k => certItems(cc, k).length || countComp(cc, k)).map(k => sheetFront(cc, k) + sheetBack(cc, k)).join(''); })); break; }
    case 'pwmail': FB.resetPassword(d.e).then(() => toast('Passwort-Mail an ' + d.e + ' gesendet.')).catch(err => toast(authErr(err))); break;
    case 'createusers': createUsers(); break;
    case 'backup': doBackup(); break;
  }
});
async function doBackup() {
  if (!leadOnly()) return;
  try {
    const out = { exportiert: new Date().toISOString() };
    for (const p of ['config', 'courses', 'courseData', 'archive', 'users']) out[p] = (await FB.get(p)) || null;
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(out, null, 1)], { type: 'application/json' }));
    a.download = 'skillspass-backup-' + new Date().toISOString().slice(0, 10) + '.json'; document.body.appendChild(a); a.click(); a.remove();
    toast('Backup heruntergeladen.');
  } catch (e) { console.error(e); toast(errText(e)); }
}
async function createUsers() {
  if (!leadOnly()) return;
  const lines = val('nu_list').split('\n').map(x => x.trim()).filter(Boolean), pw = val('nu_pw'), role = val('nu_role');
  S.ui.nuText = val('nu_list'); S.ui.nuPw = pw;
  if (pw.length < 8) { toast('Das Start-Passwort braucht mindestens 8 Zeichen.'); return; }
  if (!lines.length) { toast('Bitte Name und E-Mail eintragen.'); return; }
  const msgs = [];
  for (const l of lines) {
    const p = l.split(/\t|;/).map(x => x.trim()); const name = p[0], email = (p[1] || '').toLowerCase();
    if (!name || !/^\S+@\S+\.\S+$/.test(email)) { msgs.push({ ok: false, t: 'Zeile übersprungen (Name; E-Mail erwartet): ' + l }); continue; }
    try {
      const uid = await FB.createAccount(email, pw);
      await FB.set('users/' + uid, { name, email, role, created: FB.now() });
      msgs.push({ ok: true, t: name + ' (' + email + ') angelegt.' });
    } catch (err) { msgs.push({ ok: false, t: name + ': ' + (/permission/i.test(err.code || err.message || '') ? 'keine Berechtigung' : authErr(err)) }); }
  }
  S.ui.nuMsg = msgs; if (msgs.every(m => m.ok)) { S.ui.nuText = ''; S.ui.nuPw = ''; } render();
}
async function doLogin() {
  const email = val('lg_mail').trim(), pw = val('lg_pw'); S.ui.lgMail = email; S.ui.lgErr = ''; S.ui.lgOk = '';
  if (!email || !pw) { S.ui.lgErr = 'Bitte E-Mail und Passwort eingeben.'; render(); return; }
  try { await FB.signIn(email, pw); } catch (e) { S.ui.lgErr = authErr(e); render(); }
}
async function doForgot() {
  const email = val('lg_mail').trim(); S.ui.lgMail = email; S.ui.lgErr = ''; S.ui.lgOk = '';
  if (!email) { S.ui.lgErr = 'Bitte zuerst deine E-Mail eintragen.'; render(); return; }
  try { await FB.resetPassword(email); S.ui.lgOk = 'Falls es ein Konto gibt, ist eine Mail zum Zurücksetzen unterwegs.'; } catch (e) { S.ui.lgErr = authErr(e); }
  render();
}
document.addEventListener('change', e => {
  const t = e.target, d = t.dataset || {};
  if (d.move && t.value) {
    if (!leadOnly()) return;
    const from = d.from, to = t.value, k = d.move; const kid = R.cd[from] && R.cd[from].kids && R.cd[from].kids[k];
    if (!kid) return;
    run(FB.update(clean({ ['courseData/' + to + '/kids/' + k]: kid, ['courseData/' + from + '/kids/' + k]: null }))).then(() => toast((S.kids[k] || 'Kind') + ' ist jetzt in ' + (course(to) || {}).name + '. Die Ergebnisse gehen mit.')); return;
  }
  if (d.urole) { if (leadOnly()) run(FB.set('users/' + d.urole + '/role', t.value)).then(() => toast('Rolle geändert.')); return; }
  if (d.kn) { run(FB.set('config/kinds/' + d.kn + '/label', t.value.trim() || S.kinds[d.kn])); return; }
  if (d.sn) { run(FB.set('config/stages/' + d.sn + '/label', t.value.trim() || S.stages[d.sn].label)); return; }
  if (d.sc) { run(FB.set('config/stages/' + d.sc + '/n', Math.min(20, Math.max(1, parseInt(t.value, 10) || 5)))); toast('Checkpoints angepasst.'); return; }
  if (d.scol) { run(FB.set('config/stages/' + d.scol + '/col', t.value)); return; }
  if (d.sv) { run(FB.set('config/stages/' + d.sv + '/video', t.value.trim())); return; }
});
document.addEventListener('input', e => {
  const id = e.target.id;
  if (id === 'imp') S.ui.impText = e.target.value;
  if (id === 'lg_mail') S.ui.lgMail = e.target.value;
});
document.addEventListener('keydown', e => {
  if (e.key === 'Enter' && e.target.dataset && e.target.dataset.in) { e.preventDefault(); addAtt(e.target.dataset.in); }
  if (e.key === 'Enter' && (e.target.id === 'lg_pw' || e.target.id === 'lg_mail')) { e.preventDefault(); doLogin(); }
  if (e.key === 'Escape' && S.ui.modal) { S.ui.modal = null; render(); }
});
render();
