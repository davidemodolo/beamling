# Provider behavior

## Registry and shared model layer

`lib/server/providers/index.ts` maps each provider id to an adapter. A mapped type makes the compiler require a key check for every provider, a model adapter for every model provider and a search function for every search provider. To add a provider: list it in `contracts.ts`, describe it in `provider-catalog.ts`, register its adapter. Removing is the reverse.

### Model list

Models are data, not code: the list comes from [models.dev](https://models.dev) (MIT), the open database behind the AI SDK's catalogs.

- Build: `pnpm models:generate` (`scripts/models.mjs`, part of `web:prepare`) writes `packages/web/lib/generated/models.json` from the pinned `@opencode-ai/models` snapshot. Not committed. It fails if a provider has no suggested model.
- Running server: `currentModels()` (`lib/server/models.ts`) fetches `https://models.dev/api.json` at most every 6 hours, only when the list is asked for, and keeps the previous list on failure (next try after 10 minutes). The browser never waits more than 1.5 seconds for it. Off with fixture providers. No user data is sent.
- `lib/models-dev.ts` keeps models that write text and call tools, without deprecated ones. Each has a name, vision flag, list price and whether it accepts a temperature.
- Suggested models are a family's newest stable release (direct providers; for Gemini the newest four, since each has a name of its own) or OpenRouter's `~…-latest` aliases, so new releases need no code change.
- Ids: `provider:model`, or a bare `vendor/model` for OpenRouter. Any well-formed id is accepted, listed or not; an unlisted one is assumed not to read images and has no price.

A model adapter (`LlmAdapter` in `providers/llm.ts`) supplies only:

- `model({ key, apiModel, routing? })`: an AI SDK language model.
- `providerOptions`: per-request options (OpenRouter: usage accounting).
- `reasoning`: the thinking level of research and answer calls, translated by the AI SDK (optional).
- `answerProviderOptions`, `answerWithoutTemperature`: overrides for the call that writes the answer (optional).
- `stepUsage(step, model)`: the step's USD cost and upstream host.

Anthropic, OpenAI, Google and Mistral differ only by their AI SDK package and one row in `direct.ts`. The rest is shared. `streamChat` (planner, gap review, final answer) and the research loop call the AI SDK with `maxRetries: 0`; system prompts go in `instructions`.

- Text and reasoning deltas are forwarded as they arrive; usage, cost and resolved model are summed per step.
- A stream ending without a finish reason is `PROVIDER_UNAVAILABLE`, so a cut-off answer is never stored as complete.
- A caller abort stays an abort; network failures are `PROVIDER_UNAVAILABLE`.
- HTTP errors and in-stream error codes map as follows:

| Status/condition | Beamling code |
|---|---|
| `400` with context-length wording | `CONTEXT_TOO_LARGE` |
| `401`, `403`, or `400` naming an invalid key (Gemini) | `CREDENTIAL_INVALID` (HTTP 400 to the browser) |
| `402`, or a message naming spent credit or quota (Anthropic, OpenAI) | `INSUFFICIENT_CREDITS` |
| `404` | `MODEL_NOT_FOUND`, or `MODEL_PRIVACY_SETTING` when the message names the data policy; with a host rule, the message says no allowed host runs the model |
| `429` | `PROVIDER_RATE_LIMITED`; `FREE_LIMIT_REACHED` for `free-models-per-day`; `MODEL_BUSY` when limited upstream; `INSUFFICIENT_CREDITS` when the message names spent credit (not Google) |
| `408`, `5xx` | `PROVIDER_UNAVAILABLE` |
| Other `4xx` | `PROVIDER_ERROR` |

Provider auth failures return HTTP 400, so a browser 401 always means the Beamling session is missing.

### Forced search

The first research step tells the model to call `search`. Some models refuse or ignore that:

- On a tool-choice error the step is asked again with a free choice, and the model is remembered until the process restarts.
- If the model then does not search, Beamling searches the question itself.

## Search adapters

Shared rules for Brave, Tavily, Exa and DeepSeek search:

- Errors: `401`/`403` `CREDENTIAL_INVALID`, `402` `INSUFFICIENT_CREDITS`, `429` `PROVIDER_RATE_LIMITED`, `408`/`5xx` `PROVIDER_UNAVAILABLE`, other `4xx` `PROVIDER_ERROR`. Provider-specific codes are listed per provider.
- A `429` is retried once if the requested wait is at most 5 seconds (1 second when no `Retry-After`); otherwise the `429` is returned.
- Snippets are tag-stripped and capped at 1,800 characters; results without a usable snippet are dropped.
- A result's picture URL (below, per provider) is kept only if it is `https:` on port 443, without credentials and at most 2,048 characters; otherwise the picture is dropped and the result kept. It stays on the server ([Source pictures](security.md#source-pictures)).
- Each successful search records one request and a list-price estimate in `credential_usage` (`searchCostUsd` in `provider-catalog.ts`):

| Provider | Estimate per search |
|---|---|
| Brave | `$0.005` |
| Tavily | `$0.008` |
| Exa | `$0.005` |
| DeepSeek | `$0.00075` |

## OpenRouter

Validation spends no tokens and times out after 15 seconds:

```http
GET https://openrouter.ai/api/v1/key
Authorization: Bearer <key>
HTTP-Referer: <APP_URL>
X-Title: Beamling
```

Models run through `@openrouter/ai-sdk-provider` (`compatibility: "strict"`, app name Beamling, `HTTP-Referer: <APP_URL>`) with `usage: { include: true }`. Each step reports billed cost and upstream host in `providerMetadata.openrouter`; the answer stores both.

`GET /api/models/openrouter` reads, with the saved key, the models the account may use (`/api/v1/models/user`) and the hosts (`/api/v1/providers`). Settings then lists only the allowed models, plus the `~…-latest` aliases. If either call fails the full list stays.

**Where models run** (`settings.openrouter_routing`, null means any host) applies to every model call:

| Choice | Request |
|---|---|
| Europe only | `https://eu.openrouter.ai/api/v1` instead of `https://openrouter.ai/api/v1`; OpenRouter decides who may use it and refuses what it cannot serve there |
| Only these | `provider.only` with the chosen host slugs (1 to 200) |
| All except | `provider.ignore` with the chosen host slugs |

The countries shown are the ones hosts declare to OpenRouter.

## Anthropic, OpenAI, Google Gemini, Mistral

Direct keys, marked **Beta**: requests, streams and errors are tested with mocked responses, not with real keys.

| Provider | Package | Key check (spends nothing) |
|---|---|---|
| Anthropic | `@ai-sdk/anthropic` (Messages API) | `GET https://api.anthropic.com/v1/models` |
| OpenAI | `@ai-sdk/openai` (Responses API, `store: false`) | `GET https://api.openai.com/v1/models`; a `403` for missing scopes passes, for keys restricted to model calls |
| Google Gemini | `@ai-sdk/google` | `GET https://generativelanguage.googleapis.com/v1beta/models` |
| Mistral | `@ai-sdk/mistral` | `GET https://api.mistral.ai/v1/models` |

They report tokens but no price: cost is estimated from the list price, and is `0` for a model that is not listed.

## Brave

Validation and retrieval use only the base Web Search endpoint. No LLM-context endpoint, extra snippets or result-URL fetches.

Spacing per key, across instances:

- `free` plan: `BRAVE_MIN_INTERVAL_MS` (default 1,100 ms).
- `paid` plan: `BRAVE_PAID_MIN_INTERVAL_MS` (default 0).
- The plan comes from the saved credential, not from Brave.

A `429` retry waits for `Retry-After`, else the first `X-RateLimit-Reset` value. Fixture searches record the same usage.

Response mapping (`web.results[]`: `title`, `url`, `description`, `age`, `thumbnail.src` as the picture):

- Title and description are tag-stripped and entity-decoded.
- Results without a description are dropped.
- `age` is used only with a parseable `YYYY-MM-DD` prefix.
- Provider order is kept; positions are assigned by ranking.
- `q` is at most 50 words and 400 characters, 75 words and 600 characters with `site:` operators. `count` is 8 in Quick and 6 per query in Deep and Deeper.
- Freshness maps to `freshness`: `pd` (1 day), `pw` (7), `pm` (30 or 31) or `py` (365).

Extra error: error detail "not included in the plan" or code `OPTION_NOT_IN_PLAN` (any status) → `BRAVE_PLAN_MISSING_SEARCH`. An invalid subscription token is `CREDENTIAL_INVALID`.

## Tavily

Retrieval: `POST https://api.tavily.com/search`, `Authorization: Bearer <key>`. Never requests raw content, image descriptions or a generated answer. `include_images=true`; the first of a result's `images` is its picture.

- Validation: `GET https://api.tavily.com/usage` (spends nothing). `401` → `CREDENTIAL_INVALID`; `key.usage` at or above a non-null `key.limit` → `QUOTA_EXCEEDED`.
- Parameters: `search_depth=basic`, `max_results=1–20`, `include_published_date=true`, `safe_search=true`, `topic=news` for the News focus or whenever a time window applies (detected or chosen in the scope).
- Freshness maps to `time_range`: `day`, `week`, `month` or `year`.
- Maps `title`, `url`, `content`, `published_date`.
- Extra errors: `432` → `SEARCH_PLAN_MISSING`, `433` → `QUOTA_EXCEEDED`.

## Exa

Validation and retrieval: `POST https://api.exa.ai/search`, `x-api-key: <key>`.

- Validation: a probe with `numResults=1`, `type="auto"`, `contents={"highlights":true}`.
- Retrieval: `type="auto"`, `numResults=1–100`, `moderation=true`, `contents.highlights=true`.
- Freshness maps to `startPublishedDate`. Never requests full text or a summary.
- Maps `title`, `url`, `publishedDate`, the joined `highlights` and `image` as the picture.

## DeepSeek

One key serves model and search. It is stored as `llm` and read once when an answer uses DeepSeek for both.

Model:

- `@ai-sdk/deepseek`; ids `deepseek:<model>`.
- Research requests (planner, gap review, tool loop) send `thinking: { type: "disabled" }`: those prompts expect direct replies, and thinking mode rejects the forced tool choice of the research loop's first step. The request that writes the answer sends `thinking: { type: "enabled" }`, so its reasoning is streamed and stored like any other model's.
- DeepSeek reports tokens but no price. Cost is estimated from `PEAK_PRICES` in `deepseek.ts`; off-peak is half. Peak is 01:00–04:00 and 06:00–10:00 UTC on weekdays. Chinese holidays are priced as peak, so the estimate can only be high.
- Validation: `GET https://api.deepseek.com/user/balance` (spends nothing). `is_available: false` → `INSUFFICIENT_CREDITS`.

Search:

```http
POST https://api.deepseek.com/v1/tools/search
Authorization: Bearer <key>
Content-Type: application/json

{ "query": "<at most 128 characters>", "count": 8 }
```

- `count` is the mode's results per query (8 Quick, 6 Deep and Deeper), clamped to 1–50.
- The query is shortened to 128 characters. Recent-information questions get an `after:YYYY-MM-DD` operator within the limit.
- `summary` is the snippet, with `snippet` as fallback; `date` is the publication date.
- Results carry no picture, so answers searched with DeepSeek show none.

## Provider notices

Catalog notices show on the provider's card in Settings → Models and under the onboarding key field:

- DeepSeek: "DeepSeek is based in China and may process your questions there. Beamling does not control DeepSeek or how it handles your data."
- OpenRouter: "Some OpenRouter hosts are in China; you can exclude them under 'Where models run'. Beamling does not control these hosts or how they handle your data."

## Fixtures

`lib/server/providers/fake.ts` mirrors the chat, search and validation interfaces. Selected by `isFakeProviders()`; used by local tests and Playwright. Output is deterministic, with failures triggered by [markers in the question](configuration.md#fixture-providers). The first fixture source has a picture served from memory and the second one that fails; `[fixture:images]` in the question makes the answer show both.
