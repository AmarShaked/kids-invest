// עדכון מחירים ידני / מתוזמן חיצונית (למשל cron של המערכת):  npm run update-prices
import { updatePrices } from '../server/prices.js';

try {
  const result = await updatePrices();
  console.log('done', result);
  process.exit(0);
} catch (err) {
  console.error('failed:', err.message);
  process.exit(1);
}
