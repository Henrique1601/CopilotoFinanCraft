import { NextRequest, NextResponse } from "next/server";
import { getIntegrationConfig, getMonthlySummary } from "@/lib/db";
import { sendEvolutionReply } from "@/lib/whatsapp";

function formatBRL(value: number): string {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(value);
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      number?: string;
      month?: string;
    };

    const config = getIntegrationConfig();
    const targetNumber = (
      body.number ||
      config.whatsappAllowedNumber ||
      ""
    ).replace(/\D/g, "");

    if (!targetNumber) {
      return NextResponse.json(
        {
          error:
            "Informe um número em 'Número permitido' nas Integrações para enviar o resumo.",
        },
        { status: 400 }
      );
    }

    const month = body.month || new Date().toISOString().slice(0, 7);
    const summary = getMonthlySummary(month);
    const alerts = summary.alerts
      .filter((a) => a.status !== "ok")
      .map((a) => `${a.category}: ${a.percentage}%`)
      .join(", ");

    const msg = `Resumo (${month}): Saldo ${formatBRL(summary.balance)} | Entradas ${formatBRL(summary.totalIncome)} | Saídas ${formatBRL(summary.totalExpense)}.${alerts ? ` Alertas: ${alerts}.` : " Todos os orçamentos sob controle."}`;

    const sent = await sendEvolutionReply(
      `${targetNumber}@s.whatsapp.net`,
      msg
    );

    if (!sent) {
      return NextResponse.json(
        { error: "Falha ao enviar via Evolution API. Verifique a instância." },
        { status: 502 }
      );
    }

    return NextResponse.json({ ok: true, message: msg });
  } catch {
    return NextResponse.json(
      { error: "Erro ao enviar resumo no WhatsApp." },
      { status: 500 }
    );
  }
}
