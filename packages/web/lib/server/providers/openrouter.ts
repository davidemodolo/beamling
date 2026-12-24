import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import type { OpenRouterRouting } from "../../contracts";
import type { OpenRouterAccount, OpenRouterHost } from "../../types";
import { appUrl } from "../env";
import { providerFetch, readJsonObject } from "./errors";
import { modelHttpError, type LlmAdapter } from "./llm";

const VALIDATE_TIMEOUT_MS = 15_000;
const API = "https://openrouter.ai/api/v1";
/** Same API and keys; a request that Europe cannot serve fails instead of leaving it. */
const EU_API = "https://eu.openrouter.ai/api/v1";

const apiFor = (routing?: OpenRouterRouting) => (routing?.europe ? EU_API : API);

/** Checks the key with the key-info endpoint, which spends no generation tokens. */
export async function validateOpenRouterKey(key: string): Promise<void> {
  const response = await providerFetch("openrouter", `${API}/key`, {
    headers: { Authorization: `Bearer ${key}`, "HTTP-Referer": appUrl(), "X-Title": "Beamling" },
    signal: AbortSignal.timeout(VALIDATE_TIMEOUT_MS),
    cache: "no-store",
  });
  if (!response.ok) {
    let message = "";
    try {
      message = ((await response.json()) as { error?: { message?: string } }).error?.message ?? "";
    } catch {}
    throw modelHttpError("openrouter", response.status, message);
  }
  await response.arrayBuffer().catch(() => {});
}

interface OpenRouterMetadata {
  provider?: string;
  usage?: { cost?: number };
}

function hostRule(routing?: OpenRouterRouting) {
  if (!routing?.list.length || routing.hosts === "any") return {};
  return { provider: routing.hosts === "only" ? { only: routing.list } : { ignore: routing.list } };
}

export const openRouterModels: LlmAdapter = {
  model: ({ key, apiModel, routing }) =>
    createOpenRouter({
      apiKey: key,
      baseURL: apiFor(routing),
      appName: "Beamling",
      headers: { "HTTP-Referer": appUrl() },
      compatibility: "strict",
    }).chat(apiModel, hostRule(routing)),
  // OpenRouter reports the billed cost and the upstream host when usage accounting is on.
  providerOptions: { openrouter: { usage: { include: true } } },
  stepUsage: ({ providerMetadata }) => {
    const metadata = providerMetadata?.openrouter as OpenRouterMetadata | undefined;
    return { costUsd: metadata?.usage?.cost ?? 0, upstreamProvider: metadata?.provider || undefined };
  },
};

async function readList<T>(url: string, headers: Record<string, string> = {}): Promise<T[]> {
  const response = await providerFetch("openrouter", url, { headers, signal: AbortSignal.timeout(VALIDATE_TIMEOUT_MS), cache: "no-store" });
  if (!response.ok) throw modelHttpError("openrouter", response.status);
  const { data } = await readJsonObject<{ data?: T[] }>("openrouter", response);
  return Array.isArray(data) ? data : [];
}

interface HostEntry {
  slug?: string;
  name?: string;
  headquarters?: string | null;
  datacenters?: string[] | null;
}

/** The models the key's account may use, and the hosts OpenRouter can route to. */
export async function openRouterAccount(key: string, routing: OpenRouterRouting): Promise<OpenRouterAccount> {
  const [allowed, hosts] = await Promise.allSettled([
    readList<{ id?: string }>(`${apiFor(routing)}/models/user`, { Authorization: `Bearer ${key}` }),
    readList<HostEntry>(`${API}/providers`),
  ]);
  return {
    // Null when OpenRouter did not say: every model stays listed.
    allowed: allowed.status === "fulfilled" && allowed.value.length ? allowed.value.flatMap((model) => (model.id ? [model.id] : [])) : null,
    hosts: hosts.status === "fulfilled" ? hosts.value.flatMap(toHost).sort((a, b) => a.name.localeCompare(b.name)) : [],
  };
}

function toHost({ slug, name, headquarters, datacenters }: HostEntry): OpenRouterHost[] {
  return slug ? [{ slug, name: name || slug, headquarters: headquarters ?? null, datacenters: datacenters ?? [] }] : [];
}
