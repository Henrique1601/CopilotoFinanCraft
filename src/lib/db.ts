import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import type {
  BudgetAlert,
  BudgetRecord,
  Category,
  MonthlySummary,
  TransactionRecord,
} from "./types";

const DATA_DIR = path.join(process.cwd(), "data");
const DB_PATH = path.join(DATA_DIR, "financraft.db");

let dbInstance: DatabaseSync | null = null;

const DEFAULT_BUDGETS: Array<{ category: Category; limit: number }> = [
  { category: "Alimentação", limit: 1200 },
  { category: "Transporte", limit: 500 },
  { category: "Moradia", limit: 2500 },
  { category: "Saúde", limit: 400 },
  { category: "Lazer", limit: 450 },
  { category: "Assinaturas", limit: 200 },
  { category: "Educação", limit: 350 },
  { category: "Outros", limit: 300 },
];

export function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;

  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }

  const db = new DatabaseSync(DB_PATH);
  db.exec("PRAGMA journal_mode = WAL;");

  db.exec(`
    CREATE TABLE IF NOT EXISTS transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      amount REAL NOT NULL,
      type TEXT NOT NULL CHECK(type IN ('expense', 'income')),
      category TEXT NOT NULL,
      description TEXT NOT NULL,
      raw_input TEXT NOT NULL,
      source TEXT NOT NULL DEFAULT 'text' CHECK(source IN ('voice', 'text')),
      occurred_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_transactions_occurred_at
      ON transactions(occurred_at);

    CREATE TABLE IF NOT EXISTS budgets (
      category TEXT PRIMARY KEY,
      monthly_limit REAL NOT NULL
    );
  `);

  const countRow = db
    .prepare("SELECT COUNT(*) as count FROM budgets")
    .get() as { count: number };

  if (countRow.count === 0) {
    const insert = db.prepare(
      "INSERT INTO budgets (category, monthly_limit) VALUES (?, ?)"
    );
    db.exec("BEGIN");
    try {
      for (const item of DEFAULT_BUDGETS) {
        insert.run(item.category, item.limit);
      }
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
  }

  dbInstance = db;
  return db;
}

export function listTransactions(month?: string): TransactionRecord[] {
  const db = getDb();
  const targetMonth = month || new Date().toISOString().slice(0, 7);

  const rows = db
    .prepare(
      `SELECT
        id,
        amount,
        type,
        category,
        description,
        raw_input AS rawInput,
        source,
        occurred_at AS occurredAt,
        created_at AS createdAt
      FROM transactions
      WHERE substr(occurred_at, 1, 7) = ?
      ORDER BY occurred_at DESC, id DESC`
    )
    .all(targetMonth) as unknown as TransactionRecord[];

  return rows.map((row) => ({ ...row }));
}

export function createTransaction(input: {
  amount: number;
  type: "expense" | "income";
  category: Category;
  description: string;
  rawInput: string;
  source: "voice" | "text";
  occurredAt: string;
}): TransactionRecord {
  const db = getDb();
  const info = db
    .prepare(
      `INSERT INTO transactions (amount, type, category, description, raw_input, source, occurred_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      input.amount,
      input.type,
      input.category,
      input.description,
      input.rawInput,
      input.source,
      input.occurredAt
    );

  const row = db
    .prepare(
      `SELECT
        id,
        amount,
        type,
        category,
        description,
        raw_input AS rawInput,
        source,
        occurred_at AS occurredAt,
        created_at AS createdAt
      FROM transactions WHERE id = ?`
    )
    .get(Number(info.lastInsertRowid)) as unknown as TransactionRecord;

  return { ...row };
}

export function deleteTransaction(id: number): boolean {
  const db = getDb();
  const res = db.prepare("DELETE FROM transactions WHERE id = ?").run(id);
  return Number(res.changes) > 0;
}

export function listBudgets(): BudgetRecord[] {
  const db = getDb();
  const rows = db
    .prepare(
      "SELECT category, monthly_limit AS monthlyLimit FROM budgets ORDER BY category ASC"
    )
    .all() as unknown as BudgetRecord[];
  return rows.map((row) => ({ ...row }));
}

export function upsertBudget(category: Category, monthlyLimit: number): void {
  const db = getDb();
  db.prepare(
    `INSERT INTO budgets (category, monthly_limit)
     VALUES (?, ?)
     ON CONFLICT(category) DO UPDATE SET monthly_limit = excluded.monthly_limit`
  ).run(category, monthlyLimit);
}

export function getMonthlySummary(month?: string): MonthlySummary {
  const db = getDb();
  const targetMonth = month || new Date().toISOString().slice(0, 7);

  const totals = db
    .prepare(
      `SELECT
        COALESCE(SUM(CASE WHEN type = 'income' THEN amount ELSE 0 END), 0) AS totalIncome,
        COALESCE(SUM(CASE WHEN type = 'expense' THEN amount ELSE 0 END), 0) AS totalExpense
      FROM transactions
      WHERE substr(occurred_at, 1, 7) = ?`
    )
    .get(targetMonth) as unknown as {
    totalIncome: number;
    totalExpense: number;
  };

  const byCategory = db
    .prepare(
      `SELECT category, SUM(amount) AS total
       FROM transactions
       WHERE substr(occurred_at, 1, 7) = ? AND type = 'expense'
       GROUP BY category
       ORDER BY total DESC`
    )
    .all(targetMonth) as unknown as Array<{
    category: Category;
    total: number;
  }>;

  const budgets = listBudgets();
  const spentMap = new Map<Category, number>(
    byCategory.map((item) => [item.category, item.total])
  );

  const alerts: BudgetAlert[] = budgets
    .map((b) => {
      const spent = spentMap.get(b.category) ?? 0;
      const percentage =
        b.monthlyLimit > 0 ? Math.round((spent / b.monthlyLimit) * 100) : 0;
      const status: BudgetAlert["status"] =
        percentage >= 100 ? "exceeded" : percentage >= 75 ? "warning" : "ok";
      return {
        category: b.category,
        spent,
        limit: b.monthlyLimit,
        percentage,
        status,
      };
    })
    .sort((a, b) => b.percentage - a.percentage);

  return {
    month: targetMonth,
    totalIncome: totals.totalIncome,
    totalExpense: totals.totalExpense,
    balance: totals.totalIncome - totals.totalExpense,
    byCategory: byCategory.map((item) => ({ ...item })),
    alerts,
  };
}
