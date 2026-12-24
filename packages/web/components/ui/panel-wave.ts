import { flushSync } from "react-dom";
import { clipTo, sweep } from "@/components/site/sweep";

let running: (() => void) | null = null;

/**
 * Changes what a `.wave-stage` shows, with the site's page-change wave starting at `from`. The old view
 * stays underneath as a still copy. The stage's first child is its scrolling content.
 */
export function changeWithWave(stage: Element | null | undefined, from: Element, change: () => void): void {
  running?.();
  const live = stage?.firstElementChild;
  if (!(live instanceof HTMLElement) || !stage || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    flushSync(change);
    return;
  }
  const ghost = live.cloneNode(true) as HTMLElement;
  ghost.inert = true;
  ghost.setAttribute("aria-hidden", "true");
  ghost.classList.add("wave-ghost");
  // A copied id or radio group would compete with the real one.
  for (const node of [ghost, ...ghost.querySelectorAll("[id], [name]")]) {
    node.removeAttribute("id");
    node.removeAttribute("name");
  }
  const canvas = document.createElement("canvas");
  canvas.className = "wave-canvas";
  const scrolled = live.scrollTop;
  const button = from.getBoundingClientRect();
  flushSync(change);
  live.scrollTop = 0;
  stage.append(ghost, canvas);
  ghost.scrollTop = scrolled;

  const box = stage.getBoundingClientRect();
  const [W, H] = [box.width, box.height];
  const x = button.left + button.width / 2 - box.left;
  const y = button.top + button.height / 2 - box.top;
  running = sweep(canvas, {
    W,
    H,
    x,
    y,
    view: { U: 26, ox: W / 2, oy: H / 2 },
    speed: 2.4,
    band: 300,
    night: true,
    uncover: (radius) => {
      live.style.clipPath = clipTo(radius, x, y);
    },
    done: () => {
      live.style.clipPath = "";
      ghost.remove();
      canvas.remove();
      running = null;
    },
  });
}
