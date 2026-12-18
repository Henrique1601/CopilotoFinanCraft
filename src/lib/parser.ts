import {
  CATEGORIES,
  type Category,
  type ParsedTransaction,
  ParsedTransactionSchema,
} from "./types";

const INCOME_KEYWORDS = [
  "recebi",
  "ganhei",
  "salário",
  "salario",
  "freela",
  "freelance",
  "pix recebido",
  "entrada",
  "reembolso",
  "rendeu",
  "dividendo",
  "bônus",
  "bonus",
  "venda",
];

const CATEGORY_RULES: Array<{ category: Category; keywords: string[] }> = [
  {
    category: "Alimentação",
    keywords: [
      "mercado",
      "supermercado",
      "ifood",
      "restaurante",
      "almoço",
      "almoco",
      "jantar",
      "café",
      "cafe",
      "padaria",
      "lanche",
      "pizza",
      "hamburguer",
      "delivery",
      "açougue",
      "feira",
    ],
  },
  {
    category: "Transporte",
    keywords: [
      "uber",
      "99",
      "táxi",
      "taxi",
      "gasolina",
      "etanol",
      "combustível",
      "combustivel",
      "posto",
      "metrô",
      "metro",
      "ônibus",
      "onibus",
      "estacionamento",
      "pedágio",
      "pedagio",
      "passagem",
    ],
  },
  {
    category: "Moradia",
    keywords: [
      "aluguel",
      "condomínio",
      "condominio",
      "luz",
      "energia",
      "água",
      "agua",
      "internet",
      "gás",
      "gas",
      "iptu",
      "reparo",
      "casa",
    ],
  },
  {
    category: "Saúde",
    keywords: [
      "farmácia",
      "farmacia",
      "remédio",
      "remedio",
      "médico",
      "medico",
      "consulta",
      "exame",
      "dentista",
      "academia",
      "terapia",
      "plano de saúde",
    ],
  },
  {
    category: "Assinaturas",
    keywords: [
      "netflix",
      "spotify",
      "youtube",
      "amazon prime",
      "icloud",
      "chatgpt",
      "gemini",
      "assinatura",
      "mensalidade",
      "streaming",
      "software",
    ],
  },
  {
    category: "Lazer",
    keywords: [
      "cinema",
      "show",
      "bar",
      "cerveja",
      "viagem",
      "hotel",
      "jogo",
      "steam",
      "ingresso",
      "festa",
    ],
  },
  {
    category: "Educação",
    keywords: [
      "curso",
      "livro",
      "faculdade",
      "escola",
      "mensalidade escolar",
      "udemy",
      "workshop",
      "mentoria",
    ],
  },
  {
    category: "Salário",
    keywords: ["salário", "salario", "holerite", "pagamento mensal"],
  },
  {
    category: "Freelance",
    keywords: ["freela", "freelance", "projeto", "consultoria", "cliente"],
  },
];

function formatDateLocal(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function extractDate(text: string, baseDateIso: string): string {
  const lower = text.toLowerCase();
  const base = new Date(`${baseDateIso}T12:00:00`);

  if (lower.includes("anteontem")) {
    base.setDate(base.getDate() - 2);
    return formatDateLocal(base);
  }
  if (lower.includes("ontem")) {
    base.setDate(base.getDate() - 1);
    return formatDateLocal(base);
  }

  const slashMatch = lower.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/);
  if (slashMatch) {
    const day = Number(slashMatch[1]);
    const month = Number(slashMatch[2]);
    const rawYear = slashMatch[3];
    const year = rawYear
      ? rawYear.length === 2
        ? 2000 + Number(rawYear)
        : Number(rawYear)
      : base.getFullYear();
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    }
  }

  return baseDateIso;
}

function extractAmount(text: string): number | null {
  const normalized = text
    .replace(/r\$\s*/gi, "")
    .replace(/\b(\d+)\s+reais\b/gi, "$1")
    .replace(/\b(\d+)\s+conto\b/gi, "$1");

  const brMatch = normalized.match(/\b(\d{1,3}(?:\.\d{3})*,\d{1,2})\b/);
  if (brMatch) {
    const value = Number(brMatch[1].replace(/\./g, "").replace(",", "."));
    if (Number.isFinite(value) && value > 0) return value;
  }

  const decMatch = normalized.match(/\b(\d+(?:[.,]\d{1,2})?)\b/);
  if (decMatch) {
    const value = Number(decMatch[1].replace(",", "."));
    if (Number.isFinite(value) && value > 0) return value;
  }

  return null;
}

function buildDescription(rawText: string): string {
  const cleaned = rawText
    .replace(/r\$\s*/gi, "")
    .replace(/\s+/g, " ")
    .trim();
  if (cleaned.length <= 80) return cleaned;
  return `${cleaned.slice(0, 77)}...`;
}

export function parseLocally(
  rawText: string,
  baseDateIso = formatDateLocal(new Date())
): ParsedTransaction {
  const amount = extractAmount(rawText);
  if (!amount) {
    throw new Error(
      "Não encontrei um valor numérico. Exemplo: 'Gastei 45 no mercado'."
    );
  }

  const lower = rawText.toLowerCase();
  const isIncome = INCOME_KEYWORDS.some((kw) => lower.includes(kw));
  const type = isIncome ? "income" : "expense";

  let category: Category = isIncome ? "Freelance" : "Outros";
  for (const rule of CATEGORY_RULES) {
    if (rule.keywords.some((kw) => lower.includes(kw))) {
      category = rule.category;
      break;
    }
  }

  const occurredAt = extractDate(rawText, baseDateIso);
  const description = buildDescription(rawText);

  return ParsedTransactionSchema.parse({
    amount,
    type,
    category,
    description,
    occurredAt,
    confidence: "local",
  });
}

async function parseWithGemini(
  rawText: string,
  baseDateIso: string,
  apiKey: string
): Promise<ParsedTransaction | null> {
  const prompt = `Extraia uma transação financeira em JSON a partir da frase em português.
Data de referência (hoje): ${baseDateIso}.
Categorias permitidas: ${CATEGORIES.join(", ")}.
Retorne APENAS JSON válido no formato:
{"amount": number, "type": "expense" | "income", "category": string, "description": string, "occurredAt": "YYYY-MM-DD", "confidence": "ai"}
Frase: "${rawText}"`;

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          responseMimeType: "application/json",
          temperature: 0.1,
        },
      }),
    }
  );

  if (!response.ok) return null;
  const data = (await response.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const rawJson = data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!rawJson) return null;

  const parsed = ParsedTransactionSchema.safeParse({
    ...JSON.parse(rawJson),
    confidence: "ai",
  });
  return parsed.success ? parsed.data : null;
}

async function parseWithOpenAI(
  rawText: string,
  baseDateIso: string,
  apiKey: string
): Promise<ParsedTransaction | null> {
  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: "gpt-4o-mini",
      temperature: 0.1,
      response_format: { type: "json_object" },
      messages: [
        {
          role: "system",
          content: `Extraia transação financeira em JSON. Hoje: ${baseDateIso}. Categorias: ${CATEGORIES.join(", ")}. Campos: amount (number > 0), type ("expense"|"income"), category, description (curta), occurredAt (YYYY-MM-DD), confidence ("ai").`,
        },
        { role: "user", content: rawText },
      ],
    }),
  });

  if (!response.ok) return null;
  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const rawJson = data.choices?.[0]?.message?.content;
  if (!rawJson) return null;

  const parsed = ParsedTransactionSchema.safeParse({
    ...JSON.parse(rawJson),
    confidence: "ai",
  });
  return parsed.success ? parsed.data : null;
}

function addMonthsIso(baseIso: string, monthsToAdd: number): string {
  const [y, m, d] = baseIso.split("-").map(Number);
  const target = new Date(y, (m || 1) - 1 + monthsToAdd, 1);
  const lastDay = new Date(
    target.getFullYear(),
    target.getMonth() + 1,
    0
  ).getDate();
  const safeDay = Math.min(d || 1, lastDay);
  return `${target.getFullYear()}-${String(target.getMonth() + 1).padStart(2, "0")}-${String(safeDay).padStart(2, "0")}`;
}

function detectInstallments(
  rawText: string
): { count: number; perInstallment: number } | null {
  const perMatch = rawText.match(
    /\b(\d{1,2})\s*x\s+(?:de\s+)?(?:r\$\s*)?(\d+(?:[.,]\d{1,2})?)\b/i
  );
  if (perMatch) {
    const count = Number(perMatch[1]);
    const val = Number(perMatch[2].replace(",", "."));
    if (count >= 2 && count <= 24 && Number.isFinite(val) && val > 0) {
      return { count, perInstallment: val };
    }
  }

  const totalMatch = rawText.match(
    /(?:r\$\s*)?(\d+(?:[.,]\d{1,2})?)\s+(?:em|parcelado\s+em)\s+(\d{1,2})\s*x\b/i
  );
  if (totalMatch) {
    const total = Number(totalMatch[1].replace(",", "."));
    const count = Number(totalMatch[2]);
    if (count >= 2 && count <= 24 && Number.isFinite(total) && total > 0) {
      return {
        count,
        perInstallment: Math.round((total / count) * 100) / 100,
      };
    }
  }

  return null;
}

export async function parseNaturalFinanceInputs(
  rawText: string,
  baseDateIso = formatDateLocal(new Date())
): Promise<ParsedTransaction[]> {
  const base = await parseNaturalFinanceInput(rawText, baseDateIso);
  const installment = detectInstallments(rawText);
  if (!installment) return [base];

  const results: ParsedTransaction[] = [];
  for (let i = 0; i < installment.count; i++) {
    const suffix = ` (${i + 1}/${installment.count})`;
    const maxDesc = 120 - suffix.length;
    results.push({
      ...base,
      amount: installment.perInstallment,
      occurredAt: addMonthsIso(base.occurredAt, i),
      description: `${base.description.slice(0, maxDesc)}${suffix}`,
    });
  }
  return results;
}

export async function parseNaturalFinanceInput(
  rawText: string,
  baseDateIso = formatDateLocal(new Date())
): Promise<ParsedTransaction> {
  const trimmed = rawText.trim();
  if (!trimmed) {
    throw new Error("Informe um texto ou áudio transcrito para lançar.");
  }

  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  if (geminiKey) {
    try {
      const aiResult = await parseWithGemini(trimmed, baseDateIso, geminiKey);
      if (aiResult) return aiResult;
    } catch {
      // Fallback silencioso para o parser local determinístico
    }
  }

  const openAiKey = process.env.OPENAI_API_KEY?.trim();
  if (openAiKey) {
    try {
      const aiResult = await parseWithOpenAI(trimmed, baseDateIso, openAiKey);
      if (aiResult) return aiResult;
    } catch {
      // Fallback silencioso para o parser local determinístico
    }
  }

  return parseLocally(trimmed, baseDateIso);
}
