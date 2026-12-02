"use client";

import { useActionState, useId } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { t } from "@/content/strings";
import { changeStatusAction, saveNoteAction, type ActionState } from "@/lib/admin/order-actions";

type Status = "PAID" | "IN_PRINT" | "READY_FOR_PICKUP" | "SHIPPED" | "COMPLETED" | "CANCELLED" | "REFUNDED";

const DANGER: Status[] = ["CANCELLED", "REFUNDED"];
const BACK: Status[] = ["PAID"];

function label(from: Status, to: Status) {
  if (to === "IN_PRINT" && from !== "PAID") return t.admin.orders.backToInPrint;
  return t.admin.orders.move[to];
}

/** One small form per allowed move, so each works without JavaScript too. */
export function StatusActions({
  orderId,
  status,
  next,
  trackingNumber,
}: {
  orderId: string;
  status: Status;
  next: Status[];
  trackingNumber: string | null;
}) {
  const [state, action, pending] = useActionState<ActionState, FormData>(changeStatusAction, {});
  const id = useId();
  const copy = t.admin.orders;
  if (next.length === 0) return <p className="text-fg-muted">{copy.noActions}</p>;
  return (
    <div className="flex flex-col gap-3">
      {state.message && <Alert tone="danger">{state.message}</Alert>}
      {next.map((to) => (
        <form
          key={to}
          action={action}
          className="rounded-control border-border flex flex-col gap-2 border p-3"
        >
          <input type="hidden" name="orderId" value={orderId} />
          <input type="hidden" name="from" value={status} />
          <input type="hidden" name="to" value={to} />
          {to === "SHIPPED" && (
            <Field id={`${id}-tracking`} label={copy.tracking}>
              {(a) => (
                <Input {...a} name="trackingNumber" defaultValue={trackingNumber ?? ""} maxLength={100} />
              )}
            </Field>
          )}
          {to === "REFUNDED" && <p className="text-fg-muted text-sm">{copy.refundFirst}</p>}
          {DANGER.includes(to) && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" required className="accent-danger size-4" /> {copy.confirm}
            </label>
          )}
          <Button
            type="submit"
            disabled={pending}
            variant={
              DANGER.includes(to)
                ? "danger"
                : BACK.includes(to) || (to === "IN_PRINT" && status !== "PAID")
                  ? "secondary"
                  : "primary"
            }
            size="sm"
            className="self-start"
          >
            {label(status, to)}
          </Button>
        </form>
      ))}
    </div>
  );
}

export function NoteForm({ orderId, note }: { orderId: string; note: string | null }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(saveNoteAction, {});
  const id = useId();
  return (
    <form action={action} className="flex flex-col gap-2">
      <input type="hidden" name="orderId" value={orderId} />
      <label htmlFor={id} className="text-sm font-semibold">
        {t.admin.orders.internalNote}
      </label>
      <textarea
        id={id}
        name="note"
        defaultValue={note ?? ""}
        maxLength={2000}
        rows={3}
        className="rounded-control border-border-strong bg-surface text-fg border p-2"
      />
      <div className="flex items-center gap-3">
        <Button type="submit" size="sm" variant="secondary" disabled={pending}>
          {t.admin.orders.saveNote}
        </Button>
        <p role="status" className="text-fg-muted text-sm">
          {state.message}
        </p>
      </div>
    </form>
  );
}
