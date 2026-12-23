"use client";

import { useState } from "react";
import { filterArt, SEARCH_KINDS } from "./art";
import { Reveal } from "./reveal";

/** Search filters: pick a kind of page and only those light up. */
export function FilterRow() {
  const [kind, setKind] = useState(0);
  return (
    <Reveal className="row">
      <div className="art" dangerouslySetInnerHTML={{ __html: filterArt(kind) }} />
      <div>
        <h2>Search where it matters</h2>
        <p>Light up only the pages you want: a kind, a time window, or the sites you trust. The rest stays dark.</p>
        <div className="pick" role="group" aria-label="Kind of page">
          {SEARCH_KINDS.map((label, i) => (
            <button key={label} type="button" aria-pressed={i === kind} onClick={() => setKind(i)}>
              {label}
            </button>
          ))}
        </div>
      </div>
    </Reveal>
  );
}
