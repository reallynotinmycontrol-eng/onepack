"use client";

import type { ComponentProps } from "react";

/** A select that submits its form on change. Without JavaScript the form's own button does it. */
export function AutoSubmitSelect(props: ComponentProps<"select">) {
  return <select {...props} onChange={(e) => e.currentTarget.form?.requestSubmit()} />;
}

/** Radio that submits its form on change (same fallback). */
export function AutoSubmitRadio(props: Omit<ComponentProps<"input">, "type">) {
  return <input type="radio" {...props} onChange={(e) => e.currentTarget.form?.requestSubmit()} />;
}
