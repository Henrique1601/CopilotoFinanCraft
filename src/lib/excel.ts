import crypto from "node:crypto";
import {
  createTransaction,
  getIntegrationConfig,
  getMonthlySummary,
  getSetting,
  hasExternalTransaction,
  listUnsyncedTransactions,
  markTransactionsSynced,
  setSetting,
} from "./db";
import { CATEGORIES, type Category, type TransactionRecord } from "./types";

const GRAPH_BASE = "https://graph.microsoft.com/v1.0";
const MS_SCOPES = "Files.ReadWrite offline_access";

let cachedAccessToken: string | null = null;
let cachedTokenExpiresAt = 0;

export function getMicrosoftAuthUrl(origin: string): string {
  const clientId = process.env.MS_CLIENT_ID?.trim();
  if (!clientId) {
    throw new Error(
      "Configure MS_CLIENT_ID no .env.local antes de iniciar o OAuth da Microsoft."
    );
  }
  const redirectUri = `${origin}/api/integrations/excel/callback`;
  const params = new URLSearchParams({
    client_id: clientId,
    response_type: "code",
    redirect_uri: redirectUri,
    response_mode: "query",
    scope: MS_SCOPES,
  });
  return `https://login.microsoftonline.com/common/oauth2/v2.0/authorize?${params.toString()}`;
}

export async function exchangeMicrosoftCode(
  code: string,
  origin: string
): Promise<void> {
  const clientId = process.env.MS_CLIENT_ID?.trim();
  const clientSecret = process.env.MS_CLIENT_SECRET?.trim();
  if (!clientId) {
    throw new Error("MS_CLIENT_ID ausente no .env.local.");
  }

  const body = new URLSearchParams({
    client_id: clientId,
    code,
    redirect_uri: `${origin}/api/integrations/excel/callback`,
    grant_type: "authorization_code",
    scope: MS_SCOPES,
  });
  if (clientSecret) body.set("client_secret", clientSecret);

  const res = await fetch(
    "https://login.microsoftonline.com/common/oauth2/v2.0/token",
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
    }
  );

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Falha ao trocar código OAuth: ${err.slice(0, 180)}`);
  }

  const data = (await res.json()) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
  };

  if (data.refresh_token) {
    setSetting("ms_refresh_token", data.refresh_token);
  }
  if (data.access_token) {
    cachedAccessToken = data.access_token;
    cachedTokenExpiresAt = Date.now() + (data.expires_in ?? 3600) * 1000;
  }
}

async function resolveMsAccessToken(): Promise<string> {
  if (cachedAccessToken && Date.now() < cachedTokenExpiresAt - 60_000) {
    return cachedAccessToken;
  }

  const clientId = process.env.MS_CLIENT_ID?.trim();
  const clientSecret = process.env.MS_CLIENT_SECRET?.trim();
  const refreshToken =
    getSetting("ms_refresh_token") || process.env.MS_REFRESH_TOKEN?.trim();

  if (clientId && refreshToken) {
    const body = new URLSearchParams({
      client_id: clientId,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
      scope: MS_SCOPES,
    });
    if (clientSecret) body.set("client_secret", clientSecret);

    const res = await fetch(
      "https://login.microsoftonline.com/common/oauth2/v2.0/token",
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body,
      }
    );

    if (!res.ok) {
      throw new Error("Falha ao renovar token OAuth da Microsoft.");
    }

    const data = (await res.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
    };
    if (!data.access_token) {
      throw new Error("Resposta OAuth da Microsoft sem access_token.");
    }
    if (data.refresh_token) {
      setSetting("ms_refresh_token", data.refresh_token);
    }
    cachedAccessToken = data.access_token;
    cachedTokenExpiresAt = Date.now() + (data.expires_in ?? 3600) * 1000;
    return cachedAccessToken;
  }

  const direct = process.env.MS_ACCESS_TOKEN?.trim();
  if (direct) return direct;

  throw new Error(
    "Configure MS_CLIENT_ID + conecte via OAuth (renovação automática) ou informe MS_ACCESS_TOKEN no .env.local."
  );
}

function parseExcelDate(raw: unknown): string | null {
  if (typeof raw === "number" && raw > 20000) {
    const utcDays = Math.floor(raw - 25569);
    const date = new Date(utcDays * 86400 * 1000);
    return date.toISOString().slice(0, 10);
  }
  const str = String(raw ?? "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
  const br = str.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (br) {
    return `${br[3]}-${br[2].padStart(2, "0")}-${br[1].padStart(2, "0")}`;
  }
  return null;
}

function normalizeCategory(raw: unknown): Category {
  const val = String(raw ?? "").trim();
  const match = CATEGORIES.find(
    (c) => c.toLowerCase() === val.toLowerCase()
  );
  return match ?? "Outros";
}

function normalizeType(raw: unknown): "expense" | "income" {
  const val = String(raw ?? "").trim().toLowerCase();
  if (val === "income" || val === "receita" || val === "entrada") {
    return "income";
  }
  return "expense";
}

function parseAmount(raw: unknown): number | null {
  if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) {
    return Math.abs(raw);
  }
  const cleaned = String(raw ?? "")
    .replace(/r\$\s*/gi, "")
    .replace(/\./g, "")
    .replace(",", ".")
    .trim();
  const num = Number(cleaned);
  return Number.isFinite(num) && num > 0 ? Math.abs(num) : null;
}

function rowHash(parts: Array<string | number>): string {
  return (
    "excel:" +
    crypto
      .createHash("sha256")
      .update(parts.join("|"))
      .digest("hex")
      .slice(0, 16)
  );
}

export interface ExcelSyncResult {
  imported: number;
  exported: number;
  totalRowsInSheet: number;
}

export async function syncWithOneDriveExcel(): Promise<ExcelSyncResult> {
  const config = getIntegrationConfig();
  if (!config.excelItemId) {
    throw new Error(
      "Informe o Item ID da planilha do OneDrive nas configurações de Integração."
    );
  }

  const token = await resolveMsAccessToken();
  const sheet = encodeURIComponent(config.excelSheetName || "Financas");
  const item = encodeURIComponent(config.excelItemId);
  const headers = {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
  };

  const usedUrl = `${GRAPH_BASE}/me/drive/items/${item}/workbook/worksheets/${sheet}/usedRange(valuesOnly=true)`;
  let usedRes = await fetch(usedUrl, { headers });

  if (usedRes.status === 404) {
    const createSheetRes = await fetch(
      `${GRAPH_BASE}/me/drive/items/${item}/workbook/worksheets/add`,
      {
        method: "POST",
        headers,
        body: JSON.stringify({ name: config.excelSheetName || "FinanCraft" }),
      }
    );
    if (!createSheetRes.ok) {
      const errText = await createSheetRes.text();
      throw new Error(
        `Não foi possível criar a aba '${config.excelSheetName}': ${errText.slice(0, 180)}`
      );
    }
    usedRes = await fetch(usedUrl, { headers });
  }

  if (!usedRes.ok) {
    const errText = await usedRes.text();
    throw new Error(
      `Erro ao ler planilha no OneDrive (${usedRes.status}): ${errText.slice(0, 180)}`
    );
  }

  const usedData = (await usedRes.json()) as {
    values?: unknown[][];
    rowCount?: number;
  };
  const rawValues = usedData.values ?? [];
  const rows = rawValues.filter((r) =>
    r.some((cell) => String(cell ?? "").trim() !== "")
  );

  let imported = 0;
  const startIdx = rows.length > 0 && String(rows[0][0]).toLowerCase().includes("data") ? 1 : 0;

  for (let i = startIdx; i < rows.length; i++) {
    const row = rows[i];
    if (!row || row.length < 5) continue;

    const occurredAt = parseExcelDate(row[0]);
    const type = normalizeType(row[1]);
    const category = normalizeCategory(row[2]);
    const description = String(row[3] ?? "").trim();
    const amount = parseAmount(row[4]);
    const existingId = String(row[6] ?? "").trim();

    if (!occurredAt || !description || !amount) continue;
    if (existingId.startsWith("fc:")) continue;

    const extId = rowHash([occurredAt, type, category, description, amount]);
    if (hasExternalTransaction(extId)) continue;

    createTransaction({
      amount,
      type,
      category,
      description: description.slice(0, 120),
      rawInput: `[Excel] ${description}`,
      source: "excel",
      occurredAt,
      externalId: extId,
      syncedToExcel: 1,
    });
    imported++;
  }

  const unsynced = listUnsyncedTransactions();
  let exported = 0;

  if (unsynced.length > 0) {
    const needsHeader = rows.length === 0;
    const valuesToWrite: unknown[][] = [];

    if (needsHeader) {
      valuesToWrite.push([
        "Data",
        "Tipo",
        "Categoria",
        "Descrição",
        "Valor",
        "Origem",
        "ID_FinanCraft",
      ]);
    }

    for (const tx of unsynced) {
      valuesToWrite.push(transactionToExcelRow(tx));
    }

    const startRow = rows.length + 1;
    const endRow = startRow + valuesToWrite.length - 1;
    const address = `A${startRow}:G${endRow}`;

    const writeRes = await fetch(
      `${GRAPH_BASE}/me/drive/items/${item}/workbook/worksheets/${sheet}/range(address='${address}')`,
      {
        method: "PATCH",
        headers,
        body: JSON.stringify({ values: valuesToWrite }),
      }
    );

    if (!writeRes.ok) {
      const errText = await writeRes.text();
      throw new Error(
        `Erro ao gravar na planilha (${writeRes.status}): ${errText.slice(0, 180)}`
      );
    }

    markTransactionsSynced(unsynced.map((t) => t.id));
    exported = unsynced.length;
  }

  // Atualiza bloco de resumo por categoria (colunas I:K) para fórmulas nas abas mensais
  const currentMonth = new Date().toISOString().slice(0, 7);
  const summary = getMonthlySummary(currentMonth);
  const summaryRows: unknown[][] = [
    [`Resumo (${currentMonth})`, "Gasto", "Limite"],
    ...summary.alerts.map((a) => [a.category, a.spent, a.limit]),
  ];
  const summaryAddr = `I1:K${summaryRows.length}`;
  await fetch(
    `${GRAPH_BASE}/me/drive/items/${item}/workbook/worksheets/${sheet}/range(address='${summaryAddr}')`,
    {
      method: "PATCH",
      headers,
      body: JSON.stringify({ values: summaryRows }),
    }
  );

  return {
    imported,
    exported,
    totalRowsInSheet: rows.length + exported,
  };
}

export function triggerBackgroundExcelSync(): void {
  const cfg = getIntegrationConfig();
  if (!cfg.hasMsAutoRefresh || !cfg.excelItemId) return;
  void syncWithOneDriveExcel().catch(() => {});
}

function transactionToExcelRow(tx: TransactionRecord): unknown[] {
  return [
    tx.occurredAt,
    tx.type === "income" ? "Receita" : "Despesa",
    tx.category,
    tx.description,
    tx.amount,
    tx.source,
    `fc:${tx.id}`,
  ];
}
