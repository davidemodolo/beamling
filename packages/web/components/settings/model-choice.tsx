"use client";

import { useState } from "react";
import { useModels } from "@/lib/hooks/use-models";
import { modelId, modelInfo, modelProvider, parseModelId, suggestedModels, type ModelInfo, type ProviderInfo } from "@/lib/provider-catalog";
import type { LlmProvider } from "@/lib/contracts";
import { plural } from "@/lib/utils";

const MAX_RESULTS = 100;

const usd = (value: number) => `$${Number(value.toFixed(3))}`;

function details(model: ModelInfo): string {
  const price = model.price && !model.free ? `${usd(model.price.input)} in · ${usd(model.price.output)} out` : "";
  return [model.vision ? "" : "text only", price].filter(Boolean).join(" · ");
}

/** Models whose name or id contains every word typed. */
function matching(models: readonly ModelInfo[], query: string): ModelInfo[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return models.filter((model) => {
    const text = `${model.name} ${model.apiModel}`.toLowerCase();
    return words.every((word) => text.includes(word));
  });
}

/** One provider's models: the suggested ones, a search over all of them, or a name typed exactly. */
export function ModelChoice({
  provider,
  allowed,
  value,
  onPick,
}: {
  provider: ProviderInfo & { id: LlmProvider };
  /** The only models the account may use, when known. */
  allowed?: ReadonlySet<string>;
  value: string;
  onPick: (id: string, name: string) => void;
}) {
  const [query, setQuery] = useState("");
  const typed = query.trim();
  // Aliases such as `~vendor/model-latest` follow releases and are not in the account's list.
  const models = useModels().filter(
    (model) => model.provider === provider.id && (!allowed || allowed.has(model.apiModel) || model.apiModel.startsWith("~")),
  );
  const current = modelProvider(value) === provider.id ? modelInfo(value) : undefined;
  const suggested = suggestedModels(provider.id);
  const found = typed ? matching(models, typed) : suggested;
  const shown = found.slice(0, MAX_RESULTS);
  if (!typed && current && !shown.some((model) => model.id === current.id)) shown.unshift(current);

  const exactId = modelId(provider.id, typed);
  const exact = typed && parseModelId(exactId)?.provider === provider.id && !models.some((model) => model.apiModel === typed);
  const searchId = `${provider.id}-model-search`;

  return (
    <fieldset className="choice-list">
      <legend>Model</legend>
      <div className="model-search">
        <label className="sr-only" htmlFor={searchId}>
          Search {provider.name} models
        </label>
        <input
          id={searchId}
          type="search"
          className="input"
          value={query}
          placeholder={models.length ? `Search ${models.length} models or type an exact name` : "Type an exact model name"}
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>
      <div className="model-list" key={typed}>
        {typed ? null : <p className="model-list-title">Suggested</p>}
        {shown.map((model) => (
          <label className="choice" key={model.id} title={model.apiModel}>
            <input
              type="radio"
              name="llm-model"
              value={model.id}
              checked={value === model.id}
              onChange={() => onPick(model.id, model.name)}
            />
            <span className="choice-name">{model.name}</span>
            <small>{details(model)}</small>
          </label>
        ))}
        {exact ? (
          <label className="choice">
            <input type="radio" name="llm-model" value={exactId} checked={value === exactId} onChange={() => onPick(exactId, typed)} />
            <span className="choice-name">Use “{typed}”</span>
            <small>not in the list</small>
          </label>
        ) : null}
      </div>
      <p className="hint" role="status">
        {typed && !found.length
          ? "No model matches."
          : found.length > shown.length
            ? `Showing ${MAX_RESULTS} of ${plural(found.length, "model", "models")}. Add a word to narrow it down.`
            : "List prices per million tokens, from models.dev."}
      </p>
    </fieldset>
  );
}
