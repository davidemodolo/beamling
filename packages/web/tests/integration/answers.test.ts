import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { jsonResponse, mockFetch, withEnv } from "../helpers";
import { closePoolAfterTests, configureIntegrationEnv, skip, createAccount, ask, eventData, storedAnswer, saveKey } from "./helpers";

configureIntegrationEnv();
closePoolAfterTests();

test("account chat persists a cited Quick answer with its cost breakdown", { skip }, async (t) => {
  const userId = await createAccount(t);
  const { events, prepared } = await ask(userId, { question: "What is Beamling?", mode: "quick" });

  const names = events.map((event) => event.name);
  assert.ok(names.indexOf("meta") < names.indexOf("sources"));
  assert.ok(names.indexOf("sources") < names.indexOf("delta"));
  assert.equal(names.at(-1), "done");
  const meta = eventData<{ conversationId: string; messageId: string; userMessageId: string }>(events, "meta");
  assert.equal(meta.userMessageId, prepared.userMessageId);
  const sources = eventData<unknown[]>(events, "sources");
  assert.ok(sources.length >= 3);
  const usage = eventData<{ costUsd: number; searchCostUsd: number; searchRequests: number; resolvedModel: string }>(
    events,
    "usage",
  );
  assert.equal(usage.searchRequests, 1);
  assert.equal(usage.searchCostUsd, 0.005);
  assert.ok(usage.costUsd > 0 && usage.costUsd < 0.005, "generation cost is reported separately");
  assert.equal(usage.resolvedModel, "deepseek/deepseek-v4.1-flash");

  const { conversation, answer } = await storedAnswer(userId, meta.conversationId);
  assert.equal(conversation.title, "What is Beamling?");
  assert.equal(answer?.status, "complete");
  assert.match(answer?.content ?? "", /\[1\]/);
  assert.equal(answer?.sources?.length, sources.length);
  assert.equal(answer?.usage?.searchCostUsd, 0.005);
  assert.equal(answer?.usage?.upstreamProvider, "fixture");
});

test("the selected search provider is stored with the answer and its cost", { skip }, async (t) => {
  const userId = await createAccount(t);
  const { saveCredential, updateSettings } = await import("../../lib/server/repo");
  const { encryptCredential } = await import("../../lib/server/crypto");
  await saveCredential({
    userId,
    kind: "search",
    provider: "tavily",
    encrypted: await encryptCredential(userId, "search", "tavily", "test-tavily"),
    status: "active",
  });
  await updateSettings(userId, { defaultSearchProvider: "tavily" });

  const { events, prepared } = await ask(userId, { question: "Use Tavily", mode: "quick" });
  assert.equal(prepared.searchProvider, "tavily");
  const usage = eventData<{ searchProvider: string; searchCostUsd: number }>(events, "usage");
  assert.equal(usage.searchProvider, "tavily");
  assert.equal(usage.searchCostUsd, 0.008);
  const { answer } = await storedAnswer(userId, prepared.conversationId);
  assert.equal(answer?.searchProvider, "tavily");
  assert.equal(answer?.usage?.searchProvider, "tavily");
  assert.equal(answer?.status, "complete");
});

test("a missing key for the selected provider never falls back", { skip }, async (t) => {
  const { ApiError } = await import("../../lib/server/http");
  const userId = await createAccount(t);
  await assert.rejects(
    ask(userId, { question: "Use Exa", mode: "quick", searchProvider: "exa" }),
    (error) => error instanceof ApiError && error.code === "CREDENTIAL_MISSING" && error.provider === "exa",
  );
});

test("Deep mode plans sub-queries and emits progress", { skip }, async (t) => {
  const userId = await createAccount(t);
  const { events } = await ask(userId, { question: "Compare the evidence", mode: "deep" });

  assert.equal(eventData<{ queries: string[] }>(events, "plan").queries.length, 3);
  assert.equal(events.filter((event) => event.name === "progress").length, 3);
  assert.equal(events.at(-1)?.name, "done");
  assert.equal(eventData<{ degraded: boolean }>(events, "done").degraded, false);
});

test("Deeper mode runs the research loop and keeps every search trace", { skip }, async (t) => {
  const userId = await createAccount(t);
  const { events, prepared } = await ask(userId, { question: "Map the evidence", mode: "deeper" });

  const searches = events.filter((event) => event.name === "search").map((event) => event.data as { status: string });
  assert.ok(searches.length >= 6, "each search emits a searching and a done event");
  assert.equal(eventData<{ truncated: boolean }>(events, "done").truncated, false);
  const { conversation, answer } = await storedAnswer(userId, prepared.conversationId);
  assert.equal(conversation.mode, "deeper");
  assert.equal(answer?.mode, "deeper");
  assert.ok((answer?.searches?.length ?? 0) >= 3);
  assert.equal(answer?.status, "complete");
});

/** Real-provider path with mocked HTTP: Brave returns one source; OpenRouter plays the agent and the writer. */
function mockProviders(t: TestContext, agent: { refusesToolChoice?: boolean; searches?: boolean } = {}) {
  const toolRequests: { messages?: { role: string; content?: unknown }[]; tools?: unknown[]; tool_choice?: unknown }[] = [];
  const sse = (lines: unknown[]) =>
    new Response(lines.map((line) => `data: ${JSON.stringify(line)}\n\n`).join("") + "data: [DONE]\n\n", {
      headers: { "Content-Type": "text/event-stream" },
    });
  const calls = mockFetch(t, (url, init) => {
    if (new URL(url).hostname === "api.search.brave.com") {
      return jsonResponse({
        web: { results: [{ title: "Alpha source", url: "https://example.org/alpha", description: "Alpha evidence." }] },
      });
    }
    const body = JSON.parse(String(init?.body ?? "{}")) as {
      stream?: boolean;
      tools?: unknown[];
      messages?: { role: string; content?: unknown }[];
    };
    const base = { id: "gen-test", object: "chat.completion.chunk", created: 1, model: "deepseek/deepseek-v4.1-flash" };
    const json = (message: unknown, finishReason: string, cost: number, prompt: number, completion: number) =>
      jsonResponse({
        id: "gen-test",
        object: "chat.completion",
        created: 1,
        model: "deepseek/deepseek-v4.1-flash",
        provider: "MockProvider",
        choices: [{ index: 0, message, finish_reason: finishReason }],
        usage: { prompt_tokens: prompt, completion_tokens: completion, total_tokens: prompt + completion, cost },
      });
    if (body.tools?.length) toolRequests.push(body);
    if (agent.refusesToolChoice && typeof (body as { tool_choice?: unknown }).tool_choice === "object") {
      return jsonResponse({ error: { code: 404, message: "No endpoints found that support the provided 'tool_choice' value." } }, 404);
    }
    if (agent.searches === false && body.tools?.length) return json({ role: "assistant", content: "I know this one." }, "stop", 0.0001, 20, 5);
    if (body.tools?.length && !body.messages?.some((message) => message.role === "tool")) {
      return json(
        {
          role: "assistant",
          content: null,
          tool_calls: [{ id: "call-1", type: "function", function: { name: "search", arguments: JSON.stringify({ queries: ["alpha evidence"] }) } }],
        },
        "tool_calls",
        0.0001,
        20,
        5,
      );
    }
    if (body.tools?.length) {
      return json({ role: "assistant", content: "Research complete. Alpha evidence is covered." }, "stop", 0.0001, 30, 8);
    }
    return sse([
      { ...base, provider: "MockProvider", choices: [{ index: 0, delta: { content: "Mock deeper answer with evidence [1]." }, finish_reason: null }] },
      { ...base, choices: [{ index: 0, delta: {}, finish_reason: "stop" }], usage: { prompt_tokens: 40, completion_tokens: 10, total_tokens: 50, cost: 0.0002 } },
    ]);
  });

  return { calls, toolRequests };
}

test("Deeper's agent loop calls the search tool and sums step cost", { skip }, async (t) => {
  const userId = await createAccount(t);
  withEnv(t, { BEAMLING_FAKE_PROVIDERS: "0", BRAVE_MIN_INTERVAL_MS: "0" });
  const { calls } = mockProviders(t);
  const { events, prepared } = await ask(userId, { question: "Prove the agent loop", mode: "deeper" });
  assert.equal(calls.filter((url) => new URL(url).hostname === "api.search.brave.com").length, 1);
  const search = eventData<{ query: string; status: string }>(events, "search");
  assert.equal(search.query, "alpha evidence");
  assert.equal(eventData<{ upstreamProvider: string }>(events, "usage").upstreamProvider, "MockProvider");
  const { answer } = await storedAnswer(userId, prepared.conversationId);
  assert.equal(answer?.status, "complete");
  assert.match(answer?.content ?? "", /Mock deeper answer/);
  assert.equal(answer?.sources?.length, 1);
  assert.ok((answer?.usage?.costUsd ?? 0) >= 0.0004, "agent steps and synthesis are summed");
});

test("a model that refuses a forced search is asked again without forcing it, once", { skip }, async (t) => {
  const { updateSettings } = await import("../../lib/server/repo");
  const userId = await createAccount(t);
  withEnv(t, { BEAMLING_FAKE_PROVIDERS: "0", BRAVE_MIN_INTERVAL_MS: "0" });
  await updateSettings(userId, { llmModel: "~anthropic/claude-sonnet-latest" });
  const { toolRequests } = mockProviders(t, { refusesToolChoice: true });
  const first = await ask(userId, { question: "What is alpha?", mode: "quick" });
  assert.deepEqual(toolRequests.map((request) => typeof request.tool_choice), ["object", "string"]);
  assert.equal(eventData<{ query: string }>(first.events, "search").query, "alpha evidence");
  assert.equal((await storedAnswer(userId, first.prepared.conversationId)).answer?.status, "complete");

  await ask(userId, { question: "And beta?", mode: "quick" });
  assert.equal(toolRequests.length, 3, "the refusal is remembered");
});

test("when the model does not search, the question itself is searched", { skip }, async (t) => {
  const userId = await createAccount(t);
  withEnv(t, { BEAMLING_FAKE_PROVIDERS: "0", BRAVE_MIN_INTERVAL_MS: "0" });
  mockProviders(t, { searches: false });
  const { events, prepared } = await ask(userId, { question: "What is alpha?", mode: "quick" });
  assert.equal(eventData<{ query: string }>(events, "search").query, "What is alpha?");
  const { answer } = await storedAnswer(userId, prepared.conversationId);
  assert.equal(answer?.status, "complete");
  assert.equal(answer?.sources?.length, 1);
});

test("Quick runs the agent for exactly one search, written with the conversation in view", { skip }, async (t) => {
  const userId = await createAccount(t);
  withEnv(t, { BEAMLING_FAKE_PROVIDERS: "0", BRAVE_MIN_INTERVAL_MS: "0" });
  const { calls, toolRequests } = mockProviders(t);

  const first = await ask(userId, { question: "What is alpha?", mode: "quick" });
  assert.equal(toolRequests.length, 1, "Quick stops after the forced search step");
  assert.equal(calls.filter((url) => new URL(url).hostname === "api.search.brave.com").length, 1);
  assert.equal(eventData<{ query: string }>(first.events, "search").query, "alpha evidence");
  const { answer } = await storedAnswer(userId, first.prepared.conversationId);
  assert.equal(answer?.status, "complete");
  assert.equal(answer?.usage?.searchRequests, 1);
  assert.ok((answer?.usage?.costUsd ?? 0) >= 0.0003, "the search step and the answer are both billed");

  await ask(userId, { question: "And in Germany?", mode: "quick", conversationId: first.prepared.conversationId });
  const followUp = JSON.stringify(toolRequests[1]?.messages ?? []);
  assert.match(followUp, /CONVERSATION SO FAR/);
  assert.match(followUp, /What is alpha\?/);
});

test("an invalid plan is repaired once, then the run degrades instead of failing", { skip }, async (t) => {
  const userId = await createAccount(t);
  const repaired = await ask(userId, { question: "Plan this [fixture:bad-plan]", mode: "deep" });
  assert.equal(eventData<{ queries: string[] }>(repaired.events, "plan").queries.length, 3);
  assert.equal(eventData<{ degraded: boolean }>(repaired.events, "done").degraded, false);

  const degraded = await ask(userId, { question: "Plan this [fixture:broken-plan]", mode: "deep" });
  assert.deepEqual(eventData<{ queries: string[] }>(degraded.events, "plan").queries, ["Plan this [fixture:broken-plan]"]);
  assert.equal(eventData<{ degraded: boolean }>(degraded.events, "done").degraded, true);
  const { answer } = await storedAnswer(userId, degraded.prepared.conversationId);
  assert.equal(answer?.degraded, true);
  assert.equal(answer?.status, "complete");
});

test("a failed sub-query is reported as a partial search", { skip }, async (t) => {
  const userId = await createAccount(t);
  const { events, prepared } = await ask(userId, { question: "Partial [fixture:partial-search]", mode: "deep" });
  assert.equal(eventData<{ searchFailures: number }>(events, "done").searchFailures, 1);
  const { answer } = await storedAnswer(userId, prepared.conversationId);
  assert.equal(answer?.status, "complete");
  assert.equal(answer?.searchFailures, 1);
  assert.equal(answer?.usage?.searchRequests, 2);
});

test("missing keys use the stable CREDENTIAL_MISSING code", { skip }, async (t) => {
  const { ApiError } = await import("../../lib/server/http");
  const userId = await createAccount(t, { keys: false });
  await assert.rejects(
    ask(userId, { question: "Hi", mode: "quick" }),
    (error) => error instanceof ApiError && error.code === "CREDENTIAL_MISSING" && error.provider === "openrouter",
  );
});

test("quoted passages are checked against the sources and stored encrypted, never shown in the text", { skip }, async (t) => {
  const userId = await createAccount(t);
  const { events, prepared } = await ask(userId, { question: "Prove it", mode: "quick" });
  const text = events.filter((event) => event.name === "delta").map((event) => (event.data as { text: string }).text).join("");
  assert.doesNotMatch(text, /evidence|invented/);
  const { answer } = await storedAnswer(userId, prepared.conversationId);
  assert.doesNotMatch(answer?.content ?? "", /evidence|invented/);
  const [first, second] = answer?.sources ?? [];
  assert.deepEqual(first.evidence?.map((passage) => passage.at), [[0], [1], [1]], "each citation has its own passages");
  assert.equal(first.evidence?.[1].text, "This fixture source is used when BEAMLING_FAKE_PROVIDERS=1.");
  assert.doesNotMatch(text + answer?.content, /\[\d[a-z]\]/);
  assert.equal(second.evidence, undefined, "a passage the source does not contain is dropped");
  const { asUser, db } = await import("../../lib/server/db");
  const { sources } = await import("../../lib/server/schema");
  const rows = await asUser(userId, () => db.select({ evidence: sources.evidence }).from(sources));
  assert.ok(rows.some((row) => row.evidence?.startsWith("enc:v1:")));
});

test("a stop while the sources are being quoted keeps the whole answer as complete", { skip }, async (t) => {
  const userId = await createAccount(t);
  const { prepareChat, runChat } = await import("../../lib/server/answer-pipeline");
  const prepared = await prepareChat({ userId, question: "Stop late", mode: "quick" });
  const stop = new AbortController();
  const names: string[] = [];
  await runChat(prepared, {
    signal: stop.signal,
    emit: (name, data) => {
      names.push(name);
      if ((data as { detail?: string }).detail === "Quoting the sources") stop.abort();
    },
  });
  assert.equal(stop.signal.aborted, true);
  assert.equal(names.at(-1), "done");
  const { answer } = await storedAnswer(userId, prepared.conversationId);
  assert.equal(answer?.status, "complete");
  assert.match(answer?.content ?? "", /Newer detail \|$/);
});

test("the time limit keeps partial text and records GENERATION_TIMEOUT", { skip }, async (t) => {
  withEnv(t, { BEAMLING_FAKE_DELAY_MS: "40" });
  const userId = await createAccount(t);
  const { events, prepared } = await ask(userId, { question: "Slow", mode: "quick" }, AbortSignal.timeout(400));
  assert.equal(events.at(-1)?.name, "stage");
  const { answer } = await storedAnswer(userId, prepared.conversationId);
  assert.equal(answer?.status, "stopped");
  assert.equal(answer?.errorCode, "GENERATION_TIMEOUT");
});

test("research stops at its time share and the answer uses the sources found", { skip }, async (t) => {
  const userId = await createAccount(t);
  const { events, prepared } = await ask(
    userId,
    { question: "Slow [fixture:slow-search]", mode: "deep" },
    undefined,
    { researchMs: 500 },
  );
  assert.equal(events.at(-1)?.name, "done");
  const searches = events.filter((event) => event.name === "search").map((event) => event.data as { status: string });
  assert.equal(searches.at(-1)?.status, "failed", "the cancelled search is settled, not left spinning");
  const { answer } = await storedAnswer(userId, prepared.conversationId);
  assert.equal(answer?.status, "complete");
  assert.ok((answer?.sources?.length ?? 0) > 0);
  assert.match(answer?.content ?? "", /\[1\]/);
});

test("Answer now ends Deeper research and writes from the sources found", { skip }, async (t) => {
  const userId = await createAccount(t);
  const answerNow = new AbortController();
  // The slow fixture hangs on its last search, so only Answer now ends research before the time share.
  setTimeout(() => answerNow.abort(), 300);
  const { events, prepared } = await ask(
    userId,
    { question: "Deep dive [fixture:slow-search]", mode: "deeper" },
    undefined,
    { researchMs: 60_000, answerNow: answerNow.signal },
  );
  assert.equal(events.at(-1)?.name, "done");
  const stages = events.filter((event) => event.name === "stage").map((event) => (event.data as { detail?: string }).detail ?? "");
  assert.ok(stages.some((detail) => detail.startsWith("Answering now")));
  const { answer } = await storedAnswer(userId, prepared.conversationId);
  assert.equal(answer?.status, "complete");
  assert.ok((answer?.sources?.length ?? 0) > 0);
});

test("links in the question are read as sources; their text is never stored", { skip }, async (t) => {
  const userId = await createAccount(t);
  const { events, prepared } = await ask(userId, {
    question: "Summarize https://example.com/fixture-page and https://example.com/unreadable.",
    mode: "quick",
  });
  assert.equal(events.at(-1)?.name, "done");
  const reads = events
    .filter((event) => event.name === "search" && (event.data as { read?: boolean }).read)
    .map((event) => event.data as { query: string; status: string });
  assert.deepEqual(
    reads.filter((trace) => trace.status !== "searching"),
    [
      { query: "https://example.com/fixture-page", status: "done", read: true },
      { query: "https://example.com/unreadable", status: "failed", read: true },
    ],
  );
  const sent = eventData<{ title: string; url: string; content?: string }[]>(events, "sources");
  assert.equal(sent[0].url, "https://example.com/fixture-page");
  assert.equal(sent[0].title, "Fixture page");
  assert.equal("content" in sent[0], false, "the page text stays on the server");
  const { answer } = await storedAnswer(userId, prepared.conversationId);
  assert.equal(answer?.sources?.[0].url, "https://example.com/fixture-page");
  assert.equal(answer?.sources?.some((source) => "content" in source), false);
  assert.equal(answer?.searchFailures ?? 0, 0, "a page that could not be read is not a failed search");
});

test("research past its share keeps going until a search has returned results", { skip }, async (t) => {
  // Every fixture step takes 40 ms, so the 10 ms research share ends before the only search does.
  withEnv(t, { BEAMLING_FAKE_DELAY_MS: "40" });
  const userId = await createAccount(t);
  const { events, prepared } = await ask(userId, { question: "Slow model", mode: "quick" }, undefined, { researchMs: 10 });
  assert.equal(events.at(-1)?.name, "done");
  const { answer } = await storedAnswer(userId, prepared.conversationId);
  assert.equal(answer?.status, "complete");
  assert.equal(answer?.noSources, false, "a slow start is not reported as a search without results");
  assert.ok((answer?.sources?.length ?? 0) > 0);
});

test("NUL characters never reach Postgres", { skip }, async (t) => {
  const { createConversation, createExchange } = await import("../../lib/server/repo");
  const userId = await createAccount(t);
  const conversation = await createConversation(userId, "quick");
  const { questionText } = await createExchange({
    userId,
    conversationId: conversation.id,
    question: "a\u0000b",
    mode: "quick",
    llmModel: "m",
  });
  assert.equal(questionText, "ab");
  const { asUser, db } = await import("../../lib/server/db");
  const { messages } = await import("../../lib/server/schema");
  const { eq } = await import("drizzle-orm");
  const [stored] = await asUser(userId, () =>
    db.select({ content: messages.content }).from(messages).where(eq(messages.conversationId, conversation.id)),
  );
  assert.match(stored.content, /^enc:v1:/, "message content is encrypted at rest");
});

test("retrying a failed answer replaces it and reuses the question", { skip }, async (t) => {
  const { completeAssistant, createConversation, createExchange, getConversation } = await import("../../lib/server/repo");
  const { ApiError } = await import("../../lib/server/http");
  const userId = await createAccount(t);
  const conversation = await createConversation(userId, "quick");
  const first = await createExchange({ userId, conversationId: conversation.id, question: "Retry me", mode: "quick", llmModel: "m" });
  await completeAssistant({ userId, messageId: first.assistantMessage.id, content: "", status: "error", errorCode: "PROVIDER_UNAVAILABLE" });

  const { events, prepared } = await ask(userId, { conversationId: conversation.id, retryOf: first.assistantMessage.id, mode: "quick" });
  assert.equal(events.at(-1)?.name, "done");
  assert.equal(prepared.question, "Retry me");
  assert.equal(prepared.userMessageId, first.userMessage.id);
  assert.deepEqual(prepared.history, [], "the retried question is not repeated in the history");

  const stored = await getConversation(userId, conversation.id);
  assert.deepEqual(
    stored?.messages.map((message) => [message.role, message.status]),
    [
      ["user", "complete"],
      ["assistant", "complete"],
    ],
  );
  await assert.rejects(
    ask(userId, { conversationId: conversation.id, retryOf: first.assistantMessage.id, mode: "quick" }),
    (error) => error instanceof ApiError && error.code === "MESSAGE_NOT_FOUND",
  );
});

test("a retry can use another model for that answer only", { skip }, async (t) => {
  const { ensureSettings } = await import("../../lib/server/repo");
  const { ApiError } = await import("../../lib/server/http");
  const { DEFAULT_LLM_MODEL } = await import("../../lib/provider-catalog");
  const other = "google/gemma-4-31b-it:free";
  assert.notEqual(other, DEFAULT_LLM_MODEL);
  const userId = await createAccount(t);
  const first = await ask(userId, { question: "Which model?", mode: "quick" });
  const conversationId = first.prepared.conversationId;

  const again = await ask(userId, { conversationId, retryOf: first.prepared.messageId, llmModel: other, mode: "quick" });
  assert.equal(again.events.at(-1)?.name, "done");
  assert.equal(again.prepared.llm.id, other);
  const { answer } = await storedAnswer(userId, conversationId);
  assert.equal(answer?.llmModel, other);
  assert.equal((await ensureSettings(userId)).llmModel, DEFAULT_LLM_MODEL, "the default model is unchanged");

  await assert.rejects(
    ask(userId, { conversationId, retryOf: again.prepared.messageId, llmModel: "deepseek:deepseek-flash", mode: "quick" }),
    (error) => error instanceof ApiError && error.code === "CREDENTIAL_MISSING",
  );
  const kept = await storedAnswer(userId, conversationId);
  assert.equal(kept.answer?.id, again.prepared.messageId, "a refused retry keeps the answer");
});

test("the latest complete answer can be regenerated, and its question edited; older ones cannot", { skip }, async (t) => {
  const { createExchange, getConversation } = await import("../../lib/server/repo");
  const { ApiError } = await import("../../lib/server/http");
  const userId = await createAccount(t);
  const first = await ask(userId, { question: "Original first question", mode: "quick" });
  const conversationId = first.prepared.conversationId;

  // Regenerate: same question row, a new answer in place of the old one.
  const again = await ask(userId, { conversationId, retryOf: first.prepared.messageId, mode: "deep" });
  assert.equal(again.prepared.userMessageId, first.prepared.userMessageId);
  assert.equal(again.prepared.question, "Original first question");
  let stored = await getConversation(userId, conversationId);
  assert.deepEqual(stored?.messages.map((message) => message.id), [first.prepared.userMessageId, again.prepared.messageId]);
  assert.equal(stored?.messages[1].mode, "deep", "the new answer uses the mode picked now");

  // Edit: the question text is rewritten and the title it gave follows.
  const edited = await ask(userId, { conversationId, retryOf: again.prepared.messageId, question: "Edited first question", mode: "quick" });
  assert.equal(edited.prepared.question, "Edited first question");
  stored = await getConversation(userId, conversationId);
  assert.deepEqual(stored?.messages.map((message) => message.content).slice(0, 1), ["Edited first question"]);
  assert.equal(stored?.messages.length, 2);
  assert.equal(stored?.title, "Edited first question");

  // A second exchange: the first answer is no longer the latest, and a second question's edit keeps the title.
  const second = await ask(userId, { conversationId, question: "Second question", mode: "quick" });
  await assert.rejects(
    ask(userId, { conversationId, retryOf: edited.prepared.messageId, mode: "quick" }),
    (error) => error instanceof ApiError && error.code === "RETRY_NOT_ALLOWED",
  );
  await ask(userId, { conversationId, retryOf: second.prepared.messageId, question: "Second, edited", mode: "quick" });
  stored = await getConversation(userId, conversationId);
  assert.equal(stored?.title, "Edited first question");
  assert.deepEqual(stored?.messages.filter((message) => message.role === "user").map((message) => message.content), [
    "Edited first question",
    "Second, edited",
  ]);

  // An answer still being written cannot be replaced.
  const running = await createExchange({ userId, conversationId, question: "Third", mode: "quick", llmModel: "m" });
  await assert.rejects(
    ask(userId, { conversationId, retryOf: running.assistantMessage.id, mode: "quick" }),
    (error) => error instanceof ApiError && (error.code === "RETRY_NOT_ALLOWED" || error.code === "SERVER_BUSY" || error.code === "GENERATION_IN_PROGRESS"),
  );
});

test("a text file is stored by name only, reaches every step and is re-read from a follow-up's context", { skip }, async (t) => {
  const { getConversation } = await import("../../lib/server/repo");
  const userId = await createAccount(t);
  const file = { id: "00000000-0000-4000-8000-0000000000f1", name: "notes.md", text: "The launch moved to May." };
  const first = await ask(userId, { question: "Summarize my notes", files: [file], mode: "quick" });
  assert.deepEqual(first.prepared.attachments, [{ id: file.id, kind: "text", name: "notes.md" }]);
  assert.deepEqual(first.prepared.files, [file]);
  let { answer } = await storedAnswer(userId, first.prepared.conversationId);
  assert.match(answer?.content ?? "", /^The model saw 1 file\./);
  const stored = await getConversation(userId, first.prepared.conversationId);
  assert.ok(!JSON.stringify(stored).includes("launch moved"), "the file text is not stored");

  // A follow-up: the browser re-sends the file; one it never attached is ignored.
  const stray = { id: "00000000-0000-4000-8000-0000000000f2", name: "other.txt", text: "unrelated" };
  const followUp = await ask(userId, {
    conversationId: first.prepared.conversationId,
    question: "And the date?",
    contextFiles: [file, stray],
    mode: "quick",
  });
  assert.deepEqual(followUp.prepared.files, [file]);
  ({ answer } = await storedAnswer(userId, first.prepared.conversationId));
  assert.match(answer?.content ?? "", /^The model saw 1 file\./);

  // Without the file (expired on the device), the prompt says it is gone.
  const without = await ask(userId, { conversationId: first.prepared.conversationId, question: "Once more", mode: "quick" });
  assert.deepEqual(without.prepared.files, []);
  ({ answer } = await storedAnswer(userId, first.prepared.conversationId));
  assert.doesNotMatch(answer?.content ?? "", /The model saw/);
});

test("one DeepSeek key runs both the model and search, and is read once", { skip }, async (t) => {
  const { updateSettings } = await import("../../lib/server/repo");
  const userId = await createAccount(t, { keys: false });
  await saveKey(userId, "llm", "deepseek", "test-deepseek");
  await updateSettings(userId, { llmModel: "deepseek:deepseek-flash", defaultSearchProvider: "deepseek" });

  const { prepared } = await ask(userId, { question: "What is alpha?", mode: "quick" });
  assert.equal(prepared.llm.provider, "deepseek");
  assert.equal(prepared.llm.apiModel, "deepseek-flash");
  assert.equal(prepared.searchProvider, "deepseek");
  assert.equal(prepared.llmKey, "test-deepseek");
  assert.equal(prepared.searchKey, "test-deepseek");
  const { answer } = await storedAnswer(userId, prepared.conversationId);
  assert.equal(answer?.status, "complete");
  assert.equal(answer?.llmModel, "deepseek:deepseek-flash");
  assert.equal(answer?.searchProvider, "deepseek");
});

test("a missing key names the provider of the selected model", { skip }, async (t) => {
  const { ApiError } = await import("../../lib/server/http");
  const { updateSettings } = await import("../../lib/server/repo");
  const userId = await createAccount(t);
  await updateSettings(userId, { llmModel: "deepseek:deepseek-flash" });
  await assert.rejects(
    ask(userId, { question: "Hi", mode: "quick" }),
    (error) => error instanceof ApiError && error.code === "CREDENTIAL_MISSING" && error.provider === "deepseek",
  );
});

test("a search scope reaches the provider; only its focus is stored", { skip }, async (t) => {
  const userId = await createAccount(t);
  const { events, prepared } = await ask(userId, {
    question: "Rust async runtimes domain:docs.rs",
    mode: "quick",
    scope: { focus: "discussions", sites: ["reddit.com"], freshnessDays: 7 },
  });
  assert.deepEqual(prepared.scope.sites, ["reddit.com", "docs.rs"]);
  const sources = eventData<{ title: string }[]>(events, "sources");
  assert.match(sources[0].title, /\[discussions, reddit\.com, docs\.rs\]/);
  assert.equal(eventData<{ searchFocus: string }>(events, "usage").searchFocus, "discussions");
  const { answer } = await storedAnswer(userId, prepared.conversationId);
  assert.equal(answer?.searchFocus, "discussions");
  assert.equal(answer?.usage?.searchFocus, "discussions");

  const { asUser, db } = await import("../../lib/server/db");
  const { messages } = await import("../../lib/server/schema");
  const { eq } = await import("drizzle-orm");
  const [row] = await asUser(userId, () =>
    db.select({ searchFocus: messages.searchFocus }).from(messages).where(eq(messages.id, prepared.messageId)),
  );
  assert.equal(row.searchFocus, "discussions");
});

test("no sources within a scope says the scope may be too narrow", { skip }, async (t) => {
  const userId = await createAccount(t);
  const { prepared } = await ask(userId, { question: "no sources here", mode: "quick", scope: { focus: "academic", sites: [] } });
  const { answer } = await storedAnswer(userId, prepared.conversationId);
  assert.equal(answer?.noSources, true);
  assert.match(answer?.content ?? "", /search scope you chose/);
});
