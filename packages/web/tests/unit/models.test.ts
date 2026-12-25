import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import type { LlmProvider } from "../../lib/contracts";
import { modelsFrom, type SourceProviders } from "../../lib/models-dev";
import { modelId, modelInfo, parseModelId, setModels, suggestedModels } from "../../lib/provider-catalog";
import { validateProviderKey, llmAdapter } from "../../lib/server/providers";
import { openRouterAccount } from "../../lib/server/providers/openrouter";
import { modelHttpError, streamChat, type ChatPurpose } from "../../lib/server/providers/llm";
import { currentModels } from "../../lib/server/models";
import { safeMessage } from "../../lib/server/log";
import { jsonResponse, mockFetch } from "../helpers";
import { configureUnitEnv, isApiError } from "./helpers";

configureUnitEnv();

const entry = (id: string, family: string, release_date: string, more: object = {}) => ({
  [id]: { id, name: id, family, release_date, tool_call: true, modalities: { input: ["text"], output: ["text"] }, ...more },
});

test("a family suggests its newest stable releases, never a variant", () => {
  const source: SourceProviders = {
    anthropic: {
      models: {
        ...entry("claude-sonnet-5", "claude-sonnet", "2026-06-01"),
        ...entry("claude-sonnet-5-6", "claude-sonnet", "2026-12-01", { cost: { input: 2, output: 10, cache_read: 0.1 } }),
        ...entry("claude-sonnet-5-6-healthcare", "claude-sonnet", "2026-12-20"),
        ...entry("claude-sonnet-6", "claude-sonnet", "2026-12-22", { status: "beta" }),
        ...entry("claude-sonnet-4", "claude-sonnet", "2026-12-23", { status: "deprecated" }),
        ...entry("claude-voice", "claude-haiku", "2026-12-23", { tool_call: false }),
      },
    },
    google: {
      models: {
        ...entry("gemini-flash-latest", "gemini-flash", "2026-12-20"),
        ...Object.assign({}, ...["argon", "carbon", "hydrogen", "neon", "helium"].map((name, month) => entry(`gemini-4-${name}`, "gemini", `2026-0${month + 1}-01`))),
      },
    },
    mistral: {
      models: { ...entry("mistral-small-4", "mistral-small", "2026-09-02"), ...entry("mistral-small-latest", "mistral-small", "2026-09-02") },
    },
  };
  const models = modelsFrom(source);
  const suggested = models.filter((model) => model.suggested).map((model) => model.id);
  assert.deepEqual(suggested, [
    "anthropic:claude-sonnet-5-6",
    ...["helium", "neon", "hydrogen", "carbon"].map((name) => `google:gemini-4-${name}`),
    "mistral:mistral-small-latest",
  ]);
  const ids = models.map((model) => model.id);
  assert.ok(ids.includes("anthropic:claude-sonnet-6"), "a beta can still be found");
  assert.ok(!ids.includes("anthropic:claude-sonnet-4") && !ids.includes("anthropic:claude-voice"));
  assert.deepEqual(models[0].price, { input: 2, output: 10, cached: 0.1 });
});

test("a slow models.dev does not hold up the list", async (t) => {
  // A copy of its own: the refresh timer is kept per module.
  const copy: string = "../../lib/server/models.ts?slow";
  const { currentModels: list } = (await import(copy)) as { currentModels: typeof currentModels };
  mockFetch(t, (_url, init) => new Promise<Response>((_, reject) => init?.signal?.addEventListener("abort", () => reject(new Error("aborted")))));
  const started = Date.now();
  assert.ok((await list()).length > 100);
  assert.ok(Date.now() - started < 3_000);
});

test("model ids name their provider; OpenRouter ids stay bare", () => {
  assert.deepEqual(parseModelId("anthropic:claude-opus-5-6"), { provider: "anthropic", apiModel: "claude-opus-5-6" });
  assert.deepEqual(parseModelId("google/gemma-4-31b-it:free"), { provider: "openrouter", apiModel: "google/gemma-4-31b-it:free" });
  assert.deepEqual(parseModelId("~openai/gpt-luna-latest"), { provider: "openrouter", apiModel: "~openai/gpt-luna-latest" });
  for (const bad of ["", "gpt-6", "openai:", "a/b c", "openrouter:x", `a/${"x".repeat(200)}`]) assert.equal(parseModelId(bad), null, bad);
  assert.equal(modelId("mistral", "mistral-large-4"), "mistral:mistral-large-4");
  assert.equal(modelInfo("openai:gpt-from-tomorrow")?.name, "gpt-from-tomorrow");
});

test("the live list replaces the built one only when every provider is in it", async (t) => {
  const built = (await import("../../lib/generated/models.json")).default;
  let body: unknown = { anthropic: { models: {} } };
  const calls = mockFetch(t, () => jsonResponse(body));
  assert.equal((await currentModels()).length, built.length);
  body = {};
  await currentModels();
  assert.deepEqual(calls, ["https://models.dev/api.json"], "a failed refresh waits before trying again");
  for (const provider of ["openrouter", "anthropic", "openai", "google", "mistral", "deepseek"] as const) {
    assert.ok(suggestedModels(provider).length >= 2, provider);
  }
});

const sse = (events: { event?: string; data: unknown }[]) =>
  new Response(events.map(({ event, data }) => `${event ? `event: ${event}\n` : ""}data: ${JSON.stringify(data)}\n\n`).join(""), {
    headers: { "Content-Type": "text/event-stream" },
  });

/** A finished "Hello" as each provider streams it: 1,000 tokens in, 100 out. */
const REPLIES: Record<Exclude<LlmProvider, "openrouter" | "deepseek">, () => Response> = {
  anthropic: () =>
    sse(
      [
        { type: "message_start", message: { id: "m", type: "message", role: "assistant", model: "claude-opus-5-6", content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1000, output_tokens: 0 } } },
        { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } },
        { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "Hello" } },
        { type: "content_block_stop", index: 0 },
        { type: "message_delta", delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 100 } },
        { type: "message_stop" },
      ].map((data) => ({ event: data.type, data })),
    ),
  openai: () =>
    sse(
      [
        { type: "response.created", response: { id: "r", created_at: 1, model: "gpt-6-luna" } },
        { type: "response.output_item.added", output_index: 0, item: { type: "message", id: "i" } },
        { type: "response.output_text.delta", item_id: "i", output_index: 0, content_index: 0, delta: "Hello", logprobs: [] },
        { type: "response.output_item.done", output_index: 0, item: { type: "message", id: "i" } },
        { type: "response.completed", response: { incomplete_details: null, usage: { input_tokens: 1000, output_tokens: 100 } } },
      ].map((data) => ({ data })),
    ),
  google: () =>
    sse([
      {
        data: {
          candidates: [{ content: { role: "model", parts: [{ text: "Hello" }] }, finishReason: "STOP", index: 0 }],
          usageMetadata: { promptTokenCount: 1000, candidatesTokenCount: 100, totalTokenCount: 1100 },
          modelVersion: "gemini-flash-latest",
        },
      },
    ]),
  mistral: () =>
    sse([
      { data: { id: "c", object: "chat.completion.chunk", created: 1, model: "mistral-large-4", choices: [{ index: 0, delta: { role: "assistant", content: "Hello" }, finish_reason: null }] } },
      { data: { id: "c", object: "chat.completion.chunk", created: 1, model: "mistral-large-4", choices: [{ index: 0, delta: { content: "" }, finish_reason: "stop" }], usage: { prompt_tokens: 1000, completion_tokens: 100, total_tokens: 1100 } } },
    ]),
};

interface Sent {
  url: string;
  headers: Headers;
  body: Record<string, unknown>;
}

function record(t: TestContext, reply: () => Response): Sent[] {
  const sent: Sent[] = [];
  mockFetch(t, (url, init) => {
    sent.push({ url, headers: new Headers(init?.headers), body: JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown> });
    return reply();
  });
  return sent;
}

const ask = (id: string, purpose: ChatPurpose = "answer") => {
  const model = modelInfo(id)!;
  return streamChat({ provider: model.provider, adapter: llmAdapter(model.provider), purpose, key: "test-key", model, messages: [{ role: "user", content: "hi" }], maxTokens: 500 });
};

test("each direct provider gets its own key and format, and its answer is priced from the list", async (t) => {
  const cases = [
    { id: "anthropic:claude-opus-5-6", host: "api.anthropic.com", header: "x-api-key", key: "test-key" },
    { id: "openai:gpt-6-luna", host: "api.openai.com", header: "authorization", key: "Bearer test-key" },
    { id: "google:gemini-flash-latest", host: "generativelanguage.googleapis.com", header: "x-goog-api-key", key: "test-key" },
    { id: "mistral:mistral-large-4", host: "api.mistral.ai", header: "authorization", key: "Bearer test-key" },
  ] as const;
  for (const { id, host, header, key } of cases) {
    const model = modelInfo(id)!;
    assert.ok(model.price, id);
    const sent = record(t, REPLIES[model.provider as keyof typeof REPLIES]);
    const result = await ask(id);
    assert.equal(result.content, "Hello", id);
    assert.equal(new URL(sent[0].url).hostname, host);
    assert.equal(sent[0].headers.get(header), key);
    assert.equal(result.usage.promptTokens, 1000, id);
    assert.ok(Math.abs(result.usage.costUsd - (1000 * model.price.input + 100 * model.price.output) / 1e6) < 1e-9, id);
  }
});

test("OpenAI is told not to keep the response, and Claude gets no temperature", async (t) => {
  let sent = record(t, REPLIES.openai);
  await ask("openai:gpt-6-luna");
  assert.equal(sent[0].body.store, false);
  assert.ok(sent[0].url.endsWith("/responses"));
  sent = record(t, REPLIES.anthropic);
  await ask("anthropic:claude-opus-5-6", "plan");
  assert.equal(sent[0].body.temperature, undefined);
});

test("an OpenAI stream that stops before its completion event is not a finished answer", async (t) => {
  record(t, () =>
    sse([
      { data: { type: "response.created", response: { id: "r", created_at: 1, model: "gpt-6-luna" } } },
      { data: { type: "response.output_item.added", output_index: 0, item: { type: "message", id: "i" } } },
      { data: { type: "response.output_text.delta", item_id: "i", output_index: 0, content_index: 0, delta: "Hel", logprobs: [] } },
    ]),
  );
  await assert.rejects(() => ask("openai:gpt-6-luna"), isApiError("PROVIDER_UNAVAILABLE", "openai"));
});

test("direct keys are checked on the free model list", async (t) => {
  const calls = mockFetch(t, () => jsonResponse({ data: [] }));
  for (const provider of ["anthropic", "openai", "google", "mistral"] as const) await validateProviderKey(provider, "test-key");
  assert.ok(calls.every((url) => /\/models(\?|$)/.test(url)));

  mockFetch(t, () => jsonResponse({ error: { message: "API key not valid. Please pass a valid API key." } }, 400));
  await assert.rejects(() => validateProviderKey("google", "bad"), isApiError("CREDENTIAL_INVALID", "google"));
  mockFetch(t, () => jsonResponse({ detail: "Invalid API Key" }, 401));
  await assert.rejects(() => validateProviderKey("mistral", "bad"), isApiError("CREDENTIAL_INVALID", "mistral"));
  mockFetch(t, () => jsonResponse({ error: { message: "You have insufficient permissions. Missing scopes: api.model.read." } }, 403));
  await validateProviderKey("openai", "restricted");
});

test("spent credit is told apart from a rate limit", () => {
  assert.equal(modelHttpError("anthropic", 400, "Your credit balance is too low to access the Anthropic API.").code, "INSUFFICIENT_CREDITS");
  assert.equal(modelHttpError("openai", 429, "You exceeded your current quota, please check your plan.").code, "INSUFFICIENT_CREDITS");
  assert.equal(modelHttpError("google", 429, "You exceeded your current quota. Please retry in 20s.").code, "PROVIDER_RATE_LIMITED");
});

test("OpenRouter gets the EU address and the host rule", async (t) => {
  const model = modelInfo("vendor/model")!;
  const reply = () =>
    sse([{ data: { model: "vendor/model", choices: [{ delta: { content: "Hello" }, finish_reason: "stop" }], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2, cost: 0 } } }]);
  const send = async (routing: Parameters<typeof openRouterAccount>[1]) => {
    const sent = record(t, reply);
    await streamChat({ provider: "openrouter", adapter: llmAdapter("openrouter"), key: "sk", model, routing, messages: [{ role: "user", content: "hi" }], maxTokens: 5 });
    return sent[0];
  };
  const plain = await send({ europe: false, hosts: "any", list: ["ignored"] });
  assert.equal(new URL(plain.url).hostname, "openrouter.ai");
  assert.equal(plain.body.provider, undefined);
  const europe = await send({ europe: true, hosts: "only", list: ["nextbit"] });
  assert.equal(new URL(europe.url).hostname, "eu.openrouter.ai");
  assert.deepEqual(europe.body.provider, { only: ["nextbit"] });
  assert.deepEqual((await send({ europe: false, hosts: "except", list: ["xiaomi"] })).body.provider, { ignore: ["xiaomi"] });
  assert.match(modelHttpError("openrouter", 404, "No allowed providers are available for the selected model.").message, /hosts you allow/);
});

test("the OpenRouter account lists its models and hosts, and survives either failing", async (t) => {
  const routing = { europe: false, hosts: "any" as const, list: [] };
  mockFetch(t, (url) =>
    url.endsWith("/models/user")
      ? jsonResponse({ data: [{ id: "a/b" }] })
      : jsonResponse({ data: [{ slug: "z", name: "Zed", headquarters: "ES", datacenters: ["ES"] }, { slug: "a", name: "Abe" }] }),
  );
  assert.deepEqual(await openRouterAccount("sk", routing), {
    allowed: ["a/b"],
    hosts: [
      { slug: "a", name: "Abe", headquarters: null, datacenters: [] },
      { slug: "z", name: "Zed", headquarters: "ES", datacenters: ["ES"] },
    ],
  });
  mockFetch(t, () => jsonResponse({}, 500));
  assert.deepEqual(await openRouterAccount("sk", routing), { allowed: null, hosts: [] });
});

test("logs never carry a provider key, in any provider's format", () => {
  for (const prefix of ["sk-ant-api03-", "sk-proj-", "sk-or-v1-", "AIzaSy"]) {
    const key = prefix + "x1".repeat(8);
    assert.ok(!safeMessage(`Rejected ${key} today`).includes(key), key);
  }
  assert.equal(safeMessage("Incorrect API key provided: abc***xyz. Find it"), "Incorrect API key provided: [redacted] Find it");
});

// Last: it replaces the list the other tests read.
test("an unlisted model has no assumed price or abilities", () => {
  setModels([]);
  assert.deepEqual(modelInfo("openai:x1"), { id: "openai:x1", name: "x1", provider: "openai", apiModel: "x1", vision: false });
});
