// הגדרות כלליות - אפשר לשנות דרך משתני סביבה
export const PORT = Number(process.env.PORT || 3000);
export const STARTING_CASH = Number(process.env.STARTING_CASH || 10000);
export const TIMEZONE = process.env.TIMEZONE || 'Asia/Jerusalem';
// פעמיים ביום: בבוקר (בורסת ת"א + קריפטו) ובלילה אחרי סגירת וול סטריט
export const UPDATE_TIMES = (process.env.PRICE_UPDATE_TIMES || '10:00,23:30')
  .split(',')
  .map((t) => t.trim())
  .filter(Boolean);
export const ADMIN_KEY = process.env.ADMIN_KEY || '';
export const DB_PATH = process.env.DB_PATH || 'data/kids-invest.db';
