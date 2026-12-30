import { ApiError } from "../http";
import type { CredentialProvider, SearchProvider } from "../../contracts";
import { providerName } from "../../provider-catalog";
import { messageText, type ChatMessage, type ChatPurpose, type ChatResult } from "./llm";
import type { OpenRouterAccount } from "../../types";
import type { ReadPage } from "../page-reader";
import { SafeFetchError } from "../safe-fetch";
import type { RetrievedSource, SearchOptions } from "./shared";

// Fixture switches for tests: put the marker in the question.
const BROKEN_PLAN = "[fixture:broken-plan]";
const BAD_FIRST_PLAN = "[fixture:bad-plan]";
const PARTIAL_SEARCH = "[fixture:partial-search]";
const FAILING_QUERY = "fixture failing search";
const SLOW_SEARCH = "[fixture:slow-search]";
const HANGING_QUERY = "fixture hanging search";
const VISUALS = "[fixture:visuals]";
const IMAGES = "[fixture:images]";

/** Fixture pictures: the first source's loads, the second's fails. */
const FIXTURE_IMAGE_URL = "https://example.org/beamling-overview.png";
const BROKEN_IMAGE_URL = "https://example.net/beamling-missing.png";
const FIXTURE_PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAGAAAAA8CAIAAAAWtijjAAAAhElEQVR42u3ZMQ0AIAwEwDrCAJ6wiRccMCGhLF3gkp8/6W2fxp49TRsrzas9AQgQIECAAAECBAgQIEAFQD8ff9MDCBAgQIAAAQIECBAgQBVAxqo1DwgQIECAAAECBAgQIH8xax4QIECAAAECBAgQIED+YsYqIECAAAECBAgQIECAABX0HOv7sQpaW806AAAAAElFTkSuQmCC";

/** The bytes of a fixture picture, or null for any other URL (the route then fails as for a broken host). */
export function fakeImage(url: string): Uint8Array | null {
  return url === FIXTURE_IMAGE_URL ? Uint8Array.from(Buffer.from(FIXTURE_PNG, "base64")) : null;
}

/** Appended with [fixture:images]: a picture that loads and one that fails. */
const IMAGES_CONTENT = "\n\n![Fixture picture](source:1)\n\nA closing line after the pictures [1].\n\n![Missing picture](source:2)";

/** Closes every answer: a passage of the first source, and one the second does not contain. */
const EVIDENCE_CONTENT = "\n\n<evidence>\n[1a] A concise overview of\n[1b] This fixture source is used when BEAMLING_FAKE_PROVIDERS=1.\n[1c] fixture source is used\n[2a] An invented passage that no source contains.\n</evidence>";

/** Appended with [fixture:visuals]: a code block, two charts, a diagram, a broken chart and a document. */
const VISUALS_CONTENT = [
  "",
  "```ts",
  "const answer: number = 42; // fixture",
  "```",
  "",
  "```chart",
  '{"type":"bar","title":"Fixture chart","x":"year","series":[{"key":"value","label":"Value"}],"data":[{"year":"2024","value":3},{"year":"2025","value":5}]}',
  "```",
  "",
  "```chart",
  '{"type":"bar","horizontal":true,"stacked":true,"title":"Fixture stack","x":"name","series":[{"key":"a"},{"key":"b"}],"data":[{"name":"First","a":1,"b":2},{"name":"Second","a":3,"b":1}]}',
  "```",
  "",
  "```mermaid",
  "flowchart LR",
  "  A[Question] --> B[Sources] --> C[Answer]",
  "```",
  "",
  "```chart",
  '{"type":"bar","data":"not a chart"}',
  "```",
  "",
  '<document title="Fixture plan">',
  "# Fixture plan",
  "",
  "A plan built from the overview [1].",
  "",
  "## Steps",
  "",
  "1. First step from the overview [1]",
  "   - A detail under it",
  "",
  "2. Second step",
  "",
  "### Checks",
  "",
  "- [x] Sources read",
  "</document>",
].join("\n");

function delay(ms: number): number {
  return Number(process.env.BEAMLING_FAKE_DELAY_MS ?? ms);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, delay(ms)));
}

function aborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
}

export async function fakeValidateKey(key: string, provider: CredentialProvider): Promise<void> {
  await sleep(20);
  if (!key.startsWith("test-")) {
    throw new ApiError("CREDENTIAL_INVALID", "Fixture providers accept keys that start with test-.", 400, provider);
  }
}

export function fakeOpenRouterAccount(): OpenRouterAccount {
  return {
    allowed: null,
    hosts: [
      { slug: "fixture-eu", name: "Fixture Europe", headquarters: "DE", datacenters: ["DE", "FI"] },
      { slug: "fixture-us", name: "Fixture America", headquarters: "US", datacenters: [] },
    ],
  };
}

export async function fakeSearch(
  provider: SearchProvider,
  query: string,
  options: Pick<SearchOptions, "count" | "signal" | "focus" | "sites">,
): Promise<RetrievedSource[]> {
  const { count, signal } = options;
  await sleep(30);
  aborted(signal);
  if (query.includes(HANGING_QUERY)) {
    // Never answers; only an abort ends it.
    await new Promise((_, reject) =>
      signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true }),
    );
  }
  if (query.includes(FAILING_QUERY)) {
    throw new ApiError("PROVIDER_UNAVAILABLE", `${providerName(provider)} is temporarily unavailable.`, 502, provider);
  }
  if (/\bno sources\b/i.test(query)) return [];
  // The scope is echoed into the titles, so tests can see what the provider received.
  const scope = [options.focus && options.focus !== "web" ? options.focus : "", ...(options.sites ?? [])].filter(Boolean).join(", ");
  if (scope) query = `${query} [${scope}]`;
  const base: RetrievedSource[] = [
    {
      title: `${query}: overview`,
      url: "https://example.org/beamling-overview",
      domain: "example.org",
      snippet: `A concise overview of ${query}. This fixture source is used when BEAMLING_FAKE_PROVIDERS=1.`,
      publishedAt: "2026-10-01T00:00:00.000Z",
      imageUrl: FIXTURE_IMAGE_URL,
    },
    {
      title: `${query}: recent developments`,
      url: "https://example.net/beamling-recent",
      domain: "example.net",
      snippet: `Recent reporting about ${query}, including dates and figures for end-to-end testing.`,
      publishedAt: "2026-10-10T00:00:00.000Z",
      imageUrl: BROKEN_IMAGE_URL,
    },
    {
      title: `${query}: limitations`,
      url: "https://example.com/beamling-limits",
      domain: "example.com",
      snippet: `Known limitations and competing interpretations relevant to ${query}.`,
      publishedAt: "2026-09-15T00:00:00.000Z",
    },
    {
      title: `${query}: primary source`,
      url: "https://example.edu/beamling-primary",
      domain: "example.edu",
      snippet: `Primary-source material supporting the answer about ${query}.`,
      publishedAt: "2026-08-20T00:00:00.000Z",
    },
  ];
  return base.slice(0, Math.max(1, Math.min(count, base.length)));
}

function result(content: string, usage: ChatResult["usage"]): ChatResult {
  return { content, model: "deepseek/deepseek-v4.1-flash", provider: "fixture", finishReason: "stop", usage };
}

/** The Deeper fixture's searches; a slow-search question hangs on the third until research is cut. */
export function fixtureResearchQueries(question: string): string[] {
  const queries = ["fixture deeper overview", "fixture deeper developments", "fixture deeper limitations"];
  if (question.includes(SLOW_SEARCH)) queries[2] = HANGING_QUERY;
  return queries;
}

/** A page read without the network. Links whose path contains "unreadable" fail. */
export async function fakeReadPage(url: string, signal?: AbortSignal): Promise<ReadPage> {
  await sleep(20);
  aborted(signal);
  if (url.includes("unreadable")) throw new SafeFetchError("status 404");
  return {
    url,
    title: "Fixture page",
    text: `## Fixture page\n\nThe full text of ${url}, read for this answer when BEAMLING_FAKE_PROVIDERS=1.`,
    publishedAt: "2026-11-01",
  };
}

function planJson(question: string): string {
  const queries = ["fixture topic overview", "fixture recent developments", "fixture limitations"];
  if (question.includes(PARTIAL_SEARCH)) queries[2] = FAILING_QUERY;
  if (question.includes(SLOW_SEARCH)) queries[2] = HANGING_QUERY;
  return JSON.stringify({ subqueries: queries.map((query) => ({ query, intent: "fixture" })) });
}

export async function fakeChat(options: {
  purpose: ChatPurpose;
  messages: ChatMessage[];
  signal?: AbortSignal;
  onDelta?: (text: string) => void;
  onReasoning?: (text: string) => void;
}): Promise<ChatResult> {
  await sleep(20);
  aborted(options.signal);
  const user = options.messages.find((message) => message.role === "user");
  const question = user ? messageText(user) : "";

  if (options.purpose === "plan") {
    const isRepair = options.messages.some((message) => message.role === "assistant");
    const broken = question.includes(BROKEN_PLAN) || (question.includes(BAD_FIRST_PLAN) && !isRepair);
    return result(broken ? "Here are some searches you could run." : planJson(question), {
      promptTokens: 120,
      completionTokens: 40,
      costUsd: 0.00002,
    });
  }
  if (options.purpose === "gap") {
    return result(JSON.stringify({ sufficient: true, followUpQueries: [] }), {
      promptTokens: 90,
      completionTokens: 12,
      costUsd: 0.00001,
    });
  }

  const reasoning = "I checked the three fixture sources and compared their claims before writing the answer.";
  for (const word of reasoning.split(" ")) {
    aborted(options.signal);
    options.onReasoning?.(`${word} `);
    await sleep(4);
  }
  const images = typeof user?.content === "string" ? 0 : (user?.content.filter((part) => part.type === "image").length ?? 0);
  const text = typeof user?.content === "string" ? user.content : (user?.content.map((part) => (part.type === "text" ? part.text : "")).join("\n") ?? "");
  const files = text.match(/<file name="/g)?.length ?? 0;
  const content =
    (images ? `The model saw ${images === 1 ? "1 image" : `${images} images`}. ` : "") +
    (files ? `The model saw ${files === 1 ? "1 file" : `${files} files`}. ` : "") +
    "This is a fixture answer for local testing. It demonstrates the streaming pipeline, source numbering and citations [1a]. The second source adds a recent development [2a], while the third records a limitation [3]. The first source is cited again [1b][1c].\n\n| Source | Finding |\n| --- | --- |\n| Overview | Fixture baseline |\n| Recent | Newer detail |" +
    (question.includes(IMAGES) ? IMAGES_CONTENT : "") +
    (question.includes(VISUALS) ? `\n${VISUALS_CONTENT}` : "");
  const written = content + EVIDENCE_CONTENT;
  for (const word of written.split(" ")) {
    aborted(options.signal);
    options.onDelta?.(`${word} `);
    await sleep(8);
  }
  return result(written, { promptTokens: 420, completionTokens: 80, costUsd: 0.00005 });
}
