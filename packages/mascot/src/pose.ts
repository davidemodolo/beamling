import type { Activity, Expression } from "./expressions.js";

export type EyeKind = "pill" | "smile" | "cross";

/** Everything the drawing needs. Pure data, so it works on the server and in tests. */
export interface Pose {
  /** Glass: 0 off, 1 lit, 2 brightest. */
  on: number;
  /** Opacity of the coil behind the eyes. */
  coil: number;
  /** Gaze, -1..1. Positive is right and down. */
  gx: number;
  gy: number;
  /** Eye width and height, 1 = resting size. */
  w: number;
  h: number;
  /** Degrees; the bulb turns on the point it stands on. */
  tilt: number;
  /** 0..1: how much smaller the right eye is. */
  uneven: number;
  /** 0..1: height of a hop. */
  hop: number;
  eye: EyeKind;
}

export const REST: Pose = { on: 1, coil: 0, gx: 0, gy: 0, w: 1, h: 1, tilt: 0, uneven: 0, hop: 0, eye: "pill" };

/** How long the reaction to a new expression lasts, in seconds. */
export const REACTION_SECONDS = 3;

export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const wave = (t: number, hz: number) => 0.5 - 0.5 * Math.cos(t * hz * Math.PI * 2);

/** Linear keyframes: [[time, value], ...]. */
function keys(t: number, k: readonly (readonly [number, number])[]): number {
  if (t <= k[0][0]) return k[0][1];
  for (let i = 1; i < k.length; i++) {
    const [b, y] = k[i];
    if (t < b) {
      const [a, x] = k[i - 1];
      return x + ((y - x) * (t - a)) / (b - a);
    }
  }
  return k[k.length - 1][1];
}

/** The mood. `since` is the time since it began; Infinity gives its resting pose. */
function mood(expression: Expression, since: number): Partial<Pose> {
  switch (expression) {
    case "neutral":
      return {};
    case "curious":
      return { w: 1.1, h: 1.08 };
    case "focused":
      return { h: 0.88 };
    case "happy":
      return {
        eye: "smile",
        on: keys(since, [[0, 1], [0.3, 2], [1.1, 1.6], [2.3, 1]]),
        coil: keys(since, [[0, 0], [0.3, 1], [1.3, 1], [2.3, 0]]),
        hop: since < 0.5 ? Math.sin((since / 0.5) * Math.PI) : 0,
      };
    case "sleepy":
      return { on: 0.5, h: 0.3, gy: 0.5 };
    case "confused":
      return { tilt: 9, uneven: 1, gx: 0.3, gy: -0.3, coil: keys(since, [[0.8, 0], [0.92, 0.7], [1.1, 0], [1.8, 0], [1.92, 0.55], [2.1, 0]]) };
    case "sad": {
      const on = keys(since, [[0, 1], [0.06, 0.2], [0.18, 1], [0.36, 1], [0.42, 0.1], [0.52, 0.75], [0.7, 0]]);
      return since < 0.7 ? { on, coil: on * 0.8 } : { on, eye: "cross", tilt: 5 };
    }
  }
}

/** The motion of an activity, looping on `t`. */
function motion(activity: Activity, t: number): Partial<Pose> {
  switch (activity) {
    case "idle":
      return { coil: keys(t % 9, [[1.2, 0], [1.75, 0.95], [2.2, 0.4], [2.65, 1], [3.1, 0.4], [3.55, 0.95], [4.3, 0]]) };
    case "thinking": {
      const left = t % 4 < 2;
      return { gx: left ? -0.7 : 0.7, gy: -1, coil: 0.45 * wave(t, 0.5), tilt: left ? -3 : 3 };
    }
    case "searching": {
      const sweep = Math.sin((t / 2.4) * Math.PI * 2);
      return { gx: sweep, coil: 0.55 + 0.45 * wave(t, 2.5), tilt: 4 * sweep };
    }
    case "reading": {
      const p = (t % 1.6) / 1.6;
      const gx = p < 0.85 ? -0.9 + 1.8 * (Math.floor(p * 7) / 5) : 0.9 - 1.8 * ((p - 0.85) / 0.15);
      return { gx, gy: -0.1 + 0.4 * (Math.floor(t / 1.6) % 3), h: 0.62, coil: keys(t % 1.6, [[0, 0.7], [0.5, 0.2]]) };
    }
    case "writing":
      return { gx: -0.6 + 1.2 * ((t % 1.5) / 1.5), gy: 0.9, coil: 0.2 + 0.4 * Math.abs(Math.sin(t * 13) * Math.sin(t * 7.3)) };
  }
}

/** Held frame of each activity for reduced motion and server rendering. */
const STILL: Record<Activity, number> = { idle: 0, thinking: 1, searching: 0.6, reading: 0.5, writing: 0.5 };

export function poseAt(expression: Expression, activity: Activity, t: number, since: number): Pose {
  const m = mood(expression, since);
  const pose = { ...REST, ...m };
  // An idle coil only suits a lit bulb at rest: other moods run their own.
  if (activity === "idle" && expression !== "neutral" && expression !== "curious") return pose;
  const a = motion(activity, t);
  return {
    ...pose,
    ...a,
    gx: clamp(pose.gx + (a.gx ?? 0), -1, 1),
    gy: clamp(pose.gy + (a.gy ?? 0), -1, 1),
    h: a.h ?? pose.h,
    tilt: pose.tilt + (a.tilt ?? 0),
  };
}

export const stillPose = (expression: Expression, activity: Activity): Pose => poseAt(expression, activity, STILL[activity], Infinity);

/** First visit: dark glass that lights up once, opens its eyes and smiles. */
export const GREETING_SECONDS = 3.4;
export function greetingAt(t: number): Pose {
  return {
    ...REST,
    on: keys(t, [[0.4, 0], [1.2, 1.4], [2, 1]]),
    coil: keys(t, [[0.4, 0], [1, 1], [1.2, 1], [2.2, 0]]),
    h: keys(t, [[0.9, 0.12], [1.25, 1.12], [1.45, 1]]),
    eye: t > 1.7 ? "smile" : "pill",
  };
}
