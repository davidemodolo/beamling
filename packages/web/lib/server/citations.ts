import { citedNumbers } from "../citations";

/** One marker or a group: [1], [^1], [1, 2], [1; 2]. The browser reads the same forms (lib/markdown.ts). */
const CITATION_RE = /\[\^?\d{1,3}(?:\s*[,;]\s*\^?\d{1,3})*\]/g;

const PROTECTED = [
  /```[\s\S]*?```/g,
  /~~~[\s\S]*?~~~/g,
  /`[^`\n]*`/g,
  /https?:\/\/[^\s)<>\]]+/g,
  /\]\([^)]+\)/g,
];

/** The same markers with the letters the writer adds: [1a], [1a, 2b]. */
const LETTERED = String.raw`\[\^?\d{1,3}[a-z]?(?:\s*[,;]\s*\^?\d{1,3}[a-z]?)*\]`;
const LETTERED_MARKER = new RegExp(`[ \\t]*${LETTERED}`, "g");
/** Markers one after the other: together they are the citations of one sentence. */
const LETTERED_RUN = new RegExp(`${LETTERED}(?:[ \\t]*${LETTERED})*`, "g");

/** Rewrites every match outside code and links. */
function replaceMarkers(text: string, pattern: RegExp, replace: (marker: string) => string): string {
  const ranges = PROTECTED.flatMap((pattern) =>
    [...text.matchAll(pattern)].map((match) => [match.index, match.index + match[0].length] as const),
  );
  return text.replace(pattern, (marker: string, offset: number) =>
    ranges.some(([start, end]) => offset >= start && offset < end) ? marker : replace(marker),
  );
}

function replaceCitations(text: string, replace: (marker: string, positions: number[]) => string): string {
  return replaceMarkers(text, CITATION_RE, (marker) => replace(marker, citedNumbers(marker.slice(1, -1))));
}

/** One citation of the answer, in reading order, with the letters of the passages behind it. */
export interface CitationMark {
  position: number;
  /** An empty letter when the writer gave none. */
  letters: string[];
}

/**
 * Removes the letters from the citations and lists every citation with its letters. A source cited
 * several times in a row is one citation: [1a][1b] reads [1]. A group with a number that is not a
 * source is plain text: it only loses its letters.
 */
export function takeLetters(text: string, sourceCount: number): { text: string; marks: CitationMark[] } {
  const marks: CitationMark[] = [];
  const clean = replaceMarkers(text, LETTERED_RUN, (run) => {
    const inRun = new Map<number, CitationMark>();
    return run.replace(LETTERED_MARKER, (marker) => {
      const found = [...marker.matchAll(/(\d+)([a-z]?)/g)].map((match) => ({ position: Number(match[1]), letter: match[2] }));
      if (found.some(({ position }) => position < 1 || position > sourceCount)) return marker.replace(/(\d)[a-z]/g, "$1");
      const added: number[] = [];
      for (const { position, letter } of found) {
        const known = inRun.get(position);
        if (known) {
          known.letters.push(letter);
          continue;
        }
        const mark = { position, letters: [letter] };
        inRun.set(position, mark);
        marks.push(mark);
        added.push(position);
      }
      return added.length ? marker.replace(/\[.*\]/s, `[${added.join(", ")}]`) : "";
    });
  });
  return { text: clean, marks };
}

/** The markers whose every number is a source. A group with any other number, such as [0, 1], is plain text. */
function validCitations(text: string, sourceCount: number): number[] {
  const found: number[] = [];
  replaceCitations(text, (marker, positions) => {
    if (positions.every((position) => position >= 1 && position <= sourceCount)) found.push(...positions);
    return marker;
  });
  return found;
}

export function stripCitations(text: string): string {
  return replaceCitations(text, (marker, positions) => (positions.length > 1 && positions.includes(0) ? marker : ""));
}

export function sanitizeCitations(text: string, sourceCount: number): string {
  return replaceCitations(text, (marker, positions) =>
    positions.length > 1 || (positions[0] >= 1 && positions[0] <= sourceCount) ? marker : "",
  );
}

export function newCitations(text: string, sourceCount: number, seen: Set<number>): number[] {
  const found: number[] = [];
  for (const position of validCitations(text, sourceCount)) {
    if (seen.has(position)) continue;
    seen.add(position);
    found.push(position);
  }
  return found;
}

export function hasValidCitation(text: string, sourceCount: number): boolean {
  return validCitations(text, sourceCount).length > 0;
}
