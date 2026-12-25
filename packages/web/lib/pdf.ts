"use client";

// PDF.js is large: import this file only when a PDF is picked. The legacy build also runs in older browsers.
import { getDocument, GlobalWorkerOptions } from "pdfjs-dist/legacy/build/pdf.mjs";
import { MAX_FILE_PROMPT_CHARS, MAX_PDF_BYTES } from "./attachments";
import { FileError } from "./images";
import { pdfLines, pdfMarkdown, type PdfPage, type PdfText } from "./pdf-markdown";

/** Pages without any text before a PDF counts as a scan. */
const SCAN_PAGES = 20;
const limit = MAX_FILE_PROMPT_CHARS.toLocaleString("en-US");

GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs", import.meta.url).toString();

/** Reads a PDF on the device and returns its text as Markdown. The file itself is never sent. */
export async function pdfToMarkdown(file: File): Promise<string> {
  if (file.size > MAX_PDF_BYTES) throw new FileError(`PDFs are limited to ${MAX_PDF_BYTES / 1_000_000} MB.`);
  const task = getDocument({ data: await file.arrayBuffer(), disableFontFace: true, verbosity: 0 });
  // Without this handler PDF.js waits for a password that never comes.
  let locked = false;
  task.onPassword = () => {
    locked = true;
    void task.destroy();
  };
  try {
    const pdf = await task.promise;
    const pages: PdfPage[] = [];
    let chars = 0;
    let fitting = 0;
    // A little past the limit, because repeated headers and footers are dropped afterwards.
    while (pages.length < pdf.numPages && chars <= MAX_FILE_PROMPT_CHARS * 1.15) {
      const page = await pdf.getPage(pages.length + 1);
      const { items } = await page.getTextContent();
      page.cleanup();
      const lines = pdfLines(items.filter((item): item is typeof item & PdfText => "str" in item));
      pages.push(lines);
      chars += lines.reduce((sum, line) => sum + line.text.length + 1, 0);
      if (chars <= MAX_FILE_PROMPT_CHARS) fitting = pages.length;
      if (!chars && pages.length >= SCAN_PAGES) break;
    }
    if (!chars) throw new FileError("This PDF has no text to read: it looks like a scan. Attach its pages as images.");
    const text = pdfMarkdown(pages);
    if (pages.length < pdf.numPages || text.length > MAX_FILE_PROMPT_CHARS) {
      const share = pdf.numPages > 1 ? `: about ${fitting} of its ${pdf.numPages} pages fit` : "";
      throw new FileError(`This PDF is too long${share}. A question reads up to ${limit} characters of files.`);
    }
    return text;
  } catch (error) {
    if (error instanceof FileError) throw error;
    throw new FileError(locked ? "This PDF is protected by a password." : "This PDF could not be read. It may be damaged.");
  } finally {
    await task.destroy();
  }
}
