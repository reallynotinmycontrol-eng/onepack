"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

/** Re-renders the page every few seconds (for a while) until the webhook has created the order. */
export function AutoRefresh({
  everyMs = 2000,
  maxTries = 30,
  slowMessage,
}: {
  everyMs?: number;
  maxTries?: number;
  slowMessage: string;
}) {
  const router = useRouter();
  const [tries, setTries] = useState(0);
  useEffect(() => {
    if (tries >= maxTries) return;
    const id = window.setTimeout(() => {
      setTries((n) => n + 1);
      router.refresh();
    }, everyMs);
    return () => window.clearTimeout(id);
  }, [tries, maxTries, everyMs, router]);
  return tries >= maxTries ? <p role="status">{slowMessage}</p> : null;
}
