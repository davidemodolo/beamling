"use client";

import { useState } from "react";
import { errorMessage } from "@/lib/api";
import { MAX_INSTRUCTIONS_CHARS } from "@/lib/data";
import { useAccount } from "@/lib/store";

/** Personal instructions: read into every answer's prompts, stored encrypted. */
export function InstructionsCard({ onToast }: { onToast: (message: string) => void }) {
  const { settings, updateSettings } = useAccount();
  const [draft, setDraft] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const text = draft ?? settings.instructions;
  const changed = draft !== null && draft.trim() !== settings.instructions;

  const save = async (value: string) => {
    setSaving(true);
    try {
      await updateSettings({ instructions: value });
      setDraft(null);
      onToast(value.trim() ? "Personal instructions saved" : "Personal instructions cleared");
    } catch (cause) {
      onToast(errorMessage(cause, "Could not save"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="settings-card" aria-labelledby="instructions-title">
      <div className="settings-card-head">
        <div style={{ flex: 1 }}>
          <h2 id="instructions-title">Personal instructions</h2>
          <p>Applied to every answer: language, tone, format, preferred sources. Stored encrypted.</p>
        </div>
      </div>
      <div className="settings-card-body">
        <div className="field">
          <label className="label" htmlFor="instructions">
            Instructions
          </label>
          <textarea
            id="instructions"
            className="textarea"
            rows={4}
            maxLength={MAX_INSTRUCTIONS_CHARS}
            value={text}
            placeholder="For example: answer in Italian, keep it short, prefer official sources."
            onChange={(event) => setDraft(event.target.value)}
          />
          <p className="hint">
            {text.length.toLocaleString("en")} / {MAX_INSTRUCTIONS_CHARS.toLocaleString("en")} characters. They never
            override citations.
          </p>
        </div>
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
          {settings.instructions ? (
            <button type="button" className="btn btn-ghost btn-sm" disabled={saving} onClick={() => void save("")}>
              Clear
            </button>
          ) : null}
          <button type="button" className="btn btn-primary btn-sm" disabled={!changed || saving} onClick={() => void save(text)}>
            Save
          </button>
        </div>
      </div>
    </section>
  );
}
