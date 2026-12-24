"use client";

import { useEffect, useRef, useState } from "react";
import { ProviderLogo } from "@/components/provider-logo";
import { Icon } from "@/components/ui/icon";
import { changeWithWave } from "@/components/ui/panel-wave";
import { isCredentialProvider, type LlmProvider } from "@/lib/contracts";
import { useModels } from "@/lib/hooks/use-models";
import { useToast } from "@/lib/hooks/use-toast";
import { LLM_PROVIDERS, llmModelName, modelProvider, usableProviders } from "@/lib/provider-catalog";
import { useAccount } from "@/lib/store";
import { KeysNotice, RetiredKeys } from "./key-notices";
import { ModelProvider } from "./model-provider";

/** The model providers, and the opened one with its key and models. */
export function ModelsPanel() {
  const { settings, credentials } = useAccount();
  useModels();
  const [openId, setOpenId] = useState<LlmProvider | null>(null);
  const cards = useRef(new Map<LlmProvider, HTMLButtonElement>());
  const cameFrom = useRef<LlmProvider | null>(null);
  const [toast, showToast] = useToast();
  const keyed = usableProviders(credentials);
  const opened = LLM_PROVIDERS.find((provider) => provider.id === openId);

  const show = (id: LlmProvider | null, from: Element) => changeWithWave(from.closest(".wave-stage"), from, () => setOpenId(id));

  // Back in the list, the keyboard is where it was.
  useEffect(() => {
    if (openId) cameFrom.current = openId;
    else if (cameFrom.current) cards.current.get(cameFrom.current)?.focus({ preventScroll: true });
  }, [openId]);

  if (opened) {
    return (
      <>
        <ModelProvider
          key={opened.id}
          provider={opened}
          keyed={keyed.has(opened.id)}
          onBack={(from) => show(null, from)}
          onToast={showToast}
        />
        {toast}
      </>
    );
  }

  return (
    <div className="settings-stack">
      <p className="hint">
        New answers use <strong>{llmModelName(settings.llmModel)}</strong>. Open a provider to add its key or pick a model.
      </p>
      <ul className="provider-grid">
        {LLM_PROVIDERS.map((provider) => {
          const rejected = credentials.some((item) => item.provider === provider.id && item.status === "invalid");
          const inUse = keyed.has(provider.id) && modelProvider(settings.llmModel) === provider.id;
          const status = rejected ? "Key rejected" : inUse ? "In use" : keyed.has(provider.id) ? "Key saved" : "No key";
          return (
            <li key={provider.id}>
              <button
                type="button"
                className="provider-card"
                ref={(node) => {
                  if (node) cards.current.set(provider.id, node);
                  else cards.current.delete(provider.id);
                }}
                onClick={(event) => show(provider.id, event.currentTarget)}
              >
                <ProviderLogo provider={provider.id} />
                <span className="provider-card-text">
                  <strong>{provider.name}</strong>
                  <small>
                    <span className={`status-dot ${rejected ? "invalid" : keyed.has(provider.id) ? "active" : ""}`} />
                    {status}
                  </small>
                </span>
                {provider.beta ? <span className="badge">Beta</span> : null}
                <Icon name="chevron-down" size={14} />
              </button>
            </li>
          );
        })}
      </ul>
      <RetiredKeys credentials={credentials.filter((item) => !isCredentialProvider(item.provider))} onToast={showToast} />
      <KeysNotice />
      {toast}
    </div>
  );
}
