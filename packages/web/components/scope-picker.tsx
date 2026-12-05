"use client";

import { useState } from "react";
import { ComposerPicker, usePickerClose } from "./composer-picker";
import { SCOPE_FRESHNESS_DAYS, SEARCH_FOCUS, isSearchFocus } from "@/lib/contracts";
import {
  FOCUS_LABELS,
  FRESHNESS_LABELS,
  MAX_SCOPE_SITES,
  normalizeSite,
  scopeLabel,
  uniqueSites,
  type SearchScope,
} from "@/lib/search-scope";

const ANY_TIME = "time:any";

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

function SitesField({ sites, onApply }: { sites: string[]; onApply: (sites: string[]) => void }) {
  const close = usePickerClose();
  const [text, setText] = useState(sites.join(", "));
  const [error, setError] = useState("");
  const apply = () => {
    const parsed = parseSites(text);
    if ("error" in parsed) setError(parsed.error);
    else {
      onApply(parsed.sites);
      close();
    }
  };
  return (
    <div className="scope-sites">
      <label htmlFor="scope-sites">Only these sites</label>
      <div className="scope-sites-row">
        <input
          id="scope-sites"
          value={text}
          placeholder="example.com, other.org"
          autoComplete="off"
          spellCheck={false}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "scope-sites-error" : undefined}
          onChange={(event) => {
            setText(event.target.value);
            setError("");
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              apply();
            }
          }}
        />
        <button type="button" className="btn btn-secondary btn-sm" onClick={apply}>
          Apply
        </button>
      </div>
      {error ? (
        <span id="scope-sites-error" className="scope-sites-error" role="alert">
          {error}
        </span>
      ) : null}
    </div>
  );
}

/** The third composer pill: what kind of source, which time window and which sites to search. */
export function ScopePicker({ scope, onChange }: { scope: SearchScope; onChange: (scope: SearchScope) => void }) {
  return (
    <ComposerPicker
      label="Search scope"
      title="Where the next answer searches"
      icon="globe"
      display={scopeLabel(scope)}
      value={[`focus:${scope.focus}`, scope.freshnessDays ? `time:${scope.freshnessDays}` : ANY_TIME]}
      onChange={(next) => {
        const [kind, choice] = next.split(":");
        if (kind === "focus" && isSearchFocus(choice)) onChange({ ...scope, focus: choice });
        if (kind === "time") {
          const days = SCOPE_FRESHNESS_DAYS.find((value) => String(value) === choice);
          onChange({ ...scope, freshnessDays: days });
        }
      }}
      groups={[
        { label: "Focus", options: SEARCH_FOCUS.map((focus) => ({ value: `focus:${focus}`, label: FOCUS_LABELS[focus] })) },
        {
          label: "Time",
          options: [
            { value: ANY_TIME, label: "Any time" },
            ...SCOPE_FRESHNESS_DAYS.map((days) => ({ value: `time:${days}`, label: FRESHNESS_LABELS[days] })),
          ],
        },
      ]}
      footer={<SitesField sites={scope.sites} onApply={(sites) => onChange({ ...scope, sites })} />}
    />
  );
}
