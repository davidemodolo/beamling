"use client";

import { useEffect, useRef, useState } from "react";
import { ProviderLogo } from "@/components/provider-logo";
import { Icon } from "@/components/ui/icon";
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
export function ModelProvider({
  provider,
  keyed,
  onBack,
  onToast,
}: {
  provider: ProviderInfo & { id: LlmProvider };
  keyed: boolean;
  onBack: (button: Element) => void;
  onToast: (message: string) => void;
}) {
  const { settings, updateSettings } = useAccount();
  const isOpenRouter = provider.id === "openrouter";
  const account = useOpenRouterAccount(keyed && isOpenRouter, settings.openRouter.europe);
  const back = useRef<HTMLButtonElement>(null);
  const titleId = `${provider.id}-models-title`;

  useEffect(() => back.current?.focus({ preventScroll: true }), []);

  return (
    <section className="settings-stack" aria-labelledby={titleId}>
      <div>
        <button type="button" className="btn btn-ghost btn-sm provider-back" ref={back} onClick={(event) => onBack(event.currentTarget)}>
          <Icon name="chevron-down" size={13} /> All providers
        </button>
        <div className="provider-title">
          <ProviderLogo provider={provider.id} size={24} />
          <h2 id={titleId}>{provider.name}</h2>
          {provider.beta ? <span className="badge">Beta</span> : null}
        </div>
        {provider.beta ? <p className="hint">Not yet tried with a real key.</p> : null}
        {provider.notice ? <p className="hint">{provider.notice}</p> : null}
      </div>
      <div className="settings-card">
        <ProviderKey provider={provider} onToast={onToast} />
      </div>
      {keyed ? (
        <div className="settings-card">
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
        </div>
      ) : null}
      {keyed && isOpenRouter ? (
        <div className="settings-card">
          <OpenRouterHosts
            routing={settings.openRouter}
            hosts={account?.hosts ?? null}
            onSave={(openRouter) => updateSettings({ openRouter }).then(() => onToast("Hosts saved"))}
          />
        </div>
      ) : null}
    </section>
  );
}
