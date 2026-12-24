"use client";

import { Icon } from "@/components/ui/icon";
import { errorMessage } from "@/lib/api";
import { isCredentialProvider } from "@/lib/contracts";
import { useToast } from "@/lib/hooks/use-toast";
import { MODE_HINTS, MODE_ICONS, MODE_LABELS, MODES } from "@/lib/modes";
import { LLM_PROVIDERS, usableProviders } from "@/lib/provider-catalog";
import { useAccount } from "@/lib/store";
import { KeysNotice, RetiredKeys } from "./key-notices";
import { InstructionsCard } from "./instructions-card";
import { ModelProviderCard } from "./model-provider-card";

/** The default mode, then each model provider with its key and the models that key runs. */
export function ModelsPanel() {
  const { settings, updateSettings, credentials } = useAccount();
  const keyed = usableProviders(credentials);
  const [toast, showToast] = useToast();

  const save = (patch: Parameters<typeof updateSettings>[0], message: string) => {
    updateSettings(patch)
      .then(() => showToast(message))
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
                  onClick={() => save({ defaultMode: mode }, `${MODE_LABELS[mode]} is now the default`)}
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

      {LLM_PROVIDERS.map((provider) => (
        <ModelProviderCard key={provider.id} provider={provider} keyed={keyed.has(provider.id)} onToast={showToast} />
      ))}

      <RetiredKeys credentials={credentials.filter((item) => !isCredentialProvider(item.provider))} onToast={showToast} />
      <KeysNotice />
      {toast}
    </div>
  );
}
