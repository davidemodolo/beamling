import { SEARCH_FOCUS, type ScopeFreshness, type SearchFocus, type SearchProvider } from "./contracts";

/** Where one question searches. Sites, when set, are the only sites searched. */
export interface SearchScope {
  focus: SearchFocus;
  sites: string[];
  /** An explicit time window; without one, recency is still detected from the question. */
  freshnessDays?: ScopeFreshness;
}

export const MAX_SCOPE_SITES = 5;
export const DEFAULT_SCOPE: SearchScope = { focus: "web", sites: [] };

export const FOCUS_LABELS: Record<SearchFocus, string> = {
  web: "Web",
  academic: "Academic",
  discussions: "Discussions",
  news: "News",
};

/** What a provider can focus on: Brave and DeepSeek have no filter for news. */
export const focusChoices = (provider: SearchProvider): SearchFocus[] =>
  SEARCH_FOCUS.filter((focus) => focus !== "news" || provider === "tavily" || provider === "exa");

/** The scope as this provider can apply it: a focus it does not have becomes the whole web. */
export const fitScope = (scope: SearchScope, provider: SearchProvider): SearchScope =>
  focusChoices(provider).includes(scope.focus) ? scope : { ...scope, focus: "web" };

export const FRESHNESS_LABELS: Record<ScopeFreshness, string> = {
  1: "Past day",
  7: "Past week",
  31: "Past month",
  365: "Past year",
};

// A lower-case hostname with a dot: labels of letters, digits and hyphens, punycode included.
const HOSTNAME = /^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

/** A site as the user typed it ("https://www.Example.com/path") as a bare hostname, or null. */
export function normalizeSite(value: string): string | null {
  const text = value.trim().toLowerCase();
  if (!text) return null;
  let host = text;
  if (/^[a-z][a-z0-9+.-]*:\/\//.test(text)) {
    try {
      host = new URL(text).hostname;
    } catch {
      return null;
    }
  } else {
    host = text.split(/[/?#]/, 1)[0];
  }
  host = host.replace(/^www\./, "").replace(/\.$/, "");
  return HOSTNAME.test(host) ? host : null;
}

export const isSiteName = (value: string): boolean => HOSTNAME.test(value);

/** Unique sites, in order, at most MAX_SCOPE_SITES. */
export function uniqueSites(sites: readonly string[]): string[] {
  return [...new Set(sites)].slice(0, MAX_SCOPE_SITES);
}

/** `site:example.com` and `domain:example.com` tokens in a question, as hostnames. */
export function questionSites(question: string): string[] {
  const sites: string[] = [];
  for (const match of question.matchAll(/(?<![\p{L}\p{N}])(?:site|domain):(\S+)/giu)) {
    const site = normalizeSite(match[1].replace(/[),.;!?]+$/, ""));
    if (site) sites.push(site);
  }
  return sites;
}

/** The pill's text: the sites, else the time window, else the focus. */
export function scopeLabel(scope: SearchScope): string {
  if (scope.sites.length) return scope.sites.length > 1 ? `${scope.sites[0]} +${scope.sites.length - 1}` : scope.sites[0];
  const focus = FOCUS_LABELS[scope.focus];
  if (scope.freshnessDays) return scope.focus === "web" ? FRESHNESS_LABELS[scope.freshnessDays] : `${focus} · ${FRESHNESS_LABELS[scope.freshnessDays]}`;
  return focus;
}

export const isDefaultScope = (scope: SearchScope): boolean => scope.focus === "web" && !scope.sites.length && !scope.freshnessDays;
