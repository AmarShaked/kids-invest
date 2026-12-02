// הורדת הלוגואים של כל החברות והמטבעות אל public/logos
//   npm run fetch-logos          - מוריד רק לוגואים חסרים
//   npm run fetch-logos -- --all - מוריד הכל מחדש
// מניות: Financial Modeling Prep (לפי הסימול). קריפטו: CoinGecko (לפי coingeckoId).
// הלוגואים נשמרים בריפו, כך שהאפליקציה לא תלויה בשירות חיצוני והדפדפן של הילדים לא פונה לאתרים אחרים.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ASSETS } from '../public/js/assets.js';

const outDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'logos');
fs.mkdirSync(outDir, { recursive: true });
const all = process.argv.includes('--all');

async function download(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  // PNG מתחיל ב-89 50 4E 47
  if (buf.length < 200 || buf.readUInt32BE(0) !== 0x89504e47) throw new Error('not a PNG');
  return buf;
}

// לנכסים עם logoFile (מדדים, מדינות, בנק הפועלים) יש לוגו שציירנו בעצמנו - לא מורידים
const todo = ASSETS.filter((a) => !a.logoFile && (all || !fs.existsSync(path.join(outDir, `${a.symbol}.png`))));

const cryptoIds = todo.filter((a) => a.coingeckoId).map((a) => a.coingeckoId);
let cryptoImages = {};
if (cryptoIds.length) {
  const res = await fetch(`https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=${cryptoIds.join(',')}`);
  cryptoImages = Object.fromEntries((await res.json()).map((c) => [c.id, c.image]));
}

let failed = 0;
for (const a of todo) {
  const url = a.coingeckoId
    ? cryptoImages[a.coingeckoId]
    : `https://financialmodelingprep.com/image-stock/${encodeURIComponent(a.symbol)}.png`;
  try {
    if (!url) throw new Error('no image url');
    fs.writeFileSync(path.join(outDir, `${a.symbol}.png`), await download(url));
    console.log(`✓ ${a.symbol}`);
  } catch (err) {
    failed++;
    console.warn(`✗ ${a.symbol}: ${err.message} (האפליקציה תציג אימוג׳י במקום)`);
  }
}
console.log(todo.length ? `done, ${todo.length - failed}/${todo.length} downloaded` : 'all logos already exist');
