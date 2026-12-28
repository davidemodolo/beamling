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
  await expect(page.getByText("Listening in English")).toBeVisible({ timeout: 25_000 });
  await expect(composer(page)).toHaveValue(/^Short answer\. .*capital of France/i, { timeout: 15_000 });
  await expect(page.getByRole("button", { name: "Send question" })).toBeDisabled();

  await page.getByRole("button", { name: "Stop voice input" }).click();
  await expect(speak(page)).toBeEnabled();
  await expect(composer(page)).toHaveValue(/^Short answer\. .*capital of France/i);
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
