import { citedNumbers } from "../citations";

/** One marker or a group: [1], [^1], [1, 2], [1; 2]. The browser reads the same forms (lib/markdown.ts). */
const CITATION_RE = /\[(\^?\d{1,3}(?:\s*[,;]\s*\^?\d{1,3})*)\]/g;

const PROTECTED = [
  /```[\s\S]*?```/g,
  /~~~[\s\S]*?~~~/g,
  /`[^`\n]*`/g,
  /https?:\/\/[^\s)<>\]]+/g,
  /\]\([^)]+\)/g,
];

/** Rewrites every citation marker outside code and links. */
function replaceCitations(text: string, replace: (marker: string, positions: number[]) => string): string {
  const ranges = PROTECTED.flatMap((pattern) =>
    [...text.matchAll(pattern)].map((match) => [match.index, match.index + match[0].length] as const),
  );
  return text.replace(CITATION_RE, (marker, raw: string, offset: number) =>
    ranges.some(([start, end]) => offset >= start && offset < end) ? marker : replace(marker, citedNumbers(raw)),
  );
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
