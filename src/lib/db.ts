import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import type {
  BudgetAlert,
  BudgetRecord,
  Category,
  IntegrationConfig,
  MonthlySummary,
  TransactionRecord,
  TransactionSource,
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

function ensureColumn(
  db: DatabaseSync,
  table: string,
  column: string,
  definition: string
) {
  const cols = db
    .prepare(`PRAGMA table_info(${table})`)
    .all() as unknown as Array<{ name: string }>;
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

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
      source TEXT NOT NULL DEFAULT 'text',
      occurred_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      external_id TEXT,
      synced_to_excel INTEGER NOT NULL DEFAULT 0
    );

    CREATE INDEX IF NOT EXISTS idx_transactions_occurred_at
      ON transactions(occurred_at);

    CREATE TABLE IF NOT EXISTS budgets (
      category TEXT PRIMARY KEY,
      monthly_limit REAL NOT NULL
    );

    CREATE TABLE IF NOT EXISTS processed_webhooks (
      message_id TEXT PRIMARY KEY,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS integration_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  ensureColumn(db, "transactions", "external_id", "TEXT");
  ensureColumn(
    db,
    "transactions",
    "synced_to_excel",
    "INTEGER NOT NULL DEFAULT 0"
  );
  ensureColumn(
    db,
    "transactions",
    "is_recurring",
    "INTEGER NOT NULL DEFAULT 0"
  );

  const schemaRow = db
    .prepare(
      "SELECT sql FROM sqlite_master WHERE type='table' AND name='transactions'"
    )
    .get() as unknown as { sql?: string } | undefined;

  if (schemaRow?.sql?.includes("CHECK(source IN ('voice', 'text'))")) {
    db.exec(`
      BEGIN;
      CREATE TABLE transactions_new (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        amount REAL NOT NULL,
        type TEXT NOT NULL CHECK(type IN ('expense', 'income')),
        category TEXT NOT NULL,
        description TEXT NOT NULL,
        raw_input TEXT NOT NULL,
        source TEXT NOT NULL DEFAULT 'text',
        occurred_at TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        external_id TEXT,
        synced_to_excel INTEGER NOT NULL DEFAULT 0
      );
      INSERT INTO transactions_new (
        id, amount, type, category, description, raw_input, source, occurred_at, created_at, external_id, synced_to_excel
      )
      SELECT
        id, amount, type, category, description, raw_input, source, occurred_at, created_at, external_id, synced_to_excel
      FROM transactions;
      DROP TABLE transactions;
      ALTER TABLE transactions_new RENAME TO transactions;
      CREATE INDEX IF NOT EXISTS idx_transactions_occurred_at ON transactions(occurred_at);
      COMMIT;
    `);
  }

  db.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_transactions_external_id
      ON transactions(external_id) WHERE external_id IS NOT NULL;
  `);

  const countRow = db
    .prepare("SELECT COUNT(*) as count FROM budgets")
    .get() as unknown as { count: number };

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

const TX_SELECT = `
  SELECT
    id,
    amount,
    type,
    category,
    description,
    raw_input AS rawInput,
    source,
    occurred_at AS occurredAt,
    created_at AS createdAt,
    external_id AS externalId,
    synced_to_excel AS syncedToExcel,
    is_recurring AS isRecurring
  FROM transactions
`;

export function listTransactions(month?: string): TransactionRecord[] {
  const db = getDb();
  const targetMonth = month || new Date().toISOString().slice(0, 7);

  const rows = db
    .prepare(
      `${TX_SELECT}
       WHERE substr(occurred_at, 1, 7) = ?
       ORDER BY occurred_at DESC, id DESC`
    )
    .all(targetMonth) as unknown as TransactionRecord[];

  return rows.map((row) => ({ ...row }));
}

export function listUnsyncedTransactions(): TransactionRecord[] {
  const db = getDb();
  const rows = db
    .prepare(
      `${TX_SELECT}
       WHERE synced_to_excel = 0
       ORDER BY occurred_at ASC, id ASC`
    )
    .all() as unknown as TransactionRecord[];
  return rows.map((row) => ({ ...row }));
}

export function markTransactionsSynced(ids: number[]): void {
  if (ids.length === 0) return;
  const db = getDb();
  const placeholders = ids.map(() => "?").join(",");
  db.prepare(
    `UPDATE transactions SET synced_to_excel = 1 WHERE id IN (${placeholders})`
  ).run(...ids);
}

export function createTransaction(input: {
  amount: number;
  type: "expense" | "income";
  category: Category;
  description: string;
  rawInput: string;
  source: TransactionSource;
  occurredAt: string;
  externalId?: string | null;
  syncedToExcel?: number;
  isRecurring?: number;
}): TransactionRecord {
  const db = getDb();
  const info = db
    .prepare(
      `INSERT INTO transactions (
         amount, type, category, description, raw_input, source, occurred_at, external_id, synced_to_excel, is_recurring
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      input.amount,
      input.type,
      input.category,
      input.description,
      input.rawInput,
      input.source,
      input.occurredAt,
      input.externalId ?? null,
      input.syncedToExcel ?? 0,
      input.isRecurring ?? 0
    );

  const row = db
    .prepare(`${TX_SELECT} WHERE id = ?`)
    .get(Number(info.lastInsertRowid)) as unknown as TransactionRecord;

  return { ...row };
}

export function updateTransaction(
  id: number,
  patch: {
    amount?: number;
    type?: "expense" | "income";
    category?: Category;
    description?: string;
    occurredAt?: string;
    isRecurring?: number;
  }
): TransactionRecord | null {
  const db = getDb();
  const existing = db
    .prepare(`${TX_SELECT} WHERE id = ?`)
    .get(id) as unknown as TransactionRecord | undefined;
  if (!existing) return null;

  db.prepare(
    `UPDATE transactions
     SET amount = ?,
         type = ?,
         category = ?,
         description = ?,
         occurred_at = ?,
         is_recurring = ?,
         synced_to_excel = 0
     WHERE id = ?`
  ).run(
    patch.amount ?? existing.amount,
    patch.type ?? existing.type,
    patch.category ?? existing.category,
    patch.description ?? existing.description,
    patch.occurredAt ?? existing.occurredAt,
    patch.isRecurring ?? existing.isRecurring,
    id
  );

  const updated = db
    .prepare(`${TX_SELECT} WHERE id = ?`)
    .get(id) as unknown as TransactionRecord;
  return { ...updated };
}

export function cloneRecurringFromPreviousMonth(targetMonth: string): number {
  const db = getDb();
  const [y, m] = targetMonth.split("-").map(Number);
  const prevDate = new Date(y, (m || 1) - 2, 1);
  const prevMonth = `${prevDate.getFullYear()}-${String(prevDate.getMonth() + 1).padStart(2, "0")}`;

  const recurring = db
    .prepare(
      `${TX_SELECT}
       WHERE substr(occurred_at, 1, 7) = ? AND is_recurring = 1`
    )
    .all(prevMonth) as unknown as TransactionRecord[];

  let cloned = 0;
  for (const item of recurring) {
    const extId = `rec:${item.id}:${targetMonth}`;
    if (hasExternalTransaction(extId)) continue;
    const day = item.occurredAt.slice(8, 10) || "05";
    const occurredAt = `${targetMonth}-${day}`;
    createTransaction({
      amount: item.amount,
      type: item.type,
      category: item.category,
      description: item.description,
      rawInput: item.rawInput,
      source: item.source,
      occurredAt,
      externalId: extId,
      isRecurring: 1,
    });
    cloned++;
  }
  return cloned;
}

export function hasExternalTransaction(externalId: string): boolean {
  const db = getDb();
  const row = db
    .prepare("SELECT 1 AS found FROM transactions WHERE external_id = ?")
    .get(externalId) as unknown as { found?: number } | undefined;
  return Boolean(row?.found);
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

  const [y, m] = targetMonth.split("-").map(Number);
  const prevDate = new Date(y, (m || 1) - 2, 1);
  const prevMonth = `${prevDate.getFullYear()}-${String(prevDate.getMonth() + 1).padStart(2, "0")}`;

  const prevTotals = db
    .prepare(
      `SELECT COALESCE(SUM(CASE WHEN type = 'expense' THEN amount ELSE 0 END), 0) AS totalExpense
       FROM transactions
       WHERE substr(occurred_at, 1, 7) = ?`
    )
    .get(prevMonth) as unknown as { totalExpense: number };

  const expenseDeltaPct =
    prevTotals.totalExpense > 0
      ? Math.round(
          ((totals.totalExpense - prevTotals.totalExpense) /
            prevTotals.totalExpense) *
            100
        )
      : null;

  return {
    month: targetMonth,
    totalIncome: totals.totalIncome,
    totalExpense: totals.totalExpense,
    balance: totals.totalIncome - totals.totalExpense,
    prevMonthExpense: prevTotals.totalExpense,
    expenseDeltaPct,
    byCategory: byCategory.map((item) => ({ ...item })),
    alerts,
  };
}

export function isWebhookProcessed(messageId: string): boolean {
  const db = getDb();
  const row = db
    .prepare("SELECT 1 AS found FROM processed_webhooks WHERE message_id = ?")
    .get(messageId) as unknown as { found?: number } | undefined;
  return Boolean(row?.found);
}

export function markWebhookProcessed(messageId: string): void {
  const db = getDb();
  db.prepare(
    "INSERT OR IGNORE INTO processed_webhooks (message_id) VALUES (?)"
  ).run(messageId);
}

export function getSetting(key: string): string {
  const db = getDb();
  const row = db
    .prepare("SELECT value FROM integration_settings WHERE key = ?")
    .get(key) as unknown as { value?: string } | undefined;
  return row?.value ?? "";
}

export function setSetting(key: string, value: string): void {
  const db = getDb();
  db.prepare(
    `INSERT INTO integration_settings (key, value, updated_at)
     VALUES (?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
  ).run(key, value);
}

export function getIntegrationConfig(): IntegrationConfig {
  const hasMsAutoRefresh = Boolean(
    process.env.MS_CLIENT_ID?.trim() &&
      (getSetting("ms_refresh_token") || process.env.MS_REFRESH_TOKEN?.trim())
  );

  return {
    excelItemId:
      getSetting("excel_item_id") || process.env.MS_EXCEL_ITEM_ID || "",
    excelSheetName:
      getSetting("excel_sheet_name") ||
      process.env.MS_EXCEL_SHEET_NAME ||
      "Financas",
    evolutionUrl:
      getSetting("evolution_url") || process.env.EVOLUTION_API_URL || "",
    evolutionInstance:
      getSetting("evolution_instance") ||
      process.env.EVOLUTION_INSTANCE ||
      "",
    whatsappAllowedNumber:
      getSetting("whatsapp_allowed_number") ||
      process.env.WHATSAPP_ALLOWED_NUMBER ||
      "",
    hasMsToken: Boolean(
      hasMsAutoRefresh || process.env.MS_ACCESS_TOKEN?.trim()
    ),
    hasMsAutoRefresh,
    hasMsClientId: Boolean(process.env.MS_CLIENT_ID?.trim()),
    hasEvolutionKey: Boolean(process.env.EVOLUTION_API_KEY?.trim()),
  };
}
