/** Stable domain vocabularies shared by route schemas, types and database mappings. */
export const MODES = ["quick", "deep", "deeper"] as const;
export type Mode = (typeof MODES)[number];

/**
 * Providers, by capability. A provider can offer models, web search or both; it has one key either
 * way. Adding a provider: list it here and follow the compiler to its description
 * (`provider-catalog.ts`), suggested models (`models-dev.ts`) and connection (`server/providers/`).
 */
export const LLM_PROVIDER_IDS = ["openrouter", "anthropic", "openai", "google", "mistral", "deepseek"] as const;
export type LlmProvider = (typeof LLM_PROVIDER_IDS)[number];

export const SEARCH_PROVIDER_IDS = ["brave", "tavily", "exa", "deepseek"] as const;
export type SearchProvider = (typeof SEARCH_PROVIDER_IDS)[number];

export type CredentialProvider = LlmProvider | SearchProvider;
export const CREDENTIAL_PROVIDER_IDS = [...new Set<CredentialProvider>([...LLM_PROVIDER_IDS, ...SEARCH_PROVIDER_IDS])] as [
  CredentialProvider,
  ...CredentialProvider[],
];

/** Stored with each key (and bound into its encryption context); derived from the provider. */
export const CREDENTIAL_KINDS = ["llm", "search"] as const;
export type CredentialKind = (typeof CREDENTIAL_KINDS)[number];

export const isLlmProvider = (value: string): value is LlmProvider => (LLM_PROVIDER_IDS as readonly string[]).includes(value);
export const isSearchProvider = (value: string): value is SearchProvider =>
  (SEARCH_PROVIDER_IDS as readonly string[]).includes(value);
export const isCredentialProvider = (value: string): value is CredentialProvider =>
  (CREDENTIAL_PROVIDER_IDS as readonly string[]).includes(value);

/** A provider with models stores its key as `llm`, even when the same key also serves search. */
export const credentialKind = (provider: CredentialProvider): CredentialKind => (isLlmProvider(provider) ? "llm" : "search");

export const CREDENTIAL_STATUSES = ["active", "invalid", "rate_limited", "unverified"] as const;
export type CredentialStatus = (typeof CREDENTIAL_STATUSES)[number];

export const BRAVE_PLANS = ["free", "paid"] as const;
export type BravePlan = (typeof BRAVE_PLANS)[number];

export const MESSAGE_STATUSES = ["pending", "streaming", "complete", "stopped", "error"] as const;
export type MessageStatus = (typeof MESSAGE_STATUSES)[number];

/** What a question searches: the whole web, or a kind of source. Set per question in the composer. */
export const SEARCH_FOCUS = ["web", "academic", "discussions", "news"] as const;
export type SearchFocus = (typeof SEARCH_FOCUS)[number];
export const isSearchFocus = (value: unknown): value is SearchFocus => (SEARCH_FOCUS as readonly unknown[]).includes(value);

/** Time windows the composer offers, in days. */
export const SCOPE_FRESHNESS_DAYS = [1, 7, 31, 365] as const;
export type ScopeFreshness = (typeof SCOPE_FRESHNESS_DAYS)[number];

/** Which OpenRouter hosts may run a model: any, only the listed ones, or all but the listed ones. */
export const HOST_RULES = ["any", "only", "except"] as const;
export interface OpenRouterRouting {
  /** Use OpenRouter's EU address, which refuses a request instead of leaving Europe. */
  europe: boolean;
  hosts: (typeof HOST_RULES)[number];
  /** Host slugs the rule applies to. */
  list: string[];
}
export const DEFAULT_ROUTING: OpenRouterRouting = { europe: false, hosts: "any", list: [] };
export const MAX_ROUTING_HOSTS = 200;
