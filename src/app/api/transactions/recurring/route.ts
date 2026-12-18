import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  cloneRecurringFromPreviousMonth,
  getMonthlySummary,
  listTransactions,
} from "@/lib/db";
import { triggerBackgroundExcelSync } from "@/lib/excel";

const RecurringSchema = z.object({
  month: z.string().regex(/^\d{4}-\d{2}$/),
});

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = RecurringSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Mês inválido" }, { status: 400 });
    }

    const cloned = cloneRecurringFromPreviousMonth(parsed.data.month);
    if (cloned > 0) {
      triggerBackgroundExcelSync();
    }

    const transactions = listTransactions(parsed.data.month);
    const summary = getMonthlySummary(parsed.data.month);

    return NextResponse.json({ ok: true, cloned, transactions, summary });
  } catch {
    return NextResponse.json(
      { error: "Erro ao importar lançamentos fixos." },
      { status: 500 }
    );
  }
}
