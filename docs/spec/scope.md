# Scope and user flows

## Scope and Feature Set

### Features

What Beamling does, and what it does not do yet. The full list of missing work is in [Open gaps](index.md#open-gaps).

| Area | Feature | Priority | State |
|---|---|---|---|
| Auth | Google-only OIDC, database-backed session cookie, no guest workspaces | P0 | Done |
| Onboarding | Free path (free OpenRouter model + Brave) or own providers; model key, then search key; Brave plan and optional key limits | P0 | Done |
| Models | Tool-calling models of six providers from models.dev, a suggested few first, any exact name; Nemotron 3.5 Super free default; OpenRouter host and Europe choice; picker in the composer | P0 | Done |
| Chat | Ask, stream the answer, inline citations | P0 | Done |
| Retrieval | Brave, Tavily, Exa or DeepSeek; titles, URLs, snippets; one provider per answer; search scope per question (focus, time window, up to 5 sites) | P0 | Done |
| Sources | Source panel with title, domain, date, link, and the quoted passages or the snippet | P0 | Done |
| Animation | Beamling states for queued, searching, reading, writing, done, errors | P0 | Done |
| Deep mode | Planner, 3–5 sub-queries, optional gap pass, longer cited report | P0 | Done |
| Deeper mode | Agentic loop with a search tool, adaptive rounds, hard 60-search budget, long cited report | P0 | Done |
| History | List, open, pin, delete one or several conversations; Markdown export and print | P0 | Done |
| Settings | One modal for keys, key plan/expiry/budget, default model, search provider, mode and personal instructions | P0 | Done; cost ceiling (FR-36) planned |
| Costs | Per-answer tokens, generation cost, search-provider cost | P0 | Done: reported by OpenRouter, estimated for the rest |
| Analytics | Server-side PostHog Cloud EU events and usage dashboards; metadata only | P0 | Done; dashboards are operator setup |
| Errors | Invalid key, insufficient credits, rate limit, provider outage, no sources | P0 | Done |
| Account | Delete account and data; sign out | P0 | Done |
| Attachments | Images and `.md`, `.txt` or PDF files per question; bytes never stored on the server | P0 | Done |
| Voice input | Speech to text on the device, Italian and English, found automatically | P0 | Done |
| Teams | Shared workspaces and roles | P3 | Planned |
| API | Public API for programmatic queries | P3 | Planned |

### Provider decisions

How each provider is called is in [Provider behavior](../reference/providers.md). The decisions behind it:

**Models**

- The user picks any tool-calling model of six providers. The list comes from models.dev; a few are suggested, the rest are found by search or exact name.
- The default is free: `nvidia/nemotron-3.5-super-vl:free` through OpenRouter, also used by the quick setup.
- Beamling never changes the model. No auto-router and no hidden helper model: planning and gap review use the selected one.
- OpenRouter may choose the host; the user can limit hosts or ask for Europe. The answer shows the host when reported.
- A provider stays in beta until it has been used with a real key.
- Providers that need it carry a notice on where data may go.

**Search**

- One provider per answer, set as a default and changeable per question.
- Basic search only: no "advanced" or "deep" provider modes, raw page contents or generated answers.
- A source needs a URL and a snippet.
- Brave does not expose a key's plan, so the user declares Free (one request per second) or Paid. Expiry and budget are declared too, and warnings never block a search.
- Keys are checked with the cheapest call there is. Where a check costs a search, the key can be saved unchecked.

**Costs**

- Reported costs are shown as actual, rate-based ones as estimates.
- Missing credit, a spent quota and a rate limit are three different errors.

### Success criteria

1. A new user signs in with Google, adds a model key and a search key, and gets a cited answer in under three minutes.
2. Quick returns an answer with at least 3 usable sources.
3. Deep plans 3–5 searches and returns a longer report that flags thin evidence.
4. Deeper runs several rounds of its own choosing, within 60 searches.
5. The animation starts within 100 ms of submit and follows real stages.
6. Every source shown was in the prompt, numbered as cited.
7. Provider errors map to stable codes and never expose a key.
8. A stopped answer keeps its partial text.
9. The evaluation set passes in every mode.

---

## Core User Flows

### Sign-in and onboarding

1. "Get started" on the home → `/login`, whose only option is **Continue with Google**.
2. `GET /api/auth/login` sets a short-lived encrypted OIDC transaction cookie (`state`, `nonce`, PKCE verifier, return path) and redirects to Google with `openid email profile`.
3. `GET /api/auth/callback/google` verifies cookie, `state`, `nonce`, PKCE, ID-token signature, issuer, audience, expiry and `email_verified` (else `AUTH_EMAIL_UNVERIFIED`).
4. The server upserts the account by Google `sub` (email, name, avatar URL), creates an opaque session with a hashed token, sets the cookie. A returning `sub` resumes its account.
5. A new account sees `/onboarding` once and can skip it; asking without keys opens the missing one in Settings.
6. The user picks **Quick setup** (OpenRouter free model + Brave) or **Use my own providers** and adds a model key, sent once over HTTPS.
7. The server validates it with a free call and stores it encrypted; the client gets only the last four characters, status and validation time.
8. The user adds a search key (Brave on the free path). Brave also takes **Free (1 request/second)** or **Paid / provider plan**, optional expiry and budget. Tavily validates for free; Brave and Exa cost one search, so the key can be saved unverified.
9. "Start asking" saves model and provider as defaults and opens an empty chat.

No guest or anonymous path: `/login` is the only way into the app and `/onboarding`. `/` is the public home signed out and the app signed in.

### Ask a question

1. Enter: the client enters `queued`, starts the animation, adds the user message optimistically and calls `POST /api/chat`.
2. The server decrypts credentials in memory and emits `meta` (conversation, message and user-message ids, conversations removed by the per-account cap) and `stage: queued`.
3. Query understanding: normalization, language detection. Quick: the model writes a self-contained query from the question and recent conversation. Deep: planner. Deeper: agent loop.
4. `stage: searching` with real detail ("Planning 4 searches", "Searching 2 of 4").
5. Quick runs one search; Deep 3–5 sub-queries with bounded concurrency; Deeper a search tool with 1–4 queries per step, until it has enough evidence, 60 searches or the time limit. Each query emits `search` (`searching`, then `done`/`failed` with result count) and `progress`.
6. Rank and deduplicate; `stage: reading`, then `sources` with final numbering.
7. `stage: writing`: `reasoning` deltas when available, answer `delta`s with citations parsed live. Invalid indices are removed; valid chips highlight and Beamling pulses per citation.
8. `usage`: tokens, generation cost, search provider and its request/credit cost.
9. `done`. Stored: sources, search trace, reasoning, resolved model and host when reported, search provider and its request/cost data.

### Follow-up

- Every question runs fresh retrieval. Earlier turns are context, trimmed to the budget, with citation markers stripped.
- Sources are numbered from 1 per assistant message.
- The UI shows the animation and a "new search" indicator whenever retrieval runs.

### Manage credentials and declared limits

- Settings lists credentials by provider: masked last four (`•••• 7Q2F`), last validation time.
- Brave cards: plan (**Free · 1 req/s** or **Paid**), optional expiry, optional budget with estimated usage and next warning threshold.
- Replace or delete a key; edit plan, expiry and budget without re-entering it.
- Warnings in the key card and a dismissible chat banner at 80%/100% of budget or 14/7/1 days before expiry.
- Deleting a credential irrecoverably deletes the encrypted record and its usage rows.
- The plaintext key is never returned.
- Declared limits are user metadata: "You set a budget of…", never "Brave says…".

### Delete account and data

- Confirm by typing `DELETE`. No email; the Google identity is untouched.
- Conversations, messages, sources, credentials, usage totals and the workspace key are hard-deleted in one transaction.
- Without the workspace key, leftover ciphertext is unreadable through the app. Backups hold only ciphertext under the KMS master key and expire within `LEGAL_BACKUP_RETENTION_DAYS` (default 7).
