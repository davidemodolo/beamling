# Tests

| Suite | Count | Coverage |
|---|---|---|
| `packages/mascot/test/mascot.test.mjs` | 5 | Poses, expressions, drawing, state mapping |
| `packages/web/tests/unit/crypto.test.ts` | 7 | Encryption, rotation, re-wrap, integrity vs KMS-outage errors, fail-closed reads |
| `packages/web/tests/unit/providers.test.ts` | 25 | Default model, setup defaults, key validation, search and error mapping, 429 retry, unsafe URLs, malformed bodies, DeepSeek query limit, cost, thinking switch, result pictures |
| `packages/web/tests/unit/models.test.ts` | 13 | models.dev parsing and suggestions, ids, list refresh, direct providers (keys, formats, cost, cut streams, key checks, spent credit), OpenRouter Europe, hosts and account, key redaction |
| `packages/web/tests/unit/answer.test.ts` | 11 | Citations, ranking, freshness, language, prompt injection, history, stream events, picture rule and history, personal instructions block |
| `packages/web/tests/unit/evidence.test.ts` | 9 | The evidence block and citation letters kept out of the stream, misplaced or cut blocks, each citation with its own passages, repeated citations merged, passages checked word for word against snippet or page, limits |
| `packages/web/tests/unit/research.test.ts` | 1 | The Deeper agent reads every new result whole, with its link |
| `packages/web/tests/unit/pages.test.ts` | 7 | Link parsing, the read allowlist, HTML to Markdown without scripts, links or images, page fetcher refusals, decompression with a decoded-size cap, charset, plain-text fallback for large pages |
| `packages/web/tests/unit/safe-fetch.test.ts` | 4 | Public-address check (IPv4, IPv6, mapped), refused URLs before connecting, picture URL rules, raster signatures |
| `packages/web/tests/unit/security.test.ts` | 12 | IP HMAC, dev database default, derived keys, test sign-in, origins, production config, body limits, log redaction, signup allowlists, shutdown notice |
| `packages/web/tests/unit/analytics.test.ts` | 13 | Allowlist, identity, delivery, opt-out, deletion, erasure backoff, host rules |
| `packages/web/tests/integration/answers.test.ts` | 28 | All modes, tool loops, planner repair, partial search, missing keys, provider and cost, no fallback, timeout, research time share, Answer now, question links read and never stored, quoted passages, a stop while quoting, NUL, retry, regenerate and edit, retry with another model, search scope and its no-source answer, text files, single DeepSeek key, refused forced search, own search when the model does not |
| `packages/web/tests/integration/streams.test.ts` | 10 | Per-conversation, global and per-account limits, lock timeout, stop and answer-now flags, mid-answer delete, stale repair, cleanup, terminal race, new-stream flag |
| `packages/web/tests/integration/conversations.test.ts` | 7 | Pinned ordering, mode and pin changes are not activity, pagination, 100-conversation cap, 60-day expiry, per-chat and storage caps, per-chat sizes |
| `packages/web/tests/integration/isolation.test.ts` | 5 | Row-level security: nothing outside an account scope, no cross-account reads or writes, no nested foreign scope; one workspace-key load per scope, key kept after a rollback |
| `packages/web/tests/integration/accounts.test.ts` | 14 | Sessions, account cleanup, export, personal instructions, analytics opt-out and erasure, sign-up cap, rate limits, Brave spacing, keys, shutdown |
| `packages/web/tests/unit/images.test.ts` | 7 | Image type and signature checks, image markers in prompts, single entity decoding, model vision flags, file validation, `<file>` blocks and their budget, address-bar fragment and auto-send rule |
| `packages/web/tests/unit/pdf-markdown.test.ts` | 5 | PDF text to Markdown: headings, paragraphs, lists, cells, columns, links drawn late, running headers, pages without text |
| `packages/web/tests/unit/cleanup.test.ts` | 2 | A failed cleanup is tried again after five minutes, not at once; nothing runs at boot on Cloud Run |
| `packages/web/tests/unit/visuals.test.ts` | 5 | Fence language, chart validation and limits, pie, stack, horizontal and scatter rules, document markers and file names |
| `packages/web/tests/unit/scope.test.ts` | 8 | Site validation, `site:`/`domain:` tokens, scope label, News per provider, scope line in prompts, per-provider site, focus and length rules |
| `packages/web/tests/unit/export.test.ts` | 2 | Answer and chat Markdown export |
| `packages/web/tests/unit/markdown.test.ts` | 8 | Heading levels, nested and task lists across blank lines, quotes, fences, tables, documents, inline formatting and citations, document export with sources, picture references |
| `packages/web/tests/unit/site.test.ts` | 1 | The home's source lines end on the answer |
| `packages/web/e2e/*.spec.ts` | 124 | 15 API checks, 58 UI flows, 36 layout checks, 15 route CSP/axe variants (below) |

## Running

Commands: [Tests and checks](../development.md#tests-and-checks). With databases:

```sh
DATABASE_URL=postgres://... pnpm --filter @beamling/web test
E2E_DATABASE_URL=postgres://... pnpm --filter @beamling/web test:e2e
```

- Integration tests skip, with a message, without `DATABASE_URL`. Connect as `beamling_app` so row-level security applies; the isolation tests skip for a role that bypasses it.
- `pnpm test` runs unit files in parallel, then integration files one at a time (`--test-concurrency=1`): some change database-wide state (global stream cap, sign-up cap, new-stream flag). Integration runs with `--throw-deprecation`, so concurrent queries on one account scope's connection fail.
- Helpers: `tests/helpers.ts` (`withEnv`, `mockFetch`, `jsonResponse`), plus `helpers.ts` in `unit/` and `integration/`.
- Playwright starts a production server on `E2E_PORT` (default 3210) with fixture providers and a random master key. It needs a migrated, disposable database.
- CI splits the tests across seven machines, each with its own database and server: five Chromium shards and two for WebKit.
- CI also runs `layout.spec.ts` in WebKit, Safari's engine. Locally set `E2E_WEBKIT=1` after `playwright install --with-deps webkit`.

## Playwright checks

API and security:

- Anonymous requests get `UNAUTHENTICATED`; test sign-in creates one reusable HttpOnly, SameSite=Lax session.
- Cross-origin mutations and oversized, NUL or mutually exclusive chat bodies are rejected; authenticated responses are private.
- Every script tag uses the page's CSP nonce.
- Brave plan/expiry/budget metadata is saved; `validate: false` is refused for OpenRouter (only Brave and Exa may skip validation).
- Conversation pagination, cursor rejection, pinned ordering across pages.
- Account deletion clears the cookie.
- Without current terms: `TERMS_REQUIRED`, but export works; no age confirmation fails; a stale version gets `TERMS_OUTDATED`.
- `/.well-known/security.txt` has a contact, policy and future expiry.
- The killswitch returns `SERVICE_BUSY`/`Retry-After` for new streams and needs its secret; metrics need their own.

UI:

- New accounts accept terms on `/welcome`; export and analytics opt-out work.
- The license page lists production packages and its footer links resolve.
- Onboarding: free setup (OpenRouter, Brave, free model), DeepSeek with one key, resuming at the search step, defaults following saved keys; model search, exact model name, OpenRouter hosts; the public home follows the session. Setup can be skipped; without keys a question opens the missing key's settings and stays in the composer.
- Quick answers show citations, costs, sources, search details, reasoning and tables; Deeper works; Answer now ends Deeper research; a link in the question is read and shown as a page in the trace.
- Two chats answer at once; the sidebar block marks the one that ended unseen and goes away when it is opened.
- Per-question Tavily selection keeps its badge after reload; providers without a key are marked; an Exa key is saved unvalidated and checked later.
- Settings: a model is picked under its keyed provider, an unkeyed provider's models stay disabled until its key is added, a search provider is picked by card, and the dialog has no serious axe violations.
- Install: the manifest is linked and standalone, its icons load, the service worker activates, and a page load offline shows the offline page.
- Sidebar pinning (showing a row's actions does not change its height) and title search; older conversations load on demand; several chats are selected and deleted in one request, in a dialog centred in the window.
- Images: only the image id and type are stored; a follow-up re-sends the image from the browser; after 7 days, or in another browser, a placeholder shows and the model does not get it; an image-only question is titled "Image question" and deleting it clears the device copy.
- Text files: a binary file is refused; only the file id and name are stored; the model gets the text, also with a follow-up.
- PDFs: only the text read on the device is sent; one that is too long, a scan, damaged or without room beside the others is marked, says why on hover and holds the question back.
- Voice input, with a recorded question as the microphone: nothing is downloaded before the notice is accepted, the text goes where the caret is, before and after typing by hand, the language changes from Italian to English by itself, nothing is sent until the user does, a refused microphone is explained, holding Space records until it is released while a short press types a space.
- Personal instructions are saved, kept after a reload and cleared.
- Search filters (radio chips and sites) filter the next answer and the answer's **N sources** button hides and shows its sources; a scope with no sources offers **Search the whole web**.
- **Retry with another model** replaces the answer without changing the default model.
- An answer downloads as Markdown, and **Export chat** downloads every answer.
- Regenerate replaces the latest answer; editing the latest question rewrites it, replaces the answer and retitles the chat.
- `/search`: a typed question from the fragment is sent; arriving from another site only fills the composer and sets the mode; `/opensearch.xml` carries the fragment template.
- `/limits` lists every chat under **Free up space** and deletes a checked one; it does not scroll horizontally at phone width.
- Visuals (`[fixture:visuals]`): a `ts` block is highlighted and copies its code; two charts (one stacked and horizontal) and a diagram are drawn, a broken chart is collapsed behind a rendering error; the document opens in a panel right of the chat with its title once, heading levels, nested and task lists, citations linking to the source and the cited sources listed; after a reload the card reopens it and downloads `fixture-plan.md` with reference links.
- Setup offers sign-out and account deletion without any key; Settings signs out under the account.
- Streams stay isolated per conversation and survive client-side navigation.
- Layout (`layout.spec.ts`, by geometry, not screenshots):
    - no page scrolls sideways at 375, 768, 1024 and 1440 px;
    - short questions stay on one line, long URLs wrap inside the thread;
    - the sources panel reaches the window's bottom, scrolls with thirty sources and keeps its card width while closing; on a phone it is a sheet;
    - the composer hint, its tools, the retention note and the answer's footer take one line, and text with no place to break never widens the source cards;
    - settings (with a round avatar) and composer menus fit a phone; the empty chat's bulb touches neither the title nor the composer;
    - the home's labels stay clear of the answer; a page change plays one wave and leaves nothing behind;
    - on phones and tablets the home's sources stand below the answer, no label touches another or the bulb, the answer grows from a small card and fills its lines, and the browser bar coming and going moves nothing;
    - pointing at any part of a raised source lights its number;
    - on the inner pages every point is visible and moves from the start; choosing a search filter redraws only the pages;
    - every bulb keeps its eyes on the mouse.
- Stop keeps partial text; “Ask again” replaces the answer; reload mid-answer shows a stopped answer.
- Failures before storage retry as a new question; one refused for lack of space is still in its chat, new or existing, after visiting `/limits` and coming back with the browser or the sidebar, and can be retried; deleting the active conversation returns to a new question.
- A scheduled shutdown shows in the app, on `/login` (date, sign-up closed).
- Public routes and `/welcome` have no CSP violations or serious/critical axe violations.
