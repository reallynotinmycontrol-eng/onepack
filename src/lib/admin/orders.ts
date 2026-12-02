/**
 * The production workflow: which status an order may move to, who may move it,
 * and the customer emails that go with it. Plain functions taking a Prisma client.
 */
import type { FulfilmentMethod, OrderStatus, PrismaClient } from "@/generated/prisma/client";
import { STATUS_EMAILS, type EmailJob } from "@/lib/jobs/email";
import { audit, type AdminRole } from "./accounts";

type Db = PrismaClient;
export type Tx = Parameters<Parameters<Db["$transaction"]>[0]>[0];

/** Columns of the orders board, in workflow order. */
export const BOARD_STATUSES = ["PAID", "IN_PRINT", "READY_FOR_PICKUP", "SHIPPED"] as const;
export const CLOSED_STATUSES = ["COMPLETED", "CANCELLED", "REFUNDED"] as const;

/** Cancelling and refunding are money decisions: owner only. */
const OWNER_ONLY: OrderStatus[] = ["CANCELLED", "REFUNDED"];

/**
 * Allowed moves. "Back" moves (In print → Paid, Ready → In print) fix a wrong click;
 * a customer email is never sent twice, whatever the clicks.
 */
export function nextStatuses(
  status: OrderStatus,
  fulfilment: FulfilmentMethod,
  role: AdminRole,
): OrderStatus[] {
  const done: OrderStatus = fulfilment === "PICKUP" ? "READY_FOR_PICKUP" : "SHIPPED";
  const map: Record<OrderStatus, OrderStatus[]> = {
    PAID: ["IN_PRINT", "CANCELLED", "REFUNDED"],
    IN_PRINT: [done, "PAID", "CANCELLED", "REFUNDED"],
    READY_FOR_PICKUP: ["COMPLETED", "IN_PRINT", "REFUNDED"],
    SHIPPED: ["COMPLETED", "REFUNDED"],
    COMPLETED: ["REFUNDED"],
    CANCELLED: ["REFUNDED"],
    REFUNDED: [],
  };
  return map[status].filter((s) => role === "OWNER" || !OWNER_ONLY.includes(s));
}

export class OrderActionError extends Error {
  constructor(
    readonly code: "NOT_FOUND" | "NOT_ALLOWED" | "STALE",
    message: string,
  ) {
    super(message);
  }
}

export type EnqueueEmail = (tx: Tx, job: EmailJob) => Promise<void>;

/**
 * Move an order to a new status. `from` is the status the staff member saw: if someone
 * else moved the order meanwhile, nothing changes (STALE). The status change, the audit
 * entry and the customer email job commit together.
 */
export async function changeOrderStatus(
  db: Db,
  enqueue: EnqueueEmail,
  input: { orderId: string; from: OrderStatus; to: OrderStatus; trackingNumber?: string | null },
  actor: { id: string; role: AdminRole },
): Promise<void> {
  const order = await db.order.findUnique({
    where: { id: input.orderId },
    select: { id: true, status: true, fulfilment: true },
  });
  if (!order) throw new OrderActionError("NOT_FOUND", "Order not found.");
  if (order.status !== input.from) {
    throw new OrderActionError(
      "STALE",
      "Someone else changed this order meanwhile. The page now shows its current status.",
    );
  }
  if (!nextStatuses(order.status, order.fulfilment, actor.role).includes(input.to)) {
    throw new OrderActionError("NOT_ALLOWED", "That status change isn't allowed.");
  }
  const tracking = input.to === "SHIPPED" ? input.trackingNumber?.trim() || null : undefined;

  await db.$transaction(async (tx) => {
    const moved = await tx.order.updateMany({
      where: { id: order.id, status: input.from },
      data: { status: input.to, ...(tracking !== undefined ? { trackingNumber: tracking } : {}) },
    });
    if (moved.count === 0) {
      throw new OrderActionError(
        "STALE",
        "Someone else changed this order meanwhile. The page now shows its current status.",
      );
    }
    await audit(tx, actor.id, "order.status_changed", "Order", order.id, {
      from: input.from,
      to: input.to,
      ...(tracking ? { trackingNumber: tracking } : {}),
    });
    const emailStatus = STATUS_EMAILS.find((s) => s === input.to);
    if (emailStatus) await enqueue(tx, { kind: "order-status", orderId: order.id, status: emailStatus });
  });
}

/** Staff-only note shown on the order and the job sheet. */
export async function setInternalNote(db: Db, orderId: string, note: string, actorId: string): Promise<void> {
  const value = note.trim().slice(0, 2000) || null;
  await db.$transaction(async (tx) => {
    await tx.order.update({ where: { id: orderId }, data: { internalNote: value } });
    await audit(tx, actorId, "order.note_changed", "Order", orderId);
  });
}

// ── Queries ──────────────────────────────────────────────────────────────────

const cardSelect = {
  id: true,
  number: true,
  status: true,
  name: true,
  email: true,
  fulfilment: true,
  shipCountry: true,
  totalRappen: true,
  lowDpiFlag: true,
  internalNote: true,
  paidAt: true,
  items: {
    select: {
      quantity: true,
      customisationId: true,
      customisation: { select: { sides: { select: { printFileStatus: true } } } },
    },
  },
} as const;

export interface OrderCard {
  id: string;
  number: string;
  status: OrderStatus;
  name: string;
  fulfilment: FulfilmentMethod;
  shipCountry: string | null;
  totalRappen: number;
  lowDpiFlag: boolean;
  hasNote: boolean;
  paidAt: Date;
  pieces: number;
  customPieces: number;
  printFilesFailed: boolean;
}

function toCard(o: {
  id: string;
  number: string;
  status: OrderStatus;
  name: string;
  fulfilment: FulfilmentMethod;
  shipCountry: string | null;
  totalRappen: number;
  lowDpiFlag: boolean;
  internalNote: string | null;
  paidAt: Date;
  items: {
    quantity: number;
    customisationId: string | null;
    customisation: { sides: { printFileStatus: string }[] } | null;
  }[];
}): OrderCard {
  return {
    id: o.id,
    number: o.number,
    status: o.status,
    name: o.name,
    fulfilment: o.fulfilment,
    shipCountry: o.shipCountry,
    totalRappen: o.totalRappen,
    lowDpiFlag: o.lowDpiFlag,
    hasNote: !!o.internalNote,
    paidAt: o.paidAt,
    pieces: o.items.reduce((n, i) => n + i.quantity, 0),
    customPieces: o.items.reduce((n, i) => n + (i.customisationId ? i.quantity : 0), 0),
    printFilesFailed: o.items.some((i) => i.customisation?.sides.some((s) => s.printFileStatus === "FAILED")),
  };
}

/** Open orders for the board, oldest first (first paid, first printed). */
export async function boardOrders(
  db: Db,
  query?: string,
): Promise<Record<(typeof BOARD_STATUSES)[number], OrderCard[]>> {
  const rows = await db.order.findMany({
    where: { status: { in: [...BOARD_STATUSES] }, ...search(query) },
    orderBy: { paidAt: "asc" },
    select: cardSelect,
    take: 500,
  });
  const board = { PAID: [], IN_PRINT: [], READY_FOR_PICKUP: [], SHIPPED: [] } as Record<
    (typeof BOARD_STATUSES)[number],
    OrderCard[]
  >;
  for (const r of rows) board[r.status as (typeof BOARD_STATUSES)[number]].push(toCard(r));
  return board;
}

/** Closed orders, newest first. */
export async function closedOrders(db: Db, query?: string, take = 50): Promise<OrderCard[]> {
  const rows = await db.order.findMany({
    where: { status: { in: [...CLOSED_STATUSES] }, ...search(query) },
    orderBy: { paidAt: "desc" },
    select: cardSelect,
    take,
  });
  return rows.map(toCard);
}

function search(query?: string) {
  const q = query?.trim().slice(0, 100);
  if (!q) return {};
  return {
    OR: [
      { number: { contains: q, mode: "insensitive" as const } },
      { email: { contains: q, mode: "insensitive" as const } },
      { name: { contains: q, mode: "insensitive" as const } },
    ],
  };
}

/** Everything staff need to print and pack one order. */
export async function orderDetail(db: Db, number: string) {
  const order = await db.order.findUnique({
    where: { number },
    include: {
      items: {
        orderBy: { id: "asc" },
        include: {
          listing: {
            select: {
              images: {
                where: { r2Key: { not: null } },
                orderBy: { sortOrder: "asc" },
                take: 1,
                select: { r2Key: true },
              },
            },
          },
          design: { select: { number: true, artworkUrl: true, previewUrl: true } },
          customisation: {
            select: {
              id: true,
              minDpi: true,
              lowDpiAccepted: true,
              sides: {
                orderBy: { side: "asc" },
                select: {
                  id: true,
                  side: true,
                  previewUrl: true,
                  printFileUrl: true,
                  printFileStatus: true,
                  printFileError: true,
                },
              },
            },
          },
        },
      },
      emails: { orderBy: { sentAt: "asc" }, select: { kind: true, sentAt: true } },
    },
  });
  if (!order) return null;
  const history = await db.auditLog.findMany({
    where: { entityType: "Order", entityId: order.id },
    orderBy: { createdAt: "asc" },
    select: { action: true, data: true, createdAt: true, actor: { select: { name: true } } },
  });
  return { ...order, history };
}

export type OrderDetail = NonNullable<Awaited<ReturnType<typeof orderDetail>>>;
