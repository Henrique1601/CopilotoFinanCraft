import { NextRequest, NextResponse } from "next/server";
import { deleteTransaction } from "@/lib/db";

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
