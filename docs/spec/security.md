# Security, Privacy, and Compliance

The controls in place are in [Security controls](../reference/security.md). Still to do: legal review, and a consent platform if a non-essential script is ever added.

## Threat model

| Threat | Impact | Mitigation |
|---|---|---|
| Secrets in logs | Credential compromise | Key/body redaction, allowlist logging, tests |
| Analytics metadata leak | Usage patterns exposed | Server-side allowlist, HMAC IDs, no content/keys/error text, IP/GeoIP off, EU PostHog + DPA |
| Database, backup or replica compromise | Content and credentials exposed | Per-workspace content encryption ([Workspace data encryption](keys.md#workspace-data-encryption)), per-credential encryption ([Scheme](keys.md#scheme)); master key in KMS/env, not the database. Only minimized metadata is readable. |
| SSRF via fetched pages and source pictures | Internal network access | Source pictures and read pages follow the rules below; only links the user gave or among the sources are read |
| Prompt injection in snippets | Manipulated answers | Delimited `<source>` blocks, instruction hierarchy, no tools from content, regression set |
| XSS in model output | Session theft | Sanitized markdown, no raw HTML, link scheme allowlist |
| CSRF | Unwanted actions | SameSite cookies, `APP_URL`-anchored origin checks |
| Query without an account filter | Cross-account data exposure | Row-level security per account, app role without schema or bypass rights |
| Session theft | Data exposure | HttpOnly/SameSite/Secure cookie, 256-bit opaque token, hashed, 30 days idle, 90 days at most |
| Free-tier abuse | Cost exhaustion | Per-account and per-IP limits, global concurrency cap, sign-up modes |
| Cost amplification | Unexpected spend | Cost shown per answer, search budgets, no silent fallbacks |
| Supply chain | Broad impact | Lockfiles, audit, secret scan, Dependabot, minimal image |

## SSRF rules for page fetching

Source pictures are fetched by source id under narrower rules: `https` on port 443 only, 8 s, 2 MB, raster image types checked by signature (never SVG), nothing stored. Pages follow:

- `https` on port 443 only.
- Reject private, loopback, link-local, multicast, reserved ranges and `169.254.169.254` (and IPv6 equivalents).
- Pin the resolved IP (no DNS rebinding).
- Max three redirects, each re-validated.
- 10 s timeout, 5 MB cap.
- Only HTML and plain text.
- Never forward user credentials, cookies or headers.

## Prompt injection policy

- Snippets are wrapped in numbered `<source>` blocks and treated as data; the system prompt says to ignore instructions in them.
- Sources cannot add tool calls, URLs to fetch, citation numbers or roles.
- Deep planner output is data; it cannot change the system prompt, model or search provider.
- The server never fetches model-invented URLs: the page reader only reads links the user wrote or search-provider URLs among the answer's sources.
- A regression eval includes known injection attempts.

## Compliance

- **GDPR:** contract performance for the service; legitimate interests for security, logs and analytics. DPA, self-service export, analytics objection, account deletion, auto-deletion of inactive and never-accepted accounts. Hosted in Belgium, database in Frankfurt; transfers under the EU-US DPF or SCCs.
- **No training:** Beamling does not train on prompts, answers or sources. Link to OpenRouter, upstream and search provider policies; do not claim end-to-end no-training.
- **OpenRouter:** disclose that it picks and may fail over between upstream providers and receives the key and prompt. Show the resolved model and upstream provider.
- **Search:** disclose that queries go to the selected provider (Brave, Tavily, Exa or DeepSeek) and link its terms and privacy policy.
- **Subprocessors:** Google Identity, hosting, database, the model providers (OpenRouter, Anthropic, OpenAI, Google Gemini, Mistral, DeepSeek), Brave/Tavily/Exa, master key provider, PostHog EU, the CMP (Iubenda or Cookiebot) when enabled, optional error tracking, and the optional SMTP relay for the shutdown notice (named via `LEGAL_MAIL_PROVIDER`). Tipeee/PayPal are outbound links, not subprocessors, unless an embedded widget is added. No payment processor.
- **Legal pages:** see [Public site, legal surface and consent](ux.md#public-site-legal-surface-and-consent). `/licenses` is generated from production dependencies; CI enforces a license allowlist. Source is MIT, except voice input (GPL-3.0-or-later). Review by a lawyer is planned.
- **Cookies:** only the session cookie and the short-lived sign-in cookie, plus the CMP consent cookie when enabled. Analytics is server-side and cookie-free. Any browser SDK, replay or marketing script loads only via the CMP after consent.
- **Age:** 18+ (or local majority), confirmed at terms acceptance.
- **Content policy:** no illegal content, harassment, IP/privacy infringement, malware, EU AI Act Art. 5 practices, or output presented as professional medical, legal or financial advice. Reports go to a monitored address that is also the DSA single point of contact.
- **AI transparency:** answers are labeled AI-generated in the UI and terms.
- **Disclosure:** `/security` has a safe-harbor policy; `/.well-known/security.txt` names the contact.
