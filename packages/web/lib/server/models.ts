import builtModels from "../generated/models.json";
import { modelsFrom, type SourceProviders } from "../models-dev";
import { allModels, modelInfo, setModels, type ModelInfo } from "../provider-catalog";
import { isFakeProviders } from "./env";
import { log } from "./log";

const MODELS_URL = "https://models.dev/api.json";
const REFRESH_MS = 6 * 60 * 60 * 1000;
const RETRY_MS = 10 * 60 * 1000;
const TIMEOUT_MS = 8_000;
/** How long the browser waits for a refresh before it gets the list already here. */
const PATIENCE_MS = 1_500;

// The list from build time answers at once and stays in use whenever models.dev cannot be reached.
setModels(builtModels as ModelInfo[]);

let nextRefresh = 0;
let refreshing: Promise<void> | undefined;

async function refresh(): Promise<void> {
  try {
    const response = await fetch(MODELS_URL, { signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const models = modelsFrom((await response.json()) as SourceProviders);
    // Every provider must still have its suggestions, or the data has changed shape: keep the old list.
    const covered = (list: readonly ModelInfo[]) => new Set(list.filter((model) => model.suggested).map((model) => model.provider)).size;
    if (covered(models) < covered(builtModels as ModelInfo[])) throw new Error("incomplete model list");
    setModels(models);
    nextRefresh = Date.now() + REFRESH_MS;
  } catch (error) {
    nextRefresh = Date.now() + RETRY_MS;
    log.warn("Model list refresh failed", { reason: error instanceof Error ? error.message : "unknown" });
  }
}

/** Refreshes the list from models.dev, at most every six hours. Never fails. */
async function refreshIfDue(): Promise<void> {
  if (isFakeProviders() || Date.now() < nextRefresh) return;
  refreshing ??= refresh().finally(() => {
    refreshing = undefined;
  });
  await refreshing;
}

/** The model list: fresh when models.dev answers quickly, otherwise the one already here. */
export async function currentModels(): Promise<readonly ModelInfo[]> {
  await Promise.race([refreshIfDue(), new Promise((resolve) => setTimeout(resolve, PATIENCE_MS).unref())]);
  return allModels();
}

/** A model by id, refreshing the list first when it does not know the id: the model may be newer. */
export async function findModel(id: string): Promise<ModelInfo | undefined> {
  if (!allModels().some((model) => model.id === id)) await refreshIfDue();
  return modelInfo(id);
}

/** The model name for analytics: a typed name that is not in the list is never sent. */
export const reportedModel = (id: string): string => (allModels().some((model) => model.id === id) ? id : "unlisted");
