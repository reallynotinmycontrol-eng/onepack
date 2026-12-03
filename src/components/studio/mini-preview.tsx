"use client";

import { useEffect, useRef } from "react";
import { t } from "@/content/strings";
import type { Side } from "@/lib/studio/geometry";

/**
 * On phones and tablets the editing controls are far below the editor. While the editor
 * is off screen, this small live copy of the side being edited floats at the top right,
 * so the customer sees what they change. Tapping it goes back to the editor.
 */
export function MiniPreview({
  side,
  sideName,
  renderSide,
  renderTick,
  garmentHex,
  aspect,
  onOpen,
}: {
  side: Side;
  sideName: string;
  renderSide: (s: Side, multiplier?: number) => HTMLCanvasElement | null;
  renderTick: number;
  garmentHex: string;
  /** Width / height of the print area. */
  aspect: number;
  onOpen: () => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const id = window.setTimeout(() => {
      const src = renderSide(side, 0.4);
      const c = canvas.current;
      if (!src || !c) return;
      c.width = src.width;
      c.height = src.height;
      c.getContext("2d")?.drawImage(src, 0, 0);
    }, 80);
    return () => window.clearTimeout(id);
  }, [side, renderSide, renderTick]);

  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={t.studio.backToEditor(sideName)}
      data-testid="studio-mini-preview"
      className="rounded-card border-border bg-surface shadow-card fixed right-2 z-40 flex w-20 flex-col items-center gap-1 border p-1.5 lg:hidden"
      style={{ top: "max(0.75rem, env(safe-area-inset-top))" }}
    >
      <span
        className="rounded-card block w-full overflow-hidden"
        style={{ aspectRatio: String(aspect), backgroundColor: garmentHex }}
      >
        <canvas ref={canvas} aria-hidden className="block size-full" />
      </span>
      <span className="text-fg text-xs font-semibold">{sideName}</span>
    </button>
  );
}
