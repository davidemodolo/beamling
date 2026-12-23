import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_SCOPE, fitScope, focusChoices, normalizeSite, questionSites, scopeLabel } from "../../lib/search-scope";
import { braveQuery } from "../../lib/server/providers/brave";
import { searchQuery as deepSeekQuery } from "../../lib/server/providers/deepseek";
import { searchExa } from "../../lib/server/providers/exa";
import { FOCUS_SITES } from "../../lib/server/providers/scope";
import { searchTavily } from "../../lib/server/providers/tavily";
import { scopeNote } from "../../lib/server/prompts";
import { jsonResponse, mockFetch } from "../helpers";
import { configureUnitEnv, isApiError } from "./helpers";

configureUnitEnv();

test("sites are bare lower-case hostnames", () => {
  assert.equal(normalizeSite("https://www.Example.com/path?q=1"), "example.com");
  assert.equal(normalizeSite("docs.python.org/3/"), "docs.python.org");
  assert.equal(normalizeSite("xn--bcher-kva.example"), "xn--bcher-kva.example");
  for (const bad of ["localhost", "http://", "exa mple.com", "-a.com", "a..com", "example.com:8080", "javascript:alert(1)", ""]) {
    assert.equal(normalizeSite(bad), null, bad);
  }
});

test("site: and domain: tokens in a question become scope sites", () => {
  assert.deepEqual(questionSites("rust async site:github.com and domain:Docs.rs."), ["github.com", "docs.rs"]);
  assert.deepEqual(questionSites("website:nothing.com campsite:x.org"), []);
  assert.deepEqual(questionSites("site:not a domain"), []);
});

test("the scope pill names sites first, then time, then focus", () => {
  assert.equal(scopeLabel(DEFAULT_SCOPE), "Web");
  assert.equal(scopeLabel({ focus: "academic", sites: [] }), "Academic");
  assert.equal(scopeLabel({ focus: "web", sites: [], freshnessDays: 7 }), "Past week");
  assert.equal(scopeLabel({ focus: "news", sites: [], freshnessDays: 1 }), "News · Past day");
  assert.equal(scopeLabel({ focus: "web", sites: ["reddit.com", "hn.com"] }), "reddit.com +1");
});

test("news is offered only by the providers that can filter it", () => {
  for (const provider of ["tavily", "exa"] as const) assert.ok(focusChoices(provider).includes("news"), provider);
  for (const provider of ["brave", "deepseek"] as const) assert.ok(!focusChoices(provider).includes("news"), provider);
  const news = { focus: "news" as const, sites: ["bbc.com"], freshnessDays: 7 as const };
  assert.equal(fitScope(news, "exa"), news);
  assert.deepEqual(fitScope(news, "brave"), { ...news, focus: "web" });
});

test("prompts state the scope only when one is chosen", () => {
  assert.equal(scopeNote(DEFAULT_SCOPE), "");
  const note = scopeNote({ focus: "discussions", sites: ["reddit.com"], freshnessDays: 31 });
  assert.match(note, /focus: Discussions/);
  assert.match(note, /only these sites: reddit\.com/);
  assert.match(note, /time: past month/);
});

test("Brave limits sites with site: operators and keeps the query within its limits", () => {
  assert.equal(braveQuery("rust async", {}), "rust async");
  assert.equal(braveQuery("rust async", { sites: ["github.com", "docs.rs"] }), "rust async site:github.com OR site:docs.rs");
  assert.match(braveQuery("papers", { focus: "academic" }), /^papers site:arxiv\.org OR site:ncbi\.nlm\.nih\.gov/);
  assert.equal(braveQuery("x", { focus: "news" }), "x");
  const long = braveQuery(Array.from({ length: 200 }, (_, index) => `word${index}`).join(" "), { focus: "academic" });
  assert.ok(long.length <= 600);
  assert.ok(long.split(" ").length <= 75);
});

test("DeepSeek fits sites in its 128 characters and refuses the user's sites when they cannot fit", () => {
  const query = deepSeekQuery("rust async runtimes", { sites: ["github.com"], freshnessDays: 7 });
  assert.match(query, /^rust async runtimes site:github\.com after:\d{4}-\d{2}-\d{2}$/);
  const academic = deepSeekQuery("a question about proteins", { focus: "academic" });
  assert.ok(academic.length <= 128);
  assert.match(academic, /site:arxiv\.org/);
  const sites = ["averyveryverylongdomainname.example", "anotherveryverylongdomainname.example", "athirdveryverylongdomain.example"];
  assert.throws(() => deepSeekQuery("q", { sites }), isApiError("SCOPE_TOO_LONG", "deepseek"));
});

test("Tavily and Exa use their own domain and category fields", async (t) => {
  const bodies: Record<string, unknown>[] = [];
  mockFetch(t, (_url, init) => {
    bodies.push(JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>);
    return jsonResponse({ results: [] });
  });
  await searchTavily("tvly", "q", { count: 2, sites: ["reddit.com"] });
  await searchTavily("tvly", "q", { count: 2, focus: "news" });
  await searchExa("exa", "q", { count: 2, focus: "academic" });
  await searchExa("exa", "q", { count: 2, focus: "discussions" });
  await searchExa("exa", "q", { count: 2, focus: "academic", sites: ["arxiv.org"] });
  assert.deepEqual(bodies[0].include_domains, ["reddit.com"]);
  assert.equal(bodies[0].topic, "general");
  assert.equal(bodies[1].topic, "news");
  assert.equal(bodies[1].include_domains, undefined);
  assert.equal(bodies[2].category, "publication");
  assert.equal(bodies[2].includeDomains, undefined);
  assert.equal(bodies[3].category, undefined);
  assert.deepEqual(bodies[3].includeDomains, FOCUS_SITES.discussions);
  assert.deepEqual(bodies[4].includeDomains, ["arxiv.org"]);
});
