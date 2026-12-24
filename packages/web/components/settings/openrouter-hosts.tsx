"use client";

import { useState } from "react";
import { Icon } from "@/components/ui/icon";
import { errorMessage } from "@/lib/api";
import { DEFAULT_ROUTING, MAX_ROUTING_HOSTS, type OpenRouterRouting } from "@/lib/contracts";
import type { OpenRouterHost } from "@/lib/types";
import { plural } from "@/lib/utils";

const RULES: { value: OpenRouterRouting["hosts"]; label: string }[] = [
  { value: "any", label: "Any host" },
  { value: "only", label: "Only these" },
  { value: "except", label: "All except" },
];

const countries = new Intl.DisplayNames(["en"], { type: "region" });

function country(code: string): string {
  try {
    return countries.of(code) ?? code;
  } catch {
    return code;
  }
}

function location(host: OpenRouterHost): string {
  const servers = host.datacenters.length ? `servers in ${host.datacenters.map(country).join(", ")}` : "server location not stated";
  return host.headquarters ? `Based in ${country(host.headquarters)}, ${servers}` : servers;
}

function summary({ europe, hosts, list }: OpenRouterRouting): string {
  const rule = hosts === "any" || !list.length ? "" : `${hosts === "only" ? "only" : "all except"} ${plural(list.length, "host", "hosts")}`;
  return [europe ? "Europe" : "", rule].filter(Boolean).join(", ") || "any host";
}

/** Where OpenRouter may run models: its EU address, and which of its hosts. */
export function OpenRouterHosts({
  routing,
  hosts,
  onSave,
}: {
  routing: OpenRouterRouting;
  /** Null while loading. */
  hosts: OpenRouterHost[] | null;
  onSave: (routing: OpenRouterRouting) => Promise<unknown>;
}) {
  const [draft, setDraft] = useState(routing);
  const [query, setQuery] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const picked = new Set(draft.list);
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = (hosts ?? []).filter((host) => {
    const text = `${host.name} ${location(host)}`.toLowerCase();
    return words.every((word) => text.includes(word));
  });
  const changed = JSON.stringify(draft) !== JSON.stringify(routing);

  const change = (patch: Partial<OpenRouterRouting>) => {
    setDraft((current) => ({ ...current, ...patch }));
    setError("");
  };
  const toggle = (slug: string) => change({ list: picked.has(slug) ? draft.list.filter((item) => item !== slug) : [...draft.list, slug] });

  const save = async () => {
    if (draft.hosts === "only" && !draft.list.length) {
      setError("Pick at least one host.");
      return;
    }
    if (draft.list.length > MAX_ROUTING_HOSTS) {
      setError(`Pick at most ${MAX_ROUTING_HOSTS} hosts.`);
      return;
    }
    const next = draft.hosts === "any" ? { ...DEFAULT_ROUTING, europe: draft.europe } : draft;
    setPending(true);
    try {
      await onSave(next);
      setDraft(next);
    } catch (cause) {
      setError(errorMessage(cause, "Could not save"));
    } finally {
      setPending(false);
    }
  };

  return (
    <details className="host-rules">
      <summary>
        Where models run <span>{summary(routing)}</span>
      </summary>
      <div className="host-rules-body">
        <label className="choice">
          <input type="checkbox" checked={draft.europe} onChange={(event) => change({ europe: event.target.checked })} />
          <span className="choice-name">Europe only</span>
        </label>
        <p className="hint">
          Uses OpenRouter&apos;s EU address, which some accounts cannot use and which offers fewer models.{" "}
          <a className="host-rules-link" href="https://openrouter.ai/docs/guides/features/in-region-routing" target="_blank" rel="noopener noreferrer">
            How it works <Icon name="external" size={11} />
          </a>
        </p>
        <div className="segmented" role="group" aria-label="Hosts">
          {RULES.map(({ value, label }) => (
            <button key={value} type="button" aria-pressed={draft.hosts === value} onClick={() => change({ hosts: value })}>
              {label}
            </button>
          ))}
        </div>
        {draft.hosts === "any" ? null : hosts === null ? (
          <p className="hint">Loading hosts…</p>
        ) : !hosts.length ? (
          <p className="hint">OpenRouter&apos;s host list could not be read. Try again later.</p>
        ) : (
          <>
            <input
              type="search"
              className="input"
              aria-label="Search hosts"
              placeholder="Search by name or country"
              value={query}
              autoComplete="off"
              onChange={(event) => setQuery(event.target.value)}
            />
            <div className="host-list" role="group" aria-label={draft.hosts === "only" ? "Hosts to use" : "Hosts to avoid"} tabIndex={0}>
              {shown.map((host) => (
                <label className="choice" key={host.slug}>
                  <input type="checkbox" checked={picked.has(host.slug)} onChange={() => toggle(host.slug)} />
                  <span className="choice-name">
                    {host.name}
                    <small>{location(host)}</small>
                  </span>
                </label>
              ))}
              {shown.length ? null : <p className="hint">No host matches.</p>}
            </div>
            <p className="hint">Locations are what each host tells OpenRouter. They do not guarantee where a request runs.</p>
          </>
        )}
        {error ? (
          <p className="validation-err" role="alert">
            <Icon name="alert" size={12} /> {error}
          </p>
        ) : null}
        <div>
          <button type="button" className="btn btn-primary btn-sm" disabled={!changed || pending} onClick={() => void save()}>
            Save hosts
          </button>
        </div>
      </div>
    </details>
  );
}
