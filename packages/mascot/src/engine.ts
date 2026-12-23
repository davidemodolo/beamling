import { isActivity, isExpression, type Activity, type Expression } from "./expressions.js";
import { clamp, greetingAt, GREETING_SECONDS, poseAt, REACTION_SECONDS, stillPose, type Pose } from "./pose.js";
import { drawing, sceneMarkup } from "./scene.js";

export interface BeamlingOptions {
  expression?: Expression;
  activity?: Activity;
  /** Eyes stay on the pointer for as long as it is in the window; a touch holds them for two seconds. */
  followPointer?: boolean;
  /** Blink spontaneously. */
  blink?: boolean;
  /** Accessible name. An empty string marks the mascot as decorative. */
  label?: string;
  /** "auto" follows the prefers-reduced-motion media query. */
  reducedMotion?: boolean | "auto";
}

/** Option defaults shared by the engine, the custom element and the React wrapper. */
export const DEFAULTS = {
  expression: "neutral",
  activity: "idle",
  followPointer: false,
  blink: true,
  label: "Beamling",
  reducedMotion: "auto",
} as const satisfies Required<BeamlingOptions>;

/** Below this width the bulb is a mark: it blinks, but does not breathe, glance or light its coil at rest. */
const MARK_WIDTH = 40;
/** Breathing is slow, so a bulb at rest redraws at a lower rate. */
const REST_FRAME_MS = 1000 / 30;
const BLINK_SECONDS = 0.15;
const SMOOTH = ["on", "coil", "w", "h", "tilt", "uneven"] as const;

const rand = (a: number, b: number) => a + Math.random() * (b - a);

let counter = 0;
const uid = () => `beamling-${(++counter).toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

/** Static SVG string; the engine reuses it when mounted on the same container. */
export function markup(options: BeamlingOptions & { id?: string } = {}): string {
  return sceneMarkup(options.id ?? uid(), stillPose(options.expression ?? DEFAULTS.expression, options.activity ?? DEFAULTS.activity), options.label ?? DEFAULTS.label);
}

/** Animated Beamling mounted inside `host`. */
export class Beamling {
  readonly host: Element;
  private svg: SVGSVGElement;
  private nodes: Record<"body" | "top" | "left" | "right" | "coil" | "eye-l" | "eye-r", Element>;
  private written = new Map<string, string>();
  private opts: Required<BeamlingOptions>;
  private now: Pose;

  private raf = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private last = 0;
  private readonly epoch = performance.now();
  private destroyed = false;
  private visible = true;
  private mark = false;
  private reduce = false;
  private mql: MediaQueryList | null = null;
  private observer: IntersectionObserver | null = null;

  /** When the expression and the activity began; a mounted mascot starts settled. */
  private moodAt = -Infinity;
  private activityAt = 0;
  private greetAt = -Infinity;
  private nextBlink = rand(1.5, 4);
  private nextGlance = 0;
  private glance: readonly [number, number] = [0, 0];
  private look = { x: 0, y: 0, until: -Infinity };
  private pointer = { x: 0, y: 0, until: -Infinity };
  private flash = 0;
  private squashed = 0;

  constructor(host: Element, options: BeamlingOptions = {}) {
    this.host = host;
    this.opts = { ...DEFAULTS, ...options, followPointer: false };
    if (!isExpression(this.opts.expression)) this.opts.expression = DEFAULTS.expression;
    if (!isActivity(this.opts.activity)) this.opts.activity = DEFAULTS.activity;
    this.now = stillPose(this.opts.expression, this.opts.activity);

    if (!host.querySelector("svg[data-beamling]")) host.innerHTML = markup(this.opts);
    this.svg = host.querySelector<SVGSVGElement>("svg[data-beamling]")!;
    const part = (name: string) => this.svg.querySelector(`[data-part="${name}"]`)!;
    this.nodes = { body: part("body"), top: part("top"), left: part("left"), right: part("right"), coil: part("coil"), "eye-l": part("eye-l"), "eye-r": part("eye-r") };

    if (this.opts.reducedMotion === "auto") {
      this.mql = window.matchMedia?.("(prefers-reduced-motion: reduce)") ?? null;
      this.reduce = !!this.mql?.matches;
      this.mql?.addEventListener("change", this.onMotionChange);
    } else {
      this.reduce = this.opts.reducedMotion;
    }
    if (typeof IntersectionObserver !== "undefined") {
      this.observer = new IntersectionObserver((entries) => {
        const entry = entries[entries.length - 1];
        this.visible = entry.isIntersecting;
        this.mark = entry.boundingClientRect.width < MARK_WIDTH;
        if (this.visible) this.start();
      });
      this.observer.observe(host);
    }
    document.addEventListener("visibilitychange", this.onVisibility);
    this.setFollowPointer(options.followPointer ?? DEFAULTS.followPointer);
    this.start();
  }

  get expression(): Expression {
    return this.opts.expression;
  }

  get activity(): Activity {
    return this.opts.activity;
  }

  setExpression(expression: Expression): void {
    if (!isExpression(expression) || expression === this.opts.expression) return;
    this.opts.expression = expression;
    this.moodAt = this.clock();
    this.start();
  }

  setActivity(activity: Activity): void {
    if (!isActivity(activity) || activity === this.opts.activity) return;
    this.opts.activity = activity;
    this.activityAt = this.clock();
    this.start();
  }

  /** Point the eyes towards a direction, each axis in -1..1. */
  lookAt(x: number, y: number, holdSeconds = 2.5): void {
    this.look = { x: clamp(x, -1, 1), y: clamp(y, -1, 1), until: this.clock() + holdSeconds };
    this.start();
  }

  blink(): void {
    if (this.reduce) return;
    this.nextBlink = this.clock();
    this.start();
  }

  /** The coil lights up for a moment, e.g. when a source or citation arrives. */
  pulse(strength = 0.35): void {
    if (this.reduce) return;
    this.flash = Math.max(this.flash, clamp(strength * 2, 0, 1));
    this.start();
  }

  /** Lights up from dark once, opens its eyes and smiles. */
  greet(): void {
    if (this.reduce) return;
    this.greetAt = this.clock();
    this.start();
  }

  /** Flattens (positive) or stretches (negative) the bulb, for a jump driven by the page. */
  squash(amount: number): void {
    if (this.reduce) return;
    this.squashed = clamp(amount, -0.5, 0.5);
    this.start();
  }

  setFollowPointer(on: boolean): void {
    if (this.destroyed || on === this.opts.followPointer) return;
    this.opts.followPointer = on;
    if (on) {
      window.addEventListener("pointermove", this.onPointer, { passive: true });
      document.documentElement.addEventListener("pointerleave", this.onPointerLeave);
    } else {
      this.unfollow();
      this.pointer.until = -Infinity;
    }
  }

  setBlinking(on: boolean): void {
    this.opts.blink = on;
    this.start();
  }

  destroy(): void {
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    clearTimeout(this.timer);
    this.unfollow();
    document.removeEventListener("visibilitychange", this.onVisibility);
    this.mql?.removeEventListener("change", this.onMotionChange);
    this.observer?.disconnect();
  }

  // ---------------------------------------------------------------------------

  private clock = () => (performance.now() - this.epoch) / 1000;

  private onMotionChange = () => {
    this.reduce = !!this.mql?.matches;
    this.flash = 0;
    this.squashed = 0;
    this.greetAt = -Infinity;
    this.start();
  };

  private onVisibility = () => {
    if (!document.hidden) this.start();
  };

  private onPointer = (e: PointerEvent) => {
    if (this.reduce) return;
    this.pointer = { x: e.clientX, y: e.clientY, until: e.pointerType === "touch" ? this.clock() + 2 : Infinity };
    // The latest wins: a moving pointer takes the eyes back from `lookAt`.
    this.look.until = -Infinity;
    this.start();
  };

  private onPointerLeave = () => {
    this.pointer.until = -Infinity;
    this.start();
  };

  private unfollow() {
    window.removeEventListener("pointermove", this.onPointer);
    document.documentElement.removeEventListener("pointerleave", this.onPointerLeave);
  }

  /** Read once per frame, so the eyes stay on the pointer while the bulb itself moves. */
  private towardsPointer(): readonly [number, number] {
    const r = this.svg.getBoundingClientRect();
    const reach = Math.max(r.width, 240);
    return [clamp((this.pointer.x - r.left - r.width / 2) / reach, -1, 1), clamp((this.pointer.y - r.top - r.height * 0.6) / reach, -1, 1)];
  }

  private start() {
    clearTimeout(this.timer);
    this.timer = undefined;
    if (this.destroyed || this.raf || !this.visible) return;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.tick);
  }

  /** Where the bulb wants to be now, before smoothing. */
  private target(t: number): Pose {
    const { expression, activity } = this.opts;
    const looking = t < this.look.until;
    let p: Pose;
    if (this.reduce) p = stillPose(expression, activity);
    else if (t - this.greetAt < GREETING_SECONDS) p = greetingAt(t - this.greetAt);
    else p = poseAt(expression, activity, t - this.activityAt, t - this.moodAt);
    if (looking) {
      p.gx = this.look.x;
      p.gy = this.look.y;
    } else if (!this.reduce && t < this.pointer.until) {
      [p.gx, p.gy] = this.towardsPointer();
    } else if (activity === "idle" && !this.reduce && !this.mark) {
      if (t >= this.nextGlance) {
        this.glance = Math.random() < 0.35 ? [0, 0] : [rand(-0.35, 0.35), rand(-0.2, 0.15)];
        this.nextGlance = t + rand(1.6, 4.5);
      }
      p.gx = clamp(p.gx + this.glance[0], -1, 1);
      p.gy = clamp(p.gy + this.glance[1], -1, 1);
    }
    if (this.mark && activity === "idle" && t - this.moodAt > REACTION_SECONDS) p.coil = 0;
    p.coil = Math.max(p.coil, this.flash);
    return p;
  }

  private tick = () => {
    this.raf = 0;
    const t = this.clock();
    const at = performance.now();
    const dt = clamp((at - this.last) / 1000, 0, 0.05);
    this.last = at;
    this.flash = this.flash > 0.01 ? this.flash * Math.exp(-dt * 4) : 0;

    const to = this.target(t);
    const now = this.now;
    const ease = (key: "gx" | "gy" | (typeof SMOOTH)[number], rate: number) => {
      const gap = to[key] - now[key];
      if (this.reduce || Math.abs(gap) < 0.002) now[key] = to[key];
      else now[key] += gap * (1 - Math.exp(-dt * rate));
      return now[key] === to[key];
    };
    let settled = true;
    for (const key of SMOOTH) settled = ease(key, 28) && settled;
    for (const key of ["gx", "gy"] as const) settled = ease(key, 13) && settled;
    now.hop = to.hop;
    now.eye = to.eye;

    const greeting = t - this.greetAt < GREETING_SECONDS;
    const blinks = this.opts.blink && !this.reduce && !greeting && now.eye === "pill" && this.opts.expression !== "sleepy";
    let shut = false;
    if (blinks && t >= this.nextBlink) {
      shut = t < this.nextBlink + BLINK_SECONDS;
      if (!shut) this.nextBlink = t + rand(2.5, 5.5);
    }
    const breathing = !this.reduce && !this.mark && to.on > 0.3;
    this.draw(shut ? { ...now, h: now.h * 0.12 } : now, breathing ? Math.sin(at / 560) * 0.012 : 0);
    if (document.hidden) return;

    const moving = !settled || shut || greeting || this.flash > 0 || (!this.reduce && (this.opts.activity !== "idle" || t - this.moodAt < REACTION_SECONDS));
    if (moving) {
      this.raf = requestAnimationFrame(this.tick);
      return;
    }
    // At rest, sleep until something is due; setters wake the loop earlier.
    let delay = breathing ? REST_FRAME_MS : Infinity;
    if (t < this.look.until) delay = Math.min(delay, (this.look.until - t) * 1000);
    if (t < this.pointer.until) delay = Math.min(delay, (this.pointer.until - t) * 1000);
    if (blinks) delay = Math.min(delay, (this.nextBlink - t) * 1000);
    if (delay < Infinity) this.timer = setTimeout(() => this.start(), Math.max(0, delay));
  };

  private draw(pose: Pose, breath: number) {
    const d = drawing(pose, { squash: this.squashed, breath });
    this.write("body", "transform", d.body);
    this.write("top", "fill", d.glass[0]);
    this.write("left", "fill", d.glass[1]);
    this.write("right", "fill", d.glass[2]);
    this.write("coil", "opacity", d.coil);
    (["eye-l", "eye-r"] as const).forEach((eye, i) => {
      this.write(eye, "d", d.eyes[i]);
      this.write(eye, "fill", d.line ? "none" : d.ink);
      this.write(eye, "stroke", d.line ? d.ink : "none");
    });
  }

  /** Skips DOM writes when nothing changed. */
  private write(part: keyof Beamling["nodes"], name: string, value: string) {
    const key = `${part}.${name}`;
    if (this.written.get(key) === value) return;
    this.written.set(key, value);
    this.nodes[part].setAttribute(name, value);
  }
}
