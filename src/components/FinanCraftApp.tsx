"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import type {
  BudgetAlert,
  Category,
  MonthlySummary,
  TransactionRecord,
} from "@/lib/types";
import {
  BrandMark,
  ChevronIcon,
  MicIcon,
  StopIcon,
  TrashIcon,
} from "./Icons";
import IntegrationsPanel from "./IntegrationsPanel";

interface SpeechRecognitionEventLike {
  results: ArrayLike<ArrayLike<{ transcript: string }>>;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

declare global {
  interface Window {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  }
}

const EXAMPLE_PROMPTS = [
  "Gastei 48,90 no mercado hoje",
  "Paguei 32 no Uber ontem",
  "Assinatura Spotify 21,90",
  "Recebi 1850 de freelance",
];

function formatBRL(value: number): string {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(value);
}

function formatMonthLabel(monthIso: string): string {
  const [year, month] = monthIso.split("-").map(Number);
  const date = new Date(year, (month || 1) - 1, 1);
  const formatted = new Intl.DateTimeFormat("pt-BR", {
    month: "long",
    year: "numeric",
  }).format(date);
  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
}

function shiftMonth(monthIso: string, delta: number): string {
  const [year, month] = monthIso.split("-").map(Number);
  const date = new Date(year, (month || 1) - 1 + delta, 1);
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

export default function FinanCraftApp({
  initialMonth,
  initialTransactions,
  initialSummary,
}: {
  initialMonth: string;
  initialTransactions: TransactionRecord[];
  initialSummary: MonthlySummary;
}) {
  const [month, setMonth] = useState(initialMonth);
  const [transactions, setTransactions] =
    useState<TransactionRecord[]>(initialTransactions);
  const [summary, setSummary] = useState<MonthlySummary>(initialSummary);

  const [input, setInput] = useState("");
  const [inputSource, setInputSource] = useState<"text" | "voice">("text");
  const [isListening, setIsListening] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);

  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const [editingLimit, setEditingLimit] = useState("");
  const [showIntegrations, setShowIntegrations] = useState(false);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const fetchMonthData = useCallback(async (targetMonth: string) => {
    const res = await fetch(`/api/transactions?month=${targetMonth}`);
    if (!res.ok) return;
    const data = (await res.json()) as {
      transactions: TransactionRecord[];
      summary: MonthlySummary;
    };
    setTransactions(data.transactions);
    setSummary(data.summary);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === "/" &&
        document.activeElement?.tagName !== "INPUT" &&
        document.activeElement?.tagName !== "TEXTAREA"
      ) {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const handleMonthChange = async (delta: number) => {
    const next = shiftMonth(month, delta);
    setMonth(next);
    await fetchMonthData(next);
  };

  const toggleVoice = () => {
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }

    const SpeechCtor =
      window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechCtor) {
      setFeedback({
        kind: "error",
        text: "Seu navegador não suporta ditado por voz. Digite o lançamento no campo ao lado.",
      });
      return;
    }

    const recognition = new SpeechCtor();
    recognition.lang = "pt-BR";
    recognition.interimResults = true;
    recognition.continuous = false;

    recognition.onresult = (event) => {
      let transcript = "";
      for (let i = 0; i < event.results.length; i++) {
        transcript += event.results[i][0]?.transcript ?? "";
      }
      setInput(transcript.trim());
      setInputSource("voice");
    };

    recognition.onerror = () => {
      setIsListening(false);
      setFeedback({
        kind: "error",
        text: "Não foi possível captar áudio. Verifique a permissão do microfone.",
      });
    };

    recognition.onend = () => {
      setIsListening(false);
    };

    recognitionRef.current = recognition;
    setFeedback(null);
    setIsListening(true);
    recognition.start();
  };

  const submitTransaction = async (
    textToSubmit: string,
    source: "text" | "voice"
  ) => {
    const trimmed = textToSubmit.trim();
    if (!trimmed || isSubmitting) return;

    setIsSubmitting(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/transactions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rawInput: trimmed, source }),
      });

      const data = (await res.json()) as {
        error?: string;
        transaction?: TransactionRecord;
        summary?: MonthlySummary;
        confidence?: "ai" | "local";
      };

      if (!res.ok || !data.transaction) {
        setFeedback({
          kind: "error",
          text: data.error || "Não foi possível registrar o lançamento.",
        });
        return;
      }

      const txMonth = data.transaction.occurredAt.slice(0, 7);
      if (txMonth !== month) {
        setMonth(txMonth);
      }
      await fetchMonthData(txMonth);

      setInput("");
      setInputSource("text");
      setFeedback({
        kind: "success",
        text: `Registrado: ${data.transaction.category} (${formatBRL(data.transaction.amount)}) em ${data.transaction.occurredAt.split("-").reverse().join("/")}`,
      });
    } catch {
      setFeedback({
        kind: "error",
        text: "Falha de conexão ao salvar lançamento.",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (id: number) => {
    const res = await fetch(`/api/transactions/${id}`, { method: "DELETE" });
    if (res.ok) {
      await fetchMonthData(month);
    }
  };

  const handleSaveBudget = async (category: Category) => {
    const parsed = Number(editingLimit.replace(",", "."));
    if (!Number.isFinite(parsed) || parsed < 0) {
      setEditingCategory(null);
      return;
    }

    const res = await fetch("/api/budgets", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ category, monthlyLimit: parsed }),
    });

    if (res.ok) {
      setEditingCategory(null);
      await fetchMonthData(month);
    }
  };

  const activeAlerts: BudgetAlert[] = summary.alerts.filter(
    (a) => a.status === "warning" || a.status === "exceeded"
  );

  const totalFlow = summary.totalIncome + summary.totalExpense;
  const incomeRatio =
    totalFlow > 0 ? Math.round((summary.totalIncome / totalFlow) * 100) : 50;

  return (
    <div className="mx-auto max-w-5xl px-5 py-10 md:px-8 md:py-14">
      {/* Header Editorial */}
      <header className="mb-10 flex flex-col gap-4 border-b border-[#EAEAEA] pb-6 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3.5">
          <BrandMark className="h-9 w-9 shrink-0" />
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="font-editorial text-2xl font-medium tracking-[-0.02em] text-[#111111]">
                FinanCraft
              </h1>
              <span className="rounded-full bg-[#E1F3FE] px-2.5 py-0.5 text-[11px] font-medium uppercase tracking-[0.05em] text-[#1F6C9F]">
                Copiloto
              </span>
            </div>
            <p className="text-sm text-[#787774]">
              Fale ou digite qualquer gasto. Orçamentos vigiados em tempo real.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setShowIntegrations((prev) => !prev)}
            className={`mr-1 rounded-[6px] border px-3 py-1.5 text-xs font-medium transition ${
              showIntegrations
                ? "border-[#111111] bg-[#111111] text-white"
                : "border-[#EAEAEA] bg-white text-[#111111] hover:bg-[#FBFBFA]"
            }`}
          >
            Integrações
          </button>
          <button
            type="button"
            onClick={() => handleMonthChange(-1)}
            aria-label="Mês anterior"
            className="flex h-8 w-8 items-center justify-center rounded-[6px] border border-[#EAEAEA] bg-white text-[#111111] transition hover:bg-[#FBFBFA]"
          >
            <ChevronIcon direction="left" />
          </button>
          <span className="font-data min-w-[148px] text-center text-xs font-medium uppercase tracking-[0.05em] text-[#111111]">
            {formatMonthLabel(month)}
          </span>
          <button
            type="button"
            onClick={() => handleMonthChange(1)}
            aria-label="Próximo mês"
            className="flex h-8 w-8 items-center justify-center rounded-[6px] border border-[#EAEAEA] bg-white text-[#111111] transition hover:bg-[#FBFBFA]"
          >
            <ChevronIcon direction="right" />
          </button>
        </div>
      </header>

      {showIntegrations && (
        <IntegrationsPanel onDataChanged={() => fetchMonthData(month)} />
      )}

      {/* Command Bar: Voz & Texto Natural */}
      <section className="mb-8 rounded-[10px] border border-[#EAEAEA] bg-white p-5 sm:p-6">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitTransaction(input, inputSource);
          }}
          className="flex flex-col gap-3 sm:flex-row sm:items-center"
        >
          <div className="relative flex-1">
            <input
              ref={inputRef}
              type="text"
              value={input}
              onChange={(e) => {
                setInput(e.target.value);
                setInputSource("text");
              }}
              placeholder='Ex.: "Gastei 45 reais no mercado" ou "Recebi 1200 de freela"'
              className="w-full rounded-[6px] border border-[#EAEAEA] bg-[#FBFBFA] px-4 py-3 pr-14 text-sm text-[#111111] placeholder-[#787774] outline-none transition focus:border-[#111111] focus:bg-white"
            />
            <kbd className="font-data pointer-events-none absolute right-3 top-1/2 hidden -translate-y-1/2 rounded-[4px] border border-[#EAEAEA] bg-[#F7F6F3] px-1.5 py-0.5 text-[11px] text-[#787774] sm:inline-block">
              /
            </kbd>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleVoice}
              className={`flex items-center gap-2 rounded-[6px] border px-4 py-3 text-sm font-medium transition active:scale-[0.98] ${
                isListening
                  ? "border-[#9F2F2D] bg-[#FDEBEC] text-[#9F2F2D]"
                  : "border-[#EAEAEA] bg-white text-[#111111] hover:bg-[#FBFBFA]"
              }`}
            >
              {isListening ? (
                <>
                  <StopIcon className="h-4 w-4" />
                  <span>Ouvindo...</span>
                </>
              ) : (
                <>
                  <MicIcon className="h-4 w-4" />
                  <span>Falar</span>
                </>
              )}
            </button>

            <button
              type="submit"
              disabled={isSubmitting || !input.trim()}
              className="rounded-[6px] bg-[#111111] px-5 py-3 text-sm font-medium text-white transition hover:bg-[#333333] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
            >
              {isSubmitting ? "Salvando..." : "Registrar"}
            </button>
          </div>
        </form>

        {/* Exemplos em 1 clique */}
        <div className="mt-3.5 flex flex-wrap items-center gap-2">
          <span className="text-xs text-[#787774]">Testar rápido:</span>
          {EXAMPLE_PROMPTS.map((sample) => (
            <button
              key={sample}
              type="button"
              onClick={() => {
                setInput(sample);
                setInputSource("text");
                inputRef.current?.focus();
              }}
              className="rounded-full border border-[#EAEAEA] bg-[#FBFBFA] px-3 py-1 text-xs text-[#111111] transition hover:border-[#111111]"
            >
              {sample}
            </button>
          ))}
        </div>

        {feedback && (
          <div
            className={`mt-4 rounded-[6px] px-3.5 py-2.5 text-xs font-medium ${
              feedback.kind === "success"
                ? "bg-[#EDF3EC] text-[#346538]"
                : "bg-[#FDEBEC] text-[#9F2F2D]"
            }`}
          >
            {feedback.text}
          </div>
        )}
      </section>

      {/* Bento Grid Superior: Resumo & Alertas */}
      <section className="mb-8 grid grid-cols-1 gap-4 md:grid-cols-3">
        {/* Card 1: Saldo */}
        <div className="rounded-[10px] border border-[#EAEAEA] bg-white p-6">
          <div className="mb-3 flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-[0.05em] text-[#787774]">
              Saldo do mês
            </span>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium uppercase tracking-[0.05em] ${
                summary.balance >= 0
                  ? "bg-[#EDF3EC] text-[#346538]"
                  : "bg-[#FDEBEC] text-[#9F2F2D]"
              }`}
            >
              {summary.balance >= 0 ? "Positivo" : "Negativo"}
            </span>
          </div>
          <p className="font-editorial font-data text-3xl font-medium tracking-[-0.03em] text-[#111111]">
            {formatBRL(summary.balance)}
          </p>
          <p className="mt-2 text-xs text-[#787774]">
            {transactions.length}{" "}
            {transactions.length === 1
              ? "lançamento registrado"
              : "lançamentos registrados"}
          </p>
        </div>

        {/* Card 2: Entradas vs Saídas */}
        <div className="rounded-[10px] border border-[#EAEAEA] bg-white p-6">
          <span className="text-xs font-medium uppercase tracking-[0.05em] text-[#787774]">
            Fluxo mensal
          </span>
          <div className="mt-3 space-y-2">
            <div className="flex items-center justify-between text-sm">
              <span className="text-[#787774]">Entradas</span>
              <span className="font-data font-medium text-[#346538]">
                +{formatBRL(summary.totalIncome)}
              </span>
            </div>
            <div className="flex items-center justify-between text-sm">
              <span className="text-[#787774]">Saídas</span>
              <span className="font-data font-medium text-[#9F2F2D]">
                -{formatBRL(summary.totalExpense)}
              </span>
            </div>
          </div>
          <div className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-[#FDEBEC]">
            <div
              className="h-full bg-[#346538] transition-all"
              style={{ width: `${incomeRatio}%` }}
            />
          </div>
        </div>

        {/* Card 3: Alertas Proativos */}
        <div className="rounded-[10px] border border-[#EAEAEA] bg-white p-6">
          <div className="mb-3 flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-[0.05em] text-[#787774]">
              Alertas de orçamento
            </span>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium uppercase tracking-[0.05em] ${
                activeAlerts.length > 0
                  ? "bg-[#FBF3DB] text-[#956400]"
                  : "bg-[#EDF3EC] text-[#346538]"
              }`}
            >
              {activeAlerts.length > 0
                ? `${activeAlerts.length} atenção`
                : "Sob controle"}
            </span>
          </div>

          {activeAlerts.length === 0 ? (
            <p className="text-sm text-[#787774]">
              Nenhuma categoria ultrapassou 75% do limite mensal definido.
            </p>
          ) : (
            <ul className="space-y-2">
              {activeAlerts.slice(0, 3).map((alert) => (
                <li
                  key={alert.category}
                  className={`flex items-center justify-between rounded-[6px] px-3 py-1.5 text-xs font-medium ${
                    alert.status === "exceeded"
                      ? "bg-[#FDEBEC] text-[#9F2F2D]"
                      : "bg-[#FBF3DB] text-[#956400]"
                  }`}
                >
                  <span>{alert.category}</span>
                  <span className="font-data">{alert.percentage}% usado</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {/* Bento Grid Inferior: Extrato + Orçamentos */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Extrato Cronológico */}
        <div className="rounded-[10px] border border-[#EAEAEA] bg-white p-6 lg:col-span-7">
          <div className="mb-4 flex items-center justify-between border-b border-[#EAEAEA] pb-3">
            <h2 className="font-editorial text-xl font-medium tracking-[-0.02em] text-[#111111]">
              Extrato do mês
            </h2>
            <span className="font-data text-xs text-[#787774]">
              {transactions.length} itens
            </span>
          </div>

          {transactions.length === 0 ? (
            <div className="py-10 text-center">
              <p className="text-sm text-[#787774]">
                Nenhum lançamento em {formatMonthLabel(month)}.
              </p>
              <p className="mt-1 text-xs text-[#787774]">
                Use o microfone ou digite acima para registrar o primeiro.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-[#EAEAEA]">
              {transactions.map((tx) => (
                <li
                  key={tx.id}
                  className="flex items-center justify-between gap-3 py-3.5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-medium text-[#111111]">
                        {tx.description}
                      </span>
                      <span className="rounded-full bg-[#E1F3FE] px-2 py-0.5 text-[10px] font-medium uppercase tracking-[0.05em] text-[#1F6C9F]">
                        {tx.category}
                      </span>
                      <span className="font-data rounded-[4px] border border-[#EAEAEA] bg-[#F7F6F3] px-1.5 py-0.5 text-[10px] text-[#787774]">
                        {tx.source === "voice"
                          ? "voz"
                          : tx.source === "whatsapp"
                            ? "whatsapp"
                            : tx.source === "excel"
                              ? "excel"
                              : "texto"}
                      </span>
                    </div>
                    <p className="font-data mt-0.5 text-xs text-[#787774]">
                      {tx.occurredAt.split("-").reverse().join("/")}
                    </p>
                  </div>

                  <div className="flex items-center gap-3">
                    <span
                      className={`font-data text-sm font-medium ${
                        tx.type === "income"
                          ? "text-[#346538]"
                          : "text-[#111111]"
                      }`}
                    >
                      {tx.type === "income" ? "+" : "-"}
                      {formatBRL(tx.amount)}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleDelete(tx.id)}
                      aria-label={`Excluir ${tx.description}`}
                      className="rounded-[4px] p-1.5 text-[#787774] transition hover:bg-[#FDEBEC] hover:text-[#9F2F2D]"
                    >
                      <TrashIcon className="h-4 w-4" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Orçamentos por Categoria */}
        <div className="rounded-[10px] border border-[#EAEAEA] bg-white p-6 lg:col-span-5">
          <div className="mb-4 flex items-center justify-between border-b border-[#EAEAEA] pb-3">
            <h2 className="font-editorial text-xl font-medium tracking-[-0.02em] text-[#111111]">
              Limites por categoria
            </h2>
            <span className="text-xs text-[#787774]">Clique para editar</span>
          </div>

          <ul className="space-y-4">
            {summary.alerts.map((item) => {
              const barColor =
                item.status === "exceeded"
                  ? "bg-[#9F2F2D]"
                  : item.status === "warning"
                    ? "bg-[#956400]"
                    : "bg-[#111111]";

              return (
                <li key={item.category} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[#111111]">
                      {item.category}
                    </span>

                    {editingCategory === item.category ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          handleSaveBudget(item.category);
                        }}
                        className="flex items-center gap-1.5"
                      >
                        <input
                          type="text"
                          value={editingLimit}
                          onChange={(e) => setEditingLimit(e.target.value)}
                          className="font-data w-20 rounded-[4px] border border-[#111111] px-2 py-0.5 text-right text-xs outline-none"
                          autoFocus
                        />
                        <button
                          type="submit"
                          className="rounded-[4px] bg-[#111111] px-2 py-0.5 text-[11px] text-white"
                        >
                          OK
                        </button>
                      </form>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingCategory(item.category);
                          setEditingLimit(String(item.limit));
                        }}
                        className="font-data text-[#787774] underline decoration-[#EAEAEA] underline-offset-4 hover:text-[#111111]"
                      >
                        {formatBRL(item.spent)} / {formatBRL(item.limit)}
                      </button>
                    )}
                  </div>

                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#F7F6F3]">
                    <div
                      className={`h-full transition-all ${barColor}`}
                      style={{ width: `${Math.min(item.percentage, 100)}%` }}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      </section>
    </div>
  );
}
