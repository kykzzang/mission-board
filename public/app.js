{
// ================= 공통 =================
const $ = (s, r = document) => r.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch {} },
};
const pad2 = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const today = () => ymd(new Date());
const parseDay = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const shiftDay = (s, n) => { const d = parseDay(s); d.setDate(d.getDate() + n); return ymd(d); };
const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
const dayLabel = (s) => { const d = parseDay(s); return `${d.getMonth() + 1}월 ${d.getDate()}일 (${WEEK[d.getDay()]})`; };
const dayRel = (s) => s === today() ? '오늘' : s === shiftDay(today(), -1) ? '어제' : s === shiftDay(today(), 1) ? '내일' : '';
const fmt = (n) => Number(n).toLocaleString('ko-KR');
const signed = (n) => (n > 0 ? '+' : '') + fmt(n);

const S = {
  token: store.get('mb.token'), me: null, tab: 'today', childId: null, day: today(),
  dayData: null, selected: new Set(), boardId: null, poll: null,
};

async function api(method, url, body) {
  const res = await fetch(url, {
    method, headers: { 'Content-Type': 'application/json', ...(S.token ? { Authorization: 'Bearer ' + S.token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  }).catch(() => null);
  if (!res) throw new Error('인터넷 연결을 확인해 주세요');
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && S.token && !url.startsWith('/api/login')) { logout(); throw new Error('다시 로그인해 주세요'); }
  if (!res.ok) throw Object.assign(new Error(data.error || '문제가 생겼어요'), { status: res.status });
  return data;
}

function toast(msg) {
  document.querySelectorAll('.toast').forEach((x) => x.remove());
  const t = document.createElement('div');
  t.className = 'toast'; t.setAttribute('role', 'status'); t.textContent = msg;
  document.body.append(t); setTimeout(() => t.remove(), 2200);
}
function celebrate() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const c = document.createElement('div'); c.className = 'celebrate';
  const cols = ['#ffd95a', '#ff6a3d', '#2f9e5b', '#e8b923', '#5aa9ff'];
  c.innerHTML = Array.from({ length: 40 }, (_, i) =>
    `<i style="left:${Math.random() * 100}%;background:${cols[i % 5]};animation-delay:${Math.random() * .5}s"></i>`).join('');
  document.body.append(c); setTimeout(() => c.remove(), 2400);
}

// ================= 아이콘 =================
const I = {
  back: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>',
  next: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg>',
  check: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  today: '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="4.5" width="17" height="16" rx="4"/><path d="M8 2.5v4M16 2.5v4M8.5 13l2.5 2.5 4.5-5"/></svg>',
  goal: '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="9" width="17" height="11.5" rx="2.5"/><path d="M2.5 9h19M12 9v11.5M12 9c-2-4-6.5-4.5-6.5-2S9 9 12 9c3 0 6.5-.5 6.5-2S14 5 12 9"/></svg>',
  gear: '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2.3"/><circle cx="8" cy="17" r="2.3"/></svg>',
  cal: '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="4.5" width="17" height="16" rx="4"/><path d="M8 2.5v4M16 2.5v4M3.5 10h17"/><circle cx="8.5" cy="14.5" r=".6" fill="currentColor"/><circle cx="12" cy="14.5" r=".6" fill="currentColor"/><circle cx="15.5" cy="14.5" r=".6" fill="currentColor"/></svg>',
  gift: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="9" width="17" height="11.5" rx="2.5"/><path d="M2.5 9h19M12 9v11.5M12 9c-2-4-6.5-4.5-6.5-2S9 9 12 9c3 0 6.5-.5 6.5-2S14 5 12 9"/></svg>',
  plus: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  out: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 4h3a2 2 0 012 2v12a2 2 0 01-2 2h-3M10 8l-4 4 4 4M6 12h10"/></svg>',
  more: '<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>',
  sprout: '<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"><path d="M32 56V30M32 34c0-10-8-16-20-16 0 12 8 16 20 16zM32 30c0-10 8-16 20-16 0 12-8 16-20 16z"/><path d="M18 56h28"/></svg>',
};
const AV = {
  sun: ['#ffd95a', '<circle cx="12" cy="12" r="4.5" fill="#2a2116"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1" stroke="#2a2116" stroke-width="2.2" stroke-linecap="round"/>'],
  star: ['#ffb38a', '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" fill="#2a2116"/>'],
  moon: ['#c9c2ff', '<path d="M20 14.5A8.5 8.5 0 019.5 4a8.5 8.5 0 1010.5 10.5z" fill="#2a2116"/>'],
  cloud: ['#a8dcff', '<path d="M7 18.5a4.5 4.5 0 01-.6-9 6 6 0 0111.5 1.6A3.8 3.8 0 0117.5 18.5z" fill="#2a2116"/>'],
  leaf: ['#a8e6b8', '<path d="M5 19c0-9 5-14 15-14 0 10-5 15-14 15M5 19l8-8" stroke="#2a2116" stroke-width="2.4" stroke-linecap="round" fill="none"/>'],
  flower: ['#ffc2dd', '<g fill="#2a2116"><circle cx="12" cy="6.5" r="3.2"/><circle cx="17.5" cy="12" r="3.2"/><circle cx="12" cy="17.5" r="3.2"/><circle cx="6.5" cy="12" r="3.2"/></g><circle cx="12" cy="12" r="2.6" fill="#ffc2dd"/>'],
  heart: ['#ff9b9b', '<path d="M12 20s-8-4.8-8-10.4A4.4 4.4 0 0112 7a4.4 4.4 0 018 2.6C20 15.2 12 20 12 20z" fill="#2a2116"/>'],
  drop: ['#9be7e0', '<path d="M12 3s6.5 7 6.5 11.3a6.5 6.5 0 01-13 0C5.5 10 12 3 12 3z" fill="#2a2116"/>'],
};
const avatar = (k, cls = '') => { const [bg, g] = AV[k] || AV.sun; return `<span class="avatar ${cls}" style="background:${bg}"><svg viewBox="0 0 24 24">${g}</svg></span>`; };
const parentAvatar = (cls = '') => `<span class="avatar ${cls}" style="background:var(--ink);color:var(--bg)"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="8.5" r="3.8"/><path d="M4.5 20.5c1-4 4-6 7.5-6s6.5 2 7.5 6"/></svg></span>`;

// ================= 시트(모달) =================
function sheet(html, onMount) {
  const layer = $('#layer');
  layer.innerHTML = `<div class="scrim"></div><div class="sheet" role="dialog" aria-modal="true"><div class="grab"></div>${html}</div>`;
  const close = () => { layer.innerHTML = ''; document.removeEventListener('keydown', key); };
  const key = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', key);
  $('.scrim', layer).onclick = close;
  const el = $('.sheet', layer);
  onMount?.(el, close);
  const f = el.querySelector('input:not([type=hidden])'); if (f && !f.dataset.nofocus) setTimeout(() => f.focus(), 50);
  return close;
}
const confirmSheet = (title, msg, ok = '확인', danger = false) => new Promise((resolve) => {
  sheet(`<h2>${esc(title)}</h2>${msg ? `<p class="muted">${esc(msg)}</p>` : ''}
    <div class="btns"><button class="btn ghost" data-a="no">취소</button><button class="btn ${danger ? 'accent' : ''}" data-a="yes">${esc(ok)}</button></div>`,
  (el, close) => el.querySelectorAll('[data-a]').forEach((b) => b.onclick = () => { close(); resolve(b.dataset.a === 'yes'); }));
});
// 버튼을 누르는 동안 중복 요청 막기
const busy = async (btn, fn) => {
  if (btn?.disabled) return; if (btn) btn.disabled = true;
  try { await fn(); } catch (e) { toast(e.message); } finally { if (btn) btn.disabled = false; }
};

// ================= 처음 화면 / 로그인 =================
const HERO_ART = `<svg class="hero-art" viewBox="0 0 320 150" fill="none">
  <rect x="20" y="22" width="190" height="118" rx="18" fill="#fffaf0" stroke="#2a2116" stroke-width="3"/>
  <g stroke="#2a2116" stroke-width="3" stroke-linecap="round"><rect x="38" y="42" width="20" height="20" rx="6" fill="#2a2116"/><path d="M43 52l4 4 7-8" stroke="#ffd95a"/><path d="M70 52h70"/>
  <rect x="38" y="74" width="20" height="20" rx="6" fill="#2a2116"/><path d="M43 84l4 4 7-8" stroke="#ffd95a"/><path d="M70 84h52"/>
  <rect x="38" y="106" width="20" height="20" rx="6"/><path d="M70 116h84"/></g>
  <g font-family="Pretendard Variable, sans-serif" font-weight="800" font-size="17" fill="#ff6a3d"><text x="160" y="58">+5</text><text x="140" y="90">+3</text></g>
  <path d="M262 28l12 24.5 27 4-19.5 19 4.6 27L262 90l-24.1 12.5 4.6-27L223 56.5l27-4z" fill="#ff6a3d" stroke="#2a2116" stroke-width="3" stroke-linejoin="round"/>
  <circle cx="232" cy="124" r="7" fill="#2a2116"/><circle cx="296" cy="118" r="5" fill="#2a2116"/><circle cx="276" cy="136" r="3.5" fill="#2a2116"/>
</svg>`;

function showWelcome() {
  stopPoll();
  const last = store.get('mb.code');
  const lastLabel = store.get('mb.name') || last;
  $('#app').innerHTML = `<div class="welcome">
    <div class="hero">
      ${HERO_ART}
      <h1>매일 미션 점수판</h1>
      <p>아이가 오늘 한 일을 적으면, 엄마 아빠가 점수를 줘요. 점수를 모아 약속한 선물을 받아요.</p>
    </div>
    <div class="actions">
      ${last ? `<button class="btn butter" id="again">${esc(lastLabel)} 가족으로 들어가기</button>` : ''}
      <button class="btn ${last ? 'line' : 'butter'}" id="enter">가족 이름이나 코드로 들어가기</button>
      <button class="btn ${last ? 'ghost' : 'line'}" id="create">처음이에요 · 가족 만들기</button>
      <p class="muted small" style="text-align:center">이름·전화번호·이메일을 받지 않아요. 별명과 숫자 PIN만 써요.</p>
    </div></div>`;
  if (last) {
    $('#again').onclick = (e) => busy(e.currentTarget, () => openFamily(last));
    // 서버를 새로 설치했거나 가족을 지웠으면 기억해 둔 가족 버튼을 없앤다
    api('GET', '/api/family/' + encodeURIComponent(last)).then((fam) => {
      if (fam.nickname !== (store.get('mb.name') || null)) { store.set('mb.name', fam.nickname || null); if ($('#again')) $('#again').textContent = `${fam.nickname || fam.code} 가족으로 들어가기`; }
    }, (e) => {
      if (e.status === 404 && store.get('mb.code') === last) { store.set('mb.code', null); store.set('mb.name', null); if ($('#again')) showWelcome(); }
    });
  }
  $('#enter').onclick = showEnterCode;
  $('#create').onclick = showCreate;
}

function stepShell(title, sub, inner, back) {
  $('#app').innerHTML = `<div class="step">
    <div class="step-head"><button class="icon-btn" id="back" aria-label="뒤로">${I.back}</button></div>
    <div style="display:grid;gap:6px"><h1>${title}</h1>${sub ? `<p class="muted">${sub}</p>` : ''}</div>
    ${inner}</div>`;
  $('#back').onclick = back;
}

function pinStep({ title, sub, back, onDone }) {
  stepShell(title, sub, `<div class="pin-dots" id="dots" aria-live="polite">${'<i></i>'.repeat(4)}</div>
    <div class="pad" id="pad">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button data-k="${n}">${n}</button>`).join('')}
      <button class="fn" data-k="clear">지우기</button><button data-k="0">0</button><button class="fn" data-k="del" aria-label="한 칸 지우기">←</button></div>`, back);
  let pin = '';
  let locked = false;
  const draw = () => $('#dots').querySelectorAll('i').forEach((d, i) => d.classList.toggle('on', i < pin.length));
  const reset = () => { pin = ''; draw(); };
  const fail = () => { const d = $('#dots'); d.classList.remove('shake'); void d.offsetWidth; d.classList.add('shake'); reset(); };
  const press = async (k) => {
    if (locked) return;
    if (k === 'del') pin = pin.slice(0, -1); else if (k === 'clear') pin = ''; else if (pin.length < 4) pin += k;
    draw();
    if (pin.length === 4) { locked = true; try { await onDone(pin, fail); } finally { locked = false; } }
  };
  $('#pad').onclick = (e) => { const b = e.target.closest('button'); if (b) press(b.dataset.k); };
  const key = (e) => {
    if (!$('#pad')) return document.removeEventListener('keydown', key);
    if (/^\d$/.test(e.key)) press(e.key); else if (e.key === 'Backspace') press('del');
  };
  document.addEventListener('keydown', key);
}

function showCreate() {
  pinStep({
    title: '부모 PIN 만들기', sub: '부모 화면에 들어갈 때 쓰는 숫자 4자리예요. 아이에게는 알려 주지 마세요.', back: showWelcome,
    onDone: (first) => pinStep({
      title: '한 번 더 눌러 주세요', sub: '방금 만든 PIN을 다시 입력해요.', back: showCreate,
      onDone: async (second, fail) => {
        if (first !== second) { toast('PIN이 달라요. 다시 해 볼까요?'); fail(); return; }
        try {
          const r = await api('POST', '/api/family', { pin: first });
          setToken(r.token); store.set('mb.code', r.code); store.set('mb.name', null);
          stepShell('가족이 생겼어요', '이 코드로 들어올 수 있어요. 코드는 잊기 쉬우니 가족 이름도 정해 두세요. 이름만 넣어도 들어올 수 있어요.',
            `<div class="code-big">${esc(r.code)}</div>
            <form id="nf" style="display:grid;gap:10px">
              <div class="field"><label for="nick">가족 이름 (한글 포함, 띄어쓰기는 상관없어요)</label>
              <input class="input" id="nick" maxlength="30" autocomplete="off" placeholder="예: 행복한 콩이네"></div>
              <button class="btn butter" id="go">이 이름으로 정하고 시작</button>
              <button type="button" class="btn ghost" id="later">나중에 정할게요</button>
            </form>`, showWelcome);
          const start = () => { S.tab = 'settings'; startApp(true); };
          $('#later').onclick = start;
          $('#nf').onsubmit = (e) => {
            e.preventDefault();
            const nickname = $('#nick').value.trim();
            if (!nickname) return start();
            busy($('#go'), async () => {
              const n = await api('PUT', '/api/family/nickname', { nickname });
              store.set('mb.name', n.nickname); toast(`‘${n.nickname}’ 가족이 됐어요`); start();
            });
          };
        } catch (e) { toast(e.message); fail(); }
      },
    }),
  });
}

function showEnterCode() {
  stepShell('우리 가족 찾기', '부모님이 정한 가족 이름이나 6자리 코드를 넣어요. 띄어쓰기는 틀려도 괜찮아요.',
    `<form id="f" style="display:grid;gap:16px"><input class="input find-input" id="code" maxlength="30" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="가족 이름 또는 코드" placeholder="예: 행복한 콩이네" value="${esc(store.get('mb.name') || store.get('mb.code') || '')}">
     <button class="btn butter" id="ok">다음</button></form>`, showWelcome);
  $('#f').onsubmit = (e) => {
    e.preventDefault();
    const q = $('#code').value.trim();
    if (q.replace(/\s/g, '').length < 2) return toast('가족 이름이나 코드를 넣어 주세요');
    busy($('#ok'), () => openFamily(q));
  };
}

async function openFamily(code) {
  const fam = await api('GET', '/api/family/' + encodeURIComponent(code));
  store.set('mb.code', fam.code); store.set('mb.name', fam.nickname);
  stepShell('누구예요?', `${esc(fam.nickname || fam.code)} 가족`,
    `<div class="who">${fam.children.map((c) => `<button data-id="${c.id}">${avatar(c.avatar, 'lg')}<span>${esc(c.name)}</span></button>`).join('')}
      <button data-id="parent">${parentAvatar('lg')}<span>엄마 아빠</span></button></div>
      ${fam.children.length ? '' : '<p class="muted small">아직 등록된 아이가 없어요. 부모님이 먼저 들어가서 아이를 추가해 주세요.</p>'}`, showWelcome);
  $('.who').onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const back = () => openFamily(fam.code).catch((er) => toast(er.message));
    if (b.dataset.id === 'parent') return loginPin(fam.code, { role: 'parent' }, '부모 PIN', back);
    const c = fam.children.find((x) => String(x.id) === b.dataset.id);
    if (!c.hasPin) return busy(b, () => login(fam.code, { role: 'child', childId: c.id }));
    loginPin(fam.code, { role: 'child', childId: c.id }, `${esc(c.name)}의 PIN`, back);
  };
}
function loginPin(code, who, title, back) {
  pinStep({ title, sub: '숫자 4자리를 눌러요.', back, onDone: async (pin, fail) => {
    try { await login(code, { ...who, pin }); } catch (e) { toast(e.message); fail(); }
  } });
}
async function login(code, who) {
  const r = await api('POST', '/api/login', { code, ...who });
  setToken(r.token); S.tab = 'today'; S.day = today(); startApp();
}
function setToken(t) { S.token = t; store.set('mb.token', t); }
function logout() {
  stopPoll(); setToken(null); S.me = null; S.childId = null; S.dayData = null; S.selected.clear(); showWelcome();
}

// ================= 앱 =================
async function startApp(fresh) {
  try { await loadMe(); } catch (e) { if (S.token) toast(e.message); return; }
  if (!fresh && S.me.role === 'parent' && !S.me.children.length) S.tab = 'settings';
  renderShell(); startPoll();
}
async function loadMe() {
  S.me = await api('GET', '/api/me');
  store.set('mb.code', S.me.code); store.set('mb.name', S.me.nickname);
  const ids = S.me.children.map((c) => c.id);
  if (S.me.role === 'child') S.childId = S.me.childId;
  else if (!ids.includes(S.childId)) S.childId = Number(store.get('mb.child')) && ids.includes(Number(store.get('mb.child'))) ? Number(store.get('mb.child')) : ids[0] ?? null;
}
const kid = () => S.me?.children.find((c) => c.id === S.childId);
const isParent = () => S.me?.role === 'parent';
// 입력 가능한 날 (서버가 알려 준 날짜 기준): 아이는 오늘·어제, 부모는 오늘과 지난 7일. 다른 날은 보기만.
const editDays = () => S.me?.editableDays || [shiftDay(today(), -1), today()];
const sToday = () => editDays().at(-1);
const editRule = () => (isParent() ? '오늘과 지난 7일' : '오늘과 어제');
const canEdit = (d = S.day) => editDays().includes(d);
const scorer = () => isParent() && canEdit();

async function loadDay(quiet) {
  if (!S.childId) { S.dayData = null; return; }
  const prevTotal = S.dayData?.childId === S.childId ? S.dayData.total : null;
  const d = await api('GET', `/api/day?childId=${S.childId}&day=${S.day}`);
  d.childId = S.childId; S.dayData = d;
  const ids = new Set(d.missions.map((m) => m.id));
  S.selected.forEach((id) => { if (!ids.has(id)) S.selected.delete(id); });
  if (quiet && !isParent() && prevTotal != null && d.total > prevTotal) { celebrate(); toast(`점수를 받았어요! ${signed(d.total - prevTotal)}점`); }
}

function startPoll() {
  stopPoll();
  S.poll = setInterval(async () => {
    if (document.hidden || $('#layer').innerHTML) return;
    try {
      const before = JSON.stringify(S.me);
      await loadMe(); await loadDay(true);
      if (before !== JSON.stringify(S.me) && S.tab !== 'today') renderView(); else refreshLive();
    } catch {}
  }, 15000);
}
function stopPoll() { clearInterval(S.poll); S.poll = null; }
document.addEventListener('visibilitychange', () => { if (!document.hidden && S.me) refreshAll(); });

async function refreshAll() {
  try { await loadMe(); if (S.tab === 'today') await loadDay(); renderShell(); } catch (e) { toast(e.message); }
}

function renderShell() {
  const me = S.me; const k = kid();
  const tabs = isParent() ? [['today', '오늘', I.today], ['cal', '달력', I.cal], ['goals', '목표·상품', I.goal], ['settings', '설정', I.gear]]
    : [['today', '오늘', I.today], ['cal', '달력', I.cal], ['goals', '목표·상품', I.goal]];
  $('#app').innerHTML = `
    <header class="topbar">
      ${isParent() ? parentAvatar('sm') : avatar(k?.avatar, 'sm')}
      <div class="grow"><h3>${isParent() ? '엄마 아빠' : esc(k?.name)}</h3></div>
      <span class="code-chip">${esc(me.nickname || me.code)}</span>
      <button class="icon-btn" id="logout" aria-label="나가기">${I.out}</button>
    </header>
    ${isParent() && me.children.length > 1 ? `<nav class="kids" id="kids" aria-label="아이 선택">${me.children.map((c) =>
      `<button class="kid-chip" data-id="${c.id}" aria-pressed="${c.id === S.childId}">${avatar(c.avatar, 'sm')}${esc(c.name)}</button>`).join('')}</nav>` : ''}
    <main class="view" id="view"></main>
    <div id="bar"></div>
    <nav class="tabbar" style="grid-template-columns:repeat(${tabs.length},minmax(0,1fr))">${tabs.map(([id, label, ic]) =>
      `<button data-tab="${id}" ${S.tab === id ? 'aria-current="page"' : ''}>${ic}${label}</button>`).join('')}</nav>`;
  $('#logout').onclick = async () => { if (await confirmSheet('나갈까요?', '다음에 들어올 때 가족 코드와 PIN이 필요해요.', '나가기')) logout(); };
  $('.tabbar').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; S.tab = b.dataset.tab; S.selected.clear(); renderShell(); scrollTo(0, 0); };
  const kids = $('#kids');
  if (kids) kids.onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return;
    S.childId = Number(b.dataset.id); store.set('mb.child', S.childId); S.selected.clear(); S.boardId = null; S.dayData = null;
    kids.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x === b));
    renderView();
  };
  renderView();
}

function renderView() {
  const v = $('#view'); if (!v) return;
  $('#bar').innerHTML = '';
  if (S.tab === 'goals') return renderGoals(v);
  if (S.tab === 'cal') return renderCal(v);
  if (S.tab === 'settings') return renderSettings(v);
  return renderToday(v);
}

function noKids(v) {
  v.innerHTML = `<div class="card empty">${I.sprout}<h2>아이를 먼저 추가해요</h2><p>별명과 원하면 PIN만 정하면 돼요.</p>
    <button class="btn butter" id="addk">아이 추가하기</button></div>`;
  $('#addk').onclick = () => childSheet();
}

// ---------- 오늘 ----------
function renderToday(v) {
  if (!kid()) return noKids(v);
  const k = kid();
  const boards = k.boards.filter((b) => b.active);
  if (!boards.some((b) => b.id === S.boardId)) S.boardId = boards[0]?.id ?? null;
  v.innerHTML = `
    <section class="score-card" id="score" aria-live="polite"></section>
    <div class="datenav">
      <button class="icon-btn" id="prev" aria-label="전날">${I.back}</button>
      <button class="label" id="dlabel"></button>
      <button class="icon-btn" id="next" aria-label="다음날">${I.next}</button>
    </div>
    ${!canEdit() ? `<section class="card readonly"><b>보기만 할 수 있는 날이에요</b><span>${isParent() ? '미션과 점수는 일주일 전까지만 고칠 수 있어요.' : '미션 입력은 오늘과 어제만 할 수 있어요.'}</span>
      <button class="btn butter sm" id="gotoday">오늘로 가기</button></section>` :
    isParent() ? `<section class="card bonus-card">
      <div class="card-head"><h3>보너스 점수 주기</h3></div>
      <p class="muted small">미션과 상관없는 칭찬이나 약속 점수예요. 미션 점수는 아래 미션을 눌러서 줘요.</p>
      <button class="btn butter" id="bonus">${I.plus} 보너스 점수 주기</button>
    </section>` :
    boards.length ? `<section class="card">
      <div class="card-head"><h3>오늘 한 일 적기</h3></div>
      ${boards.length > 1 ? `<div class="seg" id="boards">${boards.map((b) => `<button data-id="${b.id}" aria-pressed="${b.id === S.boardId}">${esc(b.title)}</button>`).join('')}</div>` : ''}
      <form class="add-row" id="addf"><input class="input" id="mtitle" maxlength="60" placeholder="예: 책 30분 읽기" aria-label="미션 내용" enterkeyhint="done">
      <button class="btn butter" id="addb" aria-label="추가">${I.plus}</button></form>
      <div id="recent"></div>
    </section>` : `<section class="card empty"><p>아직 미션 판이 없어요. 부모님께 만들어 달라고 해요.</p></section>`}
    <section id="missions" style="display:grid;gap:12px"></section>`;
  $('#prev').onclick = () => goDay(shiftDay(S.day, -1));
  $('#next').onclick = () => { if (S.day < sToday()) goDay(shiftDay(S.day, 1)); };
  if ($('#gotoday')) $('#gotoday').onclick = () => goDay(sToday());
  $('#dlabel').onclick = () => goDay(today());
  const seg = $('#boards');
  if (seg) seg.onclick = (e) => { const b = e.target.closest('button'); if (!b) return; S.boardId = Number(b.dataset.id); seg.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x === b)); renderRecent(); };
  const f = $('#addf');
  if (f) f.onsubmit = (e) => {
    e.preventDefault();
    const inp = $('#mtitle'); const title = inp.value.trim();
    if (!title) return inp.focus();
    busy($('#addb'), async () => {
      await api('POST', '/api/missions', { boardId: S.boardId, day: S.day, title });
      inp.value = ''; await loadDay(); refreshLive(); inp.focus();
    });
  };
  if ($('#recent')) $('#recent').onclick = (e) => {
    const b = e.target.closest('[data-t]'); if (!b) return;
    const title = S.recentList[Number(b.dataset.t)]; if (!title) return;
    busy(b, async () => {
      await api('POST', '/api/missions', { boardId: S.boardId, day: S.day, title });
      await loadDay(); refreshLive(); toast(`‘${title}’ 추가했어요`);
    });
  };
  if ($('#bonus')) $('#bonus').onclick = () => scoreSheet([]);
  refreshLive();
  if (!S.dayData || S.dayData.childId !== S.childId || S.dayData.day !== S.day) loadDay().then(refreshLive).catch((e) => toast(e.message));
}
// 전에 등록했던 미션을 눌러서 바로 다시 등록
function renderRecent() {
  const el = $('#recent'); if (!el) return;
  const d = S.dayData?.childId === S.childId && S.dayData?.day === S.day ? S.dayData : null;
  const list = (d?.recent || []).filter((r) => r.boardId === S.boardId);
  S.recentList = list.map((r) => r.title);
  if (!list.length) { el.innerHTML = ''; return; }
  const doneToday = new Set(d.missions.filter((m) => m.boardId === S.boardId).map((m) => m.title));
  el.innerHTML = `<div class="recent-head">${isParent() ? '전에 낸 미션' : '전에 했던 미션'} · 눌러서 추가</div>
    <div class="recent">${list.map((r, i) => `<button type="button" data-t="${i}" class="${doneToday.has(r.title) ? 'done' : ''}"
      aria-label="${esc(r.title)} 추가${doneToday.has(r.title) ? ' (오늘 이미 있음)' : ''}">${doneToday.has(r.title) ? I.check : I.plus}<span>${esc(r.title)}</span></button>`).join('')}</div>`;
}
function goDay(d) {
  S.day = d > sToday() ? sToday() : d; S.selected.clear(); S.dayData = null; renderView();
}

function refreshLive() {
  if (S.tab !== 'today' || !$('#missions')) return;
  const k = kid(); const d = S.dayData?.childId === S.childId && S.dayData?.day === S.day ? S.dayData : null;
  const rel = dayRel(S.day);
  $('#dlabel').innerHTML = `${dayLabel(S.day)}<small>${rel ? esc(rel) : '오늘로 가기'}${canEdit() ? '' : ' · 보기만'}</small>`;
  $('#next').disabled = S.day >= sToday();
  // 점수 카드
  const total = d?.total ?? k.total;
  const dayPts = d ? d.scores.reduce((a, s) => a + s.points, 0) : 0;
  const weekMap = Object.fromEntries((d?.week || []).map((w) => [w.day, w.pts]));
  const days = Array.from({ length: 14 }, (_, i) => shiftDay(S.day, i - 13));
  const max = Math.max(1, ...days.map((x) => weekMap[x] || 0));
  const nextGoal = k.goals.find((g) => !g.givenAt && g.earned < g.target);
  $('#score').innerHTML = `
    <div class="row"><div><div class="sub">${isParent() ? esc(k.name) + '의 ' : ''}모은 점수</div><div><span class="big">${fmt(total)}</span><span class="unit">점</span></div></div>
      <div class="today"><span class="sub">${rel ? esc(rel) : '이날'}</span><b>${d ? signed(dayPts) : '…'}</b></div></div>
    <div class="spark" aria-label="최근 14일 점수">${days.map((x) => `<i class="${x === S.day ? 'now' : ''}" style="height:${Math.max(0, weekMap[x] || 0) / max * 100}%" title="${x} ${weekMap[x] || 0}점"></i>`).join('')}</div>
    ${nextGoal ? `<div class="sub">다음 선물 ‘${esc(nextGoal.reward)}’까지 ${fmt(nextGoal.target - nextGoal.earned)}점</div>` : ''}`;
  // 미션 목록
  const box = $('#missions');
  if (!d) { box.innerHTML = '<div class="card empty">불러오는 중…</div>'; return; }
  const byMission = {};
  d.scores.forEach((s) => (byMission[s.missionId ?? 'bonus'] ||= []).push(s));
  const boardName = Object.fromEntries(k.boards.map((b) => [b.id, b.title]));
  const groups = {};
  d.missions.forEach((m) => (groups[m.boardId] ||= []).push(m));
  const chip = (s) => `<span class="pt ${s.points < 0 ? 'neg' : ''}">${signed(s.points)}${s.note ? ' · ' + esc(s.note) : ''}${scorer() ? `<button data-del-score="${s.id}" aria-label="이 점수 취소">×</button>` : ''}</span>`;
  const row = (m) => {
    const sc = byMission[m.id] || []; const sum = sc.reduce((a, s) => a + s.points, 0);
    const sel = S.selected.has(m.id);
    return `<div class="mission" role="${scorer() ? 'button' : 'listitem'}" ${scorer() ? `tabindex="0" aria-pressed="${sel}"` : ''} data-id="${m.id}">
      ${scorer() ? `<span class="check">${I.check}</span>` : ''}
      <div class="body"><span class="t">${esc(m.title)}</span>
        ${sc.length ? `<span class="chips">${sc.map(chip).join('')}</span>` : `<span class="tag">${m.createdBy === 'parent' ? '부모님이 낸 미션 · ' : ''}${isParent() ? '점수 기다리는 중' : '확인 기다리는 중'}</span>`}</div>
      ${sc.length ? `<span class="sum">${signed(sum)}</span>` : canEdit() ? `<button class="icon-btn" data-del-m="${m.id}" aria-label="미션 지우기">${I.more}</button>` : ''}
    </div>`;
  };
  const bonus = byMission.bonus || [];
  let html = Object.keys(groups).map((bid) => `<section class="card">
    <div class="card-head"><span class="board-title">${esc(boardName[bid] || '미션 판')}</span>
    ${scorer() ? `<button class="btn ghost sm" data-all="${bid}">모두 선택</button>` : ''}</div>
    <div class="list" role="${isParent() ? 'group' : 'list'}">${groups[bid].map(row).join('')}</div></section>`).join('');
  if (bonus.length) html += `<section class="card"><span class="board-title">보너스 점수</span><div class="chips">${bonus.map(chip).join('')}</div></section>`;
  if (!d.missions.length && !bonus.length) html = `<div class="card empty">${I.sprout}<p>${dayRel(S.day) === '오늘' ? (isParent() ? '아직 오늘 미션이 없어요. 아이가 적으면 여기에 보여요.' : '오늘 한 일을 위에 적어 봐요!') : '이날은 미션이 없어요.'}</p></div>`;
  box.innerHTML = html;
  renderRecent();
  box.onclick = onMissionClick; box.onkeydown = (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.mission[role=button]')) { e.preventDefault(); onMissionClick(e); } };
  renderBar();
}

async function onMissionClick(e) {
  const ds = e.target.closest('[data-del-score]');
  if (ds) {
    e.stopPropagation();
    if (!(await confirmSheet('이 점수를 취소할까요?', '', '취소하기', true))) return;
    return busy(null, async () => { await api('DELETE', '/api/scores/' + ds.dataset.delScore); await afterScore(); toast('점수를 취소했어요'); });
  }
  const dm = e.target.closest('[data-del-m]');
  if (dm) {
    e.stopPropagation();
    const m = S.dayData.missions.find((x) => x.id === Number(dm.dataset.delM));
    if (!(await confirmSheet('미션을 지울까요?', m?.title, '지우기', true))) return;
    return busy(null, async () => { await api('DELETE', '/api/missions/' + dm.dataset.delM); await afterScore(); });
  }
  const all = e.target.closest('[data-all]');
  if (all) {
    const ids = S.dayData.missions.filter((m) => String(m.boardId) === all.dataset.all).map((m) => m.id);
    const every = ids.every((id) => S.selected.has(id));
    ids.forEach((id) => every ? S.selected.delete(id) : S.selected.add(id));
    return refreshLive();
  }
  const row = e.target.closest('.mission[role=button]');
  if (row && isParent()) {
    const id = Number(row.dataset.id);
    S.selected.has(id) ? S.selected.delete(id) : S.selected.add(id);
    row.setAttribute('aria-pressed', S.selected.has(id)); renderBar();
  }
}

function renderBar() {
  const bar = $('#bar'); if (!bar) return;
  if (!scorer() || !S.selected.size) { bar.innerHTML = ''; return; }
  const n = S.selected.size;
  bar.innerHTML = `<div class="actionbar" role="region" aria-label="점수 주기">
    <div class="top"><span>${n === 1 ? '미션 1개에' : `미션 ${n}개에 각각`} 점수 주기</span><button id="clr">선택 해제</button></div>
    <div class="quick">${[1, 2, 3, 5].map((p) => `<button data-p="${p}">+${p}</button>`).join('')}<button class="more" id="custom">직접</button></div></div>`;
  $('#clr').onclick = () => { S.selected.clear(); refreshLive(); };
  $('#custom').onclick = () => scoreSheet([...S.selected]);
  bar.querySelector('.quick').onclick = (e) => {
    const b = e.target.closest('[data-p]'); if (!b) return;
    busy(b, () => giveScore([...S.selected], Number(b.dataset.p), ''));
  };
}
async function giveScore(missionIds, points, note) {
  await api('POST', '/api/scores', missionIds.length ? { missionIds, points, note } : { childId: S.childId, day: S.day, points, note });
  S.selected.clear();
  toast(`${missionIds.length > 1 ? `미션 ${missionIds.length}개에 ` : ''}${signed(points)}점을 줬어요`);
  await afterScore();
}
async function afterScore() {
  const before = kid()?.goals.filter((g) => g.achievedAt).length;
  await loadMe(); await loadDay(); refreshLive();
  if (kid()?.goals.filter((g) => g.achievedAt).length > before) { celebrate(); toast('목표 달성! 상품을 준비해 주세요'); }
}

function scoreSheet(missionIds) {
  const n = missionIds.length;
  sheet(`<h2>${n ? (n === 1 ? '점수 주기' : `미션 ${n}개에 각각 점수 주기`) : `${esc(kid().name)}에게 보너스 점수 주기`}</h2>
    <p class="muted small">${n ? '같은 미션에 여러 번 줄 수 있어요. 빼야 할 땐 −를 눌러요.' : '미션과 상관없는 칭찬이나 약속 점수예요.'}</p>
    <form id="sf" style="display:grid;gap:14px">
      <div class="stepper"><button type="button" data-d="-1" aria-label="1점 빼기">−</button>
        <input class="input" id="pts" type="number" inputmode="numeric" value="5" aria-label="점수" data-nofocus="1">
        <button type="button" data-d="1" aria-label="1점 더하기">+</button></div>
      <div class="seg">${[1, 3, 5, 10, 20, 50].map((p) => `<button type="button" data-set="${p}">${p}점</button>`).join('')}</div>
      <div class="field"><label for="note">한마디 (선택)</label><input class="input" id="note" maxlength="40" placeholder="예: 스스로 해서 멋져!" data-nofocus="1"></div>
      <div class="btns"><button type="button" class="btn ghost" id="cx">닫기</button><button class="btn butter" id="go">점수 주기</button></div>
    </form>`, (el, close) => {
    const pts = $('#pts', el);
    el.querySelectorAll('[data-d]').forEach((b) => b.onclick = () => { pts.value = (Number(pts.value) || 0) + Number(b.dataset.d); });
    el.querySelectorAll('[data-set]').forEach((b) => b.onclick = () => { pts.value = b.dataset.set; });
    $('#cx', el).onclick = close;
    $('#sf', el).onsubmit = (e) => {
      e.preventDefault();
      const p = Math.trunc(Number(pts.value));
      if (!p) return toast('0점은 줄 수 없어요');
      busy($('#go', el), async () => { await giveScore(missionIds, p, $('#note', el).value.trim()); close(); });
    };
  });
}

// ---------- 달력 ----------
async function renderCal(v) {
  if (!kid()) return noKids(v);
  const k = kid();
  S.month ||= S.day.slice(0, 7);
  const [y, m] = S.month.split('-').map(Number);
  const first = new Date(y, m - 1, 1); const last = new Date(y, m, 0).getDate();
  v.innerHTML = `
    <section class="score-card" id="msum"><div class="sub">${isParent() ? esc(k.name) + '의 ' : ''}${m}월 요약</div><div class="big">…</div></section>
    <div class="datenav">
      <button class="icon-btn" id="mprev" aria-label="지난달">${I.back}</button>
      <button class="label" id="mlabel">${y}년 ${m}월<small>${S.month === today().slice(0, 7) ? '이번 달' : '이번 달로 가기'}</small></button>
      <button class="icon-btn" id="mnext" aria-label="다음 달">${I.next}</button>
    </div>
    <section class="card cal-card">
      <div class="cal-head">${WEEK.map((w) => `<span>${w}</span>`).join('')}</div>
      <div class="cal" id="cal" aria-busy="true"></div>
      <p class="muted small cal-legend"><span class="key-edit"></span>테두리 칸(${editRule()})만 입력할 수 있고, 다른 날은 눌러서 보기만 돼요.${isParent() ? ' 주황 점은 점수를 기다리는 미션이 있는 날이에요.' : ''}</p>
    </section>`;
  const move = (n) => { const d = new Date(y, m - 1 + n, 1); S.month = ymd(d).slice(0, 7); renderCal(v); };
  $('#mprev').onclick = () => move(-1); $('#mnext').onclick = () => move(1);
  $('#mlabel').onclick = () => { S.month = today().slice(0, 7); renderCal(v); };
  const month = S.month; const cid = S.childId;
  let data;
  try { data = await api('GET', `/api/month?childId=${cid}&month=${month}`); } catch (e) { return toast(e.message); }
  if (S.tab !== 'cal' || S.month !== month || S.childId !== cid || !$('#cal')) return;
  const map = Object.fromEntries(data.days.map((d) => [d.day, d]));
  const max = Math.max(1, ...data.days.map((d) => d.points));
  const cells = [];
  for (let i = 0; i < first.getDay(); i++) cells.push('<span class="cal-cell blank"></span>');
  for (let d = 1; d <= last; d++) {
    const key = `${month}-${pad2(d)}`; const x = map[key];
    const heat = x && x.points > 0 ? 0.25 + 0.75 * x.points / max : 0;
    if (key > sToday()) { cells.push(`<span class="cal-cell future" aria-hidden="true"><span class="n">${d}</span></span>`); continue; }
    const ed = canEdit(key);
    cells.push(`<button class="cal-cell ${ed ? 'edit' : ''} ${heat ? 'has' : ''}" data-day="${key}"
      style="--heat:${heat.toFixed(2)}" aria-label="${m}월 ${d}일 ${x ? `미션 ${x.missions}개 ${signed(x.points)}점` : '기록 없음'} ${ed ? '입력 가능' : '보기만'}">
      <span class="n">${d}</span>${ed ? `<span class="ed">${key === sToday() ? '오늘' : key === shiftDay(sToday(), -1) ? '어제' : '수정'}</span>` : ''}
      ${x ? `<b class="${x.points < 0 ? 'neg' : ''}">${x.points ? signed(x.points) : ''}</b><span class="c">${x.missions ? `미션 ${x.missions}` : ''}</span>` : ''}
      ${isParent() && x?.waiting ? '<i class="wait" aria-hidden="true"></i>' : ''}
    </button>`);
  }
  const cal = $('#cal'); cal.innerHTML = cells.join(''); cal.removeAttribute('aria-busy');
  cal.onclick = (e) => { const b = e.target.closest('[data-day]'); if (!b) return; S.day = b.dataset.day; S.dayData = null; S.selected.clear(); S.tab = 'today'; renderShell(); scrollTo(0, 0); };
  const total = data.days.reduce((a, d) => a + d.points, 0);
  const missions = data.days.reduce((a, d) => a + d.missions, 0);
  const active = data.days.filter((d) => d.missions).length;
  const best = data.days.reduce((b, d) => (!b || d.points > b.points ? d : b), null);
  const waiting = data.days.reduce((a, d) => a + d.waiting, 0);
  $('#msum').innerHTML = `
    <div class="row"><div><div class="sub">${isParent() ? esc(k.name) + '의 ' : ''}${m}월에 모은 점수</div><div><span class="big">${signed(total)}</span><span class="unit">점</span></div></div></div>
    <div class="msum">
      <div><b>${fmt(missions)}</b><span>미션</span></div>
      <div><b>${active}일</b><span>미션 한 날</span></div>
      <div><b>${best && best.points > 0 ? parseDay(best.day).getDate() + '일' : '-'}</b><span>${best && best.points > 0 ? `최고 ${signed(best.points)}점` : '최고의 날'}</span></div>
    </div>
    ${isParent() && waiting ? `<div class="sub">점수를 기다리는 미션이 ${waiting}개 있어요</div>` : ''}`;
}

// ---------- 목표 ----------
function renderGoals(v) {
  if (!kid()) return noKids(v);
  const k = kid();
  const goals = k.goals;
  const goalCard = (g) => {
    const pct = Math.min(100, Math.max(0, g.earned / g.target * 100));
    const done = g.earned >= g.target;
    return `<article class="card goal ${done ? 'done' : ''} ${g.givenAt ? 'given' : ''}" ${isParent() ? `role="button" tabindex="0" data-g="${g.id}"` : ''}>
      <div class="gt"><span class="gift">${I.gift}</span>
        <div style="flex:1;display:grid"><span class="name">${esc(g.title)}</span><span class="reward">상품 · ${esc(g.reward)}</span></div>
        ${g.givenAt ? '<span class="badge given">선물 받음</span>' : done ? '<span class="badge">달성!</span>' : ''}</div>
      <div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="${g.target}" aria-valuenow="${Math.max(0, g.earned)}"><i style="width:${pct}%"></i></div>
      <div class="nums"><span>${fmt(g.earned)} / ${fmt(g.target)}점</span><span>${done ? (g.givenAt ? '' : isParent() ? '눌러서 선물 줬다고 표시' : '부모님께 말해요!') : `${fmt(g.target - g.earned)}점 남음`}</span></div>
      <span class="tag">${dayLabel(g.startDay)}부터 모은 점수</span>
    </article>`;
  };
  v.innerHTML = `
    <section class="score-card"><div class="row"><div><div class="sub">${esc(k.name)}의 모은 점수</div><div><span class="big">${fmt(k.total)}</span><span class="unit">점</span></div></div></div>
      <div class="sub">목표는 정한 날부터 모은 점수로 따로따로 채워져요.</div></section>
    ${isParent() ? `<button class="btn butter" id="addg">${I.plus} 목표와 상품 추가</button>` : ''}
    ${goals.length ? goals.map(goalCard).join('') : `<div class="card empty">${I.gift}<p>${isParent() ? '목표 점수와 선물을 정해 주세요.' : '아직 목표가 없어요. 부모님과 함께 정해요!'}</p></div>`}`;
  if (!isParent()) return;
  $('#addg').onclick = () => goalSheet();
  v.onclick = (e) => { const c = e.target.closest('[data-g]'); if (c) goalSheet(k.goals.find((g) => g.id === Number(c.dataset.g))); };
  v.onkeydown = (e) => { if (e.key === 'Enter' && e.target.matches('[data-g]')) e.target.click(); };
}

function goalSheet(g) {
  const done = g && g.earned >= g.target;
  sheet(`<h2>${g ? '목표 고치기' : '새 목표'}</h2>
    <form id="gf" style="display:grid;gap:14px">
      <div class="field"><label for="gt">목표 이름</label><input class="input" id="gt" maxlength="30" value="${esc(g?.title || '')}" placeholder="예: 이번 달 꾸준히 하기"></div>
      <div class="field"><label for="gn">목표 점수</label><input class="input" id="gn" type="number" inputmode="numeric" min="1" value="${esc(g?.target || 100)}"></div>
      <div class="field"><label for="gr">상품</label><input class="input" id="gr" maxlength="40" value="${esc(g?.reward || '')}" placeholder="예: 주말 놀이공원"></div>
      ${g ? '' : `<div class="field"><label for="gs">이날부터 점수 모으기</label><input class="input" id="gs" type="date" value="${today()}"></div>`}
      <button class="btn butter" id="save">저장</button>
      ${g && done ? `<button type="button" class="btn ${g.givenAt ? 'ghost' : 'accent'}" id="given">${g.givenAt ? '선물 줌 표시 되돌리기' : '선물을 줬어요'}</button>` : ''}
      ${g ? '<button type="button" class="btn danger" id="del">목표 지우기</button>' : ''}
    </form>`, (el, close) => {
    $('#gf', el).onsubmit = (e) => {
      e.preventDefault();
      const body = { title: $('#gt', el).value.trim(), target: Number($('#gn', el).value), reward: $('#gr', el).value.trim() };
      if (!body.title || !body.reward) return toast('목표 이름과 상품을 적어 주세요');
      if (!(body.target > 0)) return toast('목표 점수는 1점 이상이에요');
      busy($('#save', el), async () => {
        if (g) await api('PATCH', '/api/goals/' + g.id, body);
        else await api('POST', '/api/goals', { ...body, childId: S.childId, startDay: $('#gs', el).value || today() });
        close(); await loadMe(); renderView(); toast('저장했어요');
      });
    };
    if ($('#given', el)) $('#given', el).onclick = (e) => busy(e.currentTarget, async () => {
      await api('PATCH', '/api/goals/' + g.id, { given: !g.givenAt }); close(); await loadMe(); renderView();
      if (!g.givenAt) celebrate();
    });
    if ($('#del', el)) $('#del', el).onclick = async () => {
      close(); if (!(await confirmSheet('목표를 지울까요?', g.title, '지우기', true))) return;
      busy(null, async () => { await api('DELETE', '/api/goals/' + g.id); await loadMe(); renderView(); });
    };
  });
}

// ---------- 설정 (부모) ----------
function renderSettings(v) {
  const me = S.me; const k = kid();
  v.innerHTML = `
    <section class="card"><div class="card-head"><h2>가족 이름</h2><button class="btn ${me.nickname ? 'ghost' : 'butter'} sm" id="nick">${me.nickname ? '바꾸기' : '정하기'}</button></div>
      ${me.nickname ? `<div class="nick-big">${esc(me.nickname)}</div>` : '<p class="muted">아직 없어요. 정해 두면 코드를 몰라도 이름만으로 들어올 수 있어요.</p>'}
      <div class="card-head"><span class="muted small">가족 코드 <b class="code-inline">${esc(me.code)}</b></span><button class="btn ghost sm" id="copy">코드 복사</button></div>
      <p class="muted small">아이 휴대폰에서 가족 이름이나 코드를 넣고 자기 이름을 고르면 들어와요.</p>
      ${me.nickname && me.children.some((c) => !c.hasPin) ? '<p class="small warn">가족 이름은 짐작하기 쉬워요. 아이 PIN을 정해 두면 더 안전해요.</p>' : ''}</section>
    <section class="card"><div class="card-head"><h2>아이</h2><button class="btn butter sm" id="addk">${I.plus} 추가</button></div>
      <div>${me.children.length ? me.children.map((c) => `<div class="row-item">${avatar(c.avatar)}<div class="grow"><b>${esc(c.name)}</b><span>${fmt(c.total)}점 · ${c.hasPin ? 'PIN 있음' : 'PIN 없이 들어와요'}</span></div>
        <button class="btn ghost sm" data-edit="${c.id}">고치기</button></div>`).join('') : '<p class="muted">아직 아이가 없어요.</p>'}</div></section>
    ${k ? `<section class="card"><div class="card-head"><h2>${esc(k.name)}의 미션 판</h2><button class="btn butter sm" id="addb">${I.plus} 만들기</button></div>
      <p class="muted small">미션 판은 미션의 종류(분류)를 나누는 곳이에요. 예: 공부, 집안일, 운동. 아이는 판을 골라 미션을 적고, 점수는 판과 상관없이 총점 하나로 모여요. 쉬게 하면 아이 화면에서 숨겨져요.</p>
      <div>${k.boards.length ? k.boards.map((b) => `<div class="row-item"><div class="grow"><b>${esc(b.title)}</b><span>${b.active ? '사용 중' : '쉬는 중'}</span></div>
        <button class="btn ghost sm" data-board="${b.id}">고치기</button></div>`).join('') : '<p class="muted">미션 판이 없어요.</p>'}</div></section>` : ''}
    <section class="card"><h2>부모 설정</h2>
      <button class="btn ghost" id="pin">부모 PIN 바꾸기</button>
      <button class="btn danger" id="wipe">가족 기록 모두 지우기</button></section>
    <p class="muted small" style="text-align:center">이 서비스는 이름·연락처 같은 개인정보를 저장하지 않아요.</p>`;
  $('#copy').onclick = async () => { try { await navigator.clipboard.writeText(me.code); toast('복사했어요'); } catch { toast('코드를 길게 눌러 복사해 주세요'); } };
  $('#addk').onclick = () => childSheet();
  $('#nick').onclick = () => nickSheet();
  v.querySelectorAll('[data-edit]').forEach((b) => b.onclick = () => childSheet(me.children.find((c) => c.id === Number(b.dataset.edit))));
  if ($('#addb')) $('#addb').onclick = () => boardSheet();
  v.querySelectorAll('[data-board]').forEach((b) => b.onclick = () => boardSheet(k.boards.find((x) => x.id === Number(b.dataset.board))));
  $('#pin').onclick = () => {
    const done = () => { S.tab = 'settings'; renderShell(); startPoll(); };
    stopPoll();
    pinStep({ title: '새 부모 PIN', sub: '숫자 4자리를 눌러요.', back: done, onDone: (p1) => pinStep({ title: '한 번 더', sub: '', back: done,
      onDone: async (p2, fail) => {
        if (p1 !== p2) { toast('PIN이 달라요'); return fail(); }
        try { await api('PATCH', '/api/family', { pin: p1 }); toast('PIN을 바꿨어요'); done(); } catch (e) { toast(e.message); fail(); }
      } }) });
  };
  $('#wipe').onclick = async () => {
    if (!(await confirmSheet('정말 모두 지울까요?', '아이, 미션, 점수, 목표가 모두 사라지고 되돌릴 수 없어요.', '모두 지우기', true))) return;
    busy(null, async () => { await api('DELETE', '/api/family'); store.set('mb.code', null); store.set('mb.name', null); logout(); toast('모두 지웠어요'); });
  };
}

function nickSheet() {
  const cur = S.me.nickname;
  sheet(`<h2>가족 이름 ${cur ? '바꾸기' : '정하기'}</h2>
    <p class="muted small">한글을 한 글자 이상 넣어 주세요(띄어쓰기 빼고 2~20자). 들어올 때 띄어쓰기와 영문 대소문자는 무시하고 찾아요. 다른 가족과 겹치면 쓸 수 없어요.</p>
    <form id="kf" style="display:grid;gap:14px">
      <input class="input" id="kn" maxlength="30" autocomplete="off" value="${esc(cur || '')}" placeholder="예: 행복한 콩이네" aria-label="가족 이름">
      <button class="btn butter" id="save">저장</button>
      ${cur ? '<button type="button" class="btn danger" id="del">가족 이름 지우기 (코드로만 들어오기)</button>' : ''}
    </form>`, (el, close) => {
    const save = (nickname) => busy($('#save', el), async () => {
      const r = await api('PUT', '/api/family/nickname', { nickname });
      close(); await loadMe(); renderShell(); toast(r.nickname ? `‘${r.nickname}’(으)로 정했어요` : '가족 이름을 지웠어요');
    });
    $('#kf', el).onsubmit = (e) => {
      e.preventDefault();
      const v = $('#kn', el).value.trim();
      if (!v) return toast('가족 이름을 적어 주세요');
      save(v);
    };
    if ($('#del', el)) $('#del', el).onclick = () => save('');
  });
}

function childSheet(c) {
  let av = c?.avatar || Object.keys(AV)[S.me.children.length % 8];
  sheet(`<h2>${c ? '아이 고치기' : '아이 추가'}</h2>
    <form id="cf" style="display:grid;gap:14px">
      <div class="field"><label for="cn">별명</label><input class="input" id="cn" maxlength="20" value="${esc(c?.name || '')}" placeholder="예: 첫째, 콩이"></div>
      <div class="field"><label>그림</label><div class="avatar-pick">${Object.keys(AV).map((k) => `<button type="button" data-av="${k}" aria-pressed="${k === av}" aria-label="${k}">${avatar(k)}</button>`).join('')}</div></div>
      <div class="field"><label for="cp">PIN 숫자 4자리 ${c ? (c.hasPin ? '(비우면 그대로)' : '(선택)') : '(선택, 비우면 PIN 없이 들어와요)'}</label>
        <input class="input" id="cp" inputmode="numeric" maxlength="4" pattern="\\d{4}" autocomplete="off" placeholder="••••"></div>
      ${c?.hasPin ? '<label class="small" style="display:flex;gap:8px;align-items:center;min-height:44px"><input type="checkbox" id="nopin" style="width:20px;height:20px"> PIN 없애기</label>' : ''}
      <button class="btn butter" id="save">저장</button>
      ${c ? '<button type="button" class="btn danger" id="del">이 아이와 기록 지우기</button>' : ''}
    </form>`, (el, close) => {
    el.querySelector('.avatar-pick').onclick = (e) => {
      const b = e.target.closest('[data-av]'); if (!b) return; av = b.dataset.av;
      el.querySelectorAll('[data-av]').forEach((x) => x.setAttribute('aria-pressed', x === b));
    };
    $('#cf', el).onsubmit = (e) => {
      e.preventDefault();
      const name = $('#cn', el).value.trim(); const pin = $('#cp', el).value.trim();
      if (!name) return toast('별명을 적어 주세요');
      if (pin && !/^\d{4}$/.test(pin)) return toast('PIN은 숫자 4자리예요');
      const body = { name, avatar: av };
      if (pin) body.pin = pin; else if ($('#nopin', el)?.checked) body.pin = '';
      else if (!c) body.pin = '';
      busy($('#save', el), async () => {
        if (c) await api('PATCH', '/api/children/' + c.id, body);
        else { const r = await api('POST', '/api/children', body); S.childId = r.id; store.set('mb.child', r.id); }
        close(); await loadMe(); renderShell(); toast(c ? '저장했어요' : `${name} 추가! ‘매일 미션’ 판도 만들었어요`);
      });
    };
    if ($('#del', el)) $('#del', el).onclick = async () => {
      close(); if (!(await confirmSheet(`${c.name}을(를) 지울까요?`, '미션, 점수, 목표 기록이 모두 사라져요.', '지우기', true))) return;
      busy(null, async () => { await api('DELETE', '/api/children/' + c.id); S.childId = null; S.dayData = null; await loadMe(); renderShell(); });
    };
  });
}

function boardSheet(b) {
  sheet(`<h2>${b ? '미션 판 고치기' : `${esc(kid().name)}의 새 미션 판`}</h2>
    <form id="bf" style="display:grid;gap:14px">
      <p class="muted small">미션의 종류(분류)를 나누는 곳이에요. 점수는 판과 상관없이 총점 하나로 모여요.</p>
      <div class="field"><label for="bt">이름</label><input class="input" id="bt" maxlength="30" value="${esc(b?.title || '')}" placeholder="예: 공부, 집안일, 운동"></div>
      <button class="btn butter" id="save">저장</button>
      ${b ? `<button type="button" class="btn ghost" id="act">${b.active ? '잠시 쉬게 하기' : '다시 사용하기'}</button>
      <button type="button" class="btn danger" id="del">미션 판 지우기</button>` : ''}
    </form>`, (el, close) => {
    const after = async () => { close(); await loadMe(); S.dayData = null; renderView(); };
    $('#bf', el).onsubmit = (e) => {
      e.preventDefault();
      const title = $('#bt', el).value.trim(); if (!title) return toast('이름을 적어 주세요');
      busy($('#save', el), async () => {
        if (b) await api('PATCH', '/api/boards/' + b.id, { title }); else await api('POST', '/api/boards', { childId: S.childId, title });
        await after();
      });
    };
    if (!b) return;
    $('#act', el).onclick = (e) => busy(e.currentTarget, async () => { await api('PATCH', '/api/boards/' + b.id, { active: !b.active }); await after(); });
    $('#del', el).onclick = async () => {
      close(); if (!(await confirmSheet('미션 판을 지울까요?', '이 판의 미션과 점수도 함께 지워져요.', '지우기', true))) return;
      busy(null, async () => { await api('DELETE', '/api/boards/' + b.id); await loadMe(); S.dayData = null; renderView(); });
    };
  });
}

// ================= 시작 =================
if (S.token) startApp().then(() => { if (!S.me) showWelcome(); }); else showWelcome();
}
