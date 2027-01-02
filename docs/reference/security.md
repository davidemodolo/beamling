# Security controls

## Browser and HTTP

A per-request CSP is generated in `proxy.ts` with a random nonce:

```text
default-src 'self'
script-src 'self' 'nonce-…' 'strict-dynamic'
style-src 'self' 'unsafe-inline'
img-src 'self' data: blob: https://*.googleusercontent.com
font-src 'self'
connect-src 'self'
worker-src 'self'
manifest-src 'self'
object-src 'none'
base-uri 'self'
form-action 'self'
frame-ancestors 'none'
```

- Development adds `'unsafe-eval'` and `ws: wss:` for hot reload; production adds `upgrade-insecure-requests`, except on an `http://localhost` `APP_URL`.
- Pages render dynamically so Next.js can attach the nonce.
- The proxy skips `/api`, `/_next/static`, `/_next/image`, `/voice`, the static icons in `public/`, the manifest, `sw.js` and `offline.html`.
- `/voice` has its own policy, set in `next.config.ts`: `default-src 'none'; script-src 'wasm-unsafe-eval'; connect-src 'self'; frame-ancestors 'none'`. WebAssembly runs only in the [voice worker](browser.md#voice-input), and the worker can contact only Beamling. The files it loads are checked against pinned SHA-256 sums at build time.
- The service worker caches only `offline.html`, shown when a page fails to load. Pages, API responses and chat data are never cached.
- API responses: `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'`.
- Global headers: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Resource-Policy: same-origin`, `Origin-Agent-Cluster: ?1`, `X-Permitted-Cross-Domain-Policies: none`, `Referrer-Policy: strict-origin-when-cross-origin`, restrictive `Permissions-Policy` (microphone for Beamling's own pages only), HSTS. `poweredByHeader` off.
- Authenticated API responses are private and vary on Cookie.
- Mutations reject cross-site `Sec-Fetch-Site` and check Origin (when present) against `APP_URL`, never a client-supplied host.
- Session cookie: HttpOnly, SameSite=Lax, `__Host-` prefix when Secure. 30-day idle, 90-day absolute; OIDC uses state, nonce and PKCE ([Accounts](accounts.md)).

## Database access

- The app connects as `beamling_app`: data access only, no schema changes, no `BYPASSRLS`. Migrations run as the table owner.
- Row-level security on `conversations`, `messages`, `sources`, `credentials`, `credential_usage`, `settings` and `user_data_keys`: policy `account_rows` shows and accepts only rows whose `user_id` matches `app.user_id`. Without it, nothing matches.
- Repository functions run their queries through `asUser(userId, …)` (`lib/server/db.ts`): one transaction with `set_config('app.user_id', …, true)`, so it holds through a transaction-mode pooler. A nested scope for another account throws. A scope holds one connection, so its queries run one after another; integration tests turn pg's concurrent-query deprecation into an error. A new workspace key is stored in its own committed transaction before it is cached, so a rolled-back scope cannot lose it.
- Cross-account work goes through owner functions (`SECURITY DEFINER`, fixed `search_path`, `EXECUTE` for `beamling_app` only) that return no content: streaming counts, the stop and answer-now flags, interrupting answers, expiring and empty-conversation cleanup.
- `users`, `auth_sessions`, `rate_limits`, `provider_slots`, `system_flags` and `analytics_erasures` have no policies: sign-in, sessions and limits run before an account is known.
- Startup logs a warning when `DATABASE_URL` is a superuser, has `BYPASSRLS` or owns the tables.

## Input and output

- JSON bodies: 64 KB cap (streamed, plus `Content-Length` pre-check), Zod-validated. `/api/chat` allows more for images, each checked for type, size and file signature.
- Image bytes and file content are never stored on the server; they live in the browser for 7 days ([Images](answer-pipeline.md#images), [Files](answer-pipeline.md#files)).
- A question asked from the address bar travels in the URL fragment, so it is in no request log ([Address-bar search](browser.md#address-bar-search)).
- Route ids must be UUIDs; Drizzle parameterizes queries.
- Control characters stripped from questions and stored text; NUL removed from provider output.
- Markdown uses a custom React renderer; raw HTML is never parsed. Code highlighting builds React nodes from a token tree. Charts are validated JSON drawn by React. Mermaid diagrams run with `securityLevel: "stricter"` and without HTML labels, and their SVG is sanitized with DOMPurify before insertion; the CSP's `img-src` blocks remote URLs in diagram styles ([Visuals and documents](browser.md#visuals-and-documents)).
- Images in answers: only pictures of the answer's own sources, through Beamling ([Source pictures](#source-pictures)); the CSP is unchanged.
- Links: `http:`/`https:` only, no embedded credentials. Source URLs are checked before display and prompting.
- Snippets are sanitized for the prompt ([Prompt construction](answer-pipeline.md#prompt-construction)); planner output is data only.

## Source pictures

`GET /api/sources/:id/image` (`app/api/sources/[id]/image/route.ts`) fetches a source's picture. With [page reading](#page-reading), it is the only place the server fetches a URL that did not come from a provider API. It takes a source id, not a URL, so it is not an open proxy:

- The source must belong to the signed-in account; its `image_url` is decrypted for the request.
- `lib/server/safe-fetch.ts`: `https:` on port 443 only, no credentials in the URL, no `localhost`/`.internal` names. DNS is resolved by the request's own lookup and every address must be public (private, loopback, link-local, metadata, CGNAT, multicast, reserved and documentation ranges refused, IPv4-mapped and NAT64 IPv6 included), so the connection uses the checked address. At most 3 redirects, each checked again; 8 seconds in total; only `Accept`, `Accept-Encoding` and a generic `User-Agent` are sent, no cookies or referrer.
- The body must be at most 2 MB (`Content-Length` and a running count) and start with a JPEG, PNG, WebP, GIF or AVIF signature; SVG, HTML and XML are refused. The served type is the sniffed one.
- Nothing is stored or logged: no URL, no bytes. Failures answer `IMAGE_UNAVAILABLE` without upstream detail.
- Response headers: `Cache-Control: private, max-age=604800, immutable`, the API CSP (`default-src 'none'; frame-ancestors 'none'`), `Cross-Origin-Resource-Policy: same-origin`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`.
- Limits: 120 pictures per account per hour (`images:<userId>`), on top of the read limit; at most 4 picture fetches in flight per instance.
- With fixture providers the route serves the fixture picture from memory and fetches nothing.

## Page reading

Answers read pages linked in the question or among their sources ([Reading pages](answer-pipeline.md#reading-pages)). It is not an open fetcher:

- Allowlist: the link must appear in what the user wrote or among the answer's sources, compared exactly (fragment dropped). A model or a page cannot invent a URL to fetch, so page text cannot exfiltrate conversation data through a crafted link.
- `fetchPage` in `lib/server/safe-fetch.ts` applies the picture rules above (https on 443, public addresses at connect time, 3 checked redirects, no cookies or referrer) with 10 s and 5 MB. Gzip, deflate and Brotli are decompressed and the cap applies to the decoded bytes, so a compression bomb fails; other encodings are refused. Only HTML, XHTML and plain text. Pictures are decompressed the same way.
- Parsing runs no scripts (linkedom) and reads at most the first 2,000,000 characters. Readability runs only up to 15,000 elements (counted by Beamling: its own limit sees 0 elements under linkedom); larger pages, or HTML over 500,000 characters, become plain text. Output at 12,000 characters, without links, images or forms.
- Page text is data in a numbered `<source>` block, under the same prompt-injection rules as snippets.
- At most 5 reads per answer, within the question rate limits. The text is never stored, sent to the browser or logged; the log line has only a failure reason.
- With fixture providers nothing is fetched.

## Provider-key handling

- Never logged, kept in browser state or returned after creation.
- Stored as encrypted rows, a keyed fingerprint and last four characters (keys of 20+ characters only).
- Provider checks are rate-limited ([Validation and status](credentials.md#validation-and-status)).
- Decryption is bound to the user's row and AAD; plaintext lives only for the request.
- `KMS_PROVIDER` picks the adapter; the env adapter and re-wrap script are for local tests only.

## Rate limiting and concurrency

- Fixed-window counters in `rate_limits`, one atomic upsert, PostgreSQL clock.
- Separate limits for login starts, chat, conversation creation, credentials, key validation, exports, reads and writes, plus a global 300 authenticated mutations per user per 10 minutes.
- IP keys are HMACed with an `AUTH_SECRET` subkey; raw addresses are never stored.
- Stream caps (global, per account, Deeper half) are checked across instances under an advisory lock ([Starting an exchange](conversations.md#starting-an-exchange)); one stream per conversation via a partial unique index.
- Signup modes `open`, `allowlist` (production default) or `paused`; open mode has per-IP and global buckets.
- Brave spacing uses a per-key database slot.

## Logging and error handling

- One-line JSON logs. Each API request logs request id, method, path, status, error code on failure (`INTERNAL` when unhandled), duration and a keyed user hash; `x-request-id` is returned.
- Each answer logs one `answer` line with its outcome metadata (mode, models, providers, counts, timings, error code), never content ([answer pipeline](answer-pipeline.md#stop-timeout-disconnect-and-shutdown)).
- Error summaries keep name, Postgres code, message and SQL text, without parameters. Search adapters log only provider and HTTP status; model errors also log the provider's message, redacted. Keys and bodies are never logged.
- Never logged: request bodies, cookies, authorization headers, plaintext keys.
- Unknown errors return `INTERNAL` with a generic message; no stack traces.
- `messages.error_message` is encrypted (except the fixed `INTERRUPTED` text).
- `lib/server/audit.ts` writes `audit` lines with the event, keyed user and IP hashes and a few scalar fields; never content, keys or emails:

| Event | Logged by | Fields |
|---|---|---|
| `sign_in` | OIDC callback | `newAccount` |
| `sign_out_all` | `POST /api/auth/logout?scope=all` | None |
| `terms_accepted` | `POST /api/account/terms` | `version` |
| `credential_saved` | `POST /api/credentials` | `credentialId`, `provider`, `replaced` |
| `credential_deleted` | `DELETE /api/credentials/:id` | `credentialId` |
| `data_exported` | `GET /api/account/export` | None |
| `analytics_opt_out` / `analytics_opt_in` | `PATCH /api/settings` | None |
| `account_deleted` | `DELETE /api/account` | None |
| `inactive_account_deleted` | [Cleanup](conversations.md#cleanup) | None |
| `shutdown_scheduled` | `POST /api/internal/shutdown` | `scheduledAt` |
| `shutdown_cancelled` | `POST /api/internal/shutdown` | None |
| `shutdown_account_deleted` | [Shutdown](conversations.md#scheduled-shutdown) after the date | None |
| `internal_auth_failed` | Internal endpoint, bad bearer | `endpoint` |

## Supply chain and release checks

- CI on every push and PR: `pnpm audit --audit-level low` (any advisory fails), Gitleaks history scan, `pnpm check:unused` (knip) and `pnpm check:dupes` (jscpd, 0% threshold, 8+ lines).
- Actions pinned to commit SHAs; CI Postgres and runtime base images pinned to digests. `actions/checkout` uses `persist-credentials: false` in test and deploy jobs. Installs use `--ignore-scripts`.
- Release records the GHCR digest; deploy uses it and checks `/api/health`.
- Dependabot: npm, Actions, Docker, Docker Compose and the documentation's Python packages, weekly.
- `pnpm-workspace.yaml` overrides drizzle-kit's dev-only `esbuild` to a patched version, and accepts ESLint 10 as a peer for `eslint-config-next` plugins.

## Data deletion

- Conversation and account deletes cascade ([Tables](conversations.md#tables)); account deletion also removes rate-limit keys. Local chats abort; other instances stop on the next poll.
- Automatic deletion: [Cleanup](conversations.md#cleanup), the [100-conversation cap](conversations.md#pagination-and-deletion) and [Scheduled shutdown](conversations.md#scheduled-shutdown).
- `GET /api/account/export` returns all stored data as JSON (GDPR Art. 15/20), without keys or session tokens.
- No soft delete or recovery.
- Images kept in the browser are deleted with their conversation, on sign-out and on account deletion ([Images](browser.md#images)).
- PostHog erasure (when deletion is configured, independent of `ANALYTICS_ENABLED`):
  - An `analytics_erasures` row (HMAC distinct id only) commits with the account deletion.
  - First attempt in the request, then by cleanup; rows claimed with `FOR UPDATE SKIP LOCKED`, hidden 5 minutes.
  - Retries back off from 5 minutes to 24 hours, never dropped; from the fifth failure, logged as `PostHog erasure keeps failing` with an 8-character id prefix.
  - After a success, one confirming pass an hour later; then the row is deleted.

## Analytics privacy

Off unless `ANALYTICS_ENABLED=true` with full PostHog config. Server-side only: no browser SDK, autocapture, replay, heatmaps, surveys or flags.

- `lib/server/analytics.ts` owns events, property allowlist, identity, timeout and deletion; `lib/server/analytics-erasure.ts` runs the queue. The client lives on `globalThis` so the shutdown hook flushes it.
- `distinctId = HMAC-SHA256(userId, ANALYTICS_SALT)`, 32 hex chars. No raw ids, emails, tokens or IPs. Keep the salt stable: rotating it orphans events.
- Payloads are rebuilt from the allowlist (scalars only). `$geoip_disable` true, `$ip` `0.0.0.0`.
- Best-effort: max 8 in flight, 2 s timeout, failures dropped and logged without payload.
- Erasure calls `bulk_delete` with `delete_events` and `delete_recordings`; non-2xx or `deletion_errors` is a failure.
- Opt-out: `capture` drops events when `settings.analytics_opt_out` is set, an erasure is pending, or the check fails. Cached per process for 60 s (max 10,000 accounts), so other instances may capture briefly; the confirming erasure pass removes those. Opting out queues erasure of past events ([Settings](api.md#settings-and-models)).
