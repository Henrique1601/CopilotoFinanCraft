import { NextResponse } from "next/server";
import { getMonthlySummary } from "@/lib/db";
import { syncWithOneDriveExcel } from "@/lib/excel";

export async function POST() {
  try {
    const result = await syncWithOneDriveExcel();
    const currentMonth = new Date().toISOString().slice(0, 7);
    const summary = getMonthlySummary(currentMonth);

    return NextResponse.json({
      ok: true,
      ...result,
      summary,
    });
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : "Erro ao sincronizar com o OneDrive Excel.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
