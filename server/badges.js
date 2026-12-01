import { db } from './db.js';
import { ASSET_MAP } from './assets.js';
import { LESSONS } from './lessons.js';

const DAY = 24 * 60 * 60 * 1000;

export function computeBadges(user, portfolio) {
  const txs = db.prepare('SELECT side, symbol, profit FROM transactions WHERE user_id = ?').all(user.id);
  const lessonsDone = db.prepare('SELECT COUNT(*) AS n FROM lessons_done WHERE user_id = ?').get(user.id).n;
  const buys = txs.filter((t) => t.side === 'buy');
  const categoriesHeld = new Set(portfolio.holdings.map((h) => ASSET_MAP[h.symbol]?.category));

  return [
    { id: 'first', emoji: '🛒', name: 'קנייה ראשונה', desc: 'קניתם את ההשקעה הראשונה', earned: buys.length > 0 },
    { id: 'diverse', emoji: '🧺', name: 'סל מגוון', desc: 'מחזיקים 5 השקעות שונות בבת אחת', earned: portfolio.holdings.length >= 5 },
    { id: 'sectors', emoji: '🌈', name: 'פיזור חכם', desc: 'השקעות מ-3 תחומים שונים', earned: categoriesHeld.size >= 3 },
    { id: 'crypto', emoji: '🪙', name: 'חוקרי קריפטו', desc: 'קניתם מטבע קריפטו', earned: buys.some((t) => ASSET_MAP[t.symbol]?.category === 'crypto') },
    { id: 'israel', emoji: '🇮🇱', name: 'כחול-לבן', desc: 'השקעתם בחברה ישראלית', earned: buys.some((t) => ASSET_MAP[t.symbol]?.category === 'israel') },
    { id: 'green', emoji: '📈', name: 'בירוק!', desc: 'התיק שווה יותר מהסכום ההתחלתי', earned: portfolio.profit > 0.5 },
    { id: 'seller', emoji: '💰', name: 'מכירה ברווח', desc: 'מכרתם השקעה ברווח', earned: txs.some((t) => t.side === 'sell' && t.profit > 0) },
    { id: 'patient', emoji: '🐢', name: 'משקיעים סבלניים', desc: 'במשחק כבר 30 יום', earned: Date.now() - user.created_at >= 30 * DAY },
    { id: 'student', emoji: '🎓', name: 'סקרנים', desc: 'סיימתם 3 שיעורים', earned: lessonsDone >= 3 },
    { id: 'scholar', emoji: '🧠', name: 'מומחי השקעות', desc: 'סיימתם את כל השיעורים', earned: lessonsDone >= LESSONS.length },
  ];
}
