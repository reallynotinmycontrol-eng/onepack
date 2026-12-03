/**
 * Runs once when the server starts:
 *  - error monitoring (Sentry) when SENTRY_DSN is set;
 *  - the environment check (fails loudly on malformed values, never prints them);
 *  - the background job workers in the app process (one container on the small VPS).
 *    Set JOBS_WORKER=off to disable, e.g. if workers move to their own container later.
 */
import type { Instrumentation } from "next";

export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  if (process.env.SENTRY_DSN) {
    const [Sentry, { sentryOptions }] = await Promise.all([
      import("@sentry/nextjs"),
      import("./lib/monitoring/sentry"),
    ]);
    Sentry.init(
      sentryOptions(
        process.env.SENTRY_DSN,
        process.env.SENTRY_ENVIRONMENT || process.env.NODE_ENV || "production",
      ),
    );
  }

  const { env } = await import("./lib/env");
  env();

  if (process.env.JOBS_WORKER === "off") return;
  try {
    const { startWorkers } = await import("./lib/jobs/workers");
    await startWorkers();
  } catch (err) {
    // Never stop the shop from serving pages; queued jobs wait in Postgres until workers run.
    console.error("[jobs] workers failed to start", err);
  }
}

/** Errors thrown while rendering pages, route handlers and server actions. */
export const onRequestError: Instrumentation.onRequestError = async (...args) => {
  if (!process.env.SENTRY_DSN || process.env.NEXT_RUNTIME !== "nodejs") return;
  const Sentry = await import("@sentry/nextjs");
  Sentry.captureRequestError(...args);
};
