import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";

const Reading = z.object({
  birth_date: z.string().nullable().describe("Date of birth on the ID as YYYY-MM-DD, or null if it cannot be read"),
  readable: z.boolean().describe("true if the photo shows an identity document whose date of birth can be read"),
  note: z.string().describe("One short sentence for the organizer, e.g. what was unclear"),
});
export type IdReading = z.infer<typeof Reading> & { matches: boolean | null; checked_at: string };

type Media = "image/jpeg" | "image/png" | "image/webp";

/**
 * Reads the date of birth on an ID photo with Claude and compares it with the date the player typed.
 * Advisory only: the organizer sees the result next to the registration and decides. Returns null when
 * no ANTHROPIC_API_KEY is set or the check fails, so registration never depends on it.
 */
export async function readIdPhoto(image: Buffer, mediaType: Media, typedBirthDate: string): Promise<IdReading | null> {
  if (!process.env.ANTHROPIC_API_KEY) return null;
  try {
    const client = new Anthropic();
    const res = await client.beta.messages.parse({
      model: "claude-opus-5-5",
      max_tokens: 2000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low", format: betaZodOutputFormat(Reading) },
      messages: [{
        role: "user",
        content: [
          { type: "image", source: { type: "base64", media_type: mediaType, data: image.toString("base64") } },
          { type: "text", text: "A badminton tournament needs the player's date of birth to check an age category. Read the date of birth printed on this identity document. If it is not an ID or the date is not legible, say so." },
        ],
      }],
    });
    const r = res.parsed_output;
    if (res.stop_reason === "refusal" || !r) return null;
    return { ...r, matches: r.birth_date ? r.birth_date === typedBirthDate : null, checked_at: new Date().toISOString() };
  } catch (e) {
    console.error("ID photo check failed", e);
    return null;
  }
}
