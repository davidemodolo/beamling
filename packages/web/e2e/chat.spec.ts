import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import {
  answers,
  ask,
  composer,
  connectKeys,
  createConversation,
  openOptions,
  removeKeys,
  sidebarItem,
  signIn,
  watchConsole,
  workingAnswer,
} from "./helpers";

test("a question typed before the page is interactive is kept", async ({ page }) => {
  await connectKeys(page.request);
  let run = () => {};
  const typed = new Promise<void>((resolve) => (run = resolve));
  await page.route("**/_next/static/**/*.js*", async (route) => {
    await typed;
    await route.continue();
  });
  await page.goto("/", { waitUntil: "commit" });
  await composer(page).fill("Typed early");
  run();
  await expect(page.getByRole("button", { name: "Send question" })).toBeEnabled();
  await expect(composer(page)).toHaveValue("Typed early");
});

test("a Quick answer streams with citations, cost breakdown and sources", async ({ page }) => {
  const problems = watchConsole(page);
  await connectKeys(page.request);
  await page.goto("/");
  await ask(page, "What is Beamling?");
  await expect(workingAnswer(page)).toBeVisible();
  await expect(page).toHaveURL(/\/chat\/[0-9a-f-]{36}$/);
  const answer = answers(page).last();
  await expect(answer).toContainText("fixture answer", { timeout: 20_000 });
  const meta = answer.locator(".answer-footer .meta");
  await expect(meta).toContainText("Nemotron 3.5 Super");
  await expect(meta).toContainText("1 search ");
  await expect(meta.locator("time")).toHaveText(/^\d{1,2} \w+ \d{4}, \d{2}:\d{2}$/);
  await expect(answer.locator("summary").filter({ hasText: "Searches" })).toBeVisible();
  await answer.locator("summary").filter({ hasText: "Searches" }).click();
  await expect(answer.locator(".trace-query")).toContainText("What is Beamling?");
  await answer.locator("summary").filter({ hasText: "Model reasoning" }).click();
  await expect(answer).toContainText("checked the three fixture sources");
  await expect(answer.locator("table")).toBeVisible();
  await expect(answer.locator("th")).toContainText(["Source", "Finding"]);
  await expect(workingAnswer(page)).toHaveCount(0);

  // A citation opens the passage it rests on.
  await expect(answer).not.toContainText("evidence");
  const cite = answer.locator("[data-citation='1']").first();
  await cite.click();
  const quote = page.getByRole("dialog", { name: /^Source 1:/ });
  await expect(quote.locator("q")).toHaveText("A concise overview of");
  await expect(quote.getByRole("link")).toHaveAttribute("href", "https://example.org/beamling-overview");
  await expect(page.locator("#source-1")).toHaveClass(/is-active/);
  const [from, card] = [await cite.boundingBox(), await quote.boundingBox()];
  expect(card!.x).toBeLessThanOrEqual(from!.x);
  expect(card!.x + card!.width).toBeGreaterThanOrEqual(from!.x + from!.width);
  await cite.click();
  await expect(quote).toHaveCount(0);
  // The same source cited again shows the passages of that sentence only, under one number.
  await answer.locator("[data-citation='1']").nth(1).click();
  await expect(quote.locator("q")).toHaveText(["This fixture source is used when BEAMLING_FAKE_PROVIDERS=1.", "fixture source is used"]);
  await expect(answer.locator("[data-citation='1']")).toHaveCount(2);
  // The window may cover its neighbours.
  await page.keyboard.press("Escape");
  // A quote leaves a hidden panel hidden; a citation without a verified one opens the sources on its card.
  const pane = page.locator("#sources-pane");
  await page.getByRole("button", { name: "Hide sources" }).click();
  await cite.click();
  await expect(quote).toBeVisible();
  await expect(pane).toHaveCount(0);
  await page.keyboard.press("Escape");
  // Too low for every card: the panel has to scroll to the cited one as it opens.
  const size = page.viewportSize()!;
  await page.setViewportSize({ width: size.width, height: 420 });
  await answer.locator("[data-citation='3']").first().click();
  await expect(pane).toBeVisible();
  await expect(page.locator("#source-3")).toHaveClass(/is-active/);
  await expect(page.locator("#source-3")).toBeInViewport({ ratio: 0.9 });
  expect(await pane.locator(".sources-list").evaluate((list) => list.scrollTop)).toBeGreaterThan(0);
  await page.setViewportSize(size);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator("#source-1 q")).toHaveCount(3);
  await expect(page.locator("#source-2 .source-snippet")).toBeVisible();
  await expect(page.locator("#source-2 q")).toHaveCount(0);

  // The answer's details open on request.
  await expect(meta).toBeHidden();
  const details = answer.getByRole("button", { name: "Answer details" });
  await details.click();
  await expect(meta).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(meta).toBeHidden();
  await expect(details).toBeFocused();

  // Selected text in the question stands out from its bubble.
  const colors = await page.locator(".message-user .bubble").evaluate((bubble) => [getComputedStyle(bubble).backgroundColor, getComputedStyle(bubble, "::selection").backgroundColor]);
  expect(colors[1]).not.toBe(colors[0]);

  // The trace and reasoning survive a reload and start collapsed again.
  await page.reload();
  const reloaded = answers(page).last();
  await expect(reloaded.locator("summary").filter({ hasText: "Searches" })).toBeVisible();
  await expect(reloaded.locator("summary").filter({ hasText: "Model reasoning" })).toBeVisible();
  await expect(reloaded.locator("details.trace").first()).not.toHaveAttribute("open");
  await expect(page.locator(".message-user .bubble")).toHaveText(["What is Beamling?"]);
  await expect(sidebarItem(page, "What is Beamling?")).toBeVisible();
  expect(problems).toEqual([]);
});

test("a different search provider can be selected for an answer", async ({ page }) => {
  await connectKeys(page.request);
  const tavily = await page.request.post("/api/credentials", {
    data: { provider: "tavily", key: "test-tavily-key" },
  });
  expect(tavily.status()).toBe(201);

  await page.goto("/");
  const panel = await openOptions(page);
  await panel.getByRole("button", { name: /^Search provider:/ }).click();
  await expect(panel.getByRole("radio", { name: "News" })).toHaveCount(0);
  await page.getByRole("option", { name: /Tavily/ }).click();
  // Only some providers filter news: going back to Brave drops the choice.
  const button = page.locator(".scope-picker > button");
  await panel.getByText("News", { exact: true }).click();
  await expect(button).toHaveText("News");
  await panel.getByRole("button", { name: /^Search provider:/ }).click();
  await page.getByRole("option", { name: /Brave/ }).click();
  await expect(button).toHaveText("Options");
  await expect(panel.getByRole("radio", { name: "Web" })).toBeChecked();
  await panel.getByRole("button", { name: /^Search provider:/ }).click();
  await page.getByRole("option", { name: /Tavily/ }).click();
  await panel.getByText("Web", { exact: true }).click();
  // Escape closes the open list first, then the panel.
  await panel.getByRole("button", { name: /^Model:/ }).click();
  await expect(page.getByRole("listbox", { name: "Model" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("listbox")).toHaveCount(0);
  await expect(panel).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
  await ask(page, "Use Tavily for this answer");
  const answer = answers(page).last();
  await expect(answer).toContainText("fixture answer", { timeout: 20_000 });
  await expect(answer.locator(".answer-footer .meta")).toContainText("Tavily");
  await expect(answer.locator(".answer-footer .meta")).toContainText("1 search ");
  await page.reload();
  await expect(answers(page).last().locator(".answer-footer .meta")).toContainText("Tavily");
});

test("a search scope filters the next answer, and a scope with no sources offers the whole web", async ({ page }) => {
  await connectKeys(page.request);
  const bad = await page.request.post("/api/chat", {
    data: { question: "q", mode: "quick", scope: { focus: "web", sites: ["not a site"] } },
  });
  expect(bad.status()).toBe(400);

  await page.goto("/");
  const filters = page.getByRole("button", { name: /^Options/ });
  await expect(filters).toHaveAccessibleName("Options");
  const panel = await openOptions(page);
  await panel.getByText("Academic", { exact: true }).click();
  await expect(panel.getByRole("radio", { name: "Academic" })).toBeChecked();
  await expect(filters).toHaveText(/Academic/);
  await expect(panel.getByRole("radio", { name: "Any time" })).toBeChecked();
  await panel.getByLabel("Only these sites").fill("https://www.Reddit.com/r/rust");
  await panel.getByRole("button", { name: "Apply" }).click();
  await expect(filters).toHaveText(/reddit\.com/);
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);

  await ask(page, "Scoped question");
  const answer = answers(page).last();
  await expect(answer).toContainText("fixture answer", { timeout: 20_000 });
  await expect(answer.locator(".answer-footer .meta")).toContainText("Academic");
  const sourcesButton = answer.getByRole("button", { name: /^\d+ sources?$/ });
  await expect(sourcesButton).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator("#sources-pane")).toContainText("[academic, reddit.com]");
  await sourcesButton.click();
  await expect(page.locator("#sources-pane")).toHaveCount(0);
  await sourcesButton.click();
  await expect(page.locator("#sources-pane")).toBeVisible();

  await ask(page, "no sources within this scope");
  const empty = answers(page).last();
  await expect(empty).toContainText("search scope you chose", { timeout: 20_000 });
  await empty.getByRole("button", { name: "Search the whole web" }).click();
  await expect(filters).toHaveAccessibleName("Options");
  await expect(answers(page).last()).toContainText("Try rephrasing it", { timeout: 20_000 });
  await expect(page.getByRole("button", { name: "Search the whole web" })).toHaveCount(0);
});

test("a search provider without a key is marked and asks for a key", async ({ page }) => {
  await connectKeys(page.request);
  await page.goto("/");
  await (await openOptions(page)).getByRole("button", { name: /^Search provider:/ }).click();
  const exa = page.getByRole("option", { name: /Exa/ });
  await expect(exa).toContainText("no key");
  await exa.click();
  await ask(page, "This should not be sent");
  await expect(answers(page).last()).toContainText("Key needed");
});

test("Deeper mode runs a research loop and persists the mode", async ({ page }) => {
  const problems = watchConsole(page);
  await connectKeys(page.request);
  await page.goto("/");
  await page.getByRole("button", { name: "Deeper" }).click();
  await ask(page, "Research this question");
  const answer = answers(page).last();
  await expect(answer).toContainText("fixture answer", { timeout: 20_000 });
  await expect(page.locator(".topbar-title span")).toContainText("Deeper");
  await answer.locator("summary").filter({ hasText: "Searches" }).click();
  await expect(answer.locator(".trace-query")).toHaveCount(3);
  await expect(answer.locator(".trace-query").first()).toContainText("fixture deeper overview");
  await page.reload();
  await expect(page.locator(".topbar-title span")).toContainText("Deeper");
  expect(problems).toEqual([]);
});

test("Answer now ends Deeper research and writes the answer from the sources found", async ({ page }) => {
  const problems = watchConsole(page);
  await connectKeys(page.request);
  await page.goto("/");
  await page.getByRole("button", { name: "Deeper" }).click();
  // The slow fixture's last search never returns: only Answer now (or the time share) ends research.
  await ask(page, "Research slowly [fixture:slow-search]");
  const answerNow = workingAnswer(page).getByRole("button", { name: "Answer now" });
  await answerNow.click();
  const answer = answers(page).last();
  await expect(answer).toContainText("fixture answer", { timeout: 20_000 });
  await expect(answer.locator("summary").filter({ hasText: "Searches" })).toBeVisible();
  expect(problems).toEqual([]);
});

test("links in the question are read and cited as sources", async ({ page }) => {
  await connectKeys(page.request);
  await page.goto("/");
  await ask(page, "Summarize https://example.com/fixture-page please");
  const answer = answers(page).last();
  await expect(answer).toContainText("fixture answer", { timeout: 20_000 });
  await answer.locator("summary").filter({ hasText: "Searches and pages" }).click();
  await expect(answer.locator(".trace-list li").first()).toContainText("https://example.com/fixture-page");
  await expect(answer.locator(".trace-list li").first()).toContainText("read");
});

test("on a phone a citation opens its quote on screen, or the sources sheet when it has none", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 600 });
  await connectKeys(page.request);
  await page.goto("/");
  await ask(page, "What is Beamling?");
  await expect(workingAnswer(page)).toHaveCount(0, { timeout: 20_000 });
  const sheet = page.locator("#sources-sheet");
  await answers(page).last().locator("[data-citation='1']").first().click();
  await expect(page.getByRole("dialog", { name: /^Source 1:/ })).toBeInViewport({ ratio: 1 });
  await expect(sheet).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await answers(page).last().locator("[data-citation='3']").first().click();
  await expect(sheet.locator("#source-3")).toHaveClass(/is-active/);
  await expect(sheet.locator("#source-3")).toBeInViewport({ ratio: 0.9 });
  await expect(page.locator(".citation-popover")).toHaveCount(0);
});

test("switching conversations mid-answer keeps each answer in its own conversation", async ({ page }) => {
  await connectKeys(page.request);
  const other = await createConversation(page.request);
  await page.goto("/");
  // Leaving before the server has read the question would drop it.
  const accepted = page.waitForResponse("**/api/chat");
  await ask(page, "Question for A");
  await accepted;
  await expect(workingAnswer(page)).toBeVisible();
  await expect(page).toHaveURL(/\/chat\/[0-9a-f-]{36}$/);
  const first = page.url();

  await page.goto(`/chat/${other}`);
  await expect(page.getByText("Ask anything.")).toBeVisible();
  await expect(workingAnswer(page)).toHaveCount(0);
  await expect(page.locator(".thread").getByText("Question for A")).toHaveCount(0);
  await composer(page).fill("Question for B");
  await expect(page.getByRole("button", { name: "Send question" })).toBeEnabled();

  // A full navigation disconnected A's stream, which the server stores as stopped (never blank).
  await page.goto(first);
  const answer = answers(page).last();
  await expect(answer).toBeVisible();
  await expect(answer.getByText("Connection lost").or(answer.getByText("fixture answer"))).toBeVisible({
    timeout: 15_000,
  });
});

test("client-side navigation keeps the other answer streaming", async ({ page }) => {
  await connectKeys(page.request);
  await createConversation(page.request);
  await page.goto("/");
  await ask(page, "Keep streaming");
  await expect(workingAnswer(page)).toBeVisible();
  await expect(page).toHaveURL(/\/chat\/[0-9a-f-]{36}$/);
  const first = new URL(page.url()).pathname;

  // The sidebar link to the other (empty) conversation is a client-side navigation.
  await sidebarItem(page, "New conversation").getByRole("link").click();
  await expect(page.getByText("Ask anything.")).toBeVisible();
  await expect(workingAnswer(page)).toHaveCount(0);

  await sidebarItem(page, "Keep streaming").getByRole("link").click();
  await expect(page).toHaveURL(new RegExp(`${first}$`));
  await expect(answers(page).last()).toContainText("fixture answer", { timeout: 20_000 });
  await expect(answers(page).last().getByText("Generation stopped")).toHaveCount(0);
});

test("two chats answer at once, and a dot shows the one that ended unseen", async ({ page }) => {
  await connectKeys(page.request);
  await page.goto("/");
  await ask(page, "First parallel question");
  await expect(page).toHaveURL(/\/chat\/[0-9a-f-]{36}$/);
  const first = sidebarItem(page, "First parallel question");
  await expect(first.getByRole("img", { name: "Answer in progress" })).toBeVisible();

  await page.getByRole("link", { name: "New question" }).click();
  await expect(page.getByText("Ask anything.")).toBeVisible();
  await ask(page, "Second parallel question");
  const second = sidebarItem(page, "Second parallel question");
  await expect(second.getByRole("img", { name: "Answer in progress" })).toBeVisible();
  await expect(first.getByRole("img", { name: "Answer in progress" })).toBeVisible();

  await expect(first.getByRole("img", { name: "Answer ready" })).toBeVisible({ timeout: 20_000 });
  await expect(answers(page).last().locator(".answer-footer")).toBeVisible({ timeout: 20_000 });
  await expect(second.getByRole("img"), "the open chat needs no dot").toHaveCount(0);

  await page.setViewportSize({ width: 390, height: 800 });
  await expect(page.getByRole("button", { name: "Open conversations, new answers" })).toBeVisible();
  await page.setViewportSize({ width: 1280, height: 800 });

  await first.getByRole("link").click();
  await expect(answers(page).last()).toContainText("fixture answer");
  await expect(first.getByRole("img")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Open conversations, new answers" })).toHaveCount(0);
});

test("blocks move on Model reasoning until the answer begins", async ({ page }) => {
  await connectKeys(page.request);
  // An answer whose events the test sends itself, so it can stay in the reasoning phase.
  await page.addInitScript(() => {
    const original = window.fetch;
    window.fetch = (input, init) => {
      if (input !== "/api/chat") return original(input, init);
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          const send = (name: string, data: unknown) => controller.enqueue(new TextEncoder().encode(`event: ${name}\ndata: ${JSON.stringify(data)}\n\n`));
          Object.assign(window, { send });
          send("reasoning", { text: "Comparing the sources." });
        },
      });
      return Promise.resolve(new Response(body, { headers: { "Content-Type": "text/event-stream" } }));
    };
  });
  await page.goto("/");
  await ask(page, "Think about it");
  const summary = page.locator("summary").filter({ hasText: "Model reasoning" });
  await expect(summary.locator(".cubes.is-moving")).toBeVisible();
  await expect(summary).toHaveText("Model reasoning");
  await page.evaluate(() => (window as unknown as { send: (name: string, data: unknown) => void }).send("delta", { text: "The answer." }));
  await expect(page.getByText("The answer.")).toBeVisible();
  await expect(summary.locator(".cubes")).toBeVisible();
  await expect(summary.locator(".cubes.is-moving")).toHaveCount(0);
});

test("stop keeps the partial answer, and Ask again replaces it without repeating the question", async ({ page }) => {
  await connectKeys(page.request);
  await page.goto("/");
  await ask(page, "Stop and retry me");
  await expect(page.locator(".message-assistant .assistant-body").last()).toContainText("This is a fixture answer", { timeout: 15_000 });
  await page.getByRole("button", { name: "Stop generating" }).click();

  const stopped = answers(page).last();
  await expect(stopped.getByText("Generation stopped")).toBeVisible();
  await expect(stopped).toContainText("The partial answer was kept.");

  await stopped.getByRole("button", { name: "Ask again" }).click();
  await expect(answers(page).last()).toContainText("third records a limitation", { timeout: 20_000 });
  await expect(page.locator(".message-user .bubble")).toHaveText(["Stop and retry me"]);
  await expect(answers(page)).toHaveCount(1);

  await page.reload();
  await expect(page.locator(".message-user .bubble")).toHaveText(["Stop and retry me"]);
  await expect(answers(page)).toHaveCount(1);
});

test("a reload mid-answer shows the stored outcome, not a blank answer", async ({ page }) => {
  await connectKeys(page.request);
  await page.goto("/");
  await ask(page, "Reload me");
  await expect(page.locator(".message-assistant .assistant-body").last()).toContainText("This is a fixture answer", { timeout: 15_000 });
  await page.reload();
  const answer = answers(page).last();
  await expect(answer.getByText("Connection lost")).toBeVisible({ timeout: 15_000 });
  await expect(answer).toContainText("fixture");
  await expect(answer.getByRole("button", { name: "Ask again" })).toBeVisible();
});

test("a stop pressed before the server answers is stored as a stop, not as a lost connection", async ({ page }) => {
  await connectKeys(page.request);
  await page.goto("/");
  await page.route("**/api/chat", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1_000));
    await route.continue();
  });
  await ask(page, "Stop me at once");
  await page.getByRole("button", { name: "Stop generating" }).click();
  await expect(answers(page).last().getByText("Generation stopped")).toBeVisible({ timeout: 15_000 });
  await page.reload();
  await expect(answers(page).last().getByText("Generation stopped")).toBeVisible();
});

test("a failure before anything is stored can be retried as a new question", async ({ page }) => {
  await connectKeys(page.request);
  await page.goto("/");
  // The page must have loaded with the keys: without them it asks for one instead of sending.
  await page.waitForLoadState("networkidle");
  await removeKeys(page.request);
  await ask(page, "No keys yet");
  const failed = answers(page).last();
  await expect(failed).toContainText("Key needed");
  await connectKeys(page.request);
  await failed.getByRole("button", { name: "Retry" }).click();
  await expect(answers(page).last()).toContainText("fixture answer", { timeout: 20_000 });
  await expect(page.locator(".message-user .bubble")).toHaveText(["No keys yet"]);
  await expect(answers(page)).toHaveCount(1);
});

test("a new question clears an earlier failure that never reached the server", async ({ page }) => {
  await connectKeys(page.request);
  await page.goto("/");
  // The page must have loaded with the keys: without them it asks for one instead of sending.
  await page.waitForLoadState("networkidle");
  await removeKeys(page.request);
  await ask(page, "Before keys");
  await expect(answers(page).last()).toContainText("Key needed");
  await connectKeys(page.request);
  await ask(page, "After keys");
  await expect(answers(page).last()).toContainText("fixture answer", { timeout: 20_000 });
  await expect(page.locator(".message-user .bubble")).toHaveText(["After keys"]);
  await expect(answers(page)).toHaveCount(1);
});

test("deleting the conversation that is answering returns to a new question", async ({ page }) => {
  await connectKeys(page.request);
  await page.goto("/");
  await ask(page, "Delete me while answering");
  await expect(workingAnswer(page)).toBeVisible();
  const item = sidebarItem(page, "Delete me while answering");
  await item.hover();
  await item.getByRole("button", { name: "Delete Delete me while answering" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByText("Ask anything.")).toBeVisible();
  await expect(sidebarItem(page, "Delete me while answering")).toHaveCount(0);
});

test("the latest answer can be regenerated and its question edited, replacing the exchange", async ({ page }) => {
  await connectKeys(page.request);
  await page.goto("/");
  await ask(page, "First wording of the question");
  await expect(answers(page)).toHaveCount(1);
  await expect(answers(page).last()).toContainText("fixture answer", { timeout: 20_000 });

  await answers(page).last().getByRole("button", { name: "Regenerate answer" }).click();
  await expect(workingAnswer(page)).toBeVisible();
  await expect(answers(page).last()).toContainText("fixture answer", { timeout: 20_000 });
  await expect(answers(page)).toHaveCount(1);
  await expect(page.locator(".message-user .bubble")).toHaveCount(1);

  await page.getByRole("button", { name: "Edit question" }).click();
  const editor = page.getByRole("textbox", { name: "Edit your question" });
  await editor.fill("Second wording of the question");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(answers(page).last()).toContainText("fixture answer", { timeout: 20_000 });
  await expect(answers(page)).toHaveCount(1);
  await expect(page.locator(".message-user .bubble")).toHaveText("Second wording of the question");

  // Stored: one exchange, with the edited text and a title that followed it.
  const id = page.url().split("/chat/")[1];
  const stored = (await (await page.request.get(`/api/conversations/${id}`)).json()).conversation;
  expect(stored.messages.map((message: { role: string }) => message.role)).toEqual(["user", "assistant"]);
  expect(stored.messages[0].content).toBe("Second wording of the question");
  expect(stored.title).toBe("Second wording of the question");
});

test("an answer can be retried with another model without changing the default", async ({ page }) => {
  await connectKeys(page.request);
  await page.goto("/");
  await ask(page, "Retry this with another model");
  const answer = answers(page).last();
  await expect(answer).toContainText("fixture answer", { timeout: 20_000 });
  await expect(answer.locator(".answer-footer .meta")).toContainText("Nemotron 3.5 Super");

  await answer.getByRole("button", { name: "Retry with another model" }).click();
  await page.getByRole("option", { name: /Gemma 4 31B/ }).click();
  await expect(answers(page).last().locator(".answer-footer .meta")).toContainText("Gemma 4 31B", { timeout: 20_000 });
  await expect(answers(page)).toHaveCount(1);
  await expect((await openOptions(page)).getByRole("button", { name: /^Model:/ })).toContainText("Nemotron 3.5 Super");
  const settings = (await (await page.request.get("/api/state")).json()).settings;
  expect(settings.llmModel).not.toContain("gemma");
});

test("an answer downloads as Markdown and the chat exports with every answer", async ({ page }) => {
  await connectKeys(page.request);
  await page.goto("/");
  await ask(page, "Export this answer");
  await expect(answers(page).last()).toContainText("fixture answer", { timeout: 20_000 });

  const single = page.waitForEvent("download");
  await answers(page).last().getByRole("button", { name: "Download answer as Markdown" }).click();
  const answerFile = await single;
  expect(answerFile.suggestedFilename()).toBe("export-this-answer.md");
  const answerText = await readFile((await answerFile.path())!, "utf8");
  expect(answerText).toMatch(/^# Export this answer\n/);
  expect(answerText).toContain("## Sources\n\n1. [");

  await ask(page, "A second question");
  await expect(answers(page)).toHaveCount(2);
  await expect(answers(page).last()).toContainText("fixture answer", { timeout: 20_000 });
  await page.getByRole("button", { name: "Export chat" }).click();
  await expect(page.getByRole("menuitem")).toHaveText(["Download as Markdown", "Print or save as PDF"]);
  const whole = page.waitForEvent("download");
  await page.getByRole("menuitem", { name: "Download as Markdown" }).click();
  const chatText = await readFile((await (await whole).path())!, "utf8");
  expect(chatText).toContain("## Export this answer");
  expect(chatText).toContain("## A second question");

  await page.emulateMedia({ media: "print" });
  await expect(page.locator(".composer-wrap")).toBeHidden();
  await expect(answers(page).last().locator(".print-sources")).toBeVisible();
});

test("/search sends a typed question from the fragment, and only fills the composer for a link from another site", async ({ page }) => {
  await connectKeys(page.request);
  // Typed in the address bar: no initiator, so the question is sent.
  await page.goto("/search#q=typed%20from%20the%20address%20bar");
  await expect(page.locator(".message-user .bubble")).toHaveText("typed from the address bar", { timeout: 20_000 });
  await expect(page).toHaveURL(/\/chat\/[0-9a-f-]{36}$/);
  await expect(answers(page).last()).toContainText("fixture answer", { timeout: 20_000 });

  // Arriving from another site: the composer is filled and nothing is sent.
  const link = new URL("/search#q=from%20a%20link&mode=deep", page.url()).href;
  await page.route("http://another-site.test/", (route) =>
    route.fulfill({ contentType: "text/html", body: `<a href="${link}">Ask Beamling</a>` }),
  );
  await page.goto("http://another-site.test/");
  await page.getByRole("link", { name: "Ask Beamling" }).click();
  await expect(composer(page)).toHaveValue("from a link");
  await expect(page).toHaveURL(/\/search$/);
  await expect(page.getByRole("button", { name: "Deep", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".message-user")).toHaveCount(0);

  const description = await page.request.get("/opensearch.xml");
  expect(description.headers()["content-type"]).toContain("application/opensearchdescription+xml");
  expect(await description.text()).toContain("/search#q={searchTerms}");
});

test("answers draw code with a copy button, charts, diagrams and a document in a side panel", async ({ page, context }) => {
  const problems = watchConsole(page);
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await connectKeys(page.request);
  await page.goto("/");
  await ask(page, "Show visuals [fixture:visuals]");
  // The document opens beside the chat while it is written.
  const pane = page.locator(".document-pane");
  await expect(pane).toBeVisible({ timeout: 20_000 });
  const answer = answers(page).last();
  await expect(answer.locator(".answer-footer")).toBeVisible({ timeout: 20_000 });

  const code = answer.locator(".code-block").first();
  await expect(code.locator(".code-lang")).toHaveText("ts");
  await expect(code.locator(".hljs-keyword").first()).toHaveText("const");
  await code.getByRole("button", { name: "Copy code" }).click();
  await expect(code.getByRole("button", { name: "Copied" })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("const answer: number = 42; // fixture");

  await expect(answer.locator(".chart figcaption")).toHaveText(["Fixture chart", "Fixture stack"]);
  await expect(answer.locator(".chart").first().locator("svg rect")).toHaveCount(2);
  await expect(answer.locator(".chart").nth(1).locator("svg rect")).toHaveCount(4);
  await expect(answer.locator(".diagram-svg svg")).toBeVisible();
  await expect(answer.locator(".diagram-svg script, .diagram-svg foreignObject")).toHaveCount(0);
  // A broken chart is collapsed behind an error, with its source inside.
  const broken = answer.locator(".visual-error");
  await expect(broken.locator("summary")).toContainText("Rendering error");
  await expect(broken.locator(".code-block")).toBeHidden();
  await broken.locator("summary").click();
  await expect(broken.locator(".code-block")).toBeVisible();

  // The panel is its own page to the right of the chat.
  const [chatBox, paneBox] = await Promise.all([page.locator(".thread-scroll").boundingBox(), pane.boundingBox()]);
  expect(paneBox!.x).toBeGreaterThan(chatBox!.x + chatBox!.width / 2);
  await expect(pane.locator(".document-title")).toHaveText("Fixture plan");
  // The repeated title heading is dropped; levels, nesting across blank lines and tasks are kept.
  const prose = pane.locator(".answer-prose");
  await expect(prose.locator("h1")).toHaveCount(0);
  await expect(prose.locator("h2")).toHaveText("Steps");
  await expect(prose.locator("h3")).toHaveText("Checks");
  await expect(prose.locator("ol > li")).toHaveCount(2);
  await expect(prose.locator("ol ul > li")).toHaveText("A detail under it");
  await expect(prose.locator(".task-item input")).toBeChecked();
  // Citations link to their source, and the cited sources are listed under the document.
  await expect(prose.locator(".citation").first()).toHaveAttribute("href", "https://example.org/beamling-overview");
  await expect(prose.locator(".citation").first()).toHaveAttribute("target", "_blank");
  await expect(pane.locator(".document-sources li")).toHaveCount(1);

  // Stored answers reopen the document from its card.
  await page.reload();
  const card = answers(page).last().locator(".document-card");
  await expect(card).toContainText("Fixture plan");
  await card.click();
  await expect(page.locator(".document-pane")).toBeVisible();
  const download = page.waitForEvent("download");
  await page.locator(".document-pane").getByRole("button", { name: "Download as Markdown" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("fixture-plan.md");
  const saved = await readFile((await file.path())!, "utf8");
  expect(saved.startsWith("# Fixture plan\n\nA plan built from the overview [1].")).toBe(true);
  expect(saved).toContain("[1]: <https://example.org/beamling-overview>");

  const results = await new AxeBuilder({ page }).include(".main-pane").analyze();
  const serious = results.violations.filter((violation) => violation.impact === "serious" || violation.impact === "critical");
  expect(serious.map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(" ")).join(", ")}`)).toEqual([]);
  expect(problems).toEqual([]);
});

test("answers show source pictures through Beamling, hide failed ones and keep them after reload", async ({ page, playwright, baseURL }) => {
  const problems = watchConsole(page);
  await connectKeys(page.request);
  await page.goto("/");
  await ask(page, "Show pictures [fixture:images]");
  const answer = answers(page).last();
  await expect(answer.locator(".answer-footer")).toBeVisible({ timeout: 20_000 });

  // The first picture loads from the route; the second fails and is hidden entirely.
  const picture = answer.locator(".answer-image img");
  await expect(picture).toHaveCount(1);
  await expect(picture).toHaveAttribute("src", /^\/api\/sources\/[0-9a-f-]{36}\/image$/);
  await expect.poll(() => picture.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  await expect(answer.locator(".answer-image-caption")).toContainText("Fixture picture");
  await expect(answer.getByText("Missing picture")).toHaveCount(0);

  await answer.getByRole("button", { name: "Enlarge picture: Fixture picture" }).click();
  const dialog = page.getByRole("dialog", { name: "Fixture picture" });
  await expect(dialog.getByRole("link", { name: "Open source page" })).toHaveAttribute("href", "https://example.org/beamling-overview");
  await dialog.getByRole("button", { name: "Close" }).click();

  // The route serves only the owner's sources that have a picture.
  const src = (await picture.getAttribute("src"))!;
  const served = await page.request.get(src);
  expect(served.status()).toBe(200);
  expect(served.headers()["content-type"]).toBe("image/png");
  expect(served.headers()["cache-control"]).toBe("private, max-age=604800, immutable");
  expect(served.headers()["content-security-policy"]).toBe("default-src 'none'; frame-ancestors 'none'");
  const id = page.url().split("/").at(-1)!;
  const conversation = (await (await page.request.get(`/api/conversations/${id}`)).json()).conversation;
  const sources = conversation.messages.at(-1).sources as { id: string; position: number; hasImage?: boolean; imageUrl?: string }[];
  expect(sources.every((source) => source.imageUrl === undefined)).toBe(true);
  const plain = sources.find((source) => !source.hasImage)!;
  expect((await page.request.get(`/api/sources/${plain.id}/image`)).status()).toBe(404);
  const other = await playwright.request.newContext({ baseURL });
  expect((await other.get(src)).status()).toBe(401);
  await signIn(other);
  expect((await other.get(src)).status()).toBe(404);
  await other.dispose();

  await page.reload();
  await expect(answers(page).last().locator(".answer-image img")).toHaveCount(1);
  expect(problems).toEqual([]);
});

for (const chat of ["new", "existing"] as const) {
  test(`a question refused for lack of space waits in its ${chat} chat until there is room`, async ({ page }) => {
    await connectKeys(page.request);
    await page.goto("/");
    if (chat === "existing") {
      await ask(page, "Earlier question");
      await expect(answers(page).last()).toContainText("fixture answer", { timeout: 20_000 });
    }
    await page.route("**/api/chat", (route) =>
      route.fulfill({ status: 403, json: { error: { code: "STORAGE_FULL", message: "Your chats use the full 20 MB." } } }),
    );
    await ask(page, "Question without room");
    const question = page.locator(".message-user").filter({ hasText: "Question without room" });
    await expect(page.getByText("Storage full")).toBeVisible();
    const title = chat === "new" ? "Question without room" : "Earlier question";

    // Back to the chat, from the browser and from the sidebar.
    await page.getByRole("link", { name: "See limits" }).click();
    await expect(page).toHaveURL(/\/limits$/);
    await page.goBack();
    await expect(question).toBeVisible();
    await page.getByRole("link", { name: "See limits" }).click();
    await expect(page).toHaveURL(/\/limits$/);
    await sidebarItem(page, title).getByRole("link").click();
    await expect(question).toBeVisible();
    await expect(sidebarItem(page, title)).toBeVisible();

    await page.unroute("**/api/chat");
    await page.getByRole("button", { name: "Retry", exact: true }).click();
    await expect(answers(page).last()).toContainText("fixture answer", { timeout: 20_000 });
    await expect(question).toHaveCount(1);

    // "New question" still opens an empty chat.
    await page.getByRole("link", { name: "New question" }).click();
    await expect(page.locator(".message-user")).toHaveCount(0);
  });
}

test("an answer's date follows the reader's time zone, also after a reload", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, timezoneId: "Pacific/Kiritimati" });
  const page = await context.newPage();
  await connectKeys(page.request);
  await page.goto("/");
  await ask(page, "What is Beamling?");
  const time = answers(page).last().locator(".answer-footer time");
  await expect(time).toBeAttached({ timeout: 20_000 });
  const problems = watchConsole(page);
  await page.reload();
  await expect(time).toBeAttached();
  const iso = (await time.getAttribute("datetime"))!;
  const local = new Date(new Date(iso).getTime() + 14 * 3_600_000).toISOString();
  await expect(time).toContainText(`${local.slice(0, 4)}, ${local.slice(11, 16)}`);
  expect(problems).toEqual([]);
  await context.close();
});
