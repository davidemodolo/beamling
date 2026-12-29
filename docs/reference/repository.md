# Repository and build

```text
.
├─ packages/web/                Next.js app
│  ├─ app/                      Pages and route handlers
│  ├─ components/               React UI
│  ├─ lib/                      Client state, API client, shared types
│  │  ├─ provider-catalog.ts    Provider names, key formats, defaults
│  │  ├─ models-dev.ts          Reads the models.dev list
│  │  ├─ contracts.ts           Domain enums
│  │  └─ stream-events.ts       SSE events and parser
│  ├─ lib/server/               Server-only code
│  │  ├─ providers/             Registry, AI SDK layer, adapters, fixtures
│  │  ├─ repo/                  Database access
│  │  ├─ models.ts              Current model list and its refresh
│  │  ├─ answer-pipeline.ts     Entry: prepareChat, runChat
│  │  ├─ answer/                Pipeline stages
│  │  │  ├─ context.ts          Run state, limits, search loop, sources
│  │  │  ├─ prepare.ts          Settings, keys, stored exchange
│  │  │  ├─ retrieval.ts        Deep and fixture retrieval, freshness
│  │  │  ├─ deep.ts             Planner and gap pass
│  │  │  ├─ research.ts         Quick/Deeper loop and search tool
│  │  │  ├─ pages.ts            Page reading (question links, read_page)
│  │  │  ├─ synthesis.ts        Streamed answer and citations
│  │  │  └─ outcome.ts          Stored outcome, aborts, analytics
│  │  ├─ auth.ts                Google OIDC, account upsert
│  │  ├─ kms.ts                 Env/AWS/GCP KMS adapters
│  │  ├─ workspace-key.ts       Content encryption
│  │  ├─ crypto.ts              Credential encryption
│  │  ├─ prompts.ts             Prompts
│  │  ├─ shutdown.ts            Scheduled shutdown
│  │  ├─ mail.ts                SMTP
│  │  └─ ...
│  ├─ public/voice/             Voice input (GPL-3.0-or-later)
│  ├─ drizzle/                  SQL migrations
│  ├─ scripts/                  Migration and key-rotation CLIs
│  ├─ tests/                    Node test runner suites
│  └─ e2e/                      Playwright
├─ packages/mascot/             Mascot engine + React wrapper
├─ scripts/                     Versions, license inventory, model list, voice files
├─ local/                       Caddy, Dex, LocalStack config
├─ deploy/gcp/                  GCP setup, Cloud Run service, migration job, budgets, log queries
├─ docs/                        This site
├─ .github/workflows/           CI/release, docs, watchdog
├─ Dockerfile                   Standalone image
├─ docker-compose.yml           Parity stack
└─ pnpm-workspace.yaml
```

## Toolchain

| Item | Version |
|---|---|
| Package manager | pnpm 12.30.1; dependency build scripts denied |
| Web framework | Next.js 16.5.3, App Router |
| UI | React 19.3.1; TypeScript 6.0.3 in web (for typescript-eslint), 7.0.2 in mascot |
| Styling | Tailwind CSS 4.3.5 plus CSS in `app/styles` |
| Database | PostgreSQL 18; Drizzle ORM 0.45.4, `pg` 8.23.1 |
| Validation | Zod 4.6.7 |
| Email | Nodemailer 10.6.8 (shutdown notice only) |
| Model calls | AI SDK 7.1.18 (`streamText`, `ToolLoopAgent`), `@openrouter/ai-sdk-provider` 3.1.0, `@ai-sdk/anthropic`, `openai`, `google`, `mistral` and `deepseek` |
| Browser SSE | `eventsource-parser` 4.1.3 |
| Tests | Node test runner via `tsx`; Playwright 1.66.1 |
| Runtime | Node.js 26 in Docker and CI |

## Commands

More in [Development](../development.md).

```sh
pnpm web:dev             # web:prepare, then next dev
pnpm web:build           # web:prepare (mascot, licenses, models, voice), then next build
pnpm web:start           # start the production build
```

`check:unused` uses `knip.json`; `check:dupes` uses `.jscpd.json` and fails on any clone.
