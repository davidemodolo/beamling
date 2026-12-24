# API design

The API serves Beamling's own browser app; a public API is on the [roadmap](roadmap.md). Endpoints, bodies and limits are in the [HTTP API](../reference/api.md), events in the [Streaming protocol](../reference/streaming.md), codes in the [Error model](../reference/errors.md).

## Conventions

- JSON over HTTPS, except the answer stream (SSE).
- Session cookie only: no bearer tokens, except on the operator's internal endpoints.
- One error envelope with a stable code, a readable message and, when relevant, the provider.
- Authenticated responses are private and never cached.
- Keys go in and never come out: the API returns the last four characters at most.
- A resource that belongs to someone else looks the same as one that does not exist.

## Stream contract

- Errors before the stream starts are plain JSON. After that they are an `error` event, and the answer is stored with status `error`.
- Stages only move forward: `queued`, `searching`, `reading`, `writing`. An abnormal end is `stopped`, `no-sources` or `error`; success is the `done` event.
- `sources` is sent once, before `writing`, with final numbers that never change.
- `usage` carries the cost the provider reported, or an estimate from list prices.
- Clients ignore events they do not know.
- When the client disconnects, model and search requests are aborted; nothing continues in the background.

## Warnings

These complete the answer and are shown with it, not as errors:

| Warning | Meaning |
|---|---|
| No sources | Nothing reliable was found: a fixed answer, no model call |
| Partial search | Some searches failed, the others were used |
| Degraded plan | The Deep planner failed twice; the question itself was searched |
| Uncited | The answer has no valid citation |
| Truncated | The model reached its output limit |
| Timeout | The time limit was reached; the partial text is kept |
