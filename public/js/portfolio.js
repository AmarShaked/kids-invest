// חישובים: שווי תיק, גרף התקדמות ותגים - הכל מחושב בדפדפן
import { ASSET_MAP } from './assets.js';
import { LESSONS } from './lessons.js';

const DAY = 864e5;

export function portfolioOf(kid, prices) {
  const holdings = Object.entries(kid.holdings)
    .filter(([symbol]) => ASSET_MAP[symbol])
    .map(([symbol, h]) => {
      const q = prices?.assets?.[symbol];
      const price = q?.price ?? h.cost / h.quantity;
      const value = h.quantity * price;
      return {
        symbol,
        quantity: h.quantity,
        cost: h.cost,
        price,
        value,
        profit: value - h.cost,
        profitPct: h.cost > 0 ? ((value - h.cost) / h.cost) * 100 : 0,
        changePct: q?.changePct ?? null,
      };
    })
    .sort((a, b) => b.value - a.value);

  const investedValue = holdings.reduce((s, h) => s + h.value, 0);
  const total = kid.cash + investedValue;
  // הרווח מחושב מול כל הכסף שהילד קיבל: הסכום ההתחלתי + דמי הכיס (דמי כיס הם לא "רווח")
  const deposits = kid.deposits || 0;
  const base = kid.startingCash + deposits;
  // כסף שהוצא על קלפים וקישוטים הוא לא "הפסד בהשקעות" - מחזירים אותו לחישוב הרווח.
  // (הוא גם לא גדל - כך שמי שמוציא הרבה, פשוט משקיע פחות)
  const spent = kid.spent || 0;
  const profit = total + spent - base;
  return {
    cash: kid.cash,
    investedValue,
    total,
    startingCash: kid.startingCash,
    deposits,
    spent,
    received: base,
    profit,
    profitPct: (profit / base) * 100,
    realizedProfit: kid.transactions.filter((t) => t.side === 'sell').reduce((s, t) => s + (t.profit || 0), 0),
    feesPaid: kid.transactions.reduce((s, t) => s + (t.fee || 0), 0), // סה"כ עמלות ששולמו
    holdings,
  };
}

// המחיר האחרון שידוע עד רגע מסוים (חיפוש בינארי בהיסטוריה)
function priceAt(history, t) {
  let lo = 0;
  let hi = history.length - 1;
  let ans = null;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (history[mid][0] <= t) {
      ans = history[mid][1];
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return ans;
}

// גרף שווי התיק: "משחזרים" את הקניות והמכירות ומתמחרים לפי היסטוריית המחירים
export function valueHistory(kid, prices) {
  const now = Date.now();
  const times = [kid.createdAt];
  for (let t = Math.floor(kid.createdAt / DAY) * DAY + DAY - 1; t < now; t += DAY) {
    if (t > kid.createdAt) times.push(t);
  }
  times.push(now);

  const txs = [...kid.transactions].sort((a, b) => a.ts - b.ts);
  const qty = {};
  const lastTradePrice = {};
  let cash = kid.startingCash;
  let i = 0;
  return times.map((T) => {
    while (i < txs.length && txs[i].ts <= T) {
      const x = txs[i++];
      if (x.side === 'deposit') {
        cash += x.total; // דמי כיס
        continue;
      }
      if (x.side === 'spend') {
        cash -= x.total; // קלפים וקישוטים
        continue;
      }
      const sign = x.side === 'buy' ? 1 : -1;
      cash -= sign * x.total;
      qty[x.symbol] = (qty[x.symbol] || 0) + sign * x.quantity;
      lastTradePrice[x.symbol] = x.price;
    }
    let value = cash;
    for (const [s, q] of Object.entries(qty)) {
      if (q <= 1e-12) continue;
      const hist = prices?.assets?.[s]?.history;
      value += q * ((hist && priceAt(hist, T)) ?? lastTradePrice[s]);
    }
    return { ts: T, value };
  });
}

// שווי התיק ברגע T, וכמה כסף נכנס (קופה התחלתית + דמי כיס ובונוסים) ויצא (קניות בחנות) עד אז
export function valueAt(kid, prices, T) {
  let cash = kid.startingCash;
  let inflow = kid.startingCash;
  let outflow = 0;
  const qty = {};
  const lastPrice = {};
  for (const x of kid.transactions) {
    if (x.ts > T) continue;
    if (x.side === 'deposit') { cash += x.total; inflow += x.total; continue; }
    if (x.side === 'spend') { cash -= x.total; outflow += x.total; continue; }
    const sign = x.side === 'buy' ? 1 : -1;
    cash -= sign * x.total;
    qty[x.symbol] = (qty[x.symbol] || 0) + sign * x.quantity;
    lastPrice[x.symbol] = x.price;
  }
  let value = cash;
  for (const [s, q] of Object.entries(qty)) {
    if (q <= 1e-12) continue;
    const hist = prices?.assets?.[s]?.history;
    value += q * ((hist && priceAt(hist, T)) ?? lastPrice[s] ?? 0);
  }
  return { value, inflow, outflow };
}

// הרווח באחוזים בין T0 ל-T1 (לאליפות השבוע). כסף שנכנס או יצא באמצע לא נחשב רווח או הפסד
export function periodReturn(kid, prices, T0, T1) {
  const a = valueAt(kid, prices, T0);
  const b = valueAt(kid, prices, T1);
  const added = b.inflow - a.inflow;
  const removed = b.outflow - a.outflow;
  const gain = b.value - a.value - added + removed;
  const base = a.value + added;
  return base > 0 ? (gain / base) * 100 : 0;
}

export function computeBadges(kid, portfolio) {
  const txs = kid.transactions;
  const buys = txs.filter((t) => t.side === 'buy');
  const categoriesHeld = new Set(portfolio.holdings.map((h) => ASSET_MAP[h.symbol]?.category));
  const lessonsDone = kid.lessonsDone.length;
  return [
    { id: 'first', emoji: '🛒', name: 'קנייה ראשונה', desc: 'קניתם את ההשקעה הראשונה', earned: buys.length > 0 },
    { id: 'diverse', emoji: '🧺', name: 'סל מגוון', desc: 'מחזיקים 5 השקעות שונות בבת אחת', earned: portfolio.holdings.length >= 5 },
    { id: 'sectors', emoji: '🌈', name: 'פיזור חכם', desc: 'השקעות מ-3 תחומים שונים', earned: categoriesHeld.size >= 3 },
    { id: 'crypto', emoji: '🪙', name: 'חוקרי קריפטו', desc: 'קניתם מטבע קריפטו', earned: buys.some((t) => ASSET_MAP[t.symbol]?.category === 'crypto') },
    { id: 'israel', emoji: '💙', name: 'כחול-לבן', desc: 'השקעתם בישראל', earned: buys.some((t) => ASSET_MAP[t.symbol]?.il) },
    { id: 'index', emoji: '📊', name: 'סל של חברות', desc: 'השקעתם במדד', earned: buys.some((t) => ASSET_MAP[t.symbol]?.category === 'index') },
    { id: 'commodities', emoji: '🥇', name: 'ציידי אוצרות', desc: 'השקעתם במשאב כמו זהב או נפט', earned: buys.some((t) => ASSET_MAP[t.symbol]?.category === 'commodities') },
    { id: 'bonds', emoji: '🏛️', name: 'מלווים למדינה', desc: 'השקעתם באג"ח של מדינה', earned: buys.some((t) => ASSET_MAP[t.symbol]?.category === 'bonds') },
    { id: 'green', emoji: '📈', name: 'בירוק!', desc: 'התיק שווה יותר מהסכום ההתחלתי', earned: portfolio.profit > 0.5 },
    { id: 'seller', emoji: '💰', name: 'מכירה ברווח', desc: 'מכרתם השקעה ברווח', earned: txs.some((t) => t.side === 'sell' && t.profit > 0) },
    { id: 'patient', emoji: '🐢', name: 'משקיעים סבלניים', desc: 'במשחק כבר 30 יום', earned: Date.now() - kid.createdAt >= 30 * DAY },
    { id: 'student', emoji: '🎓', name: 'סקרנים', desc: 'סיימתם 3 שיעורים', earned: lessonsDone >= 3 },
    { id: 'scholar', emoji: '🧠', name: 'מומחי השקעות', desc: 'סיימתם את כל השיעורים', earned: lessonsDone >= LESSONS.length },
    { id: 'streak7', emoji: '🔥', name: 'רצף שבועי', desc: 'פתחתם תיבה 7 ימים ברצף', earned: (kid.bestStreak || 0) >= 7 },
    { id: 'chests10', emoji: '🎁', name: 'אספני תיבות', desc: 'פתחתם 10 תיבות יומיות', earned: (kid.chestsOpened || 0) >= 10 },
  ];
}
