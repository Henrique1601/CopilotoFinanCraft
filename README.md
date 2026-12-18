<p align="center">
  <img src="public/icon.svg" width="96" alt="FinanCraft Logo" />
</p>

<h1 align="center">FinanCraft — Copiloto de Finanças</h1>

<p align="center">
  Copiloto financeiro pessoal com registro por voz, texto natural, sincronização bidirecional com Excel Online (OneDrive) e integração WhatsApp via Evolution API.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Next.js-15-111111?style=flat-square" alt="Next.js 15" />
  <img src="https://img.shields.io/badge/SQLite-node%3Asqlite-111111?style=flat-square" alt="SQLite Nativo" />
  <img src="https://img.shields.io/badge/Zod-Typed_AI-111111?style=flat-square" alt="Zod" />
  <img src="https://img.shields.io/badge/License-MIT-346538?style=flat-square" alt="MIT License" />
</p>

---

## Recursos Principais

- **Registro com Fricção Zero (Voz + Texto):** Fale pelo microfone (`Web Speech API` em `pt-BR`) ou digite frases naturais como `"Gastei 48,90 no mercado hoje"` ou `"Recebi 1850 de freela"`.
- **Extração Estruturada Tipada (`Zod`):** Suporte opcional a `GEMINI_API_KEY` ou `OPENAI_API_KEY` com fallback determinístico local 100% offline.
- **Alertas Proativos de Orçamento:** Monitoramento por categoria com destaque visual para limites atingidos (≥ 75% atenção, ≥ 100% excedido) e edição inline.
- **Excel Online (OneDrive / Microsoft Graph):** Sincronização bidirecional em aba dedicada (`FinanCraft`) com renovação automática via OAuth (`refresh_token` salvo no SQLite).
- **WhatsApp (Evolution API v2):** Webhook com deduplicação por `message_id`, trava anti-loop, transcrição opcional de áudio via Gemini e resposta automática com alerta de orçamento.

## Arquitetura

```text
src/
├── app/
│   ├── api/
│   │   ├── budgets/route.ts               # GET / PUT limites por categoria
│   │   ├── integrations/
│   │   │   ├── route.ts                   # GET / PUT configurações locais
│   │   │   └── excel/
│   │   │       ├── route.ts               # POST sync bidirecional OneDrive
│   │   │       ├── auth/route.ts          # Redirect OAuth Microsoft
│   │   │       └── callback/route.ts      # Troca code por refresh_token
│   │   ├── transactions/
│   │   │   ├── route.ts                   # GET / POST lançamentos
│   │   │   └── [id]/route.ts              # DELETE lançamento
│   │   └── webhooks/whatsapp/route.ts     # POST Evolution API v2
│   ├── layout.tsx                         # Tipografia editorial + PWA meta
│   └── page.tsx                           # Dashboard SSR
├── components/
│   ├── FinanCraftApp.tsx                  # Interface principal + Web Speech API
│   ├── IntegrationsPanel.tsx              # Painel Excel Online & WhatsApp
│   └── Icons.tsx                          # Primitivas SVG próprias
└── lib/
    ├── db.ts                              # SQLite nativo (node:sqlite)
    ├── excel.ts                           # Microsoft Graph + OAuth auto-refresh
    ├── parser.ts                          # Extrator NLP (Gemini/OpenAI/Local)
    ├── types.ts                           # Schemas Zod e tipos compartilhados
    └── whatsapp.ts                        # Helper Evolution API v2
```

## Como Rodar Localmente

```bash
npm install
cp .env.example .env.local
npm run dev
```

Acesse `http://localhost:3000`.

### WhatsApp via Docker (Opcional)

```bash
docker compose -f docker-compose.evolution.yml up -d
```

## Licença

Distribuído sob a licença MIT. Veja [LICENSE](LICENSE) para mais informações.
