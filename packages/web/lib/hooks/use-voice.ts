"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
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

/** Dictation into a text field: what was there stays, and the spoken text follows it. */
export function useVoice(value: string, onChange: (value: string) => void) {
  const supported = useSyncExternalStore(never, voiceSupported, () => false);
  const [phase, setPhase] = useState<VoicePhase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [received, setReceived] = useState(0);
  const [mode, setModeState] = useState<VoiceMode>("auto");
  const [lang, setLang] = useState<VoiceLang>("en");
  const [behind, setBehind] = useState(false);
  const recording = useRef<Recording | null>(null);
  // Raised by every start and cancel, so a start that was overtaken gives up.
  const attempt = useRef(0);
  const latest = useRef({ value, onChange });
  useEffect(() => {
    latest.current = { value, onChange };
  }, [value, onChange]);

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
    setLang(preference.mode === "auto" ? preference.lang : preference.mode);
    setPhase("loading");

    let before = "";
    const show = (result: VoiceText) => {
      setLang(result.lang);
      setBehind(result.behind);
      if (result.text) latest.current.onChange(before + result.text);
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
      const written = latest.current.value;
      before = written && !/\s$/.test(written) ? `${written} ` : written;
      recording.current = started;
      setPhase("listening");
    } catch (cause) {
      if (context.state !== "closed") void context.close();
      if (mine === attempt.current) fail(cause instanceof Error ? cause.message : "Voice input could not be started.");
    }
  }, []);

  const press = useCallback(() => {
    if (phase === "listening") stop();
    else if (phase !== "idle") return;
    else if (voicePreference()) void begin();
    else {
      setError(null);
      setPhase("notice");
    }
  }, [phase, stop, begin]);

  const setMode = useCallback((next: VoiceMode) => {
    setModeState(next);
    saveVoicePreference({ mode: next, lang: next === "auto" ? (voicePreference()?.lang ?? "en") : next });
    recording.current?.setMode(next);
  }, []);

  return { supported, phase, error, received, mode, lang, behind, press, begin, cancel, setMode };
}

export type Voice = ReturnType<typeof useVoice>;
