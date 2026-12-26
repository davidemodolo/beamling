import assert from "node:assert/strict";
import { test } from "node:test";
import { configureUnitEnv } from "./helpers";

configureUnitEnv();
// Nothing listens there: every database step fails at once.
process.env.DATABASE_URL = "postgres://nobody@127.0.0.1:1/none";

const MINUTE = 60_000;

test("on Cloud Run nothing runs at boot, elsewhere cleanup does", async (t) => {
  const { startServer } = await import("../../lib/server/startup");
  const { log } = await import("../../lib/server/log");
  const { settleCleanup } = await import("../../lib/server/cleanup");
  const errors = t.mock.method(log, "error", () => {});
  t.mock.method(globalThis, "setInterval", () => ({ unref() {} }));
  t.after(() => delete process.env.K_SERVICE);
  const state = (globalThis as unknown as { __beamlingCleanup: { running?: Promise<void> } }).__beamlingCleanup;

  process.env.K_SERVICE = "beamling";
  await startServer();
  assert.equal(state.running, undefined);
  delete process.env.K_SERVICE;
  await startServer();
  assert.ok(state.running);
  await settleCleanup(5_000);
  assert.ok(errors.mock.callCount() > 0);
});

test("a failed cleanup is tried again after five minutes, not at once", async (t) => {
  const { runCleanup, settleCleanup } = await import("../../lib/server/cleanup");
  const { log } = await import("../../lib/server/log");
  const errors = t.mock.method(log, "error", () => {});
  let now = Date.now();
  t.mock.method(Date, "now", () => now);

  await runCleanup();
  const once = errors.mock.callCount();
  assert.ok(once > 0);
  now += 4 * MINUTE;
  await settleCleanup(5_000);
  assert.equal(errors.mock.callCount(), once);
  now += 2 * MINUTE;
  await settleCleanup(5_000);
  assert.equal(errors.mock.callCount(), once * 2);
});
