import "server-only";
import sharp from "sharp";
import { env, requireConfigured } from "@/lib/env";

/**
 * Background image generation (OpenAI Images API). The prompt always forbids text:
 * all words on a creative are rendered separately by the composition engine, so spelling is exact.
 */
export const NO_TEXT_SUFFIX =
  " Absolutely no text, letters, numbers, words, logos, watermarks or signage anywhere in the image. Leave calm, uncluttered space for a headline.";

export async function generateBackground(prompt: string, format: "post" | "story"): Promise<{ data: Buffer; width: number; height: number }> {
  requireConfigured("image");
  const res = await fetch("https://api.openai.com/v1/images/generations", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.image.openaiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model: env.image.model, prompt: prompt + NO_TEXT_SUFFIX, size: "1024x1536", n: 1 }),
  });
  const json = (await res.json()) as { data?: { b64_json?: string; url?: string }[]; error?: { message: string } };
  if (!res.ok || json.error) throw new Error(json.error?.message ?? `Image API HTTP ${res.status}`);
  const item = json.data?.[0];
  let raw: Buffer;
  if (item?.b64_json) raw = Buffer.from(item.b64_json, "base64");
  else if (item?.url) raw = Buffer.from(await (await fetch(item.url)).arrayBuffer());
  else throw new Error("Image API returned no image");
  // Each format gets its own crop of a separately generated image (never stretched).
  const [width, height] = format === "post" ? [1080, 1350] : [1080, 1920];
  const data = await sharp(raw).resize(width, height, { fit: "cover", position: "attention" }).png().toBuffer();
  return { data, width, height };
}
