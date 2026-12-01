// רשימת החברות והמטבעות שהילדים יכולים לקנות.
// symbol = הסימול ב-Yahoo Finance. להוספת חברה - פשוט מוסיפים שורה.

export const CATEGORIES = {
  food: { name: 'אוכל ומשקאות', emoji: '🍔' },
  tech: { name: 'טכנולוגיה', emoji: '💻' },
  fun: { name: 'משחקים ובידור', emoji: '🎮' },
  fashion: { name: 'אופנה וספורט', emoji: '👟' },
  cars: { name: 'רכב', emoji: '🚗' },
  israel: { name: 'חברות ישראליות', emoji: '🇮🇱' },
  crypto: { name: 'קריפטו', emoji: '🪙' },
};

export const ASSETS = [
  // אוכל ומשקאות
  { symbol: 'KO', name: 'קוקה-קולה', emoji: '🥤', category: 'food', color: '#e61d2b',
    about: 'החברה שמייצרת את קוקה-קולה, ספרייט ופאנטה. המשקאות שלה נמכרים כמעט בכל מדינה בעולם.' },
  { symbol: 'PEP', name: 'פפסיקו', emoji: '🥨', category: 'food', color: '#1f5fbf',
    about: 'לא רק פפסי! פפסיקו מייצרת גם חטיפים כמו דוריטוס, צ׳יטוס ולייז.' },
  { symbol: 'MCD', name: 'מקדונלד׳ס', emoji: '🍔', category: 'food', color: '#ffbc0d',
    about: 'רשת ההמבורגרים הגדולה בעולם, עם עשרות אלפי סניפים בכל העולם.' },
  { symbol: 'SBUX', name: 'סטארבקס', emoji: '☕', category: 'food', color: '#00704a',
    about: 'רשת בתי הקפה הכי מפורסמת בעולם - קפה, שייקים ועוגיות.' },
  { symbol: 'HSY', name: 'הרשי', emoji: '🍫', category: 'food', color: '#5b3a29',
    about: 'יצרנית שוקולד אמריקאית ענקית - שוקולד הרשיז, ריסס ועוד הרבה ממתקים.' },
  { symbol: 'MDLZ', name: 'מונדלז', emoji: '🍪', category: 'food', color: '#4f2170',
    about: 'אוראו, מילקה וטובלרון - כולם שייכים למונדלז!' },
  { symbol: 'NSRGY', name: 'נסטלה', emoji: '🥣', category: 'food', color: '#7a9cb8',
    about: 'חברת המזון הגדולה בעולם: נסקוויק, קיטקט ודגני בוקר. נסטלה היא גם הבעלים של אסם - כן, של הבמבה!' },

  // טכנולוגיה
  { symbol: 'AAPL', name: 'אפל', emoji: '🍎', category: 'tech', color: '#555555',
    about: 'החברה של האייפון, האייפד, המק והאיירפודס.' },
  { symbol: 'MSFT', name: 'מיקרוסופט', emoji: '🪟', category: 'tech', color: '#00a4ef',
    about: 'ווינדוס, אקסבוקס וגם מיינקראפט - כולם של מיקרוסופט.' },
  { symbol: 'GOOGL', name: 'גוגל', emoji: '🔎', category: 'tech', color: '#4285f4',
    about: 'מנוע החיפוש הכי גדול בעולם, וגם יוטיוב ומערכת ההפעלה אנדרואיד.' },
  { symbol: 'AMZN', name: 'אמזון', emoji: '📦', category: 'tech', color: '#ff9900',
    about: 'החנות האינטרנטית הענקית ששולחת חבילות לכל העולם.' },
  { symbol: 'META', name: 'מטא', emoji: '📱', category: 'tech', color: '#0866ff',
    about: 'החברה של אינסטגרם, ווטסאפ ופייסבוק.' },
  { symbol: 'NVDA', name: 'אנבידיה', emoji: '🤖', category: 'tech', color: '#76b900',
    about: 'מייצרת כרטיסים גרפיים למחשבי גיימינג ושבבים שמפעילים בינה מלאכותית.' },

  // משחקים ובידור
  { symbol: 'DIS', name: 'דיסני', emoji: '🏰', category: 'fun', color: '#113ccf',
    about: 'מיקי מאוס, פרוזן, מארוול, פיקסאר ומלחמת הכוכבים - וגם פארקי השעשועים של דיסני.' },
  { symbol: 'NFLX', name: 'נטפליקס', emoji: '🎬', category: 'fun', color: '#e50914',
    about: 'שירות הסטרימינג של סרטים וסדרות שאפשר לראות בכל רגע.' },
  { symbol: 'NTDOY', name: 'נינטנדו', emoji: '🍄', category: 'fun', color: '#e60012',
    about: 'החברה היפנית של מריו, זלדה, פוקימון והקונסולה נינטנדו סוויץ׳.' },
  { symbol: 'SONY', name: 'סוני', emoji: '🕹️', category: 'fun', color: '#1e1e1e',
    about: 'החברה של הפלייסטיישן, וגם מצלמות, אוזניות וסרטים.' },
  { symbol: 'RBLX', name: 'רובלוקס', emoji: '🧱', category: 'fun', color: '#e2231a',
    about: 'פלטפורמת המשחקים שבה ילדים בונים משחקים ומשחקים ביחד.' },
  { symbol: 'SPOT', name: 'ספוטיפיי', emoji: '🎵', category: 'fun', color: '#1db954',
    about: 'אפליקציית המוזיקה והפודקאסטים הכי פופולרית בעולם.' },
  { symbol: 'MAT', name: 'מאטל', emoji: '🧸', category: 'fun', color: '#e4002b',
    about: 'חברת הצעצועים של ברבי, הוט ווילס ומשחק הקלפים אונו.' },
  { symbol: 'HAS', name: 'הסברו', emoji: '🎲', category: 'fun', color: '#0047bb',
    about: 'מונופול, נרף, פליי-דו וטרנספורמרס - כולם של הסברו.' },

  // אופנה וספורט
  { symbol: 'NKE', name: 'נייקי', emoji: '👟', category: 'fashion', color: '#111111',
    about: 'חברת נעלי הספורט והבגדים הכי מפורסמת בעולם. Just Do It!' },
  { symbol: 'ADDYY', name: 'אדידס', emoji: '⚽', category: 'fashion', color: '#000000',
    about: 'חברת ספורט גרמנית - נעליים, בגדים וכדורגל. המותג עם שלושת הפסים.' },

  // רכב
  { symbol: 'TSLA', name: 'טסלה', emoji: '🚗', category: 'cars', color: '#cc0000',
    about: 'מייצרת מכוניות חשמליות, סוללות ופאנלים סולאריים.' },

  // חברות ישראליות (נסחרות בבורסה של תל אביב)
  { symbol: 'STRS.TA', name: 'שטראוס', emoji: '🐄', category: 'israel', color: '#d8232a',
    about: 'חברה ישראלית מוכרת: שוקולד פרה, קפה עלית, ממרחים ומוצרי חלב.' },
  { symbol: 'SAE.TA', name: 'שופרסל', emoji: '🛒', category: 'israel', color: '#e3001b',
    about: 'רשת הסופרמרקטים הגדולה בישראל.' },

  // קריפטו
  { symbol: 'BTC-USD', name: 'ביטקוין', emoji: '₿', category: 'crypto', color: '#f7931a',
    about: 'המטבע הדיגיטלי הראשון והמפורסם ביותר. נוצר ב-2009 ויכולים להיות ממנו רק 21 מיליון.' },
  { symbol: 'ETH-USD', name: 'את׳ריום', emoji: '💎', category: 'crypto', color: '#627eea',
    about: 'המטבע הדיגיטלי השני בגודלו. על הרשת שלו בונים אפליקציות ו"חוזים חכמים".' },
  { symbol: 'SOL-USD', name: 'סולנה', emoji: '☀️', category: 'crypto', color: '#9945ff',
    about: 'רשת קריפטו מהירה מאוד, שמתחרה באת׳ריום.' },
  { symbol: 'XRP-USD', name: 'ריפל', emoji: '💧', category: 'crypto', color: '#23292f',
    about: 'מטבע דיגיטלי שנועד להעביר כסף בין מדינות מהר ובזול.' },
  { symbol: 'DOGE-USD', name: 'דוג׳קוין', emoji: '🐕', category: 'crypto', color: '#c2a633',
    about: 'מטבע שהתחיל כבדיחה עם תמונה של כלב! המחיר שלו קופץ מאוד למעלה ולמטה.' },
];

export const ASSET_MAP = Object.fromEntries(ASSETS.map((a) => [a.symbol, a]));
