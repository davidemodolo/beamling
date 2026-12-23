"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * Sections wait dimmed, to show there is more below, and light up (`in`) as they rise past the middle.
 * The first one is lit from the start.
 */
export function Reveal({ className, children }: { className: string; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (el.matches(".head + .w > :first-child")) return el.classList.add("in");
    // 700px at most, so on a tall screen the second section still waits for a scroll.
    // The last sections cannot rise that far, so they light up when the page ends.
    const below = document.documentElement.scrollHeight - (el.getBoundingClientRect().top + window.scrollY);
    const margin = Math.max(0, Math.min(window.innerHeight - Math.min(window.innerHeight * 0.6, 700), below - 120));
    // The huge top margin counts sections jumped over, e.g. with the End key.
    const seen = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        el.classList.add("in");
        seen.disconnect();
      },
      { rootMargin: `99999px 0px -${Math.round(margin)}px 0px` },
    );
    seen.observe(el);
    return () => seen.disconnect();
  }, []);
  return (
    <section ref={ref} className={className}>
      {children}
    </section>
  );
}
