// קלפי משקיעון - סדרה 1: 100 קלפים.
// 32 קלפי "מושגים" (השור, הדוב, כדור השלג...) + 68 קלפים של ההשקעות שבשוק.
// הנתונים על הקלפים (כוח, צמיחה, יציבות, סיכון) מחושבים מ-5 שנים של מחירים אמיתיים.
// הקובץ הזה הוא רק "הקטלוג" והציור - הבעלות על קלפים נשמרת ב-store.js.
import { ASSETS, CATEGORIES } from './assets.js';
import { LESSONS } from './lessons.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = (s) => `<span class="num">${s}</span>`;

export const RARITIES = {
  common: { name: 'רגיל', gems: 1, sell: 5 },
  rare: { name: 'נדיר', gems: 2, sell: 15 },
  epic: { name: 'אפי', gems: 3, sell: 50 },
  legend: { name: 'אגדי', gems: 4, sell: 150 },
};
export const RARITY_KEYS = ['common', 'rare', 'epic', 'legend'];

// ---------- 32 קלפי מושגים ----------
// source: pack = בחבילות ובתיבות · lesson:<id> = מסיימים שיעור · allLessons = כל השיעורים · champion = אלוף השבוע
// s = [צמיחה, יציבות, סיכון] (1-10), power = הכוח (או powerFrom = הכוח של השקעה מהשוק)
const CONCEPTS = [
  { id: 'c-bull', name: 'השור הזהוב', emoji: '🐂', rarity: 'legend', source: 'pack', epi: 'מלך השוק העולה', color: '#f59e0b', fx: 'chart', gold: true, deco: '👑', powerFrom: '^GSPC', s: [6, 8, 2],
    facts: [['📈', 'מחירים שעולים לאורך זמן = "שוק שורי"'], ['🐻', 'היריב שלו הוא הדוב: מחירים שיורדים'], ['🇺🇸', 'הכוח שלו = כל השוק האמריקאי (S&P 500) ב־5 שנים']],
    did: 'השור תוקף עם הקרניים מלמטה למעלה - כמו מחיר שעולה!' },
  { id: 'c-owl', name: 'ינשוף החוכמה', emoji: '🦉', rarity: 'legend', source: 'allLessons', epi: 'סיים את כל השיעורים', color: '#6d28d9', fx: 'stars', deco: '🎓', power: 999, s: [8, 10, 1],
    facts: [['🎓', 'מגיע רק למי שסיים את כל השיעורים'], ['🧠', 'משקיעים חכמים קודם לומדים, ואחר כך קונים'], ['📚', 'ידע הוא ההשקעה הכי משתלמת']],
    did: 'את הקלף הזה אי אפשר למצוא בחבילה!' },
  { id: 'c-trophy', name: 'גביע האלופים', emoji: '🏆', rarity: 'legend', source: 'champion', epi: 'אלוף השבוע', color: '#d97706', fx: 'stars', gold: false, deco: '👑', power: 777, s: [9, 4, 6],
    facts: [['👑', 'מגיע רק לאלופי השבוע'], ['📈', 'הכי הרבה רווח באחוזים בשבוע אחד'], ['🍀', 'בשבוע אחד יש הרבה מזל. לאורך זמן - שיקול דעת']],
    did: 'אפשר לקבל אותו רק בניצחון... או בהחלפה' },
  { id: 'c-bear', name: 'הדוב', emoji: '🐻', rarity: 'epic', source: 'pack', epi: 'שומר השוק היורד', color: '#9f1239', fx: 'chartdown', power: 80, s: [1, 3, 9],
    facts: [['📉', 'מחירים שיורדים לאורך זמן = "שוק דובי"'], ['🐾', 'הדוב מכה עם הכפה מלמעלה למטה'], ['⏳', 'עד היום, אחרי כל דוב הגיע שוב שור']],
    did: 'משקיעים סבלניים לא בורחים מהדוב' },
  { id: 'c-basket', name: 'סל הביצים', emoji: '🧺', rarity: 'epic', source: 'lesson:diversify', epi: 'קסם הפיזור', color: '#16a34a', fx: 'stars', deco: '🥚', power: 300, s: [5, 9, 2],
    facts: [['🥚', 'לא שמים את כל הביצים בסל אחד'], ['🌈', 'כמה חברות מכמה תחומים = פחות סיכון'], ['📊', 'מדד הוא סל מוכן של הרבה חברות']],
    did: 'אם ביצה אחת נשברת - יש עוד הרבה!' },
  { id: 'c-turtle', name: 'הצב הסבלני', emoji: '🐢', rarity: 'epic', source: 'lesson:patience', epi: 'לאט אבל בטוח', color: '#0f766e', fx: 'bubbles', power: 400, s: [6, 9, 2],
    facts: [['⏳', 'מי שמחכה שנים - בדרך כלל מרוויח'], ['😌', 'לא נבהלים מכל ירידה קטנה'], ['🏁', 'הצב ניצח את הארנב במרוץ!']],
    did: 'המשקיעים הגדולים בעולם מחזיקים מניות עשרות שנים' },
  { id: 'c-snowball', name: 'כדור השלג', emoji: '⛄', rarity: 'epic', source: 'lesson:compound', epi: 'ריבית דריבית', color: '#0284c7', fx: 'stars', power: 761, s: [10, 7, 2],
    facts: [['❄️', 'גם הרווחים מתחילים להרוויח'], ['📈', '100 ₪ שגדלים 7% בשנה: אחרי 30 שנה כ־761 ₪'], ['🚀', 'מתחילים מוקדם = הכדור גדל יותר']],
    did: 'כמו כדור שלג שמתגלגל במורד וגדל מעצמו' },
  { id: 'c-dividend', name: 'מכונת הדיבידנד', emoji: '💵', rarity: 'epic', source: 'pack', epi: 'כסף שמגיע לבד', color: '#15803d', fx: 'coins', power: 250, s: [4, 8, 3],
    facts: [['🏭', 'חברות שמרוויחות מחלקות חלק מהרווח'], ['📬', 'הכסף נכנס לבעלי המניות כמה פעמים בשנה'], ['🥤', 'קוקה-קולה מגדילה את הדיבידנד כבר יותר מ־60 שנה']],
    did: 'יש משקיעים שחיים רק מהדיבידנדים' },
  { id: 'c-crystal', name: 'הכדור הבדולח', emoji: '🔮', rarity: 'epic', source: 'pack', epi: 'אף אחד לא יודע', color: '#7c3aed', fx: 'stars', power: '?', s: ['?', '?', '?'],
    facts: [['❓', 'אף אחד לא יודע בוודאות מה יקרה מחר בבורסה'], ['🙅', 'מי שמבטיח רווח בטוח - לא אומר אמת'], ['🧘', 'במקום לנחש - מפזרים ומחכים']],
    did: 'גם המומחים הכי גדולים טועים הרבה' },
  { id: 'c-coaster', name: 'רכבת ההרים', emoji: '🎢', rarity: 'rare', source: 'lesson:ups-downs', epi: 'תנודתיות', color: '#db2777', fx: 'chart', power: 150, s: [5, 1, 10],
    facts: [['⬆️', 'מחירים עולים ויורדים כל יום'], ['🎢', 'מניה "תנודתית" קופצת הרבה למעלה ולמטה'], ['🪙', 'קריפטו היא רכבת ההרים הכי מפחידה']],
    did: 'ביטקוין ירד פעם ביותר מ־60% - ואחר כך עלה שוב' },
  { id: 'c-chain', name: 'הבלוקצ׳יין', emoji: '⛓️', rarity: 'rare', source: 'lesson:crypto', epi: 'המחברת של כולם', color: '#1e40af', fx: 'rings', power: 210, s: [7, 3, 8],
    facts: [['📒', 'רשימה ענקית של כל העסקאות, אצל כולם'], ['🔒', 'אי אפשר למחוק או לשנות מה שנכתב'], ['🪙', 'על זה בנויים ביטקוין ואת׳ריום']],
    did: 'אלפי מחשבים בעולם שומרים עותק של אותה רשימה' },
  { id: 'c-scale', name: 'היצע וביקוש', emoji: '⚖️', rarity: 'rare', source: 'lesson:commodities', epi: 'הסוד של המחיר', color: '#a16207', fx: 'stars', power: 200, s: [5, 5, 5],
    facts: [['☕', 'בצורת בברזיל? פחות קפה - המחיר עולה'], ['🛒', 'הרבה רוצים ומעט יש = יקר'], ['📦', 'הרבה יש ומעט רוצים = זול']],
    did: 'ככה נקבעים גם מחירי המניות - לפי כמה רוצים לקנות ולמכור' },
  { id: 'c-bubble', name: 'הבועה', emoji: '🫧', rarity: 'rare', source: 'pack', epi: 'מתנפחת... ומתפוצצת', color: '#0891b2', fx: 'bubbles', power: 120, s: [9, 1, 10],
    facts: [['🎈', 'כולם קונים רק כי המחיר עולה'], ['💥', 'בסוף הבועה מתפוצצת והמחיר צונח'], ['🌷', 'פעם בהולנד שילמו על פקעת צבעוני כמו על בית!']],
    did: '"בועת הצבעונים" המפורסמת התפוצצה בשנת 1637' },
  { id: 'c-inflation', name: 'האינפלציה', emoji: '🎈', rarity: 'rare', source: 'pack', epi: 'המחירים מתנפחים', color: '#ea580c', fx: 'bubbles', power: 103, s: [3, 4, 6],
    facts: [['🍦', 'גלידה שעלתה פעם 10 ₪ עולה היום יותר'], ['💸', 'כסף שסתם שוכב - קונה פחות עם השנים'], ['📈', 'השקעה עוזרת לכסף לגדול מהר יותר מהמחירים']],
    did: 'בישראל של שנות ה־80 המחירים עלו פי כמה בשנה אחת!' },
  { id: 'c-panic', name: 'הפאניקה', emoji: '😱', rarity: 'rare', source: 'pack', epi: 'מוכרים בבהלה', color: '#b91c1c', fx: 'speed', power: 66, s: [2, 1, 9],
    facts: [['📉', 'השוק יורד וכולם ממהרים למכור'], ['😰', 'מי שמוכר בבהלה - לרוב מוכר בזול'], ['🧊', 'משקיעים טובים שומרים על קור רוח']],
    did: 'הרבה פעמים, אחרי הבהלה המחירים חזרו לעלות' },
  { id: 'c-fomo', name: 'פחד לפספס', emoji: '🏃', rarity: 'rare', source: 'pack', epi: 'כולם קונים - גם אני!', color: '#7c3aed', fx: 'speed', power: 99, s: [8, 2, 9],
    facts: [['😵', '"כולם קנו, גם אני חייב!"'], ['🎢', 'קונים אחרי שהמחיר כבר קפץ'], ['🤔', 'עוצרים ושואלים: למה אני באמת קונה?']],
    did: 'באנגלית קוראים לזה FOMO' },
  { id: 'c-ipo', name: 'ההנפקה', emoji: '🚀', rarity: 'rare', source: 'pack', epi: 'יום ראשון בבורסה', color: '#2563eb', fx: 'stars', power: 180, s: [8, 3, 8],
    facts: [['🔔', 'חברה מוכרת מניות לציבור בפעם הראשונה'], ['💰', 'ככה חברות מגייסות כסף כדי לגדול'], ['🇮🇱', 'מאנדיי ו־וויקס הישראליות הונפקו בניו יורק']],
    did: 'מאז ההנפקה - כל אחד יכול לקנות חתיכה מהחברה' },
  { id: 'c-peak', name: 'שיא כל הזמנים', emoji: '🏔️', rarity: 'rare', source: 'pack', epi: 'הכי גבוה אי פעם', color: '#0369a1', fx: 'chart', power: 250, s: [8, 5, 5],
    facts: [['🏔️', 'המחיר הגבוה ביותר שהיה אי פעם'], ['📈', 'שוק עולה שובר שיאים שוב ושוב'], ['🧗', 'שיא לא אומר שהמחיר חייב לרדת']],
    did: 'באנגלית: All-Time High' },
  { id: 'c-trader', name: 'הסוחר הממהר', emoji: '⚡', rarity: 'rare', source: 'pack', epi: 'קונה ומוכר כל היום', color: '#c2410c', fx: 'speed', power: 50, s: [6, 1, 10],
    facts: [['⏱️', 'קונה בבוקר, מוכר בצהריים'], ['🧾', 'משלם הרבה עמלות ומרווחים'], ['📉', 'רוב הסוחרים הממהרים מפסידים']],
    did: 'מחקרים מראים: רוב מי שסוחר כל יום - מפסיד כסף' },
  { id: 'c-stock', name: 'המניה', emoji: '📜', rarity: 'common', source: 'lesson:stock', epi: 'חתיכה מחברה', color: '#4f46e5', fx: 'stars', power: 100, s: [5, 5, 5],
    facts: [['🍕', 'מניה = חתיכה קטנה מהחברה'], ['💼', 'בעלי המניות הם הבעלים של החברה'], ['📈', 'החברה מצליחה? המניה שווה יותר']],
    did: 'לחברות הגדולות יש מיליארדי מניות' },
  { id: 'c-exchange', name: 'הבורסה', emoji: '🏛️', rarity: 'common', source: 'lesson:exchange', epi: 'השוק של המניות', color: '#334155', fx: 'chart', power: 120, s: [5, 6, 4],
    facts: [['🛒', 'המקום שבו קונים ומוכרים מניות'], ['🇮🇱', 'בתל אביב יש בורסה משלנו'], ['🗽', 'הבורסה הגדולה בעולם נמצאת בניו יורק']],
    did: 'פעם צעקו מחירים באולם. היום הכל במחשב' },
  { id: 'c-paper', name: 'רווח על הנייר', emoji: '📄', rarity: 'common', source: 'lesson:paper-profit', epi: 'עוד לא בכיס', color: '#64748b', fx: 'stars', power: 110, s: [5, 5, 5],
    facts: [['📄', 'המניה עלתה? הרווח עוד "על הנייר"'], ['💵', 'רק כשמוכרים - הרווח באמת בכיס'], ['🔄', 'עד אז המחיר יכול עוד להשתנות']],
    did: 'אותו דבר בהפסד: הוא נהיה אמיתי רק כשמוכרים' },
  { id: 'c-piggy', name: 'הקופה החזירית', emoji: '🐷', rarity: 'common', source: 'lesson:real-money', epi: 'חוסכים קודם', color: '#db2777', fx: 'coins', power: 365, s: [3, 10, 1],
    facts: [['🪙', 'קודם חוסכים, אחר כך משקיעים'], ['🎯', 'חוסכים למטרה: אופניים, מחשב, טיול'], ['🚫', 'משקיעים רק כסף שלא צריך בקרוב']],
    did: 'מטבע אחד ביום = 365 מטבעות בשנה' },
  { id: 'c-index', name: 'המדד', emoji: '📊', rarity: 'common', source: 'lesson:index', epi: 'סל של חברות', color: '#0b3d91', fx: 'chart', power: 150, s: [5, 8, 3],
    facts: [['🧺', 'קונים הרבה חברות ביחד'], ['🇺🇸', 'S&P 500 = 500 החברות הגדולות באמריקה'], ['😌', 'פחות דרמה מלבחור מניה אחת']],
    did: 'רוב המומחים לא מצליחים לנצח את המדד לאורך זמן' },
  { id: 'c-bond', name: 'אגרת החוב', emoji: '🤝', rarity: 'common', source: 'lesson:bonds', epi: 'מלווים למדינה', color: '#1d4ed8', fx: 'stars', power: 117, s: [3, 10, 1],
    facts: [['🏛️', 'מלווים כסף למדינה או לחברה'], ['💰', 'מקבלים אותו בחזרה עם ריבית'], ['🐢', 'גדלה לאט, אבל כמעט לא נופלת']],
    did: 'בקיצור קוראים לה אג"ח' },
  { id: 'c-spread', name: 'המרווח', emoji: '↔️', rarity: 'common', source: 'lesson:spread', epi: 'ההפרש הקטן', color: '#0d9488', fx: 'rings', power: 105, s: [2, 7, 3],
    facts: [['🏷️', 'קונים קצת ביוקר, מוכרים קצת בזול'], ['↔️', 'ההפרש הזה נקרא "מרווח"'], ['🧾', 'לקנות ולמכור כל הזמן - עולה כסף']],
    did: 'במניות גדולות המרווח קטנטן, בקריפטו גדול יותר' },
  { id: 'c-bell', name: 'הפעמון', emoji: '🔔', rarity: 'common', source: 'pack', epi: 'המסחר נפתח!', color: '#b45309', fx: 'stars', power: 930, s: [4, 6, 4],
    facts: [['🔔', 'בבורסה של ניו יורק מצלצלים בפעמון בפתיחה ובסגירה'], ['⏰', 'המסחר שם נפתח ב־9:30 בבוקר - אחר הצהריים אצלנו'], ['🌙', 'בסופי שבוע הבורסות סגורות - חוץ מקריפטו']],
    did: 'אורחים מפורסמים מוזמנים לצלצל בפעמון' },
  { id: 'c-interest', name: 'הריבית', emoji: '🏦', rarity: 'common', source: 'pack', epi: 'המחיר של הכסף', color: '#0f766e', fx: 'coins', power: 104, s: [3, 9, 2],
    facts: [['🏦', 'מלווים לבנק - הוא משלם לכם ריבית'], ['💳', 'לווים מהבנק - אתם משלמים לו ריבית'], ['🏛️', 'בנק ישראל קובע את הריבית במדינה']],
    did: 'כשהריבית עולה - הלוואות נהיות יקרות יותר' },
  { id: 'c-fee', name: 'העמלה', emoji: '🧾', rarity: 'common', source: 'pack', epi: 'הכסף הקטן שבורח', color: '#78716c', fx: 'coins', power: 102, s: [1, 8, 2],
    facts: [['🧾', 'משלמים על כל קנייה ומכירה'], ['🔁', 'הרבה עסקאות קטנות = הרבה עמלות'], ['🧠', 'חושבים לפני שקונים ומוכרים']],
    did: 'עמלה קטנה שחוזרת הרבה פעמים - מצטברת' },
  { id: 'c-wallet', name: 'הארנק הדיגיטלי', emoji: '👛', rarity: 'common', source: 'pack', epi: 'שומר המטבעות', color: '#6d28d9', fx: 'coins', power: 128, s: [6, 3, 7],
    facts: [['🔑', 'שומר את המפתח הסודי לקריפטו'], ['🙊', 'מי שיודע את המפתח - שולט בכסף'], ['😱', 'שכחתם את המפתח? הכסף אבד לתמיד']],
    did: 'אף פעם לא מגלים לאף אחד את המפתח הסודי' },
  { id: 'c-cap', name: 'השווי בשוק', emoji: '🐘', rarity: 'common', source: 'pack', epi: 'כמה שווה כל החברה', color: '#475569', fx: 'chart', power: 500, s: [5, 6, 4],
    facts: [['🧮', 'מחיר מניה × כמות המניות'], ['🐘', 'החברות הגדולות בעולם שוות טריליוני דולרים'], ['🐜', 'חברה קטנה יכולה לגדול מהר - אבל זה מסוכן']],
    did: 'טריליון = אלף מיליארד' },
  { id: 'c-report', name: 'הדו״ח הרבעוני', emoji: '📋', rarity: 'common', source: 'pack', epi: 'תעודת הציונים של החברה', color: '#1e3a8a', fx: 'chart', power: 125, s: [5, 5, 5],
    facts: [['📅', '4 פעמים בשנה חברות מפרסמות דו"ח'], ['💰', 'כמה מכרו, וכמה הרוויחו'], ['📈', 'דו"ח טוב? המניה לפעמים קופצת']],
    did: 'רבעון = שלושה חודשים' },
];

// ---------- 68 קלפי השקעות ----------
const ASSET_RARITY = {
  'BTC-USD': 'legend',
  NVDA: 'epic', AAPL: 'epic', TSLA: 'epic', 'GC=F': 'epic', '^GSPC': 'epic',
  MSFT: 'rare', GOOGL: 'rare', AMZN: 'rare', META: 'rare', 'ETH-USD': 'rare', DIS: 'rare', NTDOY: 'rare', RBLX: 'rare',
  NKE: 'rare', RACE: 'rare', MCD: 'rare', NFLX: 'rare', '^NDX': 'rare', 'DOGE-USD': 'rare', MBLY: 'rare',
};
const EPITHETS = {
  '^GSPC': '500 חברות בקלף אחד', '^NDX': 'צבא ההייטק', 'TA35.TA': '35 הגדולות של ישראל', URTH: 'כל העולם בכיס',
  'TCH-F91.TA': 'המגן הכחול-לבן', 'IB01.L': 'הדוד סם הרגוע', 'X03G.DE': 'השריון הגרמני',
  'GC=F': 'המלך הנוצץ', 'SI=F': 'הנצנוץ הכסוף', 'CL=F': 'הזהב השחור', 'KC=F': 'מעיר את העולם', 'CC=F': 'השורש של השוקולד',
  'ZW=F': 'הלחם של העולם', 'OJ=F': 'בוקר טוב תפוז', 'HG=F': 'החוט של החשמל',
  KO: 'אלופת הבועות', PEP: 'מלך החטיפים', MCD: 'מלך הצ׳יפס', SBUX: 'מלכת הקפה', HSY: 'מפעל השוקולד', MDLZ: 'שומר העוגיות',
  NSRGY: 'ענקית המזווה', AAPL: 'התפוח המנצנץ', MSFT: 'בונה העולמות', GOOGL: 'יודעת הכל', AMZN: 'המשלוח המהיר',
  META: 'רשת החברים', NVDA: 'מוח השבבים', DIS: 'ממלכת הקסם', NFLX: 'עוד פרק אחד', NTDOY: 'אגדת הקונסולות', SONY: 'אדון הקונסולה',
  RBLX: 'בונה המשחקים', SPOT: 'הדי־ג׳יי שבכיס', MAT: 'בית הבובות', HAS: 'מלך משחקי הקופסה', NKE: 'כנפי הניצחון',
  ADDYY: 'שלושת הפסים', TSLA: 'ברק חשמלי', 'STRS.TA': 'המתוק של ישראל', 'SAE.TA': 'עגלת הקניות', TEVA: 'מפעל התרופות',
  WIX: 'בונת האתרים', MNDY: 'מנהלת המשימות', MBLY: 'העין החכמה', 'ELAL.TA': 'כנפי הכחול-לבן', 'FOX.TA': 'השועל האופנתי',
  'LUMI.TA': 'הכספת הלאומית', 'POLI.TA': 'הכספת האדומה', 'DSCT.TA': 'הכספת הוותיקה', 'MZTF.TA': 'בונה הבתים',
  JPM: 'ענק וול סטריט', V: 'הכרטיס הכחול', MA: 'שני העיגולים', PYPL: 'הארנק המקוון', DPZ: 'שליח הפיצה', CROX: 'כפכף החורים',
  DUOL: 'הינשוף הירוק', LOGI: 'אדון העכברים', RACE: 'הסוס הדוהר', TM: 'האמינה מיפן', UBER: 'מונית בלחיצה', ABNB: 'בית בכל עיר',
  'BTC-USD': 'המטבע הראשון', 'ETH-USD': 'המחשב העולמי', 'SOL-USD': 'הבזק המהיר', 'XRP-USD': 'שליח הכסף', 'DOGE-USD': 'הכלב המצחיק',
};
const FX_BY_CAT = {
  index: 'chart', bonds: 'stars', commodities: 'stars', food: 'bubbles', tech: 'rings', fun: 'stars',
  fashion: 'speed', money: 'coins', cars: 'speed', israel: 'stars', crypto: 'coins',
};

export const CARDS = [
  ...CONCEPTS.map((c, i) => ({ ...c, kind: 'concept', no: i + 1 })),
  ...ASSETS.map((a, i) => ({
    id: a.symbol,
    no: CONCEPTS.length + i + 1,
    kind: 'asset',
    rarity: ASSET_RARITY[a.symbol] || 'common',
    source: 'pack',
    name: a.name,
    epi: EPITHETS[a.symbol] || CATEGORIES[a.category].name,
    emoji: a.emoji,
    color: a.color,
    fx: FX_BY_CAT[a.category] || 'stars',
    asset: a,
  })),
];
export const CARD_MAP = Object.fromEntries(CARDS.map((c) => [c.id, c]));
export const CARD_BY_NO = Object.fromEntries(CARDS.map((c) => [c.no, c]));
export const TOTAL_CARDS = CARDS.length;
export const LESSON_CARD = Object.fromEntries(CARDS.filter((c) => c.source.startsWith('lesson:')).map((c) => [c.source.slice(7), c.id]));
export const OWL_CARD = 'c-owl';
export const TROPHY_CARD = 'c-trophy';
export const packPool = (rarity) => CARDS.filter((c) => c.source === 'pack' && c.rarity === rarity);
export const cardNo = (c) => String(c.no).padStart(3, '0');

// איך משיגים את הקלף
export function sourceText(card) {
  if (card.source === 'pack') return { ico: '📦', text: 'בחבילות קלפים ובתיבה היומית' };
  if (card.source === 'allLessons') return { ico: '🦉', text: 'מסיימים את כל השיעורים' };
  if (card.source === 'champion') return { ico: '🏆', text: 'זוכים באליפות השבוע' };
  const l = LESSONS.find((x) => x.id === card.source.slice(7));
  return { ico: '🎓', text: `מסיימים את השיעור "${l?.title || ''}"`, lesson: l?.id };
}

// ---------- הנתונים על הקלף (מ-5 שנים של מחירים שבועיים) ----------
const count = (arr, f) => arr.reduce((n, x) => n + (f(x) ? 1 : 0), 0);
const growthScore = (mult) => 1 + count([0.5, 0.8, 1.0, 1.2, 1.4, 1.8, 2.2, 2.8, 3.5], (t) => mult > t);
const stabilityScore = (vol) => 1 + count([70, 50, 40, 30, 25, 20, 15, 10, 5], (t) => vol <= t);
const riskScore = (drop) => 1 + count([5, 15, 25, 35, 45, 55, 65, 75, 85], (t) => drop > t);

const statCache = new Map();
function assetStats(symbol, long) {
  if (statCache.has(symbol)) return statCache.get(symbol);
  const series = long?.assets?.[symbol];
  if (!series || series.length < 10) return null;
  const vals = series.map(([, p]) => p);
  const mult = vals.at(-1) / vals[0];
  const rets = [];
  for (let i = 1; i < vals.length; i++) rets.push(Math.log(vals[i] / vals[i - 1]));
  const mean = rets.reduce((s, x) => s + x, 0) / rets.length;
  const vol = Math.sqrt(rets.reduce((s, x) => s + (x - mean) ** 2, 0) / rets.length) * Math.sqrt(52) * 100;
  let peak = vals[0];
  let drop = 0;
  for (const v of vals) { peak = Math.max(peak, v); drop = Math.max(drop, (1 - v / peak) * 100); }
  const years = Math.max(1, Math.round((series.at(-1)[0] - series[0][0]) / 365.25));
  const st = { g: growthScore(mult), s: stabilityScore(vol), r: riskScore(drop), power: Math.round(mult * 100), mult, years, drop: Math.round(drop) };
  statCache.set(symbol, st);
  return st;
}

export function cardStats(card, long) {
  if (card.kind === 'asset') return assetStats(card.id, long) || { g: '?', s: '?', r: '?', power: '?', mult: null };
  const power = card.powerFrom ? (assetStats(card.powerFrom, long)?.power ?? '?') : card.power;
  return { g: card.s[0], s: card.s[1], r: card.s[2], power };
}

// ---------- ציור הקלף ----------
const FX = {
  bubbles: () => [[8, 16, 5, 0], [25, 9, 3.6, -1], [54, 12, 4.4, -2.5], [80, 20, 6, -3], [68, 8, 3.2, -0.5]]
    .map(([l, s, d, dl]) => `<i class="tc-bub" style="left:${l}%;width:${s / 2.8}cqw;height:${s / 2.8}cqw;animation-duration:${d}s;animation-delay:${dl}s"></i>`).join(''),
  rings: () => '<div class="tc-ring"></div><div class="tc-ring b"></div><i class="tc-zap" style="top:18%;left:0;width:32%"></i><i class="tc-zap" style="top:54%;right:0;width:42%;animation-delay:-.6s"></i>',
  stars: () => [[15, 14, 0], [40, 80, -0.6], [52, 10, -1.2], [10, 68, -0.9], [24, 50, -1.5]]
    .map(([t, l, d]) => `<i class="tc-tw" style="top:${t}%;left:${l}%;animation-delay:${d}s">✦</i>`).join(''),
  coins: () => [[10, 0], [34, -1.3], [62, -0.7], [84, -2]]
    .map(([l, d]) => `<i class="tc-coin" style="left:${l}%;animation-delay:${d}s">🪙</i>`).join(''),
  speed: () => [[20, 0], [36, -0.4], [58, -0.9], [70, -0.2]]
    .map(([t, d]) => `<i class="tc-speed" style="top:${t}%;animation-delay:${d}s"></i>`).join(''),
  chart: () => `<svg class="tc-chart" viewBox="0 0 268 380" preserveAspectRatio="none" aria-hidden="true"><polyline points="0,300 40,270 70,282 105,236 135,250 170,200 200,214 268,130"/><polygon points="268,118 268,148 246,128"/></svg>`,
  chartdown: () => `<svg class="tc-chart" viewBox="0 0 268 380" preserveAspectRatio="none" aria-hidden="true"><polyline points="0,110 40,140 70,128 105,176 135,160 170,212 200,198 268,280"/><polygon points="268,292 268,262 246,282"/></svg>`,
};

function frontHtml(card, st) {
  const r = RARITIES[card.rarity];
  let center;
  if (card.kind === 'asset') {
    const a = card.asset;
    center = a.logo
      ? `<div class="tc-logo" style="background:${esc(a.logoBg || '#fff')}" data-emoji="${esc(a.emoji)}"><img src="${esc(a.logo)}" alt="" loading="lazy" decoding="async"></div><div class="tc-emo">${a.emoji}</div>`
      : `<div class="tc-logo emoji">${a.emoji}</div>`;
  } else {
    center = `${card.deco ? `<div class="tc-deco">${card.deco}</div>` : ''}<div class="tc-big ${card.gold ? 'gold' : ''}">${card.emoji}</div>`;
  }
  return `
    <div class="tc-face tc-front"><div class="tc-art" style="--c:${esc(card.color)}">
      <div class="tc-scene"><div class="tc-rays"></div>${center}</div>
      ${(FX[card.fx] || FX.stars)()}
      <div class="tc-power"><b class="num">${esc(st.power)}</b><small>כוח</small></div>
      <div class="tc-gems" title="${r.name}">${'<i></i>'.repeat(r.gems)}</div>
      <div class="tc-plate">
        <div class="tc-name">${esc(card.name)}</div>
        <div class="tc-epi">${esc(card.epi)}</div>
        <div class="tc-chips"><span class="g"><em>⚡</em>${esc(st.g)}</span><span class="s"><em>🛡️</em>${esc(st.s)}</span><span class="r"><em>🎲</em>${esc(st.r)}</span></div>
      </div>
    </div><div class="tc-foil"></div><div class="tc-glare"></div></div>`;
}

function factsFor(card, st) {
  if (card.kind !== 'asset') return card.facts;
  const a = card.asset;
  const facts = [[CATEGORIES[a.category].emoji, a.tagline], ['🛍️', a.products.slice(0, 3).join(' · ')]];
  if (st.mult) {
    facts.push(['⚡', `${num('100 ₪')} לפני ${st.years === 1 ? 'שנה' : `${st.years} שנים`} ← ${num(`${st.power} ₪`)} היום`]);
  }
  return facts;
}

function infoHtml(card, st) {
  const did = card.kind === 'asset' ? card.asset.hook : card.did;
  return `
    <div class="tc-face tc-info"><div class="tc-art tc-art-info">
      <h3><span>${card.emoji}</span> ${esc(card.name)}</h3>
      ${factsFor(card, st).map(([e, t]) => `<div class="tc-fact"><span>${e}</span><span>${card.kind === 'asset' && e === '⚡' ? t : esc(t)}</span></div>`).join('')}
      <div class="tc-did">💡 ${esc(did)}</div>
      <div class="tc-meta">${RARITIES[card.rarity].name} · ${num(`#${cardNo(card)}/${TOTAL_CARDS}`)}</div>
    </div></div>`;
}

// הקלף המלא (עם צד אחורי שנפתח בלחיצה). mini = תמונה קטנה לאוסף, בלי אנימציות
export function cardHtml(card, st, { mini = false, interactive = false, count: n = 0, isNew = false, extraClass = '' } = {}) {
  return `
    <div class="tc r-${card.rarity} ${mini ? 'mini' : ''} ${extraClass}" ${interactive ? 'data-tc' : ''} data-card="${esc(card.id)}">
      <div class="tc-tilt"><div class="tc-flip">${frontHtml(card, st)}${mini ? '' : infoHtml(card, st)}</div></div>
      ${isNew ? '<span class="tc-new">חדש!</span>' : ''}
      ${n > 1 ? `<span class="tc-count">${num(`×${n}`)}</span>` : ''}
    </div>`;
}

// קלף שעוד אין לכם: רק צללית, מספר ואיך משיגים
export function lockedHtml(card, { mini = true } = {}) {
  const src = sourceText(card);
  return `
    <div class="tc locked r-${card.rarity} ${mini ? 'mini' : ''}" data-card="${esc(card.id)}">
      <div class="tc-tilt"><div class="tc-flip"><div class="tc-face tc-front"><div class="tc-art tc-art-lock">
        <div class="tc-q">${card.emoji}</div>
        <div class="tc-lock-no">${num(`#${cardNo(card)}`)}</div>
        <div class="tc-lock-src">${src.ico}</div>
        <div class="tc-gems">${'<i></i>'.repeat(RARITIES[card.rarity].gems)}</div>
      </div></div></div></div>
    </div>`;
}

// גב הקלף (ככה הוא יוצא מהחבילה)
export const cardBackHtml = (extra = '') => `
  <div class="tc tc-backcard ${extra}">
    <div class="tc-tilt"><div class="tc-flip"><div class="tc-face tc-front"><div class="tc-art tc-art-back">
      <div class="tc-rays"></div><div class="tc-coin-big">🪙</div><div class="tc-back-title">משקיעון</div>
    </div><div class="tc-glare"></div></div></div></div>
  </div>`;

// הטיה בעכבר/אצבע ולחיצה להפיכה
export function bindCards(root) {
  root.querySelectorAll('[data-tc]').forEach((el) => {
    const tilt = el.querySelector('.tc-tilt');
    const set = (rx, ry, mx, my) => {
      tilt.style.setProperty('--rx', `${rx}deg`);
      tilt.style.setProperty('--ry', `${ry}deg`);
      tilt.style.setProperty('--mx', `${mx}%`);
      tilt.style.setProperty('--my', `${my}%`);
    };
    el.addEventListener('pointermove', (e) => {
      const r = el.getBoundingClientRect();
      const px = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
      const py = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
      set((0.5 - py) * 22, (px - 0.5) * 22, px * 100, py * 100);
    });
    el.addEventListener('pointerleave', () => set(0, 0, 50, 50));
    el.addEventListener('click', () => el.classList.toggle('flipped'));
  });
}

// ---------- חבילות ----------
// odds = סיכוי לכל דרגה [רגיל, נדיר, אפי, אגדי] באחוזים. last = הסיכוי בקלף האחרון בחבילה (קלף "מובטח")
export const PACKS = {
  basic: { name: 'חבילה רגילה', emoji: '📦', size: 3, price: 80, odds: [72, 22, 5, 1], look: 'basic', shop: true,
    desc: '3 קלפים. הסיכוי לקלף אגדי: 1%' },
  gold: { name: 'חבילת זהב', emoji: '🌟', size: 5, price: 300, odds: [72, 22, 5, 1], last: [0, 70, 25, 5], look: 'gold', shop: true,
    desc: '5 קלפים, והאחרון לפחות נדיר!' },
  badge: { name: 'קלף הישג', emoji: '🏅', size: 1, odds: [0, 75, 20, 5], look: 'badge' },
  milestone: { name: 'חבילת אספנים', emoji: '🃏', size: 3, odds: [60, 30, 8, 2], last: [0, 70, 25, 5], look: 'gold' },
  chest0: { name: 'קלף מתיבת עץ', emoji: '🎁', size: 1, odds: [72, 22, 5, 1], look: 'basic' },
  chest1: { name: 'קלף מתיבת כסף', emoji: '🎁', size: 1, odds: [55, 33, 10, 2], look: 'basic' },
  chest2: { name: 'קלף מתיבת זהב', emoji: '🎁', size: 1, odds: [0, 75, 20, 5], look: 'gold' },
  chest3: { name: 'קלף מתיבת יהלום', emoji: '💎', size: 1, odds: [0, 0, 85, 15], look: 'diamond' },
  lesson: { name: 'קלף שיעור', emoji: '🎓', size: 1, look: 'lesson' },
  special: { name: 'קלף מיוחד', emoji: '🏆', size: 1, look: 'diamond' },
};
// הסיכוי לקבל קלף מהתיבה היומית, לפי דרגת התיבה
export const CHEST_CARD_CHANCE = [0.25, 0.45, 0.75, 1];

// ---------- חנות קישוטים ----------
// prize = אי אפשר לקנות, רק לזכות (אלוף השבוע / אספנים)
export const COSMETICS = [
  { id: 'f-silver', slot: 'frame', name: 'מסגרת כסף', emoji: '⚪', price: 150 },
  { id: 'f-gold', slot: 'frame', name: 'מסגרת זהב', emoji: '🟡', price: 400 },
  { id: 'f-neon', slot: 'frame', name: 'מסגרת ניאון', emoji: '💜', price: 500 },
  { id: 'f-fire', slot: 'frame', name: 'מסגרת אש', emoji: '🔥', price: 600 },
  { id: 'f-rainbow', slot: 'frame', name: 'מסגרת קשת', emoji: '🌈', price: 800 },
  { id: 'f-champ', slot: 'frame', name: 'מסגרת אלופים', emoji: '👑', prize: 'זוכים באליפות השבוע' },
  { id: 'f-collector', slot: 'frame', name: 'מסגרת יהלום', emoji: '💎', prize: 'אוספים את כל 100 הקלפים' },
  { id: 't-turtle', slot: 'title', name: 'צב סבלני', emoji: '🐢', price: 100 },
  { id: 't-diverse', slot: 'title', name: 'כוח הפיזור', emoji: '🌈', price: 150 },
  { id: 't-wall', slot: 'title', name: 'רוח וול סטריט', emoji: '🗽', price: 200 },
  { id: 't-eagle', slot: 'title', name: 'עין של נשר', emoji: '🦅', price: 250 },
  { id: 't-gold', slot: 'title', name: 'יד של זהב', emoji: '✋', price: 300 },
  { id: 't-rocket', slot: 'title', name: 'טיל לירח', emoji: '🚀', price: 350 },
  { id: 't-collector', slot: 'title', name: 'אוסף ענק', emoji: '🃏', prize: 'אוספים 50 קלפים שונים' },
  { id: 't-champ', slot: 'title', name: 'כתר השבוע', emoji: '👑', prize: 'זוכים באליפות השבוע' },
  { id: 'th-space', slot: 'theme', name: 'חלל', emoji: '🚀', price: 300 },
  { id: 'th-ocean', slot: 'theme', name: 'אוקיינוס', emoji: '🌊', price: 300 },
  { id: 'th-candy', slot: 'theme', name: 'ממתקים', emoji: '🍭', price: 300 },
  { id: 'th-jungle', slot: 'theme', name: 'ג׳ונגל', emoji: '🌴', price: 300 },
  { id: 'th-gold', slot: 'theme', name: 'זהב', emoji: '👑', price: 700 },
];
export const COSMETIC_MAP = Object.fromEntries(COSMETICS.map((c) => [c.id, c]));
export const SLOTS = { frame: 'מסגרות לדמות', title: 'כינויים', theme: 'רקעים לבית שלי' };

// אבני דרך באוסף (כמה קלפים שונים): מה מקבלים
export const MILESTONES = [
  { at: 10, pack: 'milestone', text: 'חבילת אספנים' },
  { at: 25, pack: 'milestone', text: 'חבילת אספנים' },
  { at: 50, pack: 'milestone', item: 't-collector', text: 'חבילת אספנים + הכינוי "אוסף ענק"' },
  { at: 75, pack: 'milestone', text: 'חבילת אספנים' },
  { at: 100, item: 'f-collector', text: 'מסגרת היהלום!' },
];
