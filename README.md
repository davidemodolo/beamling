<div align="center">

<img src="docs/icon.svg" width="96" alt="">

# Beamling

**Ask. Check. Trust.**

An open source answer engine that runs on your own model and search keys.<br>
It searches the web and writes the answer, with numbered sources you can check.

[![CI](https://github.com/davidemodolo/beamling/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/davidemodolo/beamling/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/davidemodolo/beamling?color=17804f&labelColor=04210f)](https://github.com/davidemodolo/beamling/releases)
[![License: MIT, voice input GPL-3.0](https://img.shields.io/badge/license-MIT%20%2B%20GPL--3.0%20voice-17804f?labelColor=04210f)](#license)

[**Open Beamling**](https://beamling.app) · [Documentation](https://davidemodolo.github.io/beamling/) · [Run it locally](#run-it-locally) · [Security](SECURITY.md)

<img src="docs/assets/demo.webp" width="100%" alt="On the Beamling home, the light bulb jumps between three web pages and an answer appears with its numbered sources">

</div>

## Why

Most hosted answer engines pick the model, the search index and the price for you. Self-hosted ones hand you a server to look after. Beamling is hosted and uses **your** keys: you choose the providers and pay them directly, and every answer shows its model, sources, cost and time.

<img src="docs/assets/answer.webp" width="100%" alt="An answer with numbered citations and the panel with its three sources">

## What it does

<table>
<tr><td><b>Three depths</b></td><td>Quick runs one search. Deep plans several and writes a report. Deeper keeps searching, up to 60 times, and opens full pages.</td></tr>
<tr><td><b>Sources first</b></td><td>Every number in the answer opens its source. No reliable source, no answer.</td></tr>
<tr><td><b>Your scope</b></td><td>Limit a question to papers, discussions or news, to a time window, or to the sites you name.</td></tr>
<tr><td><b>Links and files</b></td><td>Paste links to have them read. Attach images, PDFs and text files: they are never stored on the server.</td></tr>
<tr><td><b>Your voice</b></td><td>Speak your question in Italian or English. The text appears as you talk, and the audio never leaves your device.</td></tr>
<tr><td><b>More than text</b></td><td>Charts, diagrams and documents to copy, download or print.</td></tr>
<tr><td><b>Private by design</b></td><td>Keys and chats are encrypted at rest. No ads, no analytics cookies. Export or delete everything at any time.</td></tr>
</table>

## Your keys, your models

<table>
<tr>
<td width="68%"><img src="docs/assets/models.webp" alt="Settings with the six model providers"></td>
<td width="32%"><img src="docs/assets/phone.webp" alt="The same answer on a phone"></td>
</tr>
</table>

- **Models:** OpenRouter, Anthropic, OpenAI, Google Gemini, Mistral, DeepSeek. The list comes from [models.dev](https://models.dev), and any exact model name works. Direct Anthropic, OpenAI, Gemini and Mistral keys are in beta.
- **Search:** Brave, Tavily, Exa, DeepSeek. One DeepSeek key covers both models and search.
- **OpenRouter hosts:** choose who runs your models, or keep them in Europe.

If a provider fails, Beamling says so. It never switches to another one behind your back.

## Meet the bulb

It shows what is really happening, never a fake progress bar.

<img src="docs/assets/moods.svg" width="100%" alt="The mascot thinking, searching, reading, writing, done, without sources and stopped">

It is a dependency-free SVG package of its own: [`packages/mascot`](packages/mascot/README.md).

## Run it locally

You need Node.js 26, pnpm and Docker.

```sh
pnpm install
pnpm local:up        # https://localhost
```

Accept the local certificate, sign in as `test@beamling.local` with password `beamling`, and add your keys. This is the production image with real encryption, sign-in and TLS; only the cloud vendors are replaced. For the fast loop, tests and releases see [Development](https://davidemodolo.github.io/beamling/development/).

## Under the hood

```mermaid
%%{init: {"theme": "base", "themeVariables": {"primaryColor": "#5ee6a0", "primaryTextColor": "#04210f", "primaryBorderColor": "#17804f", "lineColor": "#17804f", "edgeLabelBackground": "#e9f9f0", "tertiaryTextColor": "#04210f"}}}%%
flowchart LR
  B([Your browser]) <-->|question, streamed answer| A[Beamling<br>Next.js]
  A <-->|your key| S[Search provider]
  A <-->|your key| M[Model provider]
  A <-->|ciphertext| D[(PostgreSQL)]
  A <-->|wrapped keys| K[Cloud KMS]
```

One service and one database: no queue, no Redis, no worker. Next.js, React, TypeScript, the AI SDK, Drizzle and PostgreSQL. The [technical reference](https://davidemodolo.github.io/beamling/reference/) explains every part.

## Contributing

Bugs and ideas are welcome in the [issues](https://github.com/davidemodolo/beamling/issues). Report vulnerabilities privately, as described in [SECURITY.md](SECURITY.md).

## License

Beamling's code is under the [MIT License](LICENSE), with one exception: **voice input is GPL-3.0-or-later**.

- [`packages/web/public/voice`](packages/web/public/voice/NOTICE.txt) holds the voice worker, adapted from [tinyasr](https://github.com/dkaraush/tinyasr), and its [license](packages/web/public/voice/LICENSE.txt).
- The build adds tinyasr's WebAssembly and models there, unmodified, from a pinned commit.
- If you distribute Beamling with voice input, you must also follow the GPL.

Third-party packages keep their own licenses, listed at [beamling.app/licenses](https://beamling.app/licenses).
