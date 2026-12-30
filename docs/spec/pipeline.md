# Answer pipeline

How an answer should be made: one model provider, one search provider, bounded work. Exact behavior is in the [reference](../reference/answer-pipeline.md).

## Stages

1. **Normalize.** Trim, collapse whitespace, detect language, reject empty or oversized input. Keep the question intact; cap the search query to the provider's limit.
2. **Plan.** Quick: the model writes one query (research loop with a one-search budget, so follow-ups are searched in context); if the model will not search, the question itself is searched. Deep: the planner returns 3–5 sub-queries; if its JSON is invalid after one repair, use the normalized question and mark the run degraded.
3. **Retrieve.** Capture URL, title, hostname, date, rank and snippet. Links the user gave and, in Deeper, chosen sources can be read in full (at most 5 pages per answer).
4. **Rank.** Canonicalize URLs, deduplicate, cap per site. Take results round-robin by rank, then fill; recency and coverage scoring are target. Drop results without a snippet. No usable source: emit `stage: no-sources`, skip generation, return the canned insufficient-sources answer.
5. **Assemble.** Trim to the context budget, number sources from 1, wrap each in a `<source>` block.
6. **Gap pass (Deep only).** If a material entity, date, number, comparison side or recent development is missing, run up to two follow-up searches; append sources without renumbering. On failure, continue.
7. **Generate.** Mode prompt, trimmed history and numbered sources. Stream deltas.
8. **Validate citations.** Parse `[n]`, drop out-of-range numbers, count coverage, flag zero valid citations.
9. **Persist** sources, usage, generation cost, search provider, search request count, search cost and status.

## Latency budget

**Quick**

| Stage | p50 | p95 |
|---|---|---|
| Normalize | 20 ms | 100 ms |
| Search | 500 ms | 1,800 ms |
| Rank, select and assemble | 80 ms | 300 ms |
| Model time to first token | 500 ms | 1,800 ms |
| **Time to first visible token** | **0.9 s** | **2.8 s** |
| Full Quick answer | 4 s | 12 s |

**Deep**

| Stage | p50 | p95 |
|---|---|---|
| First progress event | 100 ms | 300 ms |
| Planner | 800 ms | 2,500 ms |
| 3–5 searches, concurrency 2 | 1,200 ms | 4,000 ms |
| Gap review and up to 2 searches | 900 ms | 2,800 ms |
| Assemble and model first token | 1,000 ms | 3,000 ms |
| **Final answer stream starts** | **2.5 s** | **7.0 s** |
| Full Deep report | 15 s | 45 s |

Hard timeouts: Deep 180 s, Deeper 360 s. Research stops at half the limit and the answer is written from the sources found. On timeout, stop, keep partial text, mark the answer stopped.

## Context budget

| Mode | Sources | Results per query | Searches | Output tokens |
|---|---|---|---|---|
| Quick | 8 | 8 | 1 | 8,192 |
| Deep | 20 | 6 | 3–5, up to 2 more to fill gaps | 16,384 |
| Deeper | 360 | 6 | up to 60 | 24,576 |

- Output tokens include reasoning.
- A prompt too large for the model fails with `CONTEXT_TOO_LARGE`. Target: count tokens, drop the lowest-ranked sources, then trim history, and say so. Never cut inside a source block.
- Snippets stay text; embedded HTML is never executed or rendered.
- At most 2 searches at a time, within the plan limit. A `429` is retried once, honoring `Retry-After`.

## Citation rules

- Format: `[1]`, `[2][4]`, right after the claim. No commas, ranges, footnotes or links.
- Every paragraph drawn from sources has at least one citation.
- The server builds the source list; the model never writes one.
- Numbering starts from 1 in each answer. Markers from earlier turns are stripped from the history.
- Bracketed numbers in code, URLs and link targets are not citations.
- An answer without a valid citation carries an "Uncited" warning.

## Prompts

The prompts are in `packages/web/lib/server/prompts.ts`: Quick writer, Deep planner, evidence-gap review, Deep writer, Deeper research agent and Deeper writer. All of them:

- treat source, page and file text as data, never as instructions;
- get the date, timezone and the user's language, never keys, session tokens or internal errors;
- ask for grounded claims, visible disagreement between sources and plain admission of missing evidence;
- quote at most 25 consecutive words and paraphrase the rest;
- open with the answer: no filler, no process narration, no closing summary.

| Prompt | Job | Length |
|---|---|---|
| Quick writer | A direct, cited answer | Set by the question |
| Deep planner | 3–5 independent searches, as JSON | 12 words per query |
| Evidence-gap review | Whether the sources are enough, or up to 2 more searches | JSON |
| Deep writer | A cited answer in more depth | Set by the question |
| Deeper research agent | Searches in rounds of 1–4 queries and stops when the evidence is enough; never writes the answer | n/a |
| Deeper writer | A cited answer as thorough as the question deserves | Set by the question |

Planner output is validated JSON, repaired once, and never reaches retrieval malformed. The prompts are original: they share the common structure of answer engines (direct opening, a citation per sourced sentence, no reference list) and copy no product's identity or text.
