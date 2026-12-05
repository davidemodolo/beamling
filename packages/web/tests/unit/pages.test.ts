import assert from "node:assert/strict";
import { test } from "node:test";
import { canReadPage, linksIn, pageUrl } from "../../lib/server/answer/pages";
import type { RunContext, RunState } from "../../lib/server/answer/context";
import { newRunState } from "../../lib/server/answer/context";
import { htmlToText, PAGE_TEXT_CHARS } from "../../lib/server/page-reader";
import { Readable } from "node:stream";
import { brotliCompressSync, gzipSync } from "node:zlib";
import { fetchPage, pageCharset, readDecoded, SafeFetchError } from "../../lib/server/safe-fetch";

test("links are read from text as https addresses without fragments", () => {
  assert.equal(pageUrl("http://example.org/a#top"), "https://example.org/a");
  assert.equal(pageUrl("https://en.wikipedia.org/wiki/Lisp_(language))."), "https://en.wikipedia.org/wiki/Lisp_(language)");
  for (const value of ["https://u:p@example.org/", "ftp://example.org/", "javascript:alert(1)", "not a url"]) {
    assert.equal(pageUrl(value), null, value);
  }
  assert.deepEqual(linksIn("See (https://example.org/a), https://example.org/a and http://example.net/b."), [
    "https://example.org/a",
    "https://example.net/b",
  ]);
});

test("only links the user wrote or the answer's sources can be read", () => {
  const ctx = {
    prepared: {
      question: "Compare https://example.org/given",
      attachments: [],
      files: [],
      imageIds: new Set<string>(),
      scope: { focus: "web", sites: [] },
      history: [{ id: "1", role: "user", content: "Earlier: https://example.org/earlier", createdAt: "" }],
    },
  } as unknown as RunContext;
  const state: RunState = newRunState();
  state.sources.push({ id: "s", position: 1, title: "S", url: "https://example.net/found", domain: "example.net", snippet: "x" });
  for (const url of ["https://example.org/given", "http://example.org/given#x", "https://example.org/earlier", "https://example.net/found"]) {
    assert.equal(canReadPage(ctx, state, url), true, url);
  }
  for (const url of ["https://example.org/given?leak=secret", "https://attacker.example/", "https://example.net/found/other"]) {
    assert.equal(canReadPage(ctx, state, url), false, url);
  }
});

test("a page becomes its main text as Markdown, without scripts, links or images", () => {
  const html = `<html><head><title>Page title</title><script>steal()</script></head><body><nav>Menu</nav>
    <article><h1>Heading</h1><p>Text with <a href="https://attacker.example/?q=1">a link</a> and <img src="x.png" alt="pic">.
    ${"Body sentence for the reader. ".repeat(40)}</p><ul><li>one</li></ul></article></body></html>`;
  const page = htmlToText(html, "https://example.org/a");
  assert.equal(page.title, "Page title");
  assert.match(page.text, /Text with a link and/);
  assert.match(page.text, /-\s+one/);
  assert.doesNotMatch(page.text, /attacker|x\.png|steal/);
  assert.equal(htmlToText("<p>tiny</p>", "https://example.org/").text, "tiny");
  assert.ok(htmlToText(`<p>${"word ".repeat(10_000)}</p>`, "https://example.org/").text.length <= PAGE_TEXT_CHARS + 1);
});

test("the page fetcher refuses non-https, other ports, credentials and private hosts before connecting", async () => {
  for (const url of [
    "http://example.org/",
    "https://example.org:8443/",
    "https://user:pass@example.org/",
    "https://127.0.0.1/",
    "https://[::1]/",
    "https://169.254.169.254/latest/meta-data/",
    "https://localhost/",
    "https://metadata.google.internal/",
  ]) {
    await assert.rejects(() => fetchPage(url), SafeFetchError, url);
  }
});

test("bodies are decompressed, and the size cap applies to the decoded bytes", async () => {
  const text = "page text ".repeat(100);
  const body = (bytes: Buffer) => Readable.from([bytes]);
  assert.equal((await readDecoded(body(gzipSync(text)), "gzip", 10_000)).toString(), text);
  assert.equal((await readDecoded(body(brotliCompressSync(text)), "BR", 10_000)).toString(), text);
  assert.equal((await readDecoded(body(Buffer.from(text)), "", 10_000)).toString(), text);
  // A small compressed body that expands past the cap.
  await assert.rejects(() => readDecoded(body(gzipSync(Buffer.alloc(5_000_000))), "gzip", 1_000_000), /too large/);
  await assert.rejects(() => readDecoded(body(Buffer.from("not gzip at all")), "gzip", 10_000), /corrupt body/);
  await assert.rejects(() => readDecoded(body(Buffer.from(text)), "compress", 10_000), /unsupported encoding/);
});

test("the page charset comes from the header, else from a meta tag", () => {
  assert.equal(pageCharset("text/html; charset=ISO-8859-1", Buffer.from("<meta charset=utf-8>")), "ISO-8859-1");
  assert.equal(pageCharset("text/html", Buffer.from('<html><head><meta charset="windows-1252">')), "windows-1252");
  assert.equal(pageCharset("text/html", Buffer.from('<meta http-equiv="Content-Type" content="text/html; charset=iso-8859-15">')), "iso-8859-15");
  assert.equal(pageCharset("text/html", Buffer.from("<p>none</p>")), "utf-8");
});

test("a page too large for Markdown becomes plain text, without script text", () => {
  const cells = "<div><span>cell</span></div>".repeat(40_000);
  const page = htmlToText(`<html><body><script>steal()</script><h1>Big</h1>${cells}</body></html>`, "https://example.org/big");
  assert.match(page.text, /Big/);
  assert.match(page.text, /cell/);
  assert.doesNotMatch(page.text, /steal/);
  assert.ok(page.text.length <= PAGE_TEXT_CHARS + 1);
});
