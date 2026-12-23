import { expect, test, type Locator, type Page } from "@playwright/test";
import { DEMOS } from "../components/site/demos";
import { answers, ask, composer, connectKeys, signIn, watchConsole } from "./helpers";

// Geometry, not screenshots: what must stay aligned, inside the window and on one line.
const box = async (locator: Locator) => (await locator.boundingBox())!;
const lineCount = (locator: Locator) =>
  locator.evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    return new Set([...range.getClientRects()].map((rect) => Math.round(rect.top))).size;
  });
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
const centre = (b: { x: number; width: number }) => b.x + b.width / 2;

/** Waits until an element stops moving, so a transition is not measured half way. */
async function settled(locator: Locator) {
  let last = "";
  await expect
    .poll(async () => {
      const now = JSON.stringify(await locator.boundingBox());
      const still = now === last;
      last = now;
      return still;
    }, { intervals: [120] })
    .toBe(true);
}

// In WebKit the service worker would fetch past the routes mocked below.
test.use({ serviceWorkers: "block" });

const WIDTHS = [375, 768, 1024, 1440];

for (const width of WIDTHS) {
  test(`no page scrolls sideways at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    for (const path of ["/", "/features", "/how-it-works", "/privacy", "/faq", "/terms", "/subprocessors", "/licenses", "/status", "/login", "/nowhere"]) {
      await page.goto(path);
      expect(await overflow(page), path).toBeLessThanOrEqual(0);
    }
    await signIn(page.request);
    await page.goto("/onboarding");
    expect(await overflow(page), "/onboarding").toBeLessThanOrEqual(0);
    await connectKeys(page.request);
    for (const path of ["/", "/limits"]) {
      await page.goto(path);
      expect(await overflow(page), path).toBeLessThanOrEqual(0);
    }
  });
}

for (const width of [375, 1440]) {
  test(`question bubbles wrap only when they must at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await connectKeys(page.request);
    await page.goto("/");
    const bubble = page.locator(".message-user .bubble").last();
    const answered = async (count: number) => expect(answers(page).nth(count - 1).locator(".answer-footer")).toBeVisible({ timeout: 20_000 });

    await ask(page, "ciao");
    await answered(1);
    // The latest question also shows its edit button, which used to squeeze the bubble.
    await expect(page.getByRole("button", { name: "Edit question" })).toBeVisible();
    expect(await lineCount(bubble)).toBe(1);

    await ask(page, "ok va bene");
    await answered(2);
    expect(await lineCount(bubble)).toBe(1);

    await ask(page, `https://example.com/${"a-very-long-path/".repeat(14)}`);
    await answered(3);
    expect(await lineCount(bubble)).toBeGreaterThan(1);
    const [b, thread] = [await box(bubble), await box(page.locator(".thread"))];
    expect(b.x).toBeGreaterThanOrEqual(thread.x);
    expect(b.x + b.width).toBeLessThanOrEqual(thread.x + thread.width);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
  });
}

test("the sources panel runs from the top bar to the bottom, beside both the thread and the composer", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await connectKeys(page.request);
  await page.goto("/");
  const problems = watchConsole(page);
  const alone = page.locator(".composer");
  const wide = centre(await box(alone));
  await ask(page, "Where do sources go?");
  await expect(answers(page).last().locator(".answer-footer")).toBeVisible({ timeout: 20_000 });
  const panel = page.locator("#sources-pane");
  await settled(panel);

  const [p, bar, c, t] = [await box(panel), await box(page.locator(".topbar")), await box(alone), await box(page.locator(".thread"))];
  expect(p.y).toBeCloseTo(bar.y + bar.height, 0);
  expect(p.y + p.height).toBeCloseTo(800, 0);
  expect(p.x + p.width).toBeCloseTo(1280, 0);
  expect(c.x + c.width).toBeLessThanOrEqual(p.x);
  expect(centre(c)).toBeCloseTo(centre(t), 0);
  const card = (await box(page.locator(".source-card").first())).width;

  // Closing uncovers the space; the cards never change width on the way.
  await page.getByRole("button", { name: "Hide sources" }).first().click();
  await expect(panel).toHaveAttribute("inert", "");
  expect((await box(page.locator(".source-card").first())).width).toBeCloseTo(card, 0);
  await expect(panel).toHaveCount(0);
  await settled(alone);
  expect(centre(await box(alone))).toBeCloseTo(wide, 0);

  await answers(page).last().getByRole("button", { name: /sources$/ }).click();
  await settled(panel);
  expect((await box(page.locator(".source-card").first())).width).toBeCloseTo(card, 0);
  expect(problems).toEqual([]);
});

test("thirty sources scroll inside the panel, not the page", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await connectKeys(page.request);
  await page.goto("/");
  await ask(page, "Many sources");
  await expect(answers(page).last().locator(".answer-footer")).toBeVisible({ timeout: 20_000 });
  // The fixture has four sources: serve the stored conversation with thirty.
  await page.route("**/api/conversations/*", async (route) => {
    if (route.request().method() !== "GET") return route.continue();
    const response = await route.fetch();
    const data = await response.json();
    for (const message of data.conversation?.messages ?? []) {
      if (!message.sources?.length) continue;
      message.sources = Array.from({ length: 30 }, (_, i) => ({ ...message.sources[i % message.sources.length], id: `source-${i}`, position: i + 1 }));
    }
    await route.fulfill({ response, json: data });
  });
  await page.reload();
  await expect(page.locator(".source-card")).toHaveCount(30);
  const panel = page.locator("#sources-pane");
  await settled(panel);
  const p = await box(panel);
  expect(p.y + p.height).toBeCloseTo(800, 0);
  const foot = await box(page.locator(".sources-foot"));
  expect(foot.y + foot.height).toBeLessThanOrEqual(801);
  expect(await page.locator(".sources-list").evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)).toBeLessThanOrEqual(0);
  await page.locator(".source-card").last().scrollIntoViewIfNeeded();
  await expect(page.locator(".source-card").last()).toBeInViewport();
});

test("on a phone sources open as a sheet and settings fit the window", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 740 });
  await connectKeys(page.request);
  await page.goto("/");
  await ask(page, "Phone sources");
  const answer = answers(page).last();
  await expect(answer.locator(".answer-footer")).toBeVisible({ timeout: 20_000 });
  await expect(page.locator("#sources-pane")).toBeHidden();
  await answer.getByRole("button", { name: /sources$/ }).click();
  const sheet = page.locator("#sources-sheet");
  await settled(sheet);
  const s = await box(sheet);
  expect(s.x).toBeCloseTo(0, 0);
  expect(s.width).toBeCloseTo(375, 0);
  expect(s.y + s.height).toBeCloseTo(740, 0);
  await page.getByRole("button", { name: "Close sources" }).last().click();
  await expect(sheet).toHaveCount(0);

  await page.getByRole("button", { name: "Open settings" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Settings" });
  await settled(dialog);
  const d = await box(dialog);
  expect(d.x).toBeGreaterThanOrEqual(0);
  expect(d.x + d.width).toBeLessThanOrEqual(375);
  expect(d.y + d.height).toBeLessThanOrEqual(740);
  await page.keyboard.press("Escape");

  // Every composer menu stays on screen.
  const pickers = page.locator(".composer-picker-button");
  for (let i = 0; i < (await pickers.count()); i++) {
    await pickers.nth(i).click();
    const m = await box(page.locator(".composer-picker-menu"));
    expect(m.x).toBeGreaterThanOrEqual(0);
    expect(m.x + m.width).toBeLessThanOrEqual(375);
    expect(m.y).toBeGreaterThanOrEqual(0);
    await page.keyboard.press("Escape");
  }
});

for (const size of [{ width: 375, height: 667 }, { width: 1280, height: 640 }, { width: 1440, height: 900 }]) {
  test(`the empty chat keeps the bulb clear of the title and the composer at ${size.width}x${size.height}`, async ({ page }) => {
    await page.setViewportSize(size);
    await signIn(page.request);
    await page.goto("/");
    await expect(page.getByRole("link", { name: "Finish setup" })).toBeVisible();
    const scroll = page.locator(".thread-scroll");
    await scroll.evaluate((el) => el.scrollTo(0, el.scrollHeight));
    const [setup, bulb, c] = [await box(page.locator(".empty-setup")), await box(page.locator(".empty-mascot")), await box(page.locator(".composer"))];
    expect(bulb.y).toBeGreaterThanOrEqual(setup.y + setup.height);
    expect(bulb.y + bulb.height).toBeLessThanOrEqual(c.y);
  });
}

test("the home's sources and labels stay clear of the answer", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const width of [1200, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    await expect(page.locator(".answer-now small")).toBeVisible({ timeout: 25_000 });
    const answer = await box(page.locator(".answer"));
    for (const label of await page.locator(".hero-labels .on").all()) {
      const l = await box(label);
      const apart = l.x + l.width <= answer.x || l.x >= answer.x + answer.width || l.y >= answer.y + answer.height;
      expect(apart, `${await label.textContent()} at ${width}`).toBe(true);
      expect(l.x).toBeGreaterThanOrEqual(0);
      expect(l.x + l.width).toBeLessThanOrEqual(width);
    }
  }
});

test("on a phone every example fits: same card height, sources below it, no label over another", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 375, height: 1200 });
  await page.goto("/");
  await expect(page.locator(".answer-now small")).toBeVisible({ timeout: 25_000 });
  const heights = new Set<number>();
  for (const example of await page.getByRole("group", { name: "Examples" }).getByRole("button").all()) {
    await example.click();
    await expect(page.locator(".hero-labels .on")).toHaveCount(3);
    await page.waitForTimeout(600);
    const answer = await box(page.locator(".answer"));
    heights.add(Math.round(answer.height));
    const labels = await Promise.all((await page.locator(".hero-labels .on").all()).map(box));
    labels.forEach((a, i) => {
      expect(a.y, `label ${i + 1}`).toBeGreaterThan(answer.y + answer.height);
      for (const b of labels.slice(i + 1)) expect(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y, `label ${i + 1}`).toBe(true);
    });
  }
  expect(heights.size).toBe(1);
});

test("each example shows only its own three sources, also when started over another one", async ({ page }) => {
  await page.goto("/");
  const examples = page.getByRole("group", { name: "Examples" }).getByRole("button");
  const labels = page.locator(".hero-labels > div");
  await expect(page.locator(".answer-now small")).toBeVisible({ timeout: 25_000 });
  for (const index of [2, 1, 0]) {
    await examples.nth(index).click();
    await expect(page.locator(".hero-labels .on")).toHaveCount(0);
    if (index === 1) continue; // Interrupted by the next one.
    await expect(page.locator(".hero-labels .on")).toHaveCount(3, { timeout: 15_000 });
    await expect(labels.locator("span")).toHaveText(DEMOS[index].sources.map(([, title]) => title));
  }
});

test("the next points of a page are in sight, dimmed, and light up on the way down", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const opacity = (locator: Locator) => locator.evaluate((el) => Number(getComputedStyle(el).opacity));
  for (const path of ["/features", "/how-it-works", "/privacy"]) {
    await page.goto(path);
    const rows = page.locator(".row, .small");
    await expect.poll(() => opacity(rows.first())).toBe(1);
    expect((await box(rows.nth(1))).y, path).toBeLessThan(860);
    // Each one fainter than the one before.
    expect(await opacity(rows.nth(1)), path).toBeCloseTo(0.5, 1);
    expect(await opacity(rows.nth(2)), path).toBeCloseTo(0.25, 1);
    for (let y = 0; y < 4000; y += 300) {
      await page.mouse.wheel(0, 300);
      await page.waitForTimeout(60);
    }
    for (const item of await rows.all()) await expect.poll(() => opacity(item), path).toBe(1);
  }
});

test("changing page on the site plays one wave and cleans up after itself", async ({ page }) => {
  const problems = watchConsole(page);
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Main" });
  await nav.getByRole("link", { name: "Features" }).click();
  await expect(page.locator("html")).toHaveClass(/site-waving/);
  await expect(page).toHaveURL(/\/features$/);
  // A second click while it runs replaces it.
  await nav.getByRole("link", { name: "FAQ" }).click();
  await expect(page).toHaveURL(/\/faq$/);
  await expect(page.locator(".site-wave, .site-ghost")).toHaveCount(0, { timeout: 8_000 });
  await expect(page.locator("html")).not.toHaveClass(/site-waving/);
  await expect(page.getByRole("heading", { level: 1, name: "Questions" })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("heading", { level: 1, name: "Answers you can check" })).toBeVisible();
  await expect(page.locator(".site-wave")).toHaveCount(0);
  expect(problems).toEqual([]);
});

test("with reduced motion the site changes page at once and the example is ready", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(page.locator(".answer-now small")).toBeVisible();
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Privacy" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Your data stays yours" })).toBeVisible();
  await expect(page.locator(".site-wave, .site-ghost")).toHaveCount(0);
});

test("a question typed on the home waits in the composer after signing in", async ({ page }) => {
  await page.goto("/");
  const field = page.getByRole("textbox", { name: "Your question" });
  await field.fill("Is tea better than coffee?");
  await page.getByRole("button", { name: "Ask", exact: true }).click();
  await page.getByRole("link", { name: "Sign in to ask" }).click();
  await expect(page).toHaveURL(/\/login\?next=%2Fsearch$/);
  await connectKeys(page.request);
  await page.goto("/search");
  await expect(composer(page)).toHaveValue("Is tea better than coffee?");
});

test("every bulb keeps its eyes on the mouse, also when the mouse stops", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await connectKeys(page.request);
  /** Horizontal place of the left eye of each bulb on screen, in the drawing's units. */
  const eyes = () => page.locator('[data-part="eye-l"]').evaluateAll((all) => all.map((eye) => (eye as SVGGraphicsElement).getBBox().x));
  const follows = async (path: string, count: number) => {
    await page.goto(path);
    await expect(page.locator("svg[data-beamling]")).toHaveCount(count);
    await page.mouse.move(2, 780);
    await page.waitForTimeout(3200); // Longer than any glance.
    const left = await eyes();
    await page.mouse.move(1278, 780);
    await page.waitForTimeout(3200);
    (await eyes()).forEach((x, i) => expect(x - left[i], `bulb ${i} on ${path}`).toBeGreaterThan(3));
  };
  await follows("/faq", 1);
  await follows("/", 2);
});
