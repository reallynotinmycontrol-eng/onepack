"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { t } from "@/content/strings";
import { db } from "@/lib/db";
import { enqueueEmail } from "@/lib/jobs/enqueue";
import { getBoss } from "@/lib/jobs/queue";
import { changeOrderStatus, OrderActionError, setInternalNote } from "./orders";
import { requireAdmin } from "./session";

export type ActionState = { message?: string; ok?: boolean };

const STATUS = z.enum([
  "PAID",
  "IN_PRINT",
  "READY_FOR_PICKUP",
  "SHIPPED",
  "COMPLETED",
  "CANCELLED",
  "REFUNDED",
]);

const statusInput = z.object({
  orderId: z.string().min(1).max(40),
  from: STATUS,
  to: STATUS,
  trackingNumber: z.string().max(100).optional(),
});

export async function changeStatusAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const parsed = statusInput.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { message: "That status change isn't allowed." };
  try {
    const boss = await getBoss();
    await changeOrderStatus(db, (tx, job) => enqueueEmail(boss, job, tx), parsed.data, admin);
  } catch (err) {
    if (err instanceof OrderActionError) {
      refresh();
      return { message: err.message };
    }
    throw err;
  }
  refresh();
  return { ok: true };
}

const noteInput = z.object({ orderId: z.string().min(1).max(40), note: z.string().max(2000) });

export async function saveNoteAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const parsed = noteInput.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { message: "The note is too long (2,000 characters at most)." };
  await setInternalNote(db, parsed.data.orderId, parsed.data.note, admin.id);
  refresh();
  return { ok: true, message: t.admin.orders.noteSaved };
}
