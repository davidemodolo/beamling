import assert from "node:assert/strict";
import { test } from "node:test";
import type { Source } from "../../lib/types";
import { takeLetters } from "../../lib/server/citations";
import { AnswerStream, splitEvidence, withEvidence } from "../../lib/server/evidence";

const source = (position: number, snippet: string, content?: string): Source & { content?: string } => ({
  id: `s${position}`,
  position,
  title: "t",
  url: `https://example.org/${position}`,
  domain: "example.org",
  snippet,
  ...(content ? { content } : {}),
});

/** The answer as the browser receives it, one character per delta. */
function streamed(text: string): { shown: string; answered: boolean } {
  const stream = new AnswerStream(3);
  const shown = [...text].map((char) => stream.push(char)).join("") + stream.end();
  return { shown, answered: stream.answered };
}

test("the evidence block never reaches the stream, however the deltas are cut", () => {
  const text = "A fact [1], and 2 < 3.\n\n<evidence>\n[1] a passage\n</evidence>";
  assert.deepEqual(streamed(text), { shown: "A fact [1], and 2 < 3.\n\n", answered: true });
  const whole = new AnswerStream(3);
  assert.equal(whole.push(text), "A fact [1], and 2 < 3.\n\n");
  assert.deepEqual(splitEvidence(text), { answer: "A fact [1], and 2 < 3.", block: "\n[1] a passage\n" });
});

test("an answer without a block, or that names the tag in code, is left as written", () => {
  for (const text of ["Plain answer.", "Use the `<evidence>` tag <b>here</b>."]) {
    assert.deepEqual(streamed(text), { shown: text, answered: false });
    assert.deepEqual(splitEvidence(text), { answer: text, block: "" });
  }
});

test("a block written before the answer, or cut short, keeps the answer", () => {
  assert.equal(splitEvidence("<evidence>\n[1] a passage\n</evidence>\nThe answer [1].").answer, "The answer [1].");
  assert.deepEqual(splitEvidence("The answer [1].\n<evidence>\n[1] a pass"), { answer: "The answer [1].", block: "\n[1] a pass" });
});

/** The evidence of each source, from an answer as the model writes it. */
function evidenceOf(sources: (Source & { content?: string })[], answer: string, block: string) {
  return withEvidence(sources, takeLetters(answer, sources.length).marks, block).map((item) => item.evidence);
}

test("the letters of the citations never reach the reader", () => {
  const text = "Tall [1a][2b]. Old [1b, 2a]; see `[1a]` and [note]. Plain [3].";
  assert.equal(takeLetters(text, 3).text, "Tall [1][2]. Old [1, 2]; see `[1a]` and [note]. Plain [3].");
  assert.equal(streamed("Tall [1a][2b]. Old [1b, 2a] and [note].").shown, "Tall [1][2]. Old [1, 2] and [note].");
  assert.deepEqual(
    takeLetters("A [1a, 9b]. B [1b].", 3).marks,
    [{ position: 1, letters: ["b"] }],
    "a group with an unknown source is plain text, as in the browser",
  );
});

test("each citation gets its own passage, and a shared one is stored once", () => {
  const sources = [source(1, "The tower is 330 metres tall. It opened in 1889."), source(2, "Painted every seven years.")];
  const block = "[1a] tower is 330 metres tall\n[1b] It opened in 1889\n[2a] Painted every seven years";
  assert.deepEqual(evidenceOf(sources, "Opened [1b]. Tall [1a][2a]. Again, opened [1b].", block), [
    [
      { text: "It opened in 1889", at: [0, 2] },
      { text: "tower is 330 metres tall", at: [1] },
    ],
    [{ text: "Painted every seven years", at: [0] }],
  ]);
});

test("only passages found in the source they name are kept", () => {
  const sources = [source(1, "The tower is **330 metres** tall[4] – and “famous”."), source(2, "Something else entirely.")];
  const block = "\n[1a] The tower is 330 metres tall - and 'famous'\n[1b] The tower is 300 metres tall\n[2a] The tower is 330 metres tall\nnot a line\n";
  assert.deepEqual(evidenceOf(sources, "Tall [1a][2a], or not [1b].", block), [[{ text: "The tower is 330 metres tall - and 'famous'", at: [0] }], undefined]);
});

test("a read page is checked against its full text, not its snippet", () => {
  const page = source(1, "Intro.", "Intro. Further down, [the law](https://example.org/law) took effect in May.");
  assert.deepEqual(evidenceOf([page], "Yes [1a].", "[1a] the law took effect in May"), [[{ text: "the law took effect in May", at: [0] }]]);
});

test("a citation without a letter takes the line without one; tiny passages are dropped, long ones cut", () => {
  const text = `Opened to all in 1889. ${"word ".repeat(100)}`;
  assert.deepEqual(evidenceOf([source(1, text)], "x [1]", "[1] Opened to all"), [[{ text: "Opened to all", at: [0] }]]);
  assert.deepEqual(evidenceOf([source(1, text)], "x [1a]", "[1a] 1889"), [undefined]);
  assert.deepEqual(evidenceOf([source(1, text)], "x", "[1a] Opened to all"), [undefined]);
  const long = evidenceOf([source(1, text)], "x [1a]", `[1a] ${"word ".repeat(100)}`)[0]?.[0].text ?? "";
  assert.ok(long.length <= 301 && long.endsWith("word…"));
});

test("a source cited several times in a row is one citation with every passage", () => {
  const run = "Rates [3a][3b] [3c][2a][3d]. Again [3a]. Group [1a, 1b].";
  const { text, marks } = takeLetters(run, 3);
  assert.equal(text, "Rates [3][2]. Again [3]. Group [1].");
  assert.deepEqual(marks[0], { position: 3, letters: ["a", "b", "c", "d"] });
  assert.equal(streamed(run).shown, text, "the stream shows the same text, wherever its chunks are cut");
  assert.equal(streamed("It ends here [1a][1b]").shown, "It ends here [1]");

  const page = source(1, "It scores 50.0% at 32K. It scores 59.1% at 64K.");
  const block = "[1a] scores 50.0% at 32K\n[1b] scores 59.1% at 64K";
  assert.deepEqual(evidenceOf([page], "Both [1a][1b]. The first [1a].", block), [
    [
      { text: "scores 50.0% at 32K", at: [0, 1] },
      { text: "scores 59.1% at 64K", at: [0] },
    ],
  ]);
});
