import { CREST, FLAT, grid, MINT, prepare, water, type View } from "./iso";

interface Sweep {
  W: number;
  H: number;
  /** Where the wave starts, on the canvas. */
  x: number;
  y: number;
  view: View;
  /** Pixels per millisecond. */
  speed: number;
  /** Width of the wave. */
  band: number;
  night?: boolean;
  /** Draws only blocks centred at least this far inside the canvas, so none is cut at its edge. */
  margin?: number;
  /** Called with the radius already crossed: what lies inside it is the new view. */
  uncover: (radius: number) => void;
  done: () => void;
}

/** One wave of blocks from a point to the farthest corner. Returns a function that ends it early. */
export function sweep(canvas: HTMLCanvasElement, { W, H, x: ox, y: oy, view, speed, band, night, margin, uncover, done }: Sweep): () => void {
  const { U } = view;
  const distance = (x: number, y: number) => Math.hypot(x - ox, (y - oy) * FLAT);
  const far = Math.max(distance(0, 0), distance(W, 0), distance(0, H), distance(W, H));
  const onCanvas = (x: number, y: number) =>
    margin === undefined ? x > -U && x < W + U && y > -U && y < H + U * 2 : x > margin && x < W - margin && y > margin && y < H - margin;
  const cells = grid(view, W + H + Math.abs(view.oy), onCanvas).map((c) => ({ ...c, d: distance(c.sx, c.sy) }));
  const crest = night ? MINT : CREST;
  let raf = 0;
  let start = 0;
  const stop = () => {
    cancelAnimationFrame(raf);
    done();
  };
  const frame = (now: number) => {
    start ||= now;
    const front = (now - start) * speed;
    uncover(Math.max(0, front - band * 0.48));
    const ctx = prepare(canvas, W, H);
    if (ctx)
      for (const c of cells) {
        const k = (front - c.d) / band;
        if (k <= 0 || k >= 1) continue;
        const size = Math.min(1, k / 0.16, (1 - k) / 0.2);
        const hump = Math.sin(k * Math.PI) ** 2;
        water(ctx, c, hump * 0.85 - 0.1, now / 1000, { ...view, night, size: size * (2 - size) * 1.02, depth: -0.7, top: hump > 0.8 ? crest : undefined });
      }
    if (front < far + band && canvas.isConnected) raf = requestAnimationFrame(frame);
    else stop();
  };
  frame(performance.now());
  return stop;
}

/** Clips an element to what the wave has crossed. The point is relative to the element. */
export const clipTo = (radius: number, x: number, y: number) => `ellipse(${radius}px ${radius / FLAT}px at ${x}px ${y}px)`;
