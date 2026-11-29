import { Readability } from "@mozilla/readability";
import { parseHTML } from "linkedom";
import TurndownService from "turndown";
import { fetchPage } from "./safe-fetch";

/** Longest page text a source keeps; the writer reads it in full. */
export const PAGE_TEXT_CHARS = 12_000;
/** Larger documents skip Readability and are read as plain text. */
const MAX_ELEMENTS = 15_000;
/** HTML past this many characters is not parsed; the main text is almost always earlier. */
const MAX_PARSE_CHARS = 2_000_000;
/** Larger HTML becomes plain text: Markdown conversion of a huge DOM would hold the event loop. */
const MAX_MARKDOWN_HTML = 500_000;

export interface ReadPage {
  url: string;
  title: string;
  /** The article as Markdown, without links or images, at most PAGE_TEXT_CHARS. */
  text: string;
  publishedAt?: string;
}

const turndown = new TurndownService({ headingStyle: "atx", codeBlockStyle: "fenced", bulletListMarker: "-" });
// Links keep their text only: a page must not hand the model URLs to follow. Media is dropped.
turndown.addRule("link-text", { filter: "a", replacement: (content) => content });
const DROPPED = new Set(["img", "picture", "video", "audio", "iframe", "object", "embed", "svg", "canvas", "form", "script", "style", "noscript"]);
turndown.addRule("no-media", { filter: (node) => DROPPED.has(node.nodeName.toLowerCase()), replacement: () => "" });

function clip(text: string): string {
  const tidy = text.replace(/\n{3,}/g, "\n\n").trim();
  return tidy.length > PAGE_TEXT_CHARS ? `${tidy.slice(0, PAGE_TEXT_CHARS).trimEnd()}…` : tidy;
}

/** HTML as Markdown, or as plain text when it is too large or the conversion fails. */
function markdown(html: string, fallback: () => string): string {
  if (html.length <= MAX_MARKDOWN_HTML) {
    try {
      return turndown.turndown(html);
    } catch {
      // Malformed markup the converter cannot walk: plain text below.
    }
  }
  return fallback();
}

/** The main text of an HTML page as Markdown. No scripts run: linkedom only parses. */
export function htmlToText(html: string, url: string): Omit<ReadPage, "url"> {
  const { document } = parseHTML(html.length > MAX_PARSE_CHARS ? html.slice(0, MAX_PARSE_CHARS) : html);
  for (const node of document.querySelectorAll("script, style, noscript, template")) node.remove();
  const fallbackTitle = document.querySelector("title")?.textContent?.trim() ?? "";
  const bodyText = () => document.querySelector("body")?.textContent ?? document.documentElement?.textContent ?? "";
  let article: ReturnType<Readability<string>["parse"]> = null;
  // Counted here: Readability's own limit uses getElementsByTagName("*"), which linkedom answers with 0.
  if (document.querySelectorAll("*").length <= MAX_ELEMENTS) {
    try {
      article = new Readability(document as unknown as Document, { keepClasses: false }).parse();
    } catch {
      // Markup Readability cannot handle: the whole body is used.
    }
  }
  const body = article?.content || document.querySelector("body")?.innerHTML || html;
  const published = article?.publishedTime && /^\d{4}-\d{2}-\d{2}/.test(article.publishedTime) ? article.publishedTime : undefined;
  return {
    title: (article?.title || fallbackTitle || new URL(url).hostname).replace(/\s+/g, " ").trim().slice(0, 300),
    text: clip(markdown(body, () => article?.textContent || bodyText())),
    publishedAt: published?.slice(0, 40),
  };
}

/** Downloads a public page under the SSRF rules and returns its main text. */
export async function readPage(url: string, signal?: AbortSignal): Promise<ReadPage> {
  const page = await fetchPage(url, signal);
  if (page.kind === "text") {
    return { url: page.url, title: new URL(page.url).hostname, text: clip(page.text) };
  }
  return { url: page.url, ...htmlToText(page.text, page.url) };
}
