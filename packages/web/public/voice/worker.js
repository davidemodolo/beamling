// SPDX-License-Identifier: GPL-3.0-or-later
// Adapted from the tinyasr web demo (https://github.com/dkaraush/tinyasr).
// Speech recognition and language choice. The audio stays in this worker's memory until the recording ends.
const FILES = "/voice/tinyasr-39021c5/";
const RATE = 16000;
// Seconds of speech heard, and how sure the language must be to switch to it.
const CHECKS = [[1.5, 0.9], [2.5, 0.8], [4, 0.7], [7, 0.7], [12, 0.7]];
const CHECK_EVERY = RATE / 2;
// Behind by this much, live text stops and the recording is transcribed at the end, which is much faster.
const MAX_LAG_MS = 4000;

let wasm, model, detector, detectorLangs;
let recording = null;

const bytes = () => new Uint8Array(wasm.memory.buffer);

function put(data) {
  const at = wasm.tinyasr_alloc(data.length);
  bytes().set(data, at);
  return at;
}

function text(at) {
  if (!at) return null;
  const all = bytes();
  let end = at;
  while (all[end]) end++;
  return new TextDecoder().decode(all.slice(at, end));
}

function withAudio(audio, run) {
  const size = audio.length * 4;
  const at = wasm.tinyasr_alloc(size);
  new Float32Array(wasm.memory.buffer, at, audio.length).set(audio);
  try {
    return run(at);
  } finally {
    wasm.tinyasr_dealloc(at, size);
  }
}

/** Runs a library call that reports why it failed in a buffer. */
function checked(call) {
  const size = 512;
  const reason = wasm.tinyasr_alloc(size);
  bytes()[reason] = 0;
  const result = call(reason, size);
  const message = text(reason);
  wasm.tinyasr_dealloc(reason, size);
  if (!result) throw new Error(message || "Speech recognition failed.");
  return result;
}

function withLanguage(lang, run) {
  const code = new TextEncoder().encode(`${lang}\0`);
  const at = put(code);
  try {
    return run(at);
  } finally {
    wasm.tinyasr_dealloc(at, code.length);
  }
}

async function download(name, onBytes) {
  const response = await fetch(FILES + name);
  if (!response.ok) throw new Error(`${name}: ${response.status}`);
  const counted = response.body.pipeThrough(
    new TransformStream({
      transform(chunk, controller) {
        onBytes(chunk.length);
        controller.enqueue(chunk);
      },
    }),
  );
  const data = name.endsWith(".gz") ? counted.pipeThrough(new DecompressionStream("gzip")) : counted;
  return new Uint8Array(await new Response(data).arrayBuffer());
}

async function load() {
  let received = 0;
  const onBytes = (count) => {
    received += count;
    postMessage({ type: "progress", received });
  };
  const [speech, voice, languages, fast] = await Promise.all([
    download("en-es-it-pt.tzf.gz", onBytes),
    download("silero_vad.onnx.gz", onBytes),
    download("tinylid.bin.gz", onBytes),
    download("tinyasr-relaxed.wasm", onBytes),
  ]);
  // Relaxed SIMD where the browser has it: same results, faster.
  const code = WebAssembly.validate(fast) ? fast : await download("tinyasr.wasm", onBytes);
  wasm = (await WebAssembly.instantiate(code, { env: { now: () => performance.now() / 1000 } })).instance.exports;
  const files = [speech, voice, languages].map((data) => [put(data), data.length]);
  model = checked((reason, size) => wasm.tinyasr_load(...files[0], ...files[1], reason, size));
  detector = wasm.tinylid_load(...files[2]);
  if (!detector) throw new Error("Language detection could not be loaded.");
  for (const [at, size] of files) wasm.tinyasr_dealloc(at, size);
  detectorLangs = Array.from({ length: wasm.tinylid_num_languages(detector) }, (_, i) => text(wasm.tinylid_language(detector, i)));
}

function openSession() {
  closeSession();
  recording.session = withLanguage(recording.lang, (lang) =>
    checked((reason, size) => wasm.tinyasr_session_new(model, lang, wasm.tinyasr_clock(), 1, 0, reason, size)),
  );
  recording.done = [];
  recording.open = [];
}

function closeSession() {
  if (recording?.session) wasm.tinyasr_session_free(recording.session);
  if (recording) recording.session = 0;
}

function apply(json) {
  for (const event of JSON.parse(json)) {
    if (event.type === "commit") recording.done.push(...event.words);
    else if (event.type === "replace") recording.done = event.words;
    if (event.type === "partial") recording.open = [...event.open, ...event.tail];
    else if (event.type !== "eou") recording.open = [];
  }
}

const push = (audio) => apply(text(withAudio(audio, (at) => wasm.tinyasr_session_push(recording.session, at, audio.length))));

function heard() {
  const all = new Float32Array(recording.samples);
  let at = 0;
  for (const piece of recording.audio) {
    all.set(piece, at);
    at += piece.length;
  }
  return all;
}

/** The parts louder than the room, with 200 ms around them: pauses say nothing about the language. */
function speechIn(audio) {
  const hop = 480;
  const count = Math.floor(audio.length / hop);
  const level = new Float32Array(count);
  for (let f = 0; f < count; f++) {
    let energy = 0;
    for (let i = f * hop; i < (f + 1) * hop; i++) energy += audio[i] * audio[i];
    level[f] = 10 * Math.log10(energy / hop + 1e-12);
  }
  const floor = [...level].sort((a, b) => a - b)[Math.floor(count * 0.1)];
  const threshold = Math.max(floor + 12, -55);
  const keep = new Uint8Array(count);
  for (let f = 0; f < count; f++) {
    if (level[f] > threshold) keep.fill(1, Math.max(0, f - 7), Math.min(count, f + 8));
  }
  const speech = new Float32Array(keep.reduce((sum, kept) => sum + kept, 0) * hop);
  let at = 0;
  for (let f = 0; f < count; f++) {
    if (!keep[f]) continue;
    speech.set(audio.subarray(f * hop, (f + 1) * hop), at);
    at += hop;
  }
  return speech;
}

/** Italian or English, whichever is likelier, and its share of the two. */
function detect(audio) {
  const count = detectorLangs.length;
  const out = wasm.tinyasr_alloc(count * 4);
  const failed = withAudio(audio, (at) => wasm.tinylid_predict(detector, at, audio.length, RATE, 0, out));
  const shares = new Float32Array(wasm.memory.buffer, out, count).slice();
  wasm.tinyasr_dealloc(out, count * 4);
  if (failed) return null;
  const italian = shares[detectorLangs.indexOf("it")];
  const english = shares[detectorLangs.indexOf("en")];
  const lang = italian > english ? "it" : "en";
  return { lang, share: Math.max(italian, english) / (italian + english || 1) };
}

function switchTo(lang) {
  recording.lang = lang;
  if (!recording.session) return;
  openSession();
  if (recording.samples) push(heard());
}

function checkLanguage([seconds, needed], limit) {
  const speech = speechIn(heard());
  if (speech.length < seconds * RATE) return false;
  const found = detect(speech.slice(0, limit * RATE));
  if (!found || found.share < needed) return true;
  // Once settled, only a very sure answer changes it.
  if (found.lang !== recording.lang && (!recording.settled || found.share >= 0.9)) switchTo(found.lang);
  recording.settled = true;
  return true;
}

function checkWhileListening() {
  const next = CHECKS[recording.checks];
  if (recording.mode !== "auto" || !next || recording.samples < recording.nextCheck) return;
  recording.nextCheck = recording.samples + CHECK_EVERY;
  if (checkLanguage(next, next[0])) recording.checks++;
}

function transcribeAll() {
  const audio = heard();
  const file = withLanguage(recording.lang, (lang) =>
    checked((reason, size) => wasm.tinyasr_file_new(model, lang, 1, reason, size)),
  );
  recording.done = [];
  recording.open = [];
  const drain = () => {
    for (let words; (words = wasm.tinyasr_file_next(file)); ) recording.done.push(...JSON.parse(text(words)));
  };
  for (let at = 0; at < audio.length; at += 5 * RATE) {
    const piece = audio.subarray(at, at + 5 * RATE);
    withAudio(piece, (start) => wasm.tinyasr_file_push(file, start, piece.length));
    drain();
  }
  wasm.tinyasr_file_finish(file);
  drain();
  wasm.tinyasr_file_free(file);
}

function report(type = "text") {
  const words = [...recording.done, ...recording.open];
  const transcript = words.map((word, i) => (i && !word.join ? " " : "") + word.text).join("");
  const known = recording.mode !== "auto" || recording.settled;
  const key = `${type} ${recording.lang} ${known} ${recording.behind} ${transcript}`;
  if (key === recording.reported) return;
  recording.reported = key;
  postMessage({ type, id: recording.id, text: transcript, lang: recording.lang, known, behind: recording.behind });
}

function end() {
  closeSession();
  recording = null;
}

const handlers = {
  async load() {
    await load();
    postMessage({ type: "ready" });
  },
  start({ id, mode, lang }) {
    if (recording) end();
    recording = {
      id, mode, lang, session: 0, audio: [], samples: 0, done: [], open: [],
      checks: 0, nextCheck: RATE, settled: false, behind: false, reported: "",
    };
    openSession();
    report();
  },
  audio({ piece, at }) {
    if (!recording) return;
    recording.audio.push(piece);
    recording.samples += piece.length;
    if (!recording.behind && Date.now() - at > MAX_LAG_MS) {
      recording.behind = true;
      closeSession();
    }
    if (recording.session) push(piece);
    checkWhileListening();
    report();
  },
  mode({ mode }) {
    if (!recording) return;
    recording.mode = mode;
    if (mode !== "auto" && mode !== recording.lang) switchTo(mode);
    report();
  },
  stop() {
    if (!recording) return;
    if (recording.mode === "auto" && !recording.settled && recording.samples) checkLanguage([0.5, 0.6], 30);
    if (recording.behind) transcribeAll();
    else apply(text(wasm.tinyasr_session_finish(recording.session)));
    report("done");
    end();
  },
  cancel() {
    if (recording) end();
  },
};

onmessage = async ({ data }) => {
  try {
    await handlers[data.type](data);
  } catch (cause) {
    const id = recording?.id;
    recording = null;
    postMessage({ type: "error", id, message: String(cause?.message ?? cause) });
  }
};
