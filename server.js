// 매일 미션 점수판 — 의존성 없는 Node.js 서버 (node:http + node:sqlite)
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

// 날짜 기준 시간대 (기본: 한국). 설정 파일의 TZ로 바꿀 수 있다
process.env.TZ ||= 'Asia/Seoul';
const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });

// 토큰 서명 키: 환경변수가 없으면 data 폴더에 한 번 만들어 둔다
const SECRET = process.env.SECRET || (() => {
  const f = path.join(DATA_DIR, 'secret.key');
  if (!fs.existsSync(f)) fs.writeFileSync(f, crypto.randomBytes(32).toString('hex'));
  return fs.readFileSync(f, 'utf8').trim();
})();

const db = new DatabaseSync(path.join(DATA_DIR, 'mission.db'));
db.exec(`
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
-- 지운 데이터 자리를 0으로 덮어써서 파일에 흔적이 남지 않게
PRAGMA secure_delete = ON;
CREATE TABLE IF NOT EXISTS families (
  id INTEGER PRIMARY KEY, code TEXT UNIQUE NOT NULL, parent_pin TEXT NOT NULL,
  created_at TEXT DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS children (
  id INTEGER PRIMARY KEY, family_id INTEGER NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  name TEXT NOT NULL, avatar TEXT NOT NULL DEFAULT 'sun', pin TEXT,
  created_at TEXT DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS boards (
  id INTEGER PRIMARY KEY, child_id INTEGER NOT NULL REFERENCES children(id) ON DELETE CASCADE,
  title TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS missions (
  id INTEGER PRIMARY KEY, board_id INTEGER NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  child_id INTEGER NOT NULL REFERENCES children(id) ON DELETE CASCADE,
  title TEXT NOT NULL, day TEXT NOT NULL, created_by TEXT NOT NULL DEFAULT 'child',
  created_at TEXT DEFAULT (datetime('now')));
CREATE INDEX IF NOT EXISTS missions_child_day ON missions(child_id, day);
CREATE TABLE IF NOT EXISTS scores (
  id INTEGER PRIMARY KEY, child_id INTEGER NOT NULL REFERENCES children(id) ON DELETE CASCADE,
  mission_id INTEGER REFERENCES missions(id) ON DELETE CASCADE,
  points INTEGER NOT NULL, note TEXT, day TEXT NOT NULL,
  created_at TEXT DEFAULT (datetime('now')));
CREATE INDEX IF NOT EXISTS scores_child ON scores(child_id, day);
CREATE TABLE IF NOT EXISTS goals (
  id INTEGER PRIMARY KEY, child_id INTEGER NOT NULL REFERENCES children(id) ON DELETE CASCADE,
  title TEXT NOT NULL, target INTEGER NOT NULL, reward TEXT NOT NULL,
  start_day TEXT NOT NULL, achieved_at TEXT, given_at TEXT,
  created_at TEXT DEFAULT (datetime('now')));
`);

// 가족 이름(닉네임) 칸 추가 — 기존 DB도 자동으로 바뀐다
if (!db.prepare('PRAGMA table_info(families)').all().some((c) => c.name === 'nickname')) {
  db.exec('ALTER TABLE families ADD COLUMN nickname TEXT; ALTER TABLE families ADD COLUMN nick_key TEXT;');
}
db.exec('CREATE UNIQUE INDEX IF NOT EXISTS families_nick_key ON families(nick_key) WHERE nick_key IS NOT NULL');

// ---------- helpers ----------
const hashPin = (pin, salt = crypto.randomBytes(8).toString('hex')) =>
  salt + ':' + crypto.scryptSync(String(pin), salt, 32).toString('hex');
const checkPin = (pin, stored) => {
  if (!stored) return true; // 자녀 PIN 미설정
  const [salt, h] = stored.split(':');
  const a = Buffer.from(hashPin(pin, salt).split(':')[1], 'hex');
  return crypto.timingSafeEqual(a, Buffer.from(h, 'hex'));
};
const sign = (payload) => {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return body + '.' + crypto.createHmac('sha256', SECRET).update(body).digest('base64url');
};
const verify = (token) => {
  if (!token) return null;
  const [body, sig] = token.split('.');
  if (!body || !sig) return null;
  const good = crypto.createHmac('sha256', SECRET).update(body).digest('base64url');
  if (sig.length !== good.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(good))) return null;
  try { return JSON.parse(Buffer.from(body, 'base64url').toString()); } catch { return null; }
};
const newCode = () => {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 헷갈리는 0/O/1/I 제외
  for (;;) {
    let c = ''; for (let i = 0; i < 6; i++) c += abc[crypto.randomInt(abc.length)];
    if (!db.prepare('SELECT 1 FROM families WHERE code=?').get(c)) return c;
  }
};
// 가족 이름 비교 키: 띄어쓰기 전부 빼고, 영문은 소문자로 (한글 자모는 NFC로 맞춤)
const nickKey = (v) => String(v || '').normalize('NFC').replace(/[\s\u3000\u200b]+/g, '').toLowerCase();
const checkNick = (v) => {
  const name = String(v || '').normalize('NFC').replace(/\s+/g, ' ').trim();
  const key = nickKey(name);
  if (key.length < 2 || key.length > 20) fail(400, '가족 이름은 띄어쓰기 빼고 2~20자예요');
  if (!/[가-힣]/.test(name)) fail(400, '가족 이름에 한글을 한 글자 이상 넣어 주세요');
  if (!/^[가-힣ㄱ-ㅎㅏ-ㅣa-zA-Z0-9 ]+$/.test(name)) fail(400, '가족 이름은 한글, 영문, 숫자, 띄어쓰기만 쓸 수 있어요');
  return { name, key };
};
// 가족 이름 또는 6자리 코드로 가족 찾기
const findFamily = (input) => {
  const key = nickKey(input);
  if (!key) return null;
  const byName = db.prepare('SELECT * FROM families WHERE nick_key=?').get(key);
  if (byName) return byName;
  const code = key.toUpperCase();
  return /^[A-Z0-9]{6}$/.test(code) ? db.prepare('SELECT * FROM families WHERE code=?').get(code) : null;
};
const isDay = (d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d);
const pad2 = (n) => String(n).padStart(2, '0');
const localDay = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
// 입력(미션 추가·삭제, 점수 주기·취소)은 오늘과 어제만 된다. 다른 날은 보기만.
// 아이: 오늘·어제 / 부모: 오늘과 지난 7일
const EDIT_BACK = { child: 1, parent: 7 };
const editableDays = (role) => {
  const out = []; const t = new Date();
  for (let i = EDIT_BACK[role] ?? 1; i >= 0; i--) { const d = new Date(t); d.setDate(t.getDate() - i); out.push(localDay(d)); }
  return out;
};
const mustEdit = (day, auth) => {
  if (!editableDays(auth.role).includes(day))
    fail(400, auth.role === 'parent' ? '부모는 일주일 전까지만 고칠 수 있어요. 그 전 날은 보기만 돼요' : '오늘과 어제만 입력할 수 있어요. 다른 날은 보기만 돼요');
};
const str = (v, max = 60) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const int = (v) => (Number.isInteger(Number(v)) ? Number(v) : NaN);
const AVATARS = ['sun', 'star', 'moon', 'cloud', 'leaf', 'flower', 'heart', 'drop'];

class HttpError extends Error { constructor(code, msg) { super(msg); this.code = code; } }
const fail = (code, msg) => { throw new HttpError(code, msg); };

// 간단한 로그인 시도 제한 (IP+코드 기준 10분에 10회)
const attempts = new Map();
const limit = (key) => {
  const now = Date.now();
  const list = (attempts.get(key) || []).filter((t) => now - t < 600000);
  if (list.length >= 30) fail(429, '잠시 후 다시 시도해 주세요');
  list.push(now); attempts.set(key, list);
};

const childOf = (auth, childId) => {
  const c = db.prepare('SELECT * FROM children WHERE id=? AND family_id=?').get(childId, auth.fid);
  if (!c) fail(404, '아이를 찾을 수 없어요');
  if (auth.role === 'child' && auth.cid !== c.id) fail(403, '권한이 없어요');
  return c;
};
const parentOnly = (auth) => { if (auth.role !== 'parent') fail(403, '부모만 할 수 있어요'); };

const childSummary = (c) => {
  const total = db.prepare('SELECT COALESCE(SUM(points),0) t FROM scores WHERE child_id=?').get(c.id).t;
  return { id: c.id, name: c.name, avatar: c.avatar, hasPin: !!c.pin, total };
};
const goalsOf = (childId) => db.prepare('SELECT * FROM goals WHERE child_id=? ORDER BY given_at IS NOT NULL, id').all(childId)
  .map((g) => {
    const earned = db.prepare('SELECT COALESCE(SUM(points),0) t FROM scores WHERE child_id=? AND day>=?').get(childId, g.start_day).t;
    return { id: g.id, title: g.title, target: g.target, reward: g.reward, startDay: g.start_day,
      earned, achievedAt: g.achieved_at, givenAt: g.given_at };
  });
const refreshGoals = (childId) => {
  for (const g of goalsOf(childId)) {
    if (!g.achievedAt && g.earned >= g.target) db.prepare("UPDATE goals SET achieved_at=datetime('now') WHERE id=?").run(g.id);
    if (g.achievedAt && !g.givenAt && g.earned < g.target) db.prepare('UPDATE goals SET achieved_at=NULL WHERE id=?').run(g.id);
  }
};

// ---------- routes ----------
const routes = [];
const on = (method, pattern, handler, open = false) => {
  const keys = [];
  const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => (keys.push(k), '([^/]+)')) + '$');
  routes.push({ method, re, keys, handler, open });
};

// 가족 만들기: 부모 PIN만 받는다
on('POST', '/api/family', ({ body, ip }) => {
  limit('create:' + ip);
  const pin = String(body.pin || '');
  if (!/^\d{4,6}$/.test(pin)) fail(400, '부모 PIN은 숫자 4~6자리예요');
  const code = newCode();
  const r = db.prepare('INSERT INTO families(code,parent_pin) VALUES(?,?)').run(code, hashPin(pin));
  return { code, token: sign({ fid: Number(r.lastInsertRowid), role: 'parent' }) };
}, true);

// 로그인 화면에서 아이 이름 목록 (가족 이름 또는 코드)
on('GET', '/api/family/:code', ({ params, ip }) => {
  limit('look:' + ip);
  const f = findFamily(params.code);
  if (!f) fail(404, '그런 가족 이름이나 코드를 찾을 수 없어요');
  const kids = db.prepare('SELECT id,name,avatar,pin FROM children WHERE family_id=? ORDER BY id').all(f.id)
    .map((c) => ({ id: c.id, name: c.name, avatar: c.avatar, hasPin: !!c.pin }));
  return { code: f.code, nickname: f.nickname || null, children: kids };
}, true);

on('POST', '/api/login', ({ body, ip }) => {
  const f = findFamily(str(body.code, 40));
  limit('login:' + ip + ':' + (f ? f.id : '-'));
  if (!f) fail(404, '그런 가족 이름이나 코드를 찾을 수 없어요');
  if (body.role === 'parent') {
    if (!checkPin(body.pin, f.parent_pin)) fail(401, 'PIN이 맞지 않아요');
    return { token: sign({ fid: f.id, role: 'parent' }) };
  }
  const c = db.prepare('SELECT * FROM children WHERE id=? AND family_id=?').get(int(body.childId), f.id);
  if (!c) fail(404, '아이를 찾을 수 없어요');
  if (!checkPin(body.pin || '', c.pin)) fail(401, 'PIN이 맞지 않아요');
  return { token: sign({ fid: f.id, role: 'child', cid: c.id }) };
}, true);

// 내 화면에 필요한 전체 상태
on('GET', '/api/me', ({ auth }) => {
  const f = db.prepare('SELECT code,nickname FROM families WHERE id=?').get(auth.fid);
  if (!f) fail(401, '다시 로그인해 주세요');
  const kids = db.prepare('SELECT * FROM children WHERE family_id=? ORDER BY id').all(auth.fid)
    .filter((c) => auth.role === 'parent' || c.id === auth.cid);
  if (auth.role === 'child' && !kids.length) fail(401, '다시 로그인해 주세요');
  return {
    role: auth.role, code: f.code, nickname: f.nickname || null, childId: auth.cid || null, editableDays: editableDays(auth.role),
    children: kids.map((c) => ({
      ...childSummary(c),
      boards: db.prepare('SELECT id,title,active FROM boards WHERE child_id=? ORDER BY active DESC,id').all(c.id),
      goals: goalsOf(c.id),
    })),
  };
});

on('POST', '/api/children', ({ auth, body }) => {
  parentOnly(auth);
  const name = str(body.name, 20);
  if (!name) fail(400, '별명을 적어 주세요');
  const pin = String(body.pin || '');
  if (pin && !/^\d{4}$/.test(pin)) fail(400, '아이 PIN은 숫자 4자리예요');
  const avatar = AVATARS.includes(body.avatar) ? body.avatar : 'sun';
  const r = db.prepare('INSERT INTO children(family_id,name,avatar,pin) VALUES(?,?,?,?)')
    .run(auth.fid, name, avatar, pin ? hashPin(pin) : null);
  const id = Number(r.lastInsertRowid);
  db.prepare('INSERT INTO boards(child_id,title) VALUES(?,?)').run(id, '매일 미션');
  return { id };
});
on('PATCH', '/api/children/:id', ({ auth, body, params }) => {
  parentOnly(auth); const c = childOf(auth, int(params.id));
  const name = body.name !== undefined ? str(body.name, 20) : c.name;
  if (!name) fail(400, '별명을 적어 주세요');
  const avatar = AVATARS.includes(body.avatar) ? body.avatar : c.avatar;
  let pin = c.pin;
  if (body.pin !== undefined) {
    if (body.pin === '') pin = null;
    else if (/^\d{4}$/.test(String(body.pin))) pin = hashPin(body.pin);
    else fail(400, '아이 PIN은 숫자 4자리예요');
  }
  db.prepare('UPDATE children SET name=?,avatar=?,pin=? WHERE id=?').run(name, avatar, pin, c.id);
  return { ok: true };
});
on('DELETE', '/api/children/:id', ({ auth, params }) => {
  parentOnly(auth); const c = childOf(auth, int(params.id));
  db.prepare('DELETE FROM children WHERE id=?').run(c.id);
  return { ok: true };
});
on('PATCH', '/api/family', ({ auth, body }) => {
  parentOnly(auth);
  const pin = String(body.pin || '');
  if (!/^\d{4,6}$/.test(pin)) fail(400, '부모 PIN은 숫자 4~6자리예요');
  db.prepare('UPDATE families SET parent_pin=? WHERE id=?').run(hashPin(pin), auth.fid);
  return { ok: true };
});
// 가족 이름 정하기/바꾸기/지우기 (부모만). 띄어쓰기·대소문자 무시하고 겹치면 안 된다
on('PUT', '/api/family/nickname', ({ auth, body }) => {
  parentOnly(auth);
  if (body.nickname === '' || body.nickname == null) {
    db.prepare('UPDATE families SET nickname=NULL,nick_key=NULL WHERE id=?').run(auth.fid);
    return { nickname: null };
  }
  const { name, key } = checkNick(body.nickname);
  const other = db.prepare('SELECT id FROM families WHERE nick_key=? AND id<>?').get(key, auth.fid);
  if (other) fail(409, '이미 다른 가족이 쓰는 이름이에요. 조금 바꿔 주세요');
  db.prepare('UPDATE families SET nickname=?,nick_key=? WHERE id=?').run(name, key, auth.fid);
  return { nickname: name };
});
on('DELETE', '/api/family', ({ auth }) => {
  parentOnly(auth);
  db.prepare('DELETE FROM families WHERE id=?').run(auth.fid);
  // 작업 파일(-wal)에 남은 옛 내용까지 바로 DB에 반영하고 비운다
  try { db.exec('PRAGMA wal_checkpoint(TRUNCATE)'); } catch {}
  return { ok: true };
});

// 미션 판
on('POST', '/api/boards', ({ auth, body }) => {
  parentOnly(auth); const c = childOf(auth, int(body.childId));
  const title = str(body.title, 30);
  if (!title) fail(400, '미션 판 이름을 적어 주세요');
  const r = db.prepare('INSERT INTO boards(child_id,title) VALUES(?,?)').run(c.id, title);
  return { id: Number(r.lastInsertRowid) };
});
const boardOf = (auth, id) => {
  const b = db.prepare('SELECT * FROM boards WHERE id=?').get(id);
  if (!b) fail(404, '미션 판을 찾을 수 없어요');
  childOf(auth, b.child_id); return b;
};
on('PATCH', '/api/boards/:id', ({ auth, body, params }) => {
  parentOnly(auth); const b = boardOf(auth, int(params.id));
  const title = body.title !== undefined ? str(body.title, 30) : b.title;
  if (!title) fail(400, '미션 판 이름을 적어 주세요');
  const active = body.active !== undefined ? (body.active ? 1 : 0) : b.active;
  db.prepare('UPDATE boards SET title=?,active=? WHERE id=?').run(title, active, b.id);
  return { ok: true };
});
on('DELETE', '/api/boards/:id', ({ auth, params }) => {
  parentOnly(auth); const b = boardOf(auth, int(params.id));
  db.prepare('DELETE FROM boards WHERE id=?').run(b.id);
  refreshGoals(b.child_id);
  return { ok: true };
});

// 하루치 미션 + 점수
on('GET', '/api/day', ({ auth, query }) => {
  const c = childOf(auth, int(query.get('childId')));
  const day = query.get('day');
  if (!isDay(day)) fail(400, '날짜가 올바르지 않아요');
  const missions = db.prepare(`SELECT m.id,m.board_id boardId,m.title,m.created_by createdBy,m.created_at createdAt
    FROM missions m WHERE m.child_id=? AND m.day=? ORDER BY m.id`).all(c.id, day);
  const scores = db.prepare(`SELECT id,mission_id missionId,points,note,created_at createdAt
    FROM scores WHERE child_id=? AND day=? ORDER BY id`).all(c.id, day);
  const week = db.prepare(`SELECT day,SUM(points) pts FROM scores WHERE child_id=? AND day>date(?,'-13 day') AND day<=?
    GROUP BY day`).all(c.id, day, day);
  // 본인이 전에 등록한 미션 (미션 판별, 최근에 쓴 순서, 판마다 최대 30개)
  const recent = db.prepare(`SELECT board_id boardId,title,COUNT(*) n,MAX(id) last FROM missions
    WHERE child_id=? AND created_by=? GROUP BY board_id,title ORDER BY last DESC`).all(c.id, auth.role)
    .filter((r, i, all) => all.slice(0, i).filter((x) => x.boardId === r.boardId).length < 30)
    .map(({ boardId, title, n }) => ({ boardId, title, n }));
  return { day, missions, scores, week, recent, total: childSummary(c).total };
});

// 달력: 한 달 동안 날짜별 미션 수, 점수 합, 점수 기다리는 미션 수
on('GET', '/api/month', ({ auth, query }) => {
  const c = childOf(auth, int(query.get('childId')));
  const month = query.get('month');
  if (!/^\d{4}-\d{2}$/.test(month || '')) fail(400, '달이 올바르지 않아요');
  const like = month + '-%';
  const days = {};
  const at = (d) => (days[d] ||= { day: d, missions: 0, waiting: 0, points: 0 });
  db.prepare('SELECT day,COUNT(*) n FROM missions WHERE child_id=? AND day LIKE ? GROUP BY day').all(c.id, like)
    .forEach((r) => { at(r.day).missions = r.n; });
  db.prepare(`SELECT day,COUNT(*) n FROM missions m WHERE child_id=? AND day LIKE ?
    AND NOT EXISTS (SELECT 1 FROM scores s WHERE s.mission_id=m.id) GROUP BY day`).all(c.id, like)
    .forEach((r) => { at(r.day).waiting = r.n; });
  db.prepare('SELECT day,SUM(points) p FROM scores WHERE child_id=? AND day LIKE ? GROUP BY day').all(c.id, like)
    .forEach((r) => { at(r.day).points = r.p; });
  return { month, days: Object.values(days).sort((a, b) => a.day.localeCompare(b.day)) };
});

on('POST', '/api/missions', ({ auth, body }) => {
  const b = boardOf(auth, int(body.boardId));
  if (!b.active) fail(400, '쉬고 있는 미션 판이에요');
  const day = body.day;
  if (!isDay(day)) fail(400, '날짜가 올바르지 않아요');
  mustEdit(day, auth);
  const titles = (Array.isArray(body.titles) ? body.titles : [body.title]).map((t) => str(t, 60)).filter(Boolean).slice(0, 20);
  if (!titles.length) fail(400, '미션 내용을 적어 주세요');
  const ins = db.prepare('INSERT INTO missions(board_id,child_id,title,day,created_by) VALUES(?,?,?,?,?)');
  for (const t of titles) ins.run(b.id, b.child_id, t, day, auth.role);
  return { ok: true };
});
on('DELETE', '/api/missions/:id', ({ auth, params }) => {
  const m = db.prepare('SELECT * FROM missions WHERE id=?').get(int(params.id));
  if (!m) fail(404, '미션을 찾을 수 없어요');
  childOf(auth, m.child_id);
  mustEdit(m.day, auth);
  if (auth.role === 'child' && db.prepare('SELECT 1 FROM scores WHERE mission_id=?').get(m.id))
    fail(400, '점수를 받은 미션은 지울 수 없어요');
  db.prepare('DELETE FROM missions WHERE id=?').run(m.id);
  refreshGoals(m.child_id);
  return { ok: true };
});

// 점수 주기: 미션 여러 개에 한꺼번에, 또는 미션 없이 보너스
on('POST', '/api/scores', ({ auth, body }) => {
  parentOnly(auth);
  const points = int(body.points);
  if (!Number.isInteger(points) || points === 0 || Math.abs(points) > 1000) fail(400, '점수는 -1000~1000 사이 정수예요');
  const note = str(body.note, 40) || null;
  const ids = Array.isArray(body.missionIds) ? body.missionIds.map(int).filter(Number.isInteger) : [];
  const ins = db.prepare('INSERT INTO scores(child_id,mission_id,points,note,day) VALUES(?,?,?,?,?)');
  if (ids.length) {
    const rows = ids.map((id) => {
      const m = db.prepare('SELECT * FROM missions WHERE id=?').get(id);
      if (!m) fail(404, '미션을 찾을 수 없어요');
      childOf(auth, m.child_id); mustEdit(m.day, auth); return m;
    });
    for (const m of rows) ins.run(m.child_id, m.id, points, note, m.day);
    new Set(rows.map((m) => m.child_id)).forEach(refreshGoals);
    return { count: rows.length };
  }
  const c = childOf(auth, int(body.childId));
  if (!isDay(body.day)) fail(400, '날짜가 올바르지 않아요');
  mustEdit(body.day, auth);
  ins.run(c.id, null, points, note, body.day);
  refreshGoals(c.id);
  return { count: 1 };
});
on('DELETE', '/api/scores/:id', ({ auth, params }) => {
  parentOnly(auth);
  const s = db.prepare('SELECT * FROM scores WHERE id=?').get(int(params.id));
  if (!s) fail(404, '점수를 찾을 수 없어요');
  childOf(auth, s.child_id);
  mustEdit(s.day, auth);
  db.prepare('DELETE FROM scores WHERE id=?').run(s.id);
  refreshGoals(s.child_id);
  return { ok: true };
});

// 목표와 상품
on('POST', '/api/goals', ({ auth, body }) => {
  parentOnly(auth); const c = childOf(auth, int(body.childId));
  const title = str(body.title, 30), reward = str(body.reward, 40), target = int(body.target);
  if (!title || !reward) fail(400, '목표 이름과 상품을 적어 주세요');
  if (!(target > 0 && target <= 100000)) fail(400, '목표 점수는 1 이상이에요');
  const start = isDay(body.startDay) ? body.startDay : localDay(new Date());
  db.prepare('INSERT INTO goals(child_id,title,target,reward,start_day) VALUES(?,?,?,?,?)').run(c.id, title, target, reward, start);
  refreshGoals(c.id);
  return { ok: true };
});
const goalOf = (auth, id) => {
  const g = db.prepare('SELECT * FROM goals WHERE id=?').get(id);
  if (!g) fail(404, '목표를 찾을 수 없어요');
  childOf(auth, g.child_id); return g;
};
on('PATCH', '/api/goals/:id', ({ auth, body, params }) => {
  parentOnly(auth); const g = goalOf(auth, int(params.id));
  const title = body.title !== undefined ? str(body.title, 30) : g.title;
  const reward = body.reward !== undefined ? str(body.reward, 40) : g.reward;
  const target = body.target !== undefined ? int(body.target) : g.target;
  if (!title || !reward || !(target > 0)) fail(400, '입력을 확인해 주세요');
  let given = g.given_at;
  if (body.given === true) given = new Date().toISOString();
  if (body.given === false) given = null;
  db.prepare('UPDATE goals SET title=?,reward=?,target=?,given_at=? WHERE id=?').run(title, reward, target, given, g.id);
  refreshGoals(g.child_id);
  return { ok: true };
});
on('DELETE', '/api/goals/:id', ({ auth, params }) => {
  parentOnly(auth); const g = goalOf(auth, int(params.id));
  db.prepare('DELETE FROM goals WHERE id=?').run(g.id);
  return { ok: true };
});

// ---------- server ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8' };
const PUB = path.join(__dirname, 'public');

const send = (res, code, obj) => {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(obj));
};

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (!url.pathname.startsWith('/api/')) {
    let p = path.normalize(path.join(PUB, decodeURIComponent(url.pathname)));
    if (!p.startsWith(PUB)) { res.writeHead(403); return res.end(); }
    if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(PUB, 'index.html');
    const ext = path.extname(p);
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream',
      // 앱 파일은 매번 새 버전 확인(업데이트 후 옛 화면이 남지 않게), 글꼴은 오래 캐시
      'Cache-Control': ext === '.woff2' ? 'public, max-age=31536000, immutable' : 'no-cache',
      'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' });
    return fs.createReadStream(p).pipe(res);
  }
  try {
    const route = routes.find((r) => r.method === req.method && r.re.test(url.pathname));
    if (!route) fail(404, '없는 주소예요');
    const m = url.pathname.match(route.re);
    const params = Object.fromEntries(route.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
    let body = {};
    if (req.method !== 'GET') {
      let raw = '';
      for await (const chunk of req) { raw += chunk; if (raw.length > 1e5) fail(413, '요청이 너무 커요'); }
      if (raw) { try { body = JSON.parse(raw); } catch { fail(400, '잘못된 요청이에요'); } }
    }
    const auth = verify((req.headers.authorization || '').replace(/^Bearer /, ''));
    if (!route.open && !auth) fail(401, '다시 로그인해 주세요');
    const ip = req.headers['x-forwarded-for']?.split(',')[0].trim() || req.socket.remoteAddress;
    send(res, 200, route.handler({ auth, body, params, query: url.searchParams, ip }));
  } catch (e) {
    if (e instanceof HttpError) send(res, e.code, { error: e.message });
    else { console.error(e); send(res, 500, { error: '서버 오류가 났어요' }); }
  }
}).listen(PORT, () => console.log(`미션 점수판: http://localhost:${PORT}`));
