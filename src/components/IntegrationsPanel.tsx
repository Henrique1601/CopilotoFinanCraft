"use client";

import React, { useEffect, useState } from "react";
import type { IntegrationConfig } from "@/lib/types";

export default function IntegrationsPanel({
  onDataChanged,
}: {
  onDataChanged: () => Promise<void>;
}) {
  const [config, setConfig] = useState<IntegrationConfig | null>(null);
  const [saving, setSaving] = useState(false);
  const [syncingExcel, setSyncingExcel] = useState(false);
  const [testingWa, setTestingWa] = useState(false);
  const [sendingSummary, setSendingSummary] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);

  useEffect(() => {
    fetch("/api/integrations")
      .then((r) => r.json())
      .then((d: { config: IntegrationConfig }) => setConfig(d.config))
      .catch(() => {});
  }, []);

  const saveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!config) return;
    setSaving(true);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/integrations", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          excelItemId: config.excelItemId,
          excelSheetName: config.excelSheetName,
          evolutionUrl: config.evolutionUrl,
          evolutionInstance: config.evolutionInstance,
          whatsappAllowedNumber: config.whatsappAllowedNumber,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { config: IntegrationConfig };
        setConfig(data.config);
        setStatusMsg({
          kind: "success",
          text: "Configurações de integração salvas no banco local.",
        });
      }
    } catch {
      setStatusMsg({ kind: "error", text: "Erro ao salvar configurações." });
    } finally {
      setSaving(false);
    }
  };

  const handleExcelSync = async () => {
    setSyncingExcel(true);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/integrations/excel", { method: "POST" });
      const data = (await res.json()) as {
        error?: string;
        imported?: number;
        exported?: number;
      };
      if (!res.ok) {
        setStatusMsg({
          kind: "error",
          text: data.error || "Falha ao sincronizar com OneDrive.",
        });
        return;
      }
      await onDataChanged();
      setStatusMsg({
        kind: "success",
        text: `Excel sincronizado: ${data.imported ?? 0} importado(s), ${data.exported ?? 0} enviado(s).`,
      });
    } catch {
      setStatusMsg({
        kind: "error",
        text: "Erro de rede ao sincronizar com OneDrive.",
      });
    } finally {
      setSyncingExcel(false);
    }
  };

  const handleSimulateWhatsApp = async () => {
    setTestingWa(true);
    setStatusMsg(null);
    try {
      const fakeId = `sim-${Date.now()}`;
      const res = await fetch("/api/webhooks/whatsapp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          data: {
            key: {
              id: fakeId,
              remoteJid: "5511999999999@s.whatsapp.net",
              fromMe: false,
            },
            message: {
              conversation: "Gastei 35 no café via WhatsApp",
            },
          },
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        reply?: string;
        error?: string;
      };
      if (!data.ok) {
        setStatusMsg({
          kind: "error",
          text: data.error || "Falha ao simular webhook WhatsApp.",
        });
        return;
      }
      await onDataChanged();
      setStatusMsg({
        kind: "success",
        text: `Webhook WhatsApp testado: ${data.reply}`,
      });
    } catch {
      setStatusMsg({ kind: "error", text: "Erro ao testar webhook." });
    } finally {
      setTestingWa(false);
    }
  };

  const handleSendSummary = async () => {
    setSendingSummary(true);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/webhooks/whatsapp/summary", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        message?: string;
        error?: string;
      };
      if (!res.ok) {
        setStatusMsg({
          kind: "error",
          text: data.error || "Não foi possível enviar o resumo.",
        });
        return;
      }
      setStatusMsg({
        kind: "success",
        text: `Resumo enviado no WhatsApp: ${data.message}`,
      });
    } catch {
      setStatusMsg({
        kind: "error",
        text: "Erro de conexão ao enviar resumo.",
      });
    } finally {
      setSendingSummary(false);
    }
  };

  if (!config) return null;

  const webhookUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/api/webhooks/whatsapp`
      : "/api/webhooks/whatsapp";

  return (
    <section className="mb-8 rounded-[10px] border border-[#EAEAEA] bg-white p-6">
      <div className="mb-5 flex flex-col gap-2 border-b border-[#EAEAEA] pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-editorial text-xl font-medium tracking-[-0.02em] text-[#111111]">
            Integrações Conectadas
          </h2>
          <p className="text-xs text-[#787774]">
            Sincronize sua planilha do OneDrive (Microsoft Graph) e receba
            lançamentos via Evolution API (WhatsApp).
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <span
            className={`rounded-full px-2.5 py-0.5 text-[10px] font-medium uppercase tracking-[0.05em] ${
              config.hasMsAutoRefresh
                ? "bg-[#EDF3EC] text-[#346538]"
                : config.hasMsToken
                  ? "bg-[#E1F3FE] text-[#1F6C9F]"
                  : "bg-[#FBF3DB] text-[#956400]"
            }`}
          >
            {config.hasMsAutoRefresh
              ? "Excel Auto-Refresh Ativo"
              : config.hasMsToken
                ? "Excel Token Temporário"
                : "Excel sem token"}
          </span>
          <span
            className={`rounded-full px-2.5 py-0.5 text-[10px] font-medium uppercase tracking-[0.05em] ${
              config.hasEvolutionKey
                ? "bg-[#EDF3EC] text-[#346538]"
                : "bg-[#FBF3DB] text-[#956400]"
            }`}
          >
            {config.hasEvolutionKey ? "Evolution Key OK" : "Evolution Key opcional"}
          </span>
        </div>
      </div>

      <form onSubmit={saveConfig} className="grid grid-cols-1 gap-6 md:grid-cols-2">
        {/* Card OneDrive Excel */}
        <div className="space-y-3 rounded-[8px] border border-[#EAEAEA] bg-[#FBFBFA] p-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-medium text-[#111111]">
              Excel Online (OneDrive)
            </h3>
            <span className="font-data text-[10px] uppercase tracking-[0.05em] text-[#787774]">
              Bidirecional
            </span>
          </div>

          <div>
            <label className="mb-1 block text-xs text-[#787774]">
              Item ID do arquivo no OneDrive
            </label>
            <input
              type="text"
              value={config.excelItemId}
              onChange={(e) =>
                setConfig({ ...config, excelItemId: e.target.value })
              }
              placeholder="Ex.: 01BYE5RZ6QN3ZWBTUFOFD3GSPGOHDJD36K"
              className="font-data w-full rounded-[6px] border border-[#EAEAEA] bg-white px-3 py-2 text-xs text-[#111111] outline-none focus:border-[#111111]"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs text-[#787774]">
              Nome da aba (Worksheet)
            </label>
            <input
              type="text"
              value={config.excelSheetName}
              onChange={(e) =>
                setConfig({ ...config, excelSheetName: e.target.value })
              }
              placeholder="Financas"
              className="w-full rounded-[6px] border border-[#EAEAEA] bg-white px-3 py-2 text-xs text-[#111111] outline-none focus:border-[#111111]"
            />
          </div>

          <p className="text-[11px] leading-relaxed text-[#787774]">
            Colunas esperadas: <code className="font-data">Data | Tipo | Categoria | Descrição | Valor</code>.
            Configure <code className="font-data">MS_ACCESS_TOKEN</code> (ou OAuth) no <code className="font-data">.env.local</code>.
          </p>

          <div className="flex flex-col gap-2">
            <button
              type="button"
              onClick={handleExcelSync}
              disabled={syncingExcel}
              className="w-full rounded-[6px] border border-[#111111] bg-white px-3 py-2 text-xs font-medium text-[#111111] transition hover:bg-[#111111] hover:text-white disabled:opacity-40"
            >
              {syncingExcel
                ? "Sincronizando OneDrive..."
                : "Sincronizar Excel agora"}
            </button>

            {config.hasMsClientId ? (
              <a
                href="/api/integrations/excel/auth"
                className="block w-full rounded-[6px] border border-[#EAEAEA] bg-white px-3 py-2 text-center text-xs font-medium text-[#111111] transition hover:border-[#111111]"
              >
                {config.hasMsAutoRefresh
                  ? "Reconectar Microsoft (OAuth)"
                  : "Ativar Renovação Automática (OAuth)"}
              </a>
            ) : (
              <p className="text-[11px] text-[#787774]">
                Para renovação automática permanente, adicione{" "}
                <code className="font-data">MS_CLIENT_ID</code> no{" "}
                <code className="font-data">.env.local</code>.
              </p>
            )}
          </div>
        </div>

        {/* Card WhatsApp Evolution API */}
        <div className="space-y-3 rounded-[8px] border border-[#EAEAEA] bg-[#FBFBFA] p-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-medium text-[#111111]">
              WhatsApp (Evolution API)
            </h3>
            <span className="font-data text-[10px] uppercase tracking-[0.05em] text-[#787774]">
              Webhook v2
            </span>
          </div>

          <div>
            <label className="mb-1 block text-xs text-[#787774]">
              URL do Webhook (cole na Evolution API)
            </label>
            <input
              type="text"
              readOnly
              value={webhookUrl}
              className="font-data w-full rounded-[6px] border border-[#EAEAEA] bg-[#F7F6F3] px-3 py-2 text-xs text-[#111111] outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block text-xs text-[#787774]">
                URL da Evolution API
              </label>
              <input
                type="text"
                value={config.evolutionUrl}
                onChange={(e) =>
                  setConfig({ ...config, evolutionUrl: e.target.value })
                }
                placeholder="http://localhost:8080"
                className="font-data w-full rounded-[6px] border border-[#EAEAEA] bg-white px-3 py-2 text-xs text-[#111111] outline-none focus:border-[#111111]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-[#787774]">
                Instância
              </label>
              <input
                type="text"
                value={config.evolutionInstance}
                onChange={(e) =>
                  setConfig({ ...config, evolutionInstance: e.target.value })
                }
                placeholder="financraft"
                className="font-data w-full rounded-[6px] border border-[#EAEAEA] bg-white px-3 py-2 text-xs text-[#111111] outline-none focus:border-[#111111]"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs text-[#787774]">
              Número permitido (opcional, só dígitos com DDI)
            </label>
            <input
              type="text"
              value={config.whatsappAllowedNumber}
              onChange={(e) =>
                setConfig({
                  ...config,
                  whatsappAllowedNumber: e.target.value,
                })
              }
              placeholder="5511999999999"
              className="font-data w-full rounded-[6px] border border-[#EAEAEA] bg-white px-3 py-2 text-xs text-[#111111] outline-none focus:border-[#111111]"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleSimulateWhatsApp}
              disabled={testingWa}
              className="rounded-[6px] border border-[#EAEAEA] bg-white px-3 py-2 text-xs font-medium text-[#111111] transition hover:border-[#111111] disabled:opacity-40"
            >
              {testingWa ? "Simulando..." : "Simular mensagem"}
            </button>
            <button
              type="button"
              onClick={handleSendSummary}
              disabled={sendingSummary}
              className="rounded-[6px] border border-[#EAEAEA] bg-white px-3 py-2 text-xs font-medium text-[#111111] transition hover:border-[#111111] disabled:opacity-40"
            >
              {sendingSummary ? "Enviando..." : "Enviar resumo"}
            </button>
          </div>
        </div>

        <div className="flex items-center justify-end gap-3 md:col-span-2">
          <button
            type="submit"
            disabled={saving}
            className="rounded-[6px] bg-[#111111] px-5 py-2.5 text-xs font-medium text-white transition hover:bg-[#333333] disabled:opacity-40"
          >
            {saving ? "Salvando..." : "Salvar configurações"}
          </button>
        </div>
      </form>

      {statusMsg && (
        <div
          className={`mt-4 rounded-[6px] px-3.5 py-2.5 text-xs font-medium ${
            statusMsg.kind === "success"
              ? "bg-[#EDF3EC] text-[#346538]"
              : "bg-[#FDEBEC] text-[#9F2F2D]"
          }`}
        >
          {statusMsg.text}
        </div>
      )}
    </section>
  );
}
