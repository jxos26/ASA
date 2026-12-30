// Sentry error reporting: the same settings in the browser and on the server. Off until NEXT_PUBLIC_SENTRY_DSN is set.
// Privacy: no IP addresses, cookies or form contents are sent (players include children), and no screen recording.
export const sentryOptions = {
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
  enabled: !!process.env.NEXT_PUBLIC_SENTRY_DSN,
  environment: process.env.NEXT_PUBLIC_VERCEL_ENV ?? process.env.VERCEL_ENV ?? "development",
  sendDefaultPii: false,
  tracesSampleRate: 0.1,          // a sample of page speed measurements; every error is always sent
};
