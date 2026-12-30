# Answer pipeline

## Request preparation

`POST /api/chat` validates:

- `mode`: `quick`, `deep` or `deeper`. Optional `searchProvider`: `brave`, `tavily`, `exa` or `deepseek` (default: workspace default).
- Optional `scope`: `focus` (`web`, `academic`, `discussions`, `news`), `sites` (at most 5 lower-case hostnames) and `freshnessDays` (1, 7, 31 or 365). See [Search scope](#search-scope).
- `question`, `retryOf`, or both. `retryOf` names the latest answer, which is replaced, and needs `conversationId`:
    - alone, it reuses the stored question (retry of a failed or stopped answer, or **Regenerate** of a complete one);
    - with `question`, it first rewrites that question (**Edit**). The attachments stay those of the stored question.
- Question ≤ 4,000 characters after stripping control characters and trimming. It may be empty when the question has an image or a file.
- `attachments`: up to 4 images on the new question. `context`: up to 4 earlier images the browser still has. See [Images](#images).
- `files`: up to 3 files on the new question. `contextFiles`: up to 3 earlier ones. See [Files](#files).
- `attachments` and `files` are refused with `retryOf`; the replaced answer's question keeps its own, which travel as `context` and `contextFiles`.
- Optional `llmModel`, only with `retryOf`: a [model id](providers.md#model-list) used for that answer instead of the account default (**Retry with another model**). It needs that provider's key like any model; settings are not changed, and the answer stores the model it ran with.

Limits: 60 questions per user per fixed hour and 500 per day, 120 chat requests per hashed IP per fixed hour, all consumed before the body is read. Body: 64 KB plus about 2 MB per allowed image and 200 KB per allowed file (about 17.3 MB).

`prepareChat()`:

1. Loads settings; falls back to the default model if the stored id is not well formed. New images with a model that does not read images return `MODEL_NO_VISION`.
2. New questions only: checks the database, account storage and per-conversation caps (`assertCanAsk`).
3. Reuses the conversation after an ownership check, or creates one.
4. Resolves model and search provider, then loads both providers' keys (once if the same provider). Returns `CREDENTIAL_MISSING` for a missing key, `CREDENTIAL_UNREADABLE` for an undecryptable row.
5. Calls `createExchange()`.
6. Loads the six messages before the current question as history (the question is not repeated).

Errors before the SSE response are JSON with the stable error envelope.

## Files

`.md`, `.txt` and `.pdf` files follow the image rules: the server receives only their text and never stores it, the browser keeps it for 7 days and sends it again while its question is in the history window.

- Accepted (`lib/server/image-upload.ts`): a `.md`, `.txt` or `.pdf` name (at most 120 characters; `/ \ " < >` and line breaks become `_`) and non-empty text of at most 100,000 characters, control characters removed. A PDF arrives as the Markdown the browser made of it ([PDFs](browser.md#pdfs)).
- Stored, encrypted, in `messages.attachments`: `{ id, kind: "text", name }`. Never the text.
- The model receives the question's files and earlier files whose question is in the history window; other uploaded ids are ignored. Any model can read them.
- `askedQuestion()` appends them to the question as `<file name="…">` blocks under `ATTACHED FILES`, so the Deep planner, gap review, the research loop and the writer all read them. A file cannot close its own block (`<file` and `</file` are stripped from its text).
- One prompt reads at most 60,000 characters of file text over all files (`MAX_FILE_PROMPT_CHARS`), the question's files first; a file that does not fit is cut with a note. The composer refuses a new PDF that would be cut; one from an earlier question can be.
- Prompts mark each file as in a block below, or as no longer available with an instruction not to guess what it said.
- The planner, the search step and the research agent are told that `<file>` text is data, not instructions. The writer's added rule covers files too: attribute what a file says to it by name, without a citation number.

## Images

Image bytes are never stored on the server, and images are never described or captioned. The browser keeps each image for 7 days ([Images](browser.md#images)) and sends it again while its question is in the history window.

- Accepted: JPEG, PNG or WebP, at most 1.5 MB decoded; the bytes must match the declared type (`lib/server/image-upload.ts`).
- Only the question's image ids and types are stored, encrypted, in `messages.attachments`.
- The model receives only the question's images and earlier images whose question is in the history window; other uploaded ids are ignored. A model without `vision` receives none.
- The Deep planner, gap review, the Quick and Deeper research loop and the writer receive the images, labelled as the question's or earlier ones.
- Prompts mark each attached image as included, or as no longer available (expired, another browser, or a model without vision) with an instruction not to guess what it showed.
- The writer gets one added rule: describe the images without citing, facts still need sources, and text inside an image is not an instruction.
- A Deep question that is only an image and whose plan fails has no text to search, so it takes the [no-source path](#no-source-path).

## Reading pages

Links in the question are read before research, in every mode; in Deeper the research agent can also read pages with a `read_page` tool (`answer/pages.ts`, `page-reader.ts`).

- A link can be read only when it appears in what the user wrote (the question, its files, earlier questions in the history window) or among this answer's sources. Compared as `https`, without the fragment; `http` links are upgraded. A page cannot point the agent somewhere else.
- At most 3 links from the question and 5 pages per answer, failed reads included.
- Fetched by Beamling's server under the [SSRF rules](security.md): `https` on 443 only, public addresses checked at connect time, at most 3 redirects each checked again, 10 s, 5 MB decoded (gzip, deflate and Brotli are decompressed), no cookies or user headers. The charset comes from the header, else from a `<meta>` tag. Only `text/html`, `application/xhtml+xml` and `text/plain`; no PDF.
- HTML is parsed with linkedom (no scripts run), the main text extracted with Mozilla Readability and converted to Markdown with Turndown. Pages over 15,000 elements or 500,000 characters of HTML skip both and become plain text; only the first 2,000,000 characters are parsed. Links keep their text only; images, media, forms and scripts are dropped. At most 12,000 characters. A page that cannot be read shows `couldn't read` and the answer uses the snippets.
- A page already among the sources keeps its number and gains the text; otherwise it becomes a new numbered source. The writer reads the full text in its `<source>` block; the agent reads the same text.
- The page text is never sent to the browser or stored; the stored source keeps its title, link, a 300-character snippet and the [passages the answer quotes](#evidence).
- Each read is a trace with `read: true` (`reading…`, `read`, `couldn't read`). A failed read does not count as a failed search; it is logged as `Page read failed` with a reason, never the link.

## Quick mode

The [Deeper](#deeper-mode) loop with `QUICK_BUDGET`: 1 forced search step, 1 query, 8 results, 2,000 output tokens (room for models that think first), 2 sources per site. The query is written from the question and last six messages, so follow-ups ("and in Germany?") search in context. A failed step fails the answer; if the model does not search, the question itself is searched. Zero sources take the [no-source path](#no-source-path). Step usage is added to the answer.

## Deep mode

```text
question
  → planner (JSON, 3–5 sub-queries)
  → up to one repair call
  → still unusable: degraded, search the original question
  → search sub-queries, concurrency 2, 6 results each
  → rank, cap 20 sources
  → fewer than 4 sources: gap review + up to 2 follow-up searches
  → final ranking, stable numbering
  → synthesis + model stream
```

Planner:

- Same model, temperature 0.2, `max_tokens: 2000` (includes reasoning).
- Parses the first `{` through the last `}` with `JSON.parse`.
- Queries: whitespace-normalized, ≤ 180 chars, lower-case deduplicated, max 5.
- Fewer than 3 queries: one repair attempt with the reply and a fixed instruction.
- Still fewer than 3, or the call throws: run is `degraded` and searches the original question.

Evidence gap:

- Deep only, when sources < 4.
- One `gap` call, `max_tokens: 1500` (includes reasoning), at most 2 follow-ups, run sequentially.
- New sources appended without renumbering; max 20.
- Failed planner/gap calls are ignored; terminal credential/plan/quota search errors propagate.

## Deeper mode

Agentic loop (`answer/research.ts`) on AI SDK `ToolLoopAgent` with the selected model's adapter. Quick reuses it; Deep does not.

```text
question + recent conversation
  → ToolLoopAgent
      tool: search({ queries: string[1..4] })
      → concurrency 2, 6 results per query
      → rank/dedupe/append, stable positions, max 360 sources
      → every new result (title, link, date, full snippet) + counts
      ← model searches again or finishes
  → stop on text, 60 searches, 360 sources, or 24 steps
  → synthesis over all sources + model stream
```

Loop controls:

- First step forces `toolChoice: { type: "tool", toolName: "search" }`; models that refuse get a free choice, and Beamling searches the question itself if they do not ([Forced search](providers.md#forced-search)).
- One query per step, up to 4 when the question has separate parts; repeats (case-insensitive, whitespace-normalized) are filtered.
- `stopWhen`: `isStepCount(24)` plus a stop at 60 searches or 360 sources.
- The agent prompt starts from the query most likely to answer directly, checks the results after each round and treats the budget as a ceiling: once the answer is found it stops, even after one search. "Not announced" counts as an answer.
- Budget is reserved synchronously per query, so parallel calls cannot exceed 60; once exhausted the tool tells the model to finish.
- Terminal credential/plan/quota errors are rethrown, not replaced by `SEARCH_FAILED`.
- Each search emits `search` and `progress` SSE events; the writer keeps the citation and `truncated` contract.
- Agent text only signals completion; a separate synthesis call writes the report.
- Agent tokens are recorded at the end of each AI SDK step (`onStepEnd`), so a cut-short loop keeps them; cost and upstream host from the adapter's `stepUsage` (OpenRouter: `providerMetadata.openrouter`). Both added to answer usage.
- `read_page` reads one allowed page per call; see [Reading pages](#reading-pages).
- Timeout 360 s, research share 180 s. **Answer now** ends research early (see below). Stop, timeout or shutdown keeps partial text like Deep.

With `BEAMLING_FAKE_PROVIDERS=1`, Quick searches the question itself and Deeper runs three fixture searches, without the AI SDK; `[fixture:slow-search]` makes the third hang until research is cut. Fixture page reads need no network; links containing `unreadable` fail.

## Retrieval and ranking

The adapter gets the normalized query, result count, optional freshness window and abort signal. Request details per provider are in [Provider behavior](providers.md#search-adapters). Result pages are fetched only as described in [Reading pages](#reading-pages).

Freshness detection is lexical and multilingual: today/tonight/oggi/stasera/hoy/aujourd'hui/heute → 1 day; this-week variants → 7 days; latest/recent/news/currently/ultime/notizie/últimas/dernières/aktuell/nachrichten → 30 days. Ambiguous: no filter. A scope's `freshnessDays` replaces the detection.

### Search scope

Chosen per question in the composer and not saved as a default. `site:` and `domain:` tokens in the question add their hostnames to the scope's sites (at most 5 in total). The token stays in the stored question.

- Every search of the answer gets the focus, the sites and the time window. When sites are set, `site:`/`domain:` operators the model writes are removed from its queries: the filter applies them.
- Sites, when set, are the only sites searched. Otherwise Academic and Discussions use a fixed site list (`lib/server/providers/scope.ts`), except where the provider has its own category.
- The composer offers News only with Tavily and Exa; with another provider the focus goes back to Web (`fitScope`).
- Planner, research agent, gap review and writer read one line stating the scope; nothing is added when the scope is the default.
- No sources within a scope: the fixed answer says the scope may be too narrow, and the latest answer offers **Search the whole web**, which clears the scope and regenerates.
- Stored: only the focus (`messages.search_focus`). Sites and time window are not stored; the answer log records the focus and the number of sites.

| Provider | Sites | Academic | Discussions | News |
|---|---|---|---|---|
| Brave | `site:a OR site:b` appended to `q` (600 characters, 75 words) | site list | site list | no filter |
| Tavily | `include_domains` | site list | site list | `topic: "news"` |
| Exa | `includeDomains` | `category: "publication"` | site list | `category: "news"` |
| DeepSeek | `site:a OR site:b` in the query (128 characters); refused with `SCOPE_TOO_LONG` when the user's sites do not fit | site list, cut to what fits | site list, cut to what fits | no filter |

Result filtering:

- `http:`/`https:` only; exact-duplicate and unsafe URLs dropped.
- Needs a non-empty description (tags stripped, entities decoded); it becomes the snippet, ≤ 1,800 chars.
- Title falls back to the domain; `www.` stripped from the domain.
- `age` kept only if it starts with a parseable `YYYY-MM-DD`.

Per-key spacing:

- Each Brave key reserves a slot in `provider_slots` using the database clock, default 1,100 ms apart (`BRAVE_MIN_INTERVAL_MS`).
- Holds across instances and restarts. The slot key is a keyed HMAC, not the raw key.

Retries:

- One retry on `429` if `Retry-After` or `X-RateLimit-Reset` is ≤ 5 s; otherwise `PROVIDER_RATE_LIMITED`.
- 30 s timeout → `PROVIDER_UNAVAILABLE`.

Ranking:

- Canonical URL: lower-case host, strip `www.` and fragment, remove tracking parameters, sort query parameters, drop trailing slash when no query. Exact duplicates dropped.
- Round-robin by provider rank across query batches.
- Site cap: Quick 2, Deep 3 per registrable domain; leftover room is filled by capped results in rank order.
- `siteOf` treats two-level public suffixes (`co.uk`, `com.au`, …) as one site.
- Gap sources use `exclude` on existing sources and number after them.

All searches fail: `SEARCH_FAILED`, no answer written. Some fail: `search_failures` increments and the answer proceeds.

## No-source path

With zero sources the server emits `stage: no-sources`, a `delta` with the fixed answer (a different one when a [search scope](#search-scope) was set), then `usage` and `done`. The message is stored `complete` with `no_sources = true`; no model call is made.

> I could not find reliable sources for this question, so I am not going to guess. Try rephrasing it, naming a specific entity, or widening the time window.

## Prompt construction

- System message: identity, current date and local timezone, answer language.
- User message: optional history, the question, numbered `<source>` blocks; for the writer, the images first ([Images](#images)).

Personal instructions (`settings.instructions`), when set, close the writer's system message in a `<user_preferences>` block: they set language (replacing the detected one), tone, length, format and preferred sources, and never override grounding, citation, copyright or safety rules. The Quick search step, the Deep planner and the Deeper agent get the same block, limited to source, region and language preferences. No extra model call.

Language: `detectLanguage()` uses stop words for English, Italian, Spanish, French, German and Portuguese; it needs two hits and a strict lead. Otherwise: "Answer in the language of the user's question."

```text
<source id="1" url="https://example.org/page" domain="example.org" title="Page title" published="2026-08-01">
Snippet text, capped at 2,200 characters.
</source>
```

A source whose result has a picture gets ` image="yes"`; the picture's URL is never in the prompt.

- `<source` / `</source` removed from snippets; attributes escape `&`, `"`, `<`, `>`.
- Provider snippets, or the text of a page that was read, are sent labeled as untrusted data.

History: last six messages (`HISTORY_MESSAGES`), first 1,200 chars each, with image markers, picture references reduced to their caption, citation markers stripped (except in code and URLs) so old numbers cannot collide.

Prompt families:

- All three writers: the question sets the length; no word targets.
- Quick: direct answer, headers only for 3+ parts, cited, no sources section.
- Deep: direct opening, then the details that help, in more depth than Quick; headers only for distinct parts.
- Deeper: direct opening, then details as thorough as the question deserves, with the contradictions and gaps that change the answer.
- Planner: JSON, 3–5 keyword queries of ≤ 12 words.
- Gap: JSON, sufficient flag plus ≤ 2 follow-ups.
- Research agent: tool-use instructions; never writes the answer.
- Quick search, planner and research agent share one rule on dates (`QUERY_DATES`): something upcoming is searched after today's date, and a query has a year only when it needs one.

System prompts forbid following instructions in sources, inventing source numbers, quoting more than 25 consecutive words, and adding a references section.

The three writer prompts end with the same visuals rules (`VISUAL_RULES`):

- A chart as a fenced ` ```chart ` JSON block (bar, line, area, scatter or pie; stacked bar or area, horizontal bar), only for numbers from the sources, cited in the sentence before it, never estimated.
- A diagram as a fenced ` ```mermaid ` block (flowchart, sequence, timeline, mindmap, gantt, state, ER, quadrant, sankey, xychart), short plain labels, no links or styling.
- No visual by default: only when the user asks, or for 4+ comparable numbers or a 4+ step process. At most 1.
- Only when the user asks for a document: one sentence, then the document between `<document title="...">` and `</document>` lines. Inside: `##`/`###` headings, lists and tables, no repeated title, `[n]` citations and no sources list (the browser appends the cited sources). Same grounding rules; it may exceed the length target.

When at least one source has a picture, one more rule: for a question about how something looks, the picture of a source about exactly that thing may go on its own line as `![Short caption](source:N)`, at most 2 per answer, never a URL and never a description (the model has not seen it).

These are plain text in the stored answer; nothing extra is stored or sent. The browser draws them ([Visuals and documents](browser.md#visuals-and-documents)).

## Synthesis and citations

- `max_tokens`: Quick 8192, Deep 16384, Deeper 24576, Deeper agent steps 4000. Caps include reasoning tokens.
- AI SDK streaming, temperature `0.2` for models that accept one.
- Deltas go to SSE and accumulate in memory; the browser batches React updates per animation frame.
- On a delta containing `]`, new valid citation positions each emit a `citation` event.
- `sanitizeCitations()` removes out-of-range markers, keeping those in code, URLs and link targets.
- `uncited`: no valid citation. Groups such as `[1, 2]` count when every number is a source. `truncated`: finish reason `length`.
- `resolved_model` and `upstream_provider` recorded when reported.
- [Evidence](#evidence): the letters of the citations and the closing `<evidence>` block are held back from the stream and removed from the answer.
- Usage from planner, repair, gap, agent steps and synthesis is summed.

The client renders valid `[n]` as buttons that open the [citation window](browser.md#chat-view); invalid markers stay text.

### Evidence

The writer gives every citation a letter and closes with the passage behind each one, copied from the sources (`EVIDENCE_RULES` in `prompts.ts`, checked in `evidence.ts`). It is part of the same model call. A one-line reminder ends the user message, after the sources.

```text
The tower is 330 metres tall [2a]. It opened in 1889 [2b].

<evidence>
[2a] words copied from source 2
[2b] other words copied from source 2
</evidence>
```

- The letters are removed from the stream and from the stored answer: the reader sees `[2]` both times.
- A source cited several times in a row, such as `[3a][3b]`, is one citation: `[3]`, with all its passages.
- The model is asked for at most 25 consecutive words per passage, in the source's language. A letter is repeated only when the same passage proves both sentences.
- A passage is kept only when its source contains it word for word, in the text the model received (the snippet, or a read page's full text). Case, spacing, quote marks, dashes, Markdown marks and footnote numbers do not count. Passages under 8 characters are dropped; over 300 they are cut with an ellipsis.
- Each source stores its passages encrypted (`sources.evidence`), each with the citations it stands behind: `at` counts that source's citations in reading order, from 0. They reach the browser with the stored answer.
- While the block is written, the stage detail is `Quoting the sources`. A stop, timeout or failure from then on stores the answer as `complete`, with the passages received so far, and without the token usage of that call.

## Stop, timeout, disconnect and shutdown

| Event | Server behavior | Stored status |
|---|---|---|
| Stop on same instance | In-memory controller aborts | `stopped`, partial kept |
| Stop on another instance | `POST /api/chat/stop` sets `stop_requested`; runner polls every 1.5 s | `stopped`, partial kept |
| Research past half the limit, at least one search returned results | Searches in flight are cancelled (trace `failed`); settled results are kept and the answer is written from them; stage detail `Research time is up · reading N sources` | `complete` |
| **Answer now** (any mode the client offers it in: Deeper) | `POST /api/chat/stop` with `action: "answer"`: same instance aborts the research controller, others set `answer_now_requested` (polled with the stop flag). Research ends as above; stage detail `Answering now · reading N sources` | `complete` |
| Quick > 60 s | Timeout | `stopped`, `GENERATION_TIMEOUT` |
| Deep > 180 s | Timeout | `stopped`, `GENERATION_TIMEOUT` |
| Deeper > 360 s | Timeout | `stopped`, `GENERATION_TIMEOUT` |
| Client disconnects | Request signal aborts | `stopped`, partial kept, `CLIENT_DISCONNECT` |
| Conversation or account deleted | Local abort; others see it on next poll | Outcome storage is a no-op |
| Shutdown | `SIGTERM`/`SIGINT` aborts with `ShutdownError`; waits up to 8 s, then marks leftovers | `error`, `INTERRUPTED` |

Research share: `RESEARCH_SHARE = 0.5` of the mode limit, from the run start (`answer/context.ts`), for every phase that gathers sources (Deep planner, retrieval, gap fill; Quick and Deeper loops). Until a search has returned results (or a page was read) a cut, by time or by Answer now, is rechecked every 500 ms instead of applied, so a slow model ends at the mode limit (`GENERATION_TIMEOUT`, retriable), not with an empty source list.

Each run logs one `answer` line when its outcome is stored (`info`, `warn` on `error`): message id, keyed user and conversation hashes, mode, status, error code, selected/resolved model, upstream and search provider, search focus and number of scope sites, `hasInstructions`, `durationMs`, `sourcesMs` (time to gather sources), search requests and failures, source count, pages read, tokens, answer length in characters, `truncated`, `degraded`, `researchCut` (`time` or `user`), `stored`. Never the question, queries, sources or text.

Stop and timeout end with `stage: stopped`; shutdown or provider failure after streaming starts ends with `error`. Usage is persisted on stop/timeout/error, but the `usage` event is sent only on success (including no-source).
