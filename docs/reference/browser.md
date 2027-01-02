# Browser application

## Routes and pages

| Route | Current behavior |
|---|---|
| `/` | Signed out: the [public site](#public-site) home. Signed in: the app (new question). Signing out is the only way back to the home. `/` and `/chat/:id` share `app/(app)/layout.tsx`, which checks terms and mounts the shell |
| `/features`, `/how-it-works`, `/faq` | Public site pages, also open when signed in |
| `/login` | Google-only sign-in; returns to the requested page (default `/`). Start failures redirect back with `auth_unavailable` or `login_rate_limited` instead of JSON. Says terms are accepted after sign-in and Beamling is 18+. During a scheduled shutdown it shows the closing date and that new accounts are closed; after it, that Beamling has shut down, with no sign-in button. `service_closing` and `service_closed` have their own copy |
| `/welcome` | Terms acceptance ([Terms acceptance](accounts.md#terms-acceptance)), not indexed. Signed out → `/login`; already current → `next`. Badge "Before you start" (new) or "Updated terms" (version change), three points (AI answers can be wrong, user owns provider keys and costs, data encrypted and exportable), checkboxes "I am at least 18 years old." and "I accept the Terms and have read the Privacy notice", Accept and Sign out, and how to leave: a new account signs out and is deleted after seven days; an existing one downloads its data and writes to the contact address |
| `/onboarding` | Two steps (model key, search key) after picking a path. Optional: every step has "Skip for now". Redirects to `/` once setup is complete |
| `/chat/:id` | A conversation; signed-out visitors go to `/login`. The app loads workspace state, conversation list and threads (newest 60 messages, then earlier pages). During a scheduled shutdown a banner shows the closing date and a "Download my data" button (Settings → Account) |
| `/search` | Address-bar entry point, not indexed ([Address-bar search](#address-bar-search)) |
| `/limits` | Signed in only, not indexed, rendered per request. Storage, chats and hourly/daily question meters and the rules (including images per question and their browser retention). **Free up space** under Storage lists every chat with size, last use and questions, sorted by size and age (size × (1 + idle days / 30), pinned last) or by size; checked chats are deleted with one confirmation, then the page reloads its figures. Linked from the sidebar and from `STORAGE_FULL`/`CONVERSATION_FULL` answer errors. While usage is measured the page shows at once with its real layout and text, the meter values and bars pending |
| `/privacy` | A short version, then (`#notice`) the GDPR Art. 13/14 notice: controller, data and legal bases, retention (below), providers on the user's accounts (some in China), transfers (hosting in Belgium, database in Frankfurt), Art. 15–21 rights, Garante complaints |
| `/terms` | Alpha terms: 18+, user owns keys, costs and provider choice, storage limits, acceptable use, MIT source except voice input under GPL-3.0-or-later (name and logo not licensed), liability limits, 24-month inactive deletion, closure with 14 days' notice, DSA contact, `LEGAL_GOVERNING_LAW` with consumer forum |
| `/cookies` | Essential cookies only (session: 30 days idle, 90 days max), other browser storage (attachments, a question waiting for sign-in, the offline page, voice input files and language); no analytics or ad cookies |
| `/subprocessors` | "Data processors": DPA processors (Google Cloud, Neon, optional PostHog Cloud, email via `LEGAL_MAIL_PROVIDER`) and user-chosen providers (Google sign-in, OpenRouter, Anthropic, OpenAI, Google Gemini, Mistral, DeepSeek, Brave, Tavily, Exa) |
| `/security` | Security controls, sessions, audit events, disclosure policy with safe harbor |
| `/contact` | General questions (`LEGAL_INFO_EMAIL` and the author's LinkedIn), operator details, privacy/security/abuse contact, DSA contact point and illegal-content reports |
| `/licenses` | MIT statement with source link, voice input under GPL-3.0-or-later, then the third-party inventory from `packages/web/lib/generated/licenses.json` |
| `/.well-known/security.txt` | RFC 9116 contact ([Endpoints](api.md#endpoints)) |
| `/api/health` | Cached readiness: database, schema, KMS |
| `/api/live` | DB-free liveness probe |
| `/robots.txt` | Allows `/`; disallows `/chat/`, `/limits`, `/onboarding`, `/api/` |

Privacy-page retention: conversations 60 days after the last question, max 100 per account (least recently used unpinned go first), 20 MB per account; inactive accounts 24 months; unaccepted accounts 7 days; sessions 30 days idle / 90 max; rate-limit counters one day; logs, with their IP hashes, `LEGAL_LOG_RETENTION_DAYS`; backups `LEGAL_BACKUP_RETENTION_DAYS`; analytics until opt-out; everything on a closing date.

- The metadata base comes from `APP_URL`.
- Legal pages read operator details from `legalDetails()` and dates from `LEGAL_LAST_UPDATED`. The source URL is `SOURCE_URL` in `lib/legal.ts`.

## Client state

`StoreProvider` (`lib/store/`) exposes the workspace through two contexts, so components re-render only for what they read:

- `useAccount()` (`account.tsx`): user, settings, credentials, load status and their actions, sign-out, account deletion. Settings, onboarding and the shell use only this, so streamed text does not re-render them.
- `useConversations()` (`conversations.tsx`): summaries, count, threads, pagination, message updates.
- `threads.ts`: pure thread-merge helpers.

Behavior:

- Loads `/api/state` on mount; 401 → `/login`. Any `TERMS_REQUIRED` response → `/welcome?next=<current path>`.
- Loads threads lazily when a conversation route mounts.
- A question the server refused stays in its chat, with its title, while the tab is open, also after visiting another page; a reload drops it.
- Merges a refreshed newest page with loaded earlier pages, dropping provisional copies and keeping local failures.
- Request sequence numbers stop a slow older response overwriting a newer one; conversations created or deleted mid-refresh are tracked.
- The sidebar shows a skeleton until the first load, and an inline retry if a later refresh fails.
- Topbar and Account panel share one avatar component. Google pictures render only from a validated `https://*.googleusercontent.com` URL.
- Streaming deltas are batched per animation frame.

`AnswerStreamsProvider` owns live answers:

- One live answer per conversation; it survives client-side navigation between conversations.
- Several conversations can answer at once, up to `MAX_CONCURRENT_CHATS_PER_USER`.
- A block on the sidebar chat shows an answer in progress (moving), ready (still) or that did not finish (red). The last two appear only when the answer ended while another view was open, and go away when the chat is opened. On small screens the menu button carries a dot too. The state lives in the tab and is not stored.
- Nothing continues in the background: closing or reloading the tab aborts the connection, and the server stores the answer as stopped. The answer then says **Connection lost**, with **Ask again**; a change of network can cause it too.
- `visibleMessages()` hides stored streaming rows while a live answer replaces them.
- A stored `streaming` row from another tab or load is followed by polling the thread every 4 seconds.
- If the connection fails before a message id arrives, the UI reloads the thread. If nothing was stored, it keeps a local failed pair that can be retried without duplicating the question.
- If a retry fails before `meta`, the stored answer gets the error; no duplicate card. A refused **Regenerate** or **Edit** leaves the stored exchange as it is and shows the reason as a toast.
- While an edit streams, the edited text stands in for the stored question.

## Setup and onboarding

Setup is complete with a model key (OpenRouter, Anthropic, OpenAI, Google Gemini, Mistral or DeepSeek) and a search key (Brave, Tavily, Exa or DeepSeek) not marked `invalid`. One DeepSeek key counts for both (`setupState` in `lib/provider-catalog.ts`).

- Setup is optional. A new account sees `/onboarding` once, after accepting the terms, and can skip it (a waiting question then goes to `/search`). Without keys the empty chat shows "Asking needs your own keys." with **Finish setup**; sending a question opens Settings on the tab of the missing key and keeps the question in the composer. Later changes happen in Settings → Models and Search.
- Opening `/`, saving a key and deleting one run `alignDefaults`: a default model or search provider without a key moves to the first keyed option. `POST /api/credentials` and `DELETE /api/credentials/{id}` return the resulting `settings`.
- Two paths: **Quick setup** ("An OpenRouter free model and Brave Search.") uses `DEFAULT_LLM_MODEL` and Brave, and notes that limits and data use follow OpenRouter's terms. **Use my own providers** offers the suggested models of every model provider, and every search provider.
- Step 1 saves the model key and model; step 2 saves the search key, writes the defaults and routes to `/`. If one provider serves both, step 1 finishes setup.
- An account with a model key starts at step 2. A saved key shows "Key saved." with placeholder "Saved · paste a new key to replace it"; leave it empty to keep it.
- Brave's plan (default `Free · 1 request/second`), expiry and budget sit under "Plan, expiry and budget", all user-declared. Brave and Exa show "Validate the key now".
- "Get a key" opens the provider dashboard in a new tab. Key inputs are masked with a show/hide toggle. A rejected key keeps the step open.
- The header has **Sign out**. Account deletion is in Settings, reachable without keys because setup can be skipped.

## Chat view

`components/chat-view.tsx` composes `components/chat/`: `ChatTopbar`, `useSourcesPanel` (selected source, panel or sheet), `useThreadScroll` (follows new text until the user scrolls up) and `useFollowStoredAnswer` (polls an answer written elsewhere).

- **Header**: title, mode, model, search provider, **Export chat** menu, avatar. Sources are opened from each answer, not from the header.
- **Sidebar**: title search over loaded pages, Pinned section, Today/Yesterday/Previous (UTC), each label followed by a line, pin/unpin, delete confirmation, **Select chats** (checkboxes, select all, one confirmed delete for the selected chats on screen; a search hides and excludes the others), "Show older conversations", answer dots ([Client state](#client-state)), Limits, GitHub (source repository, new tab), version. Settings, with sign-out, opens from the avatar in the top bar. Retention note: "Idle chats are deleted after 60 days." From 90 conversations it adds "N of 100 chats. New chats replace the oldest unpinned ones." as a highlighted status.
- **Thread**: user bubbles, answer cards, working card, earlier-messages button, empty, not-found and load-error states. The latest question has a pencil: it edits the text inline (Enter or Send, Escape or Cancel) and replaces the answer. Only the latest, so a chat never branches.
- **Composer**: attach button (paperclip), paste or drop for up to 4 images ([Images](#images)) and 3 files ([Files](#files)), textarea growing to 190 px, microphone ([Voice input](#voice-input)), text typed before the page is interactive kept, Enter sends, Shift+Enter adds a newline, Quick/Deep/Deeper control, and **Options** (sliders icon), one panel above the composer with everything else: **Model** (grouped by provider; a change is saved as the default model), **Search provider** (this question only), both styled listboxes (arrow keys, Enter, Escape) with unkeyed options marked "no key", and the search filters, this question only: two radio chip groups, **Sources** (Web, Academic, Discussions, and News with Tavily or Exa only) and **Time** (Any time, Past day, week, month, year), the "Only these sites" field (up to 5 domains, applied with Enter or **Apply**) and **Reset filters**. With a filter set the button shows a short summary of it (the sites, else the time window, else the focus) in the accent colour; chips apply at once, Escape or a click outside closes it. Stop while busy. Hint: "Answers are AI-generated. Check the sources." If a key turns out to be missing on the server, `CREDENTIAL_MISSING` shows the "Key needed" card.
- **Answer card**: streamed markdown, citation buttons, **Searches** and **Model reasoning** panels (collapsed, also live; blocks rise in turn on **Model reasoning** until the answer's text begins, then stay still), an "Uncited" badge when no valid citation survives, stopped/error/truncated/degraded/partial-search notices, retry on the latest failed or stopped answer (also when storage is full, next to **See limits**; not when the chat is full), and **Regenerate** on the latest complete one (it replaces the answer, with the mode and search provider picked in the composer). Next to it, **Retry with another model** opens the model list: the chosen model writes the replacement, and the default model stays as it was. The no-sources answer is its fixed text; with a search scope chosen, the latest one offers **Search the whole web**. Footer: an **Answer details** button ("i") that opens the model (with the actual model and host), the search provider, the focus when it is not Web, the total cost and its split (generation as reported by OpenRouter, otherwise estimated from token prices; search from list price), tokens, time taken, and the date and time in the reader's time zone (printed under the answer); buttons: **N sources** (shows or hides this answer's sources, `aria-expanded`; absent with no sources), regenerate, retry with another model, copy, download.
- **Export**: the answer's download button saves a Markdown file built in the browser: the question as title, a line with date, model, search provider and focus, the answer with `[n]` kept (pictures become links) and the numbered sources. The topbar's **Export chat** menu offers **Download as Markdown** (every answered question of the chat, oldest first; earlier pages are fetched for the file and not added to the thread) and **Print or save as PDF** (`window.print()`). The print stylesheet (`app/styles/print.css`) hides the sidebar, topbar, composer, panels and buttons, and shows each answer's sources as a numbered list. Nothing is sent or stored for an export.
- **Source panel**: right pane on desktop, from the top bar to the window's bottom, beside the thread and the composer (which stay centred on each other); its cards keep one width while it opens and closes; a focus-trapped bottom sheet on mobile; count, provider badge (from the stored answer), title, domain, date, link, and the [passages the answer quotes](answer-pipeline.md#evidence) or, without any, the snippet. A new answer opens it on desktop; its close button hides it, and an answer's **N sources** button shows that answer's sources again (or hides them when they are already shown).
- **Working card**: mascot, stage label, detail string, skeleton or streaming body, **N sources** once sources arrive (shows or hides the live sources), Stop. In Deeper, once a search has returned results (or a page was read), **Answer now** ends research and writes the answer from the sources found so far; it shows `Answering…` until research ends, and comes back if the request is refused or fails.
- **Stop**: the client asks the server to stop, waits for confirmation and keeps the partial answer.
- **Searches**: the collapsed trace lists each search with its result count and each page read (`read` or `couldn't read`); its title becomes "Searches and pages" when pages were read.

The AI-generated disclosure appears in the composer hint, the welcome step and the terms.

Markdown is parsed by `lib/markdown.ts` into a tree that `components/markdown.tsx` renders as React elements:

- Headings `#`–`######` (also `===` titles), paragraphs with hard breaks, nested lists (kept across blank lines, with start numbers and `[ ]`/`[x]` tasks), blockquotes, horizontal rules, fenced code with backticks or tildes ([Visuals and documents](#visuals-and-documents)).
- GitHub tables with alignment, inline formatting and horizontal scroll.
- Inline code, bold, italics, strikethrough, escapes, links. No raw HTML.
- Links must be `http:`/`https:` **and** match a retrieved source URL exactly; others render as plain text. This blocks model-authored phishing links.
- `[n]`, `[n, m]` and `[^n]` are citation buttons only when every `n` is within the source count; otherwise the text stays as written.
- Citation clicks use event delegation on `data-citation`.
- **Citation window** (`components/citation-popover.tsx`): a citation with [verified passages](answer-pipeline.md#evidence) opens a small window beside it, above when there is more room there, with those passages and a link to the page. A citation without any (also while the answer is being written, since passages come at its end) opens the sources on its card instead: the panel on desktop, the sheet on mobile. A source cited in two sentences shows the passages of each one; its card in the panel lists them all. The site's wave of blocks uncovers it from the citation in about half a second, not with reduced motion. The same citation, a click elsewhere, Escape or a resize closes it. The source's card is marked in the panel; opening the window leaves a hidden panel hidden.

## Visuals and documents

Fenced blocks and document markers in an answer (`components/markdown.tsx`, `components/visuals/`, `lib/visuals.ts`):

- **Code**: the language after the fence is shown with a **Copy** button. Highlighting uses highlight.js grammars through lowlight for 21 common languages, loaded on first use, and only once the block is closed; without a known language the code stays plain. Tokens become React spans, never HTML.
- **Charts** (` ```chart `): JSON validated with Zod (`bar`, `line`, `area`, `scatter` or `pie`; `stacked` for bar and area, `horizontal` for bar; up to 200 rows and 6 series, numbers only; pie and stacks non-negative, pie with one series, scatter with a numeric x), drawn as SVG at the real width, with native tooltips and a **Data** table.
- **Diagrams** (` ```mermaid `): Mermaid, loaded on first use, at its `stricter` security level (no external links or images) with SVG labels; the SVG is sanitized again with DOMPurify (no links, images, `foreignObject` or scripts). Natural size, scrolled sideways when wide, with a **Source** toggle.
- Limits: 20,000 characters per visual, 4 per answer. Over a limit, invalid or failed (also if drawing throws), the block is collapsed behind **Rendering error**, with its source inside. While the answer streams, an unclosed visual shows "Drawing…".
- **Documents** (`<document title="...">` to `</document>` on their own lines): a card in the answer. The panel is a separate page to the right of the chat, opened by itself while a document is being written (desktop) or from the card; on phones it is a sheet. The page shows the title once (a first `#` heading that repeats it is dropped), the text with citations linking straight to their source in a new tab, and the cited sources at the end. **Markdown** shows the file that **Copy** and **Download .md** produce (built in the browser): title, text and a sources list, with reference definitions so each `[n]` stays a link in any Markdown viewer. One side panel at a time: the sources panel hides the document. Reasoning and the panel itself render the tags as text.

- **Pictures** (`![Caption](source:N)`): the picture of source N, loaded from `/api/sources/{id}/image`, never from its host. At most 2 per answer; past the cap, for a source without a picture, or for any other image syntax, only the caption is shown. While the answer streams a fixed-size "Loading picture…" box stands in, since the route serves stored sources only. Under it: the caption and the source's citation. A click opens it larger with **Open source page**. If it fails to load it is hidden. Copy and **Download .md** turn it into a link to the source. Reasoning shows only captions.

Dialogs render into `document.body`, so the sidebar's backdrop filter and the drawer's animation cannot clip them.

## Address-bar search

`/search#q=<question>&mode=<quick|deep|deeper>` asks a question from the browser's address bar.

- The question is in the URL **fragment**, which browsers do not send to servers: it reaches no request log, and Beamling receives it only as a normal encrypted chat request.
- The page reads the fragment on the device and removes it from the address (`lib/search-request.ts`).
- It is sent without a click only when the navigation's `Sec-Fetch-Site` is `none` (typed, bookmark, browser search engine) or `same-origin`. A link from another site only fills the composer, so a link cannot spend the user's keys.
- Signed out: the question is kept in the tab's `sessionStorage`, the visitor signs in and returns to `/search`, and the composer is filled (not sent).
- Browser setup: add a search engine with the URL `https://<host>/search#q=%s` (Settings → Search copies it). `/opensearch.xml` describes the same template and is linked from every page.

## Files

- `.md` and `.txt` files (at most 100 KB each) are read on the device as UTF-8; empty files and files that are not valid text are refused.
- They share the image store and its rules: IndexedDB `beamling-images`, 7 days, re-sent with follow-ups whose history window includes their question (at most 3, newest first), deleted with the conversation, on sign-out and on account deletion.
- The composer and the question show the file name as a chip; once the content is gone from this browser the chip is dimmed ("No longer available").
- They work with any model, including one that cannot read images.
- A file that cannot be sent keeps its chip, in red. Hovering, focusing or tapping it shows why, and the question waits until it is removed.

### PDFs

A PDF is turned into Markdown on the device (`lib/pdf.ts`, `lib/pdf-markdown.ts`) with PDF.js, loaded with the first PDF. The PDF itself is never sent or kept.

| Limit | Value |
|---|---|
| Size | 30 MB |
| Text | 60,000 characters over all the question's files, roughly 20 to 30 pages |

- A longer PDF is refused, never cut: the message says about how many pages fit.
- Also refused: scans (no text), password-protected and damaged PDFs.
- Headings come from text size, paragraphs and lists from positions; hyphenated words are joined, repeated headers and page numbers dropped. Wide gaps become ` | `, so tables stay readable but can lose cells, and formulas lose their layout.
- A page without text is named in the Markdown, so the model knows something is missing.

## Voice input

The microphone turns speech into text on the device, with [tinyasr](https://github.com/dkaraush/tinyasr) in WebAssembly. The audio is never sent or stored; the text lands in the composer and is sent only by the user. Its license is GPL-3.0-or-later ([License inventory](operations.md#license-inventory)).

| Part | Role |
|---|---|
| `public/voice/worker.js` | Recognition, language choice; holds the audio in memory until the recording ends |
| `public/voice/mic.js` | Audio worklet: microphone to 16 kHz mono |
| `public/voice/tinyasr-<commit>/` | WebAssembly and models, written by `pnpm voice:fetch`, not in Git |
| `lib/voice.ts`, `lib/hooks/use-voice.ts` | Worker messages, microphone, preference; composer state |
| `components/voice-panel.tsx` | First-use notice, download, language control |

- First use: a notice with the size (39 MB), then the download. Nothing loads before that. The browser caches the files; the worker stays loaded until the tab closes.
- The panel above the question slides open and closed (`components/ui/reveal.tsx`).
- The microphone starts and stops a recording. Holding Space in the question for 0.4 seconds does the same until the key is released (`lib/hooks/use-hold-to-talk.ts`); a shorter press types a space. Touch devices only have the microphone.
- In **Auto** the panel says it is detecting the language until it knows it.
- Text appears while speaking and earlier words can still change, so the question is read-only and cannot be sent until the recording ends. It goes where the caret is, in place of any selection, and the caret stays after it: typing, editing and speaking can alternate in one question.
- Languages: Italian and English, one per recording; the Italian model also writes English words. **Auto** compares only these two, from 1.5 seconds of speech, and writes the recording again when it changes its mind. **Italian** and **English** fix the language.
- `localStorage` `beamling.voice` keeps the mode and the last language, where the next automatic recording starts. Without it, the browser's language decides.
- A device more than 4 seconds behind stops showing live text and transcribes the whole recording at the end.
- A recording ends after 5 minutes, or when the user leaves the chat (its last words are then dropped).
- Browsers without audio worklets, WebAssembly or `DecompressionStream` do not show the microphone.

## Look

- The app is dark, the public site is light green; print is light. Gabarito for text and JetBrains Mono for code and numbers, both self-hosted by `next/font`. Tokens are in `app/globals.css`; the dark set applies to every page without the site's frame (`.site`).
- There is no theme switch.

## Mascot

An upside-down light bulb, drawn as flat SVG by `packages/mascot`. It reacts briefly and blocks nothing; with reduced motion it only changes expression.

- **Working**: the pose follows the stage (thinking, searching, reading, writing) and its coil lights up for a moment when a new search starts or a citation arrives.
- **Answer finished**: for about 2.5 seconds the answer's citation buttons and the source cards glow once, and the answer's mark looks at them.
- **New question**: while a question is being typed, the empty-state mascot looks towards the composer.
- Its eyes stay on the mouse, in every size and state. Under 40 px wide it is otherwise a still mark.

## Images

- The browser decodes the image, scales it to at most 1,568 px on the long side and re-encodes it as WebP (JPEG where WebP encoding is missing), at most 1.5 MB. Re-encoding drops metadata such as location.
- Each image is kept in IndexedDB (`beamling-images`) with its conversation for 7 days (`IMAGE_RETENTION_DAYS`), and sent with follow-ups whose history window includes its question (at most 4, newest first; questions that never reached the server are skipped, as on the server). Expired images are never sent, and are deleted at the next app load.
- The image limit and retention are listed in the `/limits` rules, and in the privacy notice.
- Questions show thumbnails from this browser; once expired, or in another browser, an image placeholder ("No longer available").
- Local images are also deleted with their conversation once the server confirms the delete (including when the cap removes it), on sign-out and on account deletion.
- With a model without `vision` ([Model list](providers.md#model-list)), attached images show "<model> cannot read images. Change model" and block sending. A model named by hand that is not in the list is assumed not to read images.

## Settings and account

Settings is a modal with four keyboard-navigable tabs. Its size is the same on every view: the content scrolls between the tabs and the foot. Changing tab, opening a provider and going back play the site's wave inside the modal (`components/ui/panel-wave.ts`), about half a second and none with reduced motion.

| Tab | Behavior |
|---|---|
| General | Default mode and the **Personal instructions** card (textarea, 1,000 characters with a counter, Save and Clear; `PATCH /api/settings { instructions }`) |
| Models | The model in use and a grid of model providers with logo and state ("In use", "Key saved", "Key rejected", "No key"; **Beta** until tried with a real key). Opening one shows its notice, its key (the form to add one slides open) and, once saved (a rejected key counts as none), its models as radio buttons that set the default. The suggested ones show first; the field searches all of them by name or id, or takes an exact name; results scroll in their own box. List prices and "text only" sit beside each. OpenRouter adds **Where models run** (Europe, chosen or excluded hosts). Keys of removed providers are listed as unsupported, delete only |
| Search | One card per search provider with its logo; the card's radio button sets the default search provider and is disabled without a key. Brave, Tavily and Exa carry their key; DeepSeek uses the key from Models |
| Account | Google name/email with sign out and sign out everywhere under them; conversation and key counts, session lifetime (30 days idle, 90 days max); "Your data" with **Download my data** (`GET /api/account/export`) and **Exclude me from product analytics** (`PATCH /api/settings { analyticsOptOut }`); delete account by typing `DELETE`; links to terms and privacy |

Each key block shows "No key yet" with a link to get one and **Add key**, or the masked last four, status, plan, declared expiry/budget, estimated spend and warnings with **Replace**, **Validate**, **Delete** and, for Brave, **Limits**. Brave and Exa keys can be saved without validation. Credential errors on an answer open Models, or Search for search-plan errors.

Deleting the account hard-deletes server data and the wrapped workspace key, clears the store and cookie, and routes to `/`.

## Public site

`components/site/`. Rendered per request, so the CSP nonce is injected and the button follows the session ("Get started" → `/login`, or "Open Beamling").

- `SiteShell` frames every public page: a "Star us on GitHub" bar with a smaller LinkedIn link (its logo alone on phones), the nav (Features, How it works, Privacy, FAQ), the page, and a dark footer with the legal and service pages not in the nav, the source and the author.
- **Home** (`hero.tsx`, `field.ts`): the hero and the footer, nothing else. Each block of the canvas is a page on the web. Three scripted examples (`demos.ts`) play when chosen: the bulb jumps to three raised blocks (the sources), then back, and the answer grows with numbered citations, tied to its three sources by dotted lines. Pointing at (or tapping) a source lights its number, and the other way round. On phones the sources stand below the answer, and the bulb searches right under it, in view, before it jumps down to them. The question box wraps: it keeps room for the longest example and grows with the visitor's own question. No live provider call. Every claim in `demos.ts` must be on the page its number points to.
- A question typed on the home is never sent: "Sign in to ask" carries it to `/search` in the URL fragment, and it waits in the composer ([Address-bar search](#address-bar-search)).
- **Page change** (`wave.tsx`, drawn by `sweep.ts`): one wave of blocks crosses the screen and uncovers the next page. Not with Back or Forward, nor with reduced motion.
- On the inner pages every point is fully visible and its picture moves from the start. The search filters picture (`filter-row.tsx`) redraws its pages while they rise and sink. It offers papers, discussions and chosen sites; News is left out because it changes nothing with Brave or DeepSeek.
- `Sea` (`sea.tsx`) is the still version of the field: page headers, sign-in, terms, setup, 404 and the empty chat. Screens where answers are read stay plain.

## Installable app

Beamling can be installed to a phone or desktop home screen and opens without browser chrome.

- `app/manifest.ts` serves `/manifest.webmanifest`: standalone display, start URL `/`, dark theme and background, 192 and 512 px icons plus a maskable 512 px icon.
- iOS uses `apple-touch-icon.png` and the `apple-mobile-web-app-*` tags from the root layout metadata.
- `components/service-worker.tsx` registers `public/sw.js` in production builds. Offline, a page load shows `public/offline.html`; nothing else works offline.

## Accessibility and responsive behavior

- Mobile sidebar and source panel are focus-trapped dialogs.
- Settings uses tab roles, arrow-key navigation and `aria-selected`.
- A polite live region announces stages, not tokens.
- The mascot is hidden from assistive tech; stage text carries the state.
- Global focus-visible outlines; reduced motion respected in the mascot, the demo and the page change.
- Touch targets and 360 px layout via responsive CSS.
- E2E runs axe-core on `/` (signed out and signed in), `/limits`, `/onboarding`, `/welcome`, `/login`, `/features`, `/how-it-works`, `/faq`, `/privacy`, `/terms`, `/licenses`, `/cookies`, `/subprocessors`, `/security` and `/contact`, failing on serious or critical violations.
