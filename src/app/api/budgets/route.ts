import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { listBudgets, upsertBudget } from "@/lib/db";
import { CATEGORIES } from "@/lib/types";

const UpdateBudgetSchema = z.object({
  category: z.enum(CATEGORIES),
  monthlyLimit: z.number().nonnegative(),
});

export async function GET() {
  return NextResponse.json({ budgets: listBudgets() });
}

export async function PUT(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = UpdateBudgetSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Orçamento inválido" }, { status: 400 });
    }

    upsertBudget(parsed.data.category, parsed.data.monthlyLimit);
    return NextResponse.json({ ok: true, budgets: listBudgets() });
  } catch {
    return NextResponse.json(
      { error: "Erro ao atualizar orçamento" },
      { status: 500 }
    );
  }
}
