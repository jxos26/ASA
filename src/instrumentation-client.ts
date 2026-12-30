import * as Sentry from "@sentry/nextjs";
import { sentryOptions } from "./sentry-options";

// Browser error reporting (Next.js loads this in every page). See sentry-options.ts.
Sentry.init(sentryOptions);

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
