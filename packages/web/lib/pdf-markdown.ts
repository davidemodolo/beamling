/**
 * Rebuilds Markdown from the positioned text of a PDF. A PDF only says where each run of text sits:
 * headings, paragraphs and lists are worked out from sizes, gaps and line ends.
 */

/** A run of text as PDF.js reports it: `transform` holds its scale, rotation and baseline position. */
export interface PdfText {
  str: string;
  transform: number[];
  width: number;
}

interface Line {
  text: string;
  x: number;
  right: number;
  y: number;
  size: number;
}

export type PdfPage = Line[];

const LIGATURES: Record<string, string> = { "ﬀ": "ff", "ﬁ": "fi", "ﬂ": "fl", "ﬃ": "ffi", "ﬄ": "ffl", "ﬅ": "st", "ﬆ": "st" };
const BULLET = /^[•●○◦▪■▸►‣∙·\uf0b7\uf0a7]\s*/;
const LIST_ITEM = /^(?:- |\(?(?:\d{1,3}|[a-z])[.)] )/i;
const SENTENCE_END = /[.!?:;]["'”’»)\]]*$/;

const clean = (text: string) =>
  text
    .replace(/[ﬀ-ﬆ]/g, (char) => LIGATURES[char])
    .replace(/[\u0000-\u0008\u000b-\u001f\u00ad\ufffd]/g, "")
    .replace(/\s+/g, " ");

interface Run {
  text: string;
  x: number;
  right: number;
}

/** Whether a run belongs to a line: after its end, or in a hole left for it (links are often drawn last). */
function fits(line: { runs: Run[]; y: number; size: number }, run: Run, y: number, size: number, isLast: boolean): boolean {
  const height = Math.max(line.size, size);
  if (Math.abs(line.y - y) >= height * 0.5) return false;
  if (run.x > line.runs[line.runs.length - 1].right - height) return isLast;
  const slack = size * 0.2;
  return run.x > line.runs[0].x && line.runs.every((other) => run.right <= other.x + slack || run.x >= other.right - slack);
}

/** A line's runs as text. A wide gap separates table cells, or a label from its value. */
const joinRuns = (runs: Run[], size: number): string =>
  runs.reduce((text, run, index) => {
    const gap = index ? run.x - runs[index - 1].right : 0;
    return text + (gap > size * 1.2 ? " | " : gap > size * 0.15 ? " " : "") + run.text;
  }, "");

/** Joins a page's runs into lines, in the order the PDF draws them: it already follows the columns. */
export function pdfLines(items: PdfText[]): PdfPage {
  const lines: { runs: Run[]; y: number; size: number }[] = [];
  for (const { str, transform, width } of items) {
    const [a, b, c, d, x, y] = transform;
    // Rotated text is a watermark or a margin stamp.
    if (!str.trim() || Math.abs(b) > Math.abs(a)) continue;
    const size = Math.hypot(c, d);
    const run = { text: clean(str), x, right: x + width };
    const line = lines.slice(-4).findLast((other) => fits(other, run, y, size, other === lines[lines.length - 1]));
    if (!line) {
      lines.push({ runs: [run], y, size });
      continue;
    }
    line.runs.push(run);
    line.runs.sort((one, other) => one.x - other.x);
    line.size = Math.max(line.size, size);
  }
  return lines
    .map(({ runs, y, size }) => {
      const text = joinRuns(runs, size).replace(/ {2,}/g, " ").trim();
      return { text: BULLET.test(text) ? `- ${text.replace(BULLET, "").replace(/^\| /, "")}` : text, x: runs[0].x, right: runs[runs.length - 1].right, y, size };
    })
    .filter((line) => /[^\s|]/.test(line.text) && line.text !== "-");
}

/** The most common value, weighted. */
function mode(entries: [value: number, weight: number][]): number {
  const totals = new Map<number, number>();
  for (const [value, weight] of entries) totals.set(value, (totals.get(value) ?? 0) + weight);
  return [...totals].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0;
}

const EDGE_LINES = 2;
/** A header or footer looks the same on every page once its page number is ignored. */
const edgeKey = (line: Line) => `${line.text.replace(/\d+/g, "#")}@${Math.round(line.y / 4)}`;

function withoutRunningHeads(pages: PdfPage[]): PdfPage[] {
  if (pages.length < 3) return pages;
  const isEdge = (page: PdfPage, index: number) => index < EDGE_LINES || index >= page.length - EDGE_LINES;
  const seen = new Map<string, number>();
  for (const page of pages) {
    for (const key of new Set(page.filter((_, index) => isEdge(page, index)).map(edgeKey))) seen.set(key, (seen.get(key) ?? 0) + 1);
  }
  // Books alternate left and right headers, so a third of the pages is enough.
  const often = Math.max(3, pages.length / 3);
  return pages.map((page) => page.filter((line, index) => !(isEdge(page, index) && (seen.get(edgeKey(line)) ?? 0) >= often)));
}

export function pdfMarkdown(source: PdfPage[]): string {
  const pages = withoutRunningHeads(source);
  const all = pages.flat();
  const round = (size: number) => Math.round(size * 2) / 2;
  const body = mode(all.map((line) => [round(line.size), line.text.length]));
  const isHeading = (line: Line) => round(line.size) >= body * 1.15 && line.text.length < 200 && /\p{L}/u.test(line.text);
  const levels = [...new Set(all.filter(isHeading).map((line) => round(line.size)))].sort((a, b) => b - a);
  const marks = (line: Line) => (isHeading(line) ? "#".repeat(Math.min(levels.indexOf(round(line.size)) + 1, 4)) : "");
  const steps = pages.flatMap((page) => page.slice(1).map((line, index): [number, number] => [Math.round(page[index].y - line.y), 1]));
  const leading = mode(steps.filter(([step]) => step > 0 && step < body * 3)) || body * 1.2;

  const place = new Map(all.map((line, index) => [line, index]));
  /** How far the lines around this one reach in its column: a line that stops well before ended on purpose. */
  const reach = (line: Line) => {
    const at = place.get(line) ?? 0;
    const around = all.slice(Math.max(0, at - 4), at + 5).filter((other) => Math.abs(other.x - line.x) < body * 3);
    return Math.max(...around.map((other) => other.right));
  };
  const isRow = (line: Line) => line.text.includes(" | ");

  let out = "";
  let previous: Line | undefined;
  source.forEach((original, number) => {
    const page = pages[number];
    if (!original.length) {
      out += `${out ? "\n\n" : ""}[Page ${number + 1} has no readable text: it is blank or a picture.]`;
      previous = undefined;
      return;
    }
    for (const line of page) {
      const mark = marks(line);
      if (!previous) {
        out += `${out ? "\n\n" : ""}${mark ? `${mark} ` : ""}${line.text}`;
        previous = line;
        continue;
      }
      const step = previous.y - line.y;
      const sameBlock = step > 0 && step <= Math.max(leading, line.size * 1.2) * 1.35;
      const jumped = step <= 0 || page[0] === line;
      const before = previous;
      const endsEarly = before.right < before.x + (reach(before) - before.x) * 0.8;
      const bothRows = isRow(before) && isRow(line) && step > 0;
      if (mark || marks(before)) {
        const continues = mark && mark === marks(before) && sameBlock;
        out += continues ? ` ${line.text}` : `\n\n${mark ? `${mark} ` : ""}${line.text}`;
      } else if (line.text.startsWith("- ") || LIST_ITEM.test(line.text) || bothRows) {
        out += `${sameBlock || bothRows || LIST_ITEM.test(before.text) ? "\n" : "\n\n"}${line.text}`;
      } else if (
        jumped
          ? SENTENCE_END.test(before.text) || endsEarly
          : !sameBlock || (SENTENCE_END.test(before.text) && (endsEarly || line.x > before.x + body * 0.8))
      ) {
        out += `\n\n${line.text}`;
      } else if (endsEarly || isRow(before) || isRow(line)) {
        out += `\n${line.text}`;
      } else if (/\p{L}-$/u.test(out) && /^\p{Ll}/u.test(line.text)) {
        out = out.slice(0, -1) + line.text;
      } else {
        out += ` ${line.text}`;
      }
      previous = line;
    }
  });
  return out.trim();
}
