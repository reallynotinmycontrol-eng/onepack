import type { PgBoss } from "pg-boss";
import type { PrismaClient } from "@/generated/prisma/client";
import { emailLogKind, type EmailJob } from "./email";
import { prismaExecutor, QUEUES } from "./queue";

type Tx = Parameters<typeof prismaExecutor>[0];
type PrismaTx = Parameters<Parameters<PrismaClient["$transaction"]>[0]>[0];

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

/**
 * Queue the print files of an order's customer designs (inside the order's transaction).
 * Sides already rendered are left alone; a customisation is never rendered twice at once.
 */
export async function enqueuePrintFiles(boss: PgBoss, orderId: string, tx: PrismaTx): Promise<number> {
  const sides = await tx.customisationSide.findMany({
    where: {
      customisation: { orderItems: { some: { orderId } } },
      NOT: { printFileStatus: "DONE" },
    },
    select: { id: true },
  });
  for (const side of sides) await queuePrintSide(boss, side.id, tx);
  return sides.length;
}

/** (Re)queue one side's print file, e.g. from the admin's Retry button. */
export async function queuePrintSide(boss: PgBoss, sideId: string, tx: PrismaTx): Promise<void> {
  await tx.customisationSide.update({
    where: { id: sideId },
    data: { printFileStatus: "QUEUED", printFileError: null },
  });
  await boss.send(QUEUES.print, { sideId }, { singletonKey: sideId, db: prismaExecutor(tx) });
}
