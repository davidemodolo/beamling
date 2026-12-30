import { ToolLoopAgent, isStepCount, tool } from "ai";
import { z } from "zod";
import { searchProviderName } from "../../provider-catalog";
import { isFakeProviders } from "../env";
import { ApiError } from "../http";
import { log } from "../log";
import { quickSearchPrompt, researchAgentPrompt, researchRequest } from "../prompts";
import { llmAdapter } from "../providers";
import { fixtureResearchQueries } from "../providers/fake";
import { callSettings, isToolChoiceError, modelError, type LlmAdapter } from "../providers/llm";
import {
  appendSources,
  askedQuestion,
  imageParts,
  DEEP_RESULTS_PER_QUERY,
  DEEPER_SOURCE_LIMIT,
  everySearchFailed,
  isSearchOutage,
  normalizeQuery,
  QUICK_SOURCE_LIMIT,
  runSearches,
  SEARCH_CONCURRENCY,
  type RunContext,
  type RunState,
  userMessage,
} from "./context";
import type { ModelInfo } from "../../provider-catalog";
import { plural } from "../../utils";
import { canReadPage, MAX_PAGE_READS, pageUrl, readPageInto } from "./pages";
import { retrieveSources, type RetrievalLimits } from "./retrieval";

/** How far one research run may go. Quick and Deeper are the same loop with different budgets. */
export interface ResearchBudget extends RetrievalLimits {
  /** Searches in the whole run. */
  searches: number;
  queriesPerCall: number;
  /** Model steps; the first one is told to call the search tool. */
  steps: number;
  maxOutputTokens: number;
}

export const QUICK_BUDGET: ResearchBudget = {
  searches: 1,
  queriesPerCall: 1,
  steps: 1,
  sources: QUICK_SOURCE_LIMIT,
  resultsPerQuery: QUICK_SOURCE_LIMIT,
  perSite: 2,
  // One short query, plus room for models that always think first.
  maxOutputTokens: 2000,
  detailed: false,
};

export const DEEPER_BUDGET: ResearchBudget = {
  searches: 60,
  queriesPerCall: 4,
  steps: 24,
  sources: DEEPER_SOURCE_LIMIT,
  resultsPerQuery: DEEP_RESULTS_PER_QUERY,
  perSite: 3,
  maxOutputTokens: 4000,
  detailed: true,
};

/** Searches run so far, page reads not counted. */
const searchCount = (state: RunState) => state.searches.filter((trace) => !trace.read).length;

/** State shared by every search-tool call in one run. */
interface Research {
  ctx: RunContext;
  state: RunState;
  budget: ResearchBudget;
  /** Lower-cased queries already searched, so the agent cannot repeat itself. */
  asked: Set<string>;
  /** The first key or plan error; it ends the loop and fails the answer. */
  terminalError?: unknown;
}

/** Splits the agent's queries into new ones (reserved against the budget) and repeats. */
function reserveQueries(research: Research, queries: string[]): { unique: string[]; skipped: string[] } {
  const { state, asked, budget } = research;
  const unique: string[] = [];
  const skipped: string[] = [];
  for (const raw of queries) {
    if (state.searchesReserved >= budget.searches) break;
    const query = normalizeQuery(raw);
    const key = query.toLowerCase();
    if (!query) continue;
    if (asked.has(key)) {
      skipped.push(query);
    } else {
      asked.add(key);
      unique.push(query);
      // Reserve synchronously before any await, so parallel tool calls cannot exceed the cap.
      state.searchesReserved += 1;
    }
  }
  return { unique, skipped };
}

/** One search-tool call: runs the new queries, appends ranked sources and summarizes them for the agent. */
async function searchForAgent(research: Research, queries: string[]) {
  const { ctx, state, budget } = research;
  const { emit } = ctx;
  const remaining = budget.searches - state.searchesReserved;
  if (remaining <= 0) {
    return { queries: [], results: [], totalSources: state.sources.length, searchesRemaining: 0, message: "Search budget exhausted." };
  }
  const { unique, skipped } = reserveQueries(research, queries);
  if (!unique.length) {
    return {
      queries: [],
      skipped,
      results: [],
      totalSources: state.sources.length,
      searchesRemaining: remaining,
      message: "Those queries were already searched. Try a different angle.",
    };
  }

  emit("stage", {
    stage: "searching",
    detail: budget.detailed
      ? `Researching ${plural(unique.length, "query", "queries")} · ${searchCount(state)} of ${budget.searches} searches`
      : "Searching the web",
  });
  const { batches, errors } = await runSearches(ctx, state, unique, {
    count: budget.resultsPerQuery,
    concurrency: SEARCH_CONCURRENCY,
    onSettled: (completed) => emit("progress", { completed, total: unique.length }),
  });
  for (const error of errors) {
    log.warn("Research search failed", {
      code: error instanceof ApiError ? error.code : "INTERNAL",
      searchProvider: ctx.prepared.searchProvider,
    });
  }
  research.terminalError ??= errors.find((error) => !isSearchOutage(error));

  const added = appendSources(state, batches, budget.sources, budget.perSite);
  ctx.signal.throwIfAborted();
  const recent = state.searches
    .filter((trace) => !trace.read)
    .slice(-unique.length)
    .map((trace) => `${trace.query}: ${trace.status === "done" ? `${trace.results ?? 0} results` : trace.status}`);

  if (budget.detailed) {
    emit("stage", {
      stage: "searching",
      detail: `Found ${plural(state.sources.length, "source", "sources")} · ${searchCount(state)} searches`,
    });
  }
  return {
    queries: unique,
    skipped,
    // Whole results: an agent that cannot see the answer, or the link to open, searches again.
    results: added.map((source) => ({
      position: source.position,
      title: source.title,
      url: source.url,
      publishedAt: source.publishedAt,
      snippet: source.snippet,
    })),
    newSources: added.length,
    totalSources: state.sources.length,
    searchesRemaining: Math.max(0, budget.searches - searchCount(state)),
    recent,
    message:
      searchCount(state) >= budget.searches
        ? "Search budget exhausted. Stop searching and summarize coverage."
        : "Continue only if a material gap remains.",
  };
}

/** One read-tool call: reads an allowed page into the sources and gives the agent an excerpt. */
async function readForAgent(research: Research, url: string) {
  const { ctx, state } = research;
  if (!canReadPage(ctx, state, url)) {
    return { read: false, message: "Only links from the question or from the collected results can be read." };
  }
  const target = pageUrl(url);
  const known = state.sources.find((item) => item.content && pageUrl(item.url) === target);
  if (!known && state.pagesRead >= MAX_PAGE_READS) return { read: false, message: "Page budget exhausted. Do not read more pages." };
  const source = known ?? (await readPageInto(ctx, state, url));
  if (!source) return { read: false, message: "The page could not be read. Rely on the search results instead." };
  return {
    read: true,
    position: source.position,
    title: source.title,
    text: source.content ?? "",
    totalSources: state.sources.length,
  };
}

/** Adds the agent's token usage, cost and resolved model to the run. */
function recordAgentUsage(
  state: RunState,
  adapter: LlmAdapter,
  model: ModelInfo,
  steps: readonly (Parameters<LlmAdapter["stepUsage"]>[0] & { response: { modelId: string } })[],
): void {
  for (const step of steps) {
    const { costUsd, upstreamProvider } = adapter.stepUsage(step, model);
    state.promptTokens += step.usage.inputTokens ?? 0;
    state.completionTokens += step.usage.outputTokens ?? 0;
    state.costUsd += costUsd;
    state.resolvedModel = step.response.modelId || state.resolvedModel;
    state.upstreamProvider = upstreamProvider || state.upstreamProvider;
  }
}

/** Models found to refuse a forced tool call since this process started, so later runs skip the failed try. */
const freeToolChoice = new Set<string>();

/**
 * Research as an AI SDK tool loop: the model decides which searches to run within the budget; each
 * tool call appends ranked sources with stable citation numbers. The final answer is written
 * separately, so the streaming, citation and cost contract is the same for every mode.
 */
export async function runResearch(ctx: RunContext, state: RunState, budget: ResearchBudget): Promise<void> {
  const { prepared, signal, emit } = ctx;
  if (isFakeProviders()) {
    const fixtureQueries =
      budget.steps === 1
        ? [prepared.question || "fixture image question"]
        : fixtureResearchQueries(prepared.question);
    await retrieveSources(ctx, state, fixtureQueries, budget);
    return;
  }
  const research: Research = { ctx, state, budget, asked: new Set() };
  const adapter = llmAdapter(prepared.llm.provider);
  const many = budget.queriesPerCall > 1;

  const searchTool = tool({
    description: `Search the web with ${searchProviderName(prepared.searchProvider)}. ${
      many ? `Send one short keyword query, or up to ${budget.queriesPerCall} when the question has separate parts.` : "Use exactly one short keyword query."
    } Returns the new results and the total number of sources collected. The final writer sees the same sources.`,
    inputSchema: z.object({
      queries: z
        .array(z.string().min(2).max(180))
        .min(1)
        .max(budget.queriesPerCall)
        .describe(many ? `One search query, or up to ${budget.queriesPerCall} for separate parts of the question` : "One search query"),
    }),
    execute: ({ queries }) => searchForAgent(research, queries),
  });

  const readTool = tool({
    description: `Read one web page in full. Only links that appear in the user's question or in the search results collected so far can be read; at most ${MAX_PAGE_READS} pages per answer. Use it when a primary source needs more than its snippet. Returns its text.`,
    inputSchema: z.object({ url: z.string().min(8).max(2048).describe("A link from the question or from the collected results") }),
    execute: ({ url }) => readForAgent(research, url),
  });

  const newAgent = (forceSearch: boolean) => new ToolLoopAgent({
    ...callSettings(adapter, prepared.llm, "research"),
    model: adapter.model({ key: prepared.llmKey, apiModel: prepared.llm.apiModel, routing: prepared.routing }),
    instructions: budget.steps === 1 ? quickSearchPrompt(prepared.instructions) : researchAgentPrompt(prepared.instructions),
    tools: many ? { search: searchTool, read_page: readTool } : { search: searchTool },
    maxOutputTokens: budget.maxOutputTokens,
    toolChoice: "auto",
    // Per step, so the usage of finished steps is kept when research is cut short.
    onStepEnd: (step) => recordAgentUsage(state, adapter, prepared.llm, [step]),
    prepareStep: ({ stepNumber }) => (forceSearch && stepNumber === 0 ? { toolChoice: { type: "tool", toolName: "search" } } : {}),
    stopWhen: [
      isStepCount(budget.steps),
      () =>
        Boolean(research.terminalError) ||
        state.searchesReserved >= budget.searches ||
        state.sources.length >= budget.sources,
    ],
  });

  emit("stage", {
    stage: "searching",
    detail: budget.detailed ? `Researching with up to ${budget.searches} searches` : "Searching the web",
  });
  try {
    const request = researchRequest(askedQuestion(prepared), prepared.history, prepared.imageIds);
    const run = (forceSearch: boolean) =>
      newAgent(forceSearch).generate({ prompt: [userMessage(request, imageParts(prepared))], abortSignal: signal });
    if (freeToolChoice.has(prepared.llm.id)) await run(false);
    else {
      await run(true).catch((error) => {
        if (!isToolChoiceError(error)) throw error;
        freeToolChoice.add(prepared.llm.id);
        return run(false);
      });
    }
  } catch (error) {
    throw modelError(prepared.llm.provider, error, signal);
  }

  // A model left free to choose may not search at all: the question itself is searched then.
  if (!state.searchesReserved && prepared.question) await searchForAgent(research, [prepared.question]);
  if (research.terminalError) throw research.terminalError;
  if (!state.sources.length && state.searchFailures > 0) throw everySearchFailed(prepared.searchProvider);
}
