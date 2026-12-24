"use client";

import { useEffect, useSyncExternalStore } from "react";
import { api } from "../api";
import { allModels, setModels, type ModelInfo } from "../provider-catalog";

const listeners = new Set<() => void>();
const NO_MODELS: readonly ModelInfo[] = [];
let loading: Promise<void> | undefined;

function load(): void {
  loading ??= api<{ models: ModelInfo[] }>("/api/models")
    .then(({ models }) => {
      setModels(models);
      listeners.forEach((notify) => notify());
    })
    .catch(() => {
      // The next component that needs the list asks again; until then ids stand in for names.
      loading = undefined;
    });
}

function subscribe(notify: () => void) {
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
  };
}

/** The model list, loaded once per page. Also re-renders whoever shows a model's name when it arrives. */
export function useModels(): readonly ModelInfo[] {
  useEffect(load, []);
  return useSyncExternalStore(subscribe, allModels, () => NO_MODELS);
}
