/**
 * What the browser and the server know about each provider: names, key format, capabilities and
 * models. Server-side behavior (HTTP calls, model factories) lives in `server/providers/`.
 */
import {
  CREDENTIAL_PROVIDER_IDS,
  LLM_PROVIDER_IDS,
  SEARCH_PROVIDER_IDS,
  isLlmProvider,
  isSearchProvider,
  type CredentialProvider,
  type LlmProvider,
  type SearchProvider,
} from "./contracts";

export interface ProviderInfo {
  id: CredentialProvider;
  name: string;
  shortName: string;
  placeholder: string;
  /** Where the user creates a key. */
  keyUrl: string;
  /** The key can be checked without a billable request; otherwise the form offers to save it unchecked. */
  freeValidation: boolean;
  /** The key has a plan, expiry and warning budget (Brave). */
  keyLimits?: boolean;
  /** List price per search request, used for the visible cost estimate. */
  searchCostUsd?: number;
  /** The provider reports what each generation cost; otherwise Beamling estimates it from token prices. */
  reportsCost?: boolean;
  /** Not yet tried with a real key; the UI says so. */
  beta?: boolean;
  /** Shown next to the key form and wherever the provider is picked. */
  notice?: string;
}

export const PROVIDERS: { readonly [P in CredentialProvider]: ProviderInfo & { id: P } } = {
  openrouter: {
    id: "openrouter",
    name: "OpenRouter",
    shortName: "OpenRouter",
    placeholder: "sk-or-v1-...",
    keyUrl: "https://openrouter.ai/settings/keys",
    freeValidation: true,
    reportsCost: true,
    notice:
      "Some OpenRouter hosts are in China; you can exclude them under \"Where models run\". Beamling does not control these hosts or how they handle your data.",
  },
  anthropic: {
    id: "anthropic",
    name: "Anthropic",
    shortName: "Anthropic",
    placeholder: "sk-ant-...",
    keyUrl: "https://platform.claude.com/settings/keys",
    freeValidation: true,
    beta: true,
  },
  openai: {
    id: "openai",
    name: "OpenAI",
    shortName: "OpenAI",
    placeholder: "sk-...",
    keyUrl: "https://platform.openai.com/api-keys",
    freeValidation: true,
    beta: true,
  },
  google: {
    id: "google",
    name: "Google Gemini",
    shortName: "Gemini",
    placeholder: "Paste your key",
    keyUrl: "https://aistudio.google.com/apikey",
    freeValidation: true,
    beta: true,
  },
  mistral: {
    id: "mistral",
    name: "Mistral",
    shortName: "Mistral",
    placeholder: "Paste your key",
    keyUrl: "https://console.mistral.ai/api-keys",
    freeValidation: true,
    beta: true,
  },
  deepseek: {
    id: "deepseek",
    name: "DeepSeek",
    shortName: "DeepSeek",
    placeholder: "sk-...",
    keyUrl: "https://platform.deepseek.com/api_keys",
    freeValidation: true,
    searchCostUsd: 0.00075,
    notice:
      "DeepSeek is based in China and may process your questions there. Beamling does not control DeepSeek or how it handles your data.",
  },
  brave: {
    id: "brave",
    name: "Brave Search",
    shortName: "Brave",
    placeholder: "BSA...",
    keyUrl: "https://api-dashboard.search.brave.com/app/keys",
    freeValidation: false,
    keyLimits: true,
    searchCostUsd: 0.005,
  },
  tavily: {
    id: "tavily",
    name: "Tavily",
    shortName: "Tavily",
    placeholder: "tvly-...",
    keyUrl: "https://app.tavily.com/home",
    freeValidation: true,
    searchCostUsd: 0.008,
  },
  exa: {
    id: "exa",
    name: "Exa",
    shortName: "Exa",
    placeholder: "exa-...",
    keyUrl: "https://dashboard.exa.ai/api-keys",
    freeValidation: false,
    searchCostUsd: 0.005,
  },
};

export interface ModelInfo {
  /** Stored in settings and on each answer; unique across providers. */
  id: string;
  name: string;
  provider: LlmProvider;
  /** The model name sent to the provider's API. */
  apiModel: string;
  /** Reads images attached to a question. */
  vision: boolean;
  /** Offered before a search. */
  suggested?: true;
  /** Costs nothing on the provider's free tier, within its daily request limit. */
  free?: true;
  /** Accepts a temperature; newer reasoning models reject one. */
  temperature?: true;
  /** List prices in USD per million tokens. */
  price?: { input: number; output: number; cached: number };
}

/** The default model, and the one of the free setup path: an OpenRouter account and key cost nothing. */
export const DEFAULT_LLM_MODEL = "nvidia/nemotron-3.5-super-vl:free";

export const DEFAULT_SEARCH_PROVIDER: SearchProvider = "brave";

export const providerInfo = <P extends CredentialProvider>(id: P): (typeof PROVIDERS)[P] => PROVIDERS[id];
export const providerName = (id: CredentialProvider): string => PROVIDERS[id].name;

/** Every provider in display order: model providers first, then search-only providers. */
export const ALL_PROVIDERS: readonly ProviderInfo[] = CREDENTIAL_PROVIDER_IDS.map((id) => PROVIDERS[id]);
export const SEARCH_PROVIDERS = SEARCH_PROVIDER_IDS.map((id) => PROVIDERS[id]);

/**
 * The model list. The server fills it from models.dev and the browser from `/api/models`. Any
 * well-formed id is accepted, listed or not, so a model released today can be typed by name.
 */
let models: readonly ModelInfo[] = [];
let modelsById = new Map<string, ModelInfo>();

export function setModels(next: readonly ModelInfo[]): void {
  models = next;
  modelsById = new Map(next.map((model) => [model.id, model]));
}
export const allModels = (): readonly ModelInfo[] => models;

const MODEL_NAME_RE = /^[~\w][\w.:/@-]{1,149}$/;

/** Splits a model id: `provider:model`, or a bare `vendor/model` for OpenRouter. Null when it is neither. */
export function parseModelId(id: string): { provider: LlmProvider; apiModel: string } | null {
  const prefix = id.slice(0, id.indexOf(":"));
  const direct = isLlmProvider(prefix) && prefix !== "openrouter";
  const apiModel = direct ? id.slice(prefix.length + 1) : id;
  if (!MODEL_NAME_RE.test(apiModel) || (!direct && !apiModel.includes("/"))) return null;
  return { provider: direct ? prefix : "openrouter", apiModel };
}

/** The id Beamling stores for a provider's own model name. */
export const modelId = (provider: LlmProvider, apiModel: string): string =>
  provider === "openrouter" ? apiModel : `${provider}:${apiModel}`;

/** A model by id. One that is not listed gets its API name and no assumed abilities. */
export function modelInfo(id: string): ModelInfo | undefined {
  const known = modelsById.get(id);
  if (known) return known;
  const parsed = parseModelId(id);
  return parsed ? { id, name: parsed.apiModel, ...parsed, vision: false } : undefined;
}

/** Whether the model reads images. Until the list has loaded, the server is left to decide. */
export const modelReadsImages = (id: string): boolean => !models.length || Boolean(modelInfo(id)?.vision);
export const isModelId = (id: string): boolean => parseModelId(id) !== null;
export const llmModelName = (id: string): string => modelInfo(id)?.name ?? id;
/** The provider whose key runs this model; malformed ids fall back to the default model's provider. */
export const modelProvider = (id: string): LlmProvider => (parseModelId(id) ?? parseModelId(DEFAULT_LLM_MODEL)!).provider;

export const searchProviderInfo = (id: string): ProviderInfo =>
  isSearchProvider(id) ? PROVIDERS[id] : PROVIDERS[DEFAULT_SEARCH_PROVIDER];
export const searchProviderName = (id: string): string => searchProviderInfo(id).name;

/** Providers whose saved key can be used; a key the provider rejected does not count. */
export const usableProviders = (credentials: readonly { provider: string; status: string }[]): Set<string> =>
  new Set(credentials.filter((credential) => credential.status !== "invalid").map((credential) => credential.provider));

/** Whether the account has a key for a model and one for search; a DeepSeek key counts for both. */
export function setupState(keyed: ReadonlySet<string>) {
  const hasModelKey = LLM_PROVIDER_IDS.some((id) => keyed.has(id));
  const hasSearchKey = SEARCH_PROVIDER_IDS.some((id) => keyed.has(id));
  return { hasModelKey, hasSearchKey, complete: hasModelKey && hasSearchKey };
}

/**
 * The answer defaults moved onto providers that have a key: a default without a key is replaced by
 * the first keyed option, so a key saved for another provider is used instead of a "Key needed" error.
 */
export function usableDefaults(
  defaults: { llmModel: string; defaultSearchProvider: SearchProvider },
  keyed: ReadonlySet<string>,
): { llmModel: string; defaultSearchProvider: SearchProvider } {
  const usable = isModelId(defaults.llmModel) && keyed.has(modelProvider(defaults.llmModel));
  const llmModel = usable ? defaults.llmModel : (models.find((model) => model.suggested && keyed.has(model.provider))?.id ?? defaults.llmModel);
  const defaultSearchProvider = keyed.has(defaults.defaultSearchProvider)
    ? defaults.defaultSearchProvider
    : (SEARCH_PROVIDER_IDS.find((id) => keyed.has(id)) ?? defaults.defaultSearchProvider);
  return { llmModel, defaultSearchProvider };
}

export const LLM_PROVIDERS = LLM_PROVIDER_IDS.map((id) => PROVIDERS[id]);

/** Suggested models under their provider, in display order, for model pickers. */
export const suggestedModels = (provider: LlmProvider): ModelInfo[] =>
  models.filter((model) => model.provider === provider && model.suggested);
