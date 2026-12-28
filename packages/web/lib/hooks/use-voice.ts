"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type RefObject } from "react";
import { flushSync } from "react-dom";
import {
  browserVoiceLang,
  loadVoice,
  MAX_RECORDING_MS,
  saveVoicePreference,
  startRecording,
  voicePreference,
  voiceSupported,
  type Recording,
  type VoiceLang,
  type VoiceMode,
  type VoiceText,
} from "@/lib/voice";

/** `notice`: the first use asks before downloading. `finishing`: the last words are being written. */
export type VoicePhase = "idle" | "notice" | "loading" | "listening" | "finishing";

const never = () => () => {};

/** `text` in place of what is selected from `start` to `end` in `value`, spaced like a word, with the caret after it. */
function insertSpoken(value: string, start: number, end: number, text: string): { value: string; caret: number } {
  const before = value.slice(0, start);
  const after = value.slice(end);
  const head = before + (before && !/\s$/.test(before) ? " " : "") + text;
  return { value: head + (after && !/^[\s.,;:!?)]/.test(after) ? " " : "") + after, caret: head.length };
}

/** Dictation into a text field: the spoken text goes where the caret is. */
export function useVoice(input: RefObject<HTMLTextAreaElement | null>, onChange: (value: string) => void) {
  const supported = useSyncExternalStore(never, voiceSupported, () => false);
  const [phase, setPhase] = useState<VoicePhase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [received, setReceived] = useState(0);
  const [mode, setModeState] = useState<VoiceMode>("auto");
  /** Null until it is detected or chosen. */
  const [lang, setLang] = useState<VoiceLang | null>(null);
  const [behind, setBehind] = useState(false);
  const recording = useRef<Recording | null>(null);
  // Raised by every start and cancel, so a start that was overtaken gives up.
  const attempt = useRef(0);
  const latest = useRef(onChange);
  useEffect(() => {
    latest.current = onChange;
  }, [onChange]);

  const cancel = useCallback(() => {
    attempt.current++;
    recording.current?.cancel();
    recording.current = null;
    setPhase("idle");
  }, []);

  const stop = useCallback(() => {
    if (!recording.current) return;
    setPhase("finishing");
    recording.current.stop();
    recording.current = null;
  }, []);

  // Leaving the chat ends the recording.
  useEffect(
    () => () => {
      attempt.current++;
      recording.current?.cancel();
    },
    [],
  );

  useEffect(() => {
    if (phase !== "listening") return;
    const timer = setTimeout(stop, MAX_RECORDING_MS);
    return () => clearTimeout(timer);
  }, [phase, stop]);

  const begin = useCallback(async () => {
    const mine = ++attempt.current;
    const preference = voicePreference() ?? { mode: "auto", lang: browserVoiceLang() };
    saveVoicePreference(preference);
    const context = new AudioContext();
    setError(null);
    setReceived(0);
    setBehind(false);
    setModeState(preference.mode);
    setLang(preference.mode === "auto" ? null : preference.mode);
    setPhase("loading");

    let from = { value: "", start: 0, end: 0 };
    const show = (result: VoiceText) => {
      setLang(result.known ? result.lang : null);
      setBehind(result.behind);
      if (!result.text) return;
      const next = insertSpoken(from.value, from.start, from.end, result.text);
      // The caret can only be placed once the field shows the text.
      flushSync(() => latest.current(next.value));
      input.current?.setSelectionRange(next.caret, next.caret);
    };
    const fail = (message: string) => {
      recording.current = null;
      setError(message);
      setPhase("idle");
    };
    try {
      const worker = await loadVoice(setReceived);
      if (mine !== attempt.current) return void context.close();
      const started = await startRecording(worker, context, preference, {
        onText: show,
        onDone: (result) => {
          show(result);
          saveVoicePreference({ mode: voicePreference()?.mode ?? "auto", lang: result.lang });
          setPhase("idle");
        },
        onError: fail,
      });
      if (mine !== attempt.current) return started.cancel();
      const field = input.current;
      if (field) from = { value: field.value, start: field.selectionStart, end: field.selectionEnd };
      recording.current = started;
      setPhase("listening");
    } catch (cause) {
      if (context.state !== "closed") void context.close();
      if (mine === attempt.current) fail(cause instanceof Error ? cause.message : "Voice input could not be started.");
    }
  }, [input]);

  const press = useCallback(() => {
    if (phase === "listening") stop();
    else if (phase !== "idle") return;
    else if (voicePreference()) void begin();
    else {
      setError(null);
      setPhase("notice");
    }
  }, [phase, stop, begin]);

  /** The key held to talk is up: ends the recording, or gives up on one that has not started. */
  const release = useCallback(() => {
    if (recording.current) stop();
    else if (phase === "loading") cancel();
  }, [phase, stop, cancel]);

  const setMode = useCallback((next: VoiceMode) => {
    setModeState(next);
    saveVoicePreference({ mode: next, lang: next === "auto" ? (voicePreference()?.lang ?? "en") : next });
    recording.current?.setMode(next);
  }, []);

  return { supported, phase, error, received, mode, lang, behind, press, release, begin, cancel, setMode };
}

export type Voice = ReturnType<typeof useVoice>;
