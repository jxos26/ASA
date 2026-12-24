import "server-only";

/**
 * Cloudflare Turnstile: proves a person (not a bot) sent a public form.
 * Without TURNSTILE_SECRET_KEY the check is skipped only in development; in production the form is refused.
 */
export async function isHuman(token: string, ip: string | null): Promise<boolean> {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) return process.env.NODE_ENV !== "production";
  const body = new URLSearchParams({ secret, response: token });
  if (ip) body.set("remoteip", ip);
  try {
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body, signal: AbortSignal.timeout(8000) });
    return Boolean(((await res.json()) as { success?: boolean }).success);
  } catch (e) {
    console.error("Turnstile check failed", e);
    return false;
  }
}
