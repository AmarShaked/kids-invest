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
const FX_SYMBOL = 'ILS=X';

async function fetchChart(symbol, range) {
  let lastErr;
  for (let attempt = 0; attempt < 2; attempt++) {
    for (const host of HOSTS) {
      try {
        const res = await fetch(`${host}/v8/finance/chart/${encodeURIComponent(symbol)}?range=${range}&interval=1d`, {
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

// מניות בת"א נסחרות באגורות (ILA)
function toIls(price, currency, usdIls) {
  if (currency === 'USD') return price * usdIls;
  if (currency === 'ILA') return price / 100;
  if (currency === 'ILS') return price;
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

async function main() {
  const prev = await loadPrevious();
  const now = Date.now();

  let fxPoints = [];
  let usdIls = prev?.usdIls;
  try {
    const fx = await fetchChart(FX_SYMBOL, '6mo');
    usdIls = fx.meta.regularMarketPrice;
    fxPoints = fx.timestamp.map((t, i) => [t * 1000, fx.indicators.quote[0].close[i]]).filter(([, v]) => v);
  } catch (err) {
    console.warn('[fx]', err.message);
  }
  if (!usdIls) throw new Error('אין שער דולר');
  const fxAt = (ts) => {
    let v = fxPoints[0]?.[1] ?? usdIls;
    for (const [t, rate] of fxPoints) {
      if (t > ts) break;
      v = rate;
    }
    return v;
  };

  const out = { updatedAt: now, usdIls, updateTimes: UPDATE_TIMES, assets: {} };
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
        const price = toIls(native, meta.currency, usdIls);

        const history = bars.map(([t, c]) => [t * 1000, r6(toIls(c, meta.currency, fxAt(t * 1000)))]);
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
}

main().catch((err) => {
  console.error('failed:', err.message);
  process.exit(1);
});
