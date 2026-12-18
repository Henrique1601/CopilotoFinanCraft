import { z } from "zod";

export const CATEGORIES = [
  "Alimentação",
  "Transporte",
  "Moradia",
  "Saúde",
  "Lazer",
  "Assinaturas",
  "Educação",
  "Salário",
  "Freelance",
  "Outros",
] as const;

export type Category = (typeof CATEGORIES)[number];

export const TRANSACTION_SOURCES = [
  "voice",
  "text",
  "whatsapp",
  "excel",
] as const;

export type TransactionSource = (typeof TRANSACTION_SOURCES)[number];

export const ParsedTransactionSchema = z.object({
  amount: z.number().positive("Valor deve ser maior que zero"),
  type: z.enum(["expense", "income"]),
  category: z.enum(CATEGORIES),
  description: z.string().min(1).max(120),
  occurredAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  confidence: z.enum(["ai", "local"]),
});

export type ParsedTransaction = z.infer<typeof ParsedTransactionSchema>;

export interface TransactionRecord {
  id: number;
  amount: number;
  type: "expense" | "income";
  category: Category;
  description: string;
  rawInput: string;
  source: TransactionSource;
  occurredAt: string;
  createdAt: string;
  externalId: string | null;
  syncedToExcel: number;
  isRecurring: number;
}

export interface BudgetRecord {
  category: Category;
  monthlyLimit: number;
}

export interface BudgetAlert {
  category: Category;
  spent: number;
  limit: number;
  percentage: number;
  status: "ok" | "warning" | "exceeded";
}

export interface MonthlySummary {
  month: string;
  totalIncome: number;
  totalExpense: number;
  balance: number;
  prevMonthExpense: number;
  expenseDeltaPct: number | null;
  byCategory: Array<{ category: Category; total: number }>;
  alerts: BudgetAlert[];
}

export interface IntegrationConfig {
  excelItemId: string;
  excelSheetName: string;
  evolutionUrl: string;
  evolutionInstance: string;
  whatsappAllowedNumber: string;
  hasMsToken: boolean;
  hasMsAutoRefresh: boolean;
  hasMsClientId: boolean;
  hasEvolutionKey: boolean;
}
