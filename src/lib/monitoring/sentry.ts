/**
 * Shared Sentry settings for the server and the browser. Off unless a DSN is set.
 * No performance tracing or session replay: errors only (cost and privacy).
 */
import { scrubBreadcrumb, scrubEvent } from "./scrub";

export function sentryOptions(dsn: string, environment: string) {
  return {
    dsn,
    environment,
    release: process.env.NEXT_PUBLIC_SENTRY_RELEASE || undefined,
    sendDefaultPii: false,
    tracesSampleRate: 0,
    // Noise from browser extensions and aborted navigations, not our code.
    ignoreErrors: ["ResizeObserver loop", "NEXT_REDIRECT", "NEXT_NOT_FOUND", "AbortError"],
    beforeSend: scrubEvent,
    beforeBreadcrumb: scrubBreadcrumb,
  };
}
