"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, type ComponentProps, type MouseEvent } from "react";
import { CREST, FLAT, grid, prepare, seaUnit, water } from "./iso";

/*
 * Page change on the site: one wave of the sea leaves the click, with the old page ahead of it and
 * the new one behind. The old page is a still copy taken at the click. No wave on Back or with reduced motion.
 */
const SPEED = 1.9;
const BAND = 520;
/** Give up on the copy if the navigation takes longer than this. */
const PATIENCE_MS = 8000;

let pending: { x: number; y: number; keep: boolean; origin: [number, number] | null; ghost: HTMLElement; timer: number } | null = null;
let running: (() => void) | null = null;

const site = () => ({ head: document.getElementById("site-top"), live: document.getElementById("site-live") });

/** The home's grid on screen, so the wave seems to lift its own blocks. */
function heroOrigin(): [number, number] | null {
  const field = document.querySelector<HTMLElement>("#site-live [data-sea-origin]");
  if (!field) return null;
  const [x, y] = field.dataset.seaOrigin!.split(",").map(Number);
  const r = field.getBoundingClientRect();
  return [r.left + x, r.top + y];
}

function drop() {
  if (!pending) return;
  window.clearTimeout(pending.timer);
  pending.ghost.remove();
  pending = null;
}

/** Copies what is on screen and remembers where the wave starts. */
function capture(x: number, y: number) {
  running?.();
  drop();
  const { head, live } = site();
  if (!head || !live) return;
  const keep = window.scrollY < 8;
  const ghost = document.createElement("div");
  ghost.className = "site site-ghost";
  ghost.inert = true;
  ghost.setAttribute("aria-hidden", "true");
  for (const el of keep ? [live] : [head, live]) {
    const r = el.getBoundingClientRect();
    const copy = el.cloneNode(true) as HTMLElement;
    const from = el.querySelectorAll("canvas");
    copy.querySelectorAll("canvas").forEach((canvas, i) => {
      if (from[i].width && from[i].clientWidth) canvas.getContext("2d")?.drawImage(from[i], 0, 0);
    });
    copy.style.cssText = `position:absolute;left:0;top:${r.top}px;width:${r.width}px`;
    for (const node of [copy, ...copy.querySelectorAll("[id]")]) node.removeAttribute("id");
    ghost.append(copy);
  }
  document.body.append(ghost);
  pending = { x, y, keep, origin: heroOrigin(), ghost, timer: window.setTimeout(drop, PATIENCE_MS) };
}

function play() {
  if (!pending) return;
  const { x: ox, y: oy, keep, origin, ghost, timer } = pending;
  window.clearTimeout(timer);
  pending = null;
  const { head, live } = site();
  const canvas = document.createElement("canvas");
  if (!head || !live) return ghost.remove();
  window.scrollTo({ top: 0, behavior: "instant" });
  const [W, H, U] = [window.innerWidth, window.innerHeight, seaUnit()];
  const root = document.documentElement;
  const moving = keep ? [live] : [head, live];
  canvas.className = "site-wave";
  document.body.append(canvas);
  ghost.classList.add("is-on");
  root.classList.add("site-waving");
  root.classList.toggle("site-keeps-top", keep);

  const distance = (x: number, y: number) => Math.hypot(x - ox, (y - oy) * FLAT);
  const far = Math.max(distance(0, 0), distance(W, 0), distance(0, H), distance(W, H));
  const [gx, gy] = origin ?? heroOrigin() ?? [W / 2, H * 0.62];
  const view = { U, ox: gx, oy: gy };
  const cells = grid(view, W + H + Math.abs(gy), (x, y) => x > -U && x < W + U && y > -U && y < H + U * 2).map((c) => ({ ...c, d: distance(c.sx, c.sy) }));
  const boxes = moving.map((el) => {
    const r = el.getBoundingClientRect();
    return { el, x: ox - r.left, y: oy - r.top };
  });
  let raf = 0;
  let start = 0;
  const stop = () => {
    cancelAnimationFrame(raf);
    canvas.remove();
    ghost.remove();
    for (const el of moving) el.style.clipPath = "";
    root.classList.remove("site-waving", "site-keeps-top");
    running = null;
  };
  running = stop;
  const frame = (now: number) => {
    start ||= now;
    const front = (now - start) * SPEED;
    const edge = Math.max(0, front - BAND * 0.48);
    for (const { el, x, y } of boxes) el.style.clipPath = `ellipse(${edge}px ${edge / FLAT}px at ${x}px ${y}px)`;
    const ctx = prepare(canvas, W, H);
    if (ctx)
      for (const c of cells) {
        const k = (front - c.d) / BAND;
        if (k <= 0 || k >= 1) continue;
        const size = Math.min(1, k / 0.16, (1 - k) / 0.2);
        const hump = Math.sin(k * Math.PI) ** 2;
        water(ctx, c, hump * 0.85 - 0.1, now / 1000, { ...view, size: size * (2 - size) * 1.02, depth: -0.7, top: hump > 0.8 ? CREST : undefined });
      }
    if (front < far + BAND) raf = requestAnimationFrame(frame);
    else stop();
  };
  frame(performance.now());
}

/** Starts the wave once the new page is in place. Rendered by every site page. */
export function WaveStage() {
  const pathname = usePathname();
  useLayoutEffect(() => {
    play();
  }, [pathname]);
  useEffect(() => {
    // Back and forward go straight to the page.
    const cancel = () => {
      running?.();
      drop();
    };
    window.addEventListener("popstate", cancel);
    return () => window.removeEventListener("popstate", cancel);
  }, []);
  return null;
}

/** A link between site pages: same as `Link`, with the wave. */
export function SiteLink({ href, onClick, ...props }: ComponentProps<typeof Link> & { href: string }) {
  const pathname = usePathname();
  const router = useRouter();
  const go = (e: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(e);
    if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (href === pathname) {
      e.preventDefault();
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    e.preventDefault();
    const r = e.currentTarget.getBoundingClientRect();
    capture(e.clientX || r.left + r.width / 2, e.clientY || r.top + r.height / 2);
    router.push(href);
  };
  return <Link href={href} onClick={go} aria-current={href === pathname ? "page" : undefined} {...props} />;
}
