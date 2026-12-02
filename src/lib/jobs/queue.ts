/**
 * Background jobs on pg-boss, in the same Postgres (no Redis). Anything heavy goes
 * here (CLAUDE.md rule 8): emails now, print files in module 7.
 */
import { PgBoss } from "pg-boss";

/** pg-boss's database adapter type (not exported by the package): taken from send()'s options. */
type IDatabase = NonNullable<NonNullable<Parameters<PgBoss["send"]>[2]>["db"]>;

export const QUEUES = {
  email: "email",
  print: "print-file",
  cleanup: "cleanup",
} as const;

export type QueueName = (typeof QUEUES)[keyof typeof QUEUES];

/** Retry with backoff; failed jobs stay visible for a week for admin. */
const QUEUE_OPTIONS: Record<QueueName, object> = {
  email: { retryLimit: 5, retryDelay: 30, retryBackoff: true, retentionSeconds: 7 * 86_400 },
  // A render that fails twice is shown in the admin (with a Retry button) instead of retrying for hours.
  "print-file": { retryLimit: 2, retryDelay: 60, retryBackoff: true, retentionSeconds: 7 * 86_400 },
  cleanup: { retryLimit: 1, retryDelay: 600, retentionSeconds: 7 * 86_400 },
};

let started: Promise<PgBoss> | undefined;

/** One pg-boss per process; queues are created on start (idempotent). */
export function getBoss(connectionString = process.env.DATABASE_URL): Promise<PgBoss> {
  started ??= (async () => {
    if (!connectionString) throw new Error("DATABASE_URL is not set");
    const boss = new PgBoss({ connectionString, max: 3 });
    boss.on("error", (err) => console.error("[jobs]", err));
    await boss.start();
    for (const name of Object.values(QUEUES)) await boss.createQueue(name, QUEUE_OPTIONS[name]);
    return boss;
  })();
  return started;
}

export async function stopBoss(): Promise<void> {
  if (!started) return;
  const boss = await started;
  started = undefined;
  await boss.stop({ graceful: true, timeout: 10_000 });
}

/**
 * Lets pg-boss write through a Prisma transaction, so a job is only queued if the
 * surrounding change (e.g. the new order) commits, and is never lost if it does.
 */
export function prismaExecutor(tx: {
  $queryRawUnsafe<T = unknown>(query: string, ...values: unknown[]): Promise<T>;
}): IDatabase {
  return {
    async executeSql(text: string, values: unknown[] = []) {
      const rows = await tx.$queryRawUnsafe<unknown[]>(text, ...values);
      return { rows: Array.isArray(rows) ? rows : [] };
    },
  };
}
