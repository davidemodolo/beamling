import type { Source } from "../types";
import { takeLetters, type CitationMark } from "./citations";

const OPEN = "<evidence>";
const CLOSE = "</evidence>";
/** Longer passages are cut: the interface shows a quote, not a page. */
const PASSAGE_CHARS = 300;
/** Shorter ones, such as a lone year, would match almost any source. */
const MIN_PASSAGE_CHARS = 8;
/**
 * The end of a delta that may still grow: into the block's tag, or into a run of citations such as
 * [1a][1b], which is shown as one.
 */
const UNFINISHED = /(?:`|`?<(?:e(?:v(?:i(?:d(?:e(?:n(?:c(?:e)?)?)?)?)?)?)?)?|(?:\[\^?\d[\d^a-z,; ]*\][ \t]*)+(?:\[[\d^a-z,; ]{0,24})?|\[[\d^a-z,; ]{0,24})$/;

/** Where the evidence block starts, or -1. A tag in inline code belongs to the answer. */
function blockStart(text: string): number {
  let at = text.indexOf(OPEN);
  while (at > 0 && text[at - 1] === "`") at = text.indexOf(OPEN, at + 1);
  return at;
}

/** The answer without its evidence block, and the block's text. A block written first still leaves the answer. */
export function splitEvidence(text: string): { answer: string; block: string } {
  const at = blockStart(text);
  if (at < 0) return { answer: text, block: "" };
  const [block, ...rest] = text.slice(at + OPEN.length).split(CLOSE);
  return { answer: text.slice(0, at).trimEnd() || rest.join(CLOSE).trim(), block };
}

/** Passes the answer on as it streams, without the letters of its citations and without the evidence block. */
export class AnswerStream {
  private raw = "";
  /** Written by the model but not passed on yet: it may be part of a tag or a citation. */
  private held = "";
  /** The evidence block has begun, so the answer itself is whole. */
  answered = false;

  constructor(private readonly sourceCount: number) {}

  /** Returns the text that can be shown now. */
  push(delta: string): string {
    this.raw += delta;
    if (this.answered) return "";
    const text = this.held + delta;
    const at = blockStart(text);
    this.answered = at >= 0;
    const end = this.answered ? at : text.length - (text.match(UNFINISHED)?.[0].length ?? 0);
    this.held = text.slice(end);
    return takeLetters(text.slice(0, end), this.sourceCount).text;
  }

  /** The last held text, once the model has finished: an answer may end with a citation. */
  end(): string {
    const rest = this.answered ? "" : this.held;
    this.held = "";
    return takeLetters(rest, this.sourceCount).text;
  }

  /** Everything the model wrote, the evidence block included. */
  get text(): string {
    return this.raw;
  }
}

/** Text as it is compared: typography, Markdown marks, footnote numbers and spacing do not count. */
function comparable(text: string): string {
  return text
    .normalize("NFKC")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[\d+\]/g, "")
    .replace(/[*_`#>|"'‘’“”«»]/g, "")
    .replace(/[‐-―]/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function shorten(passage: string): string {
  if (passage.length <= PASSAGE_CHARS) return passage;
  return `${passage.slice(0, PASSAGE_CHARS).replace(/\s+\S*$/, "")}…`;
}

/** The block's lines by citation: "2a" for a lettered one, "2" for a line without a letter. */
function passages(block: string): Map<string, string> {
  const found = new Map<string, string>();
  for (const line of block.split("\n")) {
    const match = line.match(/^\s*(?:[-*]\s+)?\[(\d{1,3}[a-z]?)\]:?\s*(.+)$/);
    if (match && !found.has(match[1])) found.set(match[1], match[2].trim().replace(/^["“«](.*)["”»]$/, "$1"));
  }
  return found;
}

/**
 * Adds to each source the passages the model quoted from it, with the citations each one stands
 * behind. Only passages found word for word in the text the model received are kept: a model can
 * invent a quote as it can invent a fact.
 */
export function withEvidence<T extends Source & { content?: string }>(sources: T[], marks: CitationMark[], block: string): T[] {
  const lines = passages(block);
  return sources.map((source) => {
    const text = comparable(source.content ?? source.snippet);
    const found = new Map<string, { text: string; at: number[] }>();
    marks
      .filter((mark) => mark.position === source.position)
      .forEach((mark, at) => {
        for (const letter of new Set(mark.letters)) {
          const passage = lines.get(`${mark.position}${letter}`) ?? "";
          const key = comparable(passage);
          if (key.length < MIN_PASSAGE_CHARS || !text.includes(key)) continue;
          const known = found.get(key);
          if (!known) found.set(key, { text: shorten(passage), at: [at] });
          else if (!known.at.includes(at)) known.at.push(at);
        }
      });
    return found.size ? { ...source, evidence: [...found.values()] } : source;
  });
}
