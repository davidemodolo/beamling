# Beamling

An answer engine that runs on your own model and search keys. It searches the web, works through what it finds and writes an answer with numbered sources you can check.

*Your models. Your search. Your bill.*

[Open Beamling](https://beamling.app){ .md-button .md-button--primary }
[Source on GitHub](https://github.com/davidemodolo/beamling){ .md-button }

![An answer in Beamling, with its numbered sources in the panel on the right](assets/answer.webp)

## Where to read

| You want to… | Read |
|---|---|
| Run, test or release the code | [Development](development.md) |
| Know what the code does | [Technical reference](reference/index.md) |
| Know what the product aims to be, and what is missing | [Product specification](spec/index.md) |
| Deploy or operate it | [Deployment and operations](reference/operations.md) |
| Report a vulnerability | [Security policy](https://github.com/davidemodolo/beamling/blob/main/SECURITY.md) |

## Features

**Asking**

- Quick, Deep and Deeper modes, from one search to an agentic loop of up to 60
- Search scope per question: focus, time window, up to 5 sites
- Links in the question are read; images, PDFs and text files can be attached and are never stored on the server
- Personal instructions for language, tone and format

**Answers**

- Streamed, with numbered citations, a source panel and the searches behind them
- Charts, diagrams, documents and source pictures
- Regenerate, edit the latest question, or retry with another model
- Markdown export of an answer or a whole chat, and print

**Your keys**

- Models from OpenRouter, Anthropic, OpenAI, Google Gemini, Mistral or DeepSeek
- Search from Brave, Tavily, Exa or DeepSeek
- With OpenRouter, a choice of the hosts that run your models, or Europe only
- Brave plan, expiry and budget warnings, and the cost under every answer

**Your data**

- Keys and conversations encrypted at rest with KMS envelope encryption
- Chats deleted 60 days after their last question, at most 100 per account
- JSON export, analytics opt-out, sign out everywhere and immediate account deletion
