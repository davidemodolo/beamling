"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ComposerPicker, modelPickerGroups } from "./composer-picker";
import { Icon } from "./ui/icon";
import { SCOPE_FRESHNESS_DAYS } from "@/lib/contracts";
import { useOutsidePointer } from "@/lib/hooks/use-outside-pointer";
import { SEARCH_PROVIDERS } from "@/lib/provider-catalog";
import {
  DEFAULT_SCOPE,
  FOCUS_LABELS,
  FRESHNESS_LABELS,
  MAX_SCOPE_SITES,
  focusChoices,
  isDefaultScope,
  normalizeSite,
  scopeLabel,
  uniqueSites,
  type SearchScope,
} from "@/lib/search-scope";
import type { SearchProvider } from "@/lib/types";

interface AnswerOptionsProps {
  /** Providers with a saved key; the others are listed but marked. */
  keyedProviders: ReadonlySet<string>;
  model: string;
  /** Saves the model as the account default: the server reads it from settings. */
  onModelChange: (model: string) => void;
  /** Opens the full model list in Settings. */
  onMoreModels: () => void;
  searchProvider: SearchProvider;
  onSearchProviderChange: (provider: SearchProvider) => void;
  /** Where the next answer searches; per question, like the search provider. */
  scope: SearchScope;
  onScopeChange: (scope: SearchScope) => void;
}

/** Sites as typed ("a.com, https://b.org/x") as hostnames, or an error to show. */
function parseSites(text: string): { sites: string[] } | { error: string } {
  const parts = text.split(/[\s,]+/).filter(Boolean);
  const sites: string[] = [];
  for (const part of parts) {
    const site = normalizeSite(part);
    if (!site) return { error: `"${part}" is not a domain name.` };
    sites.push(site);
  }
  if (new Set(sites).size > MAX_SCOPE_SITES) return { error: `At most ${MAX_SCOPE_SITES} sites.` };
  return { sites: uniqueSites(sites) };
}

/** One choice as a row of chips: native radios, so arrow keys and screen readers work as usual. */
function ChipGroup<T extends string | number>({
  legend,
  name,
  options,
  value,
  onChange,
}: {
  legend: string;
  name: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <fieldset className="scope-group">
      <legend>{legend}</legend>
      <div className="scope-chips">
        {options.map((option) => (
          <label key={option.value} className="scope-chip">
            <input type="radio" name={name} checked={option.value === value} onChange={() => onChange(option.value)} />
            <span>{option.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

const TIME_OPTIONS = [
  { value: 0, label: "Any time" },
  ...SCOPE_FRESHNESS_DAYS.map((days) => ({ value: days as number, label: FRESHNESS_LABELS[days] })),
];

function OptionsPanel({
  id,
  onClose,
  keyedProviders,
  model,
  onModelChange,
  onMoreModels,
  searchProvider,
  onSearchProviderChange,
  scope,
  onScopeChange: onChange,
}: AnswerOptionsProps & { id: string; onClose: () => void }) {
  const [text, setText] = useState(scope.sites.join(", "));
  const [error, setError] = useState("");
  const applySites = () => {
    const parsed = parseSites(text);
    if ("error" in parsed) setError(parsed.error);
    else onChange({ ...scope, sites: parsed.sites });
  };
  return (
    <div
      id={id}
      className="composer-picker-menu scope-panel"
      role="dialog"
      aria-label="Answer options"
      onKeyDown={(event) => {
        // An open list inside takes the first Escape.
        if (event.key === "Escape" && !event.defaultPrevented) {
          event.preventDefault();
          onClose();
        }
      }}
    >
      <div className="scope-group">
        <div className="scope-legend">Model</div>
        <ComposerPicker
          label="Model"
          title="Model, saved as your default"
          icon="brain"
          value={model}
          onChange={onModelChange}
          groups={modelPickerGroups(keyedProviders, model)}
        />
        <button type="button" className="btn btn-ghost btn-sm" onClick={onMoreModels}>
          More models
        </button>
      </div>
      <div className="scope-group">
        <div className="scope-legend">Search provider</div>
        <ComposerPicker
          label="Search provider"
          title="Search provider for the next answer"
          icon="search"
          value={searchProvider}
          onChange={(next) => {
            const provider = SEARCH_PROVIDERS.find((option) => option.id === next);
            if (provider) onSearchProviderChange(provider.id);
          }}
          groups={[
            {
              options: SEARCH_PROVIDERS.map((provider) => ({
                value: provider.id,
                label: provider.name,
                note: keyedProviders.has(provider.id) ? undefined : "no key",
              })),
            },
          ]}
        />
      </div>
      <ChipGroup
        legend="Sources"
        name={`${id}-focus`}
        options={focusChoices(searchProvider).map((focus) => ({ value: focus, label: FOCUS_LABELS[focus] }))}
        value={scope.focus}
        onChange={(focus) => onChange({ ...scope, focus })}
      />
      <ChipGroup
        legend="Time"
        name={`${id}-time`}
        options={TIME_OPTIONS}
        value={scope.freshnessDays ?? 0}
        onChange={(days) => onChange({ ...scope, freshnessDays: SCOPE_FRESHNESS_DAYS.find((value) => value === days) })}
      />
      <div className="scope-sites">
        <label htmlFor={`${id}-sites`}>Only these sites</label>
        <div className="scope-sites-row">
          <input
            id={`${id}-sites`}
            value={text}
            placeholder="example.com, other.org"
            autoComplete="off"
            spellCheck={false}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${id}-sites-error` : undefined}
            onChange={(event) => {
              setText(event.target.value);
              setError("");
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                applySites();
              }
            }}
          />
          <button type="button" className="btn btn-secondary btn-sm" onClick={applySites}>
            Apply
          </button>
        </div>
        {error ? (
          <span id={`${id}-sites-error`} className="scope-sites-error" role="alert">
            {error}
          </span>
        ) : null}
      </div>
      {isDefaultScope(scope) ? null : (
        <button
          type="button"
          className="btn btn-ghost btn-sm scope-reset"
          onClick={() => {
            setText("");
            onChange(DEFAULT_SCOPE);
          }}
        >
          Reset filters
        </button>
      )}
    </div>
  );
}

/** Model, search provider and search filters in one panel. The button sums up the filters, when there are any. */
export function AnswerOptions(props: AnswerOptionsProps) {
  const { scope } = props;
  const id = useId();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const filtered = !isDefaultScope(scope);
  const summary = filtered ? scopeLabel(scope) : "Options";
  useOutsidePointer(open, rootRef, () => setOpen(false));
  useEffect(() => {
    if (open) rootRef.current?.querySelector<HTMLButtonElement>(".scope-panel button")?.focus();
  }, [open]);
  const close = () => {
    setOpen(false);
    buttonRef.current?.focus();
  };

  return (
    <div className="composer-picker scope-picker" ref={rootRef}>
      <button
        ref={buttonRef}
        type="button"
        className={`composer-picker-button${filtered ? " is-set" : ""}`}
        title="Model, search provider and filters"
        aria-label={filtered ? `Options: ${summary}` : undefined}
        aria-expanded={open}
        aria-controls={open ? `${id}-panel` : undefined}
        onClick={() => (open ? close() : setOpen(true))}
      >
        <Icon name="filter" size={14} />
        <span className="composer-picker-value">{summary}</span>
      </button>
      {open ? <OptionsPanel {...props} id={`${id}-panel`} onClose={close} /> : null}
    </div>
  );
}
