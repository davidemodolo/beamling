import { expect, test } from "@playwright/test";
import {
  answers,
  ask,
  connectKeys,
  sidebarItem,
  watchConsole,
} from "./helpers";

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

async function attachImage(page: import("@playwright/test").Page, name = "photo.png") {
  await page.locator('input[type="file"]').setInputFiles({ name, mimeType: "image/png", buffer: PNG });
  await expect(page.getByRole("list", { name: "Attachments" }).locator("img")).toHaveCount(1);
}

test("an image stays on the device and is sent again with a follow-up", async ({ page, browser }) => {
  const problems = watchConsole(page);
  await connectKeys(page.request);
  await page.goto("/");
  await attachImage(page);
  await ask(page, "What is in this photo?");
  await expect(answers(page).last()).toContainText("The model saw 1 image", { timeout: 20_000 });
  await expect(page.locator(".message-user .message-image img")).toHaveCount(1);

  // The server stores only that the question had an image: no bytes, no description.
  const id = page.url().split("/").at(-1)!;
  const { conversation } = await (await page.request.get(`/api/conversations/${id}`)).json();
  const [question] = conversation.messages;
  expect(question.attachments).toEqual([{ id: expect.any(String), kind: "image", mediaType: "image/webp" }]);

  // A follow-up re-sends the image from this device.
  await ask(page, "What colour is it?");
  await expect(answers(page).last()).toContainText("The model saw 1 image", { timeout: 20_000 });
  await page.reload();
  await expect(page.locator(".message-user .message-image img")).toHaveCount(1);

  // After 7 days the browser no longer uses the image: a placeholder, and the model does not get it.
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const open = indexedDB.open("beamling-images");
        open.onsuccess = () => {
          const store = open.result.transaction("images", "readwrite").objectStore("images");
          const all = store.getAll();
          all.onsuccess = () => {
            for (const image of all.result) store.put({ ...image, savedAt: Date.now() - 8 * 86_400_000 });
            store.transaction.oncomplete = () => resolve();
          };
        };
      }),
  );
  await page.reload();
  await expect(page.locator(".message-image-missing")).toHaveCount(1);
  await ask(page, "Is it still there?");
  await expect(answers(page).last()).toContainText("fixture answer", { timeout: 20_000 });
  await expect(answers(page).last()).not.toContainText("The model saw");

  // Another browser never had a copy: a placeholder, and the model does not get the image.
  const other = await browser.newContext({ storageState: await page.context().storageState() });
  const otherPage = await other.newPage();
  await otherPage.goto(`/chat/${id}`);
  await expect(otherPage.locator(".message-image-missing")).toHaveCount(1);
  await ask(otherPage, "Where was it taken?");
  await expect(answers(otherPage).last()).toContainText("fixture answer", { timeout: 20_000 });
  await expect(answers(otherPage).last()).not.toContainText("The model saw");
  await other.close();
  expect(problems).toEqual([]);
});

test("a question can be only an image, and deleting the chat removes it from the device", async ({ page }) => {
  await connectKeys(page.request);
  await page.goto("/");
  await attachImage(page);
  await page.getByRole("button", { name: "Send question" }).click();
  await expect(answers(page).last()).toContainText("The model saw 1 image", { timeout: 20_000 });
  await expect(page.locator(".message-user .bubble")).toHaveCount(0);
  const item = sidebarItem(page, "Image question");
  await expect(item).toBeVisible();

  await item.hover();
  await item.getByRole("button", { name: "Delete Image question" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
  await expect(page).toHaveURL(/\/$/);
  const left = () =>
    page.evaluate(
      () =>
        new Promise<number>((resolve) => {
          const open = indexedDB.open("beamling-images");
          open.onsuccess = () => {
            const count = open.result.transaction("images").objectStore("images").count();
            count.onsuccess = () => resolve(count.result);
          };
        }),
    );
  // The chat disappears at once; its images go when the server confirms.
  await expect.poll(left).toBe(0);
});

test("a text file stays on the device, reaches the model and is stored only by name", async ({ page }) => {
  await connectKeys(page.request);
  await page.goto("/");
  const input = page.locator('input[type="file"]');
  await input.setInputFiles({ name: "binary.txt", mimeType: "text/plain", buffer: Buffer.from([0x00, 0xff, 0xfe]) });
  await expect(page.getByText("This file is not plain text.")).toBeVisible();
  await page.getByRole("button", { name: "Remove binary.txt" }).click();
  await input.setInputFiles({ name: "notes.md", mimeType: "text/markdown", buffer: Buffer.from("# Notes\nThe launch moved to May.") });
  await expect(page.getByRole("list", { name: "Attachments" })).toContainText("notes.md");
  await ask(page, "Summarize my notes");
  await expect(answers(page).last()).toContainText("The model saw 1 file", { timeout: 20_000 });
  await expect(page.locator(".message-user .message-file")).toHaveText("notes.md");

  const id = page.url().split("/chat/")[1];
  const stored = (await (await page.request.get(`/api/conversations/${id}`)).json()).conversation;
  expect(stored.messages[0].attachments).toEqual([{ id: expect.any(String), kind: "text", name: "notes.md" }]);
  expect(JSON.stringify(stored)).not.toContain("The launch moved to May");

  // A follow-up re-sends the file from this device.
  await ask(page, "And the date?");
  await expect(answers(page).last()).toContainText("The model saw 1 file", { timeout: 20_000 });
});

/** A real, minimal PDF: one string per line of text, one array per page. */
function pdf(pages: string[][]): Buffer {
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, index) => `${4 + index * 2} 0 R`).join(" ")}] >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ...pages.flatMap((lines, index) => {
      const stream = `BT /F1 10 Tf 12 TL 50 800 Td ${lines.map((line) => `(${line}) Tj T*`).join(" ")} ET`;
      return [
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + index * 2} 0 R >>`,
        `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
      ];
    }),
  ];
  let body = "%PDF-1.4\n";
  const offsets = objects.map((object, index) => {
    const offset = body.length;
    body += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  const xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("")}`;
  return Buffer.from(`${body}${xref}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${body.length}\n%%EOF`, "latin1");
}

const LINE = "A line of the report with enough words to look like ordinary text in a page";

test("a PDF is read on the device and only its text is sent", async ({ page }) => {
  const problems = watchConsole(page);
  await connectKeys(page.request);
  await page.goto("/");
  await page.locator('input[type="file"]').setInputFiles({ name: "report.pdf", mimeType: "application/pdf", buffer: pdf([["The launch moved to May.", LINE], [LINE]]) });
  await expect(page.getByRole("list", { name: "Attachments" })).toContainText("report.pdf");
  const sent = page.waitForRequest((request) => request.url().endsWith("/api/chat"));
  await ask(page, "When is the launch?");
  const { files } = (await sent).postDataJSON() as { files: { name: string; text: string }[] };
  expect(files).toHaveLength(1);
  expect(files[0].name).toBe("report.pdf");
  expect(files[0].text).toMatch(/^The launch moved to May\./);
  await expect(answers(page).last()).toContainText("The model saw 1 file", { timeout: 20_000 });
  await expect(page.locator(".message-user .message-file")).toHaveText("report.pdf");
  expect(problems).toEqual([]);
});

test("a PDF that cannot be sent is marked, says why on hover and holds the question back", async ({ page }) => {
  await connectKeys(page.request);
  await page.goto("/");
  const input = page.locator('input[type="file"]');
  const send = page.getByRole("button", { name: "Send question" });
  const long = Array.from({ length: 30 }, () => Array.from({ length: 60 }, () => LINE));
  await input.setInputFiles({ name: "long.pdf", mimeType: "application/pdf", buffer: pdf(long) });
  await page.getByLabel("Your question").fill("Summarize it");
  const chip = page.getByRole("group", { name: "long.pdf, cannot be sent" });
  const why = page.getByText(/This PDF is too long: about 13 of its 30 pages fit\. A question reads up to 60,000 characters of files\./);
  await expect(chip).toBeVisible();
  await expect(why).toHaveCSS("opacity", "0");
  await chip.hover();
  await expect(why).toHaveCSS("opacity", "1");
  await expect(send).toBeDisabled();
  await page.getByRole("button", { name: "Remove long.pdf" }).click();
  await expect(send).toBeEnabled();

  await input.setInputFiles([
    { name: "scan.pdf", mimeType: "application/pdf", buffer: pdf([[], []]) },
    { name: "broken.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 nothing else") },
  ]);
  await expect(page.getByText(/no text to read: it looks like a scan/)).toBeVisible();
  await expect(page.getByText(/could not be read\. It may be damaged/)).toBeVisible();
  await page.getByRole("button", { name: "Remove scan.pdf" }).click();
  await page.getByRole("button", { name: "Remove broken.pdf" }).click();

  // Each fits alone, not together: removing the first makes room for the second.
  const half = pdf(long.slice(0, 9));
  await input.setInputFiles([
    { name: "one.pdf", mimeType: "application/pdf", buffer: half },
    { name: "two.pdf", mimeType: "application/pdf", buffer: half },
  ]);
  await expect(page.getByText(/does not fit with the other files/)).toBeVisible();
  await expect(page.getByRole("group", { name: "two.pdf, cannot be sent" })).toBeVisible();
  await page.getByRole("button", { name: "Remove one.pdf" }).click();
  await expect(page.getByText(/does not fit with the other files/)).toHaveCount(0);
  await expect(send).toBeEnabled();
});
