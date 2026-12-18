import { PR_PROMPT } from "./prompts/pr";
import type { ChannelKey } from "@/db/schema";

/** Starting briefs, copied from the owner's own channel instructions. Editable in the UI. */
export const CHANNEL_DEFAULTS: Record<ChannelKey, { name: { kk: string; ru: string }; icon: string; account: string; profileUrl: string; prompt: string }> = {
  threads: {
    name: { kk: "Тредс", ru: "Threads" },
    icon: "🧵",
    account: "@qanysh.academy.almaty",
    profileUrl: "https://www.threads.net/@qanysh.academy.almaty",
    prompt: `TARGET THREADS ACCOUNT
Primary account: @qanysh.academy.almaty
Threads profile: https://www.threads.net/@qanysh.academy.almaty
This is the primary account the entire AI Threads Manager must work with.

CONTENT STRATEGY
All content generation must be designed specifically for @qanysh.academy.almaty.
- Understand the account's identity and target audience.
- Maintain its existing communication style.
- Generate relevant educational and engaging Threads posts.
- Suggest topics that attract the right audience.
- Create content that builds credibility and audience trust.
- Avoid irrelevant generic posts.
- Develop a consistent content strategy.
- Do not assume the account's niche from its username alone.

ANALYTICS
Provide: content audit, best-performing topics, engagement analysis, content gaps, audience insights where available, niche trends, growth recommendations.
Clearly distinguish between verified account data, publicly observable information, and AI-generated assumptions.

IMPORTANT
Do not create generic content. Every recommendation, generated post, content calendar and report must be relevant to @qanysh.academy.almaty.`,
  },
  pr: {
    name: { kk: "PR бөлімі", ru: "PR" },
    icon: "📣",
    account: "Qanysh Academy: Астана, Алматы, Онлайн ЕНТ, общий бренд",
    profileUrl: "",
    prompt: PR_PROMPT,
  },
};

export const CHANNELS: ChannelKey[] = ["threads", "pr"];
