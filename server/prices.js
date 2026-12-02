// משיכת מחירים מ-Yahoo Finance ועדכון פעמיים ביום
import { db, tx, getMeta, setMeta } from './db.js';
import { ASSETS } from './assets.js';
import { TIMEZONE, UPDATE_TIMES } from './config.js';
import { allUserValues } from './portfolio.js';

const HOSTS = ['https://query1.finance.yahoo.com', 'https://query2.finance.yahoo.com'];
const FX_SYMBOL = 'ILS=X'; // שער דולר-שקל
const RETRY_AFTER_FAIL_MS = 10 * 60 * 1000;

async function fetchChart(symbol, range) {
  let lastErr;
  for (const host of HOSTS) {
    try {
      const url = `${host}/v8/finance/chart/${encodeURIComponent(symbol)}?range=${range}&interval=1d`;
      const res = await fetch(url, {
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; kids-invest/1.0)' },
        signal: AbortSignal.timeout(15000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      const result = json?.chart?.result?.[0];
      if (!result?.meta?.regularMarketPrice) throw new Error('no data');
      return result;
    } catch (err) {
      lastErr = err;
    }
  }
  throw new Error(`${symbol}: ${lastErr?.message}`);
}

// המרה לשקלים. מניות בת"א נסחרות באגורות (ILA)
function toIls(price, currency, usdIls) {
  if (currency === 'USD') return price * usdIls;
  if (currency === 'ILA') return price / 100;
  if (currency === 'ILS') return price;
  throw new Error(`unsupported currency ${currency}`);
}

async function inBatches(items, size, fn) {
  const results = [];
  for (let i = 0; i < items.length; i += size) {
    results.push(...(await Promise.allSettled(items.slice(i, i + size).map(fn))));
  }
  return results;
}

// בפעם הראשונה ממלאים חצי שנה של היסטוריה כדי שיהיו גרפים יפים מההתחלה
async function seedHistory(symbols) {
  if (!symbols.length) return;
  const fx = await fetchChart(FX_SYMBOL, '6mo');
  const fxPoints = fx.timestamp
    .map((t, i) => [t * 1000, fx.indicators.quote[0].close[i]])
    .filter(([, v]) => v);
  const fxAt = (ts) => {
    let v = fxPoints[0][1];
    for (const [t, rate] of fxPoints) {
      if (t > ts) break;
      v = rate;
    }
    return v;
  };

  const insert = db.prepare('INSERT OR IGNORE INTO prices (symbol, ts, price) VALUES (?, ?, ?)');
  const results = await inBatches(symbols, 6, async (symbol) => {
    const chart = await fetchChart(symbol, '6mo');
    const currency = chart.meta.currency;
    const closes = chart.indicators.quote[0].close;
    const rows = chart.timestamp
      .map((t, i) => [t * 1000, closes[i]])
      .filter(([, c]) => c != null)
      .map(([ts, c]) => [ts, toIls(c, currency, fxAt(ts))]);
    tx(() => rows.forEach(([ts, price]) => insert.run(symbol, ts, price)));
    return symbol;
  });
  results.filter((r) => r.status === 'rejected').forEach((r) => console.warn('[history]', r.reason?.message));
}

let running = null;

export function updatePrices() {
  if (running) return running;
  running = doUpdate().finally(() => {
    running = null;
  });
  return running;
}

async function doUpdate() {
  setMeta('last_attempt', Date.now());
  const started = Date.now();

  const missingHistory = ASSETS.map((a) => a.symbol).filter(
    (s) => db.prepare('SELECT COUNT(*) AS n FROM prices WHERE symbol = ?').get(s).n < 5,
  );
  try {
    await seedHistory(missingHistory);
  } catch (err) {
    console.warn('[history] failed:', err.message);
  }

  const fx = await fetchChart(FX_SYMBOL, '1d');
  const usdIls = fx.meta.regularMarketPrice;
  const now = Date.now();

  const results = await inBatches(ASSETS, 6, async (asset) => {
    const { meta } = await fetchChart(asset.symbol, '1d');
    const native = meta.regularMarketPrice;
    const prev = meta.chartPreviousClose;
    return {
      symbol: asset.symbol,
      price: toIls(native, meta.currency, usdIls),
      native,
      currency: meta.currency,
      changePct: prev > 0 ? ((native - prev) / prev) * 100 : null,
    };
  });

  const ok = results.filter((r) => r.status === 'fulfilled').map((r) => r.value);
  results.filter((r) => r.status === 'rejected').forEach((r) => console.warn('[prices]', r.reason?.message));
  if (!ok.length) throw new Error('לא התקבלו מחירים');

  const upsertQuote = db.prepare(`
    INSERT INTO quotes (symbol, price, price_native, currency, change_pct, updated_at)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(symbol) DO UPDATE SET price = excluded.price, price_native = excluded.price_native,
      currency = excluded.currency, change_pct = excluded.change_pct, updated_at = excluded.updated_at`);
  const insertPrice = db.prepare('INSERT OR REPLACE INTO prices (symbol, ts, price) VALUES (?, ?, ?)');
  const insertSnapshot = db.prepare('INSERT OR REPLACE INTO snapshots (user_id, ts, value) VALUES (?, ?, ?)');

  tx(() => {
    for (const q of ok) {
      upsertQuote.run(q.symbol, q.price, q.native, q.currency, q.changePct, now);
      insertPrice.run(q.symbol, now, q.price);
    }
    // צילום מצב של שווי התיק של כל הילדים - בשביל גרף ההתקדמות
    for (const u of allUserValues()) insertSnapshot.run(u.id, now, u.value);
  });

  setMeta('last_update', now);
  setMeta('usd_ils', usdIls);
  console.log(`[prices] updated ${ok.length}/${ASSETS.length} assets (USD/ILS ${usdIls.toFixed(3)}) in ${Date.now() - started}ms`);
  return { updated: ok.length, total: ASSETS.length, usdIls };
}

// ---------- תזמון ----------
// הכלל: אם מאז העדכון האחרון עברה אחת משעות העדכון (10:00 / 23:30 שעון ישראל) - מעדכנים.
// זה עובד גם כשהשרת כבוי רוב הזמן (Fly.io מכבה אותו כשאין משתמשים): ברגע שהוא מתעורר,
// הוא משלים את העדכון שפספס.

function tzParts(ts) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: TIMEZONE, year: 'numeric', month: 'numeric', day: 'numeric',
      hour: 'numeric', minute: 'numeric', hourCycle: 'h23',
    }).formatToParts(new Date(ts)).map((x) => [x.type, Number(x.value)]),
  );
  return { y: p.year, mo: p.month, d: p.day, h: p.hour, mi: p.minute };
}

// שעה מקומית (לפי TIMEZONE) -> חותמת זמן אמיתית, כולל שעון קיץ
function zonedToUtc(y, mo, d, h, mi) {
  const target = Date.UTC(y, mo - 1, d, h, mi);
  let guess = target;
  for (let i = 0; i < 2; i++) {
    const p = tzParts(guess);
    guess -= Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi) - target;
  }
  return guess;
}

// מתי הייתה שעת העדכון האחרונה שכבר עברה
export function lastScheduledTime(now = Date.now()) {
  let latest = 0;
  for (const dayBack of [0, 1]) {
    const p = tzParts(now - dayBack * 864e5);
    for (const t of UPDATE_TIMES) {
      const [h, mi] = t.split(':').map(Number);
      const ts = zonedToUtc(p.y, p.mo, p.d, h, mi);
      if (ts <= now && ts > latest) latest = ts;
    }
  }
  return latest;
}

export function isUpdateDue() {
  return Number(getMeta('last_update') || 0) < lastScheduledTime();
}

export function ensureFresh() {
  const lastAttempt = Number(getMeta('last_attempt') || 0);
  if (isUpdateDue() && Date.now() - lastAttempt > RETRY_AFTER_FAIL_MS) {
    updatePrices().catch((err) => console.error('[prices] update failed:', err.message));
  }
}

export function startScheduler() {
  // בהפעלה הראשונה (בלי מחירים) מושכים מיד
  if (!getMeta('last_update')) setMeta('last_attempt', 0);
  ensureFresh();
  setInterval(ensureFresh, 30_000).unref();
}
