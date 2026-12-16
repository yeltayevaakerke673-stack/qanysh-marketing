import { z } from "zod";
import type { CompositionConfig } from "./types";

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const offset = z.object({ dx: z.number().min(-1200).max(1200), dy: z.number().min(-2000).max(2000), scale: z.number().min(0.4).max(2) });
const text = z.string().max(600);

export const ConfigSchema = z.object({
  format: z.enum(["post", "story"]),
  layout: z.enum(["hero", "split", "achievements", "bold"]),
  colors: z.object({ bg: hex, primary: hex, accent: hex, text: hex, ctaText: hex }),
  texts: z.object({ headline: text, subheadline: text, body: text, cta: text, brand: text, tagline: text, location: text }),
  headlineSize: z.number().min(36).max(140),
  backgroundAssetId: z.number().int().nullable(),
  overlay: z.number().min(0).max(0.9),
  showLogo: z.boolean(),
  logoAssetId: z.number().int().nullable(),
  photoAssetIds: z.array(z.number().int()).max(4),
  achievementIds: z.array(z.number().int()).max(4),
  offsets: z.partialRecord(z.enum(["logo", "headline", "subheadline", "body", "photos", "cta", "footer"]), offset),
});

export function parseConfig(input: unknown): { ok: true; config: CompositionConfig } | { ok: false; error: string } {
  const r = ConfigSchema.safeParse(input);
  if (!r.success) return { ok: false, error: r.error.message };
  return { ok: true, config: r.data as CompositionConfig };
}
