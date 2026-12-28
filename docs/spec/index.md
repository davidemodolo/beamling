# Product specification

What Beamling is meant to be, and what is still missing. What the code does is in the [technical reference](../reference/index.md); where the two disagree, the code wins and [Open gaps](#open-gaps) records the difference.

**Owner:** Davide · **Domain:** `beamling.app` · **Pronounced:** BEEM-ling

> A hosted, bring-your-own-key answer engine that turns your own models and search APIs into fast, cited answers with sources you can inspect.

## Core decisions

- **Your keys.** Six model providers (OpenRouter, Anthropic, OpenAI, Google Gemini, Mistral, DeepSeek) and four search providers (Brave, Tavily, Exa, DeepSeek). One of each per answer, chosen by the user.
- **No silent fallback.** A failing provider is reported, never replaced.
- **Three depths.** Quick runs one search, Deep plans several, Deeper is an agentic loop with a hard budget of 60 searches.
- **Honest progress.** The mascot follows real pipeline stages from submit to the last word.
- **Privacy first.** Content and keys are encrypted at rest, attachments never reach the disk, analytics is metadata only.
- **One service.** One Next.js app and PostgreSQL. No queue, Redis or worker.

## Pages

| Question | Page |
|---|---|
| Who is it for, and why? | [Product](product.md) |
| What is in scope, and how do users move through it? | [Scope and user flows](scope.md) |
| What must be true, one by one? | [Requirements](requirements.md) |
| How is an answer made? | [Answer pipeline](pipeline.md) |
| How is it built and hosted? | [Architecture](architecture.md) |
| How are keys and content protected? | [Key management](keys.md), [Security](security.md) |
| What is stored, and for how long? | [Data model](data-model.md) |
| What does the API promise? | [API design](api.md) |
| How does it look and behave? | [UI and UX](ux.md) |
| How does it pay for itself, and what is measured? | [Business and metrics](business.md) |
| How is it tested and run? | [Quality and operations](quality-ops.md) |
| What comes next, and what could go wrong? | [Roadmap](roadmap.md) |

Priorities (P0, P1, P2) say how much something matters, not whether it exists.

## Open gaps

Everything in this specification is implemented except:

| Area | Missing |
|---|---|
| Providers | A run with real keys for Anthropic, OpenAI, Google Gemini and Mistral (beta) |
| Answers | Per-question cost ceiling (FR-36), "sources conflict" note (FR-26), 10-minute search cache (FR-41), token-based context budget, ranking by recency and coverage |
| Keys | Several keys per provider with labels (FR-12), warning after 30 days without validation (FR-13), zeroizing decrypted buffers, chat banner and dismissal for budget and expiry warnings (they show on the key row) |
| History | Search over the whole history (FR-70 covers loaded pages) |
| Usage | Personal usage page (FR-53), provider health page (FR-42) |
| Public site | Key-safety page (FR-76), `/support` and `/supporters` (FR-58, FR-59), links to docs and support in the footer, "not end-to-end encrypted" and "What Beamling is not" |
| Legal | Review by a lawyer; a consent platform if a non-essential script is ever added |
| Files and sharing | Scanned and long PDFs, share links, public API |
| Quality | 100-question evaluation set, load tests, parity-stack smoke test in CI, preview deploys |
| Operations | Error tracking and external uptime alerts, PostHog project and dashboards, weekly database dumps, metric-driven killswitch |
