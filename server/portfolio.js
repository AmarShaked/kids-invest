import { db } from './db.js';
import { ASSET_MAP } from './assets.js';
import { STARTING_CASH } from './config.js';

export function getQuoteMap() {
  return Object.fromEntries(db.prepare('SELECT * FROM quotes').all().map((q) => [q.symbol, q]));
}

export function portfolioOf(user, quotes = getQuoteMap()) {
  const rows = db.prepare('SELECT symbol, quantity, cost FROM holdings WHERE user_id = ?').all(user.id);
  const holdings = rows
    .filter((h) => ASSET_MAP[h.symbol])
    .map((h) => {
      const q = quotes[h.symbol];
      const price = q?.price ?? 0;
      const value = h.quantity * price;
      return {
        symbol: h.symbol,
        quantity: h.quantity,
        cost: h.cost,
        price,
        value,
        profit: value - h.cost,
        profitPct: h.cost > 0 ? ((value - h.cost) / h.cost) * 100 : 0,
        changePct: q?.change_pct ?? null,
      };
    })
    .sort((a, b) => b.value - a.value);

  const investedValue = holdings.reduce((s, h) => s + h.value, 0);
  const total = user.cash + investedValue;
  return {
    cash: user.cash,
    investedValue,
    total,
    startingCash: STARTING_CASH,
    profit: total - STARTING_CASH,
    profitPct: ((total - STARTING_CASH) / STARTING_CASH) * 100,
    holdings,
  };
}

export function allUserValues() {
  return db.prepare(`
    SELECT u.id, u.name, u.avatar, u.group_code,
           u.cash + COALESCE(SUM(h.quantity * q.price), 0) AS value,
           COUNT(h.symbol) AS assets
    FROM users u
    LEFT JOIN holdings h ON h.user_id = u.id
    LEFT JOIN quotes q ON q.symbol = h.symbol
    GROUP BY u.id
  `).all();
}
