import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  createTransaction,
  getMonthlySummary,
  listTransactions,
} from "@/lib/db";
import { triggerBackgroundExcelSync } from "@/lib/excel";
import { parseNaturalFinanceInputs } from "@/lib/parser";
import { CATEGORIES } from "@/lib/types";

const CreateBodySchema = z.object({
  rawInput: z.string().min(1).max(400),
  source: z.enum(["voice", "text"]).default("text"),
  isRecurring: z.boolean().optional(),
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

    const { rawInput, source, isRecurring, override } = parsedBody.data;
    const items = override
      ? [{ ...override, confidence: "local" as const }]
      : await parseNaturalFinanceInputs(rawInput);

    const created = items.map((item) =>
      createTransaction({
        amount: item.amount,
        type: item.type,
        category: item.category,
        description: item.description,
        rawInput,
        source,
        occurredAt: item.occurredAt,
        isRecurring: isRecurring ? 1 : 0,
      })
    );

    triggerBackgroundExcelSync();

    const first = created[0];
    const month = first.occurredAt.slice(0, 7);
    const summary = getMonthlySummary(month);

    return NextResponse.json(
      {
        transaction: first,
        transactions: created,
        summary,
        confidence: items[0].confidence,
      },
      { status: 201 }
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Erro ao processar lançamento.";
    return NextResponse.json({ error: message }, { status: 422 });
  }
}
