import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { deleteTransaction, updateTransaction } from "@/lib/db";
import { triggerBackgroundExcelSync } from "@/lib/excel";
import { CATEGORIES } from "@/lib/types";

const PatchSchema = z.object({
  amount: z.number().positive().optional(),
  type: z.enum(["expense", "income"]).optional(),
  category: z.enum(CATEGORIES).optional(),
  description: z.string().min(1).max(120).optional(),
  occurredAt: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  isRecurring: z.number().int().min(0).max(1).optional(),
});

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const numericId = Number(id);
  if (!Number.isInteger(numericId) || numericId <= 0) {
    return NextResponse.json({ error: "ID inválido" }, { status: 400 });
  }

  const body = await request.json();
  const parsed = PatchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Dados inválidos" }, { status: 400 });
  }

  const updated = updateTransaction(numericId, parsed.data);
  if (!updated) {
    return NextResponse.json(
      { error: "Lançamento não encontrado" },
      { status: 404 }
    );
  }

  triggerBackgroundExcelSync();
  return NextResponse.json({ transaction: updated });
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const numericId = Number(id);
  if (!Number.isInteger(numericId) || numericId <= 0) {
    return NextResponse.json({ error: "ID inválido" }, { status: 400 });
  }

  const removed = deleteTransaction(numericId);
  if (!removed) {
    return NextResponse.json(
      { error: "Lançamento não encontrado" },
      { status: 404 }
    );
  }

  return NextResponse.json({ ok: true });
}
