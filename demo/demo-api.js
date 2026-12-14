// 체험판: 서버 없이 이 기기 브라우저 안에서만 돌아가는 가짜 API.
// server.js의 /api/* 와 같은 응답을 돌려준다. 데이터는 localStorage(안 되면 메모리)에만 저장된다.
{
const KEY = 'mb.demo.db';
const blank = () => ({ seq: 1, families: [], children: [], boards: [], missions: [], scores: [], goals: [] });
let D;
try { D = JSON.parse(localStorage.getItem(KEY)) || blank(); } catch { D = blank(); }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(D)); } catch {} };
const id = () => D.seq++;
const now = () => new Date().toISOString();
const pad2 = (n) => String(n).padStart(2, '0');
const localDay = (d = new Date()) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const shift = (s, n) => { const [y, m, d] = s.split('-').map(Number); return localDay(new Date(y, m - 1, d + n)); };

class E extends Error { constructor(c, m) { super(m); this.code = c; } }
const fail = (c, m) => { throw new E(c, m); };
const str = (v, max = 60) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const int = (v) => (Number.isInteger(Number(v)) ? Number(v) : NaN);
const isDay = (d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d);
const editableDays = (role) => { const back = role === 'parent' ? 7 : 1; return Array.from({ length: back + 1 }, (_, i) => shift(localDay(), i - back)); };
const mustEdit = (day, auth) => { if (!editableDays(auth.role).includes(day)) fail(400, auth.role === 'parent' ? '부모는 일주일 전까지만 고칠 수 있어요. 그 전 날은 보기만 돼요' : '오늘과 어제만 입력할 수 있어요. 다른 날은 보기만 돼요'); };
const AV = ['sun', 'star', 'moon', 'cloud', 'leaf', 'flower', 'heart', 'drop'];
const sign = (p) => btoa(encodeURIComponent(JSON.stringify(p)));
const verify = (t) => { try { return JSON.parse(decodeURIComponent(atob(t))); } catch { return null; } };

const nickKey = (v) => String(v || '').normalize('NFC').replace(/[\s\u3000\u200b]+/g, '').toLowerCase();
const findFamily = (input) => {
  const key = nickKey(input); if (!key) return null;
  const f = D.families.find((x) => x.nick_key === key); if (f) return f;
  const code = key.toUpperCase();
  return /^[A-Z0-9]{6}$/.test(code) ? D.families.find((x) => x.code === code) || null : null;
};
const childOf = (a, cid) => {
  const c = D.children.find((x) => x.id === cid && x.family_id === a.fid);
  if (!c) fail(404, '아이를 찾을 수 없어요');
  if (a.role === 'child' && a.cid !== c.id) fail(403, '권한이 없어요');
  return c;
};
const parentOnly = (a) => { if (a.role !== 'parent') fail(403, '부모만 할 수 있어요'); };
const sum = (arr) => arr.reduce((t, s) => t + s.points, 0);
const total = (cid) => sum(D.scores.filter((s) => s.child_id === cid));
const goalsOf = (cid) => D.goals.filter((g) => g.child_id === cid)
  .sort((a, b) => (!!a.given_at - !!b.given_at) || a.id - b.id)
  .map((g) => ({ id: g.id, title: g.title, target: g.target, reward: g.reward, startDay: g.start_day,
    earned: sum(D.scores.filter((s) => s.child_id === cid && s.day >= g.start_day)), achievedAt: g.achieved_at, givenAt: g.given_at }));
const refreshGoals = (cid) => goalsOf(cid).forEach((v) => {
  const g = D.goals.find((x) => x.id === v.id);
  if (!g.achieved_at && v.earned >= v.target) g.achieved_at = now();
  if (g.achieved_at && !g.given_at && v.earned < v.target) g.achieved_at = null;
});
const delChild = (cid) => {
  const bids = D.boards.filter((b) => b.child_id === cid).map((b) => b.id);
  bids.forEach(delBoard);
  D.scores = D.scores.filter((s) => s.child_id !== cid);
  D.goals = D.goals.filter((g) => g.child_id !== cid);
  D.children = D.children.filter((c) => c.id !== cid);
};
const delMission = (mid) => { D.missions = D.missions.filter((m) => m.id !== mid); D.scores = D.scores.filter((s) => s.mission_id !== mid); };
const delBoard = (bid) => { D.missions.filter((m) => m.board_id === bid).forEach((m) => delMission(m.id)); D.boards = D.boards.filter((b) => b.id !== bid); };
const boardOf = (a, bid) => { const b = D.boards.find((x) => x.id === bid); if (!b) fail(404, '미션 판을 찾을 수 없어요'); childOf(a, b.child_id); return b; };
const goalOf = (a, gid) => { const g = D.goals.find((x) => x.id === gid); if (!g) fail(404, '목표를 찾을 수 없어요'); childOf(a, g.child_id); return g; };

const R = [];
const on = (method, pattern, fn, open) => {
  const keys = [];
  R.push({ method, re: new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => (keys.push(k), '([^/]+)')) + '$'), keys, fn, open });
};

on('POST', '/api/family', ({ body }) => {
  if (!/^\d{4,6}$/.test(String(body.pin || ''))) fail(400, '부모 PIN은 숫자 4~6자리예요');
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let code;
  do { code = Array.from({ length: 6 }, () => abc[Math.floor(Math.random() * abc.length)]).join(''); } while (D.families.some((f) => f.code === code));
  const f = { id: id(), code, pin: String(body.pin) }; D.families.push(f);
  return { code, token: sign({ fid: f.id, role: 'parent' }) };
}, true);
on('GET', '/api/family/:code', ({ params }) => {
  const f = findFamily(params.code); if (!f) fail(404, '그런 가족 이름이나 코드를 찾을 수 없어요');
  return { code: f.code, nickname: f.nickname || null, children: D.children.filter((c) => c.family_id === f.id).map((c) => ({ id: c.id, name: c.name, avatar: c.avatar, hasPin: !!c.pin })) };
}, true);
on('POST', '/api/login', ({ body }) => {
  const f = findFamily(str(body.code, 40)); if (!f) fail(404, '그런 가족 이름이나 코드를 찾을 수 없어요');
  if (body.role === 'parent') { if (String(body.pin) !== f.pin) fail(401, 'PIN이 맞지 않아요'); return { token: sign({ fid: f.id, role: 'parent' }) }; }
  const c = D.children.find((x) => x.id === int(body.childId) && x.family_id === f.id); if (!c) fail(404, '아이를 찾을 수 없어요');
  if (c.pin && String(body.pin || '') !== c.pin) fail(401, 'PIN이 맞지 않아요');
  return { token: sign({ fid: f.id, role: 'child', cid: c.id }) };
}, true);
on('GET', '/api/me', ({ auth }) => {
  const f = D.families.find((x) => x.id === auth.fid); if (!f) fail(401, '다시 로그인해 주세요');
  const kids = D.children.filter((c) => c.family_id === auth.fid && (auth.role === 'parent' || c.id === auth.cid));
  if (auth.role === 'child' && !kids.length) fail(401, '다시 로그인해 주세요');
  return { role: auth.role, code: f.code, nickname: f.nickname || null, childId: auth.cid || null, editableDays: editableDays(auth.role), children: kids.map((c) => ({
    id: c.id, name: c.name, avatar: c.avatar, hasPin: !!c.pin, total: total(c.id),
    boards: D.boards.filter((b) => b.child_id === c.id).sort((a, b) => b.active - a.active || a.id - b.id).map((b) => ({ id: b.id, title: b.title, active: b.active })),
    goals: goalsOf(c.id) })) };
});
on('POST', '/api/children', ({ auth, body }) => {
  parentOnly(auth); const name = str(body.name, 20); if (!name) fail(400, '별명을 적어 주세요');
  const pin = String(body.pin || ''); if (pin && !/^\d{4}$/.test(pin)) fail(400, '아이 PIN은 숫자 4자리예요');
  const c = { id: id(), family_id: auth.fid, name, avatar: AV.includes(body.avatar) ? body.avatar : 'sun', pin: pin || null };
  D.children.push(c); D.boards.push({ id: id(), child_id: c.id, title: '매일 미션', active: 1 });
  return { id: c.id };
});
on('PATCH', '/api/children/:id', ({ auth, body, params }) => {
  parentOnly(auth); const c = childOf(auth, int(params.id));
  if (body.name !== undefined) { const n = str(body.name, 20); if (!n) fail(400, '별명을 적어 주세요'); c.name = n; }
  if (AV.includes(body.avatar)) c.avatar = body.avatar;
  if (body.pin !== undefined) { if (body.pin === '') c.pin = null; else if (/^\d{4}$/.test(String(body.pin))) c.pin = String(body.pin); else fail(400, '아이 PIN은 숫자 4자리예요'); }
  return { ok: true };
});
on('DELETE', '/api/children/:id', ({ auth, params }) => { parentOnly(auth); delChild(childOf(auth, int(params.id)).id); return { ok: true }; });
on('PATCH', '/api/family', ({ auth, body }) => {
  parentOnly(auth); if (!/^\d{4,6}$/.test(String(body.pin || ''))) fail(400, '부모 PIN은 숫자 4~6자리예요');
  D.families.find((f) => f.id === auth.fid).pin = String(body.pin); return { ok: true };
});
on('PUT', '/api/family/nickname', ({ auth, body }) => {
  parentOnly(auth); const f = D.families.find((x) => x.id === auth.fid);
  if (body.nickname === '' || body.nickname == null) { f.nickname = null; f.nick_key = null; return { nickname: null }; }
  const name = String(body.nickname).normalize('NFC').replace(/\s+/g, ' ').trim(); const key = nickKey(name);
  if (key.length < 2 || key.length > 20) fail(400, '가족 이름은 띄어쓰기 빼고 2~20자예요');
  if (!/[가-힣]/.test(name)) fail(400, '가족 이름에 한글을 한 글자 이상 넣어 주세요');
  if (!/^[가-힣ㄱ-ㅎㅏ-ㅣa-zA-Z0-9 ]+$/.test(name)) fail(400, '가족 이름은 한글, 영문, 숫자, 띄어쓰기만 쓸 수 있어요');
  if (D.families.some((x) => x.nick_key === key && x.id !== f.id)) fail(409, '이미 다른 가족이 쓰는 이름이에요. 조금 바꿔 주세요');
  f.nickname = name; f.nick_key = key; return { nickname: name };
});
on('DELETE', '/api/family', ({ auth }) => {
  parentOnly(auth); D.children.filter((c) => c.family_id === auth.fid).forEach((c) => delChild(c.id));
  D.families = D.families.filter((f) => f.id !== auth.fid); return { ok: true };
});
on('POST', '/api/boards', ({ auth, body }) => {
  parentOnly(auth); const c = childOf(auth, int(body.childId)); const t = str(body.title, 30); if (!t) fail(400, '미션 판 이름을 적어 주세요');
  const b = { id: id(), child_id: c.id, title: t, active: 1 }; D.boards.push(b); return { id: b.id };
});
on('PATCH', '/api/boards/:id', ({ auth, body, params }) => {
  parentOnly(auth); const b = boardOf(auth, int(params.id));
  if (body.title !== undefined) { const t = str(body.title, 30); if (!t) fail(400, '미션 판 이름을 적어 주세요'); b.title = t; }
  if (body.active !== undefined) b.active = body.active ? 1 : 0; return { ok: true };
});
on('DELETE', '/api/boards/:id', ({ auth, params }) => { parentOnly(auth); const b = boardOf(auth, int(params.id)); delBoard(b.id); refreshGoals(b.child_id); return { ok: true }; });
on('GET', '/api/day', ({ auth, query }) => {
  const c = childOf(auth, int(query.get('childId'))); const day = query.get('day'); if (!isDay(day)) fail(400, '날짜가 올바르지 않아요');
  const missions = D.missions.filter((m) => m.child_id === c.id && m.day === day)
    .map((m) => ({ id: m.id, boardId: m.board_id, title: m.title, createdBy: m.created_by, createdAt: m.created_at }));
  const scores = D.scores.filter((s) => s.child_id === c.id && s.day === day)
    .map((s) => ({ id: s.id, missionId: s.mission_id, points: s.points, note: s.note, createdAt: s.created_at }));
  const from = shift(day, -13); const wk = {};
  D.scores.filter((s) => s.child_id === c.id && s.day >= from && s.day <= day).forEach((s) => { wk[s.day] = (wk[s.day] || 0) + s.points; });
  const rec = new Map();
  D.missions.filter((m) => m.child_id === c.id && m.created_by === auth.role).sort((a, b) => b.id - a.id).forEach((m) => {
    const k = m.board_id + '\n' + m.title; if (!rec.has(k)) rec.set(k, { boardId: m.board_id, title: m.title });
  });
  const per = {}; const recent = [...rec.values()].filter((r) => (per[r.boardId] = (per[r.boardId] || 0) + 1) <= 30);
  return { day, missions, scores, week: Object.entries(wk).map(([d, pts]) => ({ day: d, pts })), recent, total: total(c.id) };
});
on('GET', '/api/month', ({ auth, query }) => {
  const c = childOf(auth, int(query.get('childId'))); const month = query.get('month');
  if (!/^\d{4}-\d{2}$/.test(month || '')) fail(400, '달이 올바르지 않아요');
  const days = {}; const at = (d) => (days[d] ||= { day: d, missions: 0, waiting: 0, points: 0 });
  D.missions.filter((m) => m.child_id === c.id && m.day.startsWith(month + '-')).forEach((m) => {
    at(m.day).missions++; if (!D.scores.some((s) => s.mission_id === m.id)) at(m.day).waiting++;
  });
  D.scores.filter((s) => s.child_id === c.id && s.day.startsWith(month + '-')).forEach((s) => { at(s.day).points += s.points; });
  return { month, days: Object.values(days).sort((a, b) => a.day.localeCompare(b.day)) };
});
on('POST', '/api/missions', ({ auth, body }) => {
  const b = boardOf(auth, int(body.boardId)); if (!b.active) fail(400, '쉬고 있는 미션 판이에요'); if (!isDay(body.day)) fail(400, '날짜가 올바르지 않아요');
  mustEdit(body.day, auth);
  const titles = (Array.isArray(body.titles) ? body.titles : [body.title]).map((t) => str(t, 60)).filter(Boolean).slice(0, 20);
  if (!titles.length) fail(400, '미션 내용을 적어 주세요');
  titles.forEach((t) => D.missions.push({ id: id(), board_id: b.id, child_id: b.child_id, title: t, day: body.day, created_by: auth.role, created_at: now() }));
  return { ok: true };
});
on('DELETE', '/api/missions/:id', ({ auth, params }) => {
  const m = D.missions.find((x) => x.id === int(params.id)); if (!m) fail(404, '미션을 찾을 수 없어요'); childOf(auth, m.child_id); mustEdit(m.day, auth);
  if (auth.role === 'child' && D.scores.some((s) => s.mission_id === m.id)) fail(400, '점수를 받은 미션은 지울 수 없어요');
  delMission(m.id); refreshGoals(m.child_id); return { ok: true };
});
on('POST', '/api/scores', ({ auth, body }) => {
  parentOnly(auth); const p = int(body.points);
  if (!Number.isInteger(p) || p === 0 || Math.abs(p) > 1000) fail(400, '점수는 -1000~1000 사이 정수예요');
  const note = str(body.note, 40) || null;
  const ids = Array.isArray(body.missionIds) ? body.missionIds.map(int).filter(Number.isInteger) : [];
  if (ids.length) {
    const rows = ids.map((x) => { const m = D.missions.find((y) => y.id === x); if (!m) fail(404, '미션을 찾을 수 없어요'); childOf(auth, m.child_id); mustEdit(m.day, auth); return m; });
    rows.forEach((m) => D.scores.push({ id: id(), child_id: m.child_id, mission_id: m.id, points: p, note, day: m.day, created_at: now() }));
    new Set(rows.map((m) => m.child_id)).forEach(refreshGoals); return { count: rows.length };
  }
  const c = childOf(auth, int(body.childId)); if (!isDay(body.day)) fail(400, '날짜가 올바르지 않아요'); mustEdit(body.day, auth);
  D.scores.push({ id: id(), child_id: c.id, mission_id: null, points: p, note, day: body.day, created_at: now() });
  refreshGoals(c.id); return { count: 1 };
});
on('DELETE', '/api/scores/:id', ({ auth, params }) => {
  parentOnly(auth); const s = D.scores.find((x) => x.id === int(params.id)); if (!s) fail(404, '점수를 찾을 수 없어요'); childOf(auth, s.child_id); mustEdit(s.day, auth);
  D.scores = D.scores.filter((x) => x.id !== s.id); refreshGoals(s.child_id); return { ok: true };
});
on('POST', '/api/goals', ({ auth, body }) => {
  parentOnly(auth); const c = childOf(auth, int(body.childId));
  const title = str(body.title, 30), reward = str(body.reward, 40), target = int(body.target);
  if (!title || !reward) fail(400, '목표 이름과 상품을 적어 주세요'); if (!(target > 0 && target <= 100000)) fail(400, '목표 점수는 1 이상이에요');
  D.goals.push({ id: id(), child_id: c.id, title, target, reward, start_day: isDay(body.startDay) ? body.startDay : localDay(), achieved_at: null, given_at: null });
  refreshGoals(c.id); return { ok: true };
});
on('PATCH', '/api/goals/:id', ({ auth, body, params }) => {
  parentOnly(auth); const g = goalOf(auth, int(params.id));
  const title = body.title !== undefined ? str(body.title, 30) : g.title, reward = body.reward !== undefined ? str(body.reward, 40) : g.reward;
  const target = body.target !== undefined ? int(body.target) : g.target;
  if (!title || !reward || !(target > 0)) fail(400, '입력을 확인해 주세요');
  Object.assign(g, { title, reward, target });
  if (body.given === true) g.given_at = now(); if (body.given === false) g.given_at = null;
  refreshGoals(g.child_id); return { ok: true };
});
on('DELETE', '/api/goals/:id', ({ auth, params }) => { parentOnly(auth); const g = goalOf(auth, int(params.id)); D.goals = D.goals.filter((x) => x.id !== g.id); return { ok: true }; });

const realFetch = window.fetch.bind(window);
window.fetch = async (input, init = {}) => {
  const url = new URL(typeof input === 'string' ? input : input.url, location.href);
  if (!url.pathname.startsWith('/api/') && !url.href.includes('/api/')) return realFetch(input, init);
  const path = url.pathname.slice(url.pathname.indexOf('/api/'));
  const method = (init.method || 'GET').toUpperCase();
  const reply = (code, obj) => new Response(JSON.stringify(obj), { status: code, headers: { 'Content-Type': 'application/json' } });
  await new Promise((r) => setTimeout(r, 60));
  try {
    const r = R.find((x) => x.method === method && x.re.test(path)); if (!r) fail(404, '없는 주소예요');
    const m = path.match(r.re); const params = Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
    const h = init.headers || {}; const auth = verify(String(h.Authorization || '').replace(/^Bearer /, ''));
    if (!r.open && !auth) fail(401, '다시 로그인해 주세요');
    const out = r.fn({ auth, body: init.body ? JSON.parse(init.body) : {}, params, query: url.searchParams });
    if (method !== 'GET') save();
    return reply(200, JSON.parse(JSON.stringify(out)));
  } catch (e) { return reply(e.code || 500, { error: e.code ? e.message : '오류가 났어요' }); }
};

// 체험판 안내 띠와 처음부터 다시 하기
window.addEventListener('DOMContentLoaded', () => {
  const bar = document.createElement('div');
  bar.className = 'demo-bar';
  bar.innerHTML = '<span>체험판 · 이 기기에만 저장돼요. 나가기를 누르면 부모와 아이를 바꿔 볼 수 있어요</span><button type="button">초기화</button>';
  bar.querySelector('button').onclick = () => {
    try { ['mb.demo.db', 'mb.token', 'mb.code', 'mb.name', 'mb.child'].forEach((k) => localStorage.removeItem(k)); } catch {}
    D = blank(); location.reload();
  };
  document.body.prepend(bar);
});
}
