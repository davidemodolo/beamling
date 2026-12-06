"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useOutsidePointer } from "./composer-picker";
import { Icon } from "./ui/icon";
import { SCOPE_FRESHNESS_DAYS, SEARCH_FOCUS } from "@/lib/contracts";
import {
  DEFAULT_SCOPE,
  FOCUS_LABELS,
  FRESHNESS_LABELS,
  MAX_SCOPE_SITES,
  isDefaultScope,
  normalizeSite,
  scopeLabel,
  uniqueSites,
  type SearchScope,
} from "@/lib/search-scope";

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

const FOCUS_OPTIONS = SEARCH_FOCUS.map((focus) => ({ value: focus, label: FOCUS_LABELS[focus] }));
const TIME_OPTIONS = [
  { value: 0, label: "Any time" },
  ...SCOPE_FRESHNESS_DAYS.map((days) => ({ value: days as number, label: FRESHNESS_LABELS[days] })),
];

function ScopePanel({ id, scope, onChange, onClose }: { id: string; scope: SearchScope; onChange: (scope: SearchScope) => void; onClose: () => void }) {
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
      aria-label="Search filters"
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          onClose();
        }
      }}
    >
      <ChipGroup legend="Sources" name={`${id}-focus`} options={FOCUS_OPTIONS} value={scope.focus} onChange={(focus) => onChange({ ...scope, focus })} />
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

/** Search filters for the next answer: an icon until a filter is set, then a short summary of it. */
export function ScopePicker({ scope, onChange }: { scope: SearchScope; onChange: (scope: SearchScope) => void }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const filtered = !isDefaultScope(scope);
  const summary = filtered ? scopeLabel(scope) : "";
  useOutsidePointer(open, rootRef, () => setOpen(false));
  useEffect(() => {
    if (open) rootRef.current?.querySelector<HTMLInputElement>("input:checked")?.focus();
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
        className={`composer-picker-button${filtered ? " is-set" : " is-compact"}`}
        title="Search filters for the next answer"
        aria-label={filtered ? `Search filters: ${summary}` : "Search filters"}
        aria-expanded={open}
        aria-controls={open ? `${id}-panel` : undefined}
        onClick={() => (open ? close() : setOpen(true))}
      >
        <Icon name="filter" size={14} />
        {filtered ? <span className="composer-picker-value">{summary}</span> : null}
      </button>
      {open ? <ScopePanel id={`${id}-panel`} scope={scope} onChange={onChange} onClose={close} /> : null}
    </div>
  );
}
