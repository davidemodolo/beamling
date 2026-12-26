import { processAnalyticsErasures } from "./analytics-erasure";
import { pool } from "./db";
import { log } from "./log";
import { cleanupExpired } from "./repo";
import { processShutdown } from "./shutdown";

// Hourly: retention is measured in days, and a quiet instance should let Neon scale to zero.
export const CLEANUP_INTERVAL_MS = 60 * 60_000;
/** After a failure, the next health check may try again this soon. */
const CLEANUP_RETRY_MS = 5 * 60_000;

// Shared on globalThis: the startup timer and the route handlers are separate Next.js bundles.
const globalForCleanup = globalThis as unknown as { __beamlingCleanup?: { running?: Promise<void>; nextAt: number } };
const state = (globalForCleanup.__beamlingCleanup ??= { nextAt: 0 });

/** RLS does not bind a superuser, a BYPASSRLS role or the table owner: warn if the app is one. */
async function warnIfRowSecurityBypassed(): Promise<void> {
  const { rows } = await pool.query<{ role: string; bypass: boolean }>(
    `select current_user as role, rolsuper or rolbypassrls or exists (
       select 1 from pg_tables where schemaname = 'public' and tablename = 'conversations' and tableowner = current_user
     ) as bypass
     from pg_roles where rolname = current_user`,
  );
  if (rows[0]?.bypass) {
    log.warn("DATABASE_URL bypasses row-level security; connect as beamling_app", { role: rows[0].role });
  }
}

/** Retention housekeeping, PostHog erasures and a scheduled shutdown; one run at a time per process. */
export function runCleanup(): Promise<void> {
  let failed = false;
  const report = (message: string) => (error: unknown) => {
    failed = true;
    log.error(message, error);
  };
  state.running ??= Promise.all([
    cleanupExpired()
      .then(({ failures }) => failures.forEach(report("Cleanup step failed")))
      .catch(report("Cleanup failed")),
    processAnalyticsErasures().catch(report("PostHog erasure run failed")),
    processShutdown().catch(report("Shutdown run failed")),
    warnIfRowSecurityBypassed().catch(report("Could not check the database role")),
  ]).then(() => {
    state.nextAt = Date.now() + (failed ? CLEANUP_RETRY_MS : CLEANUP_INTERVAL_MS);
    state.running = undefined;
  });
  return state.running;
}

/**
 * Lets a request carry the cleanup: starts a run if one is due and waits (bounded) for the run in
 * flight. Where the CPU stops between requests (Cloud Run) this is the only way a run starts, so
 * something must call /api/health a few times a day.
 */
export async function settleCleanup(maxWaitMs: number): Promise<void> {
  if (!state.running && Date.now() >= state.nextAt) void runCleanup();
  if (!state.running) return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([state.running, new Promise((resolve) => (timer = setTimeout(resolve, maxWaitMs)))]);
  clearTimeout(timer);
}
