import assert from "node:assert/strict";
import { test } from "node:test";
import "../../lib/server/models";
import { answerMarkdown, chatMarkdown } from "../../lib/export";
import type { Message } from "../../lib/types";

const question: Message = { id: "q1", role: "user", content: "What is  Beamling?", status: "complete", createdAt: "2026-12-05T10:00:00Z" };
const answer: Message = {
  id: "a1",
  role: "assistant",
  content: "A search assistant [1] with pictures ![Logo](source:2).",
  status: "complete",
  createdAt: "2026-12-05T10:00:05Z",
  llmModel: "anthropic/claude-haiku-5.5",
  searchProvider: "brave",
  searchFocus: "academic",
  sources: [
    { id: "s2", position: 2, title: "Logo [png]", url: "https://example.org/logo", domain: "example.org", snippet: "" },
    { id: "s1", position: 1, title: "Home", url: "https://example.org/", domain: "example.org", snippet: "" },
  ],
};

test("an answer exports with its question, details, citations and numbered sources", () => {
  assert.equal(
    answerMarkdown(question, answer),
    [
      "# What is Beamling?",
      "",
      "_2026-12-05 · Claude Haiku 5.5 · Brave Search · Academic_",
      "",
      "A search assistant [1] with pictures [Logo](<https://example.org/logo>).",
      "",
      "## Sources",
      "",
      "1. [Home](<https://example.org/>)",
      "2. [Logo png](<https://example.org/logo>)",
      "",
    ].join("\n"),
  );
});

test("a chat exports every answered question in order and skips failed answers", () => {
  const failed: Message = { id: "a0", role: "assistant", content: "", status: "error", createdAt: "2026-12-05T09:00:05Z" };
  const earlier: Message = { ...question, id: "q0", content: "First", createdAt: "2026-12-05T09:00:00Z" };
  const markdown = chatMarkdown("My chat", [earlier, failed, question, answer]);
  assert.match(markdown, /^# My chat\n\n## What is Beamling\?\n\n_2026-12-05/);
  assert.doesNotMatch(markdown, /## First/);
  assert.match(markdown, /### Sources\n\n1\. \[Home\]/);
});
