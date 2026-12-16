import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { z } from "zod";
import { env, requireConfigured } from "@/lib/env";

let client: Anthropic | null = null;
function getClient() {
  requireConfigured("llm");
  client ??= new Anthropic({ apiKey: env.anthropic.apiKey });
  return client;
}

export type ImageInput = { mime: "image/png" | "image/jpeg" | "image/webp" | "image/gif"; data: Buffer };

/**
 * One structured call to Claude. Output is validated against the zod schema.
 * Server-side refusal fallbacks are enabled ("default" routing).
 */
export async function structured<S extends z.ZodType>(opts: {
  schema: S;
  system: string;
  prompt: string;
  images?: ImageInput[];
  effort?: "low" | "medium" | "high";
  maxTokens?: number;
}): Promise<z.infer<S>> {
  const c = getClient();
  const content: Anthropic.Beta.BetaContentBlockParam[] = [
    ...(opts.images ?? []).map(
      (img) =>
        ({
          type: "image",
          source: { type: "base64", media_type: img.mime, data: img.data.toString("base64") },
        }) as Anthropic.Beta.BetaImageBlockParam,
    ),
    { type: "text", text: opts.prompt },
  ];
  const res = await c.beta.messages.parse({
    model: env.anthropic.model,
    max_tokens: opts.maxTokens ?? 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    system: opts.system,
    messages: [{ role: "user", content }],
    output_config: { effort: opts.effort ?? "medium", format: betaZodOutputFormat(opts.schema) },
  });
  if (res.stop_reason === "refusal") throw new Error("AI declined this request.");
  if (res.stop_reason === "max_tokens") throw new Error("AI response was cut off (max_tokens).");
  if (res.parsed_output == null) throw new Error("AI returned an invalid response.");
  return res.parsed_output as z.infer<S>;
}

/** Shared rules for every analyst prompt. */
export const FACT_RULES = `
Rules:
- Use ONLY the numbers given in the DATA block. Never invent metrics, benchmarks, or results.
- If a metric is missing or null, say it is not available; do not estimate it.
- Separate facts (directly from DATA) from assumptions/recommendations. Label each item's kind.
- Money is in the account currency given in DATA.
- You only RECOMMEND. You cannot pause, launch or change budgets; the owner decides in the UI.
- Write in the language requested (kk = Kazakh, ru = Russian). Ad copy for creatives is always Russian.
`.trim();
