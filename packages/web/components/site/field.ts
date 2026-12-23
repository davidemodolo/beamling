import { blend, bob, CREST, cube, DEEP, FLAT, grid, INK, MINT, onFace, PAGE_KINDS, pageGlyph, prepare, seaUnit, tone, WATER, water, type Cell } from "./iso";

/** The home's sea: pages rise with a number when they help the answer, and the bulb jumps to each one. */
const EDGE = 58; // Dark strip under the last row, where the footer starts.
const HOP_MS = 620;

interface Block extends Cell {
  sx: number;
  sy: number;
  h: number;
  v: number;
  /** 1 right after the bulb landed on it, then fades. */
  lit: number;
}
type Spot = [number, number];

interface Card {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** The dotted line from a source's top to the nearest edge of the answer. */
export function linkTo(a: number, y: number, card: Card, U: number): { from: Spot; bend: Spot; to: Spot } {
  const side = a < card.left ? card.left : card.right;
  if ((a < card.left || a > card.right) && Math.abs(a - side) > U * 1.4) {
    const from = a + (a < side ? 1 : -1) * U * 0.95;
    const end = Math.max(card.top + 28, Math.min(y + 24, card.bottom - 28));
    return { from: [from, y], bend: [(from + side) / 2, Math.min(y, end) - 26], to: [side, end] };
  }
  const end = Math.max(card.left + 50, Math.min(a, card.right - 50));
  return { from: [a, y - U * 0.6], bend: [(a + end) / 2, (y - U * 0.6 + card.bottom) / 2], to: [end, card.bottom] };
}

export interface FieldElements {
  hero: HTMLElement;
  canvas: HTMLCanvasElement;
  answer: HTMLElement;
  bulb: HTMLElement;
  labels: HTMLElement;
  tip: HTMLElement;
}

export function createField(el: FieldElements, on: { squash: (amount: number) => void; hover: (source: number) => void }) {
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let [W, H, U, OX, OY, small] = [0, 0, 50, 0, 0, false] as [number, number, number, number, number, boolean];
  let blocks: Block[] = [];
  /** For each example: its three sources and the bulb's own place. */
  let places: Block[][] = [];
  let [demo, picked, linked, hot, raf] = [0, 0, false, 0, 0] as [number, number, boolean, number, number];
  let visible = true;
  let mouse = { x: -1e4, y: -1e4 };
  let hovered: Block | null = null;
  let hop: { from: Block; to: Block; at: number; landed: boolean } | null = null;
  let landedAt = -1e4;
  let squashed = 0;
  let ripples: { x: number; y: number; t: number }[] = [];

  const top = (b: Block, z = b.h): Spot => [b.sx, b.sy - z * U];
  const near = (x: number, y: number, ok: (b: Block) => boolean = () => true) => {
    let best: Block | null = null;
    let distance = Infinity;
    for (const b of blocks) {
      const d = Math.hypot(b.sx - x, b.sy - y);
      if (d < distance && ok(b)) [best, distance] = [b, d];
    }
    return best;
  };
  const sources = () => (places[demo] ?? []).slice(0, picked);

  function layout() {
    const box = el.canvas.getBoundingClientRect();
    if (!box.width) return;
    const answer = el.answer.getBoundingClientRect();
    const head = el.hero.getBoundingClientRect();
    const start = answer.top - head.top;
    const foot = start + el.answer.offsetHeight;
    small = window.innerWidth < 1140;
    el.hero.style.height = `${Math.max(window.innerHeight - head.top - window.scrollY, foot + (small ? 350 : 205) + EDGE)}px`;
    [W, H, U] = [el.canvas.clientWidth, el.canvas.clientHeight, seaUnit()];
    [OX, OY] = [W / 2, H * 0.62];
    el.canvas.dataset.seaOrigin = `${OX},${OY}`;
    blocks = grid({ U, ox: OX, oy: OY }, W + H, (x, y) => Math.abs(x - OX) < W / 2 + U && y > H * 0.3 && y < H - EDGE - U * 0.3).map((c) => ({ ...c, h: 0, v: 0, lit: 0 }));
    const spots: Spot[][] = small
      ? [
          [[0.18, foot + 118], [0.78, foot + 118], [0.76, foot + 262], [0.3, foot + 268]],
          [[0.75, foot + 136], [0.25, foot + 136], [0.24, foot + 270], [0.72, foot + 306]],
          [[0.24, foot + 118], [0.8, foot + 154], [0.7, foot + 284], [0.25, foot + 292]],
        ]
      : [
          [[0.12, start + 130], [0.88, start + 90], [0.7, foot + 122], [0.42, foot + 156]],
          [[0.87, start + 180], [0.14, start + 60], [0.3, foot + 122], [0.57, foot + 162]],
          [[0.17, start + 200], [0.93, start + 60], [0.61, foot + 122], [0.33, foot + 156]],
        ];
    const used = new Set<Block>();
    const left = answer.left - box.left;
    places = spots.map((list) =>
      list.flatMap(([x, y]) => {
        // Beside the answer, never under it.
        const beside = !small && y < foot + 40;
        const px = !beside ? W * x : x < 0.5 ? Math.min(W * x, left - U * 1.9) : Math.max(W * x, left + answer.width + U * 1.9);
        const block = near(px, y, (b) => !used.has(b));
        if (block) used.add(block);
        return block ?? [];
      }),
    );
    hop = null;
    hovered = null;
    run();
  }

  const bulbAt = () => hop?.to ?? places[demo]?.[3];
  function jump(to: Block | undefined | null) {
    const from = bulbAt();
    if (!to || !from || to === from) return;
    hop = { from, to, at: performance.now(), landed: false };
  }

  function drawSource(ctx: CanvasRenderingContext2D, b: Block, n: number, depth?: number) {
    const active = hot === n;
    const view = { U, ox: OX, oy: OY };
    cube(ctx, b, b.h, { ...view, strong: true, body: DEEP, top: active ? INK : "#ffffff", depth });
    onFace(ctx, b, b.h, view, () => {
      ctx.fillStyle = active ? "#ffffff" : INK;
      ctx.font = `700 36px ${getComputedStyle(el.hero).fontFamily}`;
      ctx.textAlign = "center";
      ctx.fillText(String(n), 25, 37.5);
    });
  }

  function frame(now: number) {
    const ctx = prepare(el.canvas, W, H);
    const home = bulbAt();
    if (!ctx || !home) return;
    const t = calm ? 0 : now / 1000;
    const view = { U, ox: OX, oy: OY };
    ctx.fillStyle = INK;
    ctx.fillRect(0, H - EDGE - U * 0.9, W, H);
    ripples = ripples.filter((r) => now - r.t < 1500);

    // One arc per jump; the landing presses the page and lights it.
    const k = hop && !calm ? Math.min(1, (now - hop.at) / HOP_MS) : 1;
    const moving = k < 1;
    if (hop && !moving && !hop.landed) {
      hop.landed = true;
      landedAt = now;
      if (!calm) [hop.to.v, hop.to.lit] = [hop.to.v - 0.16, 1];
    }
    const since = now - landedAt;
    const squash = calm ? 0 : moving ? (k < 0.12 ? 0.14 * (1 - k / 0.12) : k > 0.2 && k < 0.6 ? -0.07 : 0) : since < 420 ? 0.2 * Math.exp(-since / 110) * Math.cos(since / 48) : 0;
    if (squash !== squashed) on.squash((squashed = squash));
    const [ax, ay] = top(hop?.from ?? home);
    const [bx, by] = top(home);
    const e = k * k * (3 - 2 * k);
    const [lx, ly] = [ax + (bx - ax) * e, ay + (by - ay) * e];
    const bw = el.bulb.offsetWidth;

    const raised = sources();
    for (const b of blocks) {
      const n = raised.indexOf(b) + 1;
      const d = Math.hypot(b.sx - mouse.x, (b.sy - mouse.y) * FLAT);
      let ring = 0;
      for (const r of ripples) {
        const gap = Math.hypot(b.sx - r.x, (b.sy - r.y) * FLAT) - (now - r.t) * 0.75;
        ring = Math.max(ring, Math.exp(-(gap * gap) / 3600) * (1 - (now - r.t) / 1500));
      }
      let want = (calm ? 0 : bob(b, t)) + ring * 0.8;
      if (n) want = hot === n ? 2.1 : 1.6;
      else if (b === home && !moving) want = 0.4;
      else if (b === hovered) want += 0.75;
      else if (d < 130) want += 0.22 * (1 - d / 130);
      if (calm) b.h = want;
      else {
        b.v = (b.v + (want - b.h) * 0.1) * 0.74;
        b.h += b.v;
      }
      b.lit = Math.max(0, b.lit - 0.022);
      if (n) drawSource(ctx, b, n);
      else if (b === hovered) {
        cube(ctx, b, b.h, { ...view, body: blend(tone(b, t), MINT, 0.5), top: "#ffffff" });
        onFace(ctx, b, b.h, view, () => pageGlyph(ctx, b.r % 5, INK));
      } else {
        const base = ring > 0.25 ? CREST : tone(b, t);
        // No white pages right behind the white glass, or its edge gets lost.
        const behind = WATER.indexOf(base) > 2 && Math.hypot(b.sx - lx, (b.sy - ly + bw * 0.44) * 1.3) < bw * 1.2;
        water(ctx, b, b.h, t, { ...view, top: b.lit > 0 ? blend(tone(b, t), "#ffffff", b.lit) : behind ? WATER[2] : base });
      }
    }
    const fade = ctx.createLinearGradient(0, H * 0.3, 0, H * 0.44);
    fade.addColorStop(0, MINT);
    fade.addColorStop(1, `${MINT}00`);
    ctx.fillStyle = fade;
    ctx.fillRect(0, 0, W, H * 0.44);
    // Sources near the top stand above the fade: draw them again, from the ground up.
    raised.forEach((b, i) => {
      if (top(b)[1] - U <= H * 0.46) drawSource(ctx, b, i + 1, Math.min(0.06, b.h));
    });

    const box = el.canvas.getBoundingClientRect();
    const answer = el.answer.getBoundingClientRect();
    const card = { left: answer.left - box.left, right: answer.right - box.left, top: answer.top - box.top, bottom: answer.bottom - box.top };
    if (linked) raised.forEach((b, i) => drawLink(ctx, b, hot === i + 1, t, card));
    placeLabels(raised, card);
    if (hovered && !raised.includes(hovered)) {
      const [a, y] = top(hovered);
      el.tip.style.transform = `translate(${a - el.tip.offsetWidth / 2}px,${y - U * 1.25}px)`;
    }
    const high = moving ? Math.sin(k * Math.PI) * (40 + Math.min(60, Math.hypot(bx - ax, by - ay) * 0.12)) : 0;
    el.bulb.style.transform = `translate(${lx - bw / 2}px,${ly - bw * 1.057 - high}px)`;
  }

  /** What a page says travels to the answer. */
  function drawLink(ctx: CanvasRenderingContext2D, b: Block, active: boolean, t: number, card: Card) {
    const [a, y] = top(b);
    if (small && y - card.bottom > 110) return;
    const { from, bend, to } = linkTo(a, y, card, U);
    ctx.beginPath();
    ctx.moveTo(...from);
    ctx.quadraticCurveTo(...bend, ...to);
    ctx.strokeStyle = INK;
    ctx.lineCap = "round";
    ctx.lineWidth = active ? 7 : 5;
    ctx.setLineDash([0.1, 13]);
    ctx.lineDashOffset = -t * 34;
    ctx.stroke();
    ctx.setLineDash([]);
  }

  /** Keeps each source's name on screen and clear of the answer. */
  function placeLabels(raised: Block[], { left, right, bottom }: Card) {
    raised.forEach((b, i) => {
      const label = el.labels.children[i] as HTMLElement | undefined;
      if (!label) return;
      // Low enough on wide screens for the bulb to land beside its source without covering it.
      const y = b.sy + U * (small ? 0.62 : 0.85);
      const [min, max] = y > bottom ? [10, W - 10] : b.sx < left ? [10, left - 8] : [right + 8, W - 10];
      label.style.maxWidth = `${max - min}px`;
      const width = label.offsetWidth;
      const x = Math.max(min, Math.min(b.sx - width / 2, max - width));
      label.style.transform = `translate(${Math.max(10, Math.min(x, W - width - 10))}px,${y}px)`;
    });
  }

  const loop = (now: number) => {
    raf = requestAnimationFrame(loop);
    frame(now);
  };
  function run() {
    cancelAnimationFrame(raf);
    if (visible && W) raf = requestAnimationFrame(loop);
  }

  const move = (e: PointerEvent) => {
    const r = el.canvas.getBoundingClientRect();
    if (e.target !== el.canvas) return leave();
    mouse = { x: e.clientX - r.left, y: e.clientY - r.top };
    hovered = mouse.y > H * 0.42 ? near(mouse.x, mouse.y + 8) : null;
    if (hovered === bulbAt()) hovered = null;
    const n = hovered ? sources().indexOf(hovered) + 1 : 0;
    on.hover(n);
    el.tip.style.opacity = hovered && !n ? "1" : "0";
    if (hovered) el.tip.textContent = PAGE_KINDS[hovered.r % 5];
  };
  const leave = () => {
    mouse = { x: -1e4, y: -1e4 };
    if (hovered) on.hover(0);
    hovered = null;
    el.tip.style.opacity = "0";
  };

  let resizing = 0;
  const resize = () => {
    window.clearTimeout(resizing);
    resizing = window.setTimeout(layout, 80);
  };
  const seen = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    run();
  });
  seen.observe(el.hero);
  window.addEventListener("resize", resize);
  el.hero.addEventListener("pointermove", move, { passive: true });
  el.hero.addEventListener("pointerleave", leave);
  layout();
  void document.fonts.ready.then(resize);

  return {
    /** Starts an example: its sources go down and the bulb goes to its place. */
    start(index: number) {
      const from = bulbAt();
      [demo, picked, linked, hot] = [index, 0, false, 0];
      const to = places[index]?.[3];
      hop = from && to && from !== to ? { from, to, at: performance.now(), landed: false } : null;
    },
    /** A search spreads from the bulb. */
    ripple() {
      const b = bulbAt();
      if (b && !calm) ripples.push({ x: b.sx, y: b.sy, t: performance.now() });
    },
    /** Raises source `n` and jumps next to it. */
    pick(n: number) {
      picked = n;
      const b = places[demo]?.[n - 1];
      if (!b) return;
      const dx = b.sx > W / 2 ? 0 : 2;
      jump(blocks.find((o) => o.x === b.x + dx && o.y === b.y + 2 - dx) ?? places[demo][3]);
    },
    /** Back to its place, with every source tied to the answer. */
    settle() {
      linked = true;
      jump(places[demo]?.[3]);
    },
    clear() {
      [picked, linked, hot] = [0, false, 0];
    },
    highlight(n: number) {
      hot = n;
    },
    destroy() {
      cancelAnimationFrame(raf);
      window.clearTimeout(resizing);
      seen.disconnect();
      window.removeEventListener("resize", resize);
      el.hero.removeEventListener("pointermove", move);
      el.hero.removeEventListener("pointerleave", leave);
    },
  };
}
