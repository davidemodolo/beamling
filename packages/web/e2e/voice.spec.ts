import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { answers, composer, connectKeys, watchConsole } from "./helpers";

// The browser hears a recorded question instead of a microphone.
test.use({
  launchOptions: {
    args: [
      "--use-fake-ui-for-media-stream",
      "--use-fake-device-for-media-stream",
      `--use-file-for-fake-audio-capture=${path.join(import.meta.dirname, "fixtures/question.wav")}%noloop`,
    ],
  },
});

// The whole recording. Stopping halfway through a sentence leaves the recognizer guessing its last word.
const QUESTION = "capital of France.*longest river in the country";

const speak = (page: Page) => page.getByRole("button", { name: "Start voice input" });

test("a spoken question becomes text on the device, in the language it is spoken in", async ({ page }) => {
  const problems = watchConsole(page);
  const sent: string[] = [];
  page.on("request", (request) => {
    if (request.method() !== "GET") sent.push(new URL(request.url()).pathname);
  });
  await connectKeys(page.request);
  // The last recording was in Italian: the question must switch it to English.
  await page.addInitScript(() => {
    if (!localStorage.getItem("beamling.voice")) localStorage.setItem("beamling.voice", JSON.stringify({ mode: "auto", lang: "it" }));
  });
  await page.goto("/");
  await composer(page).fill("Short answer.");
  await speak(page).click();
  await expect(page.getByText("Listening, detecting the language")).toBeVisible({ timeout: 25_000 });
  await expect(page.getByText("Listening in English")).toBeVisible({ timeout: 25_000 });
  await expect(composer(page)).toHaveValue(new RegExp(`^Short answer\\. .*${QUESTION}`, "i"), { timeout: 15_000 });
  await expect(page.getByRole("button", { name: "Send question" })).toBeDisabled();

  await page.getByRole("button", { name: "Stop voice input" }).click();
  await expect(speak(page)).toBeEnabled();
  await expect(composer(page)).toHaveValue(new RegExp(`^Short answer\\. .*${QUESTION}`, "i"));
  expect(await page.evaluate(() => localStorage.getItem("beamling.voice"))).toBe('{"mode":"auto","lang":"en"}');
  // Nothing left the browser, and nothing was asked, until the question is sent.
  expect(sent).toEqual([]);
  await page.getByRole("button", { name: "Send question" }).click();
  await expect(answers(page).last()).toContainText("fixture answer", { timeout: 20_000 });
  expect(problems).toEqual([]);
});

test("the first use asks before downloading, and a refused microphone is explained", async ({ page }) => {
  const downloads: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/voice/")) downloads.push(request.url());
  });
  await connectKeys(page.request);
  await page.goto("/");
  await speak(page).click();
  await expect(page.getByText("never sent")).toBeVisible();
  await page.getByRole("button", { name: "Not now" }).click();
  await expect(page.getByText("never sent")).toHaveCount(0);
  expect(downloads).toEqual([]);

  await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException("", "NotAllowedError"));
  });
  await speak(page).click();
  await page.getByRole("button", { name: "Download and start" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "cannot use the microphone" })).toBeVisible({ timeout: 25_000 });
  await expect(speak(page)).toBeEnabled();
});

test("holding Space records until it is released, and a short press types a space", async ({ page }) => {
  await connectKeys(page.request);
  await page.addInitScript(() => localStorage.setItem("beamling.voice", JSON.stringify({ mode: "en", lang: "en" })));
  await page.goto("/");
  // Until the account has loaded, neither the button nor the held key starts a recording.
  await expect(speak(page)).toBeEnabled();
  await composer(page).pressSequentially("Two words");
  await expect(composer(page)).toHaveValue("Two words");

  await page.keyboard.down("Space");
  await expect(page.getByText("Listening in English")).toBeVisible({ timeout: 25_000 });
  // A held key repeats.
  await page.keyboard.down("Space");
  await expect(composer(page)).toHaveValue(new RegExp(`^Two words \\S.*${QUESTION}`, "i"), { timeout: 15_000 });
  await page.keyboard.up("Space");
  await expect(page.getByText("Listening in English")).toHaveCount(0);
  await expect(speak(page)).toBeEnabled();
  await expect(composer(page)).toHaveValue(new RegExp(`^Two words \\S.*${QUESTION}`, "i"));

  // Editing by hand, then speaking again in the middle: the caret stays after the spoken text.
  await composer(page).fill("Start end");
  await composer(page).evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(5, 5));
  await page.keyboard.down("Space");
  await expect(composer(page)).toHaveValue(new RegExp(`^Start \\S.*${QUESTION}.* end$`, "i"), { timeout: 15_000 });
  await page.keyboard.up("Space");
  await expect(speak(page)).toBeEnabled();
  await page.keyboard.type(" typed");
  await expect(composer(page)).toHaveValue(new RegExp(`^Start \\S.*${QUESTION}.* typed end$`, "i"));

  // Space overtaken by the next letter, as in fast typing, is only a space.
  await composer(page).fill("a");
  await page.keyboard.down("Space");
  await page.keyboard.press("b");
  await page.waitForTimeout(600);
  await page.keyboard.up("Space");
  await expect(composer(page)).toHaveValue("a b");
  await expect(speak(page)).toBeEnabled();
});
