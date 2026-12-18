import "server-only";
import { z } from "zod";
import { structured, FACT_RULES, type ImageInput } from "@/lib/integrations/llm";
import type { Facts } from "./facts";
import type { Lang } from "@/lib/i18n";

const BUSINESS = `Business: Qanysh Olympiad Academy — olympiad mathematics for grades 2–6 in Almaty, Kazakhstan,
located near schools №90 and №147. Customers are parents. Main conversion: sign-up for a trial lesson.`;

const kind = z.enum(["fact", "assumption"]);

/* ───────── AI Target Analyst ───────── */

export const TargetAnalysisSchema = z.object({
  summary: z.string(),
  answers: z.array(
    z.object({
      question: z.enum(["best_campaign", "wasting_budget", "best_audience", "what_to_pause", "what_to_scale", "audiences_to_test", "budget_strategy"]),
      answer: z.string(),
      kind,
      entities: z.array(z.string()),
    }),
  ),
  proposals: z.array(
    z.object({
      level: z.enum(["campaign", "adset", "ad"]),
      metaId: z.string(),
      name: z.string(),
      action: z.enum(["pause", "activate", "set_daily_budget"]),
      newDailyBudget: z.number().nullable(),
      reason: z.string(),
    }),
  ),
});

export async function runTargetAnalysis(facts: Facts, lang: Lang) {
  return structured({
    schema: TargetAnalysisSchema,
    system: `You are a senior performance marketer analysing Meta Ads for a local education business.\n${BUSINESS}\n${FACT_RULES}`,
    prompt: `Language: ${lang}.
Answer each of these questions using the DATA (one answer per question key):
best_campaign, wasting_budget (spends but no results), best_audience, what_to_pause, what_to_scale, audiences_to_test, budget_strategy.
"ruleVerdict" on each ad is a deterministic rule result; you may agree or disagree but say why.
Proposals: only for entities present in DATA with their exact metaId. Budget proposals only for campaigns/adsets, in account currency.
Proposals are suggestions; the owner must confirm each in the UI. If the data is insufficient, return no proposals and explain.

DATA:
${JSON.stringify({ period: facts.period, currency: facts.currency, dataAvailability: facts.dataAvailability, adTotals: facts.adTotals, kpis: facts.kpis, campaigns: facts.campaigns, adsets: facts.adsets, ads: facts.ads, audienceBreakdowns: facts.audienceBreakdowns, salesByCampaign: facts.salesByCampaign })}`,
  });
}

/* ───────── Creative brief generator ───────── */

const copyBlock = z.object({
  headline: z.string(),
  subheadline: z.string(),
  body: z.string(),
  cta: z.string(),
  layout: z.enum(["hero", "split", "achievements", "bold"]),
  backgroundPrompt: z.string(),
});

export const CreativeBriefSchema = z.object({
  title: z.string(),
  audience: z.string(),
  pain: z.string(),
  hypothesis: z.string(),
  keyIdea: z.string(),
  visualConcept: z.string(),
  post: copyBlock,
  story: copyBlock,
  usesAchievements: z.boolean(),
  basedOnData: z.string(),
});

export async function runCreativeBrief(input: {
  idea: string;
  lang: Lang;
  verifiedAchievements: { name: string; grade: string | null; result: string }[];
  pastCreatives: Facts["creatives"];
  igIdeas: Facts["instagramIdeas"];
}) {
  return structured({
    schema: CreativeBriefSchema,
    effort: "high",
    system: `You are a performance creative strategist and copywriter for Meta Ads (Facebook/Instagram).
${BUSINESS}
Every creative must follow this structure: ЦА (target audience), Боль (pain), Маркетинговая гипотеза, Текст на креативе, Визуальная концепция, Главная мысль.
${FACT_RULES}
Creative rules:
- Ad copy (headline, subheadline, body, cta) is in RUSSIAN, short, concrete, readable on a phone. Headline ≤ 60 characters. CTA ≤ 32 characters.
- Do not use emoji in on-image text.
- POST (1080×1350) and STORY (1080×1920) are separate compositions: adapt the copy length and layout to each format (story: fewer words, bigger type, CTA at the bottom).
- Never invent student names, results, statistics, prices or guarantees. Use achievements ONLY from the verified list given. If none are given, do not mention specific achievements and set usesAchievements=false.
- backgroundPrompt: an English prompt for an image model to create a background photo/illustration with NO text, matching the visual concept and leaving space for text.
- Strategy fields (audience, pain, hypothesis, keyIdea, visualConcept, basedOnData) are written in the requested language.
- basedOnData: explain which past results (from DATA) informed this brief, or say that there is no performance data yet.`,
    prompt: `Language for strategy fields: ${input.lang}.
User input (audience / pain / hypothesis / idea):
"""${input.idea}"""

DATA:
${JSON.stringify({ verifiedAchievements: input.verifiedAchievements, pastCreativePerformance: input.pastCreatives, instagramIdeas: input.igIdeas })}`,
  });
}

/* ───────── Instagram account analyzer ───────── */

const section = z.object({ text: z.string(), basis: z.enum(["profile_api", "captions", "screenshots", "insufficient_data"]) });

export const IgAnalysisSchema = z.object({
  positioning: section,
  offering: section,
  contentStrategy: section,
  reelsStrategy: section,
  postTopics: section,
  visualStyle: section,
  offers: section,
  cta: section,
  engagement: section,
  strengths: section,
  weaknesses: section,
  uniqueTactics: section,
  ideasToAdapt: section,
  ideas: z.array(z.object({ idea: z.string(), howToAdaptForQanysh: z.string() })),
  scores: z.object({
    content: z.number().int().min(1).max(10).nullable(),
    visual: z.number().int().min(1).max(10).nullable(),
    offer: z.number().int().min(1).max(10).nullable(),
  }),
  limitations: z.string(),
});

export async function runIgAnalysis(input: { lang: Lang; account: Record<string, unknown>; media: Record<string, unknown>[]; screenshots: ImageInput[] }) {
  return structured({
    schema: IgAnalysisSchema,
    effort: "high",
    system: `You analyse Instagram accounts of competitors and references for a marketing team.
${BUSINESS}
${FACT_RULES}
Instagram rules:
- Data from the API is public basics only (profile fields, captions, media types, like/comment counts if visible). Reach, saves, shares, stories and audience demographics are NOT available — never state them.
- Screenshots provided by the user may show more; mark such conclusions with basis "screenshots".
- Visual style can only be judged from screenshots; without screenshots set basis "insufficient_data" for visualStyle and give scores.visual = null.
- Engagement: you may compute averages of like/comment counts from the media list; say the sample size.`,
    prompt: `Language: ${input.lang}.
Analyse this account in 13 sections, then list concrete ideas Qanysh Olympiad Academy can adapt, and scores (null when not judgeable).

PROFILE (API): ${JSON.stringify(input.account)}
RECENT MEDIA (API, up to 30): ${JSON.stringify(input.media)}
Screenshots attached: ${input.screenshots.length}`,
    images: input.screenshots,
  });
}

/* ───────── Marketing analyst / reports ───────── */

export const ReportSchema = z.object({
  summary: z.string(),
  facts: z.array(z.string()),
  wins: z.array(z.object({ text: z.string(), kind })),
  problems: z.array(z.object({ text: z.string(), kind })),
  recommendations: z.array(z.object({ text: z.string(), kind })),
  hypotheses: z.array(z.object({ audience: z.string(), pain: z.string(), hypothesis: z.string(), formats: z.array(z.enum(["post", "story"])) })),
  answers: z.object({
    spent: z.string(),
    leads: z.string(),
    sales: z.string(),
    revenue: z.string(),
    bestCampaignBySales: z.string(),
    bestCreative: z.string(),
    bestAudience: z.string(),
    usefulInstagramIdeas: z.string(),
    progress: z.string(),
    nextSteps: z.string(),
  }),
});

export async function runReport(facts: Facts, period: string, lang: Lang) {
  return structured({
    schema: ReportSchema,
    effort: "high",
    system: `You are the marketing analyst of the business. You combine Meta Ads, creatives, leads, sales, revenue and Instagram research into one report.
${BUSINESS}
${FACT_RULES}`,
    prompt: `Language: ${lang}. Report type: ${period}.
Write a concise report. "facts" must be plain statements of numbers from DATA. Put interpretations in wins/problems/recommendations with kind=fact or kind=assumption.
Answer the 10 key questions in "answers"; if data is missing for one, say exactly which source is missing.
Suggest up to 3 new marketing hypotheses based on what worked (POST and STORY).

DATA:
${JSON.stringify(facts)}`,
  });
}

/* ───────── Channel ideas (Threads, PR, general) ───────── */

export const ChannelIdeasSchema = z.object({
  items: z.array(
    z.object({
      kind: z.enum(["idea", "draft"]),
      title: z.string(),
      body: z.string(),
      basis: z.enum(["owner_data", "assumption"]),
    }),
  ),
  dataGaps: z.array(z.string()),
});

export async function runChannelIdeas(input: {
  lang: Lang;
  channelName: string;
  account: string | null;
  ownerPrompt: string;
  ownerData: string;
  request: string;
}) {
  return structured({
    schema: ChannelIdeasSchema,
    effort: "medium",
    maxTokens: 12000,
    system: `You are the content assistant for one channel of a marketing team.
${BUSINESS}
${FACT_RULES}
Channel rules:
- The OWNER PROMPT below is the owner's own standing brief for this channel. Follow it, except where it conflicts with the rules above.
- OWNER DATA is text the owner pasted (posts, stats, notes). It is not verified by any API. Mark an item basis "owner_data" only when it is directly grounded in OWNER DATA; otherwise "assumption".
- No account API is connected: you cannot read the account yourself. Never claim to have inspected the profile, posts or metrics beyond OWNER DATA.
- Do not invent student names, results, achievements, quotes or numbers. Use placeholders like [ученик], [результат] where real data is needed.
- List in dataGaps what real data would make the content better.
- Write titles and notes in the UI language requested; write post drafts in the language the account uses in OWNER DATA, or Russian if unknown.`,
    prompt: `UI language: ${input.lang}
Channel: ${input.channelName}${input.account ? ` (${input.account})` : ""}

OWNER PROMPT:
"""
${input.ownerPrompt.slice(0, 60000) || "(empty)"}
"""

OWNER DATA:
"""
${input.ownerData.slice(0, 40000) || "(none)"}
"""

Task: ${input.request}`,
  });
}
