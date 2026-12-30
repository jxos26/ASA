import * as Sentry from "@sentry/nextjs";
import { sentryOptions } from "./sentry-options";

// Server-side error reporting (Next.js loads this at start-up). See sentry-options.ts.
export function register() {
  Sentry.init(sentryOptions);
}

// errors while rendering pages, in server actions and route handlers
export const onRequestError = Sentry.captureRequestError;
