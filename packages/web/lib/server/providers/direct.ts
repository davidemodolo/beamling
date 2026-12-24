/** Model providers called with their own AI SDK package. OpenRouter and DeepSeek have files of their own. */
import { createAnthropic } from "@ai-sdk/anthropic";
import { createGoogle } from "@ai-sdk/google";
import { createMistral } from "@ai-sdk/mistral";
import { createOpenAI } from "@ai-sdk/openai";
import type { LanguageModel } from "ai";
import type { LlmProvider } from "../../contracts";
import { providerFetch, readProviderError, textField } from "./errors";
import { listPriceCost, modelHttpError, type LlmAdapter } from "./llm";
import { requestSignal } from "./shared";

type DirectProvider = Exclude<LlmProvider, "openrouter" | "deepseek">;

interface Connection {
  client(apiKey: string): (model: string) => LanguageModel;
  /** The provider's model list: free to call, so it also checks a key. */
  modelsUrl: string;
  authHeaders(apiKey: string): Record<string, string>;
  providerOptions?: LlmAdapter["providerOptions"];
}

const CONNECTIONS: Record<DirectProvider, Connection> = {
  anthropic: {
    client: (apiKey) => createAnthropic({ apiKey }),
    modelsUrl: "https://api.anthropic.com/v1/models?limit=1",
    authHeaders: (apiKey) => ({ "x-api-key": apiKey, "anthropic-version": "2023-06-01" }),
  },
  openai: {
    client: (apiKey) => createOpenAI({ apiKey }),
    modelsUrl: "https://api.openai.com/v1/models",
    authHeaders: (apiKey) => ({ Authorization: `Bearer ${apiKey}` }),
    // OpenAI keeps responses by default; nothing here reads them back.
    providerOptions: { openai: { store: false } },
  },
  google: {
    client: (apiKey) => createGoogle({ apiKey }),
    modelsUrl: "https://generativelanguage.googleapis.com/v1beta/models?pageSize=1",
    authHeaders: (apiKey) => ({ "x-goog-api-key": apiKey }),
  },
  mistral: {
    client: (apiKey) => createMistral({ apiKey }),
    modelsUrl: "https://api.mistral.ai/v1/models",
    authHeaders: (apiKey) => ({ Authorization: `Bearer ${apiKey}` }),
  },
};

export function directModels(provider: DirectProvider): LlmAdapter {
  const { client, providerOptions } = CONNECTIONS[provider];
  return {
    model: ({ key, apiModel }) => client(key)(apiModel),
    providerOptions,
    // Little thinking while searching, more for the answer. The AI SDK maps both to each model's own levels.
    reasoning: { research: "low", answer: "medium" },
    stepUsage: (step, model) => ({ costUsd: listPriceCost(step, model) }),
  };
}

/** Checks a key by listing models, which spends nothing. */
export async function validateDirectKey(provider: DirectProvider, key: string): Promise<void> {
  const { modelsUrl, authHeaders } = CONNECTIONS[provider];
  const response = await providerFetch(provider, modelsUrl, {
    headers: { Accept: "application/json", ...authHeaders(key) },
    signal: requestSignal(),
    cache: "no-store",
  });
  if (response.ok) {
    await response.body?.cancel().catch(() => {});
    return;
  }
  let message = "";
  const error = await readProviderError(provider, response, (status, body) => {
    message = textField((body as { error?: { message?: unknown } } | null)?.error?.message);
    return modelHttpError(provider, status, message);
  });
  // A restricted OpenAI key may write answers without being allowed to list models.
  if (response.status === 403 && /missing scopes/i.test(message)) return;
  throw error;
}
