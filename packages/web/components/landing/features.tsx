import type { ReactNode } from "react";
import { Icon } from "@/components/ui/icon";
import { FILTER_CHIPS, LLM_NAMES, MODE_ROWS } from "./landing-data";

function Feature({ title, body, wide, children }: { title: string; body: string; wide?: boolean; children: ReactNode }) {
  return (
    <article className={`lf${wide ? " lf-wide" : ""}`}>
      <div className="lf-visual" aria-hidden="true">
        {children}
      </div>
      <h3>{title}</h3>
      <p>{body}</p>
    </article>
  );
}

/** What Beamling does, each with a small static preview of the interface. */
export function Features() {
  return (
    <div className="lf-grid">
      <Feature wide title="Every claim, traced" body="Numbers in the answer open the page they came from, in a panel beside it.">
        <div className="lf-cited">
          <p>
            Annex III obligations apply from 2 August 2026 <span className="lf-cite is-on">1</span>
            <span className="lf-cite">2</span>, general-purpose model duties since August 2025 <span className="lf-cite">3</span>.
          </p>
          <div className="lf-source">
            <span className="lf-source-n">1</span>
            <span>
              <strong>Implementation timeline</strong>
              <em>artificialintelligenceact.eu</em>
            </span>
          </div>
        </div>
      </Feature>
      <Feature title="Three depths" body="A quick check, a planned report or a long research loop.">
        <ul className="lf-modes">
          {MODE_ROWS.map((row, index) => (
            <li key={row.mode} className={index === 1 ? "is-on" : undefined}>
              <Icon name={row.icon} size={13} />
              <strong>{row.label}</strong>
            </li>
          ))}
        </ul>
      </Feature>
      <Feature title="Narrow the search" body="Academic papers, news, a time window or only the sites you trust.">
        <div className="lf-chips">
          {FILTER_CHIPS.map((chip, index) => (
            <span key={chip} className={index === 0 || index === 2 ? "is-on" : undefined}>
              {chip}
            </span>
          ))}
        </div>
      </Feature>
      <Feature title="Bring your material" body="Paste a link to have it read, or attach images and text files.">
        <div className="lf-files">
          <span>
            <Icon name="external" size={12} /> eur-lex.europa.eu/eli/reg/2024/1689
          </span>
          <span>
            <Icon name="file" size={12} /> notes.md
          </span>
          <span>
            <Icon name="image" size={12} /> chart.png
          </span>
        </div>
      </Feature>
      <Feature title="Your model, your call" body="Switch models at any time, or retry an answer with another one.">
        <div className="lf-chips is-plain">
          {LLM_NAMES.map((name) => (
            <span key={name}>{name}</span>
          ))}
          <span className="is-on">
            <Icon name="refresh" size={11} /> Retry with…
          </span>
        </div>
      </Feature>
      <Feature title="Nothing hidden" body="Model, searches, estimated cost and time under every answer.">
        <div className="lf-meta">
          <span>Quick</span>
          <i />
          <span>Brave</span>
          <i />
          <span>1 search</span>
          <i />
          <span>$0.002</span>
          <i />
          <span>2.4 s</span>
        </div>
      </Feature>
      <Feature title="Answers your way" body="Personal instructions set tone, language and format for every answer.">
        <div className="lf-note">Answer in Italian. Keep it short, tables when comparing.</div>
      </Feature>
      <Feature title="Keep what you find" body="Copy, download as Markdown with sources, or print a clean page.">
        <div className="lf-actions">
          <span>
            <Icon name="copy" size={13} />
          </span>
          <span className="is-on">
            <Icon name="download" size={13} /> Markdown
          </span>
          <span>
            <Icon name="printer" size={13} />
          </span>
        </div>
      </Feature>
    </div>
  );
}
