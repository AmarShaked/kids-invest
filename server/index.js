import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { db, tx, getMeta } from './db.js';
import { ASSETS, ASSET_MAP, CATEGORIES } from './assets.js';
import { LESSONS, LESSON_MAP } from './lessons.js';
import { PORT, STARTING_CASH, UPDATE_TIMES, ADMIN_KEY, TIMEZONE } from './config.js';
import { startScheduler, updatePrices, ensureFresh, isUpdateDue } from './prices.js';
import { portfolioOf, getQuoteMap, allUserValues } from './portfolio.js';
import { computeBadges } from './badges.js';
import { signup, login, logout, authOptional, authRequired, HttpError, AVATARS } from './auth.js';

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '10kb' }));

const publicDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
app.use(express.static(publicDir, { maxAge: '1h' }));

// בכל בקשה בודקים אם המחירים ישנים (שימושי כשהשרת "נרדם")
app.use('/api', (_req, _res, next) => {
  ensureFresh();
  next();
});

const wrap = (fn) => (req, res) => {
  try {
    const result = fn(req, res);
    if (result instanceof Promise) {
      result.then((data) => res.json(data)).catch((err) => sendError(res, err));
    } else {
      res.json(result);
    }
  } catch (err) {
    sendError(res, err);
  }
};

function sendError(res, err) {
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
  console.error(err);
  res.status(500).json({ error: 'אופס, משהו השתבש. נסו שוב' });
}

const round2 = (n) => Math.round(n * 100) / 100;

function priceInfo() {
  return {
    lastUpdate: Number(getMeta('last_update') || 0) || null,
    updateTimes: UPDATE_TIMES,
    timezone: TIMEZONE,
    usdIls: Number(getMeta('usd_ils') || 0) || null,
  };
}

function publicUser(u) {
  return { id: u.id, name: u.name, avatar: u.avatar, groupCode: u.group_code, createdAt: u.created_at };
}

// ---------- כללי ----------
app.get('/api/config', wrap(() => ({
  startingCash: STARTING_CASH,
  avatars: AVATARS,
  categories: CATEGORIES,
  ...priceInfo(),
})));

app.get('/api/health', wrap(() => ({ ok: true, ...priceInfo() })));

// "שעון מעורר": משימה מתוזמנת ב-GitHub קוראת לכאן אחרי 10:00 ו-23:30 כדי להעיר את השרת.
// מעדכן רק אם באמת הגיע הזמן, ולכן בטוח שזה פתוח לכולם.
app.get('/api/tick', wrap(async () => {
  let updated = false;
  if (isUpdateDue()) {
    await updatePrices();
    updated = true;
  }
  return { ok: true, updated, ...priceInfo() };
}));

// ---------- משתמשים ----------
app.post('/api/signup', wrap((req) => ({ token: signup(req.body || {}) })));
app.post('/api/login', wrap((req) => ({ token: login(req.body || {}) })));
app.post('/api/logout', authRequired, wrap((req) => {
  logout(req.token);
  return { ok: true };
}));

app.get('/api/me', authRequired, wrap((req) => {
  const user = req.user;
  const portfolio = portfolioOf(user);
  const snapshots = db.prepare('SELECT ts, value FROM snapshots WHERE user_id = ? ORDER BY ts').all(user.id);
  const transactions = db.prepare(`
    SELECT symbol, side, quantity, price, total, profit, created_at AS ts
    FROM transactions WHERE user_id = ? ORDER BY id DESC LIMIT 30`).all(user.id);
  const realized = db.prepare("SELECT COALESCE(SUM(profit), 0) AS p FROM transactions WHERE user_id = ? AND side = 'sell'").get(user.id).p;
  const lessonsDone = db.prepare('SELECT lesson_id FROM lessons_done WHERE user_id = ?').all(user.id).map((r) => r.lesson_id);
  return {
    user: publicUser(user),
    portfolio: { ...portfolio, realizedProfit: realized },
    snapshots,
    transactions,
    badges: computeBadges(user, portfolio),
    lessonsDone,
    ...priceInfo(),
  };
}));

// ---------- שוק ----------
app.get('/api/market', wrap(() => {
  const quotes = getQuoteMap();
  const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const weekStmt = db.prepare('SELECT price FROM prices WHERE symbol = ? AND ts <= ? ORDER BY ts DESC LIMIT 1');
  const sparkStmt = db.prepare('SELECT price FROM prices WHERE symbol = ? AND ts >= ? ORDER BY ts');
  const monthAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;
  return {
    categories: CATEGORIES,
    assets: ASSETS.map((a) => {
      const q = quotes[a.symbol];
      const weekPrice = weekStmt.get(a.symbol, weekAgo)?.price;
      return {
        ...a,
        price: q?.price ?? null,
        changePct: q?.change_pct ?? null,
        weekChangePct: q && weekPrice ? ((q.price - weekPrice) / weekPrice) * 100 : null,
        spark: sparkStmt.all(a.symbol, monthAgo).map((r) => r.price),
      };
    }),
    ...priceInfo(),
  };
}));

app.get('/api/asset/:symbol', authOptional, wrap((req) => {
  const asset = ASSET_MAP[req.params.symbol];
  if (!asset) throw new HttpError(404, 'לא מצאנו את החברה הזאת');
  const q = db.prepare('SELECT * FROM quotes WHERE symbol = ?').get(asset.symbol);
  const history = db.prepare('SELECT ts, price FROM prices WHERE symbol = ? ORDER BY ts').all(asset.symbol);
  let holding = null;
  let cash = null;
  if (req.user) {
    holding = portfolioOf(req.user).holdings.find((h) => h.symbol === asset.symbol) || null;
    cash = req.user.cash;
  }
  return {
    asset: { ...asset, categoryName: CATEGORIES[asset.category].name },
    price: q?.price ?? null,
    priceNative: q?.price_native ?? null,
    currency: q?.currency ?? null,
    changePct: q?.change_pct ?? null,
    history,
    holding,
    cash,
    ...priceInfo(),
  };
}));

// ---------- קנייה ומכירה ----------
// אפשר לקנות לפי סכום בשקלים (ידידותי לילדים) - כולל חלקי מניה
app.post('/api/trade', authRequired, wrap((req) => {
  const { symbol, side, amount, all } = req.body || {};
  const asset = ASSET_MAP[symbol];
  if (!asset) throw new HttpError(404, 'לא מצאנו את החברה הזאת');
  if (side !== 'buy' && side !== 'sell') throw new HttpError(400, 'פעולה לא מוכרת');
  const q = db.prepare('SELECT price FROM quotes WHERE symbol = ?').get(symbol);
  if (!q) throw new HttpError(503, 'עוד אין מחיר לנכס הזה. נסו שוב מאוחר יותר');
  const price = q.price;

  return tx(() => {
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
    const holding = db.prepare('SELECT * FROM holdings WHERE user_id = ? AND symbol = ?').get(user.id, symbol);
    const now = Date.now();

    if (side === 'buy') {
      let total = all ? Math.floor(user.cash * 100) / 100 : round2(Number(amount));
      if (!Number.isFinite(total) || total < 1) throw new HttpError(400, 'הסכום המינימלי לקנייה הוא 1 ₪');
      if (total > user.cash + 0.001) throw new HttpError(400, 'אין מספיק כסף בקופה 🙈');
      const quantity = total / price;
      db.prepare('UPDATE users SET cash = ? WHERE id = ?').run(round2(user.cash - total), user.id);
      db.prepare(`
        INSERT INTO holdings (user_id, symbol, quantity, cost) VALUES (?, ?, ?, ?)
        ON CONFLICT(user_id, symbol) DO UPDATE SET quantity = quantity + excluded.quantity, cost = cost + excluded.cost`)
        .run(user.id, symbol, quantity, total);
      db.prepare('INSERT INTO transactions (user_id, symbol, side, quantity, price, total, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(user.id, symbol, 'buy', quantity, price, total, now);
      return { ok: true, side, quantity, price, total, cash: round2(user.cash - total) };
    }

    if (!holding) throw new HttpError(400, 'אין לכם את הנכס הזה');
    const holdingValue = holding.quantity * price;
    let quantity;
    if (all || Number(amount) >= holdingValue - 0.01) {
      quantity = holding.quantity;
    } else {
      const total = Number(amount);
      if (!Number.isFinite(total) || total < 1) throw new HttpError(400, 'הסכום המינימלי למכירה הוא 1 ₪');
      quantity = total / price;
    }
    const total = round2(quantity * price);
    const costPart = holding.cost * (quantity / holding.quantity);
    const profit = round2(total - costPart);
    const left = holding.quantity - quantity;
    if (left < 1e-9) {
      db.prepare('DELETE FROM holdings WHERE user_id = ? AND symbol = ?').run(user.id, symbol);
    } else {
      db.prepare('UPDATE holdings SET quantity = ?, cost = ? WHERE user_id = ? AND symbol = ?')
        .run(left, holding.cost - costPart, user.id, symbol);
    }
    db.prepare('UPDATE users SET cash = ? WHERE id = ?').run(round2(user.cash + total), user.id);
    db.prepare('INSERT INTO transactions (user_id, symbol, side, quantity, price, total, profit, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(user.id, symbol, 'sell', quantity, price, total, profit, now);
    return { ok: true, side, quantity, price, total, profit, cash: round2(user.cash + total) };
  });
}));

// ---------- טבלת המובילים ----------
app.get('/api/leaderboard', authOptional, wrap((req) => {
  const group = typeof req.query.group === 'string' ? req.query.group.trim().toUpperCase() : '';
  const rows = allUserValues()
    .filter((u) => !group || u.group_code === group)
    .sort((a, b) => b.value - a.value || a.id - b.id)
    .map((u, i) => ({
      rank: i + 1,
      id: u.id,
      name: u.name,
      avatar: u.avatar,
      value: u.value,
      profitPct: ((u.value - STARTING_CASH) / STARTING_CASH) * 100,
      assets: u.assets,
      me: req.user?.id === u.id,
    }));
  return {
    group: group || null,
    totalPlayers: rows.length,
    top: rows.slice(0, 50),
    me: rows.find((r) => r.me) || null,
    ...priceInfo(),
  };
}));

// ---------- שיעורים ----------
app.get('/api/lessons', wrap(() => ({
  lessons: LESSONS.map(({ quiz, ...l }) => ({ ...l, quiz: { question: quiz.question, options: quiz.options } })),
})));

app.post('/api/lessons/:id/answer', authRequired, wrap((req) => {
  const lesson = LESSON_MAP[req.params.id];
  if (!lesson) throw new HttpError(404, 'שיעור לא נמצא');
  const correct = Number(req.body?.answer) === lesson.quiz.correct;
  if (correct) {
    db.prepare('INSERT OR IGNORE INTO lessons_done (user_id, lesson_id, ts) VALUES (?, ?, ?)').run(req.user.id, lesson.id, Date.now());
  }
  return { correct, correctAnswer: correct ? lesson.quiz.correct : null };
}));

// ---------- ניהול ----------
app.post('/api/admin/update-prices', wrap(async (req) => {
  if (!ADMIN_KEY || req.get('x-admin-key') !== ADMIN_KEY) throw new HttpError(403, 'אין הרשאה');
  return updatePrices();
}));

app.use('/api', (_req, res) => res.status(404).json({ error: 'לא נמצא' }));
app.get('*', (_req, res) => res.sendFile(path.join(publicDir, 'index.html')));

app.listen(PORT, () => {
  console.log(`💰 משקיעון רץ על http://localhost:${PORT}`);
  startScheduler();
});
