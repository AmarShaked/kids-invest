// כל הנתונים נשמרים בדפדפן (localStorage) - אין שרת.
// מבנה: הורה אחד עם קוד, וכמה ילדים - לכל ילד קופה, השקעות, פעולות ושיעורים.
import { ASSETS, ASSET_MAP, quoteOf } from './assets.js';
import { LESSONS } from './lessons.js';
import {
  CARD_MAP, PACKS, packPool, RARITY_KEYS, RARITIES, LESSON_CARD, OWL_CARD, TROPHY_CARD,
  CHEST_CARD_CHANCE, COSMETIC_MAP, MILESTONES,
} from './cards.js';
import { periodReturn } from './portfolio.js';

const KEY = 'mashkiyon:v1';
export const AVATARS = ['🦁', '🐯', '🐼', '🦊', '🐸', '🐵', '🦄', '🐙', '🐬', '🦖', '🐱', '🐶', '🐰', '🐨', '🐧', '🦉', '🐝', '🦋', '🐢', '🦈'];
export const STARTING_OPTIONS = [1000, 5000, 10000, 20000];
export const DEFAULT_STARTING_CASH = 10000;

const blank = () => ({ version: 1, parent: null, kids: [], activeKidId: null });
const round2 = (n) => Math.round(n * 100) / 100;

export const storageOk = (() => {
  try {
    localStorage.setItem('__test', '1');
    localStorage.removeItem('__test');
    return true;
  } catch {
    return false;
  }
})();

let state = load();

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw);
      if (s?.version === 1 && Array.isArray(s.kids)) return s;
    }
  } catch { /* נתונים פגומים - מתחילים מחדש */ }
  return blank();
}

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    throw new Error('לא הצלחנו לשמור. ייתכן שהדפדפן חוסם שמירת נתונים');
  }
}

// מבקש מהדפדפן לא למחוק את הנתונים כשחסר מקום
export async function requestPersist() {
  try {
    if (navigator.storage?.persist) return await navigator.storage.persist();
  } catch { /* לא נתמך */ }
  return false;
}

// ---------- קודים סודיים ----------
// זו לא הגנה חזקה (הנתונים בדפדפן), אלא מניעת "טעויות" בין אחים
async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
async function hashPin(pin) {
  const salt = [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, '0')).join('');
  return { salt, hash: await sha256(`${salt}:${pin}`) };
}
async function pinMatches(rec, pin) {
  return !!rec && (await sha256(`${rec.salt}:${pin}`)) === rec.hash;
}
function validatePin(pin) {
  if (!/^\d{4,6}$/.test(pin || '')) throw new Error('הקוד צריך להיות 4 עד 6 ספרות');
}

// ---------- הורה ----------
export const hasParent = () => !!state.parent;

export async function setParentPin(pin) {
  validatePin(pin);
  state.parent = { pin: await hashPin(pin), createdAt: state.parent?.createdAt || Date.now() };
  save();
}

export const checkParentPin = (pin) => pinMatches(state.parent?.pin, pin);

// ---------- ילדים ----------
export const kids = () => state.kids;
export const kidById = (id) => state.kids.find((k) => k.id === id) || null;
export const activeKid = () => kidById(state.activeKidId);

function cleanName(name, exceptId) {
  const clean = String(name || '').trim().replace(/\s+/g, ' ');
  if (clean.length < 2 || clean.length > 16) throw new Error('השם צריך להיות בין 2 ל-16 תווים');
  if (state.kids.some((k) => k.id !== exceptId && k.name.toLowerCase() === clean.toLowerCase())) {
    throw new Error('כבר יש ילד/ה עם השם הזה');
  }
  return clean;
}

const newId = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`);

// ---------- דמי כיס יומיים ----------
// הגדרה כללית אחת לכל הילדים (state.allowance): סכום קבוע בכל יום (לפי תאריך בישראל).
// גם בימים שלא נכנסים לאפליקציה הכסף מצטבר, ונכנס לקופה בפעם הבאה שפותחים אותה.
// לכל ילד נשמר עד איזה יום שולם לו (allowanceLastPaid), כדי שילד שנוסף באמצע יתחיל מהיום שלו.
const TZ = 'Asia/Jerusalem';
const MAX_ALLOWANCE = 1000;
const dayKey = (t = Date.now()) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(t); // YYYY-MM-DD
const keyToUtc = (k) => {
  const [y, m, d] = k.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
};
const addDays = (k, n) => new Date(keyToUtc(k) + n * 864e5).toISOString().slice(0, 10);

function cleanAllowance(v) {
  const n = round2(Number(v) || 0);
  if (n < 0 || n > MAX_ALLOWANCE) throw new Error(`דמי הכיס צריכים להיות בין 0 ל-${MAX_ALLOWANCE} ₪ ליום`);
  return n;
}

// גרסה קודמת שמרה דמי כיס לכל ילד בנפרד - עוברים להגדרה הכללית
if (state.allowance == null) {
  state.allowance = Math.max(0, ...state.kids.map((k) => k.allowance || 0));
  for (const k of state.kids) delete k.allowance;
  if (state.parent) {
    try { save(); } catch { /* נשמור בפעם הבאה */ }
  }
}

export const getAllowance = () => state.allowance || 0;

// מתחילים לשלם מהיום: "שולם עד אתמול"
const startAllowanceFor = (kid) => { kid.allowanceLastPaid = addDays(dayKey(), -1); };

// ההורה קובע את דמי הכיס לכל הילדים
export function setAllowance(value) {
  const amount = cleanAllowance(value);
  applyAllowances(); // קודם משלמים את מה שמגיע לפי הסכום הקודם
  // הדלקה מחדש (מ-0): מתחילים מהיום, בלי לשלם על הימים שדמי הכיס היו כבויים
  if (amount > 0 && !(state.allowance > 0)) state.kids.forEach(startAllowanceFor);
  state.allowance = amount;
  save();
  applyAllowances();
  // את דמי הכיס של היום הראשון לא צריך להכריז - ההורה בדיוק הפעיל אותם
  if (amount > 0) state.kids.forEach((k) => { k.pendingAllowance = null; });
  save();
}

// מוסיף לכל ילד את דמי הכיס של הימים שעברו. מחזיר את הילדים שקיבלו כסף
export function applyAllowances() {
  const amount = state.allowance || 0;
  if (amount <= 0) return [];
  const today = dayKey();
  const now = Date.now();
  const paid = [];
  for (const kid of state.kids) {
    if (!kid.allowanceLastPaid) startAllowanceFor(kid);
    const days = Math.min(366, Math.round((keyToUtc(today) - keyToUtc(kid.allowanceLastPaid)) / 864e5));
    if (days <= 0) continue;
    for (let d = days - 1; d >= 0; d--) {
      // כל יום נרשם בנפרד (בצהרי אותו יום), כדי שהגרף יראה את הכסף נכנס יום אחרי יום
      const ts = Math.max(kid.createdAt, Math.min(now, keyToUtc(addDays(today, -d)) + 10 * 3600e3));
      kid.transactions.push({ symbol: null, side: 'deposit', quantity: 0, price: 0, total: amount, profit: null, ts });
    }
    const total = round2(amount * days);
    kid.cash = round2(kid.cash + total);
    kid.deposits = round2((kid.deposits || 0) + total);
    kid.allowanceLastPaid = today;
    const prev = kid.pendingAllowance || { total: 0, days: 0 };
    kid.pendingAllowance = { total: round2(prev.total + total), days: prev.days + days };
    paid.push(kid);
  }
  if (paid.length) save();
  return paid;
}

// הילד ראה את ההודעה "קיבלתם דמי כיס"
export function clearAllowanceNotice(id) {
  const kid = kidById(id);
  if (kid?.pendingAllowance) {
    kid.pendingAllowance = null;
    save();
  }
}

export async function addKid({ name, avatar, pin, startingCash }) {
  const clean = cleanName(name);
  if (pin) validatePin(pin);
  const cash = STARTING_OPTIONS.includes(Number(startingCash)) ? Number(startingCash) : DEFAULT_STARTING_CASH;
  const kid = {
    id: newId(),
    name: clean,
    avatar: AVATARS.includes(avatar) ? avatar : AVATARS[0],
    pin: pin ? await hashPin(pin) : null,
    createdAt: Date.now(),
    startingCash: cash,
    cash,
    holdings: {},
    transactions: [],
    lessonsDone: [],
    welcomed: false,
    allowanceLastPaid: null,
    deposits: 0,
    pendingAllowance: null,
  };
  startAllowanceFor(kid); // אם דמי הכיס פעילים - מקבלים כבר מהיום
  state.kids.push(kid);
  save();
  applyAllowances();
  // ההודעה על דמי הכיס של היום הראשון מיותרת - יש כבר הודעת "ברוכים הבאים"
  kid.pendingAllowance = null;
  save();
  return kid;
}

export async function updateKid(id, { name, avatar, pin, removePin }) {
  const kid = kidById(id);
  if (!kid) throw new Error('לא נמצא');
  const clean = cleanName(name, id);
  if (pin) validatePin(pin);
  kid.name = clean;
  if (AVATARS.includes(avatar)) kid.avatar = avatar;
  if (removePin) kid.pin = null;
  else if (pin) kid.pin = await hashPin(pin);
  save();
}

// מתחילים מחדש עם הקופה ההתחלתית (השיעורים שנלמדו ודמי הכיס נשמרים; דמי הכיס ימשיכו ממחר)
export function resetKid(id) {
  const kid = kidById(id);
  Object.assign(kid, {
    cash: kid.startingCash,
    holdings: {},
    transactions: [],
    createdAt: Date.now(),
    deposits: 0,
    spent: 0,
    pendingAllowance: null,
    allowanceLastPaid: dayKey(), // דמי הכיס ממשיכים ממחר
  });
  save();
}

export function removeKid(id) {
  state.kids = state.kids.filter((k) => k.id !== id);
  state.trades = (state.trades || []).filter((t) => t.from !== id && t.to !== id);
  if (state.activeKidId === id) state.activeKidId = null;
  save();
}

export const kidHasPin = (id) => !!kidById(id)?.pin;

export async function loginKid(id, pin) {
  const kid = kidById(id);
  if (!kid) throw new Error('לא נמצא');
  if (kid.pin && !(await pinMatches(kid.pin, pin))) throw new Error('הקוד לא נכון');
  state.activeKidId = id;
  save();
  return kid;
}

export function logoutKid() {
  state.activeKidId = null;
  save();
}

export function markWelcomed(id) {
  kidById(id).welcomed = true;
  save();
}

// ---------- קנייה ומכירה (לפי סכום בשקלים, כולל חלקי מניה) ----------
// מרווח קנייה/מכירה (כמו בבורסה). ההורה יכול לכבות
export const spreadsEnabled = () => state.spreadsEnabled !== false;
export function setSpreadsEnabled(on) {
  state.spreadsEnabled = !!on;
  save();
}

// ---------- עמלה ----------
// כמו בבנק או בבית השקעות: אחוז מכל עסקה, עם מינימום בשקלים. ההורה קובע (אפשר גם 0).
export const DEFAULT_FEE_RATE = 0.001; // 0.1%
export const DEFAULT_FEE_MIN = 2; // ₪
export const getFees = () => ({ rate: state.feeRate ?? DEFAULT_FEE_RATE, min: state.feeMin ?? DEFAULT_FEE_MIN });

export function setFees({ rate, min }) {
  const r = Number(rate);
  const m = round2(Number(min));
  if (!Number.isFinite(r) || r < 0 || r > 0.01) throw new Error('העמלה צריכה להיות בין 0% ל-1%');
  if (!Number.isFinite(m) || m < 0 || m > 50) throw new Error('עמלת המינימום צריכה להיות בין 0 ל-50 ₪');
  state.feeRate = r;
  state.feeMin = m;
  save();
}

// העמלה על עסקה בגודל amount (לא יותר מהסכום עצמו)
export function feeFor(amount) {
  const { rate, min } = getFees();
  if (!(amount > 0) || (!rate && !min)) return 0;
  return round2(Math.min(amount, Math.max(min, amount * rate)));
}

// קונים במחיר הקנייה (קצת מעל מחיר השוק) ומוכרים במחיר המכירה (קצת מתחתיו), ובנוסף משלמים עמלה.
// בקנייה: הסכום שמזינים הוא כל מה שיוצא מהקופה - העמלה יורדת ממנו והשאר מושקע.
// במכירה: מוכרים בשווי שמזינים, והעמלה יורדת ממה שמקבלים.
// spreadCost = כמה "עלה" המרווח בעסקה (ההפרש מול מחיר השוק); fee = העמלה
export function trade(kidId, { symbol, side, amount, all }, prices) {
  const kid = kidById(kidId);
  const asset = ASSET_MAP[symbol];
  if (!asset) throw new Error('לא מצאנו את החברה הזאת');
  const mid = prices?.assets?.[symbol]?.price;
  if (!mid) throw new Error('עוד אין מחיר לנכס הזה. נסו שוב מאוחר יותר');
  const q = quoteOf(asset, mid, spreadsEnabled());
  const h = kid.holdings[symbol];
  const ts = Date.now();

  if (side === 'buy') {
    const total = all ? Math.floor(kid.cash * 100) / 100 : round2(Number(amount));
    if (!Number.isFinite(total) || total < 1) throw new Error('הסכום המינימלי לקנייה הוא 1 ₪');
    if (total > kid.cash + 0.001) throw new Error('אין מספיק כסף בקופה 🙈');
    const fee = feeFor(total);
    const invested = round2(total - fee);
    if (invested < 1) throw new Error(`הסכום קטן מדי - העמלה לבד היא ${fee} ₪`);
    const quantity = invested / q.buy;
    const spreadCost = round2(invested - quantity * mid);
    kid.cash = round2(kid.cash - total);
    // העלות כוללת את העמלה - כמו בחשבון השקעות אמיתי
    kid.holdings[symbol] = { quantity: (h?.quantity || 0) + quantity, cost: (h?.cost || 0) + total };
    kid.transactions.push({ symbol, side, quantity, price: q.buy, mid, total, invested, fee, profit: null, spreadCost, ts });
    save();
    return { side, quantity, price: q.buy, mid, total, invested, fee, spreadCost };
  }

  if (side !== 'sell') throw new Error('פעולה לא מוכרת');
  if (!h) throw new Error('אין לכם את הנכס הזה');
  const value = h.quantity * q.sell; // כמה מקבלים אם מוכרים הכל
  let quantity;
  if (all || Number(amount) >= value - 0.01) {
    quantity = h.quantity;
  } else {
    const want = Number(amount);
    if (!Number.isFinite(want) || want < 1) throw new Error('הסכום המינימלי למכירה הוא 1 ₪');
    quantity = want / q.sell;
  }
  const gross = round2(quantity * q.sell);
  const fee = feeFor(gross);
  const total = round2(gross - fee); // מה שנכנס לקופה בפועל
  const spreadCost = round2(quantity * mid - gross);
  const costPart = h.cost * (quantity / h.quantity);
  const profit = round2(total - costPart);
  const left = h.quantity - quantity;
  if (left < 1e-9) delete kid.holdings[symbol];
  else kid.holdings[symbol] = { quantity: left, cost: h.cost - costPart };
  kid.cash = round2(kid.cash + total);
  kid.transactions.push({ symbol, side, quantity, price: q.sell, mid, gross, fee, total, profit, spreadCost, ts });
  save();
  return { side, quantity, price: q.sell, mid, gross, fee, total, profit, spreadCost };
}

// ---------- שיעורים ----------
// ---------- תיבה יומית ----------
// כל ילד יכול לפתוח תיבה אחת ביום (לפי תאריך בישראל). לוחצים 3 פעמים - בכל לחיצה יש סיכוי
// שהתיבה תשתדרג (עץ ← כסף ← זהב ← יהלום) - ובלחיצה הרביעית היא נפתחת.
// התוצאה נקבעת מראש ברגע שלוחצים "לפתוח" (ונשמרת), כך שרענון הדף לא מגריל מחדש.
// הפרסים נחשבים "כסף שהתקבל" (כמו דמי כיס) - לא רווח - כך שהמזל לא משנה את טבלת המובילים.
export const CHEST_TIERS = [
  { id: 'wood', name: 'תיבת עץ', cash: [10, 30], gift: [0, 0], giftChance: 0 },
  { id: 'silver', name: 'תיבת כסף', cash: [30, 80], gift: [0, 0], giftChance: 0 },
  { id: 'gold', name: 'תיבת זהב', cash: [80, 200], gift: [50, 150], giftChance: 0.35 },
  { id: 'diamond', name: 'תיבת יהלום', cash: [200, 500], gift: [150, 300], giftChance: 1 },
];
const UPGRADE_CHANCE = [0.35, 0.25, 0.15]; // הסיכוי לעלות מכל דרגה בכל לחיצה
const UPGRADE_TAPS = 3;

export const chestsEnabled = () => state.chestsEnabled !== false;
export function setChestsEnabled(on) {
  state.chestsEnabled = !!on;
  save();
}

export const chestAvailable = (kid) => chestsEnabled() && !!kid && kid.lastChestDay !== dayKey();

// הרצף הנוכחי (ימים רצופים שבהם נפתחה תיבה). אם פספסו יום - הרצף כבר נשבר
export function currentStreak(kid) {
  if (!kid?.lastChestDay) return 0;
  const today = dayKey();
  return kid.lastChestDay === today || kid.lastChestDay === addDays(today, -1) ? kid.streak || 0 : 0;
}

const randInt = (min, max, step = 5) => Math.round((min + Math.random() * (max - min)) / step) * step;

export function claimDailyChest(kidId, prices) {
  const kid = kidById(kidId);
  if (!chestAvailable(kid)) throw new Error('כבר פתחתם את התיבה של היום. נתראה מחר! 👋');
  const today = dayKey();
  kid.streak = kid.lastChestDay === addDays(today, -1) ? (kid.streak || 0) + 1 : 1;
  kid.lastChestDay = today;
  kid.bestStreak = Math.max(kid.bestStreak || 0, kid.streak);
  kid.chestsOpened = (kid.chestsOpened || 0) + 1;

  // רצף ארוך = סיכוי גבוה יותר לשדרוג; כל 7 ימים ברצף מתחילים מתיבת כסף
  const streakBonus = Math.min(0.10, (kid.streak - 1) * 0.02);
  let tier = kid.streak % 7 === 0 ? 1 : 0;
  const steps = [tier];
  for (let i = 0; i < UPGRADE_TAPS; i++) {
    if (tier < CHEST_TIERS.length - 1 && Math.random() < UPGRADE_CHANCE[tier] + streakBonus) tier++;
    steps.push(tier);
  }

  const t = CHEST_TIERS[tier];
  const cash = randInt(t.cash[0], t.cash[1]);
  credit(kid, cash, 'chest', t.name);

  // מניה במתנה: חברה/מדד/משאב/מטבע אקראי שיש לו מחיר (בלי אג"ח - זה פחות מרגש)
  let gift = null;
  if (Math.random() < t.giftChance) {
    const pool = ASSETS.filter((a) => a.category !== 'bonds' && prices?.assets?.[a.symbol]?.price);
    const asset = pool[Math.floor(Math.random() * pool.length)];
    if (asset) {
      const value = randInt(t.gift[0], t.gift[1]);
      const price = prices.assets[asset.symbol].price;
      const quantity = value / price;
      credit(kid, value, 'chestGift', asset.name); // הכסף "נכנס" ומיד קונה את המניה
      kid.cash = round2(kid.cash - value);
      const h = kid.holdings[asset.symbol];
      kid.holdings[asset.symbol] = { quantity: (h?.quantity || 0) + quantity, cost: (h?.cost || 0) + value };
      kid.transactions.push({ symbol: asset.symbol, side: 'buy', kind: 'gift', quantity, price, total: value, profit: null, ts: Date.now() });
      gift = { symbol: asset.symbol, value, quantity };
    }
  }

  // קלף מהתיבה (ככל שהתיבה טובה יותר - יותר סיכוי, וקלף נדיר יותר)
  let card = false;
  if (cardsEnabled() && Math.random() < CHEST_CARD_CHANCE[tier]) {
    addPack(kid, `chest${tier}`);
    card = true;
  }

  kid.lastChestResult = { day: today, steps, tier, cash, gift, card, streak: kid.streak, seen: false };
  save();
  return kid.lastChestResult;
}

export function markChestSeen(kidId) {
  const kid = kidById(kidId);
  if (kid?.lastChestResult && !kid.lastChestResult.seen) {
    kid.lastChestResult.seen = true;
    save();
  }
}

// ---------- בונוס על למידה ----------
// על כל שיעור שמסיימים (עונים נכון בחידון) - בונוס לקופה, ועל סיום כל השיעורים - בונוס גדול.
// הסכומים נקבעים באזור ההורים. הבונוס נחשב "כסף שהתקבל" (כמו דמי כיס), לא רווח מהשקעות.
export const DEFAULT_LESSON_BONUS = 50;
export const DEFAULT_ALL_LESSONS_BONUS = 500;
export const getBonuses = () => ({
  lesson: state.lessonBonus ?? DEFAULT_LESSON_BONUS,
  all: state.allLessonsBonus ?? DEFAULT_ALL_LESSONS_BONUS,
});

export function setBonuses({ lesson, all }) {
  const l = round2(Number(lesson) || 0);
  const a = round2(Number(all) || 0);
  if (l < 0 || l > 1000) throw new Error('הבונוס לשיעור צריך להיות בין 0 ל-1,000 ₪');
  if (a < 0 || a > 10000) throw new Error('הבונוס על כל השיעורים צריך להיות בין 0 ל-10,000 ₪');
  state.lessonBonus = l;
  state.allLessonsBonus = a;
  save();
}

// מכניס כסף לקופה (דמי כיס/בונוס) ורושם את זה ברשימת הפעולות
function credit(kid, total, kind, label) {
  if (!(total > 0)) return 0;
  kid.transactions.push({ symbol: null, side: 'deposit', kind, label, quantity: 0, price: 0, total, profit: null, ts: Date.now() });
  kid.cash = round2(kid.cash + total);
  kid.deposits = round2((kid.deposits || 0) + total);
  return total;
}

// משלם בונוס על שיעורים שהושלמו ועוד לא קיבלו עליהם בונוס. מחזיר כמה שולם
function payLessonBonuses(kid) {
  const { lesson, all } = getBonuses();
  kid.lessonBonusPaid ||= [];
  const result = { lessons: 0, lessonsTotal: 0, all: 0 };
  for (const id of kid.lessonsDone) {
    if (kid.lessonBonusPaid.includes(id)) continue;
    kid.lessonBonusPaid.push(id);
    const title = LESSONS.find((l) => l.id === id)?.title || '';
    const paid = credit(kid, lesson, 'lesson', title);
    if (paid) {
      result.lessons++;
      result.lessonsTotal += paid;
    }
  }
  const allDone = LESSONS.every((l) => kid.lessonsDone.includes(l.id));
  if (allDone && !kid.allLessonsBonusPaid) {
    kid.allLessonsBonusPaid = true;
    result.all = credit(kid, all, 'allLessons', 'סיימתם את כל השיעורים');
  }
  return result;
}

// פעם אחת: ילדים שסיימו שיעורים לפני שהיה בונוס מקבלים עליהם עכשיו (עם הודעה)
if (!state.lessonBonusMigrated) {
  state.lessonBonusMigrated = true;
  for (const kid of state.kids) {
    const r = payLessonBonuses(kid);
    const total = r.lessonsTotal + r.all;
    if (total > 0) kid.pendingBonus = { total, lessons: r.lessons, all: r.all };
  }
  if (state.parent) {
    try { save(); } catch { /* נשמור בפעם הבאה */ }
  }
}

export function clearBonusNotice(id) {
  const kid = kidById(id);
  if (kid?.pendingBonus) {
    kid.pendingBonus = null;
    save();
  }
}

// מחזיר { correct, bonus, allBonus } - כמה בונוס התקבל עכשיו
export function answerLesson(kidId, lessonId, answer) {
  const lesson = LESSONS.find((l) => l.id === lessonId);
  if (!lesson) throw new Error('שיעור לא נמצא');
  const correct = Number(answer) === lesson.quiz.correct;
  const kid = kidById(kidId);
  let bonus = 0;
  let allBonus = 0;
  if (correct && !kid.lessonsDone.includes(lessonId)) {
    kid.lessonsDone.push(lessonId);
    const r = payLessonBonuses(kid);
    bonus = r.lessonsTotal;
    allBonus = r.all;
    save();
  }
  return { correct, bonus, allBonus };
}

// ---------- קלפים ----------
// לכל ילד: cards = { מזהה קלף: כמה יש }, packs = חבילות שעוד לא נפתחו.
// הכסף שמוציאים על חבילות וקישוטים נרשם כ"הוצאה" (spend) - הוא לא נחשב הפסד בהשקעות.
export const cardsEnabled = () => state.cardsEnabled !== false;
export function setCardsEnabled(on) {
  state.cardsEnabled = !!on;
  save();
}

const ensureCards = (kid) => {
  if (!kid) throw new Error('לא נמצא');
  kid.cards ||= {};
  kid.packs ||= [];
  kid.items ||= [];
  kid.equip ||= {};
  kid.cardGrants ||= [];
  return kid;
};
export const cardCount = (kid, id) => kid?.cards?.[id] || 0;
export const uniqueCards = (kid) => Object.values(kid?.cards || {}).filter((n) => n > 0).length;
export const unopenedPacks = (kid) => kid?.packs || [];

// מוציא כסף מהקופה (קניות בחנות / החלפות)
function spend(kid, total, kind, label) {
  const amount = round2(total);
  if (!(amount > 0)) return 0;
  if (amount > kid.cash + 0.001) throw new Error('אין מספיק כסף בקופה 🙈');
  kid.transactions.push({ symbol: null, side: 'spend', kind, label, quantity: 0, price: 0, total: amount, profit: null, ts: Date.now() });
  kid.cash = round2(kid.cash - amount);
  kid.spent = round2((kid.spent || 0) + amount);
  return amount;
}

function addPack(kid, type, extra = {}) {
  ensureCards(kid);
  const pack = { id: newId(), type, ts: Date.now(), ...extra };
  kid.packs.push(pack);
  return pack;
}

export function buyPack(kidId, type) {
  const kid = ensureCards(kidById(kidId));
  const def = PACKS[type];
  if (!cardsEnabled() || !def?.shop) throw new Error('החבילה הזאת לא בחנות');
  spend(kid, def.price, 'pack', def.name);
  const pack = addPack(kid, type);
  save();
  return pack;
}

function drawCard(odds) {
  const total = odds.reduce((a, b) => a + b, 0);
  let x = Math.random() * total;
  let i = 0;
  while (i < odds.length - 1 && (x -= odds[i]) >= 0) i++;
  // אם אין קלפים בדרגה הזאת - יורדים דרגה
  for (let r = i; r >= 0; r--) {
    const pool = packPool(RARITY_KEYS[r]);
    if (pool.length) return pool[Math.floor(Math.random() * pool.length)].id;
  }
  return packPool('common')[0].id;
}

// פותחים חבילה: מגרילים קלפים (או קלפים קבועים - שיעור/אליפות) ומוסיפים לאוסף.
// מחזיר [{ id, isNew }] - מהרגיל לנדיר, כדי שהכי טוב יגיע בסוף
export function openPack(kidId, packId) {
  const kid = ensureCards(kidById(kidId));
  const i = kid.packs.findIndex((p) => p.id === packId);
  if (i < 0) throw new Error('החבילה הזאת כבר נפתחה');
  const pack = kid.packs[i];
  const def = PACKS[pack.type] || PACKS.basic;
  const ids = pack.cards?.length
    ? [...pack.cards]
    : Array.from({ length: def.size }, (_, n) => drawCard(n === def.size - 1 && def.last ? def.last : def.odds));
  ids.sort((a, b) => RARITY_KEYS.indexOf(CARD_MAP[a].rarity) - RARITY_KEYS.indexOf(CARD_MAP[b].rarity));
  kid.packs.splice(i, 1);
  const result = ids.map((id) => {
    const isNew = !kid.cards[id];
    kid.cards[id] = (kid.cards[id] || 0) + 1;
    return { id, isNew };
  });
  kid.packsOpened = (kid.packsOpened || 0) + 1;
  save();
  return result;
}

// מוכרים קלף כפול בחזרה לחנות (תמיד נשאר לפחות אחד באוסף)
export function sellCard(kidId, cardId) {
  const kid = ensureCards(kidById(kidId));
  const card = CARD_MAP[cardId];
  if (!card || cardCount(kid, cardId) < 2) throw new Error('אפשר למכור רק קלפים כפולים');
  kid.cards[cardId]--;
  const price = RARITIES[card.rarity].sell;
  credit(kid, price, 'cardSale', card.name);
  save();
  return price;
}

// ---------- חנות קישוטים ----------
export const ownsItem = (kid, id) => !!kid?.items?.includes(id);
export const equipped = (kid) => kid?.equip || {};

export function buyItem(kidId, itemId) {
  const kid = ensureCards(kidById(kidId));
  const item = COSMETIC_MAP[itemId];
  if (!item || item.prize || !cardsEnabled()) throw new Error('הפריט הזה לא למכירה');
  if (ownsItem(kid, itemId)) throw new Error('כבר יש לכם את זה');
  spend(kid, item.price, 'item', item.name);
  kid.items.push(itemId);
  kid.equip[item.slot] = itemId; // קנינו - ישר משתמשים
  save();
}

export function equipItem(kidId, slot, itemId) {
  const kid = ensureCards(kidById(kidId));
  if (itemId && (!ownsItem(kid, itemId) || COSMETIC_MAP[itemId]?.slot !== slot)) throw new Error('הפריט הזה לא שלכם');
  kid.equip[slot] = itemId || null;
  save();
}

// ---------- פרסים: קלפים על שיעורים, תגים ואבני דרך באוסף ----------
// כל פרס ניתן פעם אחת (cardGrants). מחזיר מה התקבל עכשיו - כדי להציג הודעה
export function syncRewards(kidId, earnedBadgeIds = []) {
  const kid = ensureCards(kidById(kidId));
  if (!cardsEnabled()) return [];
  const got = [];
  const grant = (key, fn) => {
    if (kid.cardGrants.includes(key)) return;
    kid.cardGrants.push(key);
    got.push(fn());
  };
  for (const lessonId of kid.lessonsDone) {
    const cardId = LESSON_CARD[lessonId];
    if (cardId) grant(`lesson:${lessonId}`, () => { addPack(kid, 'lesson', { cards: [cardId] }); return { kind: 'lesson', cardId }; });
  }
  if (LESSONS.every((l) => kid.lessonsDone.includes(l.id))) {
    grant('allLessons', () => { addPack(kid, 'special', { cards: [OWL_CARD] }); return { kind: 'owl', cardId: OWL_CARD }; });
  }
  for (const b of earnedBadgeIds) {
    grant(`badge:${b}`, () => { addPack(kid, 'badge'); return { kind: 'badge', badge: b }; });
  }
  const uniq = uniqueCards(kid);
  for (const m of MILESTONES) {
    if (uniq < m.at) continue;
    grant(`col:${m.at}`, () => {
      if (m.pack) addPack(kid, m.pack);
      if (m.item && !kid.items.includes(m.item)) kid.items.push(m.item);
      return { kind: 'milestone', at: m.at, text: m.text };
    });
  }
  if (got.length) save();
  return got;
}

// ---------- החלפות בין ילדים ----------
// ילד אחד מציע (קלפים ו/או כסף תמורת קלפים ו/או כסף), והשני מאשר או דוחה כשהוא נכנס
const tradesList = () => (state.trades ||= []);
export const tradesFor = (kidId) => tradesList().filter((t) => t.from === kidId || t.to === kidId).sort((a, b) => b.ts - a.ts);
export const incomingTrades = (kidId) => tradesList().filter((t) => t.to === kidId && t.status === 'pending');

function cleanSide(side) {
  const cards = {};
  for (const [id, n] of Object.entries(side?.cards || {})) {
    const k = Math.floor(Number(n));
    if (CARD_MAP[id] && k > 0) cards[id] = k;
  }
  const cash = round2(Number(side?.cash) || 0);
  if (cash < 0 || cash > 100000) throw new Error('סכום לא תקין');
  return { cards, cash };
}
const sideEmpty = (s) => !s.cash && !Object.keys(s.cards).length;
const hasSide = (kid, s) => Object.entries(s.cards).every(([id, n]) => cardCount(kid, id) >= n) && s.cash <= kid.cash + 0.001;

export function proposeTrade(fromId, toId, give, want) {
  const from = ensureCards(kidById(fromId));
  const to = ensureCards(kidById(toId));
  if (from.id === to.id) throw new Error('אי אפשר להחליף עם עצמכם 😄');
  if (!cardsEnabled()) throw new Error('הקלפים כבויים');
  const g = cleanSide(give);
  const w = cleanSide(want);
  if (sideEmpty(g) && sideEmpty(w)) throw new Error('ההצעה ריקה. בחרו מה נותנים ומה רוצים');
  if (!hasSide(from, g)) throw new Error('אין לכם את כל מה שאתם מציעים');
  if (!hasSide(to, w)) throw new Error(`ל־${to.name} אין את כל מה שביקשתם`);
  const t = { id: newId(), from: from.id, to: to.id, give: g, want: w, status: 'pending', ts: Date.now() };
  // שומרים רק את ההיסטוריה האחרונה
  state.trades = [t, ...tradesList().filter((x) => x.status === 'pending' || Date.now() - x.ts < 60 * 864e5)].slice(0, 60);
  save();
  return t;
}

function moveSide(giver, taker, s) {
  for (const [id, n] of Object.entries(s.cards)) {
    giver.cards[id] -= n;
    taker.cards[id] = (taker.cards[id] || 0) + n;
  }
  if (s.cash > 0) {
    spend(giver, s.cash, 'trade', `החלפה עם ${taker.name}`);
    credit(taker, s.cash, 'trade', `החלפה עם ${giver.name}`);
  }
}

export function respondTrade(kidId, tradeId, accept) {
  const t = tradesList().find((x) => x.id === tradeId);
  if (!t || t.to !== kidId || t.status !== 'pending') throw new Error('ההצעה הזאת כבר לא בתוקף');
  t.doneTs = Date.now();
  if (!accept) {
    t.status = 'declined';
    save();
    return t;
  }
  const from = ensureCards(kidById(t.from));
  const to = ensureCards(kidById(t.to));
  if (!hasSide(from, t.give)) {
    t.status = 'failed';
    save();
    throw new Error(`ל־${from.name} כבר אין את מה שהוצע (אולי נמכר או הוחלף). ההצעה בוטלה`);
  }
  if (!hasSide(to, t.want)) {
    t.status = 'failed';
    save();
    throw new Error('כבר אין לכם את מה שביקשו מכם. ההצעה בוטלה');
  }
  moveSide(from, to, t.give);
  moveSide(to, from, t.want);
  t.status = 'accepted';
  save();
  return t;
}

export function cancelTrade(kidId, tradeId) {
  const t = tradesList().find((x) => x.id === tradeId);
  if (!t || t.from !== kidId || t.status !== 'pending') throw new Error('ההצעה הזאת כבר לא בתוקף');
  t.status = 'cancelled';
  t.doneTs = Date.now();
  save();
}

// ---------- אלוף השבוע ----------
// שבוע = מיום ראשון בחצות (שעון ישראל) עד יום ראשון הבא. מנצח מי שהרוויח הכי הרבה באחוזים
// באותו שבוע (כסף שנכנס או יצא באמצע לא נחשב). ההכרזה - כשיש מחירים של סוף השבוע (ראשון בבוקר).
export const DEFAULT_WEEKLY_PRIZE = 100;
export const getWeeklyPrize = () => state.weeklyPrize ?? DEFAULT_WEEKLY_PRIZE;
export function setWeeklyPrize(v) {
  const n = round2(Number(v) || 0);
  if (n < 0 || n > 5000) throw new Error('הפרס צריך להיות בין 0 ל-5,000 ₪');
  state.weeklyPrize = n;
  save();
}

const weekStartKey = (k) => addDays(k, -new Date(keyToUtc(k)).getUTCDay());
function israelMidnight(k) {
  const noon = keyToUtc(k) + 12 * 3600e3;
  const h = Number(new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: 'numeric', hourCycle: 'h23' }).format(noon));
  return keyToUtc(k) - (h - 12) * 3600e3;
}
export function currentWeek() {
  const start = weekStartKey(dayKey());
  return { start, T0: israelMidnight(start), T1: israelMidnight(addDays(start, 7)) };
}

export function weekStandings(prices, T0 = currentWeek().T0, T1 = currentWeek().T1) {
  const key = (pct) => Math.round(pct * 100);
  const rows = state.kids
    .filter((k) => k.createdAt < T1)
    .map((k) => ({ kid: k, pct: periodReturn(k, prices, T0, Math.min(T1, Date.now())) }))
    .sort((a, b) => key(b.pct) - key(a.pct) || a.kid.name.localeCompare(b.kid.name, 'he'));
  rows.forEach((r, i) => {
    const prev = rows[i - 1];
    r.rank = prev && key(prev.pct) === key(r.pct) ? prev.rank : i + 1;
  });
  return rows;
}

export const champions = () => state.champions || [];
// האלופים של השבוע שעבר (הכתר נשאר עד ההכרזה הבאה)
export function reigningChampions() {
  const c = champions()[0];
  return c && c.week === addDays(weekStartKey(dayKey()), -7) ? c.ids : [];
}

export function settleWeek(prices) {
  const cur = weekStartKey(dayKey());
  const prev = addDays(cur, -7);
  if (state.lastWeekSettled && state.lastWeekSettled >= prev) return null;
  const T0 = israelMidnight(prev);
  const T1 = israelMidnight(cur);
  if (!prices?.updatedAt || prices.updatedAt < T1) return null; // מחכים למחירים של סוף השבוע
  state.lastWeekSettled = prev;
  const rows = weekStandings(prices, T0, T1);
  let rec = null;
  if (rows.length >= 2) {
    const winners = rows.filter((r) => r.rank === 1);
    rec = { week: prev, ids: winners.map((r) => r.kid.id), pct: winners[0].pct, ts: Date.now() };
    state.champions = [rec, ...champions()].slice(0, 52);
    const prize = getWeeklyPrize();
    for (const { kid } of winners) {
      ensureCards(kid);
      credit(kid, prize, 'weekly', 'אלוף השבוע');
      if (cardsEnabled()) {
        addPack(kid, 'special', { cards: [TROPHY_CARD] });
        addPack(kid, 'gold');
      }
      for (const it of ['f-champ', 't-champ']) if (!kid.items.includes(it)) kid.items.push(it);
      kid.championWins = (kid.championWins || 0) + 1;
      kid.pendingChampion = { week: prev, pct: rec.pct, prize, shared: winners.length > 1 };
    }
  }
  save();
  return rec;
}

export function clearChampionNotice(id) {
  const kid = kidById(id);
  if (kid?.pendingChampion) {
    kid.pendingChampion = null;
    save();
  }
}

// ---------- גיבוי ----------
export function exportBackup() {
  return JSON.stringify({ ...state, activeKidId: null, exportedAt: Date.now(), app: 'mashkiyon' }, null, 1);
}

export function importBackup(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('הקובץ לא נראה כמו גיבוי של משקיעון');
  }
  if (data?.app !== 'mashkiyon' || data.version !== 1 || !Array.isArray(data.kids) || !data.parent?.pin) {
    throw new Error('הקובץ לא נראה כמו גיבוי של משקיעון');
  }
  const { exportedAt, app, ...rest } = data;
  state = { ...rest, activeKidId: null };
  save();
  return state.kids.length;
}

export function wipeAll() {
  state = blank();
  save();
}
