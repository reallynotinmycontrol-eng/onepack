import { db } from "@/lib/db";
import { getMailer } from "@/lib/mail/mailer";
import { handleEmailJob } from "./email";
import { getBoss, QUEUES, stopBoss } from "./queue";

let running = false;

/** Start the background workers in this process (called from instrumentation.ts). */
export async function startWorkers(): Promise<void> {
  if (running) return;
  running = true;
  const boss = await getBoss();
  const ctx = {
    siteUrl: process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000",
    adminEmail: process.env.ADMIN_ALERT_EMAIL,
  };
  await boss.work(QUEUES.email, { batchSize: 1, pollingIntervalSeconds: 1 }, async ([job]) => {
    await handleEmailJob(db, getMailer(), job.data, ctx);
  });
  const shutdown = () => void stopBoss();
  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);
  console.log("[jobs] workers started");
}
