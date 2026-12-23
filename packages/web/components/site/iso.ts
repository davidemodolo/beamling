/** Isometric drawing: the sea of blocks (canvas) and the pictures of the inner pages (SVG). */
const C = 0.866;
const S = 0.5;
export type Point = [number, number];

const hex = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
const channel = (color: string, i: number) => parseInt(color.slice(1 + i * 2, 3 + i * 2), 16);
export const shade = (color: string, f: number) => `#${[0, 1, 2].map((i) => hex(channel(color, i) * f)).join("")}`;
export const blend = (a: string, b: string, k: number) => `#${[0, 1, 2].map((i) => hex(channel(a, i) * (1 - k) + channel(b, i) * k)).join("")}`;

/** x goes right-down, y goes left-down, z goes up; U is the size of a unit in pixels. */
export const P = (x: number, y: number, z = 0, U = 34): Point => [(x - y) * C * U, (x + y) * S * U - z * U];

// ---------- the sea ----------

/** The app's background (--bg), which the sea fades into. */
export const APP_GROUND = "#06180f";
export const INK = "#04210f";
export const MINT = "#5ee6a0";
export const DEEP = "#17804f";
export const CREST = "#c9fadf";
export const WATER = ["#3ccb86", "#5ee6a0", "#8ff2bf", "#c6f9dd", "#ffffff"];
/** The same currents in the dark app. */
const NIGHT = ["#0b3b23", "#0f4a2d", "#145c39", "#1b7348", "#279460"];
/** Distances on screen are flattened by the projection. */
export const FLAT = 1.7;

export interface Cell {
  x: number;
  y: number;
  /** Fixed pseudo-random number: decides the page glyph and a little of the tone. */
  r: number;
}
export interface View {
  U: number;
  ox: number;
  oy: number;
}
interface CubeStyle extends View {
  top: string;
  body: string;
  /** 0..1 */
  size?: number;
  /** Where the sides start. */
  depth?: number;
  /** A source: stronger sides. */
  strong?: boolean;
}

export const seaUnit = () => (window.innerWidth < 1140 ? 36 : 50);

/** Slow currents: patches of lighter and deeper green drift across the field. */
const swell = (c: Cell, t: number) =>
  0.5 * Math.sin(c.x * 0.42 + c.y * 0.12 - t * 0.55) + 0.32 * Math.sin(c.y * 0.5 - c.x * 0.16 + t * 0.4) + 0.18 * Math.sin((c.x + c.y) * 0.33 + t * 0.3);
export const tone = (c: Cell, t: number) => WATER[Math.min(4, Math.max(0, Math.round(1.7 + swell(c, t) * 2.3 + ((c.r % 7) - 3) * 0.16)))];
export const bob = (c: Cell, t: number) => 0.05 * Math.sin(t * 0.9 + c.x * 0.6 - c.y * 0.45) + 0.05;

/** The cells whose centre `keep` accepts, back to front. */
export function grid({ U, ox, oy }: View, reach: number, keep: (sx: number, sy: number) => boolean): (Cell & { sx: number; sy: number })[] {
  const cells = [];
  const N = Math.ceil(reach / U) + 3;
  for (let s = -2 * N; s <= 2 * N; s++)
    for (let x = -N; x <= N; x++) {
      const y = s - x;
      const [a, b] = P(x + 0.5, y + 0.5, 0, U);
      const sx = a + ox;
      const sy = b + oy;
      if (keep(sx, sy)) cells.push({ x, y, sx, sy, r: Math.abs((x * 73 + y * 151 + x * y * 31) % 97) });
    }
  return cells;
}

export function cube(ctx: CanvasRenderingContext2D, c: Cell, h: number, o: CubeStyle) {
  const { U, ox, oy } = o;
  const m = 0.5 - 0.465 * (o.size ?? 1);
  const z = o.depth ?? -0.6;
  const [x0, x1, y0, y1] = [c.x + m, c.x + 1 - m, c.y + m, c.y + 1 - m];
  const quad = (points: Point[], fill: string) => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    points.forEach(([a, b], i) => (i ? ctx.lineTo(a + ox, b + oy) : ctx.moveTo(a + ox, b + oy)));
    ctx.closePath();
    ctx.fill();
  };
  quad([P(x0, y1, z, U), P(x1, y1, z, U), P(x1, y1, h, U), P(x0, y1, h, U)], shade(o.body, o.strong ? 1 : 0.8));
  quad([P(x1, y0, z, U), P(x1, y1, z, U), P(x1, y1, h, U), P(x1, y0, h, U)], shade(o.body, o.strong ? 0.72 : 0.6));
  quad([P(x0, y0, h, U), P(x1, y0, h, U), P(x1, y1, h, U), P(x0, y1, h, U)], o.top);
}

/** Draws on a block's top face, in a square 50 units wide. */
export function onFace(ctx: CanvasRenderingContext2D, c: Cell, h: number, { U, ox, oy }: View, draw: () => void) {
  const [a, b] = P(c.x, c.y, h, U);
  ctx.save();
  ctx.translate(a + ox, b + oy);
  ctx.transform(C, S, -C, S, 0, 0);
  ctx.scale(U / 50, U / 50);
  draw();
  ctx.restore();
}

/** What kind of page a block is. The index matches PAGE_KINDS. */
export const PAGE_KINDS = ["An article", "A research paper", "A video", "A discussion", "A news story"];
export function pageGlyph(ctx: CanvasRenderingContext2D, kind: number, ink: string) {
  ctx.fillStyle = ink;
  if (kind === 2) {
    ctx.beginPath();
    ctx.moveTo(18, 14);
    ctx.lineTo(37, 25);
    ctx.lineTo(18, 36);
    ctx.fill();
  } else if (kind === 3) {
    ctx.beginPath();
    ctx.roundRect(12, 13, 27, 18, 6);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(17, 29);
    ctx.lineTo(17, 39);
    ctx.lineTo(27, 30);
    ctx.fill();
  } else if (kind === 1) {
    for (const [x, y, h] of [[13, 27, 10], [22, 20, 17], [31, 13, 24]]) ctx.fillRect(x, y, 6, h);
  } else {
    const news = kind === 4;
    if (news) ctx.fillRect(12, 12, 12, 12);
    const x = news ? 28 : 12;
    const w = news ? 11 : 27;
    for (const [a, b, c] of [[x, 13, w], [x, 20, w], [12, 28, 27], [12, 35, 17]]) ctx.fillRect(a, b, c, 4);
  }
}

/** A plain block of the sea. */
export function water(ctx: CanvasRenderingContext2D, c: Cell, h: number, t: number, o: View & { size?: number; depth?: number; top?: string; night?: boolean }) {
  const day = tone(c, t);
  const top = o.top ?? (o.night ? NIGHT[WATER.indexOf(day)] : day);
  cube(ctx, c, h, { ...o, top, body: o.night ? top : blend(day, MINT, 0.5) });
  if (c.r % 3 === 0 && (o.size ?? 1) > 0.8) onFace(ctx, c, h, o, () => pageGlyph(ctx, c.r % 5, o.night ? blend(top, MINT, 0.3) : blend(top, DEEP, 0.32)));
}

/** Sizes the canvas for the screen's density (at most 2x) and clears it. */
export function prepare(canvas: HTMLCanvasElement, W: number, H: number): CanvasRenderingContext2D | null {
  const ctx = canvas.getContext("2d");
  const D = Math.min(2, window.devicePixelRatio);
  if (canvas.width !== Math.round(W * D) || canvas.height !== Math.round(H * D)) {
    canvas.width = Math.round(W * D);
    canvas.height = Math.round(H * D);
  }
  ctx?.setTransform(D, 0, 0, D, 0, 0);
  ctx?.clearRect(0, 0, W, H);
  return ctx;
}

// ---------- pictures ----------

function outline(x: number, y: number, w: number, d: number, r: number): Point[] {
  const out: Point[] = [];
  for (const [cx, cy, a] of [[x + w - r, y + r, -90], [x + w - r, y + d - r, 0], [x + r, y + d - r, 90], [x + r, y + r, 180]])
    for (let i = 0; i <= 7; i++) {
      const t = ((a + (90 * i) / 7) * Math.PI) / 180;
      out.push([cx + r * Math.cos(t), cy + r * Math.sin(t)]);
    }
  return out;
}

const poly = (points: Point[]) => `M${points.map((p) => p.map((n) => n.toFixed(1)).join(" ")).join("L")}Z`;

/** A rounded block as SVG. `top` is drawn flat on its upper face. */
export function slab(x: number, y: number, z: number, w: number, d: number, h: number, r: number, color: string, o: { side?: string; cls?: string; top?: string } = {}): string {
  const points = outline(x, y, w, d, r);
  let sides = "";
  points.forEach((a, i) => {
    const b = points[(i + 1) % points.length];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l < 1e-6) return;
    const nx = (b[1] - a[1]) / l;
    const ny = -(b[0] - a[0]) / l;
    if (nx + ny <= 0) return;
    const f = 0.42 * Math.max(0, nx) ** 2 + 0.68 * Math.max(0, ny) ** 2 + 0.55 * (Math.min(0, nx) ** 2 + Math.min(0, ny) ** 2);
    const c = shade(o.side ?? color, f);
    sides += `<path d="${poly([P(...a, z), P(...b, z), P(...b, z + h), P(...a, z + h)])}" fill="${c}" stroke="${c}" stroke-width=".7"/>`;
  });
  return `<g class="slab ${o.cls ?? ""}">${sides}<path d="${poly(points.map((p) => P(...p, z + h)))}" fill="${color}"/>${o.top ? onTop(x, y, z + h, o.top) : ""}</g>`;
}
const onTop = (x: number, y: number, z: number, inner: string) => {
  const [a, b] = P(x, y, z);
  return `<g transform="matrix(${C} ${S} ${-C} ${S} ${a} ${b})">${inner}</g>`;
};
/** Flat SVG on the face looking left and down. */
export const onLeft = (x: number, y: number, z: number, inner: string) => {
  const [a, b] = P(x, y, z);
  return `<g transform="matrix(${C} ${S} 0 1 ${a} ${b})">${inner}</g>`;
};
/** Lines of text, as bars. */
export const bars = (x: number, y: number, w: number, n: number, gap: number, color: string) =>
  Array.from({ length: n }, (_, i) => `<rect x="${x}" y="${y + i * gap}" width="${w * [1, 0.86, 0.94, 0.6][i % 4]}" height="5" rx="2.5" fill="${color}"/>`).join("");
