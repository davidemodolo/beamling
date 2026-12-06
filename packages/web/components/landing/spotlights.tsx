import { Icon } from "@/components/ui/icon";
import { SCOPE_FRESHNESS_DAYS, SEARCH_FOCUS } from "@/lib/contracts";
import { MODE_LABELS, MODES } from "@/lib/modes";
import { FOCUS_LABELS, FRESHNESS_LABELS } from "@/lib/search-scope";
import { SPOTLIGHTS } from "./landing-data";

/** A citation opened on its source, as in the answer view. */
function CitedVisual() {
  return (
    <div className="ls-frame">
      <p className="ls-answer">
        Annex III obligations apply from 2 August 2026 <span className="ld-cite is-active">2</span>, a year after the rules for general-purpose models <span className="ld-cite">3</span>.
      </p>
      <div className="ls-source">
        <span className="ls-source-head">
          <span className="ld-source-n">2</span> eur-lex.europa.eu
        </span>
        <strong>Regulation (EU) 2024/1689 on artificial intelligence</strong>
        <span className="ls-quote">&ldquo;It shall apply from 2 August 2026.&rdquo;</span>
      </div>
    </div>
  );
}

/** The search filters panel from the composer. */
function FiltersVisual() {
  const chips = (labels: string[], on: string) => (
    <span className="ls-chips">
      {labels.map((label) => (
        <span key={label} className={label === on ? "ls-chip is-on" : "ls-chip"}>
          {label}
        </span>
      ))}
    </span>
  );
  return (
    <div className="ls-frame">
      <span className="ls-label">Sources</span>
      {chips(SEARCH_FOCUS.map((focus) => FOCUS_LABELS[focus]), FOCUS_LABELS.academic)}
      <span className="ls-label">Time</span>
      {chips(["Any time", ...SCOPE_FRESHNESS_DAYS.map((days) => FRESHNESS_LABELS[days])], FRESHNESS_LABELS[365])}
      <span className="ls-label">Only these sites</span>
      <span className="ls-input">arxiv.org, nature.com</span>
    </div>
  );
}

/** The mode switch and the details line under an answer. */
function ModesVisual() {
  return (
    <div className="ls-frame">
      <span className="ls-chips">
        {MODES.map((mode) => (
          <span key={mode} className={mode === MODES[1] ? "ls-chip is-on" : "ls-chip"}>
            {MODE_LABELS[mode]}
          </span>
        ))}
      </span>
      <div className="ls-steps">
        <span><Icon name="search" size={12} /> Planned 6 searches</span>
        <span><Icon name="book" size={12} /> Read 14 sources</span>
        <span><Icon name="check" size={12} /> Wrote a report with sections</span>
      </div>
      <div className="ls-meta">
        <span>Nemotron 3.5 Super</span>
        <span>6 searches</span>
        <span>$0.004</span>
        <span>38 s</span>
      </div>
    </div>
  );
}

const VISUALS = { cited: CitedVisual, filters: FiltersVisual, modes: ModesVisual };

export function Spotlights() {
  return (
    <div className="ls">
      {SPOTLIGHTS.map((item) => {
        const Visual = VISUALS[item.id];
        return (
          <div key={item.id} className="ls-item">
            <div className="ls-text">
              <h3>{item.title}</h3>
              <p>{item.body}</p>
            </div>
            <div className="ls-visual" aria-hidden="true">
              <Visual />
            </div>
          </div>
        );
      })}
    </div>
  );
}
