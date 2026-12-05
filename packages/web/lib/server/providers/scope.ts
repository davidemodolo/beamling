import type { SearchFocus } from "../../contracts";
import type { SearchOptions } from "./shared";

/** Sites searched for a focus when the provider has no native filter for it. Ordered by priority. */
export const FOCUS_SITES: Partial<Record<SearchFocus, readonly string[]>> = {
  academic: [
    "arxiv.org",
    "ncbi.nlm.nih.gov",
    "semanticscholar.org",
    "nature.com",
    "sciencedirect.com",
    "springer.com",
    "jstor.org",
    "acm.org",
    "ieee.org",
    "researchgate.net",
  ],
  discussions: ["reddit.com", "news.ycombinator.com", "stackexchange.com", "stackoverflow.com", "lobste.rs"],
  video: ["youtube.com", "vimeo.com"],
};

/** The sites a search is limited to: the user's, else the focus's own list, else none. */
export function scopeSites(options: Pick<SearchOptions, "focus" | "sites">): readonly string[] {
  if (options.sites?.length) return options.sites;
  return options.focus ? (FOCUS_SITES[options.focus] ?? []) : [];
}

/** Sites as query operators, the form Brave and DeepSeek document: `site:a OR site:b`. */
export const siteOperators = (sites: readonly string[]): string => sites.map((site) => `site:${site}`).join(" OR ");
