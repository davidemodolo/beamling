"use client";

import { useId, useRef, useState } from "react";
import { useModels } from "@/lib/hooks/use-models";
import { useOutsidePointer } from "@/lib/hooks/use-outside-pointer";
import { llmModelName, modelInfo, providerInfo, searchProviderName } from "@/lib/provider-catalog";
import { FOCUS_LABELS } from "@/lib/search-scope";
import type { SearchFocus, SearchProvider, Usage } from "@/lib/types";
import { dateTime, formatCost, formatNumber, plural } from "@/lib/utils";
import { Icon } from "./ui/icon";

interface AnswerInfoProps {
  selected?: string;
  searchProvider?: SearchProvider;
  searchFocus?: SearchFocus;
  usage?: Usage;
  createdAt: string;
}

/** The "i" under an answer: model, search, cost, tokens, time taken and date. Closed it stays in the page, for print. */
export function AnswerInfo({ selected, searchProvider, searchFocus, usage, createdAt }: AnswerInfoProps) {
  useModels();
  const id = useId();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  useOutsidePointer(open, rootRef, () => setOpen(false));

  const model = selected ? modelInfo(selected) : undefined;
  const reportsCost = model ? providerInfo(model.provider)?.reportsCost : false;
  const ranAs = [usage?.resolvedModel, usage?.upstreamProvider ? `hosted by ${usage.upstreamProvider}` : null].filter(Boolean).join(", ");
  const search = [
    searchProvider ? searchProviderName(searchProvider) : null,
    searchFocus && searchFocus !== "web" ? FOCUS_LABELS[searchFocus] : null,
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <div
      className="answer-info"
      ref={rootRef}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !open) return;
        setOpen(false);
        buttonRef.current?.focus();
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        className="btn btn-ghost btn-icon btn-sm"
        aria-label="Answer details"
        title="Answer details"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
      >
        <Icon name="info" size={15} />
      </button>
      <dl id={id} className="meta" data-open={open || undefined}>
        {selected ? (
          <div>
            <dt>Model</dt>
            <dd>
              {llmModelName(selected)}
              {ranAs ? <small>{ranAs}</small> : null}
            </dd>
          </div>
        ) : null}
        {search ? (
          <div>
            <dt>Search</dt>
            <dd>{search}</dd>
          </div>
        ) : null}
        {usage ? (
          <>
            <div>
              <dt>Cost</dt>
              <dd>
                {formatCost(usage.costUsd + (usage.searchCostUsd ?? 0))}
                <small>
                  generation {formatCost(usage.costUsd)} ({reportsCost ? "reported" : "estimated"})
                </small>
                {usage.searchCostUsd != null ? (
                  <small>
                    {plural(usage.searchRequests ?? 0, "search", "searches")} {formatCost(usage.searchCostUsd)} (estimated)
                  </small>
                ) : null}
              </dd>
            </div>
            <div>
              <dt>Tokens</dt>
              <dd>
                {formatNumber(usage.tokensIn)} in, {formatNumber(usage.tokensOut)} out
              </dd>
            </div>
          </>
        ) : null}
        {usage?.latencyMs ? (
          <div>
            <dt>Time</dt>
            <dd>{(usage.latencyMs / 1000).toFixed(1)} s</dd>
          </div>
        ) : null}
        <div>
          <dt>Date</dt>
          <dd>
            <time dateTime={createdAt}>{dateTime(createdAt)}</time>
          </dd>
        </div>
      </dl>
    </div>
  );
}
