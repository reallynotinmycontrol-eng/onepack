"use client";

import { useActionState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import type { FormState } from "@/lib/admin/catalogue-actions";
import { cn } from "@/lib/cn";

/** A server-action form with a submit button and a status line (success or error). */
export function ActionForm({
  action,
  submitLabel,
  children,
  className,
}: {
  action: (prev: FormState, form: FormData) => Promise<FormState>;
  submitLabel: string;
  children: ReactNode;
  className?: string;
}) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(action, {});
  return (
    <form action={formAction} className={cn("flex flex-col gap-3", className)}>
      {children}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" size="sm" disabled={pending}>
          {submitLabel}
        </Button>
        <p role="status" className={cn("text-sm", state.ok ? "text-success" : "text-danger")}>
          {state.message}
        </p>
      </div>
    </form>
  );
}

/** Small labelled inputs for dense admin forms. */
export function AdminInput({
  label,
  className,
  ...props
}: React.ComponentProps<"input"> & { label: string }) {
  return (
    <label className={cn("flex flex-col gap-1 text-sm font-semibold", className)}>
      {label}
      <input
        {...props}
        className="rounded-control border-border-strong bg-surface text-fg h-10 border px-3 font-normal"
      />
    </label>
  );
}

export function AdminCheckbox({ label, ...props }: React.ComponentProps<"input"> & { label: string }) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" {...props} className="accent-primary size-4" />
      {label}
    </label>
  );
}

export function AdminTextarea({ label, ...props }: React.ComponentProps<"textarea"> & { label: string }) {
  return (
    <label className="flex flex-col gap-1 text-sm font-semibold">
      {label}
      <textarea
        {...props}
        className="rounded-control border-border-strong bg-surface text-fg border p-2 font-normal"
      />
    </label>
  );
}
