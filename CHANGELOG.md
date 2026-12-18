# Changelog

## v0.1.0 — 2026-12-18

### Features
- MVP do **FinanCraft** em Next.js 15 + SQLite nativo (`node:sqlite`) com entrada por voz (`Web Speech API`) e texto natural.
- Extração tipada com `zod` + suporte opcional a Gemini/OpenAI e fallback determinístico local.
- Dashboard editorial minimalista com saldo, fluxo mensal, extrato cronológico e alertas proativos de orçamento (≥ 75% e ≥ 100%).
- Sincronização bidirecional com **Excel Online (OneDrive)** em aba dedicada `FinanCraft` com OAuth automático (`refresh_token`).
- Webhook **WhatsApp (Evolution API v2)** com deduplicação, trava anti-loop e resposta automática de alerta.

### Fixes
- Conversão de linhas com protótipo nulo do `node:sqlite` para objetos planos no RSC.
- Migração automática da tabela `transactions` para aceitar origens `whatsapp` e `excel`.
