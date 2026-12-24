import "server-only";
import { Resend } from "resend";

/** Sends a plain email through Resend. Without RESEND_API_KEY nothing is sent (the caller is told). */
export async function sendEmail(to: string, subject: string, text: string): Promise<boolean> {
  const key = process.env.RESEND_API_KEY, from = process.env.EMAIL_FROM;
  if (!key || !from || !to) return false;
  const { error } = await new Resend(key).emails.send({ from, to, subject, text });
  if (error) console.error("Email not sent", error);
  return !error;
}
