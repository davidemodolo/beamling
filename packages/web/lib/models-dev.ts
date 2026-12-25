/**
 * Turns the models.dev database into Beamling's model list. Used by `scripts/models.mjs` at build
 * time (Node runs this file directly, so imports must stay type-only) and by the server's refresh.
 */
import type { LlmProvider } from "./contracts";
import type { ModelInfo } from "./provider-catalog";

/** The fields read from models.dev; everything is optional because the data is not ours. */
interface SourceModel {
  id?: string;
  name?: string;
  family?: string;
  status?: string;
  release_date?: string;
  tool_call?: boolean;
  temperature?: boolean;
  modalities?: { input?: readonly string[]; output?: readonly string[] };
  cost?: { input?: number; output?: number; cache_read?: number };
}

export type SourceProviders = Record<string, { models?: Record<string, SourceModel> } | undefined>;

/**
 * What is suggested before a search. A model family resolves to its newest release, or to its newest
 * few when each has a name of its own, and OpenRouter's `~…-latest` ids follow new releases.
 */
const SUGGESTED: Record<LlmProvider, { families: string[] } | { ids: string[] } | { family: string; newest: number }> = {
  openrouter: {
    ids: [
      "nvidia/nemotron-3.5-super-vl:free",
      "google/gemma-4-31b-it:free",
      "~deepseek/deepseek-flash-latest",
      "~openai/gpt-luna-latest",
      "~anthropic/claude-haiku-latest",
      "~google/gemini-helium-latest",
      "~z-ai/glm-latest",
      "~openai/gpt-sol-latest",
      "~anthropic/claude-sonnet-latest",
    ],
  },
  anthropic: { families: ["claude-haiku", "claude-sonnet", "claude-opus"] },
  openai: { families: ["gpt-luna", "gpt-terra", "gpt-sol"] },
  google: { family: "gemini", newest: 4 },
  mistral: { families: ["mistral-small", "mistral-large"] },
  deepseek: { families: ["deepseek-flash", "deepseek-pro"] },
};

const usable = (model: SourceModel): model is SourceModel & { id: string } =>
  Boolean(model.id && model.tool_call && model.modalities?.output?.includes("text") && model.status !== "deprecated");

/** The stable models of a family, newest first. On a tie the provider's own "latest" id wins: it follows new releases. */
function newest(models: (SourceModel & { id: string })[], family: string): string[] {
  const stable = models.filter((model) => model.family === family && !model.status);
  // Another model's id plus a word or a date is a variant (-healthcare, -20251001); plus a number, a newer version.
  const isVariant = (id: string, base: string) => id.startsWith(`${base}-`) && /^(?:[a-z]|\d{6})/.test(id.slice(base.length + 1));
  const main = stable.filter((model) => !stable.some((other) => isVariant(model.id, other.id)));
  const latest = (id: string) => Number(id.endsWith("-latest"));
  return main.sort((a, b) => (b.release_date ?? "").localeCompare(a.release_date ?? "") || latest(b.id) - latest(a.id)).map((model) => model.id);
}

function modelList(provider: LlmProvider, source: SourceProviders): ModelInfo[] {
  const models = Object.values(source[provider]?.models ?? {}).filter(usable);
  const rule = SUGGESTED[provider];
  const suggested =
    "ids" in rule ? rule.ids : "family" in rule ? newest(models, rule.family).slice(0, rule.newest) : rule.families.flatMap((family) => newest(models, family).slice(0, 1));
  const rank = (id: string) => (suggested.includes(id) ? suggested.indexOf(id) : suggested.length);
  return models
    .sort((a, b) => rank(a.id) - rank(b.id) || (b.release_date ?? "").localeCompare(a.release_date ?? "") || a.id.localeCompare(b.id))
    .map((model) => ({
      // OpenRouter ids are stored bare; the others carry their provider.
      id: provider === "openrouter" ? model.id : `${provider}:${model.id}`,
      name: model.name || model.id,
      provider,
      apiModel: model.id,
      vision: Boolean(model.modalities?.input?.includes("image")),
      ...(suggested.includes(model.id) ? { suggested: true as const } : {}),
      ...(provider === "openrouter" && model.id.endsWith(":free") ? { free: true as const } : {}),
      ...(model.temperature ? { temperature: true as const } : {}),
      ...(typeof model.cost?.input === "number" && typeof model.cost.output === "number"
        ? { price: { input: model.cost.input, output: model.cost.output, cached: model.cost.cache_read ?? model.cost.input } }
        : {}),
    }));
}

/** Every model that can call tools and write text, by provider; the suggested ones come first. */
export function modelsFrom(source: SourceProviders): ModelInfo[] {
  return (Object.keys(SUGGESTED) as LlmProvider[]).flatMap((provider) => modelList(provider, source));
}
