"use client";

import { useEffect, useRef, useState } from "react";
import { MAX_SCOPE_SITES } from "@/lib/search-scope";
import { filterArt, SEARCH_KINDS } from "./art";

const MOVE_MS = 420;
const only = (kind: number) => SEARCH_KINDS.map((_, i) => (i === kind ? 1 : 0));
const FIRST = { __html: filterArt(only(0)) };

/** Search filters: pick where to search and only those light up. */
export function FilterRow() {
  const [kind, setKind] = useState(0);
  const art = useRef<HTMLDivElement>(null);
  const lit = useRef<number[]>(only(0));

  // Redrawn at each step from where it is, so a quick second choice never jumps.
  useEffect(() => {
    const from = lit.current;
    const to = only(kind);
    if (from.every((value, i) => value === to[i])) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const start = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const k = calm ? 1 : Math.min(1, Math.max(0, now - start) / MOVE_MS);
      const eased = 1 - (1 - k) ** 3;
      lit.current = from.map((value, i) => value + (to[i] - value) * eased);
      if (art.current) art.current.innerHTML = filterArt(lit.current);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [kind]);

  return (
    <section className="row">
      <div className="art morph" ref={art} dangerouslySetInnerHTML={FIRST} />
      <div>
        <h2>Search where it matters</h2>
        <p>Limit a question to research papers, discussions, a time window or up to {MAX_SCOPE_SITES} sites of your choice. The rest stays dark.</p>
        <div className="pick" role="group" aria-label="Where to search">
          {SEARCH_KINDS.map((label, i) => (
            <button key={label} type="button" aria-pressed={i === kind} onClick={() => setKind(i)}>
              {label}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
