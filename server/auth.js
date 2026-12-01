// התחברות פשוטה לילדים: כינוי + קוד סודי (4-6 ספרות). בלי מייל ובלי פרטים אישיים.
import crypto from 'node:crypto';
import { db } from './db.js';
import { STARTING_CASH } from './config.js';

export const AVATARS = ['🦁', '🐯', '🐼', '🦊', '🐸', '🐵', '🦄', '🐙', '🐬', '🦖', '🐱', '🐶', '🐰', '🐨', '🐧', '🦉', '🐝', '🦋', '🐢', '🦈'];

const failures = new Map(); // name_key -> { count, until }
const MAX_FAILS = 5;
const LOCK_MS = 5 * 60 * 1000;

const nameKey = (name) => name.trim().toLowerCase();

function hashPin(pin, salt) {
  return crypto.scryptSync(pin, salt, 32).toString('hex');
}

function createSession(userId) {
  const token = crypto.randomBytes(24).toString('hex');
  db.prepare('INSERT INTO sessions (token, user_id, created_at) VALUES (?, ?, ?)').run(token, userId, Date.now());
  return token;
}

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function validate({ name, pin }) {
  if (typeof name !== 'string' || typeof pin !== 'string') throw new HttpError(400, 'חסרים פרטים');
  const clean = name.trim().replace(/\s+/g, ' ');
  if (clean.length < 2 || clean.length > 16) throw new HttpError(400, 'הכינוי צריך להיות בין 2 ל-16 תווים');
  if (!/^[\p{L}\p{N} _.-]+$/u.test(clean)) throw new HttpError(400, 'אפשר להשתמש רק באותיות, מספרים ורווחים');
  if (!/^\d{4,6}$/.test(pin)) throw new HttpError(400, 'הקוד הסודי צריך להיות 4 עד 6 ספרות');
  return clean;
}

export function signup({ name, pin, avatar, groupCode }) {
  const clean = validate({ name, pin });
  if (!AVATARS.includes(avatar)) avatar = AVATARS[0];
  let group = typeof groupCode === 'string' ? groupCode.trim().toUpperCase() : '';
  if (group && !/^[A-Z0-9֐-׿-]{2,20}$/.test(group)) throw new HttpError(400, 'קוד הקבוצה יכול להכיל רק אותיות ומספרים');
  if (db.prepare('SELECT 1 FROM users WHERE name_key = ?').get(nameKey(clean))) {
    throw new HttpError(409, 'הכינוי הזה כבר תפוס, נסו כינוי אחר');
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const now = Date.now();
  const { lastInsertRowid } = db.prepare(`
    INSERT INTO users (name, name_key, avatar, pin_hash, pin_salt, cash, group_code, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(clean, nameKey(clean), avatar, hashPin(pin, salt), salt, STARTING_CASH, group || null, now);
  const userId = Number(lastInsertRowid);
  db.prepare('INSERT INTO snapshots (user_id, ts, value) VALUES (?, ?, ?)').run(userId, now, STARTING_CASH);
  return createSession(userId);
}

export function login({ name, pin }) {
  if (typeof name !== 'string' || typeof pin !== 'string') throw new HttpError(400, 'חסרים פרטים');
  const key = nameKey(name);
  const f = failures.get(key);
  if (f && f.until > Date.now()) throw new HttpError(429, 'יותר מדי ניסיונות. חכו 5 דקות ונסו שוב');

  const user = db.prepare('SELECT * FROM users WHERE name_key = ?').get(key);
  const ok = user && crypto.timingSafeEqual(Buffer.from(hashPin(pin, user.pin_salt), 'hex'), Buffer.from(user.pin_hash, 'hex'));
  if (!ok) {
    const count = (f?.count || 0) + 1;
    failures.set(key, { count: count >= MAX_FAILS ? 0 : count, until: count >= MAX_FAILS ? Date.now() + LOCK_MS : 0 });
    throw new HttpError(401, 'הכינוי או הקוד הסודי לא נכונים');
  }
  failures.delete(key);
  return createSession(user.id);
}

export function logout(token) {
  db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
}

function userFromRequest(req) {
  const header = req.get('authorization') || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return null;
  const user = db.prepare(`
    SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?`).get(token);
  if (user) req.token = token;
  return user || null;
}

export function authOptional(req, _res, next) {
  req.user = userFromRequest(req);
  next();
}

export function authRequired(req, res, next) {
  req.user = userFromRequest(req);
  if (!req.user) return res.status(401).json({ error: 'צריך להתחבר קודם' });
  next();
}

