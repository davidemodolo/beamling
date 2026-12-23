import { bars, blend, INK, MINT, onLeft, P, shade, slab, type Point } from "./iso";

// Pictures for the inner pages, as static SVG. Same language as the sea: blocks are pages.
const WHITE = "#ffffff";
const SIDE = "#8ce8ba";
const base = () => slab(-3.5, -3.5, -0.5, 7, 7, 0.5, 0.9, MINT);
const number = (n: number, x = 22, y = 46) => `<text x="${x}" y="${y}" font-size="40" font-weight="700" fill="${INK}">${n}</text>`;
const page = (x: number, y: number, h: number, n: number) => slab(x, y, 0, 2, 2, h, 0.3, WHITE, { side: SIDE, top: number(n) });
const curve = (a: Point, b: Point) =>
  `<path d="M${a.map((v) => v.toFixed(0))}Q${((a[0] + b[0]) / 2).toFixed(0)} ${(Math.min(a[1], b[1]) - 14).toFixed(0)} ${b.map((v) => v.toFixed(0))}" fill="none" stroke="${INK}" stroke-width="4" stroke-linecap="round" stroke-dasharray="1 10" class="dots"/>`;

/** Wraps the picture and numbers its blocks, so they can land one after the other. */
function wrap(body: string, viewBox = "-230 -150 460 330"): string {
  const total = body.split('<g class="slab').length - 1;
  let i = 0;
  const numbered = body.replace(/<g class="slab/g, () => `<g style="--i:${(i++ / total).toFixed(2)}" class="slab`);
  return `<svg viewBox="${viewBox}" aria-hidden="true">${numbered}</svg>`;
}

export const SEARCH_KINDS = ["Papers", "Discussions", "Sites you trust"] as const;
/** The kind of each page of the filter's picture; the last one is any other page, never picked. */
const FIELD = [0, 2, 1, 3, 1, 3, 1, 0, 2, 0, 2, 0, 3, 1, 3, 1, 3, 2, 0, 2, 0, 1, 3, 2, 1];
const GLYPHS = [
  (c: string) => `<g fill="${c}"><rect x="11" y="22" width="6" height="12"/><rect x="20" y="15" width="6" height="19"/><rect x="29" y="9" width="6" height="25"/></g>`,
  (c: string) => `<path d="M14 9H32Q37 9 37 14V23Q37 28 32 28H25L16 37V28H14Q9 28 9 23V14Q9 9 14 9Z" fill="${c}"/>`,
  (c: string) => `<path d="M23 7l5 10 11 1.6-8 7.8 1.9 11L23 32.2l-9.9 5.2 1.9-11-8-7.8L18 17z" fill="${c}"/>`,
  (c: string) => `<g fill="${c}"><rect x="9" y="11" width="27" height="4"/><rect x="9" y="19" width="27" height="4"/><rect x="9" y="27" width="18" height="4"/></g>`,
];

export const ART = {
  ask: () =>
    wrap(
      base() +
        slab(-3, -0.9, 0, 6, 1.8, 0.6, 0.8, WHITE, {
          side: SIDE,
          cls: "up",
          top: `<circle cx="34" cy="28" r="10" fill="none" stroke="${INK}" stroke-width="5"/><path d="M42 36L50 44" stroke="${INK}" stroke-width="5" stroke-linecap="round"/><rect x="66" y="26" width="92" height="8" rx="4" fill="${INK}"/>`,
        }),
    ),
  cite: () =>
    wrap(
      base() +
        slab(-2.7, -2.7, 0, 5.4, 5.4, 0.35, 0.5, WHITE, { side: SIDE, top: bars(18, 22, 140, 8, 17, "#bfe9d3") }) +
        slab(-0.4, -0.4, 1.7, 2.6, 2.6, 0.6, 0.5, MINT, { side: "#2fae74", top: number(2, 32, 58), cls: "up" }),
    ),
  search: () => {
    const up: Record<number, number> = { 6: 1, 11: 1.6, 13: 1.2 };
    return wrap(
      Array.from({ length: 16 }, (_, i) => {
        const h = up[i];
        return slab((i % 4) * 1.75 - 3.45, Math.floor(i / 4) * 1.75 - 3.45, 0, 1.6, 1.6, h ?? 0.35, 0.25, h ? WHITE : MINT, {
          side: h ? SIDE : "#3cc484",
          cls: h ? "up hop" : "",
          top: h ? bars(12, 14, 30, 3, 12, "#8fd6b1") : "",
        });
      }).join(""),
    );
  },
  flow: () => {
    const end = P(-0.6, -0.6, 0.5);
    return wrap(
      base() +
        page(-3.1, -3.1, 1.4, 1) +
        page(1, -3.1, 1, 2) +
        page(-3.1, 1, 1, 3) +
        slab(-0.7, -0.7, 0, 3.9, 3.9, 0.5, 0.5, INK, { side: "#0d4a2b", cls: "up", top: bars(22, 30, 88, 5, 17, MINT) }) +
        curve(P(-1.1, -1.1, 1.4), end) +
        curve(P(2, -1.1, 1), P(2, -0.7, 0.5)) +
        curve(P(-1.1, 2, 1), P(-0.7, 2, 0.5)),
    );
  },
  /** The ground cut open: each mode digs further down. */
  deep: () => {
    const [X, Y, w, d] = [-4.2, -1.6, 8.4, 3.4];
    let z = -7;
    let out = "";
    for (const [c, h] of [["#073319", 2.1], ["#0c4a28", 2], ["#13693c", 1.7], ["#1f9359", 1.2]] as const) {
      out += slab(X, Y, z, w, d, h, 0.25, c, { side: shade(c, 1.45) });
      z += h;
    }
    const labels = [["Quick", 26], ["Deep", 122], ["Deeper", 208]].map(([t, x]) => `<text x="${x}" y="66" font-size="21" font-weight="700" fill="${INK}">${t}</text>`);
    out += slab(X, Y, 0, w, d, 0.3, 0.25, MINT, { top: labels.join("") });
    const shaft = (x: number, levels: number) => {
      const depth = levels * 36 + 8;
      let o = `<rect x="${x}" y="-1" width="17" height="${depth}" rx="8" fill="${INK}"/><rect x="${x}" y="-1" width="17" height="12" fill="${INK}"/>`;
      for (let i = 0; i < levels; i++) {
        const left = i % 2;
        const y = i * 36 + 21;
        const text = left ? x - 29 : x + 33;
        o += `<rect x="${left ? x - 15 : x + 12}" y="${y + 6}" width="20" height="5" fill="${INK}"/><rect x="${left ? x - 34 : x + 28}" y="${y - 3}" width="23" height="24" rx="4" fill="#fff"/><g fill="#5fbf8e"><rect x="${text}" y="${y + 3}" width="13" height="3"/><rect x="${text}" y="${y + 9}" width="13" height="3"/></g>`;
      }
      return `${o}<circle class="drill" style="--d:${depth - 18}px;--t:${1.6 + levels * 0.55}s" cx="${x + 8.5}" cy="9" r="6" fill="${MINT}"/>`;
    };
    return wrap(out + onLeft(X, Y + d, 0, shaft(38, 1) + shaft(133, 3) + shaft(228, 6)), "-230 -120 460 500");
  },
  safe: () =>
    wrap(
      base() +
        slab(-1.9, -1.9, 0, 3.8, 3.8, 2.2, 0.6, INK, {
          side: "#0f5632",
          cls: "up",
          top: `<path d="M48 62V46a17 17 0 0 1 34 0V62" fill="none" stroke="${MINT}" stroke-width="8"/><rect x="38" y="60" width="54" height="42" rx="9" fill="${MINT}"/>`,
        }),
    ),
  expire: () =>
    wrap(
      base() +
        [1, 0.72, 0.42, 0.18]
          .map((opacity, i) => `<g opacity="${opacity}">${slab(-3.1 + i * 1.6, 1.6 - i * 1.6, 0, 1.5, 1.5, 2 - i * 0.55, 0.25, WHITE, { side: SIDE, top: bars(11, 13, 28, 3, 11, "#8fd6b1") })}</g>`)
          .join(""),
    ),
};

/** A dark field where pages rise and light up. `lit` says how much each kind is, from 0 to 1. */
export function filterArt(lit: readonly number[]): string {
  let out = slab(-3.75, -3.75, -0.5, 7.5, 7.5, 0.5, 0.8, INK, { side: "#0b3a22" });
  FIELD.forEach((kind, i) => {
    const x = (i % 5) * 1.42 - 3.5;
    const y = Math.floor(i / 5) * 1.42 - 3.5;
    const on = lit[kind] ?? 0;
    const h = 0.15 + 0.75 * on;
    out += slab(x, y, 0, 1.32, 1.32, h, 0.2, blend("#0c3521", WHITE, on), { side: blend("#0c3521", MINT, on), top: GLYPHS[kind](blend("#1d5a3a", INK, on)) });
    if (!on) return;
    const edge = [P(x + 0.1, y + 1.22, h), P(x + 1.22, y + 1.22, h), P(x + 1.22, y + 0.1, h)];
    const ray = [...edge, [edge[2][0], edge[2][1] - 74], [edge[0][0], edge[0][1] - 74]];
    out += `<path d="M${ray.map((p) => p.map((v) => v.toFixed(1)).join(" ")).join("L")}Z" fill="url(#ray)" opacity="${on.toFixed(2)}"/>`;
  });
  const defs = `<defs><linearGradient id="ray" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#8ff5c0" stop-opacity=".5"/><stop offset="1" stop-color="#8ff5c0" stop-opacity="0"/></linearGradient></defs>`;
  return `<svg viewBox="-230 -190 460 350" aria-hidden="true">${defs}${out}</svg>`;
}
