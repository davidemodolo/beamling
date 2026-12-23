"use client";

import { useEffect, useRef } from "react";
import { APP_GROUND, bob, FLAT, grid, MINT, prepare, seaUnit, water } from "./iso";

const FRAME_MS = 1000 / 30;

/**
 * A decorative strip of the block sea, still with reduced motion. It fades into `sky` at the top (a night
 * sea on the app's ground); with `ground` its last row ends on that colour, otherwise it runs off the edge.
 */
export function Sea({ sky = MINT, ground, className }: { sky?: string; ground?: string; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const box = canvas?.parentElement;
    if (!canvas || !box) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
    let cells: (ReturnType<typeof grid>[number] & { h: number })[] = [];
    let [W, H, U, raf, last, visible] = [0, 0, 50, 0, 0, true];
    let mouse = { x: -1e4, y: -1e4 };

    const draw = (now: number) => {
      const t = calm.matches ? 0 : now / 1000;
      const ctx = prepare(canvas, W, H);
      if (!ctx) return;
      if (ground) {
        ctx.fillStyle = ground;
        ctx.fillRect(0, H - U * 1.75, W, H);
      }
      for (const c of cells) {
        const d = Math.hypot(c.sx - mouse.x, (c.sy - mouse.y) * FLAT);
        c.h += (bob(c, t) + (d < 150 ? 0.45 * (1 - d / 150) : 0) - c.h) * (calm.matches ? 1 : 0.24);
        water(ctx, c, c.h, t, { U, ox: W / 2, oy: H / 2, night: sky === APP_GROUND });
      }
      const fade = ctx.createLinearGradient(0, 0, 0, H * 0.55);
      fade.addColorStop(0, sky);
      fade.addColorStop(1, `${sky}00`);
      ctx.fillStyle = fade;
      ctx.fillRect(0, 0, W, H * 0.55);
    };
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (now - last < FRAME_MS - 2) return;
      last = now;
      draw(now);
    };
    const run = () => {
      cancelAnimationFrame(raf);
      if (visible && W && !calm.matches) raf = requestAnimationFrame(loop);
      else if (W) draw(performance.now());
    };
    const size = () => {
      W = canvas.clientWidth;
      H = canvas.clientHeight;
      U = seaUnit();
      const floor = ground ? H - U * 1.15 : H + U;
      cells = grid({ U, ox: W / 2, oy: H / 2 }, W + H, (x, y) => x > -U && x < W + U && y > -U && y < floor).map((c) => ({ ...c, h: 0 }));
      run();
    };
    const move = (e: PointerEvent) => {
      if (calm.matches) return;
      const r = canvas.getBoundingClientRect();
      mouse = { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const leave = () => (mouse = { x: -1e4, y: -1e4 });

    const resized = new ResizeObserver(size);
    const seen = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      run();
    });
    resized.observe(canvas);
    seen.observe(canvas);
    calm.addEventListener("change", run);
    box.addEventListener("pointermove", move, { passive: true });
    box.addEventListener("pointerleave", leave);
    return () => {
      cancelAnimationFrame(raf);
      resized.disconnect();
      seen.disconnect();
      calm.removeEventListener("change", run);
      box.removeEventListener("pointermove", move);
      box.removeEventListener("pointerleave", leave);
    };
  }, [sky, ground]);

  return <canvas ref={ref} className={`sea ${className ?? ""}`} aria-hidden="true" />;
}
