import { NextRequest, NextResponse } from "next/server";
import {
  createTransaction,
  getIntegrationConfig,
  getMonthlySummary,
  isWebhookProcessed,
  markWebhookProcessed,
} from "@/lib/db";
import { triggerBackgroundExcelSync } from "@/lib/excel";
import { parseNaturalFinanceInputs } from "@/lib/parser";
import {
  extractEvolutionMessage,
  sendEvolutionReply,
  transcribeWhatsAppAudioWithGemini,
} from "@/lib/whatsapp";

function formatBRL(value: number): string {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(value);
}

export async function POST(request: NextRequest) {
  try {
    const expectedSecret = process.env.WHATSAPP_WEBHOOK_SECRET?.trim();
    if (expectedSecret) {
      const provided =
        request.headers.get("x-webhook-secret") ||
        request.headers.get("apikey") ||
        request.nextUrl.searchParams.get("secret");
      if (provided !== expectedSecret) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }
    }

    const payload = (await request.json()) as Record<string, unknown>;
    const msg = extractEvolutionMessage(payload);
    if (!msg) {
      return NextResponse.json({ ok: true, ignored: "non-message-event" });
    }

    if (isWebhookProcessed(msg.messageId)) {
      return NextResponse.json({ ok: true, ignored: "duplicate" });
    }

    if (msg.text?.startsWith("[FinanCraft]")) {
      return NextResponse.json({ ok: true, ignored: "bot-reply" });
    }

    const allowSelf = process.env.WHATSAPP_ALLOW_SELF === "true";
    if (msg.fromMe && !allowSelf) {
      return NextResponse.json({ ok: true, ignored: "from-me" });
    }

    const config = getIntegrationConfig();
    if (config.whatsappAllowedNumber) {
      const normalizedAllowed = config.whatsappAllowedNumber.replace(/\D/g, "");
      const normalizedSender = msg.remoteJid.replace(/\D/g, "");
      if (normalizedAllowed && !normalizedSender.includes(normalizedAllowed)) {
        return NextResponse.json({ ok: true, ignored: "number-not-allowed" });
      }
    }

    markWebhookProcessed(msg.messageId);

    let textToParse = msg.text;
    if (!textToParse && msg.hasAudio) {
      textToParse = await transcribeWhatsAppAudioWithGemini(msg.rawKey);
      if (!textToParse) {
        await sendEvolutionReply(
          msg.remoteJid,
          "Recebi seu áudio, mas preciso de GEMINI_API_KEY configurada para transcrever. Pode enviar em texto?"
        );
        return NextResponse.json({ ok: true, status: "audio-needs-gemini" });
      }
    }

    if (!textToParse) {
      return NextResponse.json({ ok: true, ignored: "empty-text" });
    }

    const parsedList = await parseNaturalFinanceInputs(textToParse);
    const createdList = parsedList.map((item, idx) =>
      createTransaction({
        amount: item.amount,
        type: item.type,
        category: item.category,
        description: item.description,
        rawInput: textToParse,
        source: "whatsapp",
        occurredAt: item.occurredAt,
        externalId:
          parsedList.length > 1
            ? `wa:${msg.messageId}:${idx + 1}`
            : `wa:${msg.messageId}`,
      })
    );

    triggerBackgroundExcelSync();

    const tx = createdList[0];
    const summary = getMonthlySummary(tx.occurredAt.slice(0, 7));
    const catAlert = summary.alerts.find((a) => a.category === tx.category);

    let replyText =
      createdList.length > 1
        ? `Registrado em ${createdList.length}x: ${tx.category} (${formatBRL(tx.amount)}/mês) a partir de ${tx.occurredAt.split("-").reverse().join("/")}.`
        : `Registrado: ${tx.category} (${formatBRL(tx.amount)}) em ${tx.occurredAt.split("-").reverse().join("/")}.`;
    if (catAlert && catAlert.status === "exceeded") {
      replyText += ` Alerta: orçamento de ${tx.category} estourado (${catAlert.percentage}%).`;
    } else if (catAlert && catAlert.status === "warning") {
      replyText += ` Atenção: você já usou ${catAlert.percentage}% do orçamento de ${tx.category}.`;
    }

    await sendEvolutionReply(msg.remoteJid, replyText);

    return NextResponse.json(
      { ok: true, transaction: tx, reply: replyText },
      { status: 201 }
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Erro ao processar webhook.";
    return NextResponse.json({ ok: false, error: message }, { status: 200 });
  }
}
