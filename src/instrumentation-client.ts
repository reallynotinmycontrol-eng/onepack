/**
 * Browser error monitoring. NEXT_PUBLIC_SENTRY_DSN is fixed at build time (one image serves
 * staging and production), so the environment comes from the hostname. Loaded after the page,
 * in its own chunk, and only when a DSN was built in.
 */
const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;

if (dsn) {
  void Promise.all([
    import("@sentry/nextjs"),
    import("./lib/monitoring/sentry"),
    import("./lib/monitoring/scrub"),
  ]).then(([Sentry, { sentryOptions }, { environmentForHost }]) => {
    Sentry.init(sentryOptions(dsn, environmentForHost(window.location.hostname)));
  });
}
