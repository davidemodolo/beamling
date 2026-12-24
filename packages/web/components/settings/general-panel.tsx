"use client";

import { Icon } from "@/components/ui/icon";
import { errorMessage } from "@/lib/api";
import { useToast } from "@/lib/hooks/use-toast";
import { MODE_HINTS, MODE_ICONS, MODE_LABELS, MODES } from "@/lib/modes";
import { useAccount } from "@/lib/store";
import type { Mode } from "@/lib/types";
import { InstructionsCard } from "./instructions-card";

/** How answers are written, whichever provider runs them. */
export function GeneralPanel() {
  const { settings, updateSettings } = useAccount();
  const [toast, showToast] = useToast();

  const saveMode = (mode: Mode) => {
    updateSettings({ defaultMode: mode })
      .then(() => showToast(`${MODE_LABELS[mode]} is now the default`))
      .catch((cause) => showToast(errorMessage(cause, "Could not save")));
  };

  return (
    <div className="settings-stack">
      <section className="settings-card">
        <div className="settings-card-body">
          <div className="field">
            <span className="label">Default mode</span>
            <div className="segmented" style={{ width: "fit-content" }} role="group" aria-label="Default mode">
              {MODES.map((mode) => (
                <button
                  key={mode}
                  type="button"
                  aria-pressed={settings.defaultMode === mode}
                  onClick={() => saveMode(mode)}
                >
                  <Icon name={MODE_ICONS[mode]} size={12} />
                  {MODE_LABELS[mode]}
                </button>
              ))}
            </div>
            <p className="hint">{MODE_HINTS[settings.defaultMode]}</p>
          </div>
        </div>
      </section>

      <InstructionsCard onToast={showToast} />
      {toast}
    </div>
  );
}
