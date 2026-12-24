"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import type { LlmProvider } from "@/lib/contracts";
import type { ProviderInfo } from "@/lib/provider-catalog";
import { useAccount } from "@/lib/store";
import type { OpenRouterAccount } from "@/lib/types";
import { ModelChoice } from "./model-choice";
import { OpenRouterHosts } from "./openrouter-hosts";
import { ProviderKey } from "./provider-key";

/** What the saved OpenRouter key may use. Read again when the EU address is switched, which changes the models. */
function useOpenRouterAccount(enabled: boolean, europe: boolean): OpenRouterAccount | null {
  const [account, setAccount] = useState<OpenRouterAccount | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let current = true;
    api<OpenRouterAccount>("/api/models/openrouter")
      .catch(() => ({ allowed: null, hosts: [] }))
      .then((next) => {
        if (current) setAccount(next);
      });
    return () => {
      current = false;
    };
  }, [enabled, europe]);
  return account;
}

/** One model provider: its key and, once there is one, its models. */
export function ModelProviderCard({
  provider,
  keyed,
  onToast,
}: {
  provider: ProviderInfo & { id: LlmProvider };
  keyed: boolean;
  onToast: (message: string) => void;
}) {
  const { settings, updateSettings } = useAccount();
  const isOpenRouter = provider.id === "openrouter";
  const account = useOpenRouterAccount(keyed && isOpenRouter, settings.openRouter.europe);
  const titleId = `${provider.id}-models-title`;

  return (
    <section className="settings-card" aria-labelledby={titleId}>
      <div className="settings-card-head">
        <h2 id={titleId}>{provider.name}</h2>
        {provider.beta ? (
          <span className="badge" title="Not yet tried with a real key">
            Beta
          </span>
        ) : null}
      </div>
      <div className="settings-card-body tight">
        <ProviderKey provider={provider} onToast={onToast} />
        {keyed ? (
          <ModelChoice
            provider={provider}
            allowed={isOpenRouter && account?.allowed ? new Set(account.allowed) : undefined}
            value={settings.llmModel}
            onPick={(id, name) => {
              updateSettings({ llmModel: id })
                .then(() => onToast(`${name} is now the default`))
                .catch(() => onToast("Could not save"));
            }}
          />
        ) : null}
        {keyed && isOpenRouter ? (
          <OpenRouterHosts
            routing={settings.openRouter}
            hosts={account?.hosts ?? null}
            onSave={(openRouter) => updateSettings({ openRouter }).then(() => onToast("Hosts saved"))}
          />
        ) : null}
        {provider.notice ? <p className="hint provider-notice">{provider.notice}</p> : null}
      </div>
    </section>
  );
}
