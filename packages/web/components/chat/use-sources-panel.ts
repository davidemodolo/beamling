"use client";

import { useCallback, useState } from "react";
import type { LiveAnswer } from "@/lib/answer-streams";
import { searchProviderName } from "@/lib/provider-catalog";
import type { ThreadMessage } from "@/lib/store";
import type { SearchProvider, Source } from "@/lib/types";

/** The source of the last citation clicked. A new object per click, so the same one scrolls again. */
export interface CitedSource {
  position: number;
}

/**
 * Which answer's sources are shown and how: the side panel on desktop, a sheet on mobile. While an
 * answer streams its live sources are shown; otherwise the answer the user last opened, or the latest.
 */
export function useSourcesPanel(input: {
  live: LiveAnswer | undefined;
  messages: ThreadMessage[];
  searchProvider: SearchProvider;
  isMobile: boolean;
}) {
  const { live, messages, searchProvider, isMobile } = input;
  const [activeSource, setActiveSource] = useState<number | null>(null);
  const [cited, setCited] = useState<CitedSource | null>(null);
  const [sourceMessageId, setSourceMessageId] = useState<string | null>(null);
  const [hidden, setHidden] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);

  const lastAssistant = messages.findLast((message) => message.role === "assistant");
  const contextMessage = (sourceMessageId && messages.find((message) => message.id === sourceMessageId)) || lastAssistant;
  const sources = live ? live.sources : (contextMessage?.sources ?? []);
  const providerName = searchProviderName(live?.searchProvider ?? contextMessage?.searchProvider ?? searchProvider);
  const loading = !!live && !live.sources.length && (live.stage === "searching" || live.stage === "reading");
  const panelOpen = !hidden && (sources.length > 0 || loading);

  /** A new answer starts: show its sources from scratch. */
  const reset = useCallback(() => {
    setActiveSource(null);
    setCited(null);
    setSourceMessageId(null);
    setSheetOpen(false);
    setHidden(false);
  }, []);

  /** A citation was clicked: its card is marked. Without a quote to read in place, the sources open on it. */
  const markSource = useCallback(
    (position: number, quoted: boolean) => {
      setActiveSource(position);
      setCited({ position });
      if (quoted) return;
      if (isMobile) setSheetOpen(true);
      else setHidden(false);
    },
    [isMobile],
  );

  const onCitation = useCallback(
    (messageId: string, source: Source, quoted: boolean) => {
      setSourceMessageId(messageId);
      markSource(source.position, quoted);
    },
    [markSource],
  );

  const shown = isMobile ? sheetOpen : panelOpen;
  /** The stored answer whose sources are on screen, if any. */
  const shownId = shown && !live ? (contextMessage?.id ?? null) : null;
  const liveShown = shown && !!live;

  /** An answer's sources button (`null` for the answer being written): shows them, or hides them on desktop. */
  const toggleFor = useCallback(
    (messageId: string | null) => {
      if (isMobile) {
        if (messageId) setSourceMessageId(messageId);
        setSheetOpen(true);
      } else if (messageId === null ? liveShown : messageId === shownId) {
        setHidden(true);
      } else {
        if (messageId) setSourceMessageId(messageId);
        setHidden(false);
      }
    },
    [isMobile, liveShown, shownId],
  );

  const closePanel = useCallback(() => setHidden(true), []);

  return {
    sources,
    providerName,
    activeSource,
    cited,
    loading,
    panelOpen,
    sheetOpen,
    reset,
    shownId,
    liveShown,
    toggleFor,
    onCitation,
    /** A citation in the streaming answer. */
    onLiveCitation: markSource,
    selectSource: setActiveSource,
    closePanel,
    closeSheet: () => setSheetOpen(false),
  };
}
