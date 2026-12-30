"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Source } from "@/lib/types";
import { isSafeHttpUrl } from "@/lib/url";
import { clipTo, sweep } from "./site/sweep";
import { Markdown } from "./markdown";
import { Icon } from "./ui/icon";

/** Room around the window for whole blocks along its edge. */
const SPILL = 20;
const GAP = 8;

interface Opened {
  position: number;
  button: HTMLElement;
  /** Which citation of its source this is: 0 is the first one in the answer. */
  at: number;
  /** Tells one opening from the next, so each plays its own animation. */
  turn: number;
}

interface CitedAnswerProps {
  text: string;
  sources: readonly Source[] | undefined;
  /** Told which citation was opened, so the sources panel can mark its card. */
  onCitation: (position: number) => void;
  streaming?: boolean;
  allowedLinks?: readonly string[];
  documentKey: string;
}

/** An answer's text. A citation opens a small window with the words that citation rests on. */
export function CitedAnswer({ sources, onCitation, ...markdown }: CitedAnswerProps) {
  const [opened, setOpened] = useState<Opened | null>(null);
  const source = opened && sources?.find((item) => item.position === opened.position);
  const close = useCallback(() => setOpened(null), []);
  const cite = useCallback(
    (position: number, button: HTMLElement) => {
      // A picture's own citation is not one of the text's, so it is not counted.
      const same = [...(button.closest(".answer-prose")?.querySelectorAll(`button[data-citation="${position}"]`) ?? [])];
      const at = same.filter((item) => !item.closest(".answer-image")).indexOf(button);
      setOpened((current) => (current?.button === button ? null : { position, button, at, turn: (current?.turn ?? 0) + 1 }));
      onCitation(position);
    },
    [onCitation],
  );
  const list = useMemo(() => sources ?? [], [sources]);
  return (
    <div className="cited-answer">
      <Markdown {...markdown} sources={list} citations={list.length} onCitation={cite} />
      {opened && source ? <CitationPopover key={opened.turn} source={source} at={opened.at} writing={!!markdown.streaming} button={opened.button} onClose={close} /> : null}
    </div>
  );
}

/** `writing`: the quotes come at the end of the answer, so they are not missing yet. */
function CitationPopover({ source, at, writing, button, onClose }: { source: Source; at: number; writing: boolean; button: HTMLElement; onClose: () => void }) {
  const quotes = source.evidence?.filter((passage) => passage.at.includes(at)) ?? [];
  const ref = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // Beside the citation, inside the answer's width, above it when there is more room there.
  useLayoutEffect(() => {
    const [box, card, canvas] = [ref.current, cardRef.current, canvasRef.current];
    const root = box?.parentElement;
    if (!box || !card || !canvas || !root) return;
    const area = root.getBoundingClientRect();
    const view = (root.closest(".thread-scroll") ?? document.documentElement).getBoundingClientRect();
    const from = button.getBoundingClientRect();
    const [W, H] = [box.offsetWidth, box.offsetHeight];
    const below = view.bottom - from.bottom;
    const above = below < H + GAP && from.top - view.top > below;
    const left = Math.max(0, Math.min(from.left - area.left + from.width / 2 - W / 2, area.width - W)) + area.left;
    const top = above ? from.top - GAP - H : from.bottom + GAP;
    box.style.left = `${left - area.left}px`;
    box.style.top = `${top - area.top}px`;
    card.focus({ preventScroll: true });
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    // The site's wave of blocks, small and quick, rising from the citation.
    const x = from.left + from.width / 2 - left;
    const y = above ? H : 0;
    return sweep(canvas, {
      W: W + SPILL * 2,
      H: H + SPILL * 2,
      x: x + SPILL,
      y: y + SPILL,
      view: { U: 15, ox: W / 2 + SPILL, oy: H / 2 + SPILL },
      speed: 1.7,
      band: 130,
      margin: SPILL,
      night: true,
      uncover: (radius) => {
        card.style.clipPath = clipTo(radius, x, y);
      },
      done: () => {
        card.style.clipPath = "";
        canvas.hidden = true;
      },
    });
  }, [button]);

  useEffect(() => {
    const onPointer = (event: PointerEvent) => {
      // A click on a citation is handled by the answer: it closes this window or opens another.
      const target = event.target as HTMLElement;
      if (!ref.current?.contains(target) && !target.closest("button[data-citation]")) onClose();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      onClose();
      button.focus({ preventScroll: true });
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", onClose);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onClose);
    };
  }, [button, onClose]);

  return (
    <div className="citation-popover" ref={ref}>
      <div className="citation-card" ref={cardRef} role="dialog" aria-label={`Source ${source.position}: ${source.title}`} tabIndex={-1}>
        <div className="source-top">
          <span className="source-num">{String(source.position).padStart(2, "0")}</span>
          <span className="source-domain">{source.domain}</span>
        </div>
        {quotes.length ? (
          <div className="source-evidence">
            {quotes.map((quote) => (
              <q key={quote.text}>{quote.text}</q>
            ))}
          </div>
        ) : (
          <>
            <p className="citation-note">{writing ? "From the search result:" : "No exact quote. From the search result:"}</p>
            <p className="citation-snippet">{source.snippet}</p>
          </>
        )}
        {isSafeHttpUrl(source.url) ? (
          <a className="citation-link" href={source.url} target="_blank" rel="noopener noreferrer">
            <span>{source.title}</span>
            <Icon name="external" size={12} />
          </a>
        ) : null}
      </div>
      <canvas ref={canvasRef} aria-hidden="true" />
    </div>
  );
}
