import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

/**
 * Open the SQLite database and make sure the schema exists.
 * Pass ':memory:' for an ephemeral database (used by tests).
 */
export function openDatabase(dbPath) {
  if (dbPath !== ':memory:') {
    mkdirSync(dirname(dbPath), { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA foreign_keys = ON;');
  if (dbPath !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
    db.exec('PRAGMA synchronous = NORMAL;');
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS monthly_plans (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL,
      year INTEGER NOT NULL,
      month INTEGER NOT NULL,
      data TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE (user_id, year, month)
    );
    CREATE INDEX IF NOT EXISTS idx_plans_user_month ON monthly_plans(user_id, year, month);
  `);

  const monthlyPlansColumns = db.prepare('PRAGMA table_info(monthly_plans)').all();
  const userIdColumn = monthlyPlansColumns.find((column) => column.name === 'user_id');
  if (userIdColumn && String(userIdColumn.type).toUpperCase() !== 'TEXT') {
    db.exec(`
      BEGIN;
      CREATE TABLE monthly_plans_new (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id TEXT NOT NULL,
        year INTEGER NOT NULL,
        month INTEGER NOT NULL,
        data TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE (user_id, year, month)
      );
      INSERT INTO monthly_plans_new (id, user_id, year, month, data, created_at, updated_at)
      SELECT id, CAST(user_id AS TEXT), year, month, data, created_at, updated_at
      FROM monthly_plans;
      DROP TABLE monthly_plans;
      ALTER TABLE monthly_plans_new RENAME TO monthly_plans;
      CREATE INDEX idx_plans_user_month ON monthly_plans(user_id, year, month);
      COMMIT;
    `);
  }

  db.exec(`
    DROP TABLE IF EXISTS sessions;
    DROP TABLE IF EXISTS users;
  `);

  const statements = {
    getPlan: db.prepare(
      'SELECT data, updated_at FROM monthly_plans WHERE user_id = ? AND year = ? AND month = ?',
    ),
    upsertPlan: db.prepare(`
      INSERT INTO monthly_plans (user_id, year, month, data, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT (user_id, year, month)
      DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at
    `),
  };

  return {
    raw: db,

    close() {
      db.close();
    },

    getPlan(userId, year, month) {
      const row = statements.getPlan.get(userId, year, month);
      if (!row) return null;
      return { data: row.data, updatedAt: row.updated_at };
    },

    savePlan(userId, year, month, data, nowIso) {
      statements.upsertPlan.run(userId, year, month, JSON.stringify(data), nowIso, nowIso);
      return { data: JSON.stringify(data), updatedAt: nowIso };
    },
  };
}
