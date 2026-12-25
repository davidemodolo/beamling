"use client";

import { useState, type ReactNode } from "react";

/** Opens and closes its content with a short slide and fade. The old content stays until it has closed. */
export function Reveal({ children }: { children: ReactNode }) {
  const open = Boolean(children);
  const [shown, setShown] = useState<ReactNode>(children);
  if (open && shown !== children) setShown(children);
  if (!open && !shown) return null;
  return (
    <div
      className="reveal"
      data-closing={open ? undefined : true}
      inert={!open}
      onAnimationEnd={(event) => {
        if (!open && event.target === event.currentTarget) setShown(null);
      }}
    >
      <div>{open ? children : shown}</div>
    </div>
  );
}
