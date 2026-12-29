# Quality and operations

The current suites are in [Tests](../reference/tests.md), the deployment in [Deployment and operations](../reference/operations.md).

## Release gates

Every pull request passes type checks, lint, unit, integration and end-to-end tests, accessibility checks, the license allowlist, a dependency audit and a secret scan. Still to add:

| Layer | Target |
|---|---|
| Local parity | Smoke test of the Compose stack: production image, HTTPS, Dex sign-in, LocalStack KMS, TLS PostgreSQL, migrations |
| Encryption at rest | A raw `pg_dump` contains no question, answer or source text ([Workspace data encryption](keys.md#workspace-data-encryption)) |
| Load | 100 concurrent streams, with p95 latency and a memory ceiling |
| Provider contracts | Daily check of each provider with an operator test key |
| Evaluation | A golden set of 100 questions (50 Quick, 50 Deep) with reference answers and expected domains |

A judge model scores the golden set for groundedness, citation and correct refusal (1–5). A regression over 2% blocks the release; 20 answers a month are reviewed by hand.

## Hosting

| Layer | Choice | Why |
|---|---|---|
| Compute | Cloud Run, `europe-west1`, at most one instance | Scales to zero; the instance cap is the spend cap |
| Database | Neon PostgreSQL, Frankfurt | Scales to zero, point-in-time restore |
| Keys | Google Cloud KMS, one master key | No key file: the service account can only encrypt and decrypt |
| Delivery | GitHub Actions with Workload Identity Federation | No stored cloud credentials |
| Logs and monitoring | Cloud Logging with Log Analytics, EU bucket | Metadata only, 30 days |
| Domain | Dynadot, Google-managed certificates | Registrar lock, 2FA, auto-renew |

Google Cloud and Neon are proprietary services. The way out is the image: it runs anywhere with PostgreSQL and a KMS adapter, and the data moves with `pg_dump` ([Deployment targets](architecture.md#deployment-targets)).

Still to add: error tracking, external uptime alerts, preview deploys, weekly database dumps to separate storage and a restore drill every quarter.

## Service levels

- API availability: 99.9%.
- Quick, p95 to the first token: under 3 s.
- Deep, p95 to the first progress event: under 1 s.

## Spend guardrails, alerts and killswitch

Users pay for models and search with their own keys, so Beamling's cost is hosting only. Target: under €10 a month.

**Hard caps:** one Cloud Run instance, a global cap on active answers, rate limits per account and IP, request size and time limits, a database size guard, retention jobs, and a Cloud Run spend cap that pauses the service.

**Alerts:** a watchdog probes liveness every five minutes and readiness every hour; a budget alert goes to the operator by email.

**Killswitch:** a database flag shared by every instance. While it is on, new answers get `503` with `Retry-After` and running ones finish. Only a person turns it off again.

Target: the watchdog turns it on by itself when server errors pass 10% over 5 minutes, provider failures pass 25%, or active answers stay at the cap for two checks.

## Principles

- Migrations go forward only and run before the new version. No destructive change without a backfill plan.
- Secrets live in the platform's secret store, never in the repository or in build logs.
- Source and documentation are public under MIT, except voice input (GPL-3.0-or-later); vulnerabilities are reported privately.
- Every failure an operator can meet has an entry in the [incident runbook](../reference/operations.md#incident-runbook).
