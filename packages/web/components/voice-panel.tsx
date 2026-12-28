import type { Voice } from "@/lib/hooks/use-voice";
import { VOICE_DOWNLOAD_BYTES, VOICE_DOWNLOAD_MB, VOICE_LANG_NAMES, type VoiceMode } from "@/lib/voice";
import { Icon } from "./ui/icon";

const MODES: { value: VoiceMode; label: string }[] = [
  { value: "auto", label: "Auto" },
  { value: "it", label: VOICE_LANG_NAMES.it },
  { value: "en", label: VOICE_LANG_NAMES.en },
];

/** Above the question: the first-use notice, the download, and the language while listening. */
export function VoicePanel({ voice }: { voice: Voice }) {
  if (voice.phase === "idle") {
    return voice.error ? (
      <p className="composer-warning" role="alert">
        <Icon name="alert" size={12} /> {voice.error}
      </p>
    ) : null;
  }
  if (voice.phase === "notice") {
    return (
      <div className="voice-panel" role="group" aria-label="Voice input">
        <p>
          Speak in Italian or English. Your voice is turned into text on this device and never sent. The first use
          downloads about {VOICE_DOWNLOAD_MB} MB.
        </p>
        <button type="button" className="voice-action" onClick={() => void voice.begin()}>
          Download and start
        </button>
        <button type="button" className="composer-warning-action" onClick={voice.cancel}>
          Not now
        </button>
      </div>
    );
  }
  if (voice.phase === "loading") {
    return (
      <div className="voice-panel" role="group" aria-label="Voice input">
        <p role="status">Getting voice input ready</p>
        <progress value={Math.min(voice.received, VOICE_DOWNLOAD_BYTES)} max={VOICE_DOWNLOAD_BYTES} aria-label="Download" />
        <button type="button" className="composer-warning-action" onClick={voice.cancel}>
          Cancel
        </button>
      </div>
    );
  }
  return (
    <div className="voice-panel" role="group" aria-label="Voice input">
      <p role="status">
        <span className="voice-dot" aria-hidden="true" />
        {voice.phase === "finishing" ? "Writing the last words" : voice.lang ? `Listening in ${VOICE_LANG_NAMES[voice.lang]}` : "Listening, detecting the language"}
        {voice.behind && voice.phase === "listening" ? ". The text will appear when you stop" : ""}
      </p>
      <div className="segmented" role="group" aria-label="Spoken language">
        {MODES.map(({ value, label }) => (
          <button
            key={value}
            type="button"
            aria-pressed={voice.mode === value}
            disabled={voice.phase === "finishing"}
            onClick={() => voice.setMode(value)}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}
