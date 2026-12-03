"use client";

import { useEffect, useState, type RefObject } from "react";

/**
 * Whether an element is on screen (or within `margin` of it). With `once`, it stays true
 * after the first time. Without IntersectionObserver, it's always true.
 */
export function useInView(ref: RefObject<Element | null>, margin = "0px", once = false): boolean {
  const supported = typeof IntersectionObserver !== "undefined";
  const [inView, setInView] = useState(!supported);
  useEffect(() => {
    const el = ref.current;
    if (!el || !supported) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        setInView(entry.isIntersecting);
        if (entry.isIntersecting && once) io.disconnect();
      },
      { rootMargin: margin },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [ref, margin, once, supported]);
  return inView;
}
