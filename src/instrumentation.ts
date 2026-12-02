/**
 * Runs once when the server starts. Starts the background job workers in the app
 * process (one container on the small VPS). Set JOBS_WORKER=off to disable, e.g.
 * if workers move to their own container later.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.JOBS_WORKER === "off") return;
  try {
    const { startWorkers } = await import("./lib/jobs/workers");
    await startWorkers();
  } catch (err) {
    // Never stop the shop from serving pages; queued jobs wait in Postgres until workers run.
    console.error("[jobs] workers failed to start", err);
  }
}
