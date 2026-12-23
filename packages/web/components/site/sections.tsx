import type { ReactNode } from "react";
import { ART } from "./art";
import { Reveal } from "./reveal";

/** A picture and what it shows. Sides alternate down the page. */
export function Row({ art, title, children }: { art: keyof typeof ART; title: string; children: ReactNode }) {
  return (
    <Reveal className="row">
      <div className="art" dangerouslySetInnerHTML={{ __html: ART[art]() }} />
      <div>
        <h2>{title}</h2>
        {children}
      </div>
    </Reveal>
  );
}

export function Points({ title, items }: { title: string; items: readonly { title: string; body: string }[] }) {
  return (
    <Reveal className="small">
      <h2>{title}</h2>
      <ul>
        {items.map((item) => (
          <li key={item.title}>
            <b>{item.title}</b>
            {item.body}
          </li>
        ))}
      </ul>
    </Reveal>
  );
}
