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
  source: "voice" | "text";
  occurredAt: string;
  createdAt: string;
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
  byCategory: Array<{ category: Category; total: number }>;
  alerts: BudgetAlert[];
}
