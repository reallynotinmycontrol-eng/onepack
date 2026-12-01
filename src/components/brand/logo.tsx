import { cn } from "@/lib/cn";

/**
 * Text wordmark. TODO(onepac): replace with the vector logo (SVG) if OnePac has one.
 * The middle dot is decorative; screen readers get the plain name.
 */
export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("font-display text-primary text-2xl tracking-tight", className)}>
      <span aria-hidden="true">
        ONE<span className="text-focus">·</span>PAC
      </span>
      <span className="sr-only">OnePac</span>
    </span>
  );
}
