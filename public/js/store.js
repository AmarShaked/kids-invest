// כל הנתונים נשמרים בדפדפן (localStorage) - אין שרת.
// מבנה: הורה אחד עם קוד, וכמה ילדים - לכל ילד קופה, השקעות, פעולות ושיעורים.
import { ASSET_MAP } from './assets.js';
import { LESSONS } from './lessons.js';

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
  };
  state.kids.push(kid);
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

// מתחילים מחדש עם הקופה ההתחלתית (השיעורים שנלמדו נשמרים)
export function resetKid(id) {
  const kid = kidById(id);
  Object.assign(kid, { cash: kid.startingCash, holdings: {}, transactions: [], createdAt: Date.now() });
  save();
}

export function removeKid(id) {
  state.kids = state.kids.filter((k) => k.id !== id);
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
export function trade(kidId, { symbol, side, amount, all }, prices) {
  const kid = kidById(kidId);
  if (!ASSET_MAP[symbol]) throw new Error('לא מצאנו את החברה הזאת');
  const price = prices?.assets?.[symbol]?.price;
  if (!price) throw new Error('עוד אין מחיר לנכס הזה. נסו שוב מאוחר יותר');
  const h = kid.holdings[symbol];
  const ts = Date.now();

  if (side === 'buy') {
    const total = all ? Math.floor(kid.cash * 100) / 100 : round2(Number(amount));
    if (!Number.isFinite(total) || total < 1) throw new Error('הסכום המינימלי לקנייה הוא 1 ₪');
    if (total > kid.cash + 0.001) throw new Error('אין מספיק כסף בקופה 🙈');
    const quantity = total / price;
    kid.cash = round2(kid.cash - total);
    kid.holdings[symbol] = { quantity: (h?.quantity || 0) + quantity, cost: (h?.cost || 0) + total };
    kid.transactions.push({ symbol, side, quantity, price, total, profit: null, ts });
    save();
    return { side, quantity, price, total };
  }

  if (side !== 'sell') throw new Error('פעולה לא מוכרת');
  if (!h) throw new Error('אין לכם את הנכס הזה');
  const value = h.quantity * price;
  let quantity;
  if (all || Number(amount) >= value - 0.01) {
    quantity = h.quantity;
  } else {
    const want = Number(amount);
    if (!Number.isFinite(want) || want < 1) throw new Error('הסכום המינימלי למכירה הוא 1 ₪');
    quantity = want / price;
  }
  const total = round2(quantity * price);
  const costPart = h.cost * (quantity / h.quantity);
  const profit = round2(total - costPart);
  const left = h.quantity - quantity;
  if (left < 1e-9) delete kid.holdings[symbol];
  else kid.holdings[symbol] = { quantity: left, cost: h.cost - costPart };
  kid.cash = round2(kid.cash + total);
  kid.transactions.push({ symbol, side, quantity, price, total, profit, ts });
  save();
  return { side, quantity, price, total, profit };
}

// ---------- שיעורים ----------
export function answerLesson(kidId, lessonId, answer) {
  const lesson = LESSONS.find((l) => l.id === lessonId);
  if (!lesson) throw new Error('שיעור לא נמצא');
  const correct = Number(answer) === lesson.quiz.correct;
  const kid = kidById(kidId);
  if (correct && !kid.lessonsDone.includes(lessonId)) {
    kid.lessonsDone.push(lessonId);
    save();
  }
  return correct;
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
