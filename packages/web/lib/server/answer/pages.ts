import { randomUUID } from "node:crypto";
import { isFakeProviders } from "../env";
import { log } from "../log";
import { readPage, type ReadPage } from "../page-reader";
import { fakeReadPage } from "../providers/fake";
import { SafeFetchError } from "../safe-fetch";
import { askedQuestion, updateTrace, type RunContext, type RunSource, type RunState } from "./context";

/** Pages one answer may read, links in the question included. */
export const MAX_PAGE_READS = 5;
/** Links in the question that are read before research starts. */
const MAX_QUESTION_LINKS = 3;

const LINK = /\bhttps?:\/\/[^\s<>"'`]+/gi;

/** A link as it is compared and fetched: https, no fragment. Null when it is not a usable web address. */
export function pageUrl(value: string): string | null {
  let text = value.replace(/[.,;:!?'"]+$/, "");
  // A closing bracket ends the link only when the link did not open one: (see https://e.org/a_(b)).
  for (const [open, close] of [["(", ")"], ["[", "]"]] as const) {
    while (text.endsWith(close) && text.split(close).length > text.split(open).length) text = text.slice(0, -1);
  }
  try {
    const url = new URL(text);
    if ((url.protocol !== "https:" && url.protocol !== "http:") || url.username || url.password || url.href.length > 2048) return null;
    url.protocol = "https:";
    url.hash = "";
    return url.href;
  } catch {
    return null;
  }
}

/** The distinct links in a text, in order. */
export function linksIn(text: string): string[] {
  return [...new Set((text.match(LINK) ?? []).map(pageUrl).filter((url): url is string => url !== null))];
}

/**
 * A page may be read only when its link is in the conversation the user wrote (the question, its
 * files, earlier questions) or among this answer's sources. A page cannot send the agent elsewhere.
 */
export function canReadPage(ctx: RunContext, state: RunState, url: string): boolean {
  const target = pageUrl(url);
  if (!target) return false;
  const written = [askedQuestion(ctx.prepared), ...ctx.prepared.history.filter((m) => m.role === "user").map((m) => m.content)];
  if (written.some((text) => linksIn(text).includes(target))) return true;
  return state.sources.some((source) => pageUrl(source.url) === target);
}

/** Adds the page's text to the source with its link, or adds it as a new source. */
function addPage(state: RunState, page: ReadPage, requested: string): RunSource {
  const existing = state.sources.find((source) => pageUrl(source.url) === requested);
  if (existing) {
    existing.content = page.text;
    return existing;
  }
  const url = pageUrl(page.url) ?? requested;
  const source: RunSource = {
    id: randomUUID(),
    position: state.sources.length + 1,
    title: page.title,
    url,
    domain: new URL(url).hostname.replace(/^www\./, "").slice(0, 255),
    snippet: page.text.replace(/\s+/g, " ").slice(0, 300),
    publishedAt: page.publishedAt,
    content: page.text,
  };
  state.sources.push(source);
  return source;
}

/**
 * Reads one page into the answer's sources, with a visible trace. Returns the source, or null when
 * the page could not be read or the answer has read its share. Never logs the link.
 */
export async function readPageInto(ctx: RunContext, state: RunState, url: string): Promise<RunSource | null> {
  const target = pageUrl(url);
  if (!target || state.pagesRead >= MAX_PAGE_READS) return null;
  state.pagesRead += 1;
  const index = state.searches.push({ query: target, status: "searching", read: true }) - 1;
  ctx.emit("search", state.searches[index]);
  ctx.emit("stage", { stage: "searching", detail: `Reading ${new URL(target).hostname.replace(/^www\./, "")}` });
  try {
    const page = isFakeProviders() ? await fakeReadPage(target, ctx.signal) : await readPage(target, ctx.signal);
    if (!page.text) throw new SafeFetchError("empty page");
    const source = addPage(state, page, target);
    updateTrace(state, ctx.emit, index, { query: target, status: "done", read: true });
    return source;
  } catch (error) {
    ctx.signal.throwIfAborted();
    log.warn("Page read failed", { reason: error instanceof SafeFetchError ? error.message : error instanceof Error ? error.name : "unknown" });
    updateTrace(state, ctx.emit, index, { query: target, status: "failed", read: true });
    return null;
  }
}

/** Reads the links typed in the question, before research starts. */
export async function readQuestionLinks(ctx: RunContext, state: RunState): Promise<void> {
  for (const url of linksIn(ctx.prepared.question).slice(0, MAX_QUESTION_LINKS)) await readPageInto(ctx, state, url);
}
