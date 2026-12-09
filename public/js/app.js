// משקיעון - כל האפליקציה רצה בדפדפן. הנתונים נשמרים ב-localStorage, המחירים מגיעים מ-data/prices.json
import { ASSETS, ASSET_MAP, CATEGORIES, unitOf, quoteOf } from './assets.js';
import { LESSONS } from './lessons.js';
import * as store from './store.js';
import { portfolioOf, valueHistory, computeBadges } from './portfolio.js';

const $app = document.getElementById('app');
const ui = { marketFilter: { cat: 'all', q: '' }, parentUnlocked: false, parentForm: null };

// ================= עזרים =================
const prefs = {
  get(k) { try { return localStorage.getItem(`mashkiyon:pref:${k}`); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(`mashkiyon:pref:${k}`, v); } catch { /* ignore */ } },
};

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nf = (min, max) => new Intl.NumberFormat('he-IL', { minimumFractionDigits: min, maximumFractionDigits: max });
const num = (s) => `<span class="num">${s}</span>`;

function fmtMoney(n, { sign = false } = {}) {
  const abs = Math.abs(n);
  // 10,040 ₪ · 10 ₪ · 307.60 ₪ (בלי ".00" בסכומים שלמים)
  const whole = Math.abs(abs - Math.round(abs)) < 0.005;
  const s = (abs >= 1000 || whole ? nf(0, 0) : nf(2, 2)).format(abs);
  const prefix = n < -0.004 ? '-' : sign && n > 0.004 ? '+' : '';
  return num(`${prefix}${s} ₪`);
}
const fmtPrice = (n) => (n == null ? '—' : num(`${(n < 1 ? nf(2, 4) : nf(2, 2)).format(n)} ₪`));
function fmtPct(n) {
  if (n == null || !Number.isFinite(n)) return '—';
  return num(`${n > 0.004 ? '+' : n < -0.004 ? '-' : ''}${nf(1, 2).format(Math.abs(n))}%`);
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
const fmtDateY = (ts) => new Intl.DateTimeFormat('he-IL', { timeZone: TZ, day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(ts));

const unitWord = (asset) => unitOf(asset).many;
const productsLabel = (a) => ({
  crypto: 'למה משתמשים בו',
  index: 'מה יש בפנים',
  commodities: 'במה משתמשים בו',
  bonds: 'על מה המדינה מוציאה את הכסף',
}[a.category] || 'מוצרים שאתם מכירים');
const isFund = (a) => a.category === 'index' || a.category === 'bonds';
// "קניתי קוקה-קולה" אבל "השקעתי במדינת ישראל"
const actionText = (t, a) => (t.kind === 'gift'
  ? `🎁 קיבלתי במתנה: ${a.name}`
  : isFund(a)
    ? `${t.side === 'buy' ? 'השקעתי ב' : 'משכתי מ'}${a.name}`
    : `${t.side === 'buy' ? 'קניתי' : 'מכרתי'} ${a.name}`);
const CUR_SIGN = { USD: '$', EUR: '€' };
// המחיר המקורי בסוגריים, למשל ($3,690.30). USX = סנטים של דולר (קפה, חיטה, מיץ תפוזים)
function nativeText(a) {
  if (a.native == null) return '';
  const [sign, value] = a.currency === 'USX' ? ['$', a.native / 100] : [CUR_SIGN[a.currency], a.native];
  return sign ? ` (${num(sign + nf(2, value < 1 ? 4 : 2).format(value))})` : '';
}

// הלוגו המקורי של החברה. אם התמונה לא נטענת - מציגים את האימוג׳י במקום
const bubble = (a, size = '') => (a.logo
  ? `<div class="bubble logo ${size}" style="background:${esc(a.logoBg || '#fff')}" data-emoji="${esc(a.emoji)}"><img src="${esc(a.logo)}" alt="${esc(a.name)}" loading="lazy" decoding="async"></div>`
  : `<div class="bubble ${size}" style="background:${esc(a.color)}1f">${esc(a.emoji)}</div>`);
const avatarBubble = (kid) => `<div class="bubble" style="background:#f3f2ff">${esc(kid.avatar)}</div>`;

document.addEventListener('error', (e) => {
  const img = e.target;
  const box = img?.parentElement;
  if (img?.tagName === 'IMG' && box?.classList.contains('logo')) {
    box.classList.remove('logo');
    box.style.background = '#f3f2ff';
    box.textContent = box.dataset.emoji;
  }
}, true);

// ================= מחירים =================
let prices = null;
let pricesFetchedAt = 0;

async function loadPrices() {
  if (prices && Date.now() - pricesFetchedAt < 10 * 60 * 1000) return prices;
  try {
    const res = await fetch('data/prices.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error(res.status);
    prices = await res.json();
    pricesFetchedAt = Date.now();
  } catch {
    if (!prices) prices = { updatedAt: null, updateTimes: ['10:00', '23:30'], assets: {} };
  }
  return prices;
}

function marketItem(a) {
  const q = prices.assets[a.symbol];
  const monthAgo = Date.now() - 30 * 864e5;
  return {
    ...a,
    price: q?.price ?? null,
    changePct: q?.changePct ?? null,
    native: q?.native ?? null,
    currency: q?.currency ?? null,
    history: q?.history || [],
    spark: (q?.history || []).filter(([t]) => t >= monthAgo).map(([, p]) => p),
  };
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

// חלון קופץ. עם pin: true יש בו שדה לקוד ומוחזר הקוד שהוקלד (או null)
function modal({ emoji, title, text, confirm, cancel, confirmClass = '', pin = false }) {
  return new Promise((resolve) => {
    const root = document.getElementById('modal-root');
    root.innerHTML = `
      <div class="modal-backdrop">
        <form class="modal" role="dialog" aria-modal="true">
          ${emoji ? `<div class="big-emoji">${emoji}</div>` : ''}
          <h2>${title}</h2>
          ${text ? `<p class="muted">${text}</p>` : ''}
          ${pin ? '<input class="input pin" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="6" placeholder="••••" autocomplete="off" required>' : ''}
          <div class="actions">
            ${cancel ? `<button type="button" class="btn ghost" data-r="0">${cancel}</button>` : ''}
            <button type="submit" class="btn ${confirmClass}">${confirm || 'אישור'}</button>
          </div>
        </form>
      </div>`;
    const close = (r) => { root.innerHTML = ''; resolve(r); };
    const form = root.querySelector('form');
    const input = root.querySelector('input');
    form.addEventListener('submit', (e) => { e.preventDefault(); close(pin ? input.value : true); });
    root.querySelector('.modal-backdrop').addEventListener('click', (e) => {
      if (e.target.dataset.r === '0' || e.target.classList.contains('modal-backdrop')) close(pin ? null : false);
    });
    (input || root.querySelector('[type=submit]')).focus();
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
  // ציר X לפי זמן אמיתי (חשוב כשיש גם נקודות יומיות וגם שבועיות באותו גרף)
  const t0 = points[0].ts;
  const span = points[n - 1].ts - t0 || 1;
  const x = (i) => ((points[i].ts - t0) / span) * W;
  const y = (v) => padT + (1 - (v - min) / (max - min)) * (H - padT - padB);
  const color = vals[n - 1] >= vals[0] ? 'var(--green)' : 'var(--red)';
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join('');
  const id = `c${Math.random().toString(36).slice(2, 8)}`;
  // טווח של יותר מ-10 חודשים: מציגים גם שנה בתאריכים
  const fd = span > 300 * 864e5 ? fmtDateY : fmtDate;
  charts.set(id, { points, x, t0, span, fd });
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
      <div class="axis"><span>${fd(points[0].ts)}</span><span>${fd(points[n - 1].ts)}</span></div>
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
      // הנקודה הכי קרובה בזמן למקום של האצבע/העכבר
      const target = c.t0 + rel * c.span;
      let lo = 0;
      let hi = c.points.length - 1;
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (c.points[mid].ts <= target) lo = mid; else hi = mid;
      }
      const i = target - c.points[lo].ts <= c.points[hi].ts - target ? lo : hi;
      const p = c.points[i];
      hl.setAttribute('x1', c.x(i));
      hl.setAttribute('x2', c.x(i));
      hl.setAttribute('visibility', 'visible');
      tip.innerHTML = `${c.fd(p.ts)} · ${p.value < 1 ? fmtPrice(p.value) : fmtMoney(p.value)}`;
      tip.style.left = `${Math.min(r.width - 70, Math.max(70, (c.x(i) / 600) * r.width))}px`;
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
  const min = Math.min(...values), max = Math.max(...values);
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

function render(active, content, { nav = true } = {}) {
  charts.clear();
  document.querySelector('.menu')?.remove();
  const kid = store.activeKid();
  $app.innerHTML = `
    <header class="topbar">
      <a href="#/" class="logo">💰 <span class="logo-text">משקיעון</span></a>
      ${kid && nav ? `<div class="top-cash" title="כסף מזומן">💵 ${fmtMoney(kid.cash)}</div>
      <button class="avatar-btn" id="avatar-btn" aria-label="תפריט">${esc(kid.avatar)}</button>
      <button class="logout-btn" id="logout-btn" title="התנתקות">🚪<span> יציאה</span></button>` : ''}
    </header>
    <main class="${nav ? '' : 'no-nav'}">${content}</main>
    ${nav ? `<nav class="bottom-nav">
      ${NAV.map(([href, ico, label, key]) => `<a href="${href}" class="${active === key ? 'active' : ''}"><span class="ico">${ico}</span>${label}</a>`).join('')}
    </nav>` : ''}`;
  bindMenu();
  document.getElementById('logout-btn')?.addEventListener('click', logout);
  attachCharts();
}

function bindMenu() {
  const btn = document.getElementById('avatar-btn');
  if (!btn) return;
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    const existing = document.querySelector('.menu');
    if (existing) return existing.remove();
    const kid = store.activeKid();
    const menu = document.createElement('div');
    menu.className = 'menu';
    menu.innerHTML = `
      <div><strong>${esc(kid.avatar)} ${esc(kid.name)}</strong></div>
      <div class="muted" style="font-size:13px">במשחק מאז ${new Date(kid.createdAt).toLocaleDateString('he-IL')}</div>
      <a class="btn ghost small" href="#/family">👨‍👩‍👧 לוח המשפחה</a>
      <a class="btn ghost small" href="#/parent">🔒 אזור הורים</a>
      <button class="btn red small" id="logout-menu">🚪 התנתקות</button>`;
    document.body.appendChild(menu);
    menu.querySelector('#logout-menu').addEventListener('click', logout);
    menu.querySelectorAll('a').forEach((a) => a.addEventListener('click', () => menu.remove()));
    setTimeout(() => document.addEventListener('click', function off(ev) {
      if (!menu.contains(ev.target)) { menu.remove(); document.removeEventListener('click', off); }
    }), 0);
  });
}

// מחירים שלא התעדכנו יותר מ-14 שעות (העדכון מתוכנן פעמיים ביום)
const pricesStale = () => !prices.updatedAt || Date.now() - prices.updatedAt > 14 * 3600e3;

function updateNote() {
  const times = (prices.updateTimes || []).join(' ו-');
  return `${pricesStale() ? `<div class="notice warn"><span class="ico">⏳</span><span>המחירים לא התעדכנו מאז ${fmtWhen(prices.updatedAt)}. עד העדכון הבא, הרווח וההפסד לא משתנים.</span></div>` : ''}
    <p class="update-note">🕒 המחירים עודכנו ${fmtWhen(prices.updatedAt)} · מתעדכנים פעמיים ביום (${times})<br>הכסף וירטואלי, המחירים אמיתיים. זה משחק ולא ייעוץ השקעות.</p>`;
}

// ================= הגדרה ראשונה (הורה) =================
function pageSetup() {
  render('', `
    <div class="landing-hero">
      <div class="logo-big">💰</div>
      <h1>משקיעון</h1>
      <p>לומדים להשקיע - בכסף של משחק!</p>
    </div>
    <div class="perks">
      <div class="perk"><span>🎁</span><div>כל ילד מקבל קופה וירטואלית</div></div>
      <div class="perk"><span>🛍️</span><div>קונים מניות של חברות שמכירים</div></div>
      <div class="perk"><span>📈</span><div>מחירים אמיתיים, פעמיים ביום</div></div>
      <div class="perk"><span>🏆</span><div>מתחרים בין האחים</div></div>
    </div>
    <form class="card" id="setup">
      <h2>👋 הגדרה ראשונה - להורה</h2>
      <p class="muted">בחרו <strong>קוד הורים</strong>. איתו נכנסים לאזור ההורים כדי להוסיף ילדים ולנהל את המשחק.</p>
      <div class="field"><label for="p1">קוד הורים (4-6 ספרות)</label>
        <input class="input pin" id="p1" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="6" placeholder="••••" required></div>
      <div class="field"><label for="p2">שוב, לאימות</label>
        <input class="input pin" id="p2" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="6" placeholder="••••" required></div>
      <div class="error-msg" id="err"></div>
      <button class="btn block" type="submit">המשך: הוספת ילדים ←</button>
    </form>
    <div class="notice info"><span class="ico">🔐</span><span>הכל נשמר רק בדפדפן הזה, במחשב הזה. אין הרשמה, אין מייל ואין שרת.</span></div>
    <p style="text-align:center"><button class="link" id="restore">יש לי קובץ גיבוי ←</button></p>
    <input type="file" id="restore-file" accept=".json,application/json" hidden>
  `, { nav: false });

  $app.querySelector('#setup').addEventListener('submit', async (e) => {
    e.preventDefault();
    const p1 = $app.querySelector('#p1').value;
    const p2 = $app.querySelector('#p2').value;
    const err = $app.querySelector('#err');
    if (p1 !== p2) { err.textContent = 'הקודים לא זהים'; return; }
    try {
      await store.setParentPin(p1);
      store.requestPersist();
      ui.parentUnlocked = true;
      ui.parentForm = { mode: 'add' };
      go('#/parent');
    } catch (ex) {
      err.textContent = ex.message;
    }
  });
  bindRestore();
}

function bindRestore() {
  const file = $app.querySelector('#restore-file');
  $app.querySelector('#restore')?.addEventListener('click', () => file.click());
  file?.addEventListener('change', async () => {
    const f = file.files[0];
    if (!f) return;
    try {
      const n = store.importBackup(await f.text());
      toast(`הגיבוי שוחזר: ${n} ילדים ✔️`);
      ui.parentUnlocked = false;
      go('#/family');
    } catch (ex) {
      toast(ex.message);
    }
  });
}

// ================= לוח המשפחה (הדף הראשי - בלי להתחבר) =================
// כולם יכולים לראות: טבלת המובילים, מה עלה/ירד היום, ואת ההישגים של המשפחה.
// מכאן גם בוחרים "מי משחק עכשיו".
async function loginFlow(id) {
  const kid = store.kidById(id);
  let pin = '';
  if (store.kidHasPin(id)) {
    pin = await modal({ emoji: kid.avatar, title: `היי ${esc(kid.name)}! מה הקוד שלך?`, confirm: 'כניסה', cancel: 'ביטול', pin: true });
    if (pin == null) return;
  }
  try {
    await store.loginKid(id, pin);
    go('#/');
  } catch (ex) {
    toast(ex.message);
  }
}

function logout() {
  store.logoutKid();
  document.querySelector('.menu')?.remove();
  toast('התנתקתם. להתראות! 👋');
  go('#/family');
}

function pageFamily() {
  const me = store.activeKid();
  const kidsList = store.kids();
  const ranks = rankings();

  // מה זז היום בשוק (השינוי ביום המסחר האחרון)
  const items = ASSETS.map(marketItem).filter((a) => a.changePct != null && a.price != null);
  const byChange = [...items].sort((x, y) => y.changePct - x.changePct);
  const gainers = byChange.filter((a) => a.changePct > 0.004).slice(0, 5);
  const losers = byChange.filter((a) => a.changePct < -0.004).slice(-3).reverse();

  // הישגי המשפחה
  let best = null;
  const holders = {};
  for (const { kid, p } of ranks) {
    for (const h of p.holdings) {
      if (h.cost >= 10 && h.profitPct > 0.05 && (!best || h.profitPct > best.h.profitPct)) best = { kid, h };
      (holders[h.symbol] ||= []).push(kid);
    }
  }
  const popular = Object.entries(holders).sort((x, y) => y[1].length - x[1].length)[0];
  const familyTotal = ranks.reduce((s, r) => s + r.p.total, 0);
  const familyProfit = ranks.reduce((s, r) => s + r.p.profit, 0);
  const familyReceived = ranks.reduce((s, r) => s + r.p.received, 0);
  const holdingsCount = ranks.reduce((s, r) => s + r.p.holdings.length, 0);

  const moverRow = (a) => `
    <a class="row" href="#/asset/${encodeURIComponent(a.symbol)}">
      ${bubble(a)}
      <div class="grow"><div class="title">${esc(a.name)}</div><div class="sub">${CATEGORIES[a.category].name} · ${fmtPrice(a.price)}</div></div>
      <div class="end">${chg(a.changePct)}</div>
    </a>`;

  render('', `
    <div class="family-head">
      <div class="logo-small">💰</div>
      <div><h1>משקיעון של המשפחה</h1><p class="muted">🕒 המחירים עודכנו ${fmtWhen(prices.updatedAt)}</p></div>
    </div>

    ${me ? `<a class="btn ghost block" href="#/">→ חזרה לתיק של ${esc(me.name)} ${esc(me.avatar)}</a>` : `
    <section class="card">
      <h2>🎮 מי משחק עכשיו?</h2>
      ${kidsList.length ? `<div class="profiles mini">${kidsList.map((k) => `
        <button class="profile" data-kid="${esc(k.id)}">
          <span class="av">${esc(k.avatar)}</span>
          <span class="pname">${esc(k.name)}${k.pin ? ' 🔒' : ''}</span>
          ${store.chestAvailable(k) ? '<span class="chest-dot" title="התיבה היומית מחכה!">🎁</span>' : ''}
        </button>`).join('')}</div>`
        : '<div class="empty"><div class="big-emoji">👨‍👩‍👧‍👦</div><p>עוד אין ילדים במשחק.<br>הורה, הוסיפו ילדים באזור ההורים.</p><a class="btn" href="#/parent">🔒 לאזור ההורים</a></div>'}
    </section>`}

    ${ranks.length ? `
    <section class="card">
      <h2>🏆 טבלת המובילים</h2>
      ${leaderboardHtml(me?.id)}
    </section>

    <div class="stats">
      <div class="stat"><div class="ico">💰</div><div class="v">${fmtMoney(familyTotal)}</div><div class="l">שווי כל המשפחה</div></div>
      <div class="stat"><div class="ico">${familyProfit >= 0 ? '📈' : '📉'}</div><div class="v ${dir(familyProfit)}">${fmtPct(familyReceived ? (familyProfit / familyReceived) * 100 : 0)}</div><div class="l">רווח המשפחה</div></div>
      <div class="stat"><div class="ico">🎒</div><div class="v">${num(holdingsCount)}</div><div class="l">השקעות</div></div>
    </div>

    ${best ? `<div class="notice hook"><span class="ico">🌟</span><span><strong>ההשקעה הכי מוצלחת במשפחה:</strong> ${esc(best.kid.avatar)} ${esc(best.kid.name)} עם ${esc(ASSET_MAP[best.h.symbol].name)} ${chg(best.h.profitPct)}</span></div>` : ''}
    ${popular && popular[1].length >= 2 ? `<div class="notice info"><span class="ico">🔥</span><span><strong>הכי פופולרית במשפחה:</strong> ${esc(ASSET_MAP[popular[0]].name)} - ${popular[1].map((k) => esc(k.avatar)).join(' ')} משקיעים בה</span></div>` : ''}
    ` : ''}

    ${gainers.length ? `
    <section class="card">
      <h2>🚀 עלו היום</h2>
      <div class="list">${gainers.map(moverRow).join('')}</div>
    </section>` : ''}

    ${losers.length ? `
    <section class="card">
      <h2>📉 ירדו היום</h2>
      <div class="list">${losers.map(moverRow).join('')}</div>
    </section>` : ''}

    <p class="update-note">"היום" = השינוי ביום המסחר האחרון של כל השקעה. בסופי שבוע הבורסות סגורות (חוץ מהקריפטו).</p>

    ${me ? '' : `
    <a class="btn ghost block" href="#/parent">🔒 אזור הורים</a>
    ${isStandalone() ? '' : `<button class="btn ghost block" data-install ${ui.installPrompt ? '' : 'hidden'}>📲 התקנה כאפליקציה</button>`}`}
  `, { nav: !!me });

  $app.querySelectorAll('[data-kid]').forEach((b) => b.addEventListener('click', () => loginFlow(b.dataset.kid)));
  bindInstall();
}

// ================= אזור ההורים =================
async function pageParent() {
  if (!ui.parentUnlocked) {
    render('', `
      <form class="card" id="unlock" style="margin-top:24px">
        <div class="lesson-hero">🔒</div>
        <h1 style="text-align:center">אזור ההורים</h1>
        <p class="muted" style="text-align:center">הקלידו את קוד ההורים</p>
        <input class="input pin" id="pin" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="6" placeholder="••••" required autofocus>
        <div class="error-msg" id="err"></div>
        <button class="btn block" type="submit">כניסה</button>
      </form>
      <a class="btn ghost block" href="#/profiles">→ חזרה</a>
      <p style="text-align:center"><button class="link" id="forgot">שכחתי את הקוד</button></p>
    `, { nav: false });
    $app.querySelector('#unlock').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (await store.checkParentPin($app.querySelector('#pin').value)) {
        ui.parentUnlocked = true;
        pageParent();
      } else {
        $app.querySelector('#err').textContent = 'הקוד לא נכון';
      }
    });
    $app.querySelector('#forgot').addEventListener('click', async () => {
      const ok = await modal({
        emoji: '⚠️', title: 'אין דרך לשחזר את הקוד',
        text: 'הקוד שמור רק בדפדפן הזה. אפשר למחוק את כל המשחק (כולל כל הילדים וההשקעות) ולהתחיל מחדש. אם יש לכם קובץ גיבוי - תוכלו לשחזר אותו אחר כך.',
        confirm: 'למחוק הכל', cancel: 'ביטול', confirmClass: 'red',
      });
      if (ok && await modal({ emoji: '🗑️', title: 'בטוח? אי אפשר לבטל את זה', confirm: 'כן, למחוק הכל', cancel: 'לא', confirmClass: 'red' })) {
        store.wipeAll();
        route();
      }
    });
    return;
  }

  const list = store.kids();
  const form = ui.parentForm;
  const editing = form?.mode === 'edit' ? store.kidById(form.id) : null;

  render('', `
    <div class="page-head" style="flex-direction:row;align-items:center;justify-content:space-between">
      <div><h1>🔒 אזור ההורים</h1><p class="muted">מוסיפים ילדים ומנהלים את המשחק</p></div>
      <button class="btn ghost small" id="lock">סיום ←</button>
    </div>

    <section class="card">
      <div class="card-head"><h2>👨‍👩‍👧‍👦 הילדים (${list.length})</h2>${form ? '' : '<button class="btn small" id="add">➕ הוספה</button>'}</div>
      ${list.length ? `<div class="list">${list.map((k) => {
        const p = portfolioOf(k, prices);
        return `<div class="row">
          ${avatarBubble(k)}
          <div class="grow">
            <div class="title">${esc(k.name)}${k.pin ? ' <span title="יש קוד">🔒</span>' : ''}</div>
            <div class="sub">${fmtMoney(p.total)} · <span class="${dir(p.profitPct)}">${fmtPct(p.profitPct)}</span> · ${p.holdings.length} השקעות · ${k.lessonsDone.length}/${LESSONS.length} שיעורים</div>
            ${p.deposits > 0 ? `<div class="sub">💰 קיבל/ה דמי כיס ובונוסים: ${fmtMoney(p.deposits)} עד עכשיו</div>` : ''}
          </div>
          <div class="row-actions">
            <button title="עריכה" data-edit="${esc(k.id)}">✏️</button>
            <button title="להתחיל מחדש" data-reset="${esc(k.id)}">🔄</button>
            <button title="מחיקה" data-del="${esc(k.id)}">🗑️</button>
          </div>
        </div>`;
      }).join('')}</div>` : '<p class="muted">עוד אין ילדים. לחצו על "הוספה".</p>'}
    </section>

    ${form ? kidFormHtml(editing) : ''}

    <form class="card" id="allowance-form">
      <h2>💰 דמי כיס יומיים</h2>
      <p class="muted">הסכום נכנס כל יום לקופה של <strong>כל</strong> הילדים. גם בימים שלא נכנסים לאפליקציה הכסף מצטבר, וילד שמצטרף מקבל מהיום שהצטרף.</p>
      <div class="quick">${[0, 5, 10, 20, 50].map((v) => `<button type="button" data-allow="${v}" class="${v === store.getAllowance() ? 'selected' : ''}">${v ? num(`${v} ₪`) : 'בלי'}</button>`).join('')}</div>
      <div class="amount-wrap small"><input class="input" id="allowance" type="number" inputmode="decimal" min="0" max="1000" step="any" value="${store.getAllowance()}" dir="ltr"><span class="cur">₪ ליום</span></div>
      <p class="muted" style="font-size:14px">${store.getAllowance() > 0 ? `עכשיו: <strong>${fmtMoney(store.getAllowance())} ליום</strong> לכל ילד.` : 'עכשיו: אין דמי כיס.'}</p>
      <div class="error-msg" id="aerr"></div>
      <button class="btn small" type="submit" style="align-self:flex-start" id="save-allowance" disabled>שמירה</button>
    </form>

    <section class="card">
      <h2>🎁 תיבה יומית</h2>
      <p class="muted">כל ילד פותח תיבה אחת ביום ומקבל פרס לקופה (מ-10 ₪ בתיבת עץ ועד 500 ₪ ומניה במתנה בתיבת יהלום). כמו דמי כיס - נחשב כסף שהתקבל ולא רווח, כך שהמזל לא משנה את טבלת המובילים.</p>
      <label class="check"><input type="checkbox" id="chests-on" ${store.chestsEnabled() ? 'checked' : ''}> התיבה היומית פעילה</label>
    </section>

    <section class="card">
      <h2>🏷️ מחיר קנייה ומחיר מכירה</h2>
      <p class="muted">כמו בבורסה אמיתית: קונים קצת מעל מחיר השוק ומוכרים קצת מתחתיו. ההפרש (מרווח) מלמד שקנייה ומכירה תכופות עולות כסף. מרווחים מקובלים: מדדים ואג"ח 0.05%, מניות גדולות 0.1%, משאבים 0.2%, מניות בתל אביב 0.3%, קריפטו 0.5%.</p>
      <label class="check"><input type="checkbox" id="spreads-on" ${store.spreadsEnabled() ? 'checked' : ''}> מחיר קנייה ומכירה שונים (מרווח)</label>
    </section>

    <form class="card" id="fee-form">
      <h2>🧾 עמלת קנייה/מכירה</h2>
      <p class="muted">כמו בבנק או בבית השקעות: אחוז מכל עסקה, ולא פחות ממינימום בשקלים. כך עסקאות קטנות ותכופות יוצאות יקרות - והילדים לומדים לחשוב לפני שקונים ומוכרים.</p>
      <div class="field"><label>אחוז מהעסקה</label>
        <div class="quick">${[0, 0.0005, 0.001, 0.0025].map((v) => `<button type="button" data-fr="${v}" class="${v === store.getFees().rate ? 'selected' : ''}">${v ? num(`${nf(0, 2).format(v * 100)}%`) : 'בלי'}</button>`).join('')}</div></div>
      <div class="field"><label>עמלת מינימום</label>
        <div class="quick">${[0, 1, 2, 5].map((v) => `<button type="button" data-fm="${v}" class="${v === store.getFees().min ? 'selected' : ''}">${v ? num(`${v} ₪`) : 'בלי'}</button>`).join('')}</div></div>
      <p class="muted" style="font-size:14px" id="fee-example"></p>
      <div class="error-msg" id="ferr"></div>
      <button class="btn small" type="submit" style="align-self:flex-start" id="save-fee" disabled>שמירה</button>
    </form>

    <form class="card" id="bonus-form">
      <h2>🎓 בונוס על למידה</h2>
      <p class="muted">ילד שמסיים שיעור (עונה נכון בחידון) מקבל בונוס לקופה, ומי שמסיים את כל ${LESSONS.length} השיעורים מקבל בונוס גדול. כל בונוס ניתן פעם אחת בלבד.</p>
      <div class="field"><label for="bonus-lesson">על כל שיעור</label>
        <div class="quick">${[0, 20, 50, 100].map((v) => `<button type="button" data-bl="${v}" class="${v === store.getBonuses().lesson ? 'selected' : ''}">${v ? num(`${v} ₪`) : 'בלי'}</button>`).join('')}</div>
        <div class="amount-wrap small"><input class="input" id="bonus-lesson" type="number" inputmode="decimal" min="0" max="1000" step="any" value="${store.getBonuses().lesson}" dir="ltr"><span class="cur">₪</span></div></div>
      <div class="field"><label for="bonus-all">על סיום כל השיעורים</label>
        <div class="quick">${[0, 200, 500, 1000].map((v) => `<button type="button" data-ba="${v}" class="${v === store.getBonuses().all ? 'selected' : ''}">${v ? num(`${nf(0, 0).format(v)} ₪`) : 'בלי'}</button>`).join('')}</div>
        <div class="amount-wrap small"><input class="input" id="bonus-all" type="number" inputmode="decimal" min="0" max="10000" step="any" value="${store.getBonuses().all}" dir="ltr"><span class="cur">₪</span></div></div>
      <div class="error-msg" id="berr"></div>
      <button class="btn small" type="submit" style="align-self:flex-start" id="save-bonus" disabled>שמירה</button>
    </form>

    <section class="card">
      <h2>💾 גיבוי</h2>
      <p class="muted">הכל שמור רק בדפדפן הזה. אם מנקים את נתוני הדפדפן או עוברים מחשב - הנתונים נמחקים. כדאי להוריד גיבוי מדי פעם.</p>
      <div style="display:flex;gap:10px;flex-wrap:wrap">
        <button class="btn small" id="export">📥 הורדת גיבוי</button>
        <button class="btn ghost small" id="restore">📤 שחזור מגיבוי</button>
      </div>
      <input type="file" id="restore-file" accept=".json,application/json" hidden>
    </section>

    <section class="card">
      <h2>🔑 קוד הורים</h2>
      <button class="btn ghost small" id="change-pin" style="align-self:flex-start">שינוי קוד הורים</button>
    </section>

    <section class="card">
      <h2>📲 התקנה כאפליקציה</h2>
      ${installHtml()}
    </section>
  `, { nav: false });
  bindInstall();

  $app.querySelector('#lock').addEventListener('click', () => {
    ui.parentUnlocked = false;
    ui.parentForm = null;
    go(store.activeKid() ? '#/' : '#/family');
  });
  $app.querySelector('#add')?.addEventListener('click', () => { ui.parentForm = { mode: 'add' }; pageParent(); });
  $app.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => {
    ui.parentForm = { mode: 'edit', id: b.dataset.edit };
    pageParent();
  }));
  $app.querySelectorAll('[data-reset]').forEach((b) => b.addEventListener('click', async () => {
    const k = store.kidById(b.dataset.reset);
    if (await modal({ emoji: '🔄', title: `להתחיל מחדש עם ${esc(k.name)}?`, text: `כל ההשקעות והפעולות יימחקו, והקופה תחזור ל-${fmtMoney(k.startingCash)}. השיעורים שנלמדו יישמרו.`, confirm: 'להתחיל מחדש', cancel: 'ביטול', confirmClass: 'red' })) {
      store.resetKid(k.id);
      toast(`${k.name} מתחיל/ה מחדש`);
      pageParent();
    }
  }));
  $app.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => {
    const k = store.kidById(b.dataset.del);
    if (await modal({ emoji: '🗑️', title: `למחוק את ${esc(k.name)}?`, text: 'כל ההשקעות, הפעולות והתגים יימחקו. אי אפשר לבטל.', confirm: 'למחוק', cancel: 'ביטול', confirmClass: 'red' })) {
      store.removeKid(k.id);
      toast('נמחק');
      pageParent();
    }
  }));
  $app.querySelector('#export').addEventListener('click', () => {
    const blob = new Blob([store.exportBackup()], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `mashkiyon-backup-${dayKey(new Date())}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    toast('הגיבוי ירד למחשב ✔️');
  });
  $app.querySelector('#restore').addEventListener('click', async () => {
    if (await modal({ emoji: '📤', title: 'לשחזר מגיבוי?', text: 'כל מה שיש עכשיו בדפדפן יוחלף במה שבקובץ הגיבוי.', confirm: 'בחירת קובץ', cancel: 'ביטול' })) {
      $app.querySelector('#restore-file').click();
    }
  });
  bindRestore();
  $app.querySelector('#chests-on').addEventListener('change', (e) => {
    store.setChestsEnabled(e.target.checked);
    toast(e.target.checked ? 'התיבה היומית הופעלה 🎁' : 'התיבה היומית כובתה');
  });
  $app.querySelector('#spreads-on').addEventListener('change', (e) => {
    store.setSpreadsEnabled(e.target.checked);
    toast(e.target.checked ? 'מחירי קנייה ומכירה הופעלו 🏷️' : 'מחיר אחד לקנייה ולמכירה');
  });

  // עמלה
  const ff = $app.querySelector('#fee-form');
  let feeRate = store.getFees().rate;
  let feeMin = store.getFees().min;
  const syncFee = () => {
    ff.querySelectorAll('[data-fr]').forEach((x) => x.classList.toggle('selected', Number(x.dataset.fr) === feeRate));
    ff.querySelectorAll('[data-fm]').forEach((x) => x.classList.toggle('selected', Number(x.dataset.fm) === feeMin));
    const ex = (amt) => (feeRate || feeMin ? Math.min(amt, Math.max(feeMin, amt * feeRate)) : 0);
    ff.querySelector('#fee-example').innerHTML = feeRate || feeMin
      ? `לדוגמה: על קנייה ב-100 ₪ - עמלה של ${fmtMoney(ex(100))}; ב-1,000 ₪ - ${fmtMoney(ex(1000))}; ב-5,000 ₪ - ${fmtMoney(ex(5000))}.`
      : 'בלי עמלה.';
    const cur = store.getFees();
    ff.querySelector('#save-fee').disabled = feeRate === cur.rate && feeMin === cur.min;
  };
  ff.querySelectorAll('[data-fr]').forEach((b) => b.addEventListener('click', () => { feeRate = Number(b.dataset.fr); syncFee(); }));
  ff.querySelectorAll('[data-fm]').forEach((b) => b.addEventListener('click', () => { feeMin = Number(b.dataset.fm); syncFee(); }));
  syncFee();
  ff.addEventListener('submit', (e) => {
    e.preventDefault();
    try {
      store.setFees({ rate: feeRate, min: feeMin });
      toast('העמלה עודכנה ✔️');
      pageParent();
    } catch (ex) {
      ff.querySelector('#ferr').textContent = ex.message;
    }
  });

  // בונוס על למידה
  const bf = $app.querySelector('#bonus-form');
  const bl = bf.querySelector('#bonus-lesson');
  const ba = bf.querySelector('#bonus-all');
  const syncBonus = () => {
    bf.querySelectorAll('[data-bl]').forEach((x) => x.classList.toggle('selected', Number(x.dataset.bl) === Number(bl.value)));
    bf.querySelectorAll('[data-ba]').forEach((x) => x.classList.toggle('selected', Number(x.dataset.ba) === Number(ba.value)));
    const cur = store.getBonuses();
    bf.querySelector('#save-bonus').disabled = Number(bl.value) === cur.lesson && Number(ba.value) === cur.all;
  };
  bf.querySelectorAll('[data-bl]').forEach((b) => b.addEventListener('click', () => { bl.value = b.dataset.bl; syncBonus(); }));
  bf.querySelectorAll('[data-ba]').forEach((b) => b.addEventListener('click', () => { ba.value = b.dataset.ba; syncBonus(); }));
  [bl, ba].forEach((el) => el.addEventListener('input', syncBonus));
  bf.addEventListener('submit', (e) => {
    e.preventDefault();
    try {
      store.setBonuses({ lesson: bl.value, all: ba.value });
      toast('הבונוס על למידה עודכן ✔️');
      pageParent();
    } catch (ex) {
      bf.querySelector('#berr').textContent = ex.message;
    }
  });

  // דמי כיס - הגדרה כללית לכל הילדים
  const af = $app.querySelector('#allowance-form');
  const allowanceInput = af.querySelector('#allowance');
  const syncAllowance = () => {
    af.querySelectorAll('[data-allow]').forEach((x) => x.classList.toggle('selected', Number(x.dataset.allow) === Number(allowanceInput.value)));
    af.querySelector('#save-allowance').disabled = Number(allowanceInput.value) === store.getAllowance();
  };
  af.querySelectorAll('[data-allow]').forEach((b) => b.addEventListener('click', () => { allowanceInput.value = b.dataset.allow; syncAllowance(); }));
  allowanceInput.addEventListener('input', syncAllowance);
  af.addEventListener('submit', (e) => {
    e.preventDefault();
    try {
      store.setAllowance(allowanceInput.value);
      toast(store.getAllowance() > 0 ? `דמי כיס: ${nf(0, 2).format(store.getAllowance())} ₪ ליום לכל הילדים ✔️` : 'דמי הכיס בוטלו');
      pageParent();
    } catch (ex) {
      af.querySelector('#aerr').textContent = ex.message;
    }
  });
  $app.querySelector('#change-pin').addEventListener('click', async () => {
    const p1 = await modal({ emoji: '🔑', title: 'קוד הורים חדש', text: '4 עד 6 ספרות', confirm: 'המשך', cancel: 'ביטול', pin: true });
    if (p1 == null) return;
    const p2 = await modal({ emoji: '🔑', title: 'שוב, לאימות', confirm: 'שמירה', cancel: 'ביטול', pin: true });
    if (p2 == null) return;
    if (p1 !== p2) return toast('הקודים לא זהים');
    try {
      await store.setParentPin(p1);
      toast('קוד ההורים עודכן ✔️');
    } catch (ex) {
      toast(ex.message);
    }
  });
  if (form) bindKidForm(editing);
}

// ---------- התקנה (PWA) ----------
const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

function installHtml() {
  if (isStandalone()) return '<p>✅ משקיעון מותקן כאפליקציה במכשיר הזה.</p>';
  return `
    <p class="muted">אפשר להתקין את משקיעון כמו אפליקציה: אייקון במסך הבית או בשולחן העבודה, פתיחה בלי דפדפן, ועבודה גם בלי אינטרנט.</p>
    <button class="btn small" data-install style="align-self:flex-start" ${ui.installPrompt ? '' : 'hidden'}>📲 התקנה</button>
    ${isIOS()
      ? '<div class="notice warn"><span class="ico">📱</span><span>באייפון/אייפד: לוחצים על כפתור השיתוף <strong>⬆️</strong> ובוחרים <strong>"הוספה למסך הבית"</strong>. חשוב: בלי זה, Safari עלול למחוק את הנתונים אם לא נכנסים 7 ימים.</span></div>'
      : `<p class="muted" style="font-size:14px" ${ui.installPrompt ? 'hidden' : ''}>אם אין כפתור: בתפריט הדפדפן (⋮) בוחרים "התקנת אפליקציה" או "הוספה למסך הבית".</p>`}`;
}

function bindInstall() {
  $app.querySelectorAll('[data-install]').forEach((b) => b.addEventListener('click', async () => {
    if (!ui.installPrompt) return;
    ui.installPrompt.prompt();
    await ui.installPrompt.userChoice.catch(() => {});
    ui.installPrompt = null;
    b.hidden = true;
  }));
}

function kidFormHtml(kid) {
  const avatar = kid?.avatar || store.AVATARS.find((a) => !store.kids().some((k) => k.avatar === a)) || store.AVATARS[0];
  return `
    <form class="card" id="kid-form">
      <h2>${kid ? `✏️ עריכה: ${esc(kid.name)}` : '➕ ילד/ה חדש/ה'}</h2>
      <div class="field"><label>דמות</label>
        <div class="avatars">${store.AVATARS.map((a) => `<button type="button" data-av="${a}" class="${a === avatar ? 'active' : ''}">${a}</button>`).join('')}</div>
        <input type="hidden" id="avatar" value="${avatar}"></div>
      <div class="field"><label for="name">שם או כינוי</label>
        <input class="input" id="name" maxlength="16" value="${esc(kid?.name || '')}" placeholder="למשל: נועה" required></div>
      ${kid ? '' : `
      <div class="field"><label>סכום התחלתי</label>
        <div class="quick" id="cash-options">${store.STARTING_OPTIONS.map((v) => `<button type="button" data-cash="${v}" class="${v === store.DEFAULT_STARTING_CASH ? 'selected' : ''}">${num(nf(0, 0).format(v) + ' ₪')}</button>`).join('')}</div>
        <input type="hidden" id="cash" value="${store.DEFAULT_STARTING_CASH}"></div>`}
      <div class="field"><label for="kpin">קוד אישי לילד/ה <span class="muted">(לא חובה)</span></label>
        <input class="input pin" id="kpin" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="6" placeholder="••••" autocomplete="new-password">
        <span class="hint">${kid?.pin ? 'יש כבר קוד. השאירו ריק כדי לא לשנות אותו.' : 'כדי שאחים לא ייכנסו אחד לחשבון של השני.'}</span>
        ${kid?.pin ? '<label class="check"><input type="checkbox" id="nopin"> להסיר את הקוד</label>' : ''}</div>
      <div class="error-msg" id="kerr"></div>
      <div style="display:flex;gap:10px">
        <button class="btn" type="submit" style="flex:1">${kid ? 'שמירה' : 'הוספה'}</button>
        <button class="btn ghost" type="button" id="cancel-form">ביטול</button>
      </div>
    </form>`;
}

function bindKidForm(kid) {
  const f = $app.querySelector('#kid-form');
  f.querySelectorAll('[data-av]').forEach((b) => b.addEventListener('click', () => {
    f.querySelector('#avatar').value = b.dataset.av;
    f.querySelectorAll('[data-av]').forEach((x) => x.classList.toggle('active', x === b));
  }));
  f.querySelectorAll('[data-cash]').forEach((b) => b.addEventListener('click', () => {
    f.querySelector('#cash').value = b.dataset.cash;
    f.querySelectorAll('[data-cash]').forEach((x) => x.classList.toggle('selected', x === b));
  }));
  f.querySelector('#cancel-form').addEventListener('click', () => { ui.parentForm = null; pageParent(); });
  f.querySelector('#name').focus();
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const data = {
      name: f.querySelector('#name').value,
      avatar: f.querySelector('#avatar').value,
      pin: f.querySelector('#kpin').value,
    };
    try {
      if (kid) {
        await store.updateKid(kid.id, { ...data, removePin: f.querySelector('#nopin')?.checked });
        toast('נשמר ✔️');
      } else {
        await store.addKid({ ...data, startingCash: f.querySelector('#cash').value });
        toast(`${data.name.trim()} נוסף/ה למשחק! 🎉`);
      }
      ui.parentForm = null;
      pageParent();
    } catch (ex) {
      f.querySelector('#kerr').textContent = ex.message;
    }
  });
}

// ================= הבית שלי =================
const TIPS = [
  'לא שמים את כל הביצים בסל אחד - כדאי לפזר את הכסף בין כמה חברות.',
  'לא יודעים במה לבחור? מדד כמו S&P 500 הוא דרך פשוטה להשקיע בהרבה חברות ביחד.',
  'אג"ח של מדינה (להלוות לה כסף) היא השקעה רגועה: גדלה לאט, אבל כמעט לא נופלת.',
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
  if (p.profitPct > 0) return '🎉 יפה מאוד - אתם ברווח!';
  if (p.profitPct > -5) return '😌 ירידה קטנה - זה חלק מהמשחק. סבלנות!';
  return '🐢 ירידות קורות גם למשקיעים הכי טובים. מה אפשר ללמוד מזה?';
}

// דירוג לפי אחוז הרווח. אחוז זהה (כפי שמוצג - עד 2 ספרות אחרי הנקודה) = תיקו באותו מקום,
// והמקום הבא מדלג (1, 1, 3)
function rankings() {
  const key = (pct) => Math.round(pct * 100);
  const rows = store.kids()
    .map((k) => ({ kid: k, p: portfolioOf(k, prices) }))
    .sort((a, b) => key(b.p.profitPct) - key(a.p.profitPct) || a.kid.name.localeCompare(b.kid.name, 'he'));
  rows.forEach((r, i) => {
    const prevRow = rows[i - 1];
    r.rank = prevRow && key(prevRow.p.profitPct) === key(r.p.profitPct) ? prevRow.rank : i + 1;
  });
  rows.forEach((r) => { r.tied = rows.filter((x) => x.rank === r.rank).length > 1; });
  return rows;
}

async function pageHome() {
  const kid = store.activeKid();
  const p = portfolioOf(kid, prices);
  const badges = computeBadges(kid, p);
  const ranks = rankings();
  const mine = ranks.find((r) => r.kid.id === kid.id);
  const myRank = mine.tied ? `${mine.rank} 🤝` : mine.rank;
  const tip = TIPS[Math.floor(Date.now() / 864e5) % TIPS.length];
  const earned = badges.filter((b) => b.earned).length;
  const points = valueHistory(kid, prices);
  // (הכסף של "מניה במתנה" נכנס ומיד קונה - מציגים רק את המתנה עצמה)
  const recent = [...kid.transactions].filter((t) => t.kind !== 'chestGift').sort((x, y) => y.ts - x.ts).slice(0, 8);

  render('home', `
    <section class="hero">
      <div class="label">${esc(kid.avatar)} השווי של התיק של ${esc(kid.name)}</div>
      <div class="big">${fmtMoney(p.total)}</div>
      <div class="pill">${arrow(p.profit)} ${fmtMoney(p.profit, { sign: true })} (${fmtPct(p.profitPct)}) ${p.deposits ? 'רווח מההשקעות' : 'מאז שהתחלתם'}</div>
      ${p.deposits ? `<div class="hero-sub">מתוך ${fmtMoney(p.received)} שקיבלתם (${fmtMoney(p.startingCash)} בהתחלה + ${fmtMoney(p.deposits)} דמי כיס ובונוסים)</div>` : ''}
      <div class="mood">${moodFor(p, p.holdings.length > 0)}</div>
    </section>
    ${store.getAllowance() > 0 ? `<div class="notice allowance"><span class="ico">💰</span><span>בכל יום נכנסים לקופה <strong>${fmtMoney(store.getAllowance())}</strong> דמי כיס. לחסוך במזומן או להשקיע? אתם מחליטים!</span></div>` : ''}

    ${chestCardHtml(kid)}

    <div class="stats">
      <div class="stat"><div class="ico">💵</div><div class="v">${fmtMoney(p.cash)}</div><div class="l">מזומן</div></div>
      <div class="stat"><div class="ico">📊</div><div class="v">${fmtMoney(p.investedValue)}</div><div class="l">מושקע</div></div>
      <a class="stat" href="#/leaders"><div class="ico">🏆</div><div class="v">${num('#' + myRank)}</div><div class="l">מתוך ${ranks.length}</div></a>
    </div>

    <section class="card">
      <div class="card-head"><h2>📈 איך התיק שלי התקדם</h2></div>
      ${lineChart(points, { height: 200 })}
      ${Date.now() - kid.createdAt < 3 * 864e5 ? '<p class="muted" style="font-size:14px">הגרף יגדל מיום ליום. תחזרו לבדוק!</p>' : ''}
    </section>

    <section class="card">
      <div class="card-head"><h2>🎒 מה יש לי</h2><a class="link" href="#/market">+ לקנות עוד</a></div>
      ${p.holdings.length ? `<div class="list">${p.holdings.map((h) => {
        const a = ASSET_MAP[h.symbol];
        return `<a class="row" href="#/asset/${encodeURIComponent(h.symbol)}">
          ${bubble(a)}
          <div class="grow"><div class="title">${esc(a.name)}</div><div class="sub">${num(fmtQty(h.quantity))} ${unitWord(a)} · עלות: ${fmtMoney(h.cost)}</div></div>
          <div class="end"><div class="title">${fmtMoney(h.value)}</div><span class="chg ${dir(h.profit)}">${fmtMoney(h.profit, { sign: true })}</span></div>
        </a>`;
      }).join('')}</div>` : `
        <div class="empty"><div class="big-emoji">🛍️</div><p>עוד לא קניתם כלום.<br>בואו לבחור את ההשקעה הראשונה שלכם!</p><a class="btn" href="#/market">לשוק</a></div>`}
      ${p.realizedProfit ? `<p class="muted" style="font-size:14px">💰 רווח/הפסד ממכירות: <strong class="${dir(p.realizedProfit)}">${fmtMoney(p.realizedProfit, { sign: true })}</strong></p>` : ''}
      ${p.feesPaid ? `<p class="muted" style="font-size:14px">🧾 עמלות ששילמתם עד עכשיו: <strong>${fmtMoney(p.feesPaid)}</strong> - עוד סיבה לא לקנות ולמכור כל הזמן</p>` : ''}
    </section>

    <section class="card">
      <div class="card-head"><h2>🏅 התגים שלי</h2><span class="muted">${earned}/${badges.length}</span></div>
      <div class="badges">${badges.map((b) => `
        <div class="badge ${b.earned ? 'earned' : 'locked'}" title="${esc(b.desc)}">
          <div class="e">${b.emoji}</div><div class="n">${esc(b.name)}</div><div class="d">${esc(b.desc)}</div>
        </div>`).join('')}</div>
    </section>

    <section class="card tip-card">
      <h2>💡 הטיפ של היום</h2>
      <p>${tip}</p>
      <a class="link" href="#/learn">עוד שיעורים קצרים ←</a>
    </section>

    ${recent.length ? `
    <section class="card">
      <h2>🧾 מה עשיתי לאחרונה</h2>
      <div class="list">${recent.map((t) => {
        if (t.side === 'deposit') {
          const [ico, title] = {
            lesson: ['🎓', `בונוס על שיעור${t.label ? `: ${esc(t.label)}` : ''}`],
            allLessons: ['🏆', 'בונוס: סיימתי את כל השיעורים!'],
            chest: ['🎁', `תיבה יומית: ${esc(t.label || '')}`],
          }[t.kind] || ['💰', 'קיבלתי דמי כיס'];
          return `<div class="row">
            <div class="bubble" style="background:var(--yellow-soft)">${ico}</div>
            <div class="grow"><div class="title">${title}</div><div class="sub">${fmtWhen(t.ts)}</div></div>
            <div class="end"><span class="chg up">${fmtMoney(t.total, { sign: true })}</span></div>
          </div>`;
        }
        const a = ASSET_MAP[t.symbol];
        if (!a) return '';
        return `<div class="row">
          <div class="bubble" style="background:${t.side === 'buy' ? 'var(--green-soft)' : 'var(--red-soft)'}">${t.side === 'buy' ? '🛒' : '💸'}</div>
          <div class="grow"><div class="title">${esc(actionText(t, a))}</div><div class="sub">${num(fmtQty(t.quantity))} ${unitWord(a)} · ${fmtWhen(t.ts)}</div></div>
          <div class="end"><div class="title">${fmtMoney(t.total)}</div>${t.profit != null ? `<span class="chg ${dir(t.profit)}">${fmtMoney(t.profit, { sign: true })}</span>` : ''}</div>
        </div>`;
      }).join('')}</div>
    </section>` : ''}

    ${updateNote()}
  `);

  if (!kid.welcomed) {
    store.markWelcomed(kid.id);
    confetti();
    const toMarket = await modal({
      emoji: '🎁',
      title: `ברוכים הבאים, ${esc(kid.name)}!`,
      text: `קיבלתם ${fmtMoney(kid.startingCash)} וירטואליים להשקעה. היכנסו לשוק, בחרו חברות שאתם אוהבים, ותראו איך הכסף שלכם גדל (או קטן 😅).`,
      confirm: 'יאללה לשוק! 🛍️',
    });
    if (toMarket) go('#/market');
    return;
  }

  // דמי כיס שנכנסו מאז הפעם הקודמת
  const pending = kid.pendingAllowance;
  if (pending?.total > 0) {
    store.clearAllowanceNotice(kid.id);
    confetti(['💰', '🪙', '💵', '🎉']);
    await modal({
      emoji: '💰',
      title: `קיבלתם ${fmtMoney(pending.total)} דמי כיס!`,
      text: pending.days > 1
        ? `דמי כיס של ${pending.days} ימים נכנסו לקופה. מה תעשו איתם - תחסכו או תשקיעו?`
        : 'הכסף נכנס לקופה. מה תעשו איתו - תחסכו או תשקיעו?',
      confirm: 'יופי! 🎉',
    });
  }

  // בונוס על שיעורים שהושלמו לפני שהיה בונוס (פעם אחת)
  const bonus = kid.pendingBonus;
  if (bonus?.total > 0) {
    store.clearBonusNotice(kid.id);
    confetti(['🎓', '💰', '🎉', '⭐']);
    await modal({
      emoji: '🎓',
      title: `קיבלתם ${fmtMoney(bonus.total)} בונוס על למידה!`,
      text: `על ${bonus.lessons} שיעורים שכבר סיימתם${bonus.all ? ', ועוד בונוס על סיום כל השיעורים' : ''}. מעכשיו - על כל שיעור חדש שתסיימו יש בונוס!`,
      confirm: 'יופי! 🎉',
    });
  }
}

// ================= תיבה יומית =================
const TIER_LOOK = [
  { c1: '#b7743b', c2: '#6f3d14', c3: '#f5c26b', glow: '#f0a95b' },
  { c1: '#e2e8f0', c2: '#7b8aa0', c3: '#ffffff', glow: '#bcd3f5' },
  { c1: '#fcd34d', c2: '#b45309', c3: '#fff7d1', glow: '#ffd23f' },
  { c1: 'linear-gradient(135deg,#67e8f9,#a78bfa 55%,#f0abfc)', c2: '#4c1d95', c3: '#e0f2fe', glow: '#b794ff' },
];
const tierStyle = (i) => Object.entries(TIER_LOOK[i]).map(([k, v]) => `--${k}:${v}`).join(';');
const chestSvg = () => `
  <div class="lid"><span class="band b1"></span><span class="band b2"></span></div>
  <div class="body"><span class="band b1"></span><span class="band b2"></span></div>
  <div class="lock"></div>
  <div class="shine"></div>`;

// כמה זמן עד שהתיבה הבאה תהיה מוכנה (חצות בישראל)
function untilTomorrow() {
  const [h, m] = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: 'numeric', minute: 'numeric', hourCycle: 'h23' })
    .format(new Date()).split(':').map(Number);
  const left = 24 * 60 - (h * 60 + m);
  const hh = Math.floor(left / 60);
  const mm = left % 60;
  return hh ? `${hh} שעות ו-${mm} דקות` : `${mm} דקות`;
}

// צלילים קטנים בלי קבצים (Web Audio). אפשר להשתיק
let audioCtx;
function beep(freq, { dur = 0.12, type = 'triangle', vol = 0.12, delay = 0 } = {}) {
  if (prefs.get('mute') === '1') return;
  try {
    audioCtx ||= new (window.AudioContext || window.webkitAudioContext)();
    const t0 = audioCtx.currentTime + delay;
    const o = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t0);
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    o.connect(g).connect(audioCtx.destination);
    o.start(t0);
    o.stop(t0 + dur);
  } catch { /* אין צליל - לא נורא */ }
}
const chime = (notes, gap = 0.09) => notes.forEach((f, i) => beep(f, { delay: i * gap, dur: 0.18 }));

function chestCardHtml(kid) {
  if (!store.chestsEnabled()) return '';
  const streak = store.currentStreak(kid);
  const streakTxt = streak ? `<span class="streak">🔥 רצף: ${streak} ${streak === 1 ? 'יום' : 'ימים'}</span>` : '';
  if (store.chestAvailable(kid)) {
    return `
      <a class="chest-card ready" href="#/chest">
        <div class="mini-chest" style="${tierStyle(0)}">${chestSvg()}</div>
        <div class="grow"><h2>🎁 התיבה היומית מחכה לכם!</h2><p>לחצו כדי לפתוח - אולי היא תשתדרג? ${streakTxt}</p></div>
        <span class="btn small">לפתוח!</span>
      </a>`;
  }
  const r = kid.lastChestResult;
  const got = r ? `קיבלתם היום ${CHEST_TIERS_UI(r.tier)}: ${fmtMoney(r.cash)}${r.gift ? ` + ${esc(ASSET_MAP[r.gift.symbol]?.name || '')} במתנה` : ''}.` : '';
  return `
    <div class="chest-card">
      <div class="mini-chest opened" style="${tierStyle(r?.tier || 0)}">${chestSvg()}</div>
      <div class="grow"><h2>🎁 התיבה הבאה בעוד ${untilTomorrow()}</h2><p>${got} ${streakTxt}</p></div>
    </div>`;
}
const CHEST_TIERS_UI = (i) => store.CHEST_TIERS[i].name;

// טוען את התיבה התלת-מימדית (רק אם הדפדפן תומך ב-WebGL). מחזיר null אם לא הצליח
let activeChestView = null;
async function load3DChest(container, tier) {
  try {
    const test = document.createElement('canvas');
    if (!(test.getContext('webgl2') || test.getContext('webgl'))) return null;
    const { createChest3D } = await import('./chest3d.js');
    return await createChest3D(container, tier);
  } catch (err) {
    console.warn('3D chest unavailable', err);
    return null;
  }
}

function pageChest() {
  const kid = store.activeKid();
  let r = kid.lastChestResult;
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
  const pendingAnim = r && r.day === today && !r.seen;
  if (!pendingAnim && !store.chestAvailable(kid)) {
    render('home', `
      <a class="back" href="#/">→ חזרה</a>
      <section class="card empty">
        <div class="big-emoji">🎁</div>
        <h2>${store.chestsEnabled() ? 'כבר פתחתם את התיבה של היום' : 'התיבה היומית כבויה'}</h2>
        <p class="muted">${store.chestsEnabled() ? `התיבה הבאה תחכה לכם בעוד ${untilTomorrow()}. אל תשברו את הרצף! 🔥` : 'ההורה יכול להפעיל אותה באזור ההורים.'}</p>
        <a class="btn" href="#/">לבית שלי</a>
      </section>`);
    return;
  }

  // תיבה שכבר נפתחה (נבחרה) אבל האנימציה לא הסתיימה - ממשיכים איתה; אחרת תיבה חדשה בלחיצה הראשונה
  if (!pendingAnim) r = null;
  const muted = prefs.get('mute') === '1';
  render('home', `
    <div class="chest-top"><a class="back" href="#/">→ חזרה</a><button class="link" id="mute">${muted ? '🔇 בלי צליל' : '🔊 עם צליל'}</button></div>
    <div class="chest-stage" id="stage" style="${tierStyle(r ? r.steps[0] : 0)}">
      <div class="rays"></div>
      <div class="flash" id="flash"></div>
      <div class="tier-label" id="tier-label"><span class="tname">${store.CHEST_TIERS[r ? r.steps[0] : 0].name}</span></div>
      <div class="upgrade-pop" id="upgrade-pop"></div>
      <div class="chest3d-wrap" id="chest" role="button" tabindex="0" aria-label="לפתוח את התיבה"><div class="chest fallback">${chestSvg()}</div></div>
      <div class="taps" id="taps">${'<span></span>'.repeat(4)}</div>
      <p class="chest-hint" id="hint">לחצו על התיבה! 👆</p>
      <div id="reward"></div>
    </div>
    <p class="update-note">בכל לחיצה יש סיכוי שהתיבה תשתדרג: עץ ← כסף ← זהב ← יהלום. רצף ימים מגדיל את הסיכוי!</p>
  `);

  const stage = $app.querySelector('#stage');
  const chest = $app.querySelector('#chest');
  const label = $app.querySelector('#tier-label');
  const hint = $app.querySelector('#hint');
  const pop = $app.querySelector('#upgrade-pop');
  const flash = $app.querySelector('#flash');
  const dots = [...$app.querySelectorAll('#taps span')];
  const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
  let taps = 0;
  let shown = r ? r.steps[0] : 0;
  let busy = false;
  let done = false;

  $app.querySelector('#mute').addEventListener('click', (e) => {
    const m = prefs.get('mute') === '1';
    prefs.set('mute', m ? '0' : '1');
    e.target.textContent = m ? '🔊 עם צליל' : '🔇 בלי צליל';
  });

  // התיבה: בתלת-מימד אם אפשר; אחרת התיבה השטוחה (CSS). לשתיהן אותן פעולות
  const fb = chest.querySelector('.fallback');
  let view = {
    setTier() {},
    shake() { fb.classList.remove('shake'); void fb.offsetWidth; fb.classList.add('shake'); },
    upgrade() {},
    open() { fb.classList.add('open'); },
  };
  load3DChest(chest, shown).then((v) => {
    if (!v || !chest.isConnected) { v?.dispose(); return; }
    fb.remove();
    view = v;
    activeChestView = v;
  });

  const setTier = (i) => {
    shown = i;
    stage.setAttribute('style', tierStyle(i));
    label.innerHTML = `<span class="tname">${store.CHEST_TIERS[i].name}</span>`;
    stage.dataset.tier = i;
    view.setTier(i);
  };
  chest.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); chest.click(); } });

  // לחיצות שמגיעות בזמן אנימציה לא הולכות לאיבוד - הן נכנסות לתור
  let queued = 0;
  chest.addEventListener('click', () => {
    if (done) return;
    if (busy) { queued = Math.min(queued + 1, 4 - taps); return; }
    tap();
  });
  const drainQueue = () => { if (queued > 0 && !done) { queued--; tap(); } };

  async function tap() {
    if (busy || done) return;
    busy = true;
    try {
      // הלחיצה הראשונה "תופסת" את התיבה - התוצאה נקבעת ונשמרת עכשיו
      if (!r) {
        r = store.claimDailyChest(kid.id, prices);
        setTier(r.steps[0]);
      }
    } catch (ex) {
      toast(ex.message);
      busy = false;
      return;
    }
    taps++;
    dots.forEach((d, i) => d.classList.toggle('used', i < taps));

    if (taps <= 3) {
      const next = r.steps[taps];
      view.shake();
      beep(260 + shown * 110 + taps * 70, { dur: 0.1 });
      await sleep(380);
      if (next > shown) {
        flash.classList.remove('go');
        void flash.offsetWidth;
        flash.classList.add('go');
        setTier(next);
        view.upgrade(next);
        // שם התיבה עצמו "קופץ" ומתחלף: ⬆️ תיבת זהב!
        label.innerHTML = `<span class="arrow">⬆️</span> <span class="tname">${store.CHEST_TIERS[next].name}!</span>`;
        label.classList.remove('bump');
        void label.offsetWidth;
        label.classList.add('bump');
        void pop;
        chime([523, 659, 784, 1047].map((f) => f * (1 + next * 0.12)));
        confetti(next >= 3 ? ['💎', '✨', '💜', '⭐'] : next === 2 ? ['⭐', '✨', '🟡'] : ['✨', '⚪']);
        await sleep(700);
      }
      hint.textContent = taps === 3 ? 'לחיצה אחרונה - פותחים! 🎉' : `עוד ${3 - taps} ${3 - taps === 1 ? 'לחיצה' : 'לחיצות'} לשדרוג... 👆`;
      busy = false;
      drainQueue();
      return;
    }

    // פתיחה!
    done = true;
    view.open();
    stage.classList.add('opened');
    chime([392, 523, 659, 784, 1047, 1319], 0.08);
    confetti(['💰', '🪙', '🎉', '⭐', r.tier >= 3 ? '💎' : '✨']);
    hint.textContent = '';
    store.markChestSeen(kid.id);
    const gift = r.gift ? ASSET_MAP[r.gift.symbol] : null;
    await sleep(activeChestView ? 1400 : 450); // נותנים לראות את המכסה נפתח והמטבעות עפים
    $app.querySelector('#reward').innerHTML = `
      <div class="reward-card">
        <div class="reward-title">${store.CHEST_TIERS[r.tier].name}!</div>
        <div class="reward-cash">+${fmtMoney(r.cash)}</div>
        <div class="muted">נכנסו לקופה</div>
        ${gift ? `<div class="reward-gift">${bubble(gift)}<div><strong>מניה במתנה!</strong><br>${esc(gift.name)} בשווי ${fmtMoney(r.gift.value)}</div></div>` : ''}
        ${r.streak > 1 ? `<div class="streak big">🔥 רצף של ${r.streak} ימים!</div>` : '<div class="muted" style="font-size:14px">תחזרו מחר כדי להתחיל רצף 🔥</div>'}
        <div class="reward-actions">
          ${gift ? `<a class="btn ghost small" href="#/asset/${encodeURIComponent(gift.symbol)}">לדף של ${esc(gift.name)} ←</a>` : ''}
          <a class="btn small" href="#/">יופי! 🎉</a>
        </div>
      </div>`;
    $app.querySelector('.reward-card')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    const cashEl = document.querySelector('.top-cash');
    if (cashEl) cashEl.innerHTML = `💵 ${fmtMoney(store.activeKid().cash)}`;
  }
}

// ================= השוק =================
function pageMarket() {
  const kid = store.activeKid();
  const owned = new Set(Object.keys(kid.holdings));
  const f = ui.marketFilter;
  const items = ASSETS.map(marketItem);

  render('market', `
    <div class="page-head"><h1>🛍️ השוק</h1><p class="muted">בחרו חברה או מטבע כדי לראות את המחיר ולקנות. אפשר לקנות גם חלק ממניה!</p></div>
    <div class="search"><input class="input" id="q" placeholder="חיפוש חברה או מוצר: במבה, מיינקראפט, ברבי..." value="${esc(f.q)}"></div>
    <div class="chips">
      <button class="chip ${f.cat === 'all' ? 'active' : ''}" data-cat="all">✨ הכל</button>
      ${Object.entries(CATEGORIES).map(([k, c]) => `<button class="chip ${f.cat === k ? 'active' : ''}" data-cat="${k}">${c.emoji} ${c.name}</button>`).join('')}
    </div>
    <div id="grid"></div>
    ${updateNote()}
  `);

  const card = (a, q) => {
    const matched = q ? a.products.filter((p) => p.toLowerCase().includes(q)) : [];
    const shown = [...matched, ...a.products.filter((p) => !matched.includes(p))].slice(0, 4);
    return `
      <a class="asset-card" href="#/asset/${encodeURIComponent(a.symbol)}">
        ${owned.has(a.symbol) ? '<span class="owned-tag">✓ יש לי</span>' : ''}
        <div class="top">
          ${bubble(a)}
          <div class="grow"><div class="name">${esc(a.name)}</div><div class="cat">${CATEGORIES[a.category].name}</div></div>
          <div class="price-col"><div class="price">${fmtPrice(a.price)}</div>${chg(a.changePct)}</div>
        </div>
        <p class="tagline">${esc(a.tagline)}</p>
        <div class="products-label">${productsLabel(a)}:</div>
        <div class="product-chips">${shown.map((p) => `<span class="product-chip ${matched.includes(p) ? 'hit' : ''}">${esc(p)}</span>`).join('')}${a.products.length > shown.length ? `<span class="product-chip more">${num(`+${a.products.length - shown.length}`)}</span>` : ''}</div>
        ${sparkline(a.spark)}
      </a>`;
  };
  // הסבר קצר בראש הקטגוריות "מדדים" ו"להשקיע במדינה"
  const explainer = (key) => {
    const c = CATEGORIES[key];
    return c.explain ? `<div class="notice info explainer"><span class="ico">${c.emoji}</span><span><strong>${c.name}:</strong> ${c.explain} ${c.lesson ? `<a class="link" href="#/lesson/${c.lesson}">לשיעור הקצר ←</a>` : ''}</span></div>` : '';
  };
  const inCat = (a, key) => (key === 'israel' ? a.il : a.category === key);

  const drawGrid = () => {
    const q = f.q.trim().toLowerCase();
    const el = $app.querySelector('#grid');
    // בלי חיפוש ובלי סינון: מציגים לפי קטגוריות, כל אחת בכותרת משלה
    if (f.cat === 'all' && !q) {
      el.innerHTML = Object.entries(CATEGORIES).map(([k, c]) => `
        <section class="market-section">
          <h2 class="section-title">${c.emoji} ${c.name}</h2>
          ${explainer(k)}
          <div class="grid">${items.filter((a) => a.category === k).map((a) => card(a)).join('')}</div>
        </section>`).join('');
      return;
    }
    // החיפוש מוצא חברה גם לפי מוצר: "במבה" -> נסטלה, "מיינקראפט" -> מיקרוסופט
    const list = items.filter((a) => (f.cat === 'all' || inCat(a, f.cat))
      && (!q || [a.name, a.symbol, a.tagline, a.about, ...a.products].some((t) => t.toLowerCase().includes(q))));
    el.innerHTML = (f.cat !== 'all' ? explainer(f.cat) : '')
      + `<div class="grid">${list.length ? list.map((a) => card(a, q)).join('') : '<div class="empty muted" style="grid-column:1/-1">לא מצאנו כלום 🤷 נסו מילה אחרת</div>'}</div>`;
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
const RANGES = [
  [7, 'שבוע', 'בשבוע האחרון'], [30, 'חודש', 'בחודש האחרון'], [90, '3 חודשים', 'ב-3 החודשים האחרונים'],
  [180, 'חצי שנה', 'בחצי השנה האחרונה'], [365, 'שנה', 'בשנה האחרונה'], [1826, '5 שנים', 'ב-5 השנים האחרונות'],
];

// היסטוריה של 5 שנים (מחיר שבועי) - נטענת רק כשבוחרים "שנה" או "5 שנים"
let longHistory = null;
let longHistoryLoading = null;
function loadLongHistory() {
  if (longHistory) return Promise.resolve(longHistory);
  longHistoryLoading ||= fetch('data/history-5y.json', { cache: 'no-cache' })
    .then((res) => (res.ok ? res.json() : null))
    .then((d) => { longHistory = d; return d; })
    .catch(() => null)
    .finally(() => { longHistoryLoading = null; });
  return longHistoryLoading;
}

// מחברים: שבועי לתקופה הישנה + יומי לחצי השנה האחרונה
function fullHistory(a, long) {
  const daily = a.history || [];
  const weekly = (long?.assets?.[a.symbol] || []).map(([day, p]) => [day * 864e5, p]);
  const firstDaily = daily[0]?.[0] ?? Infinity;
  return weekly.filter(([t]) => t < firstDaily).concat(daily);
}

function pageAsset(symbol) {
  const base = ASSET_MAP[symbol];
  if (!base) { location.hash = '#/market'; return; }
  const a = marketItem(base);
  // בלי ילד מחובר (למשל מלוח המשפחה) - הדף פתוח לצפייה בלבד
  const kid = store.activeKid();
  const p = kid ? portfolioOf(kid, prices) : null;
  const h = p?.holdings.find((x) => x.symbol === symbol) || null;
  const unit = unitWord(a);
  let range = Number(prefs.get('range')) || 30;
  let side = 'buy';
  // מחיר קנייה ומחיר מכירה (מרווח, כמו בבורסה)
  const q = a.price ? quoteOf(a, a.price, store.spreadsEnabled()) : null;
  const sellValue = h && q ? h.quantity * q.sell : 0; // השווי במחיר המכירה (לפני עמלה)
  const sellNet = sellValue - store.feeFor(sellValue); // מה באמת נכנס לקופה אם מוכרים הכל
  const pctTxt = (s) => `${nf(0, 2).format(s * 100)}%`;
  // עמלה (כמו בבנק): אחוז מהעסקה, עם מינימום
  const fees = store.getFees();
  const feeTxt = fees.rate || fees.min
    ? [fees.rate ? num(pctTxt(fees.rate)) : '', fees.min ? `${fees.rate ? 'מינימום ' : ''}${num(nf(0, 2).format(fees.min) + ' ₪')}` : ''].filter(Boolean).join(', ')
    : '';

  render('market', `
    ${kid ? '<a class="back" href="#/market">→ חזרה לשוק</a>' : '<a class="back" href="#/family">→ חזרה ללוח המשפחה</a>'}
    <div class="asset-head">
      ${bubble(a)}
      <div><h1>${esc(a.name)}</h1><span class="tag">${CATEGORIES[a.category].emoji} ${CATEGORIES[a.category].name}</span></div>
    </div>
    <div>
      <div class="price-big">${fmtPrice(a.price)}</div>
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:6px">
        ${chg(a.changePct)} <span class="muted" style="font-size:14px">שינוי יומי · מחיר שוק ${unitOf(a).per}${nativeText(a)}</span>
      </div>
      ${q && q.spread ? `
      <div class="bid-ask">
        <div class="ba buy"><span class="l">🛒 מחיר קנייה</span><span class="v">${fmtPrice(q.buy)}</span></div>
        <div class="ba sell"><span class="l">💸 מחיר מכירה</span><span class="v">${fmtPrice(q.sell)}</span></div>
        <button class="ba-info" id="ba-info" aria-label="למה יש שני מחירים?">?</button>
      </div>` : ''}
      ${feeTxt ? `<p class="fee-line">🧾 עמלה על כל קנייה או מכירה: <strong>${feeTxt}</strong></p>` : ''}
    </div>

    <section class="card">
      <div class="range-tabs">${RANGES.map(([d, l]) => `<button data-range="${d}">${l}</button>`).join('')}</div>
      <div id="chart-area"></div>
      <p class="range-summary" id="range-summary"></p>
    </section>

    <section class="card">
      <h2>${{ crypto: '🪙 על המטבע', index: '📊 על המדד', bonds: '🏛️ על ההשקעה', commodities: '⛏️ על המשאב' }[a.category] || '🏢 על החברה'}</h2>
      <p class="tagline-big">${esc(a.tagline)}</p>
      <p>${esc(a.about)}</p>
    </section>

    <section class="card">
      <h2>${{ crypto: '🧩', index: '📦', bonds: '🏗️', commodities: '🧰' }[a.category] || '🛍️'} ${productsLabel(a)}</h2>
      <div class="product-chips big">${a.products.map((x) => `<span class="product-chip">${esc(x)}</span>`).join('')}${a.symbol === '^GSPC' ? `<span class="product-chip more">${num('+494')} חברות נוספות</span>` : ''}</div>
      <div class="notice hook"><span class="ico">💡</span><span><strong>הידעתם?</strong> ${esc(a.hook)}</span></div>
      ${a.category === 'crypto' ? '<div class="notice warn"><span class="ico">⚠️</span><span>קריפטו הוא השקעה מאוד תנודתית - המחיר יכול לעלות או לרדת הרבה ביום אחד.</span></div>' : ''}
      ${a.category === 'index' ? '<div class="notice info"><span class="ico">🧺</span><span>מדד אי אפשר לקנות ישירות. בעולם האמיתי קונים "קרן סל" שעוקבת אחרי המדד - וזה מה שאנחנו מדמים כאן. <a class="link" href="#/lesson/index">מה זה מדד? ←</a></span></div>' : ''}
      ${a.category === 'bonds' ? '<div class="notice info"><span class="ico">🛡️</span><span>אג"ח של מדינה יציבה היא מההשקעות הבטוחות ביותר - אבל גם מרוויחים ממנה פחות ממניות. <a class="link" href="#/lesson/bonds">איך זה עובד? ←</a></span></div>' : ''}
      ${a.category === 'commodities' ? '<div class="notice info"><span class="ico">📦</span><span>מה קונים בעצם? בעולם האמיתי לא שומרים חביות נפט או שקי קפה בבית 😄 - משקיעים דרך חוזים או קרנות שעוקבים אחרי המחיר בבורסה. כאן אנחנו מדמים את זה לפי המחיר האמיתי. <a class="link" href="#/lesson/commodities">מה זה משאבים? ←</a></span></div>' : ''}
      ${a.currency === 'ILA' || a.currency === 'ILS' ? '<div class="notice info"><span class="ico">💙</span><span>נסחר בבורסה של תל אביב, והמחיר בשקלים.</span></div>' : ''}
      ${(a.currency === 'USD' || a.currency === 'USX') && a.category !== 'crypto' ?'<div class="notice info"><span class="ico">💵</span><span>המחיר המקורי בדולרים. אנחנו מציגים בשקלים לפי שער הדולר, אז גם שינויים בשער הדולר משפיעים על השווי.</span></div>' : ''}
      ${a.currency === 'EUR' ? '<div class="notice info"><span class="ico">💶</span><span>המחיר המקורי באירו. אנחנו מציגים בשקלים לפי שער האירו, אז גם שינויים בשער משפיעים על השווי.</span></div>' : ''}
    </section>

    ${h ? `
    <section class="card">
      <h2>🎒 מה יש לי</h2>
      <div class="holding-box">
        <div><div class="v">${num(fmtQty(h.quantity))}</div><div class="l">${unit}</div></div>
        <div><div class="v">${fmtMoney(h.value)}</div><div class="l">שווי עכשיו</div></div>
        <div><div class="v ${dir(h.profit)}">${fmtMoney(h.profit, { sign: true })}</div><div class="l">${h.profit >= 0 ? 'רווח' : 'הפסד'} (${fmtPct(h.profitPct)})</div></div>
      </div>
      ${q && (q.spread || sellNet < sellValue) ? `<p class="muted" style="font-size:14px">אם תמכרו הכל עכשיו ייכנסו לקופה: <strong>${fmtMoney(sellNet)}</strong>${sellNet < sellValue ? ` (אחרי עמלה של ${fmtMoney(sellValue - sellNet)})` : ''}</p>` : ''}
    </section>` : ''}

    ${!kid ? `
    <section class="card">
      <h2>🛒 רוצים להשקיע?</h2>
      <p class="muted">כדי לקנות, קודם בוחרים מי משחק.</p>
      <a class="btn block" href="#/family">🎮 מי משחק עכשיו?</a>
    </section>` : `
    <section class="card" id="trade">
      <h2>${h ? '🔁 לקנות או למכור' : '🛒 לקנות'}</h2>
      ${h ? '<div class="tabs buy-sell"><button data-side="buy" class="active">🛒 קנייה</button><button data-side="sell">💸 מכירה</button></div>' : ''}
      <div class="amount-wrap"><input class="input" id="amount" type="number" inputmode="decimal" min="1" step="any" placeholder="0" dir="ltr"><span class="cur">₪</span></div>
      <div class="quick" id="quick"></div>
      <div class="preview" id="preview"></div>
      <button class="btn green block" id="go" disabled>קנייה</button>
      <p class="muted" style="font-size:14px;text-align:center" id="avail"></p>
    </section>`}

    ${updateNote()}
  `, { nav: !!kid });

  let drawToken = 0;
  const drawChart = async () => {
    prefs.set('range', range);
    const myToken = ++drawToken;
    const area = $app.querySelector('#chart-area');
    const sum = $app.querySelector('#range-summary');
    $app.querySelectorAll('[data-range]').forEach((b) => b.classList.toggle('active', Number(b.dataset.range) === range));
    // טווח ארוך: צריך את ההיסטוריה של 5 שנים (נטענת פעם אחת)
    let source = a.history;
    if (range > 180) {
      if (!longHistory) {
        area.innerHTML = '<div class="chart-empty">⏳ טוענים 5 שנים של היסטוריה...</div>';
        sum.textContent = '';
      }
      const long = await loadLongHistory();
      if (myToken !== drawToken || !area.isConnected) return; // בינתיים בחרו טווח אחר
      source = fullHistory(a, long);
    }
    const from = Date.now() - range * 864e5;
    const pts = source.filter(([t]) => t >= from).map(([ts, value]) => ({ ts, value }));
    area.innerHTML = lineChart(pts, { height: 240 });
    attachCharts(area);
    if (pts.length < 2) { sum.textContent = ''; return; }

    const ch = ((pts.at(-1).value - pts[0].value) / pts[0].value) * 100;
    const [, label, period] = RANGES.find(([d]) => d === range);
    // נסחרת פחות זמן מהטווח שנבחר (למשל חברה שהונפקה לאחרונה)
    const shortData = pts[0].ts - from > 45 * 864e5;
    const periodTxt = shortData ? `מאז ${fmtDateY(pts[0].ts)} (מתי שיש לנו נתונים)` : period;
    if (range > 180) {
      // בטווח ארוך: כמה היה שווה היום השקעה של 1,000 ₪
      const worth = 1000 * (pts.at(-1).value / pts[0].value);
      sum.innerHTML = `${periodTxt}: <strong class="${dir(ch)}">${arrow(ch)} ${fmtPct(ch)}</strong>
        <div class="long-what-if ${dir(ch)}">💡 מי שהשקיע ${fmtMoney(1000)} ${shortData ? `ב-${fmtDateY(pts[0].ts)}` : `לפני ${label}`} - ${ch >= 0 ? 'היו לו' : 'נשארו לו'} היום <strong>${fmtMoney(worth)}</strong></div>`;
    } else {
      const who = ch > 0.004 ? ` - מי שקנה לפני ${label} מרוויח 😊` : ch < -0.004 ? ` - מי שקנה לפני ${label} כרגע בהפסד` : '';
      sum.innerHTML = `${periodTxt}: <strong class="${dir(ch)}">${arrow(ch)} ${fmtPct(ch)}</strong>${who}`;
    }
  };
  $app.querySelectorAll('[data-range]').forEach((b) => b.addEventListener('click', () => { range = Number(b.dataset.range); drawChart(); }));
  drawChart();
  $app.querySelector('#ba-info')?.addEventListener('click', () => modal({
    emoji: '🏷️',
    title: 'למה יש שני מחירים?',
    text: `כמו בחנות להחלפת כסף: קונים קצת <strong>מעל</strong> מחיר השוק, ומוכרים קצת <strong>מתחתיו</strong>. ההפרש נקרא <strong>מרווח</strong> (${pctTxt(q.spread)} ב${esc(a.name)}), והוא הולך לבורסה ולברוקר.<br><br>לכן מי שקונה ומוכר כל הזמן מפסיד קצת בכל פעם - עוד סיבה להשקיע לטווח ארוך! <a class="link" href="#/lesson/spread">לשיעור הקצר ←</a>`,
    confirm: 'הבנתי 👍',
  }));
  if (!kid) return; // צפייה בלבד

  const input = $app.querySelector('#amount');
  const go = $app.querySelector('#go');
  const preview = $app.querySelector('#preview');
  const maxFor = () => (side === 'buy' ? kid.cash : sellValue);
  const tradePrice = () => (side === 'buy' ? q.buy : q.sell);

  const updatePreview = () => {
    const v = Number(input.value);
    const max = maxFor();
    go.textContent = side === 'buy' ? 'קנייה' : 'מכירה';
    if (!a.price) { preview.textContent = 'עוד אין מחיר - נסו מאוחר יותר'; go.disabled = true; return; }
    if (!v || v <= 0) { preview.textContent = side === 'buy' ? 'כמה שקלים להשקיע?' : 'בכמה שקלים למכור?'; go.disabled = true; return; }
    if (v > max + 0.01) {
      preview.innerHTML = side === 'buy' ? '🙈 אין מספיק מזומן' : `🙈 יש לכם רק ${fmtMoney(max)}`;
      go.disabled = true;
      return;
    }
    if (v < 1) { preview.textContent = 'הסכום המינימלי הוא 1 ₪'; go.disabled = true; return; }
    const fee = store.feeFor(v);
    if (side === 'buy' && v - fee < 1) { preview.innerHTML = `🙈 הסכום קטן מדי - העמלה לבד היא ${fmtMoney(fee)}`; go.disabled = true; return; }
    const units = side === 'buy' ? (v - fee) / q.buy : v / q.sell;
    const feeNote = fee ? (side === 'buy'
      ? `<div class="fee-note">🧾 עמלה: ${fmtMoney(fee)} · מושקע בפועל: ${fmtMoney(v - fee)}</div>`
      : `<div class="fee-note">🧾 עמלה: ${fmtMoney(fee)} · ייכנס לקופה: ${fmtMoney(v - fee)}</div>`) : '';
    preview.innerHTML = `${side === 'buy' ? 'תקבלו' : 'תמכרו'} בערך <strong>${num(fmtQty(units))}</strong> ${unit}${q.spread ? ` <span class="muted">(${side === 'buy' ? 'במחיר הקנייה' : 'במחיר המכירה'})</span>` : ''}${feeNote}`;
    go.disabled = false;
    go.innerHTML = `${side === 'buy' ? '🛒 לקנות' : '💸 למכור'} ב־${fmtMoney(v)}`;
  };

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
    $app.querySelector('#avail').innerHTML = side === 'buy' ? `יש לכם ${fmtMoney(kid.cash)} מזומן` : `יש לכם ${num(fmtQty(h.quantity))} ${unit} · במכירה של הכל עכשיו ייכנסו לקופה ${fmtMoney(sellNet)}`;
    updatePreview();
  };
  input.addEventListener('input', () => { input.dataset.all = ''; updatePreview(); });
  $app.querySelectorAll('[data-side]').forEach((b) => b.addEventListener('click', () => { side = b.dataset.side; input.value = ''; drawTrade(); }));

  go.addEventListener('click', async () => {
    const amount = Number(input.value);
    const all = input.dataset.all === '1';
    const fee = store.feeFor(amount);
    const qty = side === 'buy' ? (amount - fee) / q.buy : amount / q.sell;
    const priceLine = q.spread ? `<br><span style="font-size:14px">${side === 'buy' ? 'מחיר קנייה' : 'מחיר מכירה'}: ${fmtPrice(tradePrice())} ${unitOf(a).per} (מחיר השוק: ${fmtPrice(a.price)})</span>` : '';
    const feeLine = fee ? `<br><span style="font-size:14px">🧾 עמלה: ${fmtMoney(fee)}</span>` : '';
    const ok = await modal({
      emoji: side === 'buy' ? '🛒' : '💸',
      title: side === 'buy' ? `לקנות ${esc(a.name)}?` : `למכור ${esc(a.name)}?`,
      text: (side === 'buy'
        ? `תשלמו ${fmtMoney(amount)} ותקבלו בערך ${num(fmtQty(qty))} ${unit}.`
        : `תמכרו בערך ${num(fmtQty(all ? h.quantity : qty))} ${unit} ויכנסו לקופה ${fmtMoney(amount - fee)}.`) + priceLine + feeLine,
      confirm: side === 'buy' ? 'כן, לקנות!' : 'כן, למכור',
      cancel: 'רגע, לא',
      confirmClass: side === 'buy' ? 'green' : 'red',
    });
    if (!ok) return;
    const before = computeBadges(kid, p).filter((b) => b.earned).map((b) => b.id);
    try {
      const r = store.trade(kid.id, { symbol, side, amount, all }, prices);
      if (side === 'buy') {
        confetti([a.emoji, '🎉', '⭐']);
        toast(`קניתם ${fmtQty(r.quantity)} ${unit} של ${a.name}! 🎉`);
      } else {
        if (r.profit > 0) confetti(['💰', '🎉', '🤑']);
        toast(r.profit > 0 ? `מכרתם ברווח של ${nf(2, 2).format(r.profit)} ₪! 🤑` : r.profit < 0 ? `מכרתם בהפסד של ${nf(2, 2).format(-r.profit)} ₪. לומדים ומשתפרים 💪` : 'המכירה בוצעה ✔️');
      }
      const after = computeBadges(store.activeKid(), portfolioOf(store.activeKid(), prices));
      for (const b of after.filter((x) => x.earned && !before.includes(x.id))) {
        await modal({ emoji: b.emoji, title: `תג חדש: ${esc(b.name)}!`, text: esc(b.desc), confirm: 'איזה כיף! 🎉' });
      }
      pageAsset(symbol);
    } catch (ex) {
      toast(ex.message);
    }
  });

  drawTrade();
}

// ================= טבלת המובילים =================
// פודיום + שאר הדירוג. משותף לדף המובילים וללוח המשפחה
function leaderboardHtml(meId) {
  const rows = rankings().map((r) => ({ ...r, me: r.kid.id === meId }));
  const [first, second, third] = rows;
  // הגובה והמדליה לפי המקום האמיתי - בתיקו על המקום הראשון שניהם מקבלים כתר
  const look = { 1: ['first', '👑'], 2: ['second', '2'], 3: ['third', '3'] };
  const place = (r) => {
    if (!r) return '<div></div>';
    const [cls, medal] = look[r.rank] || ['third', r.rank];
    return `
    <div class="place ${cls}">
      <div class="av">${esc(r.kid.avatar)}</div>
      <div class="pname">${esc(r.kid.name)}${r.me ? ' (אני)' : ''}</div>
      <span class="chg ${dir(r.p.profitPct)}" style="font-size:16px">${fmtPct(r.p.profitPct)}</span>
      <div class="muted" style="font-size:13px">${fmtMoney(r.p.total)}</div>
      ${r.tied ? '<span class="tie-tag">🤝 תיקו</span>' : ''}
      <div class="block">${medal}</div>
    </div>`;
  };
  const row = (r) => `
    <div class="row ${r.me ? 'me' : ''}">
      <div class="rank">${r.rank}</div>
      ${avatarBubble(r.kid)}
      <div class="grow"><div class="title">${esc(r.kid.name)}${r.me ? ' (אני)' : ''}${r.tied ? ' <span class="tie-tag">🤝 תיקו</span>' : ''}</div><div class="sub">${r.p.holdings.length} השקעות · ${fmtMoney(r.p.total)}</div></div>
      <div class="end"><span class="chg ${dir(r.p.profitPct)}">${fmtPct(r.p.profitPct)}</span></div>
    </div>`;
  const topTied = rows.filter((r) => r.rank === 1).length;
  const tieBanner = rows.length > 1 && topTied > 1
    ? `<div class="tie-banner">🤝 ${topTied === rows.length ? 'כולם בתיקו!' : `תיקו במקום הראשון בין ${topTied} שחקנים!`}</div>`
    : '';
  return `
    ${tieBanner}
    <div class="podium">${place(second)}${place(first)}${place(third)}</div>
    ${rows.length > 3 ? `<div class="list">${rows.slice(3).map(row).join('')}</div>` : ''}
    ${rows.length < 2 ? '<div class="notice info"><span class="ico">👫</span><span>כדי להתחרות צריך עוד שחקנים. הורה יכול להוסיף ילדים באזור ההורים.</span></div>' : ''}`;
}

function pageLeaders() {
  render('leaders', `
    <div class="page-head"><h1>🏆 טבלת המובילים</h1><p class="muted">מי הרוויח הכי הרבה באחוזים? ככה זה הוגן גם כשהתחלתם עם סכומים שונים.</p></div>
    <section class="card">${leaderboardHtml(store.activeKid().id)}</section>
    <div class="notice info"><span class="ico">💡</span><span>הטבלה מתעדכנת עם כל עדכון מחירים. בעולם האמיתי מה שחשוב זה איך מתנהלים לאורך זמן, לא ביום אחד.</span></div>
    ${updateNote()}
  `);
}

// ================= לומדים =================
function pageLearn() {
  const done = new Set(store.activeKid().lessonsDone);
  render('learn', `
    <div class="page-head"><h1>📚 לומדים להשקיע</h1><p class="muted">שיעורים קצרים עם חידון בסוף. עונים נכון ומקבלים ✅</p></div>
    ${(() => {
      const { lesson, all } = store.getBonuses();
      if (!lesson && !all) return '';
      const parts = [lesson ? `על כל שיעור שמסיימים: <strong>${fmtMoney(lesson)}</strong>` : '', all ? `על סיום כל השיעורים: <strong>${fmtMoney(all)}</strong> נוספים!` : ''].filter(Boolean);
      return `<div class="notice allowance"><span class="ico">🎓</span><span>בונוס לקופה! ${parts.join(' · ')}</span></div>`;
    })()}
    <section class="card">
      <div class="card-head"><strong>ההתקדמות שלי</strong><span class="muted">${num(`${done.size}/${LESSONS.length}`)}</span></div>
      <div class="progress"><div style="width:${(done.size / LESSONS.length) * 100}%"></div></div>
    </section>
    ${LESSONS.map((l, i) => `
      <a class="lesson-card ${done.has(l.id) ? 'done' : ''}" href="#/lesson/${l.id}">
        <div class="e">${l.emoji}</div>
        <div class="grow" style="flex:1"><div class="muted" style="font-size:13px">שיעור ${i + 1}</div><h2>${esc(l.title)}</h2></div>
        <div style="font-size:24px">${done.has(l.id) ? '✅' : '←'}</div>
      </a>`).join('')}
  `);
}

function pageLesson(id) {
  const idx = LESSONS.findIndex((l) => l.id === id);
  const l = LESSONS[idx];
  if (!l) { location.hash = '#/learn'; return; }
  const next = LESSONS[idx + 1];
  const kid = store.activeKid();
  const wasDone = kid.lessonsDone.includes(id);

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
      ${next ? `<a class="btn ghost" style="flex:1" href="#/lesson/${next.id}">לשיעור הבא ←</a>` : '<a class="btn ghost" style="flex:1" href="#/market">לשוק 🛍️</a>'}
    </div>
  `);

  let solved = false;
  $app.querySelectorAll('[data-a]').forEach((b) => b.addEventListener('click', async () => {
    if (solved) return;
    const before = computeBadges(kid, portfolioOf(kid, prices)).filter((x) => x.earned).map((x) => x.id);
    const out = $app.querySelector('#quiz-result');
    const res = store.answerLesson(kid.id, id, Number(b.dataset.a));
    if (res.correct) {
      solved = true;
      b.classList.add('correct');
      out.innerHTML = `<strong class="up" style="font-size:18px">🎉 נכון מאוד! כל הכבוד!</strong>${res.bonus ? `<div class="bonus-line">🎓 קיבלתם <strong>${fmtMoney(res.bonus)}</strong> בונוס לקופה!</div>` : ''}`;
      confetti(res.bonus ? ['🎓', '💰', '🎉', '⭐'] : ['✅', '🎉', '🧠', '⭐']);
      // מעדכנים את הסכום בסרגל העליון
      const cashEl = document.querySelector('.top-cash');
      if (cashEl) cashEl.innerHTML = `💵 ${fmtMoney(store.activeKid().cash)}`;
      if (res.allBonus) {
        await modal({
          emoji: '🏆',
          title: 'סיימתם את כל השיעורים!',
          text: `אתם עכשיו מומחי השקעות 🧠 וקיבלתם בונוס ענק של ${fmtMoney(res.allBonus)} לקופה!`,
          confirm: 'יששש! 🎉',
        });
        confetti(['🏆', '💰', '🎉', '🧠']);
      }
      const after = computeBadges(kid, portfolioOf(kid, prices));
      for (const nb of after.filter((x) => x.earned && !before.includes(x.id))) {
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
// מעבר לעמוד: אם הכתובת משתנה - hashchange יצייר; אם לא - מציירים בעצמנו (ולא פעמיים)
function go(hash) {
  if (location.hash === hash) route();
  else location.hash = hash;
}

async function route() {
  const [page, param] = location.hash.replace(/^#\/?/, '').split('/');
  window.scrollTo(0, 0);
  document.getElementById('modal-root').innerHTML = '';
  activeChestView?.dispose(); // עוצרים את התלת-מימד כשעוזבים את מסך התיבה
  activeChestView = null;
  if (page !== 'parent') { ui.parentUnlocked = false; ui.parentForm = null; }
  try {
    if (!store.storageOk) throw new Error('הדפדפן חוסם שמירת נתונים (אולי זה מצב גלישה בסתר). נסו בחלון רגיל.');
    await loadPrices();
    store.applyAllowances(); // דמי כיס של הימים שעברו
    if (!store.hasParent()) return pageSetup();
    if (page === 'parent') return await pageParent();
    // לוח המשפחה: הדף הראשי כשאף אחד לא מחובר, ופתוח תמיד בכתובת #/family
    if (page === 'family' || page === 'profiles') return pageFamily();
    if (!store.activeKid()) return page === 'asset' ? pageAsset(decodeURIComponent(param || '')) : pageFamily();
    switch (page) {
      case 'market': return pageMarket();
      case 'asset': return pageAsset(decodeURIComponent(param || ''));
      case 'leaders': return pageLeaders();
      case 'learn': return pageLearn();
      case 'lesson': return pageLesson(param);
      case 'chest': return pageChest();
      default: return await pageHome();
    }
  } catch (err) {
    console.error(err);
    $app.innerHTML = `<main><div class="card empty"><div class="big-emoji">😵</div><h2>אופס!</h2><p>${esc(err.message)}</p><button class="btn" onclick="location.reload()">לנסות שוב</button></div></main>`;
  }
}

window.addEventListener('hashchange', route);
route();

// חוזרים לאפליקציה (למשל למחרת): משלמים דמי כיס ומרעננים אם צריך
document.addEventListener('visibilitychange', () => {
  if (document.hidden || document.querySelector('.modal')) return;
  const stalePrices = Date.now() - pricesFetchedAt > 30 * 60 * 1000;
  if (store.applyAllowances().length || stalePrices) route();
});

// ================= PWA: התקנה כאפליקציה ועבודה בלי אינטרנט =================
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  ui.installPrompt = e; // כפתור "התקנה" באזור ההורים ובמסך "מי משחק"
  document.querySelectorAll('[data-install]').forEach((el) => { el.hidden = false; });
});
window.addEventListener('appinstalled', () => {
  ui.installPrompt = null;
  document.querySelectorAll('[data-install]').forEach((el) => { el.hidden = true; });
  toast('משקיעון הותקן! 🎉');
});
