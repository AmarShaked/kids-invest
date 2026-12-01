import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { DB_PATH } from './config.js';

fs.mkdirSync(path.dirname(path.resolve(DB_PATH)), { recursive: true });

export const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS users (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    name        TEXT NOT NULL,
    name_key    TEXT NOT NULL UNIQUE,
    avatar      TEXT NOT NULL,
    pin_hash    TEXT NOT NULL,
    pin_salt    TEXT NOT NULL,
    cash        REAL NOT NULL,
    group_code  TEXT,
    created_at  INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token       TEXT PRIMARY KEY,
    user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at  INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS holdings (
    user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    symbol      TEXT NOT NULL,
    quantity    REAL NOT NULL,
    cost        REAL NOT NULL,          -- כמה שקלים הושקעו בסך הכל (שיטת עלות ממוצעת)
    PRIMARY KEY (user_id, symbol)
  );

  CREATE TABLE IF NOT EXISTS transactions (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    symbol      TEXT NOT NULL,
    side        TEXT NOT NULL CHECK (side IN ('buy', 'sell')),
    quantity    REAL NOT NULL,
    price       REAL NOT NULL,
    total       REAL NOT NULL,
    profit      REAL,                   -- רווח/הפסד ממומש (רק במכירה)
    created_at  INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_tx_user ON transactions(user_id, created_at);

  -- היסטוריית מחירים בשקלים
  CREATE TABLE IF NOT EXISTS prices (
    symbol      TEXT NOT NULL,
    ts          INTEGER NOT NULL,
    price       REAL NOT NULL,
    PRIMARY KEY (symbol, ts)
  );

  -- המחיר העדכני ביותר לכל נכס
  CREATE TABLE IF NOT EXISTS quotes (
    symbol        TEXT PRIMARY KEY,
    price         REAL NOT NULL,        -- בשקלים
    price_native  REAL NOT NULL,        -- במטבע המקורי
    currency      TEXT NOT NULL,
    change_pct    REAL,                 -- שינוי יומי באחוזים
    updated_at    INTEGER NOT NULL
  );

  -- שווי התיק של כל ילד אחרי כל עדכון מחירים (בשביל הגרף)
  CREATE TABLE IF NOT EXISTS snapshots (
    user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    ts          INTEGER NOT NULL,
    value       REAL NOT NULL,
    PRIMARY KEY (user_id, ts)
  );

  CREATE TABLE IF NOT EXISTS lessons_done (
    user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    lesson_id   TEXT NOT NULL,
    ts          INTEGER NOT NULL,
    PRIMARY KEY (user_id, lesson_id)
  );

  CREATE TABLE IF NOT EXISTS meta (
    key   TEXT PRIMARY KEY,
    value TEXT
  );
`);

export function tx(fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function getMeta(key) {
  return db.prepare('SELECT value FROM meta WHERE key = ?').get(key)?.value ?? null;
}

export function setMeta(key, value) {
  db.prepare('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .run(key, String(value));
}
