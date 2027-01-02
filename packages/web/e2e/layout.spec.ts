import { expect, test, type Locator, type Page } from "@playwright/test";
import { DEMOS } from "../components/site/demos";
import type { Source } from "../lib/types";
import { answers, ask, composer, connectKeys, openOptions, signIn, watchConsole } from "./helpers";

// Geometry, not screenshots: what must stay aligned, inside the window and on one line.
const box = async (locator: Locator) => (await locator.boundingBox())!;
/** Boxes to compare with each other, read in one step: the page can scroll between two separate reads. */
async function boxes(...locators: Locator[]) {
  const elements = await Promise.all(locators.map((locator) => locator.elementHandle()));
  return locators[0].page().evaluate((all) => all.map((el) => (el as Element).getBoundingClientRect().toJSON() as DOMRect), elements);
}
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

/** Serves the stored conversation with its answers' sources changed. */
async function serveSources(page: Page, change: (sources: Source[]) => Source[]) {
  await page.route("**/api/conversations/*", async (route) => {
    if (route.request().method() !== "GET") return route.continue();
    const response = await route.fetch();
    const data = await response.json();
    for (const message of data.conversation?.messages ?? []) {
      if (message.sources?.length) message.sources = change(message.sources);
    }
    await route.fulfill({ response, json: data });
  });
}

// In WebKit the service worker would fetch past the routes mocked below.
test.use({ serviceWorkers: "block" });

const WIDTHS = [375, 768, 1024, 1440];

for (const width of WIDTHS) {
  test(`no page scrolls sideways at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    for (const path of ["/", "/features", "/how-it-works", "/privacy", "/faq", "/terms", "/subprocessors", "/licenses", "/contact", "/login", "/nowhere"]) {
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
    const [b, thread] = await boxes(bubble, page.locator(".thread"));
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

  const [p, bar, c, t] = await boxes(panel, page.locator(".topbar"), alone, page.locator(".thread"));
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
  await serveSources(page, (sources) => Array.from({ length: 30 }, (_, i) => ({ ...sources[i % sources.length], id: `source-${i}`, position: i + 1 })));
  await page.reload();
  await expect(page.locator(".source-card")).toHaveCount(30);
  const panel = page.locator("#sources-pane");
  await settled(panel);
  const p = await box(panel);
  expect(p.y + p.height).toBeCloseTo(800, 0);
  const list = await box(page.locator(".sources-list"));
  expect(list.y + list.height).toBeLessThanOrEqual(801);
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
  const fits = async (locator: Locator) => {
    const m = await box(locator);
    expect(m.x + m.width).toBeLessThanOrEqual(d.x + d.width - 12);
  };
  await fits(dialog.getByRole("tablist"));
  await dialog.getByRole("tab", { name: "Models" }).click();
  await dialog.getByRole("button", { name: /^OpenRouter/ }).click();
  await fits(dialog.locator(".model-list"));
  await fits(dialog.getByRole("button", { name: "Delete OpenRouter key" }));
  await dialog.getByRole("tab", { name: "Search" }).click();
  await fits(dialog.getByRole("button", { name: "Delete Brave Search key" }));
  await dialog.getByRole("tab", { name: "Account" }).click();
  await fits(dialog.getByText("Google", { exact: true }));
  const avatar = await box(dialog.locator(".avatar"));
  expect(avatar.width).toBeCloseTo(avatar.height, 0);
  await page.keyboard.press("Escape");

  // The options panel and the lists inside it stay on screen.
  const inside = async (locator: Locator) => {
    const m = await box(locator);
    expect(m.x).toBeGreaterThanOrEqual(0);
    expect(m.x + m.width).toBeLessThanOrEqual(375);
    expect(m.y).toBeGreaterThanOrEqual(0);
    expect(m.y + m.height).toBeLessThanOrEqual(740);
  };
  const panel = await openOptions(page);
  await inside(panel);
  for (const name of [/^Model:/, /^Search provider:/]) {
    await panel.getByRole("button", { name }).click();
    await inside(page.getByRole("listbox"));
    await page.keyboard.press("Escape");
  }
});

for (const width of [360, 1024, 1280]) {
  test(`small print stays on one line and sources are never cut at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await connectKeys(page.request);
    await page.goto("/");
    await ask(page, "Small print");
    const answer = answers(page).last();
    await expect(answer.locator(".answer-footer")).toBeVisible({ timeout: 20_000 });
    // One source with text that has no place to break.
    const long = `https://example.com/${"averylongpath".repeat(20)}`;
    await serveSources(page, ([first, ...rest]) => [{ ...first, title: long, snippet: long, domain: `${"sub.".repeat(30)}example.com`, evidence: undefined }, ...rest]);
    await page.reload();
    await expect(answer.locator(".answer-footer")).toBeVisible();
    expect(await lineCount(page.locator(".composer-hint"))).toBe(1);
    const [modes, options] = await boxes(page.getByRole("group", { name: "Answer mode" }), page.getByRole("button", { name: /^Options/ }));
    expect(Math.abs(modes.y + modes.height / 2 - options.y - options.height / 2)).toBeLessThan(2);

    // The footer is one row; its details open inside the window.
    const [info, copy] = await boxes(answer.getByRole("button", { name: "Answer details" }), answer.getByRole("button", { name: "Copy answer" }));
    expect(Math.abs(info.y + info.height / 2 - copy.y - copy.height / 2)).toBeLessThan(2);
    await answer.getByRole("button", { name: "Answer details" }).click();
    const details = answer.locator(".answer-footer .meta");
    await settled(details);
    const d = await box(details);
    expect(d.x).toBeGreaterThanOrEqual(0);
    expect(d.x + d.width).toBeLessThanOrEqual(width);
    await page.keyboard.press("Escape");

    if (width < 900) await answer.getByRole("button", { name: /sources$/ }).click();
    const list = page.locator(width < 900 ? "#sources-sheet .sources-list" : "#sources-pane .sources-list");
    await settled(list);
    expect(await list.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
    if (width < 900) {
      await page.getByRole("button", { name: "Close sources" }).last().click();
      await page.getByRole("button", { name: "Open conversations" }).click();
    }
    expect(await lineCount(page.locator(".history-retention:visible"))).toBe(1);
  });
}

for (const size of [{ width: 375, height: 667 }, { width: 1280, height: 640 }, { width: 1440, height: 900 }]) {
  test(`the empty chat keeps the bulb clear of the title and the composer at ${size.width}x${size.height}`, async ({ page }) => {
    await page.setViewportSize(size);
    await signIn(page.request);
    await page.goto("/");
    await expect(page.getByRole("link", { name: "Finish setup" })).toBeVisible();
    const scroll = page.locator(".thread-scroll");
    await scroll.evaluate((el) => el.scrollTo(0, el.scrollHeight));
    const [setup, bulb, c] = await boxes(page.locator(".empty-setup"), page.locator(".empty-mascot"), page.locator(".composer"));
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
    const answer = await box(page.locator(".answer-now"));
    for (const label of await page.locator(".hero-labels .on").all()) {
      const l = await box(label);
      const apart = l.x + l.width <= answer.x || l.x >= answer.x + answer.width || l.y >= answer.y + answer.height;
      expect(apart, `${await label.textContent()} at ${width}`).toBe(true);
      expect(l.x).toBeGreaterThanOrEqual(0);
      expect(l.x + l.width).toBeLessThanOrEqual(width);
    }
  }
});

for (const width of [360, 390, 430, 820, 1024]) {
  test(`every example fits at ${width}px: sources below the answer, labels clear of each other and of the bulb`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width, height: 1200 });
    await page.goto("/");
    await expect(page.locator(".answer-now small")).toBeVisible({ timeout: 25_000 });
    // Drawn at the size it is shown: Safari once kept the old height and stretched the sea away from its labels.
    expect(await page.locator(".hero > canvas").evaluate((el: HTMLCanvasElement) => Math.abs(el.height / Math.min(2, devicePixelRatio) - el.clientHeight))).toBeLessThan(2);
    const rooms = new Set<number>();
    for (const example of await page.getByRole("group", { name: "Examples" }).getByRole("button").all()) {
      await example.click();
      await expect(page.locator(".hero-labels .on")).toHaveCount(3);
      await page.waitForTimeout(600);
      const answer = await box(page.locator(".answer-now"));
      rooms.add(Math.round((await box(page.locator(".answer"))).height));
      const labels = await Promise.all((await page.locator(".hero-labels .on").all()).map(box));
      const all = [...labels, await box(page.locator(".hero-bulb"))];
      expect(labels[2].y - Math.max(labels[0].y, labels[1].y), "the third source stays close to the others").toBeLessThan(110);
      labels.forEach((a, i) => {
        expect(a.y, `label ${i + 1}`).toBeGreaterThan(answer.y + answer.height);
        for (const b of all.slice(i + 1)) expect(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y, `label ${i + 1}`).toBe(true);
      });
    }
    expect(rooms.size).toBe(1);
  });
}

for (const size of [{ width: 360, height: 740 }, { width: 390, height: 664 }, { width: 419, height: 880 }]) {
  test(`on a ${size.width}x${size.height} phone the whole question is readable and the bulb searches in view`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.goto("/");
    for (const example of await page.getByRole("group", { name: "Examples" }).getByRole("button").all()) {
      await example.click();
      await expect(page.locator(".answer-now .go")).toBeVisible({ timeout: 10_000 });
      await page.waitForTimeout(300);
      const [bulb, card] = await boxes(page.locator(".hero-bulb"), page.locator(".answer-now"));
      expect(bulb.y).toBeGreaterThanOrEqual(card.y + card.height);
      expect(bulb.y + bulb.height).toBeLessThanOrEqual(size.height);
      const hidden = await page.getByRole("textbox", { name: "Your question" }).evaluate((el) => [el.scrollWidth - el.clientWidth, el.scrollHeight - el.clientHeight]);
      expect(Math.max(...hidden)).toBeLessThanOrEqual(1);
      if (size.height < 880) continue;
      // Tall phones show the end too: the bulb rests under the answer.
      await expect(page.locator(".answer-now small")).toBeVisible({ timeout: 20_000 });
      await page.waitForTimeout(900);
      const [end, done] = await boxes(page.locator(".hero-bulb"), page.locator(".answer-now"));
      expect(end.y).toBeGreaterThanOrEqual(done.y + done.height);
      expect(end.y + end.height).toBeLessThanOrEqual(size.height);
    }
  });
}

test("the answer starts small, fills its lines and never leaves its room", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const card = page.locator(".answer-now");
  await expect(card).toHaveClass(/on/, { timeout: 10_000 });
  expect((await box(card)).height).toBeLessThan(100);
  await expect(card.locator("small")).toBeVisible({ timeout: 25_000 });
  const [c, room] = await boxes(card, page.locator(".answer"));
  expect(c.height).toBeGreaterThan(140);
  expect(c.height).toBeLessThanOrEqual(room.height + 1);
  // No line ends early: the first word of each line would not have fitted on the one before.
  const early = await card.locator("p").evaluate((p) => {
    const words: DOMRect[] = [];
    const walk = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
    for (let node = walk.nextNode(); node; node = walk.nextNode()) {
      if (node.parentElement !== p) continue;
      for (const m of node.textContent!.matchAll(/\S+/g)) {
        const range = document.createRange();
        range.setStart(node, m.index);
        range.setEnd(node, m.index + m[0].length);
        words.push(range.getBoundingClientRect());
      }
    }
    const right = p.getBoundingClientRect().right;
    // Lines that start or end with a citation are left out: only words are measured.
    return words.filter((word, i) => i && word.top - words[i - 1].top > 12 && right - words[i - 1].right > word.width + 70).length;
  });
  expect(early).toBe(0);
});

test("a phone's browser bar coming and going leaves the sea alone", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 390, height: 664 });
  await page.goto("/");
  await expect(page.locator(".answer-now small")).toBeVisible({ timeout: 25_000 });
  await page.waitForTimeout(400);
  const origin = () => page.locator(".hero > canvas").getAttribute("data-sea-origin");
  const before = [await origin(), (await box(page.locator(".hero"))).height];
  await page.setViewportSize({ width: 390, height: 1400 });
  await page.waitForTimeout(400);
  expect([await origin(), (await box(page.locator(".hero"))).height]).toEqual(before);
});

test("pointing at a raised source lights its number in the answer, wherever the block stands", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  for (const example of await page.getByRole("group", { name: "Examples" }).getByRole("button").all()) {
    await example.click();
    await expect(page.locator(".answer-now small")).toBeVisible();
    await page.waitForTimeout(300);
    for (const [i, label] of (await page.locator(".hero-labels .on").all()).entries()) {
      // The label hangs under the block: 90px above it is the block's top face or just below.
      const l = await box(label);
      const x = await label.evaluate((el) => Number((el as HTMLElement).dataset.block));
      for (const up of [40, 80, 115]) {
        await page.mouse.move(x, l.y - up);
        await expect(page.getByRole("button", { name: `Source ${i + 1}`, exact: true }).first(), `source ${i + 1}, ${up}px up`).toHaveClass(/hot/);
      }
    }
    await page.mouse.move(720, 5);
  }
});

test("every page of the sea says what it is, inside the screen", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 390, height: 1200 });
  await page.goto("/");
  await expect(page.locator(".answer-now small")).toBeVisible();
  await page.waitForTimeout(400);
  const [answer, legend] = await boxes(page.locator(".answer"), page.locator(".legend"));
  const tip = page.locator(".hero-tip");
  const seen = new Set<string>();
  for (let y = answer.y + answer.height + 20; y < legend.y - 40; y += 45) {
    for (let x = 8; x < 390; x += 34) {
      await page.mouse.click(x, y);
      if ((await tip.evaluate((el) => (el as HTMLElement).style.opacity)) !== "1") continue;
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
      const text = await tip.textContent();
      expect(text, `${x},${y}`).toMatch(/^An? \w/);
      seen.add(text!);
      const t = await box(tip);
      expect(t.x).toBeGreaterThanOrEqual(0);
      expect(t.x + t.width).toBeLessThanOrEqual(390);
    }
  }
  expect(seen.size).toBe(4);
});

test("choosing where to search moves only the pages, and a quick second choice ends right", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/features");
  const art = page.locator(".art.morph");
  const pick = page.getByRole("group", { name: "Where to search" }).getByRole("button");
  const still = () => art.evaluate((el) => el.querySelector(".slab")!.outerHTML);
  const drawn = () => art.evaluate((el) => el.innerHTML);
  // The server drew the first picture: take the browser's own as the reference.
  await pick.nth(1).click();
  await page.waitForTimeout(700);
  await pick.nth(0).click();
  await page.waitForTimeout(700);
  const [base, first] = [await still(), await drawn()];
  await pick.nth(1).click();
  await page.waitForTimeout(150);
  expect(await still()).toBe(base);
  expect(await art.evaluate((el) => el.getAnimations({ subtree: true }).length)).toBe(0);
  await pick.nth(2).click();
  await page.waitForTimeout(700);
  expect(await still()).toBe(base);
  expect(await drawn()).not.toBe(first);
  await pick.nth(0).click();
  await expect.poll(drawn).toBe(first);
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

test("every point of a page is fully visible and moves from the start", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const path of ["/features", "/how-it-works", "/privacy"]) {
    await page.goto(path);
    for (const item of await page.locator(".row, .small").all()) expect(await item.evaluate((el) => getComputedStyle(el).opacity), path).toBe("1");
    for (const art of await page.locator(".art:not(.morph)").all()) expect(await art.evaluate((el) => el.getAnimations({ subtree: true }).length), path).toBeGreaterThan(0);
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

test("settings keep their size on every view, and a wave leads from one to the next", async ({ page }) => {
  const problems = watchConsole(page);
  await connectKeys(page.request);
  await page.goto("/");
  await page.getByRole("button", { name: "Open settings" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Settings" });
  await settled(dialog);
  const size = await box(dialog);
  const wave = page.locator(".wave-canvas, .wave-ghost");
  const steps = [
    dialog.getByRole("tab", { name: "Models" }),
    dialog.getByRole("button", { name: /^OpenRouter/ }),
    dialog.getByRole("button", { name: "All providers" }),
    dialog.getByRole("tab", { name: "Search" }),
    dialog.getByRole("tab", { name: "Account" }),
  ];
  for (const step of steps) {
    await step.click();
    await expect(wave).toHaveCount(0);
    expect(await box(dialog)).toEqual(size);
  }
  // It starts at once, a second change replaces it, and closing the settings ends it.
  const count = () => page.evaluate(() => document.querySelectorAll(".wave-canvas").length);
  const press = (name: string) => dialog.getByRole("tab", { name }).evaluate((tab: HTMLElement) => tab.click());
  await press("General");
  await press("Models");
  expect(await count()).toBe(1);
  await page.keyboard.press("Escape");
  await expect(wave).toHaveCount(0);

  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.getByRole("button", { name: "Open settings" }).first().click();
  await press("Search");
  expect(await count()).toBe(0);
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
