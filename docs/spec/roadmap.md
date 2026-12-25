# Roadmap and risks

## Milestones

| Milestone | Goal | Remaining |
|---|---|---|
| **Private alpha** (current) | Invited users run real questions in every mode without a key leak | The 100-question evaluation, a run with real keys on the beta providers |
| **Public launch** | Anyone can sign in, service levels hold for a week | Legal review, key-safety page (FR-76), error tracking and alerts, opening sign-ups |
| **Support** (optional) | Voluntary donations | `/support`, `/supporters`, footer link |
| **v1** | Research that outlives the chat | Scanned and long PDFs, share links, public API |

## Open questions

1. Which legal entity accepts provider terms and donations, and in which jurisdictions is the trademark filed?
2. Which defensive domains are worth holding?
3. Who are the first 10–25 invited users?
4. PostHog EU: processing agreement, retention and legal basis.
5. Monetization: subscription, credits or resale?
6. Performance: no load test has been run. Queries per chat start, pool size against active streams, large exports and decryption per page need budgets before public launch.

## Risks

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Provider API breaking changes | Medium | High | One adapter per provider, shared model layer, contract tests |
| Credential leak | Low | Critical | Envelope encryption, redaction, least privilege |
| Prompt injection | Medium | High | Delimited sources, no tools from content, link allowlist |
| Slow answers | Medium | High | Bounded research, streaming, honest progress |
| Model deprecation or price drift | High | Medium | List refreshed from models.dev, reported cost |
| Search cost or limit changes | Medium | Medium | Four search providers, user-owned keys |
| OpenRouter routing changes | Medium | Medium | Resolved model and host shown, host and Europe choice |
| Google sign-in outage or policy change | Medium | High | Clear outage state; no second identity provider |
| Abuse through many accounts | Medium | Medium | Limits per account and IP, global cap |
| Legal exposure from answers | Low | Medium | Disclaimers, report address, no professional advice |
| Wrong legal or consent surface | Medium | High | Lawyer review before launch |
| License violation | Low | High | Generated inventory and allowlist in CI |
| Trademark conflict | Low | High | Clearance in classes 9 and 42 before filing |
| Hosting vendor dependency | Medium | Medium | Stateless image, plain PostgreSQL |
| Single maintainer | High | Medium | Narrow scope, one service |

## Alternatives

| Product | Hosted | Own keys | Cited answers | Notes |
|---|---|---|---|---|
| Perplexity | Yes | No | Yes | Closed providers, subscription |
| You.com | Yes | Partial | Yes | Limited provider control |
| Phind | Yes | No | Yes | Developer-focused |
| Vane, Morphic, Farfalle, SurfSense | No | Yes | Yes | Need setup and upkeep |
| Open WebUI | Sometimes | Yes | Partial | Chat platform, not search-first |
| **Beamling** | **Yes** | **Yes** | **Yes** | New, unproven |

## Assumptions

- Web only. English interface first, Italian second.
- Google accounts only, no guests.
- Free at launch; users pay their providers.
- No Redis, queue or worker; Deep and Deeper run inside the request.
- Provider snippets are the evidence; full pages are read only from links the user gave or among the sources.
- The default model is free: `nvidia/nemotron-3.5-super-vl:free` through OpenRouter.
- Groq, Serper, SearXNG, Amazon Bedrock and xAI are out of scope for now.

## Glossary

- **BYOK:** bring your own key.
- **DEK:** data encryption key, wrapped by the master key.
- **Grounded answer:** supported by retrieved sources.
- **SSE:** server-sent events, used for streaming.
