"use client";

import { useEffect, useRef } from "react";
import type { CitedSource } from "./chat/use-sources-panel";
import { Icon } from "./ui/icon";
import { Mascot } from "./mascot";
import { useFocusTrap } from "@/lib/hooks/use-focus-trap";
import type { Source } from "@/lib/types";
import { isSafeHttpUrl } from "@/lib/url";
import { plural, shortDate } from "@/lib/utils";

interface SourceListProps {
  sources: Source[];
  active: number | null;
  /** The list scrolls to this source, also when it opens on it. */
  cited: CitedSource | null;
  loading?: boolean;
  onSelect?: (position: number) => void;
}

function SourceCard({ source, active, onSelect }: { source: Source; active: boolean; onSelect?: (position: number) => void }) {
  const shared = {
    id: `source-${source.position}`,
    className: `source-card ${active ? "is-active" : ""}`,
    onMouseEnter: () => onSelect?.(source.position),
    onFocus: () => onSelect?.(source.position),
    "aria-label": `Source ${source.position}: ${source.title}, ${source.domain}${source.evidence ? `. Quoted: ${source.evidence.map((passage) => passage.text).join(" ")}` : ""}`,
  };
  // Only http(s) URLs become links; anything else (javascript:, data:, …) is shown as plain text.
  if (!isSafeHttpUrl(source.url)) {
    return (
      <div {...shared}>
        <SourceCardBody source={source} external={false} />
      </div>
    );
  }
  return (
    <a {...shared} href={source.url} target="_blank" rel="noopener noreferrer">
      <SourceCardBody source={source} external />
    </a>
  );
}

function SourceCardBody({ source, external }: { source: Source; external: boolean }) {
  return (
    <>
      <div className="source-top">
        <span className="source-num">{String(source.position).padStart(2, "0")}</span>
        <span className="fav" aria-hidden="true">
          {source.domain.slice(0, 1)}
        </span>
        <span className="source-domain">{source.domain}</span>
        {external ? (
          <span className="source-ext" aria-hidden="true">
            <Icon name="external" size={12} />
          </span>
        ) : null}
      </div>
      <div className="source-title">{source.title}</div>
      {source.evidence ? (
        <div className="source-evidence">
          {source.evidence.map((passage) => (
            <q key={passage.text}>{passage.text}</q>
          ))}
        </div>
      ) : (
        <div className="source-snippet">{source.snippet}</div>
      )}
      {source.publishedAt ? (
        <div className="source-date">
          <Icon name="clock" size={11} />
          {shortDate(source.publishedAt)}
        </div>
      ) : null}
    </>
  );
}

function Skeletons() {
  return (
    <>
      {[0, 1, 2].map((i) => (
        <div className="source-skeleton" key={i} aria-hidden="true">
          <div className="skeleton-line" style={{ width: "44%", height: 9 }} />
          <div className="skeleton-line" style={{ width: "92%", height: 11 }} />
          <div className="skeleton-line" style={{ width: "70%", height: 9 }} />
        </div>
      ))}
    </>
  );
}

function SourceList({ sources, active, cited, loading, onSelect }: SourceListProps) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const list = ref.current;
    const card = cited && list?.querySelector(`#source-${cited.position}`);
    if (!list || !card) return;
    // Only the list scrolls: scrollIntoView would also move the panel around it while it slides open.
    const [view, box] = [list.getBoundingClientRect(), card.getBoundingClientRect()];
    if (box.top < view.top) list.scrollBy({ top: box.top - view.top, behavior: "smooth" });
    else if (box.bottom > view.bottom) list.scrollBy({ top: box.bottom - view.bottom, behavior: "smooth" });
  }, [cited]);
  if (!sources.length && !loading) {
    return (
      <div className="sources-empty">
        <div className="mark" aria-hidden="true">
          <Mascot state="empty" label="" style={{ width: 64 }} />
        </div>
        <p>Sources appear here as soon as the search returns.</p>
      </div>
    );
  }
  return (
    <div className="sources-list" ref={ref}>
      {loading ? <Skeletons /> : null}
      {sources.map((source) => (
        <SourceCard key={source.id} source={source} active={active === source.position} onSelect={onSelect} />
      ))}
    </div>
  );
}

/** An answer's sources button: the one way to show or hide the sources of that answer. */
export function SourcesButton({ count, shown, onClick }: { count: number; shown: boolean; onClick: () => void }) {
  return (
    <button type="button" className="btn btn-ghost btn-sm sources-button" onClick={onClick} aria-expanded={shown} title={shown ? "Hide sources" : "Show sources"}>
      <Icon name="layers" size={14} />
      {plural(count, "source")}
    </button>
  );
}

interface SourcesPanelProps extends SourceListProps {
  provider: string;
  onClose?: () => void;
}

function SourcesHeader({
  count,
  provider,
  onClose,
  closeLabel,
}: {
  count: number;
  provider: string;
  onClose?: () => void;
  closeLabel: string;
}) {
  return (
    <div className="sources-head">
      <h2>
        Sources <span className="count">{count}</span>
      </h2>
      <span className="badge badge-mono">{provider}</span>
      <span className="spacer" />
      {onClose ? (
        <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={onClose} aria-label={closeLabel}>
          <Icon name="x" size={15} />
        </button>
      ) : null}
    </div>
  );
}

export function SourcesPanel({ sources, active, cited, loading, onSelect, provider, onClose, lit, open }: SourcesPanelProps & { lit?: boolean; open: boolean }) {
  return (
    <aside className={`sources-pane${lit ? " just-lit" : ""}`} id="sources-pane" aria-label="Sources" inert={!open}>
      <div className="sources-pane-inner">
      <SourcesHeader count={sources.length} provider={provider} onClose={onClose} closeLabel="Hide sources" />
      <SourceList sources={sources} active={active} cited={cited} loading={loading} onSelect={onSelect} />
      </div>
    </aside>
  );
}

export function SourcesSheet({
  open,
  onClose,
  sources,
  active,
  cited,
  loading,
  onSelect,
  provider,
}: SourcesPanelProps & { open: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useFocusTrap(ref, open, onClose);
  if (!open) return null;
  return (
    <>
      <button type="button" className="overlay" onClick={onClose} aria-label="Close sources" tabIndex={-1} />
      <div ref={ref} className="sheet" id="sources-sheet" role="dialog" aria-modal="true" aria-label={`Sources, ${sources.length}`}>
        <div className="sheet-handle" aria-hidden="true" />
        <SourcesHeader count={sources.length} provider={provider} onClose={onClose} closeLabel="Close sources" />
        <SourceList sources={sources} active={active} cited={cited} loading={loading} onSelect={onSelect} />
      </div>
    </>
  );
}
