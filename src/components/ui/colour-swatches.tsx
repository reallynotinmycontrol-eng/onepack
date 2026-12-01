import { cn } from "@/lib/cn";
import { mostReadable } from "@/lib/color";

export interface SwatchColour {
  code: string;
  name: string;
  hex: string;
}

/**
 * Garment colour picker built on native radio buttons, so it works with the
 * keyboard (arrow keys), screen readers and without JavaScript.
 */
export function ColourSwatches({
  name,
  legend,
  colours,
  defaultValue,
  value,
  onValueChange,
  size = "md",
}: {
  name: string;
  legend: string;
  colours: readonly SwatchColour[];
  defaultValue?: string;
  /** Controlled mode (used inside client components). */
  value?: string;
  onValueChange?: (code: string) => void;
  size?: "sm" | "md";
}) {
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-semibold">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {colours.map((c) => (
          <label key={c.code} className="relative cursor-pointer" title={c.name}>
            <input
              type="radio"
              name={name}
              value={c.code}
              {...(value !== undefined
                ? { checked: c.code === value, onChange: () => onValueChange?.(c.code) }
                : { defaultChecked: c.code === defaultValue })}
              className="peer sr-only"
            />
            <span
              aria-hidden="true"
              className={cn(
                "border-border-strong flex items-center justify-center rounded-full border-2",
                "peer-checked:ring-primary peer-checked:ring-offset-bg peer-checked:ring-2 peer-checked:ring-offset-2",
                "peer-focus-visible:outline-focus peer-focus-visible:outline-3 peer-focus-visible:outline-offset-4",
                "[&>svg]:invisible peer-checked:[&>svg]:visible",
                size === "md" ? "size-10" : "size-8",
              )}
              style={{ backgroundColor: c.hex }}
            >
              <svg
                viewBox="0 0 16 16"
                className="size-4"
                fill="none"
                stroke={mostReadable(c.hex)}
                strokeWidth="2.5"
              >
                <path d="M3 8.5l3.2 3L13 4.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>
            <span className="sr-only">{c.name}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
