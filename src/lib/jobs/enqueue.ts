import type { PgBoss } from "pg-boss";
import { emailLogKind, type EmailJob } from "./email";
import { prismaExecutor, QUEUES } from "./queue";

type Tx = Parameters<typeof prismaExecutor>[0];

/** Queue an email, inside the caller's transaction when one is given (then it is sent only if that commits). */
export async function enqueueEmail(boss: PgBoss, job: EmailJob, tx?: Tx): Promise<void> {
  await boss.send(QUEUES.email, job, {
    singletonKey: `${job.orderId}:${emailLogKind(job)}`,
    ...(tx ? { db: prismaExecutor(tx) } : {}),
  });
}

/** After an order is created (UWG: an instant confirmation) + the staff alert. */
export async function enqueueOrderEmails(boss: PgBoss, orderId: string, tx?: Tx): Promise<void> {
  await enqueueEmail(boss, { kind: "order-confirmation", orderId }, tx);
  await enqueueEmail(boss, { kind: "admin-new-order", orderId }, tx);
}
