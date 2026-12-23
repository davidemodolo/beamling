import { clamp, type Pose } from "./pose.js";

/**
 * An upside-down bulb: it stands on its round glass and wears its screw as a cap.
 * The glass has the three flat tones of the site's blocks (top, left, right).
 */
const VIEWBOX = "20 8 160 184";
const GLASS = "M100 184C58 184 36 154 36 119 36 91 56 78 71 60H129C144 78 164 91 164 119 164 154 142 184 100 184Z";
const CAP =
  `<g transform="rotate(7 100 56)"><path d="M74 32V58C74 76 126 76 126 58V32Z" fill="#17804f"/><path d="M100 32V71.5C116 71 126 66 126 58V32Z" fill="#0f5632"/>` +
  `<path d="M74 44C74 61 126 61 126 44M74 56C74 73 126 73 126 56" fill="none" stroke="#6aa68a" stroke-width="4.5"/><ellipse cx="100" cy="32" rx="26" ry="11" fill="#2a9a62"/>` +
  `<path d="M90 24V31C90 36 110 36 110 31V24Z" fill="#0f5632"/><ellipse cx="100" cy="24" rx="10" ry="4.5" fill="#6aa68a"/></g>`;
const COIL =
  "M" +
  Array.from({ length: 121 }, (_, i) => {
    const t = i / 120;
    const a = t * Math.PI * 6;
    return `${(57 + 86 * t + 15 * Math.sin(a)).toFixed(1)} ${(86 + 22 * Math.cos(a)).toFixed(1)}`;
  }).join("L");

type Rgb = readonly [number, number, number];
const LIT: readonly Rgb[] = [[255, 255, 255], [226, 252, 238], [150, 224, 187]];
const DARK: readonly Rgb[] = [[30, 52, 42], [18, 36, 28], [10, 24, 17]];
const GLOW: Rgb = [214, 255, 233];
const INK = "#07150e";
const MINT = "#5ee6a0";
const mix = (a: Rgb, b: Rgb, k: number) => `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * k)).join(",")})`;

function pill(x: number, y: number, w: number, h: number): string {
  const r = Math.min(w, h);
  const n = (v: number) => v.toFixed(2);
  const arc = (px: number, py: number) => `A${n(r)} ${n(r)} 0 0 1 ${n(px)} ${n(py)}`;
  return `M${n(x - w + r)} ${n(y - h)}H${n(x + w - r)}${arc(x + w, y - h + r)}V${n(y + h - r)}${arc(x + w - r, y + h)}H${n(x - w + r)}${arc(x - w, y + h - r)}V${n(y - h + r)}${arc(x - w + r, y - h)}Z`;
}

export interface Drawing {
  /** Glass tones: top, left, right. */
  glass: [string, string, string];
  coil: string;
  body: string;
  eyes: [string, string];
  ink: string;
  /** Smiles and crosses are strokes, open eyes are filled. */
  line: boolean;
}

export interface Extras {
  /** -1..1: flattens the bulb on landing, stretches it in the air. */
  squash?: number;
  breath?: number;
}

export function drawing(p: Pose, { squash = 0, breath = 0 }: Extras = {}): Drawing {
  const on = clamp(p.on, 0, 2);
  const tone = (i: number) => (on <= 1 ? mix(DARK[i], LIT[i], on) : mix(LIT[i], GLOW, (on - 1) * 0.45));
  const eye = (side: -1 | 1) => {
    const gx = p.gx * 0.8;
    const x = 100 + gx * 20 + side * (24 - Math.abs(gx) * 3);
    const y = 121 + p.gy * 11;
    const n = (v: number) => v.toFixed(2);
    if (p.eye === "smile") return `M${n(x - 12)} ${n(y + 5)}Q${n(x)} ${n(y - 13)} ${n(x + 12)} ${n(y + 5)}`;
    if (p.eye === "cross") return `M${n(x - 11)} ${n(y - 11)}L${n(x + 11)} ${n(y + 11)}M${n(x + 11)} ${n(y - 11)}L${n(x - 11)} ${n(y + 11)}`;
    const size = side > 0 ? 1 - 0.32 * p.uneven : 1;
    return pill(x, y, 9 * p.w * size, Math.max(1.8, 17 * p.h * size));
  };
  const sx = (1 - breath) * (1 + squash * 0.7);
  const sy = (1 + breath) * (1 - squash);
  return {
    glass: [tone(0), tone(1), tone(2)],
    coil: clamp(p.coil, 0, 1).toFixed(3),
    body: `translate(100 ${(184 - p.hop * 12).toFixed(2)}) rotate(${p.tilt.toFixed(2)}) scale(${sx.toFixed(4)} ${sy.toFixed(4)}) translate(-100 -184)`,
    eyes: [eye(-1), eye(1)],
    ink: on < 0.42 ? MINT : INK,
    line: p.eye !== "pill",
  };
}

/** Text safe inside SVG markup, in content or a quoted attribute. */
const escapeXml = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/** Static SVG; the engine updates the same nodes in place. */
export function sceneMarkup(id: string, pose: Pose, label: string): string {
  const d = drawing(pose);
  const clip = `${escapeXml(id)}-glass`;
  const eye = (part: string, path: string) =>
    `<path data-part="${part}" d="${path}" fill="${d.line ? "none" : d.ink}" stroke="${d.line ? d.ink : "none"}" stroke-width="7.5" stroke-linecap="round"/>`;
  return (
    `<svg data-beamling xmlns="http://www.w3.org/2000/svg" viewBox="${VIEWBOX}" role="img"${label ? "" : ' aria-hidden="true"'} style="display:block;width:100%;height:auto;overflow:visible">` +
    (label ? `<title>${escapeXml(label)}</title>` : "") +
    `<defs><clipPath id="${clip}"><path d="${GLASS}"/></clipPath></defs>` +
    `<g data-part="body" transform="${d.body}">` +
    `<g clip-path="url(#${clip})"><path data-part="right" d="${GLASS}" fill="${d.glass[2]}"/><circle data-part="left" cx="90" cy="108" r="68" fill="${d.glass[1]}"/>` +
    `<ellipse data-part="top" cx="82" cy="88" rx="34" ry="21" fill="${d.glass[0]}"/></g>${CAP}` +
    `<g data-part="coil" opacity="${d.coil}" transform="translate(4 204) scale(.96 -.96)" fill="none" stroke="${MINT}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"><path d="M90 149L57 108M110 149L143 108"/><path d="${COIL}"/></g>` +
    eye("eye-l", d.eyes[0]) +
    eye("eye-r", d.eyes[1]) +
    `</g></svg>`
  );
}
