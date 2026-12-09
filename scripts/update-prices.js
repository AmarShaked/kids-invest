// מושך מחירים מ-Yahoo Finance וכותב את public/data/prices.json
// רץ ב-GitHub Actions פעמיים ביום (ראו .github/workflows/pages.yml), ואפשר גם מקומית: npm run update-prices
//
// אם חלק מהמחירים לא הגיעו - משתמשים בקובץ הקודם (מקומי, או מהאתר החי לפי PREV_PRICES_URL),
// כדי שתקלה רגעית ב-Yahoo לא תשאיר את האתר בלי מחירים.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ASSETS } from '../public/js/assets.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'public', 'data', 'prices.json');
const UPDATE_TIMES = ['10:00', '23:30'];
const HOSTS = ['https://query1.finance.yahoo.com', 'https://query2.finance.yahoo.com'];
// שערי מטבע לשקל: דולר (מניות אמריקאיות, קריפטו, אג"ח ארה"ב) ואירו (אג"ח גרמניה)
const FX_SYMBOLS = { USD: 'ILS=X', EUR: 'EURILS=X' };

async function fetchChart(symbol, range, interval = '1d') {
  let lastErr;
  for (let attempt = 0; attempt < 2; attempt++) {
    for (const host of HOSTS) {
      try {
        const res = await fetch(`${host}/v8/finance/chart/${encodeURIComponent(symbol)}?range=${range}&interval=${interval}`, {
          headers: { 'User-Agent': 'Mozilla/5.0 (compatible; kids-invest/1.0)' },
          signal: AbortSignal.timeout(20000),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const r = (await res.json())?.chart?.result?.[0];
        if (!r?.meta?.regularMarketPrice || !r.timestamp) throw new Error('no data');
        return r;
      } catch (err) {
        lastErr = err;
      }
    }
    await new Promise((ok) => setTimeout(ok, 2000));
  }
  throw new Error(`${symbol}: ${lastErr?.message}`);
}

// מניות בת"א נסחרות באגורות (ILA); קפה, חיטה ומיץ תפוזים - בסנטים של דולר (USX).
// rate = שער המטבע בשקלים (לדולר/אירו)
const fxCurrency = (currency) => (currency === 'USX' ? 'USD' : currency);
function toIls(price, currency, rate) {
  if (currency === 'ILA') return price / 100;
  if (currency === 'ILS') return price;
  if (currency === 'USX' && rate) return (price / 100) * rate;
  if (FX_SYMBOLS[currency] && rate) return price * rate;
  throw new Error(`unsupported currency ${currency}`);
}

const r6 = (n) => Number(n.toPrecision(6));

async function loadPrevious() {
  try {
    return JSON.parse(fs.readFileSync(OUT, 'utf8'));
  } catch { /* אין קובץ מקומי */ }
  if (process.env.PREV_PRICES_URL) {
    try {
      const res = await fetch(process.env.PREV_PRICES_URL, { signal: AbortSignal.timeout(15000) });
      if (res.ok) return await res.json();
    } catch { /* האתר עוד לא קיים */ }
  }
  return null;
}

// ---------- האם בכלל צריך לעדכן? ----------
// GitHub לא תמיד מריץ משימות מתוזמנות בזמן (לפעמים מדלג). לכן יש ריצות גיבוי,
// ובריצה מתוזמנת (ONLY_IF_STALE=1) מעדכנים רק אם מאז העדכון האחרון עברה שעת עדכון.
const TZ = 'Asia/Jerusalem';
function tzParts(ts) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: TZ, year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', hourCycle: 'h23',
  }).formatToParts(new Date(ts)).map((x) => [x.type, Number(x.value)]));
  return { y: p.year, mo: p.month, d: p.day };
}
// שעה בישראל -> חותמת זמן (כולל שעון קיץ)
function zonedToUtc(y, mo, d, h, mi) {
  const target = Date.UTC(y, mo - 1, d, h, mi);
  let guess = target;
  for (let i = 0; i < 2; i++) {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
      timeZone: TZ, year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', hourCycle: 'h23',
    }).formatToParts(new Date(guess)).map((x) => [x.type, Number(x.value)]));
    guess -= Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - target;
  }
  return guess;
}
function lastScheduledTime(now = Date.now()) {
  let latest = 0;
  for (const back of [0, 1]) {
    const { y, mo, d } = tzParts(now - back * 864e5);
    for (const t of UPDATE_TIMES) {
      const [h, mi] = t.split(':').map(Number);
      const ts = zonedToUtc(y, mo, d, h, mi);
      if (ts <= now && ts > latest) latest = ts;
    }
  }
  return latest;
}
function setOutput(key, value) {
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `${key}=${value}\n`);
}

async function main() {
  const prev = await loadPrevious();
  const now = Date.now();

  if (process.env.ONLY_IF_STALE && prev?.updatedAt >= lastScheduledTime(now)) {
    console.log(`Prices are already fresh (${new Date(prev.updatedAt).toISOString()}) - nothing to do`);
    setOutput('skip', 'true');
    return;
  }
  setOutput('skip', 'false');

  // לכל מטבע: השער העדכני + היסטוריה (כדי להמיר את הגרף לפי השער של אותו יום)
  const fx = {};
  for (const [cur, symbol] of Object.entries(FX_SYMBOLS)) {
    fx[cur] = { rate: prev?.fx?.[cur] ?? (cur === 'USD' ? prev?.usdIls : null), points: [] };
    try {
      const c = await fetchChart(symbol, '6mo');
      fx[cur].rate = c.meta.regularMarketPrice;
      fx[cur].points = c.timestamp.map((t, i) => [t * 1000, c.indicators.quote[0].close[i]]).filter(([, v]) => v);
    } catch (err) {
      console.warn('[fx]', err.message);
    }
  }
  if (!fx.USD.rate) throw new Error('אין שער דולר');
  const rateNow = (cur) => fx[cur]?.rate;
  const rateAt = (cur, ts) => {
    const f = fx[cur];
    if (!f) return undefined;
    let v = f.points[0]?.[1] ?? f.rate;
    for (const [t, rate] of f.points) {
      if (t > ts) break;
      v = rate;
    }
    return v;
  };
  const usdIls = fx.USD.rate;

  const out = {
    updatedAt: now,
    usdIls,
    fx: Object.fromEntries(Object.entries(fx).map(([k, v]) => [k, v.rate])),
    updateTimes: UPDATE_TIMES,
    assets: {},
  };
  let fresh = 0;
  const failed = [];

  for (let i = 0; i < ASSETS.length; i += 6) {
    await Promise.all(ASSETS.slice(i, i + 6).map(async (asset) => {
      try {
        // המחיר והשינוי היומי - מהציטוט היומי (בדיוק כמו ש-Yahoo מציג); הגרף - מהיסטוריה של חצי שנה
        const [quote, chart] = await Promise.all([fetchChart(asset.symbol, '1d'), fetchChart(asset.symbol, '6mo')]);
        const { meta } = chart;
        const closes = chart.indicators.quote[0].close;
        const bars = chart.timestamp.map((t, j) => [t, closes[j]]).filter(([, c]) => c != null);
        const day = (sec) => Math.floor((sec + (meta.gmtoffset || 0)) / 86400);
        const lastIsToday = bars.length && day(bars.at(-1)[0]) === day(quote.meta.regularMarketTime);

        const prevClose = quote.meta.chartPreviousClose;
        const native = quote.meta.regularMarketPrice;
        const price = toIls(native, meta.currency, rateNow(fxCurrency(meta.currency)));

        const history = bars.map(([t, c]) => [t * 1000, r6(toIls(c, meta.currency, rateAt(fxCurrency(meta.currency), t * 1000)))]);
        if (lastIsToday) history.pop();
        history.push([now, r6(price)]);

        out.assets[asset.symbol] = {
          price: r6(price),
          native: r6(native),
          currency: meta.currency,
          changePct: prevClose > 0 ? Number((((native - prevClose) / prevClose) * 100).toFixed(3)) : null,
          history,
        };
        fresh++;
      } catch (err) {
        failed.push(asset.symbol);
        console.warn('[prices]', err.message);
        if (prev?.assets?.[asset.symbol]) out.assets[asset.symbol] = prev.assets[asset.symbol];
      }
    }));
  }

  if (!fresh) {
    if (prev) {
      console.warn('No fresh prices at all - keeping the previous file');
      fs.mkdirSync(path.dirname(OUT), { recursive: true });
      fs.writeFileSync(OUT, JSON.stringify(prev));
      return;
    }
    throw new Error('לא התקבלו מחירים');
  }

  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(out));
  const kb = (fs.statSync(OUT).size / 1024).toFixed(0);
  console.log(`prices.json: ${fresh}/${ASSETS.length} fresh, USD/ILS ${usdIls.toFixed(3)}, ${kb}KB${failed.length ? `, kept old: ${failed.join(' ')}` : ''}`);

  await updateLongHistory();
}

// ---------- היסטוריה של 5 שנים (בשביל הגרף הארוך) ----------
// קובץ נפרד שנטען רק כשבוחרים "שנה" או "5 שנים", כדי שהאפליקציה תישאר מהירה.
// מחיר אחד לשבוע (בערך 260 נקודות לכל נכס). הזמן נשמר בימים מאז 1970 (קצר יותר), המחיר בשקלים.
const OUT_LONG = path.join(ROOT, 'public', 'data', 'history-5y.json');

async function loadPreviousLong() {
  try {
    return JSON.parse(fs.readFileSync(OUT_LONG, 'utf8'));
  } catch { /* אין קובץ מקומי */ }
  if (process.env.PREV_HISTORY_URL) {
    try {
      const res = await fetch(process.env.PREV_HISTORY_URL, { signal: AbortSignal.timeout(20000) });
      if (res.ok) return await res.json();
    } catch { /* עוד אין */ }
  }
  return null;
}

async function updateLongHistory() {
  const prev = await loadPreviousLong();
  const r5 = (n) => Number(n.toPrecision(5));

  // שערי מטבע שבועיים ל-5 שנים, כדי להמיר כל שבוע לפי השער של אותו שבוע
  const fxLong = {};
  for (const [cur, symbol] of Object.entries(FX_SYMBOLS)) {
    try {
      const c = await fetchChart(symbol, '5y', '1wk');
      fxLong[cur] = c.timestamp.map((t, i) => [t * 1000, c.indicators.quote[0].close[i]]).filter(([, v]) => v);
    } catch (err) {
      console.warn('[fx-5y]', err.message);
      fxLong[cur] = [];
    }
  }
  const rateAtLong = (cur, ts) => {
    const pts = fxLong[cur];
    if (!pts?.length) return undefined;
    let v = pts[0][1];
    for (const [t, rate] of pts) {
      if (t > ts) break;
      v = rate;
    }
    return v;
  };

  const out = { updatedAt: Date.now(), interval: '1wk', assets: {} };
  const failed = [];
  for (let i = 0; i < ASSETS.length; i += 6) {
    await Promise.all(ASSETS.slice(i, i + 6).map(async (asset) => {
      try {
        const chart = await fetchChart(asset.symbol, '5y', '1wk');
        const cur = chart.meta.currency;
        const closes = chart.indicators.quote[0].close;
        out.assets[asset.symbol] = chart.timestamp
          .map((t, j) => [t, closes[j]])
          .filter(([, c]) => c != null)
          .map(([t, c]) => [Math.round((t * 1000) / 864e5), r5(toIls(c, cur, rateAtLong(fxCurrency(cur), t * 1000)))]);
      } catch (err) {
        failed.push(asset.symbol);
        if (prev?.assets?.[asset.symbol]) out.assets[asset.symbol] = prev.assets[asset.symbol];
      }
    }));
  }
  if (!Object.keys(out.assets).length) {
    console.warn('No 5-year history at all - keeping the previous file');
    if (prev) fs.writeFileSync(OUT_LONG, JSON.stringify(prev));
    return;
  }
  fs.writeFileSync(OUT_LONG, JSON.stringify(out));
  const kb = (fs.statSync(OUT_LONG).size / 1024).toFixed(0);
  console.log(`history-5y.json: ${ASSETS.length - failed.length}/${ASSETS.length} fresh, ${kb}KB${failed.length ? `, kept old: ${failed.join(' ')}` : ''}`);
}

main().catch((err) => {
  console.error('failed:', err.message);
  process.exit(1);
});
