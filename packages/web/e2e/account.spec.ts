import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { AUTHOR_NAME, AUTHOR_URL, SOURCE_URL } from "../lib/legal";
import {
  ask,
  composer,
  connectKeys,
  KILL_SWITCH_SECRET,
  signIn,
  watchConsole,
  openOptions,
} from "./helpers";

async function expectAccessibleDialog(page: Page): Promise<void> {
  const results = await new AxeBuilder({ page }).include("[role=dialog]").analyze();
  const serious = results.violations.filter((violation) => violation.impact === "serious" || violation.impact === "critical");
  expect(serious.map((violation) => violation.id)).toEqual([]);
}

/** Signs in with an OpenRouter and a Brave key and opens the list of model providers. */
async function openModelSettings(page: Page): Promise<Locator> {
  await connectKeys(page.request);
  await page.goto("/");
  await page.getByRole("button", { name: "Open settings" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Settings" });
  await dialog.getByRole("tab", { name: "Models" }).click();
  return dialog;
}

test("the free setup connects OpenRouter and Brave, then setup is over", async ({ page }) => {
  const problems = watchConsole(page);
  await signIn(page.request);
  await page.goto("/");
  await page.getByRole("link", { name: "Finish setup" }).click();
  await expect(page).toHaveURL(/\/onboarding$/);
  await page.getByRole("button", { name: /Quick setup/ }).click();
  await expect(page.getByRole("heading", { name: "Connect OpenRouter" })).toBeVisible();
  await page.locator("#llm-key").fill("test-openrouter-key");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Connect Brave Search" })).toBeVisible();
  await page.locator("#search-key").fill("test-brave-key");
  await page.getByRole("button", { name: "Start asking" }).click();
  await expect(page).toHaveURL(/\/$/);
  const state = await (await page.request.get("/api/state")).json();
  expect(state.settings).toEqual({
    llmModel: "nvidia/nemotron-3.5-super-vl:free",
    defaultSearchProvider: "brave",
    defaultMode: "quick",
    analyticsOptOut: false,
    instructions: "",
    openRouter: { europe: false, hosts: "any", list: [] },
  });
  expect(state.credentials.find((credential: { provider: string }) => credential.provider === "brave").plan).toBe("free");

  // With both keys saved, setup is never shown again.
  await page.goto("/onboarding");
  await expect(page).toHaveURL(/\/$/);
  expect(problems).toEqual([]);
});

test("custom setup with DeepSeek asks for one key that serves the model and search", async ({ page }) => {
  const problems = watchConsole(page);
  await signIn(page.request);
  await page.goto("/onboarding");
  await page.getByRole("button", { name: /Use my own providers/ }).click();
  await page.locator("#llm-model").selectOption("deepseek:deepseek-flash");
  await expect(page.getByText(/DeepSeek is based in China/)).toBeVisible();
  await page.locator("#llm-key").fill("test-deepseek-key");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.locator("#search-provider").selectOption("deepseek");
  await expect(page.getByText("Uses your DeepSeek key.")).toBeVisible();
  await expect(page.locator("#search-key")).toHaveCount(0);
  await page.getByRole("button", { name: "Start asking" }).click();
  await expect(page).toHaveURL(/\/$/);
  const state = await (await page.request.get("/api/state")).json();
  expect(state.credentials.map((credential: { provider: string; kind: string }) => [credential.provider, credential.kind])).toEqual([
    ["deepseek", "llm"],
  ]);
  expect(state.settings.llmModel).toBe("deepseek:deepseek-flash");
  expect(state.settings.defaultSearchProvider).toBe("deepseek");
  expect(problems).toEqual([]);
});

test("a saved model key skips to the search step", async ({ page }) => {
  await signIn(page.request);
  const saved = await page.request.post("/api/credentials", { data: { provider: "openrouter", key: "test-openrouter-key" } });
  expect(saved.status()).toBe(201);
  await page.goto("/onboarding");
  await expect(page.getByRole("heading", { name: "Choose your search provider" })).toBeVisible();
  await expect(page.locator("#llm-key")).toHaveCount(0);
  await page.locator("#search-provider").selectOption("tavily");
  await page.locator("#search-key").fill("test-tavily-key");
  await page.getByRole("button", { name: "Start asking" }).click();
  await expect(page).toHaveURL(/\/$/);
  const state = await (await page.request.get("/api/state")).json();
  expect(state.credentials.map((credential: { provider: string }) => credential.provider).sort()).toEqual(["openrouter", "tavily"]);
  expect(state.settings.defaultSearchProvider).toBe("tavily");
});

test("keys saved for other providers are used without asking for Brave", async ({ page }) => {
  await signIn(page.request);
  for (const provider of ["openrouter", "tavily"]) {
    const saved = await page.request.post("/api/credentials", { data: { provider, key: `test-${provider}-key` } });
    expect(saved.status()).toBe(201);
    // The defaults follow the first key saved for each kind.
    if (provider === "tavily") expect((await saved.json()).settings.defaultSearchProvider).toBe("tavily");
  }
  await page.goto("/");
  await expect(page).toHaveURL(/\/$/);
  await expect((await openOptions(page)).getByRole("button", { name: /^Search provider:/ })).toHaveText(/Tavily/);
});

test("/ is the public home signed out and the app signed in", async ({ page }) => {
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Main" });
  await expect(nav.getByRole("link", { name: /Get started/ })).toHaveAttribute("href", "/login");
  await expect(page.getByRole("link", { name: "Star us on GitHub" })).toHaveAttribute("href", SOURCE_URL);
  await expect(page.locator("footer").getByRole("link", { name: AUTHOR_NAME })).toHaveAttribute("href", AUTHOR_URL);
  await connectKeys(page.request);
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Options" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Main" })).toHaveCount(0);
});

test("the app is installable and shows an offline page without a connection", async ({ page, context }) => {
  await page.goto("/");
  const href = await page.locator('link[rel="manifest"]').getAttribute("href");
  expect(href).toBeTruthy();
  const manifest = await (await page.request.get(href!)).json();
  expect(manifest).toMatchObject({ display: "standalone", start_url: "/", name: "Beamling" });
  expect(manifest.icons.some((icon: { purpose?: string }) => icon.purpose === "maskable")).toBe(true);
  for (const icon of manifest.icons) expect((await page.request.get(icon.src)).ok()).toBe(true);
  await expect(page.locator('meta[name="mobile-web-app-capable"], meta[name="apple-mobile-web-app-capable"]').first()).toHaveAttribute("content", "yes");

  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await context.setOffline(true);
  await page.goto("/privacy").catch(() => {});
  await expect(page.getByRole("heading", { name: "You are offline" })).toBeVisible();
  await context.setOffline(false);
});

test("setup offers sign-out, and account deletion stays in Settings", async ({ page }) => {
  await signIn(page.request);
  await page.goto("/onboarding");
  await expect(page.getByText(/delete/i)).toHaveCount(0);
  await page.getByRole("banner").getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/$/);
  expect((await page.request.get("/api/state")).status()).toBe(401);
});

test("the avatar opens Settings, where signing out sits under the account", async ({ page }) => {
  await signIn(page.request);
  await page.goto("/");
  await page.getByRole("button", { name: "Open settings" }).click();
  const dialog = page.getByRole("dialog", { name: "Settings" });
  await dialog.getByRole("tab", { name: "Account" }).click();
  await dialog.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect.poll(async () => (await page.request.get("/api/state")).status()).toBe(401);
});

test("the generated license page and public legal footer resolve", async ({ page }) => {
  await page.goto("/licenses");
  await expect(page.getByRole("heading", { name: "Open-source licenses" })).toBeVisible();
  await expect(page.getByRole("main").getByRole("link", { name: "MIT License" })).toBeVisible();
  await expect(page.locator(".license-item")).not.toHaveCount(0);
  expect(await page.locator(".license-item").count()).toBeGreaterThan(100);
  await expect(page.getByText("caniuse-lite", { exact: true })).toBeVisible();

  await page.goto("/login");
  const hrefs = await page.locator(".legal-foot nav a").evaluateAll((links) =>
    links.map((link) => (link as HTMLAnchorElement).getAttribute("href")).filter(Boolean),
  );
  expect([...new Set(hrefs)].sort()).toEqual(["/contact", "/cookies", "/licenses", "/privacy", "/security", "/subprocessors", "/terms"]);
  for (const href of hrefs) {
    const response = await page.request.get(href!);
    expect(response.ok(), href!).toBe(true);
  }

  await page.goto("/");
  await expect(page.locator("footer").getByRole("link", { name: "Licenses" })).toHaveAttribute("href", "/licenses");
  // Privacy is in the navigation, so the footer does not repeat it.
  await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Privacy" })).toBeVisible();
  await expect(page.locator("footer").getByRole("link", { name: "Privacy" })).toHaveCount(0);
});

test("an app page opened too early comes back after sign-in or the terms", async ({ page }) => {
  const chat = "/chat/00000000-0000-4000-8000-000000000000";
  for (const path of ["/limits", chat]) {
    const response = await page.goto(path);
    expect(response!.status()).toBe(200);
    await expect(page).toHaveURL(`/login?next=${encodeURIComponent(path)}`);
    const link = page.getByRole("link", { name: "Continue with Google" });
    await expect(link).toHaveAttribute("href", `/api/auth/login?next=${encodeURIComponent(path)}`);
  }
  await signIn(page.request, { pendingTerms: true });
  for (const path of ["/limits", chat]) {
    await page.goto(path);
    await expect(page).toHaveURL(`/welcome?next=${encodeURIComponent(path)}`);
  }
});

test("a new account accepts the terms before reaching the app", async ({ page }) => {
  await signIn(page.request, { pendingTerms: true });
  await page.goto("/");
  await expect(page).toHaveURL(/\/welcome\?next=%2F$/);
  const accept = page.getByRole("button", { name: "Accept and continue" });
  await expect(accept).toBeDisabled();
  await page.getByLabel(/at least 18 years old/).check();
  await expect(accept).toBeDisabled();
  await page.getByLabel(/I accept the Terms/).check();
  await accept.click();
  // A new account sees setup once, and can skip it.
  await expect(page).toHaveURL(/\/onboarding$/);
  await page.getByRole("button", { name: "Skip for now" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("link", { name: "Finish setup" })).toBeVisible();
  await page.goto("/welcome");
  await expect(page).toHaveURL(/\/$/);
});

test("without keys a question opens the missing key's settings and stays in the composer", async ({ page }) => {
  await signIn(page.request);
  await page.goto("/");
  await ask(page, "Can I keep this?");
  const dialog = page.getByRole("dialog", { name: "Settings" });
  await expect(dialog.getByRole("tab", { name: "Models" })).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("Escape");
  await expect(composer(page)).toHaveValue("Can I keep this?");

  // With a model key only, the search key is the missing one.
  await page.request.post("/api/credentials", { data: { provider: "openrouter", key: "test-openrouter-key" } });
  await page.reload();
  await ask(page, "And now?");
  await expect(dialog.getByRole("tab", { name: "Search" })).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(/\/$/);
  await expect(composer(page)).toHaveValue("And now?");
});

test("personal instructions are saved, kept after a reload and cleared", async ({ page }) => {
  await connectKeys(page.request);
  await page.goto("/");
  await page.getByRole("button", { name: "Open settings" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Settings" });
  const field = dialog.getByLabel("Instructions", { exact: true });
  await field.fill("Answer in Italian.");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Personal instructions saved")).toBeVisible();
  expect((await (await page.request.get("/api/state")).json()).settings.instructions).toBe("Answer in Italian.");

  const tooLong = await page.request.patch("/api/settings", { data: { instructions: "x".repeat(1001) } });
  expect(tooLong.status()).toBe(400);

  await page.reload();
  await page.getByRole("button", { name: "Open settings" }).first().click();
  await expect(dialog.getByLabel("Instructions", { exact: true })).toHaveValue("Answer in Italian.");
  await dialog.getByRole("button", { name: "Clear" }).click();
  await expect(page.getByText("Personal instructions cleared")).toBeVisible();
  await expect(dialog.getByLabel("Instructions", { exact: true })).toHaveValue("");
});

test("settings pick a model under its key and a search provider by card", async ({ page }) => {
  const problems = watchConsole(page);
  const dialog = await openModelSettings(page);

  // OpenRouter is keyed: its suggested models, a search over all of them, and any exact name.
  const savedModel = async () => (await (await page.request.get("/api/state")).json()).settings.llmModel;
  await dialog.getByRole("button", { name: /^OpenRouter/ }).click();
  const openRouter = dialog.getByRole("region", { name: "OpenRouter" });
  await expect(openRouter.getByRole("radio", { name: /Nemotron 3.5 Super/ })).toBeChecked();
  const search = openRouter.getByRole("searchbox", { name: "Search OpenRouter models" });
  // A search with many results scrolls in its own box instead of stretching the settings.
  await search.fill("gpt");
  const list = await openRouter.locator(".model-list").evaluate((el) => ({ height: el.clientHeight, content: el.scrollHeight }));
  expect(list.height).toBeLessThanOrEqual(340);
  expect(list.content).toBeGreaterThan(list.height);
  await search.fill("haiku 5.5");
  await openRouter.locator('input[value="anthropic/claude-haiku-5.5"]').check();
  await expect(page.getByText(/Haiku 5.5.* is now the default/)).toBeVisible();
  expect(await savedModel()).toBe("anthropic/claude-haiku-5.5");
  await search.fill("vendor/brand-new-model");
  await openRouter.getByRole("radio", { name: /Use “vendor\/brand-new-model”/ }).check();
  await expect(page.getByText("vendor/brand-new-model is now the default")).toBeVisible();
  expect(await savedModel()).toBe("vendor/brand-new-model");
  await search.fill("");
  await expect(openRouter.getByRole("radio", { name: /vendor\/brand-new-model/ })).toBeChecked();

  // DeepSeek has no key yet, so no models. Its key adds them, and its search on the Search tab.
  await openRouter.getByRole("button", { name: "All providers" }).click();
  await expect(dialog.getByRole("button", { name: /^OpenRouter.*In use/ })).toBeFocused();
  await dialog.getByRole("button", { name: /^DeepSeek.*No key/ }).click();
  const deepseek = dialog.getByRole("region", { name: "DeepSeek" });
  await expect(deepseek.getByRole("radio")).toHaveCount(0);
  await deepseek.getByRole("button", { name: "Add key" }).click();
  await deepseek.getByLabel("DeepSeek API key").fill("test-deepseek-key");
  await deepseek.getByRole("button", { name: "Save key" }).click();
  await expect(page.getByText("DeepSeek key saved")).toBeVisible();
  await expect(deepseek.getByRole("radio").first()).toBeEnabled();

  await dialog.getByRole("tab", { name: "Search" }).click();
  await expect(dialog.getByRole("radio", { name: /Brave Search/ })).toBeChecked();
  await expect(dialog.getByRole("radio", { name: /Tavily/ })).toBeDisabled();
  await dialog.getByRole("radio", { name: /DeepSeek/ }).check();
  await expect(page.getByText("DeepSeek is now the default")).toBeVisible();
  expect((await (await page.request.get("/api/state")).json()).settings.defaultSearchProvider).toBe("deepseek");

  await expectAccessibleDialog(page);
  expect(problems).toEqual([]);
});

test("OpenRouter can be kept in Europe and on chosen hosts", async ({ page }) => {
  const problems = watchConsole(page);
  const dialog = await openModelSettings(page);
  await dialog.getByRole("button", { name: /^OpenRouter/ }).click();
  const openRouter = dialog.getByRole("region", { name: "OpenRouter" });
  await openRouter.locator("summary").click();
  await openRouter.getByRole("checkbox", { name: "Europe only" }).check();
  await openRouter.getByRole("button", { name: "Only these" }).click();
  await openRouter.getByRole("button", { name: "Save hosts" }).click();
  await expect(openRouter.getByRole("alert")).toHaveText("Pick at least one host.");
  await openRouter.getByRole("searchbox", { name: "Search hosts" }).fill("germany");
  await expect(openRouter.getByRole("checkbox", { name: /Fixture America/ })).toHaveCount(0);
  await openRouter.getByRole("checkbox", { name: /Fixture Europe/ }).check();
  await openRouter.getByRole("button", { name: "Save hosts" }).click();
  await expect(page.getByText("Hosts saved")).toBeVisible();
  await expect(openRouter.getByText("Europe, only 1 host")).toBeVisible();
  expect((await (await page.request.get("/api/state")).json()).settings.openRouter).toEqual({ europe: true, hosts: "only", list: ["fixture-eu"] });

  await expectAccessibleDialog(page);
  expect(problems).toEqual([]);
});

test("/welcome has no CSP violations or serious accessibility issues", async ({ page }) => {
  const problems = watchConsole(page);
  await signIn(page.request, { pendingTerms: true });
  await page.goto("/welcome");
  await page.waitForLoadState("networkidle");
  expect(problems).toEqual([]);
  const results = await new AxeBuilder({ page }).analyze();
  const serious = results.violations.filter((violation) => violation.impact === "serious" || violation.impact === "critical");
  expect(serious.map((violation) => violation.id)).toEqual([]);
});

for (const path of ["/", "/app", "/limits", "/onboarding", "/features", "/how-it-works", "/faq", "/login", "/privacy", "/terms", "/licenses", "/cookies", "/subprocessors", "/security", "/contact"]) {
  test(`${path} has no CSP violations or serious accessibility issues`, async ({ page }) => {
    const problems = watchConsole(page);
    if (path === "/app" || path === "/limits") await connectKeys(page.request);
    if (path === "/onboarding") await signIn(page.request);
    // "/app" is `/` signed in.
    await page.goto(path === "/app" ? "/" : path);
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(800);
    expect(problems).toEqual([]);
    const results = await new AxeBuilder({ page }).analyze();
    const serious = results.violations
      .filter((violation) => violation.impact === "serious" || violation.impact === "critical")
      .map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(" ")).join(", ")}`);
    expect(serious).toEqual([]);
  });
}

test("a scheduled shutdown is announced in the app and at sign-in", async ({ page }) => {
  const operator = { Authorization: `Bearer ${KILL_SWITCH_SECRET}` };
  const shutdown = (data: object) => page.request.post("/api/internal/shutdown", { headers: operator, data });
  try {
    const noMail = await shutdown({ action: "schedule" });
    expect(noMail.status()).toBe(409);
    expect((await noMail.json()).error.code).toBe("MAIL_NOT_CONFIGURED");
    expect((await shutdown({ action: "schedule", days: 3, notify: false })).status()).toBe(400);
    const scheduled = await shutdown({ action: "schedule", notify: false });
    expect(scheduled.ok()).toBe(true);
    const days = (new Date((await scheduled.json()).shutdown.scheduledAt).getTime() - Date.now()) / 86_400_000;
    expect(Math.round(days)).toBe(14);

    await page.goto("/login");
    await expect(page.getByRole("status").filter({ hasText: "Beamling shuts down on" })).toBeVisible();

    await connectKeys(page.request);
    await page.goto("/");
    const banner = page.getByRole("alert").filter({ hasText: "Beamling shuts down on" });
    await expect(banner).toBeVisible();
    await expect(page.getByText("Idle chats are deleted after 60 days.").first()).toBeVisible();
    await banner.getByRole("button", { name: "Download my data" }).click();
    await expect(page.getByRole("link", { name: "Download" })).toHaveAttribute("href", "/api/account/export");
  } finally {
    expect((await shutdown({ action: "cancel" })).ok()).toBe(true);
  }
  await page.goto("/");
  await expect(page.getByRole("alert").filter({ hasText: "Beamling shuts down on" })).toHaveCount(0);
});
