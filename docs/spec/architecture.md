# Architecture

One Next.js app holds the interface, the API and the answer pipeline. No separate backend and no orchestration in the browser. The same image runs in Docker Compose locally and on Cloud Run with Neon in production, and no code depends on either.

## Stack

| Layer | Choice | Notes |
|---|---|---|
| Application | Next.js 16.5, React 19.3, TypeScript 6 | UI and API in one unit |
| Styling | Tailwind CSS 4.3 and custom CSS | No UI kit |
| Runtime | Node.js 26 LTS | Long-lived SSE, AES-256-GCM |
| Database | PostgreSQL 18 | Neon (EU); Postgres 18 in Compose |
| ORM | Drizzle ORM | Typed schema, versioned migrations |
| Cache and limits | Database-backed | No Redis |
| Auth | Google OIDC + Drizzle sessions | Google only; opaque cookie token, hashed. No passwords or guests |
| Email | Google identity email | For display and legal contact. No Beamling email except the optional SMTP shutdown notice |
| Payments | None at launch | Only if monetization starts |
| Object storage | None | Exports built on demand; images and the text of files are sent per question, bytes never stored |
| Cryptography | AES-256-GCM envelopes, KMS-wrapped keys | GCP/AWS/env adapters, per-account content keys. Production: GCP Cloud KMS |
| LLM | OpenRouter, Anthropic, OpenAI, Google Gemini, Mistral and DeepSeek, streaming | One AI SDK model layer behind a provider registry |
| Search | Brave, Tavily, Exa or DeepSeek | One provider per answer; snippets, plus pages read from allowed links |
| Container | Multi-stage Dockerfile, Next standalone | Non-root, healthcheck, no secrets |
| Observability | Structured JSON logs, Cloud Logging and Log Analytics | No content in logs; error tracking is planned |
| Analytics | PostHog Cloud EU, server-side, off by default | Metadata only, opt-out, erasure on account deletion |

## Chat request path

1. Browser sends `POST /api/chat` with session cookie and abort signal.
2. Handler authenticates and loads the conversation.
3. It decrypts the selected model and search credentials in memory and starts the pipeline.
4. It returns SSE: `meta`, `stage`, `plan`, `search`, `progress`, `sources`, `reasoning`, `delta`, `citation`, `usage`, `done`, `error` ([Streaming protocol](../reference/streaming.md)).
5. Quick: one search. Deep: planner, 3–5 searches at concurrency 2, optional gap pass of at most two.
6. Results are normalized, deduplicated, trimmed and numbered; pages are read only from links the user gave or among the sources.
7. Model deltas are forwarded, accumulated and parsed for citations.
8. On completion it persists resolved model, search provider, sources, usage, generation cost, search request count, search cost and status.
9. Abort cancels pending searches and the model stream and marks the message stopped. Provider cancellation is upstream-dependent; never promise zero billing.

## Environments

| Environment | Purpose | Identity | Database and crypto | Providers |
|---|---|---|---|---|
| Local parity | Dev and manual testing on production paths | Dex via the same OIDC client | TLS PostgreSQL 18, LocalStack KMS, production image, Caddy TLS | Real user keys; fixtures only in a test profile |
| Preview (planned) | PR checks | Google test client or Dex | Preview Postgres + LocalStack KMS | Fixtures, optional sandbox keys |
| Production | Live users | Google OIDC | Neon (point-in-time restore) + GCP Cloud KMS | Real user keys |

## Streaming and limits

- SSE heartbeat every 15 seconds; web-standard streams on Node.js 26.
- Max duration: Quick 60 s, Deep 180 s, Deeper 360 s; research gets half, then the answer is written from the sources found. Deep and Deeper run synchronously in the request (no queue) and keep partial text on timeout.
- One active generation per conversation; a second request gets `GENERATION_IN_PROGRESS` (409).
- The global concurrency cap and the per-user and per-IP limits live in the database, so they hold across instances. IP keys are hashed.
- No sticky sessions; an SSE connection stays on one instance; durable state is in the database.

## Deployment targets

| Target | Model | Notes |
|---|---|---|
| **Google Cloud Run + Neon** | Docker image + scale-to-zero Postgres | **In use.** Free allowances, keyless KMS and deploy identities, domain mapping for TLS |
| Railway, Render, Fly.io | Docker + managed PostgreSQL | Fallbacks |
| Hetzner or similar | Compose or Dokploy | Cheapest steady state, more ops |
| AWS | ECS Fargate + RDS | Only for a concrete compliance or scale need |

Everything runs from the image plus PostgreSQL: no platform runtime APIs, Redis or queue.

## Container contract

- Multi-stage `Dockerfile`: install workspace deps, build `packages/mascot` and Next.js (both packages in the build), run standalone output as non-root.
- `next.config.ts` sets `output: "standalone"`.
- `docker-compose.yml` starts Caddy TLS, the app, TLS PostgreSQL 18, Dex, LocalStack KMS and a one-shot migrator.
- No `.env` files, API keys or user credentials in the image.
- Health endpoint and Docker `HEALTHCHECK`.
- Migrations run as a release step, not on container start.
- Configuration comes only from environment variables ([Runtime configuration](../reference/configuration.md)).

## Local production-parity stack

`pnpm local:up` runs production code paths on a laptop ([services](../reference/operations.md#production-parity-docker-compose)). Only the vendors change: Dex stands in for Google, LocalStack for Cloud KMS, Caddy for the Google front end.

- Same image, migrations, cookies, OIDC flow, KMS envelope code and TLS to PostgreSQL as production.
- No fixture providers: real user keys.
- The seeded Dex account exists only here.

## Stateless rules

- Instances hold no durable state and write no local files.
- The database is the only source of truth; sessions live there.
- No in-memory job queues.
- Handlers are idempotent where possible and safe to retry.
- Any instance serves any request.
- Configuration comes only from environment variables.
