import assert from "node:assert/strict";
import { test } from "node:test";
import type { RunContext } from "../../lib/server/answer/context";
import { jsonResponse, mockFetch } from "../helpers";
import { configureUnitEnv } from "./helpers";

configureUnitEnv();

test("the Deeper agent reads every new result whole, with its link", async (t) => {
  const { newRunState } = await import("../../lib/server/answer/context");
  const { DEEPER_BUDGET, runResearch } = await import("../../lib/server/answer/research");
  const { modelInfo } = await import("../../lib/provider-catalog");
  const { DEFAULT_SCOPE } = await import("../../lib/search-scope");
  const requests: string[] = [];
  mockFetch(t, (url, init) => {
    if (url.endsWith("/v1/tools/search")) {
      const { query } = JSON.parse(String(init?.body)) as { query: string };
      const results = [0, 1, 2, 3, 4, 5].map((n) => ({
        url: `https://${query}-${n}.example/page`,
        title: `${query} ${n}`,
        summary: `${"x".repeat(1700)} END-${query}-${n}`,
      }));
      return jsonResponse({ results });
    }
    requests.push(String(init?.body));
    const call = { id: "c1", type: "function", function: { name: "search", arguments: JSON.stringify({ queries: ["alpha", "beta"] }) } };
    const message =
      requests.length === 1 ? { role: "assistant", content: "", tool_calls: [call] } : { role: "assistant", content: "Research complete" };
    return jsonResponse({
      id: "r",
      created: 1,
      model: "deepseek-flash",
      choices: [{ index: 0, finish_reason: requests.length === 1 ? "tool_calls" : "stop", message }],
      usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
    });
  });
  const ctx = {
    prepared: {
      userId: "u",
      question: "When is the next Nintendo Direct?",
      attachments: [],
      images: [],
      files: [],
      imageIds: new Set(),
      mode: "deeper",
      llm: modelInfo("deepseek:deepseek-flash")!,
      llmKey: "sk-ds",
      searchProvider: "deepseek",
      searchKey: "sk-ds",
      searchCredentialId: "c",
      instructions: "",
      scope: DEFAULT_SCOPE,
      history: [],
    },
    signal: new AbortController().signal,
    emit: () => {},
  } as unknown as RunContext;
  const state = newRunState();
  await runResearch(ctx, state, DEEPER_BUDGET);
  assert.equal(state.searchRequests, 2);
  assert.equal(requests.length, 2);
  for (const query of ["alpha", "beta"]) {
    for (let n = 0; n < 6; n++) {
      assert.ok(requests[1].includes(`END-${query}-${n}`));
      assert.ok(requests[1].includes(`https://${query}-${n}.example/page`));
    }
  }
});
