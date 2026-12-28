#!/usr/bin/env node
// Downloads the pinned tinyasr build and models that voice input serves, and checks every file.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const commit = "39021c5372df3d311c9968583c60331e03ab097b";
// Named after the commit, so browsers can keep the files forever. The same path is in public/voice/worker.js.
const output = join(resolve(dirname(fileURLToPath(import.meta.url)), ".."), "packages/web/public/voice", `tinyasr-${commit.slice(0, 7)}`);
const files = {
  "web/tinyasr.wasm": "feaf674f85b66ff80243397f3c10f103d5eef92ffae277490601ea45af2eb0e7",
  "web/tinyasr-relaxed.wasm": "02f5b68c069a71596817992adfdfeb1657e979b39fdb9463c48ecbef7acf1e1d",
  "models/en-es-it-pt.tzf.gz": "7f2dcfcf16abd076769291aff538afa48ae08697c1ec69b90c7b9896f28b2e20",
  "models/tinylid.bin.gz": "3c5a84e8ef21c8245f07a9fe1f3ea2c0bf1366b2a2db7ecc26668d491ecf8e79",
  "models/silero_vad.onnx.gz": "4f4fd094f7d05a852d037c5c190c91fd2c0b87047f4f788da63ad7322e7fbc13",
};

const matches = (data, hash) => createHash("sha256").update(data).digest("hex") === hash;

async function download(path) {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(`https://raw.githubusercontent.com/dkaraush/tinyasr/${commit}/${path}`);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return Buffer.from(await response.arrayBuffer());
    } catch (error) {
      if (attempt === 4) throw new Error(`Could not download ${path}: ${error.message}`, { cause: error });
      await new Promise((done) => setTimeout(done, attempt * 2000));
    }
  }
}

mkdirSync(output, { recursive: true });
await Promise.all(
  Object.entries(files).map(async ([path, hash]) => {
    const target = join(output, path.split("/").at(-1));
    if (existsSync(target) && matches(readFileSync(target), hash)) return;
    const data = await download(path);
    if (!matches(data, hash)) throw new Error(`${path} does not match its checksum.`);
    writeFileSync(target, data);
  }),
);
console.log(`Voice input files are in ${output}`);
