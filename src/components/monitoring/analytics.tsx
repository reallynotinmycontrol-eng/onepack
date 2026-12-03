"use client";

import { useEffect } from "react";

const DOMAIN = process.env.NEXT_PUBLIC_PLAUSIBLE_DOMAIN;
const SRC = process.env.NEXT_PUBLIC_PLAUSIBLE_SRC || "https://plausible.io/js/script.js";

/**
 * Plausible visit statistics: no cookies, no personal data (privacy policy). Loaded only on
 * the shop's own domain, so staging and local test visits aren't counted, and never in the
 * admin (it isn't in the admin layout). Plausible follows client-side page changes itself.
 */
export function Analytics() {
  useEffect(() => {
    if (!DOMAIN || window.location.hostname !== DOMAIN) return;
    if (document.querySelector("script[data-domain]")) return;
    const s = document.createElement("script");
    s.defer = true;
    s.src = SRC;
    s.dataset.domain = DOMAIN;
    document.head.appendChild(s);
  }, []);
  return null;
}
