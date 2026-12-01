// משקיעון - צד לקוח (בלי ספריות, רק JavaScript)

// ================= עזרים =================
const $app = document.getElementById('app');
const state = { token: null, config: null, me: null, lessons: null, marketFilter: { cat: 'all', q: '' } };

const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* ignore */ } },
};
state.token = store.get('token');

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nf = (min, max) => new Intl.NumberFormat('he-IL', { minimumFractionDigits: min, maximumFractionDigits: max });
const num = (s) => `<span class="num">${s}</span>`;

function fmtMoney(n, { sign = false } = {}) {
  const abs = Math.abs(n);
  const s = (abs >= 1000 ? nf(0, 0) : nf(2, 2)).format(abs);
  const prefix = n < -0.004 ? '-' : sign && n > 0.004 ? '+' : '';
  return num(`${prefix}${s} ₪`);
}
function fmtPrice(n) {
  if (n == null) return '—';
  return num(`${(n < 1 ? nf(2, 4) : nf(2, 2)).format(n)} ₪`);
}
function fmtPct(n) {
  if (n == null || !Number.isFinite(n)) return '—';
  const s = nf(1, 2).format(Math.abs(n));
  return num(`${n > 0.004 ? '+' : n < -0.004 ? '-' : ''}${s}%`);
}
function fmtQty(n) {
  if (n >= 100) return nf(0, 2).format(n);
  if (n >= 1) return nf(0, 3).format(n);
  return new Intl.NumberFormat('he-IL', { maximumSignificantDigits: 3 }).format(n);
}
const dir = (n) => (n > 0.004 ? 'up' : n < -0.004 ? 'down' : 'flat');
const arrow = (n) => (n > 0.004 ? '▲' : n < -0.004 ? '▼' : '●');
const chg = (n) => (n == null ? '' : `<span class="chg ${dir(n)}">${arrow(n)} ${fmtPct(n)}</span>`);

const TZ = 'Asia/Jerusalem';
const dayKey = (t) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(t);
function fmtWhen(ts) {
  if (!ts) return 'עדיין לא';
  const d = new Date(ts);
  const time = new Intl.DateTimeFormat('he-IL', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }).format(d);
  if (dayKey(d) === dayKey(new Date())) return `היום ב־${time}`;
  if (dayKey(d) === dayKey(new Date(Date.now() - 864e5))) return `אתמול ב־${time}`;
  return `${new Intl.DateTimeFormat('he-IL', { timeZone: TZ, day: 'numeric', month: 'numeric' }).format(d)} ב־${time}`;
}
const fmtDate = (ts) => new Intl.DateTimeFormat('he-IL', { timeZone: TZ, day: 'numeric', month: 'short' }).format(new Date(ts));

const unitWord = (asset) => (asset.category === 'crypto' ? 'מטבעות' : 'מניות');
// הלוגו המקורי של החברה. אם התמונה לא נטענת - מציגים את האימוג׳י במקום
const bubble = (a, size = '') => (a.logo
  ? `<div class="bubble logo ${size}" style="background:${esc(a.logoBg || '#fff')}" data-emoji="${esc(a.emoji)}"><img src="${esc(a.logo)}" alt="${esc(a.name)}" loading="lazy" decoding="async"></div>`
  : `<div class="bubble ${size}" style="background:${esc(a.color)}1f">${esc(a.emoji)}</div>`);

document.addEventListener('error', (e) => {
  const img = e.target;
  const box = img?.parentElement;
  if (img?.tagName === 'IMG' && box?.classList.contains('logo')) {
    box.classList.remove('logo');
    box.style.background = '#f3f2ff';
    box.textContent = box.dataset.emoji;
  }
}, true);

// ================= API =================
async function api(path, { method = 'GET', body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (state.token) headers.Authorization = `Bearer ${state.token}`;
  const res = await fetch(`/api${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && state.token && path !== '/login') {
    setToken(null);
    location.hash = '#/';
    throw new Error(data.error || 'צריך להתחבר מחדש');
  }
  if (!res.ok) throw new Error(data.error || 'אופס, משהו השתבש');
  return data;
}
function setToken(t) {
  state.token = t;
  state.me = null;
  store.set('token', t);
}
async function loadMe() {
  state.me = await api('/me');
  return state.me;
}
async function loadConfig() {
  if (!state.config) state.config = await api('/config');
  return state.config;
}

// ================= UI קטנים =================
let toastTimer;
function toast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2800);
}

function confetti(emojis = ['🎉', '💰', '⭐', '🪙', '✨']) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  for (let i = 0; i < 28; i++) {
    const s = document.createElement('span');
    s.className = 'confetti';
    s.textContent = emojis[i % emojis.length];
    s.style.left = `${Math.random() * 100}vw`;
    s.style.animationDuration = `${1.6 + Math.random() * 1.4}s`;
    s.style.animationDelay = `${Math.random() * 0.4}s`;
    document.body.appendChild(s);
    setTimeout(() => s.remove(), 3500);
  }
}

function modal({ emoji, title, text, confirm, cancel, confirmClass = '' }) {
  return new Promise((resolve) => {
    const root = document.getElementById('modal-root');
    root.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal" role="dialog" aria-modal="true">
          ${emoji ? `<div class="big-emoji">${emoji}</div>` : ''}
          <h2>${title}</h2>
          ${text ? `<p class="muted">${text}</p>` : ''}
          <div class="actions">
            ${cancel ? `<button class="btn ghost" data-r="0">${cancel}</button>` : ''}
            <button class="btn ${confirmClass}" data-r="1">${confirm || 'אישור'}</button>
          </div>
        </div>
      </div>`;
    const close = (r) => { root.innerHTML = ''; resolve(r); };
    root.querySelector('.modal-backdrop').addEventListener('click', (e) => {
      if (e.target.dataset.r) close(e.target.dataset.r === '1');
      else if (e.target.classList.contains('modal-backdrop')) close(false);
    });
    root.querySelector('[data-r="1"]').focus();
  });
}

// ================= גרפים =================
const charts = new Map();

function lineChart(points, { height = 220, empty = 'אין עדיין מספיק נתונים לגרף' } = {}) {
  if (!points || points.length < 2) return `<div class="chart-empty">${empty}</div>`;
  const W = 600, H = height, padT = 14, padB = 10;
  const vals = points.map((p) => p.value);
  let min = Math.min(...vals), max = Math.max(...vals);
  if (max - min < 1e-9) { max += 1; min -= 1; }
  const n = points.length;
  const x = (i) => (i / (n - 1)) * W;
  const y = (v) => padT + (1 - (v - min) / (max - min)) * (H - padT - padB);
  const color = vals[n - 1] >= vals[0] ? 'var(--green)' : 'var(--red)';
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join('');
  const id = `c${Math.random().toString(36).slice(2, 8)}`;
  charts.set(id, { points, x, y, W });
  return `
    <div class="chart" data-chart="${id}">
      <div class="chart-tip"></div>
      <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" style="aspect-ratio:${W}/${H}" aria-hidden="true">
        <defs><linearGradient id="g${id}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="${color}" stop-opacity=".28"/><stop offset="1" stop-color="${color}" stop-opacity="0"/>
        </linearGradient></defs>
        <path d="${line}L${W},${H}L0,${H}Z" fill="url(#g${id})"/>
        <path d="${line}" fill="none" stroke="${color}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>
        <line class="hl" x1="0" x2="0" y1="0" y2="${H}" stroke="var(--muted)" stroke-dasharray="4 4" vector-effect="non-scaling-stroke" visibility="hidden"/>
      </svg>
      <div class="axis"><span>${fmtDate(points[0].ts)}</span><span>${fmtDate(points[n - 1].ts)}</span></div>
    </div>`;
}

function attachCharts(root = $app) {
  root.querySelectorAll('.chart[data-chart]').forEach((el) => {
    const c = charts.get(el.dataset.chart);
    if (!c) return;
    const svg = el.querySelector('svg');
    const tip = el.querySelector('.chart-tip');
    const hl = el.querySelector('.hl');
    const move = (e) => {
      const r = svg.getBoundingClientRect();
      const rel = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
      const i = Math.round(rel * (c.points.length - 1));
      const p = c.points[i];
      hl.setAttribute('x1', c.x(i));
      hl.setAttribute('x2', c.x(i));
      hl.setAttribute('visibility', 'visible');
      tip.innerHTML = `${fmtDate(p.ts)} · ${p.value < 1 ? fmtPrice(p.value) : fmtMoney(p.value)}`;
      tip.style.left = `${Math.min(r.width - 60, Math.max(60, rel * r.width))}px`;
      el.classList.add('hovering');
    };
    const leave = () => { el.classList.remove('hovering'); hl.setAttribute('visibility', 'hidden'); };
    svg.addEventListener('pointermove', move);
    svg.addEventListener('pointerdown', move);
    svg.addEventListener('pointerleave', leave);
  });
}

function sparkline(values) {
  if (!values || values.length < 2) return '<svg class="spark"></svg>';
  const min = Math.min(...values), max = Math.max(...values) || 1;
  const span = max - min || 1;
  const pts = values.map((v, i) => `${((i / (values.length - 1)) * 100).toFixed(1)},${(28 - ((v - min) / span) * 26).toFixed(1)}`).join(' ');
  const color = values.at(-1) >= values[0] ? 'var(--green)' : 'var(--red)';
  return `<svg class="spark" viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true"><polyline points="${pts}" fill="none" stroke="${color}" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round"/></svg>`;
}

// ================= מבנה העמוד =================
const NAV = [
  ['#/', '🏠', 'הבית שלי', 'home'],
  ['#/market', '🛍️', 'השוק', 'market'],
  ['#/leaders', '🏆', 'מובילים', 'leaders'],
  ['#/learn', '📚', 'לומדים', 'learn'],
];

function layout(active, content) {
  const me = state.me;
  return `
    <header class="topbar">
      <a href="#/" class="logo">💰 משקיעון</a>
      ${me ? `<div class="top-cash" title="כסף מזומן">💵 ${fmtMoney(me.portfolio.cash)}</div>
      <button class="avatar-btn" id="avatar-btn" aria-label="תפריט">${esc(me.user.avatar)}</button>` : ''}
    </header>
    <main>${content}</main>
    <nav class="bottom-nav">
      ${NAV.map(([href, ico, label, key]) => `<a href="${href}" class="${active === key ? 'active' : ''}"><span class="ico">${ico}</span>${label}</a>`).join('')}
    </nav>`;
}

function bindLayout() {
  const btn = document.getElementById('avatar-btn');
  if (!btn) return;
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    const existing = document.querySelector('.menu');
    if (existing) return existing.remove();
    const me = state.me;
    const menu = document.createElement('div');
    menu.className = 'menu';
    menu.innerHTML = `
      <div><strong>${esc(me.user.avatar)} ${esc(me.user.name)}</strong></div>
      ${me.user.groupCode ? `<div class="muted">קבוצה: <strong>${esc(me.user.groupCode)}</strong></div>` : ''}
      <div class="muted" style="font-size:13px">במשחק מאז ${new Date(me.user.createdAt).toLocaleDateString('he-IL')}</div>
      <button class="btn ghost small" id="logout">👋 יציאה</button>`;
    document.body.appendChild(menu);
    menu.querySelector('#logout').addEventListener('click', async () => {
      await api('/logout', { method: 'POST' }).catch(() => {});
      setToken(null);
      menu.remove();
      location.hash = '#/';
      route();
    });
    setTimeout(() => document.addEventListener('click', function off(ev) {
      if (!menu.contains(ev.target)) { menu.remove(); document.removeEventListener('click', off); }
    }), 0);
  });
}

function render(active, content) {
  charts.clear();
  document.querySelector('.menu')?.remove();
  $app.innerHTML = layout(active, content);
  bindLayout();
  attachCharts();
}

function updateNote(info) {
  const times = (info.updateTimes || []).join(' ו-');
  return `<p class="update-note">🕒 המחירים עודכנו ${fmtWhen(info.lastUpdate)} · מתעדכנים פעמיים ביום (${times})<br>הכסף וירטואלי, המחירים אמיתיים. זה משחק ולא ייעוץ השקעות.</p>`;
}

// ================= כניסה והרשמה =================
async function pageLanding() {
  const config = await loadConfig();
  let mode = 'signup';
  let avatar = config.avatars[Math.floor(Math.random() * config.avatars.length)];

  const draw = () => {
    $app.innerHTML = `
      <div class="landing">
        <div class="landing-hero">
          <div class="logo-big">💰</div>
          <h1>משקיעון</h1>
          <p>לומדים להשקיע - בכסף של משחק!</p>
        </div>
        <div class="perks">
          <div class="perk"><span>🎁</span><div>מקבלים ${fmtMoney(config.startingCash)} וירטואליים</div></div>
          <div class="perk"><span>🛍️</span><div>קונים מניות של חברות שאתם מכירים</div></div>
          <div class="perk"><span>📈</span><div>עוקבים אחרי הרווחים</div></div>
          <div class="perk"><span>🏆</span><div>מתחרים עם החברים</div></div>
        </div>
        <form class="card" id="auth-form" autocomplete="off">
          <div class="tabs">
            <button type="button" data-mode="signup" class="${mode === 'signup' ? 'active' : ''}">🚀 משתמש חדש</button>
            <button type="button" data-mode="login" class="${mode === 'login' ? 'active' : ''}">🔑 כבר יש לי</button>
          </div>
          ${mode === 'signup' ? `
            <div class="field">
              <label>בחרו דמות</label>
              <div class="avatars">${config.avatars.map((a) => `<button type="button" data-av="${a}" class="${a === avatar ? 'active' : ''}">${a}</button>`).join('')}</div>
            </div>` : ''}
          <div class="field">
            <label for="name">כינוי</label>
            <input class="input" id="name" maxlength="16" placeholder="למשל: נועה המשקיעה" required>
            ${mode === 'signup' ? '<span class="hint">בלי שם מלא - רק כינוי שהחברים יזהו 😉</span>' : ''}
          </div>
          <div class="field">
            <label for="pin">קוד סודי</label>
            <input class="input pin" id="pin" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="6" placeholder="••••" required>
            ${mode === 'signup' ? '<span class="hint">4 עד 6 ספרות. תזכרו אותו - בעזרתו נכנסים!</span>' : ''}
          </div>
          ${mode === 'signup' ? `
            <div class="field">
              <label for="group">קוד קבוצה <span class="muted">(לא חובה)</span></label>
              <input class="input" id="group" maxlength="20" placeholder="KITA-DALET" style="direction:ltr;text-align:center">
              <span class="hint">כל מי שמשתמש באותו קוד (כיתה, משפחה, חברים) יופיע בטבלה משותפת</span>
            </div>` : ''}
          <div class="error-msg" id="err"></div>
          <button class="btn block" type="submit">${mode === 'signup' ? 'יוצאים לדרך! 🚀' : 'כניסה 🔑'}</button>
        </form>
        <p class="disclaimer">הכסף באפליקציה וירטואלי לגמרי ואי אפשר להפסיד כסף אמיתי. המחירים אמיתיים ומתעדכנים פעמיים ביום.</p>
      </div>`;

    $app.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => { mode = b.dataset.mode; draw(); }));
    $app.querySelectorAll('[data-av]').forEach((b) => b.addEventListener('click', () => {
      avatar = b.dataset.av;
      $app.querySelectorAll('[data-av]').forEach((x) => x.classList.toggle('active', x === b));
    }));
    $app.querySelector('#auth-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const err = $app.querySelector('#err');
      const submit = e.target.querySelector('[type=submit]');
      err.textContent = '';
      submit.disabled = true;
      const body = { name: $app.querySelector('#name').value, pin: $app.querySelector('#pin').value };
      try {
        if (mode === 'signup') {
          body.avatar = avatar;
          body.groupCode = $app.querySelector('#group').value;
        }
        const { token } = await api(mode === 'signup' ? '/signup' : '/login', { method: 'POST', body });
        setToken(token);
        if (mode === 'signup') {
          confetti();
          location.hash = '#/';
          await route();
          await modal({
            emoji: '🎁',
            title: `ברוכים הבאים, ${esc(body.name.trim())}!`,
            text: `קיבלתם ${fmtMoney(config.startingCash)} וירטואליים להשקעה. היכנסו לשוק, בחרו חברות שאתם אוהבים, ותראו איך הכסף שלכם גדל (או קטן 😅).`,
            confirm: 'יאללה לשוק! 🛍️',
          });
          location.hash = '#/market';
        } else {
          location.hash = '#/';
          route();
        }
      } catch (ex) {
        err.textContent = ex.message;
        submit.disabled = false;
      }
    });
  };
  draw();
}

// ================= הבית שלי =================
const TIPS = [
  'לא שמים את כל הביצים בסל אחד - כדאי לפזר את הכסף בין כמה חברות.',
  'מחירים עולים ויורדים כל יום. משקיעים טובים לא נבהלים מכל ירידה.',
  'לפני שקונים מניה, שאלו את עצמכם: האם אני מבין מה החברה הזאת עושה?',
  'קריפטו יכול לקפוץ מאוד למעלה - וגם ליפול מאוד למטה. זהירות!',
  'רווח "על הנייר" הופך לאמיתי רק כשמוכרים.',
  'סבלנות היא כוח-על של משקיעים. לפעמים הכי טוב זה פשוט לחכות.',
  'מוצר שכולם אוהבים לא תמיד אומר שהמניה תעלה - המחיר כבר "יודע" שהוא פופולרי.',
  'כדאי להשאיר קצת מזומן בצד - ככה אפשר לקנות כשיש הזדמנות.',
  'ריבית דריבית: גם הרווחים מתחילים להרוויח. ככל שמתחילים מוקדם יותר - יותר טוב!',
  'אל תקנו משהו רק כי חבר אמר שזה "בטוח יעלה". אין דבר כזה בטוח.',
  'חברות ישראליות נסחרות בבורסה של תל אביב, ומחירן נקבע בשקלים.',
  'מחירי מניות אמריקאיות מושפעים גם משער הדולר - כשהדולר מתחזק, הן שוות יותר שקלים.',
];

function moodFor(p, hasHoldings) {
  if (!hasHoldings && Math.abs(p.profitPct) < 0.01) return '👋 הכסף מחכה לכם! היכנסו לשוק ובחרו את ההשקעה הראשונה.';
  if (Math.abs(p.profitPct) < 0.005) return '⚖️ התיק בדיוק באפס. עכשיו מחכים לעדכון המחירים הבא - מה יקרה?';
  if (p.profitPct > 5) return '🚀 וואו! התיק טס למעלה!';
  if (p.profitPct > 0.005) return '🎉 יפה מאוד - אתם ברווח!';
  if (p.profitPct > -5) return '😌 ירידה קטנה - זה חלק מהמשחק. סבלנות!';
  return '🐢 ירידות קורות גם למשקיעים הכי טובים. מה אפשר ללמוד מזה?';
}

async function pageHome() {
  const [me, market, board] = await Promise.all([loadMe(), api('/market'), api('/leaderboard')]);
  const assets = Object.fromEntries(market.assets.map((a) => [a.symbol, a]));
  const p = me.portfolio;
  const points = me.snapshots.map((s) => ({ ts: s.ts, value: s.value }));
  points.push({ ts: Date.now(), value: p.total });
  const tip = TIPS[Math.floor(Date.now() / 864e5) % TIPS.length];
  const earned = me.badges.filter((b) => b.earned).length;

  render('home', `
    <section class="hero">
      <div class="label">${esc(me.user.avatar)} השווי של התיק של ${esc(me.user.name)}</div>
      <div class="big">${fmtMoney(p.total)}</div>
      <div class="pill">${arrow(p.profit)} ${fmtMoney(p.profit, { sign: true })} (${fmtPct(p.profitPct)}) מאז שהתחלתם</div>
      <div class="mood">${moodFor(p, p.holdings.length > 0)}</div>
    </section>

    <div class="stats">
      <div class="stat"><div class="ico">💵</div><div class="v">${fmtMoney(p.cash)}</div><div class="l">מזומן</div></div>
      <div class="stat"><div class="ico">📊</div><div class="v">${fmtMoney(p.investedValue)}</div><div class="l">מושקע</div></div>
      <a class="stat" href="#/leaders"><div class="ico">🏆</div><div class="v">${board.me ? `${num('#' + board.me.rank)}` : '—'}</div><div class="l">מתוך ${board.totalPlayers}</div></a>
    </div>

    <section class="card">
      <div class="card-head"><h2>📈 איך התיק שלי התקדם</h2></div>
      ${lineChart(points, { height: 200 })}
      ${me.snapshots.length < 3 ? '<p class="muted" style="font-size:14px">הגרף יתמלא עם כל עדכון מחירים - פעמיים ביום. תחזרו לבדוק!</p>' : ''}
    </section>

    <section class="card">
      <div class="card-head"><h2>🎒 מה יש לי</h2><a class="link" href="#/market">+ לקנות עוד</a></div>
      ${p.holdings.length ? `<div class="list">${p.holdings.map((h) => {
        const a = assets[h.symbol];
        return `<a class="row" href="#/asset/${encodeURIComponent(h.symbol)}">
          ${bubble(a)}
          <div class="grow"><div class="title">${esc(a.name)}</div><div class="sub">${num(fmtQty(h.quantity))} ${unitWord(a)} · עלות: ${fmtMoney(h.cost)}</div></div>
          <div class="end"><div class="title">${fmtMoney(h.value)}</div><span class="chg ${dir(h.profit)}">${fmtMoney(h.profit, { sign: true })}</span></div>
        </a>`;
      }).join('')}</div>` : `
        <div class="empty"><div class="big-emoji">🛍️</div><p>עוד לא קניתם כלום.<br>בואו לבחור את ההשקעה הראשונה שלכם!</p><a class="btn" href="#/market">לשוק</a></div>`}
      ${p.realizedProfit ? `<p class="muted" style="font-size:14px">💰 רווח/הפסד ממכירות: <strong class="${dir(p.realizedProfit)}">${fmtMoney(p.realizedProfit, { sign: true })}</strong></p>` : ''}
    </section>

    <section class="card">
      <div class="card-head"><h2>🏅 התגים שלי</h2><span class="muted">${earned}/${me.badges.length}</span></div>
      <div class="badges">${me.badges.map((b) => `
        <div class="badge ${b.earned ? 'earned' : 'locked'}" title="${esc(b.desc)}">
          <div class="e">${b.emoji}</div><div class="n">${esc(b.name)}</div><div class="d">${esc(b.desc)}</div>
        </div>`).join('')}</div>
    </section>

    <section class="card tip-card">
      <h2>💡 הטיפ של היום</h2>
      <p>${tip}</p>
      <a class="link" href="#/learn">עוד שיעורים קצרים ←</a>
    </section>

    ${me.transactions.length ? `
    <section class="card">
      <h2>🧾 מה עשיתי לאחרונה</h2>
      <div class="list">${me.transactions.slice(0, 8).map((t) => {
        const a = assets[t.symbol];
        if (!a) return '';
        return `<div class="row">
          <div class="bubble" style="background:${t.side === 'buy' ? 'var(--green-soft)' : 'var(--red-soft)'}">${t.side === 'buy' ? '🛒' : '💸'}</div>
          <div class="grow"><div class="title">${t.side === 'buy' ? 'קניתי' : 'מכרתי'} ${esc(a.name)}</div><div class="sub">${num(fmtQty(t.quantity))} ${unitWord(a)} · ${fmtWhen(t.ts)}</div></div>
          <div class="end"><div class="title">${fmtMoney(t.total)}</div>${t.profit != null ? `<span class="chg ${dir(t.profit)}">${fmtMoney(t.profit, { sign: true })}</span>` : ''}</div>
        </div>`;
      }).join('')}</div>
    </section>` : ''}

    ${updateNote(me)}
  `);
}

// ================= השוק =================
async function pageMarket() {
  const [market, me] = await Promise.all([api('/market'), state.me ? Promise.resolve(state.me) : loadMe()]);
  const owned = new Set(me.portfolio.holdings.map((h) => h.symbol));
  const f = state.marketFilter;

  render('market', `
    <div class="page-head"><h1>🛍️ השוק</h1><p class="muted">בחרו חברה או מטבע כדי לראות את המחיר ולקנות. אפשר לקנות גם חלק ממניה!</p></div>
    <div class="search"><input class="input" id="q" placeholder="חיפוש חברה או מוצר: במבה, מיינקראפט, ברבי..." value="${esc(f.q)}"></div>
    <div class="chips">
      <button class="chip ${f.cat === 'all' ? 'active' : ''}" data-cat="all">✨ הכל</button>
      ${Object.entries(market.categories).map(([k, c]) => `<button class="chip ${f.cat === k ? 'active' : ''}" data-cat="${k}">${c.emoji} ${c.name}</button>`).join('')}
    </div>
    <div class="grid" id="grid"></div>
    ${updateNote(market)}
  `);

  const drawGrid = () => {
    const q = f.q.trim().toLowerCase();
    // החיפוש מוצא חברה גם לפי מוצר: "במבה" -> נסטלה, "מיינקראפט" -> מיקרוסופט
    const list = market.assets.filter((a) => (f.cat === 'all' || a.category === f.cat)
      && (!q || [a.name, a.symbol, a.tagline, a.about, ...a.products].some((t) => t.toLowerCase().includes(q))));
    $app.querySelector('#grid').innerHTML = list.length ? list.map((a) => {
      const matched = q ? a.products.filter((p) => p.toLowerCase().includes(q)) : [];
      const shown = [...matched, ...a.products.filter((p) => !matched.includes(p))].slice(0, 4);
      return `
      <a class="asset-card" href="#/asset/${encodeURIComponent(a.symbol)}">
        ${owned.has(a.symbol) ? '<span class="owned-tag">✓ יש לי</span>' : ''}
        <div class="top">
          ${bubble(a)}
          <div class="grow"><div class="name">${esc(a.name)}</div><div class="cat">${market.categories[a.category].name}</div></div>
          <div class="price-col"><div class="price">${fmtPrice(a.price)}</div>${chg(a.changePct)}</div>
        </div>
        <p class="tagline">${esc(a.tagline)}</p>
        <div class="products-label">${a.category === 'crypto' ? 'למה משתמשים בו:' : 'מוצרים שאתם מכירים:'}</div>
        <div class="product-chips">${shown.map((p) => `<span class="product-chip ${matched.includes(p) ? 'hit' : ''}">${esc(p)}</span>`).join('')}${a.products.length > shown.length ? `<span class="product-chip more">${num(`+${a.products.length - shown.length}`)}</span>` : ''}</div>
        ${sparkline(a.spark)}
      </a>`;
    }).join('') : '<div class="empty muted" style="grid-column:1/-1">לא מצאנו כלום 🤷 נסו מילה אחרת</div>';
  };
  drawGrid();

  $app.querySelector('#q').addEventListener('input', (e) => { f.q = e.target.value; drawGrid(); });
  $app.querySelectorAll('[data-cat]').forEach((b) => b.addEventListener('click', () => {
    f.cat = b.dataset.cat;
    $app.querySelectorAll('[data-cat]').forEach((x) => x.classList.toggle('active', x === b));
    drawGrid();
  }));
}

// ================= דף מניה / מטבע =================
const RANGES = [[7, 'שבוע', 'בשבוע האחרון'], [30, 'חודש', 'בחודש האחרון'], [90, '3 חודשים', 'ב-3 החודשים האחרונים'], [180, 'חצי שנה', 'בחצי השנה האחרונה']];

async function pageAsset(symbol) {
  const [data] = await Promise.all([api(`/asset/${encodeURIComponent(symbol)}`), state.me ? null : loadMe()]);
  const a = data.asset;
  const unit = unitWord(a);
  let range = Number(store.get('range')) || 30;
  let side = 'buy';
  const h = data.holding;

  render('market', `
    <a class="back" href="#/market">→ חזרה לשוק</a>
    <div class="asset-head">
      ${bubble(a)}
      <div><h1>${esc(a.name)}</h1><span class="tag">${CAT_EMOJI(a.category)} ${esc(a.categoryName)}</span></div>
    </div>
    <div>
      <div class="price-big">${fmtPrice(data.price)}</div>
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:6px">
        ${chg(data.changePct)} <span class="muted" style="font-size:14px">שינוי יומי · מחיר ל${a.category === 'crypto' ? 'מטבע' : 'מניה'} אחת${data.currency === 'USD' ? ` (${num('$' + nf(2, data.priceNative < 1 ? 4 : 2).format(data.priceNative))})` : ''}</span>
      </div>
    </div>

    <section class="card">
      <div class="range-tabs">${RANGES.map(([d, l]) => `<button data-range="${d}">${l}</button>`).join('')}</div>
      <div id="chart-area"></div>
      <p class="range-summary" id="range-summary"></p>
    </section>

    <section class="card">
      <h2>${a.category === 'crypto' ? '🪙 על המטבע' : '🏢 על החברה'}</h2>
      <p class="tagline-big">${esc(a.tagline)}</p>
      <p>${esc(a.about)}</p>
    </section>

    <section class="card">
      <h2>${a.category === 'crypto' ? '🧩 למה משתמשים בו' : '🛍️ המוצרים שאתם מכירים'}</h2>
      <div class="product-chips big">${a.products.map((p) => `<span class="product-chip">${esc(p)}</span>`).join('')}</div>
      <div class="notice hook"><span class="ico">💡</span><span><strong>הידעתם?</strong> ${esc(a.hook)}</span></div>
      ${a.category === 'crypto' ? '<div class="notice warn"><span class="ico">⚠️</span><span>קריפטו הוא השקעה מאוד תנודתית - המחיר יכול לעלות או לרדת הרבה ביום אחד.</span></div>' : ''}
      ${a.category === 'israel' ? '<div class="notice info"><span class="ico">🇮🇱</span><span>החברה נסחרת בבורסה של תל אביב, והמחיר שלה בשקלים.</span></div>' : ''}
      ${data.currency === 'USD' && a.category !== 'crypto' ? '<div class="notice info"><span class="ico">💵</span><span>המניה נסחרת בארה"ב בדולרים. אנחנו מציגים את המחיר בשקלים לפי שער הדולר.</span></div>' : ''}
    </section>

    ${h ? `
    <section class="card">
      <h2>🎒 מה יש לי</h2>
      <div class="holding-box">
        <div><div class="v">${num(fmtQty(h.quantity))}</div><div class="l">${unit}</div></div>
        <div><div class="v">${fmtMoney(h.value)}</div><div class="l">שווי עכשיו</div></div>
        <div><div class="v ${dir(h.profit)}">${fmtMoney(h.profit, { sign: true })}</div><div class="l">${h.profit >= 0 ? 'רווח' : 'הפסד'} (${fmtPct(h.profitPct)})</div></div>
      </div>
    </section>` : ''}

    <section class="card" id="trade">
      <h2>${h ? '🔁 לקנות או למכור' : '🛒 לקנות'}</h2>
      ${h ? `<div class="tabs buy-sell"><button data-side="buy" class="active">🛒 קנייה</button><button data-side="sell">💸 מכירה</button></div>` : ''}
      <div class="amount-wrap"><input class="input" id="amount" type="number" inputmode="decimal" min="1" step="any" placeholder="0" dir="ltr"><span class="cur">₪</span></div>
      <div class="quick" id="quick"></div>
      <div class="preview" id="preview"></div>
      <button class="btn green block" id="go" disabled>קנייה</button>
      <p class="muted" style="font-size:14px;text-align:center" id="avail"></p>
    </section>

    ${updateNote(data)}
  `);

  // גרף לפי טווח
  const drawChart = () => {
    store.set('range', range);
    const from = Date.now() - range * 864e5;
    const pts = data.history.filter((p) => p.ts >= from).map((p) => ({ ts: p.ts, value: p.price }));
    const area = $app.querySelector('#chart-area');
    area.innerHTML = lineChart(pts, { height: 240 });
    charts.clear();
    attachCharts(area);
    $app.querySelectorAll('[data-range]').forEach((b) => b.classList.toggle('active', Number(b.dataset.range) === range));
    const sum = $app.querySelector('#range-summary');
    if (pts.length >= 2) {
      const ch = ((pts.at(-1).value - pts[0].value) / pts[0].value) * 100;
      const [, label, period] = RANGES.find(([d]) => d === range);
      const who = ch > 0.004 ? ` - מי שקנה לפני ${label} מרוויח 😊` : ch < -0.004 ? ` - מי שקנה לפני ${label} כרגע בהפסד` : '';
      sum.innerHTML = `${period}: <strong class="${dir(ch)}">${arrow(ch)} ${fmtPct(ch)}</strong>${who}`;
    } else sum.textContent = '';
  };
  $app.querySelectorAll('[data-range]').forEach((b) => b.addEventListener('click', () => { range = Number(b.dataset.range); drawChart(); }));
  drawChart();

  // קנייה/מכירה
  const input = $app.querySelector('#amount');
  const go = $app.querySelector('#go');
  const preview = $app.querySelector('#preview');
  const cash = data.cash ?? 0;
  const maxFor = () => (side === 'buy' ? cash : h ? h.value : 0);

  const drawTrade = () => {
    $app.querySelectorAll('[data-side]').forEach((b) => b.classList.toggle('active', b.dataset.side === side));
    const max = maxFor();
    const quick = [100, 500, 1000].filter((v) => v < max);
    $app.querySelector('#quick').innerHTML = quick.map((v) => `<button type="button" data-q="${v}">${num(nf(0, 0).format(v) + ' ₪')}</button>`).join('')
      + (max >= 1 ? `<button type="button" data-q="half">חצי</button><button type="button" data-q="all">${side === 'buy' ? 'כל המזומן' : 'הכל'}</button>` : '');
    $app.querySelectorAll('[data-q]').forEach((b) => b.addEventListener('click', () => {
      const v = b.dataset.q;
      input.value = v === 'all' ? Math.floor(max * 100) / 100 : v === 'half' ? Math.floor(max * 50) / 100 : v;
      input.dataset.all = v === 'all' ? '1' : '';
      updatePreview();
    }));
    go.className = `btn block ${side === 'buy' ? 'green' : 'red'}`;
    $app.querySelector('#avail').innerHTML = side === 'buy' ? `יש לכם ${fmtMoney(cash)} מזומן` : `יש לכם ${num(fmtQty(h.quantity))} ${unit} ששוות ${fmtMoney(h.value)}`;
    updatePreview();
  };

  const updatePreview = () => {
    const v = Number(input.value);
    const max = maxFor();
    if (!data.price) { preview.textContent = 'עוד אין מחיר - נסו מאוחר יותר'; go.disabled = true; return; }
    if (!v || v <= 0) { preview.textContent = side === 'buy' ? 'כמה שקלים להשקיע?' : 'בכמה שקלים למכור?'; go.disabled = true; go.textContent = side === 'buy' ? 'קנייה' : 'מכירה'; return; }
    if (v > max + 0.01) {
      preview.innerHTML = side === 'buy' ? '🙈 אין מספיק מזומן' : `🙈 יש לכם רק ${fmtMoney(max)}`;
      go.disabled = true;
      return;
    }
    if (v < 1) { preview.textContent = 'הסכום המינימלי הוא 1 ₪'; go.disabled = true; return; }
    const qty = v / data.price;
    preview.innerHTML = `${side === 'buy' ? 'תקבלו' : 'תמכרו'} בערך <strong>${num(fmtQty(qty))}</strong> ${unit}`;
    go.disabled = false;
    go.innerHTML = `${side === 'buy' ? '🛒 לקנות' : '💸 למכור'} ב־${fmtMoney(v)}`;
  };
  input.addEventListener('input', () => { input.dataset.all = ''; updatePreview(); });
  $app.querySelectorAll('[data-side]').forEach((b) => b.addEventListener('click', () => { side = b.dataset.side; input.value = ''; drawTrade(); }));

  go.addEventListener('click', async () => {
    const amount = Number(input.value);
    const all = input.dataset.all === '1';
    const qty = amount / data.price;
    const ok = await modal({
      emoji: side === 'buy' ? '🛒' : '💸',
      title: side === 'buy' ? `לקנות ${esc(a.name)}?` : `למכור ${esc(a.name)}?`,
      text: side === 'buy'
        ? `תשלמו ${fmtMoney(amount)} ותקבלו בערך ${num(fmtQty(qty))} ${unit}.`
        : `תמכרו בערך ${num(fmtQty(all ? h.quantity : qty))} ${unit} ותקבלו ${fmtMoney(amount)} מזומן.`,
      confirm: side === 'buy' ? 'כן, לקנות!' : 'כן, למכור',
      cancel: 'רגע, לא',
      confirmClass: side === 'buy' ? 'green' : 'red',
    });
    if (!ok) return;
    go.disabled = true;
    try {
      const r = await api('/trade', { method: 'POST', body: { symbol: a.symbol, side, amount, all } });
      const before = state.me?.badges?.filter((b) => b.earned).map((b) => b.id) || [];
      await loadMe();
      const newBadges = state.me.badges.filter((b) => b.earned && !before.includes(b.id));
      if (side === 'buy') {
        confetti([a.emoji, '🎉', '⭐']);
        toast(`קניתם ${fmtQty(r.quantity)} ${unit} של ${a.name}! 🎉`);
      } else {
        if (r.profit > 0) confetti(['💰', '🎉', '🤑']);
        toast(r.profit > 0 ? `מכרתם ברווח של ${nf(2, 2).format(r.profit)} ₪! 🤑` : r.profit < 0 ? `מכרתם בהפסד של ${nf(2, 2).format(-r.profit)} ₪. לומדים ומשתפרים 💪` : 'המכירה בוצעה ✔️');
      }
      for (const b of newBadges) {
        await modal({ emoji: b.emoji, title: `תג חדש: ${esc(b.name)}!`, text: esc(b.desc), confirm: 'איזה כיף! 🎉' });
      }
      pageAsset(symbol);
    } catch (ex) {
      toast(ex.message);
      go.disabled = false;
    }
  });

  drawTrade();
}
const CAT_EMOJI = (k) => state.config?.categories?.[k]?.emoji || '';

// ================= טבלת המובילים =================
async function pageLeaders() {
  const me = state.me || (await loadMe());
  const group = me.user.groupCode;
  let tab = group && store.get('lbTab') === 'group' ? 'group' : 'all';

  const draw = async () => {
    const board = await api(`/leaderboard${tab === 'group' ? `?group=${encodeURIComponent(group)}` : ''}`);
    const [first, second, third] = board.top;
    const place = (p, cls, medal) => p ? `
      <div class="place ${cls}">
        <div class="av">${esc(p.avatar)}</div>
        <div class="pname">${esc(p.name)}${p.me ? ' (אני)' : ''}</div>
        <div style="font-weight:800">${fmtMoney(p.value)}</div>
        <span class="chg ${dir(p.profitPct)}">${fmtPct(p.profitPct)}</span>
        <div class="block">${medal}</div>
      </div>` : '<div></div>';
    const row = (p) => `
      <div class="row ${p.me ? 'me' : ''}">
        <div class="rank">${p.rank}</div>
        <div class="bubble" style="background:#f3f2ff">${esc(p.avatar)}</div>
        <div class="grow"><div class="title">${esc(p.name)}${p.me ? ' (אני)' : ''}</div><div class="sub">${p.assets} השקעות</div></div>
        <div class="end"><div class="title">${fmtMoney(p.value)}</div><span class="chg ${dir(p.profitPct)}">${fmtPct(p.profitPct)}</span></div>
      </div>`;

    render('leaders', `
      <div class="page-head"><h1>🏆 טבלת המובילים</h1><p class="muted">מי בנה את התיק השווה ביותר? כולם התחילו עם ${fmtMoney(state.config?.startingCash ?? 10000)}.</p></div>
      ${group ? `<div class="tabs"><button data-tab="all" class="${tab === 'all' ? 'active' : ''}">🌍 כולם</button><button data-tab="group" class="${tab === 'group' ? 'active' : ''}">👥 הקבוצה שלי (${esc(group)})</button></div>` : ''}
      ${board.top.length ? `
        <section class="card">
          <div class="podium">${place(second, 'second', '2')}${place(first, 'first', '👑')}${place(third, 'third', '3')}</div>
        </section>
        ${board.top.length > 3 ? `<section class="card"><div class="list">${board.top.slice(3).map(row).join('')}</div></section>` : ''}
        ${board.me && board.me.rank > board.top.length ? `<section class="card"><div class="list">${row(board.me)}</div></section>` : ''}
      ` : '<div class="card empty"><div class="big-emoji">🏁</div><p>עוד אין משתתפים</p></div>'}
      <div class="notice info"><span class="ico">💡</span><span>הטבלה מתעדכנת עם כל עדכון מחירים. ככה זה גם בעולם האמיתי: מה שחשוב זה איך מתנהלים לאורך זמן, לא ביום אחד.</span></div>
      ${updateNote(board)}
    `);
    $app.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => { tab = b.dataset.tab; store.set('lbTab', tab); draw(); }));
  };
  await draw();
}

// ================= לומדים =================
async function loadLessons() {
  if (!state.lessons) state.lessons = (await api('/lessons')).lessons;
  return state.lessons;
}

async function pageLearn() {
  const [lessons, me] = await Promise.all([loadLessons(), loadMe()]);
  const done = new Set(me.lessonsDone);
  render('learn', `
    <div class="page-head"><h1>📚 לומדים להשקיע</h1><p class="muted">שיעורים קצרים עם חידון בסוף. עונים נכון ומקבלים ✅</p></div>
    <section class="card">
      <div class="card-head"><strong>ההתקדמות שלי</strong><span class="muted">${num(`${done.size}/${lessons.length}`)}</span></div>
      <div class="progress"><div style="width:${(done.size / lessons.length) * 100}%"></div></div>
    </section>
    ${lessons.map((l, i) => `
      <a class="lesson-card ${done.has(l.id) ? 'done' : ''}" href="#/lesson/${l.id}">
        <div class="e">${l.emoji}</div>
        <div class="grow" style="flex:1"><div class="muted" style="font-size:13px">שיעור ${i + 1}</div><h2>${esc(l.title)}</h2></div>
        <div style="font-size:24px">${done.has(l.id) ? '✅' : '←'}</div>
      </a>`).join('')}
  `);
}

async function pageLesson(id) {
  const [lessons, me] = await Promise.all([loadLessons(), state.me ? state.me : loadMe()]);
  const idx = lessons.findIndex((l) => l.id === id);
  const l = lessons[idx];
  if (!l) { location.hash = '#/learn'; return; }
  const next = lessons[idx + 1];
  const wasDone = me.lessonsDone.includes(id);

  render('learn', `
    <a class="back" href="#/learn">→ לכל השיעורים</a>
    <section class="card lesson-body">
      <div class="lesson-hero">${l.emoji}</div>
      <h1 style="text-align:center">${esc(l.title)}</h1>
      <div>${l.body.map((p) => `<p>${esc(p)}</p>`).join('')}</div>
    </section>
    <section class="card">
      <h2>🤔 חידון: ${esc(l.quiz.question)}</h2>
      <div class="quiz-options">${l.quiz.options.map((o, i) => `<button data-a="${i}">${esc(o)}</button>`).join('')}</div>
      <div id="quiz-result" class="preview"></div>
      ${wasDone ? '<p class="muted" style="text-align:center">✅ כבר פתרתם את החידון הזה</p>' : ''}
    </section>
    <div style="display:flex;gap:10px">
      ${next ? `<a class="btn ghost" style="flex:1" href="#/lesson/${next.id}">לשיעור הבא ←</a>` : `<a class="btn ghost" style="flex:1" href="#/market">לשוק 🛍️</a>`}
    </div>
  `);

  let solved = false;
  $app.querySelectorAll('[data-a]').forEach((b) => b.addEventListener('click', async () => {
    if (solved) return;
    const res = await api(`/lessons/${id}/answer`, { method: 'POST', body: { answer: Number(b.dataset.a) } }).catch((e) => { toast(e.message); return null; });
    if (!res) return;
    const out = $app.querySelector('#quiz-result');
    if (res.correct) {
      solved = true;
      b.classList.add('correct');
      out.innerHTML = '<strong class="up" style="font-size:18px">🎉 נכון מאוד! כל הכבוד!</strong>';
      confetti(['✅', '🎉', '🧠', '⭐']);
      const before = me.badges.filter((x) => x.earned).map((x) => x.id);
      await loadMe();
      for (const nb of state.me.badges.filter((x) => x.earned && !before.includes(x.id))) {
        await modal({ emoji: nb.emoji, title: `תג חדש: ${esc(nb.name)}!`, text: esc(nb.desc), confirm: 'איזה כיף! 🎉' });
      }
    } else {
      b.classList.remove('wrong');
      void b.offsetWidth;
      b.classList.add('wrong');
      out.innerHTML = '<span class="down">לא בדיוק... קראו שוב ונסו תשובה אחרת 💪</span>';
    }
  }));
}

// ================= ניתוב =================
async function route() {
  const hash = location.hash.replace(/^#\/?/, '');
  const [page, param] = hash.split('/');
  window.scrollTo(0, 0);
  try {
    await loadConfig();
    if (!state.token) return await pageLanding();
    switch (page) {
      case 'market': return await pageMarket();
      case 'asset': return await pageAsset(decodeURIComponent(param || ''));
      case 'leaders': return await pageLeaders();
      case 'learn': return await pageLearn();
      case 'lesson': return await pageLesson(param);
      default: return await pageHome();
    }
  } catch (err) {
    if (!state.token) return pageLanding().catch(() => {});
    $app.innerHTML = `<div class="landing"><div class="card empty"><div class="big-emoji">😵</div><h2>אופס!</h2><p>${esc(err.message)}</p><button class="btn" onclick="location.reload()">לנסות שוב</button></div></div>`;
  }
}

window.addEventListener('hashchange', route);
route();
