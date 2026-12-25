import assert from "node:assert/strict";
import { test } from "node:test";
import { pdfLines, pdfMarkdown, type PdfText } from "../../lib/pdf-markdown";

/** A run of text whose width is half its size per character, as in a typical font. */
const run = (str: string, x: number, y: number, size = 10): PdfText => ({ str, transform: [size, 0, 0, size, x, y], width: str.length * size * 0.5 });
const FULL = "This line of text is long enough to reach the right margin of the page";
const page = (...items: PdfText[]) => pdfLines(items);

test("sizes become headings, and wrapped lines become paragraphs", () => {
  const markdown = pdfMarkdown([
    page(
      run("Annual report", 50, 800, 20),
      run("Results", 50, 770, 14),
      run(FULL, 50, 750),
      run("and it goes on with a hyphen at the end of this second long line, repre-", 50, 738),
      run("sented here.", 50, 726),
      run(`${FULL}.`, 50, 700),
    ),
  ]);
  assert.equal(
    markdown,
    `# Annual report\n\n## Results\n\n${FULL} and it goes on with a hyphen at the end of this second long line, represented here.\n\n${FULL}.`,
  );
});

test("lists keep their items, and wide gaps separate cells", () => {
  const markdown = pdfMarkdown([
    page(
      run(FULL, 50, 750),
      run("•", 50, 738),
      run("First", 60, 738),
      run("•", 50, 726),
      run("Second", 60, 726),
      run("Office", 50, 690),
      run("Days", 200, 690),
      run("Taxes", 50, 670),
      run("9", 200, 670),
    ),
  ]);
  assert.match(markdown, /\n- First\n- Second\n\nOffice \| Days\nTaxes \| 9$/);
});

test("a link drawn after its line goes back in its place; ligatures and margin stamps are cleaned", () => {
  const stamp: PdfText = { str: "arXiv stamp", transform: [0, 20, -20, 0, 10, 300], width: 100 };
  const lines = page(stamp, run("See", 50, 750), run("for the ofﬁce", 150, 750), run("example.org", 80, 750));
  assert.deepEqual(lines.map((line) => line.text), ["See | example.org | for the office"]);
});

test("columns are read one after the other", () => {
  const markdown = pdfMarkdown([page(run("Left column starts here and", 50, 750), run("ends here.", 50, 738), run("Right column.", 320, 750))]);
  assert.equal(markdown, "Left column starts here and ends here.\n\nRight column.");
});

test("running headers and page numbers are dropped, and pages without text are named", () => {
  const body = (n: number) => page(run("Company report", 50, 820), run(`${FULL} ${"abc"[n]}.`, 50, 700), run(`Page ${n + 1} of 3`, 280, 20));
  const markdown = pdfMarkdown([body(0), body(1), body(2), []]);
  assert.ok(!markdown.includes("Company report") && !markdown.includes("of 3"));
  assert.equal(markdown.split(FULL).length, 4);
  assert.match(markdown, /\[Page 4 has no readable text: it is blank or a picture\.\]$/);
});
