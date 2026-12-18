import { getIntegrationConfig } from "./db";

export interface EvolutionIncomingMessage {
  messageId: string;
  remoteJid: string;
  fromMe: boolean;
  text: string | null;
  hasAudio: boolean;
  rawKey: Record<string, unknown>;
}

export function extractEvolutionMessage(
  payload: Record<string, unknown>
): EvolutionIncomingMessage | null {
  const data = (payload.data ?? payload) as Record<string, unknown>;
  const key = (data.key ?? {}) as Record<string, unknown>;
  const message = (data.message ?? {}) as Record<string, unknown>;

  const messageId = String(key.id ?? "");
  const remoteJid = String(key.remoteJid ?? "");
  const fromMe = Boolean(key.fromMe);

  if (!messageId || !remoteJid) return null;

  const extended = message.extendedTextMessage as
    | Record<string, unknown>
    | undefined;
  const text =
    typeof message.conversation === "string"
      ? message.conversation
      : typeof extended?.text === "string"
        ? extended.text
        : null;

  const hasAudio = Boolean(message.audioMessage);

  return {
    messageId,
    remoteJid,
    fromMe,
    text: text?.trim() || null,
    hasAudio,
    rawKey: key,
  };
}

export async function transcribeWhatsAppAudioWithGemini(
  rawKey: Record<string, unknown>
): Promise<string | null> {
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  const evoKey = process.env.EVOLUTION_API_KEY?.trim();
  const config = getIntegrationConfig();

  if (!geminiKey || !evoKey || !config.evolutionUrl || !config.evolutionInstance) {
    return null;
  }

  const baseUrl = config.evolutionUrl.replace(/\/+$/, "");
  const mediaRes = await fetch(
    `${baseUrl}/chat/getBase64FromMediaMessage/${encodeURIComponent(config.evolutionInstance)}`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: evoKey,
      },
      body: JSON.stringify({ message: { key: rawKey }, convertToMp4: false }),
    }
  );

  if (!mediaRes.ok) return null;
  const mediaJson = (await mediaRes.json()) as {
    base64?: string;
    mimetype?: string;
  };
  if (!mediaJson.base64) return null;

  const geminiRes = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${geminiKey}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              {
                inlineData: {
                  mimeType: mediaJson.mimetype || "audio/ogg",
                  data: mediaJson.base64,
                },
              },
              {
                text: "Transcreva exatamente o que foi dito neste áudio em português, sem comentários extras.",
              },
            ],
          },
        ],
      }),
    }
  );

  if (!geminiRes.ok) return null;
  const gemJson = (await geminiRes.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  return gemJson.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || null;
}

export async function sendEvolutionReply(
  remoteJid: string,
  text: string
): Promise<boolean> {
  const config = getIntegrationConfig();
  const evoKey = process.env.EVOLUTION_API_KEY?.trim();

  if (!evoKey || !config.evolutionUrl || !config.evolutionInstance) {
    return false;
  }

  const baseUrl = config.evolutionUrl.replace(/\/+$/, "");
  const number = remoteJid.replace(/@s\.whatsapp\.net$/, "");

  const res = await fetch(
    `${baseUrl}/message/sendText/${encodeURIComponent(config.evolutionInstance)}`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: evoKey,
      },
      body: JSON.stringify({
        number,
        text: `[FinanCraft] ${text}`,
      }),
    }
  );

  return res.ok;
}
