/**
 * Voice input: the browser side of the speech recognizer in `public/voice/`. Recognition runs in a
 * worker on this device; the audio is never sent or stored.
 */
export type VoiceLang = "it" | "en";
export type VoiceMode = "auto" | VoiceLang;

export const VOICE_LANG_NAMES: Record<VoiceLang, string> = { it: "Italian", en: "English" };

/** What the first use downloads, in bytes. */
export const VOICE_DOWNLOAD_BYTES = 38_897_915;
export const VOICE_DOWNLOAD_MB = Math.round(VOICE_DOWNLOAD_BYTES / 1e6);

/** A recording stops by itself after this long. */
export const MAX_RECORDING_MS = 5 * 60_000;

export interface VoiceText {
  text: string;
  lang: VoiceLang;
  /** False while the language is still being detected; `lang` is then the last one spoken. */
  known: boolean;
  /** The device is too slow for live text: the rest arrives when the recording stops. */
  behind: boolean;
}

export interface VoiceHandlers {
  onText: (result: VoiceText) => void;
  onDone: (result: VoiceText) => void;
  onError: (message: string) => void;
}

export interface Recording {
  setMode: (mode: VoiceMode) => void;
  /** Ends the recording; the final text arrives in `onDone`. */
  stop: () => void;
  /** Ends the recording and drops its text. */
  cancel: () => void;
}

type WorkerMessage =
  | { type: "progress"; received: number }
  | { type: "ready" }
  | ({ type: "text" | "done"; id: number } & VoiceText)
  | { type: "error"; id?: number; message: string };

export function voiceSupported(): boolean {
  return (
    typeof AudioWorkletNode === "function" &&
    typeof WebAssembly === "object" &&
    typeof DecompressionStream === "function" &&
    !!navigator.mediaDevices?.getUserMedia
  );
}

const PREFERENCE = "beamling.voice";

export interface VoicePreference {
  mode: VoiceMode;
  /** Where the next automatic recording starts. */
  lang: VoiceLang;
}

/** Null until the download notice is accepted on this browser. */
export function voicePreference(): VoicePreference | null {
  try {
    const saved = JSON.parse(localStorage.getItem(PREFERENCE) ?? "null") as Partial<VoicePreference> | null;
    if (!saved) return null;
    return {
      mode: saved.mode === "it" || saved.mode === "en" ? saved.mode : "auto",
      lang: saved.lang === "it" ? "it" : "en",
    };
  } catch {
    return null;
  }
}

export function saveVoicePreference(preference: VoicePreference): void {
  try {
    localStorage.setItem(PREFERENCE, JSON.stringify(preference));
  } catch {}
}

export function browserVoiceLang(): VoiceLang {
  return navigator.language.toLowerCase().startsWith("it") ? "it" : "en";
}

let engine: Promise<Worker> | null = null;
let onProgress: ((received: number) => void) | null = null;
let current: { id: number; handlers: VoiceHandlers } | null = null;
let lastId = 0;

/** Starts the recognizer once per tab. A failed start can be tried again. */
export function loadVoice(progress: (received: number) => void): Promise<Worker> {
  onProgress = progress;
  engine ??= new Promise<Worker>((resolve, reject) => {
    const worker = new Worker("/voice/worker.js");
    let ready = false;
    const fail = (message: string) => {
      worker.terminate();
      engine = null;
      const active = current;
      current = null;
      if (ready) active?.handlers.onError(message);
      else reject(new Error(message));
    };
    worker.onerror = () => fail("Voice input stopped working. Try again.");
    worker.onmessage = ({ data }: MessageEvent<WorkerMessage>) => {
      if (data.type === "progress") onProgress?.(data.received);
      else if (data.type === "ready") {
        ready = true;
        resolve(worker);
      } else if (data.type === "error") {
        fail(ready ? "Voice input stopped working. Try again." : "Voice input could not be loaded. Check your connection and try again.");
      } else if (data.id === current?.id) {
        const { handlers } = current;
        if (data.type === "done") current = null;
        (data.type === "done" ? handlers.onDone : handlers.onText)(data);
      }
    };
    worker.postMessage({ type: "load" });
  });
  return engine;
}

function microphoneError(cause: unknown): string {
  const name = cause instanceof DOMException ? cause.name : "";
  if (name === "NotAllowedError") return "Beamling cannot use the microphone. Allow it in your browser's site settings.";
  if (name === "NotFoundError") return "No microphone was found.";
  return "The microphone could not be started.";
}

/** Opens the microphone. `context` is created on the click, or some browsers keep it silent. */
export async function startRecording(
  worker: Worker,
  context: AudioContext,
  { mode, lang }: VoicePreference,
  handlers: VoiceHandlers,
): Promise<Recording> {
  let stream: MediaStream;
  try {
    // The recognizer is trained on unprocessed audio.
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false } });
  } catch (cause) {
    throw new Error(microphoneError(cause), { cause });
  }
  const closeMicrophone = () => {
    stream.getTracks().forEach((track) => track.stop());
    if (context.state !== "closed") void context.close();
  };
  try {
    await context.audioWorklet.addModule("/voice/mic.js");
    await context.resume();
  } catch (cause) {
    closeMicrophone();
    throw new Error(microphoneError(cause), { cause });
  }

  const id = ++lastId;
  const node = new AudioWorkletNode(context, "mic");
  current = {
    id,
    handlers: {
      ...handlers,
      onError: (message) => {
        closeMicrophone();
        handlers.onError(message);
      },
    },
  };
  worker.postMessage({ type: "start", id, mode, lang: mode === "auto" ? lang : mode });
  node.port.onmessage = ({ data }: MessageEvent<Float32Array>) => {
    worker.postMessage({ type: "audio", piece: data, at: Date.now() }, [data.buffer]);
  };
  context.createMediaStreamSource(stream).connect(node);

  const finish = (type: "stop" | "cancel") => {
    node.port.onmessage = null;
    closeMicrophone();
    if (current?.id !== id) return;
    if (type === "cancel") current = null;
    worker.postMessage({ type });
  };
  return {
    setMode: (next) => worker.postMessage({ type: "mode", mode: next }),
    stop: () => finish("stop"),
    cancel: () => finish("cancel"),
  };
}
