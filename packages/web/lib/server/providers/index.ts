/**
 * The provider registry: one adapter per provider. A model provider supplies an AI SDK model
 * factory; a search provider supplies a search function; both supply a key check. The mapped type
 * makes the compiler require the right capabilities for every id in `contracts.ts`.
 */
import type { BravePlan, CredentialProvider, LlmProvider, OpenRouterRouting, SearchProvider } from "../../contracts";
import type { ModelInfo } from "../../provider-catalog";
import type { OpenRouterAccount } from "../../types";
import { isFakeProviders } from "../env";
import { searchBrave, validateBraveKey } from "./brave";
import { deepSeekModels, searchDeepSeek, validateDeepSeekKey } from "./deepseek";
import { directModels, validateDirectKey } from "./direct";
import { searchExa, validateExaKey } from "./exa";
import { fakeChat, fakeOpenRouterAccount, fakeSearch, fakeValidateKey } from "./fake";
import { streamChat, type ChatMessage, type ChatPurpose, type ChatResult, type LlmAdapter } from "./llm";
import { openRouterAccount as readOpenRouterAccount, openRouterModels, validateOpenRouterKey } from "./openrouter";
import type { RetrievedSource, SearchOptions } from "./shared";
import { searchTavily, validateTavilyKey } from "./tavily";

type SearchFn = (key: string, query: string, options: SearchOptions) => Promise<RetrievedSource[]>;
type KeyCheck = (key: string, options: { plan: BravePlan }) => Promise<void>;

type Adapter<P extends CredentialProvider> = { validateKey: KeyCheck } & (P extends LlmProvider ? { llm: LlmAdapter } : unknown) &
  (P extends SearchProvider ? { search: SearchFn } : unknown);

const ADAPTERS: { [P in CredentialProvider]: Adapter<P> } = {
  openrouter: { validateKey: (key) => validateOpenRouterKey(key), llm: openRouterModels },
  anthropic: { validateKey: (key) => validateDirectKey("anthropic", key), llm: directModels("anthropic") },
  openai: { validateKey: (key) => validateDirectKey("openai", key), llm: directModels("openai") },
  google: { validateKey: (key) => validateDirectKey("google", key), llm: directModels("google") },
  mistral: { validateKey: (key) => validateDirectKey("mistral", key), llm: directModels("mistral") },
  deepseek: { validateKey: (key) => validateDeepSeekKey(key), llm: deepSeekModels, search: searchDeepSeek },
  brave: { validateKey: (key, { plan }) => validateBraveKey(key, plan), search: searchBrave },
  tavily: { validateKey: (key) => validateTavilyKey(key), search: searchTavily },
  exa: { validateKey: (key) => validateExaKey(key), search: searchExa },
};

export const llmAdapter = (provider: LlmProvider): LlmAdapter => ADAPTERS[provider].llm;

/** `plan` matters only for Brave, whose key check is a search request paced by the plan. */
export async function validateProviderKey(provider: CredentialProvider, key: string, plan: BravePlan = "free"): Promise<void> {
  if (isFakeProviders()) return fakeValidateKey(key, provider);
  return ADAPTERS[provider].validateKey(key, { plan });
}

export async function openRouterAccount(key: string, routing: OpenRouterRouting): Promise<OpenRouterAccount> {
  return isFakeProviders() ? fakeOpenRouterAccount() : readOpenRouterAccount(key, routing);
}

export async function search(provider: SearchProvider, key: string, query: string, options: SearchOptions): Promise<RetrievedSource[]> {
  if (isFakeProviders()) return fakeSearch(provider, query, options);
  return ADAPTERS[provider].search(key, query, options);
}

export async function chat(options: {
  purpose: ChatPurpose;
  key: string;
  model: ModelInfo;
  routing?: OpenRouterRouting;
  messages: ChatMessage[];
  maxTokens: number;
  signal?: AbortSignal;
  onDelta?: (text: string) => void;
  onReasoning?: (text: string) => void;
}): Promise<ChatResult> {
  if (isFakeProviders()) {
    return fakeChat({
      purpose: options.purpose,
      messages: options.messages,
      signal: options.signal,
      onDelta: options.onDelta,
      onReasoning: options.onReasoning,
    });
  }
  return streamChat({
    provider: options.model.provider,
    adapter: llmAdapter(options.model.provider),
    purpose: options.purpose,
    key: options.key,
    model: options.model,
    routing: options.routing,
    messages: options.messages,
    maxTokens: options.maxTokens,
    signal: options.signal,
    onDelta: options.onDelta,
    onReasoning: options.onReasoning,
  });
}
