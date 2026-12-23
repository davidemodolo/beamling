// Runs against the compiled package (dist/), which `pnpm install` builds through the prepare script.
import assert from "node:assert/strict";
import { test } from "node:test";
import { ACTIVITIES, ANSWER_STATE_MOOD, EXPRESSIONS, markup } from "../dist/index.js";
import { greetingAt, GREETING_SECONDS, poseAt, stillPose } from "../dist/pose.js";
import { drawing } from "../dist/scene.js";

const assertDrawable = (pose, name) => {
  for (const [key, value] of Object.entries(pose)) if (key !== "eye") assert.ok(Number.isFinite(value), `${name}: ${key}`);
  assert.ok(Math.abs(pose.gx) <= 1 && Math.abs(pose.gy) <= 1, `${name}: gaze stays in range`);
  assert.doesNotMatch(JSON.stringify(drawing(pose)), /NaN|Infinity|undefined/, name);
};

test("every expression and activity draws at any time", () => {
  for (const expression of EXPRESSIONS)
    for (const activity of ACTIVITIES) {
      assertDrawable(stillPose(expression, activity), `${expression} ${activity} still`);
      for (let t = 0; t < 12; t += 0.13) assertDrawable(poseAt(expression, activity, t, t), `${expression} ${activity} ${t}`);
    }
});

test("an error goes dark with crosses, a finished answer smiles", () => {
  const error = stillPose("sad", "idle");
  assert.equal(error.on, 0);
  assert.equal(error.eye, "cross");
  const done = stillPose("happy", "idle");
  assert.equal(done.eye, "smile");
  assert.equal(done.hop, 0);
  assert.equal(done.on, 1);
});

test("the greeting starts dark and ends lit", () => {
  assert.equal(greetingAt(0).on, 0);
  assert.equal(greetingAt(GREETING_SECONDS).on, 1);
});

test("static markup needs no DOM, is labelled or hidden, and escapes its input", () => {
  assert.match(markup({ label: "Beamling" }), /<title>Beamling<\/title>/);
  assert.match(markup({ label: "" }), /aria-hidden="true"/);
  const hostile = markup({ id: '"><b>', label: "<b>" });
  assert.ok(hostile.includes("<title>&lt;b&gt;</title>"));
  assert.ok(hostile.includes('id="&quot;&gt;&lt;b&gt;-glass"'));
  assert.ok(!hostile.includes("<b>"));
});

test("every answer state maps to a known expression and activity", () => {
  const states = ["empty", "queued", "searching", "reading", "writing", "done", "stopped", "no-sources", "error"];
  assert.deepEqual(Object.keys(ANSWER_STATE_MOOD).sort(), [...states].sort());
  for (const { expression, activity } of Object.values(ANSWER_STATE_MOOD)) {
    assert.ok(EXPRESSIONS.includes(expression));
    assert.ok(ACTIVITIES.includes(activity));
  }
});
