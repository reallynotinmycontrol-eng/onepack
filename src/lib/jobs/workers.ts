import { db } from "@/lib/db";
import { getMailer } from "@/lib/mail/mailer";
import { handlePrintJob } from "@/lib/print/job";
import { getStorage } from "@/lib/storage";
import { runCleanup } from "./cleanup";
import { handleEmailJob } from "./email";
import { getBoss, QUEUES, stopBoss } from "./queue";

let running = false;

/**
 * Report a failed job to error monitoring (when configured), then rethrow so pg-boss
 * retries it as usual. Job data holds ids only, never customer details.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- keeps pg-boss's own handler type
function reported<H extends (...args: any[]) => Promise<void>>(queue: string, handler: H): H {
  return (async (...args: Parameters<H>) => {
    try {
      await handler(...args);
    } catch (err) {
      if (process.env.SENTRY_DSN) {
        const Sentry = await import("@sentry/nextjs");
        Sentry.captureException(err, { tags: { queue } });
      }
      throw err;
    }
  }) as H;
}

/** Start the background workers in this process (called from instrumentation.ts). */
export async function startWorkers(): Promise<void> {
  if (running) return;
  running = true;
  const boss = await getBoss();
  const ctx = {
    siteUrl: process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000",
    adminEmail: process.env.ADMIN_ALERT_EMAIL,
  };
  await boss.work(
    QUEUES.email,
    { batchSize: 1, pollingIntervalSeconds: 1 },
    reported(QUEUES.email, async ([job]) => {
      await handleEmailJob(db, getMailer(), job.data, ctx);
    }),
  );
  // Print files are CPU-heavy: one at a time (CLAUDE.md section 3).
  await boss.work(
    QUEUES.print,
    { batchSize: 1, localConcurrency: 1, pollingIntervalSeconds: 2 },
    reported(QUEUES.print, async ([job]) => {
      await handlePrintJob(db, printDeps(), job.data);
    }),
  );
  // Nightly cleanup of abandoned carts, designs and uploads (03:17 Zürich time).
  await boss.schedule(QUEUES.cleanup, "17 3 * * *", {}, { tz: "Europe/Zurich" });
  await boss.work(
    QUEUES.cleanup,
    { batchSize: 1 },
    reported(QUEUES.cleanup, async () => {
      const r = await runCleanup(db, getStorage(), { publicBase: process.env.R2_PUBLIC_URL });
      console.log("[cleanup]", JSON.stringify(r));
    }),
  );
  const shutdown = () => void stopBoss();
  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);
  console.log("[jobs] workers started");
}

function printDeps() {
  return {
    storage: getStorage(),
    publicBase: process.env.R2_PUBLIC_URL,
    fetchImage: fetchImageBytes,
    webpToPng: async (webp: Uint8Array) => {
      // sharp only inside a background job, never per request (CLAUDE.md section 2).
      const sharp = (await import("sharp")).default;
      return new Uint8Array(await sharp(webp).png().toBuffer());
    },
  };
}

/** Catalogue artwork that isn't on our storage (e.g. still on the old shop during migration). */
async function fetchImageBytes(url: string): Promise<Uint8Array> {
  const res = await fetch(url, { signal: AbortSignal.timeout(30_000), redirect: "follow" });
  if (!res.ok) throw new Error(`Artwork download failed (${res.status})`);
  const buf = new Uint8Array(await res.arrayBuffer());
  if (buf.byteLength > 40 * 1024 * 1024) throw new Error("Artwork is too large");
  return buf;
}
