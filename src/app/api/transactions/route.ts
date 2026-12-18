import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  createTransaction,
  getMonthlySummary,
  listTransactions,
} from "@/lib/db";
import { parseNaturalFinanceInput } from "@/lib/parser";
import { CATEGORIES } from "@/lib/types";

const CreateBodySchema = z.object({
  rawInput: z.string().min(1).max(400),
  source: z.enum(["voice", "text"]).default("text"),
  override: z
    .object({
      amount: z.number().positive(),
      type: z.enum(["expense", "income"]),
      category: z.enum(CATEGORIES),
      description: z.string().min(1).max(120),
      occurredAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    })
    .optional(),
});

export async function GET(request: NextRequest) {
  const month =
    request.nextUrl.searchParams.get("month") ||
    new Date().toISOString().slice(0, 7);

  const transactions = listTransactions(month);
  const summary = getMonthlySummary(month);
  return NextResponse.json({ transactions, summary });
}

export async function POST(request: NextRequest) {
  try {
    const json = await request.json();
    const parsedBody = CreateBodySchema.safeParse(json);
    if (!parsedBody.success) {
      return NextResponse.json(
        { error: "Dados inválidos", details: parsedBody.error.flatten() },
        { status: 400 }
      );
    }

    const { rawInput, source, override } = parsedBody.data;
    const structured = override
      ? { ...override, confidence: "local" as const }
      : await parseNaturalFinanceInput(rawInput);

    const transaction = createTransaction({
      amount: structured.amount,
      type: structured.type,
      category: structured.category,
      description: structured.description,
      rawInput,
      source,
      occurredAt: structured.occurredAt,
    });

    const month = structured.occurredAt.slice(0, 7);
    const summary = getMonthlySummary(month);

    return NextResponse.json(
      { transaction, summary, confidence: structured.confidence },
      { status: 201 }
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Erro ao processar lançamento.";
    return NextResponse.json({ error: message }, { status: 422 });
  }
}
