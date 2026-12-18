import {
  pgTable,
  text,
  integer,
  bigint,
  boolean,
  timestamp,
  date,
  jsonb,
  numeric,
  serial,
  uniqueIndex,
  index,
  customType,
} from "drizzle-orm/pg-core";

const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType() {
    return "bytea";
  },
});

const money = (name: string) => numeric(name, { precision: 14, scale: 2, mode: "number" });

/** Two workspaces: "demo" (mock data, always labelled) and "live" (real sources only). */
export const workspaces = pgTable("workspaces", {
  id: serial("id").primaryKey(),
  mode: text("mode").$type<"demo" | "live">().notNull().unique(),
  currency: text("currency").notNull().default("KZT"),
  timezone: text("timezone").notNull().default("Asia/Almaty"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  email: text("email").notNull().unique(),
  name: text("name"),
  role: text("role").$type<"owner" | "editor" | "viewer">().notNull().default("viewer"),
  lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
});

/** Integration status + last sync. Secrets are NOT stored here: they live in env vars. */
export const integrations = pgTable(
  "integrations",
  {
    id: serial("id").primaryKey(),
    workspaceId: integer("workspace_id").notNull().references(() => workspaces.id),
    kind: text("kind").$type<"meta_ads" | "instagram" | "google_sheets" | "sheet_daily" | "figma" | "llm" | "image">().notNull(),
    settings: jsonb("settings").$type<Record<string, unknown>>().notNull().default({}),
    lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
    lastError: text("last_error"),
  },
  (t) => [uniqueIndex("integrations_ws_kind").on(t.workspaceId, t.kind)],
);

export const syncRuns = pgTable("sync_runs", {
  id: serial("id").primaryKey(),
  workspaceId: integer("workspace_id").notNull().references(() => workspaces.id),
  kind: text("kind").notNull(),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
  status: text("status").$type<"running" | "ok" | "error">().notNull().default("running"),
  rows: integer("rows").notNull().default(0),
  message: text("message"),
});

/* ───────────────────────────── Meta Ads ───────────────────────────── */

export const adCampaigns = pgTable(
  "ad_campaigns",
  {
    id: serial("id").primaryKey(),
    workspaceId: integer("workspace_id").notNull().references(() => workspaces.id),
    metaId: text("meta_id").notNull(),
    name: text("name").notNull(),
    objective: text("objective"),
    status: text("status"),
    effectiveStatus: text("effective_status"),
    dailyBudget: money("daily_budget"),
    lifetimeBudget: money("lifetime_budget"),
    createdTime: timestamp("created_time", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("ad_campaigns_ws_meta").on(t.workspaceId, t.metaId)],
);

export const adSets = pgTable(
  "ad_sets",
  {
    id: serial("id").primaryKey(),
    workspaceId: integer("workspace_id").notNull().references(() => workspaces.id),
    metaId: text("meta_id").notNull(),
    campaignMetaId: text("campaign_meta_id").notNull(),
    name: text("name").notNull(),
    status: text("status"),
    effectiveStatus: text("effective_status"),
    dailyBudget: money("daily_budget"),
    lifetimeBudget: money("lifetime_budget"),
    optimizationGoal: text("optimization_goal"),
    targeting: jsonb("targeting").$type<Record<string, unknown>>(),
    audienceLabel: text("audience_label"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("ad_sets_ws_meta").on(t.workspaceId, t.metaId)],
);

export const ads = pgTable(
  "ads",
  {
    id: serial("id").primaryKey(),
    workspaceId: integer("workspace_id").notNull().references(() => workspaces.id),
    metaId: text("meta_id").notNull(),
    adsetMetaId: text("adset_meta_id").notNull(),
    campaignMetaId: text("campaign_meta_id").notNull(),
    name: text("name").notNull(),
    status: text("status"),
    effectiveStatus: text("effective_status"),
    metaCreativeId: text("meta_creative_id"),
    thumbnailUrl: text("thumbnail_url"),
    /** Link to a Creative Studio creative (set manually in the UI). */
    creativeId: integer("creative_id"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("ads_ws_meta").on(t.workspaceId, t.metaId)],
);

/** Daily insights at ad level (campaign / adset totals are aggregated from these). */
export const adInsightsDaily = pgTable(
  "ad_insights_daily",
  {
    id: serial("id").primaryKey(),
    workspaceId: integer("workspace_id").notNull().references(() => workspaces.id),
    date: date("date").notNull(),
    adMetaId: text("ad_meta_id").notNull(),
    adsetMetaId: text("adset_meta_id").notNull(),
    campaignMetaId: text("campaign_meta_id").notNull(),
    spend: money("spend").notNull().default(0),
    impressions: bigint("impressions", { mode: "number" }).notNull().default(0),
    reach: bigint("reach", { mode: "number" }).notNull().default(0),
    clicks: bigint("clicks", { mode: "number" }).notNull().default(0),
    linkClicks: bigint("link_clicks", { mode: "number" }).notNull().default(0),
    leads: integer("leads").notNull().default(0),
    purchases: integer("purchases").notNull().default(0),
    purchaseValue: money("purchase_value").notNull().default(0),
    raw: jsonb("raw").$type<Record<string, unknown>>(),
  },
  (t) => [
    uniqueIndex("ad_insights_unique").on(t.workspaceId, t.date, t.adMetaId),
    index("ad_insights_ws_date").on(t.workspaceId, t.date),
  ],
);

/** Lifetime totals per ad from Meta (all time), used to study what worked before. */
export const adHistory = pgTable(
  "ad_history",
  {
    id: serial("id").primaryKey(),
    workspaceId: integer("workspace_id").notNull().references(() => workspaces.id),
    adMetaId: text("ad_meta_id").notNull(),
    name: text("name").notNull(),
    campaignName: text("campaign_name"),
    adsetName: text("adset_name"),
    objectType: text("object_type"),
    imageUrl: text("image_url"),
    title: text("title"),
    body: text("body"),
    dateStart: date("date_start"),
    dateStop: date("date_stop"),
    spend: money("spend").notNull().default(0),
    impressions: bigint("impressions", { mode: "number" }).notNull().default(0),
    clicks: bigint("clicks", { mode: "number" }).notNull().default(0),
    leads: integer("leads").notNull().default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("ad_history_ws_ad").on(t.workspaceId, t.adMetaId)],
);

/** Audience breakdowns (age / gender / platform) per adset and day. */
export const adInsightsBreakdowns = pgTable(
  "ad_insights_breakdowns",
  {
    id: serial("id").primaryKey(),
    workspaceId: integer("workspace_id").notNull().references(() => workspaces.id),
    date: date("date").notNull(),
    adsetMetaId: text("adset_meta_id").notNull(),
    breakdown: text("breakdown").$type<"age" | "gender" | "publisher_platform">().notNull(),
    value: text("value").notNull(),
    spend: money("spend").notNull().default(0),
    impressions: bigint("impressions", { mode: "number" }).notNull().default(0),
    clicks: bigint("clicks", { mode: "number" }).notNull().default(0),
    leads: integer("leads").notNull().default(0),
  },
  (t) => [uniqueIndex("ad_breakdowns_unique").on(t.workspaceId, t.date, t.adsetMetaId, t.breakdown, t.value)],
);

/** Pause / activate / budget change requests. Executed only after explicit owner confirmation. */
export const actionRequests = pgTable("action_requests", {
  id: serial("id").primaryKey(),
  workspaceId: integer("workspace_id").notNull().references(() => workspaces.id),
  source: text("source").$type<"ai" | "user">().notNull(),
  level: text("level").$type<"campaign" | "adset" | "ad">().notNull(),
  targetMetaId: text("target_meta_id").notNull(),
  targetName: text("target_name").notNull(),
  action: text("action").$type<"pause" | "activate" | "set_daily_budget">().notNull(),
  newDailyBudget: money("new_daily_budget"),
  reason: text("reason"),
  status: text("status")
    .$type<"pending" | "rejected" | "executed" | "failed">()
    .notNull()
    .default("pending"),
  decidedBy: text("decided_by"),
  decidedAt: timestamp("decided_at", { withTimezone: true }),
  result: text("result"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/* ───────────────────────────── Creative Studio ───────────────────────────── */

export const assets = pgTable("assets", {
  id: serial("id").primaryKey(),
  workspaceId: integer("workspace_id").notNull().references(() => workspaces.id),
  kind: text("kind").$type<"logo" | "photo" | "background" | "screenshot" | "export">().notNull(),
  name: text("name").notNull(),
  mime: text("mime").notNull(),
  width: integer("width"),
  height: integer("height"),
  data: bytea("data").notNull(),
  source: text("source").$type<"upload" | "ai_generated" | "figma" | "brand_template">().notNull(),
  /** Student photos: must be true before the asset can be placed on a creative. */
  consentConfirmed: boolean("consent_confirmed").notNull().default(false),
  consentNote: text("consent_note"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const brandKits = pgTable("brand_kits", {
  id: serial("id").primaryKey(),
  workspaceId: integer("workspace_id").notNull().references(() => workspaces.id),
  name: text("name").notNull(),
  colors: jsonb("colors")
    .$type<{ primary: string; secondary: string; accent: string; text: string; background: string }>()
    .notNull(),
  logoAssetId: integer("logo_asset_id"),
  brandName: text("brand_name").notNull(),
  tagline: text("tagline"),
  location: text("location"),
});

export const hypotheses = pgTable("hypotheses", {
  id: serial("id").primaryKey(),
  workspaceId: integer("workspace_id").notNull().references(() => workspaces.id),
  audience: text("audience").notNull(),
  pain: text("pain").notNull(),
  hypothesis: text("hypothesis").notNull(),
  keyIdea: text("key_idea"),
  source: text("source").$type<"user" | "ai">().notNull().default("user"),
  status: text("status").$type<"draft" | "testing" | "won" | "lost">().notNull().default("draft"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Verified achievements. Only verified + consented entries can be placed on creatives. */
export const achievements = pgTable("achievements", {
  id: serial("id").primaryKey(),
  workspaceId: integer("workspace_id").notNull().references(() => workspaces.id),
  studentName: text("student_name").notNull(),
  grade: text("grade"),
  school: text("school"),
  result: text("result").notNull(),
  photoAssetId: integer("photo_asset_id"),
  verified: boolean("verified").notNull().default(false),
  consentConfirmed: boolean("consent_confirmed").notNull().default(false),
  note: text("note"),
});

export const creatives = pgTable("creatives", {
  id: serial("id").primaryKey(),
  workspaceId: integer("workspace_id").notNull().references(() => workspaces.id),
  number: integer("number").notNull(),
  title: text("title").notNull(),
  hypothesisId: integer("hypothesis_id"),
  audience: text("audience").notNull(),
  pain: text("pain").notNull(),
  hypothesis: text("hypothesis").notNull(),
  keyIdea: text("key_idea").notNull(),
  visualConcept: text("visual_concept").notNull(),
  copy: jsonb("copy")
    .$type<{ headline: string; subheadline?: string; body?: string; cta: string; footer?: string }>()
    .notNull(),
  status: text("status").$type<"draft" | "approved" | "in_ads" | "archived">().notNull().default("draft"),
  approvedBy: text("approved_by"),
  approvedAt: timestamp("approved_at", { withTimezone: true }),
  createdBy: text("created_by").$type<"user" | "ai">().notNull().default("user"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const creativeVariants = pgTable("creative_variants", {
  id: serial("id").primaryKey(),
  creativeId: integer("creative_id").notNull().references(() => creatives.id, { onDelete: "cascade" }),
  format: text("format").$type<"post" | "story">().notNull(),
  version: integer("version").notNull().default(1),
  /** Full composition config (layout, texts, colours, element positions, asset ids). */
  config: jsonb("config").$type<Record<string, unknown>>().notNull(),
  backgroundPrompt: text("background_prompt"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/* ───────────────────────────── Instagram ───────────────────────────── */

export const igAccounts = pgTable(
  "ig_accounts",
  {
    id: serial("id").primaryKey(),
    workspaceId: integer("workspace_id").notNull().references(() => workspaces.id),
    username: text("username").notNull(),
    url: text("url").notNull(),
    category: text("category")
      .$type<"own" | "competitor" | "education_center" | "olympiad_center" | "kids_center" | "reference">()
      .notNull(),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("ig_accounts_ws_user").on(t.workspaceId, t.username)],
);

export const igSnapshots = pgTable("ig_snapshots", {
  id: serial("id").primaryKey(),
  accountId: integer("account_id").notNull().references(() => igAccounts.id, { onDelete: "cascade" }),
  source: text("source").$type<"business_discovery" | "own_insights" | "manual" | "demo">().notNull(),
  name: text("name"),
  biography: text("biography"),
  website: text("website"),
  followers: integer("followers"),
  follows: integer("follows"),
  mediaCount: integer("media_count"),
  profilePictureUrl: text("profile_picture_url"),
  fetchedAt: timestamp("fetched_at", { withTimezone: true }).notNull().defaultNow(),
  error: text("error"),
});

export const igMedia = pgTable(
  "ig_media",
  {
    id: serial("id").primaryKey(),
    accountId: integer("account_id").notNull().references(() => igAccounts.id, { onDelete: "cascade" }),
    igId: text("ig_id").notNull(),
    caption: text("caption"),
    mediaType: text("media_type"),
    productType: text("product_type"),
    timestamp: timestamp("timestamp", { withTimezone: true }),
    likeCount: integer("like_count"),
    commentsCount: integer("comments_count"),
    permalink: text("permalink"),
  },
  (t) => [uniqueIndex("ig_media_unique").on(t.accountId, t.igId)],
);

export const igUploads = pgTable("ig_uploads", {
  id: serial("id").primaryKey(),
  accountId: integer("account_id").notNull().references(() => igAccounts.id, { onDelete: "cascade" }),
  assetId: integer("asset_id").notNull(),
  note: text("note"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const igAnalyses = pgTable("ig_analyses", {
  id: serial("id").primaryKey(),
  accountId: integer("account_id").notNull().references(() => igAccounts.id, { onDelete: "cascade" }),
  result: jsonb("result").$type<Record<string, unknown>>().notNull(),
  dataSources: jsonb("data_sources").$type<string[]>().notNull(),
  ideasAdopted: integer("ideas_adopted").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/* ───────────────────────────── Sales ───────────────────────────── */

export const leads = pgTable(
  "leads",
  {
    id: serial("id").primaryKey(),
    workspaceId: integer("workspace_id").notNull().references(() => workspaces.id),
    externalId: text("external_id").notNull(),
    source: text("source").$type<"google_sheets" | "crm" | "manual" | "demo">().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
    name: text("name"),
    campaignMetaId: text("campaign_meta_id"),
    adsetMetaId: text("adset_meta_id"),
    adMetaId: text("ad_meta_id"),
    creativeId: integer("creative_id"),
    utmSource: text("utm_source"),
    utmCampaign: text("utm_campaign"),
    utmContent: text("utm_content"),
    fbclid: text("fbclid"),
    attribution: text("attribution").$type<"direct_ids" | "utm" | "unknown">().notNull().default("unknown"),
    status: text("status")
      .$type<"new" | "qualified" | "contacted" | "trial" | "won" | "lost">()
      .notNull()
      .default("new"),
    qualified: boolean("qualified").notNull().default(false),
    contacted: boolean("contacted").notNull().default(false),
  },
  (t) => [uniqueIndex("leads_ws_ext").on(t.workspaceId, t.externalId), index("leads_ws_date").on(t.workspaceId, t.createdAt)],
);

export const sales = pgTable(
  "sales",
  {
    id: serial("id").primaryKey(),
    workspaceId: integer("workspace_id").notNull().references(() => workspaces.id),
    externalId: text("external_id").notNull(),
    leadId: integer("lead_id"),
    amount: money("amount").notNull(),
    soldAt: timestamp("sold_at", { withTimezone: true }).notNull(),
    paymentStatus: text("payment_status").$type<"paid" | "partial" | "pending" | "refunded">().notNull(),
    source: text("source").$type<"google_sheets" | "crm" | "manual" | "demo">().notNull(),
  },
  (t) => [uniqueIndex("sales_ws_ext").on(t.workspaceId, t.externalId)],
);

/**
 * Daily totals copied from the owner's Google Sheet (no per-lead rows, so no per-campaign attribution).
 * qualified = leads minus the "not target" columns (spam, duplicate, other city, vacancy, not target).
 */
export const crmDaily = pgTable(
  "crm_daily",
  {
    id: serial("id").primaryKey(),
    workspaceId: integer("workspace_id").notNull().references(() => workspaces.id),
    date: date("date").notNull(),
    leads: integer("leads").notNull().default(0),
    adLeads: integer("ad_leads"),
    qualified: integer("qualified"),
    sales: integer("sales").notNull().default(0),
    source: text("source").notNull().default("google_sheets"),
  },
  (t) => [uniqueIndex("crm_daily_ws_date").on(t.workspaceId, t.date)],
);

/** Monthly sales amount from the owner's sheet, already converted to the workspace currency. */
export const crmMonthly = pgTable(
  "crm_monthly",
  {
    id: serial("id").primaryKey(),
    workspaceId: integer("workspace_id").notNull().references(() => workspaces.id),
    month: text("month").notNull(), // YYYY-MM
    revenue: money("revenue"),
    sales: integer("sales"),
    source: text("source").notNull().default("google_sheets"),
  },
  (t) => [uniqueIndex("crm_monthly_ws_month").on(t.workspaceId, t.month)],
);

export const expenses = pgTable("expenses", {
  id: serial("id").primaryKey(),
  workspaceId: integer("workspace_id").notNull().references(() => workspaces.id),
  date: date("date").notNull(),
  category: text("category").notNull(),
  amount: money("amount").notNull(),
  note: text("note"),
});

/* ───────────────────────────── Reports ───────────────────────────── */

export const reports = pgTable("reports", {
  id: serial("id").primaryKey(),
  workspaceId: integer("workspace_id").notNull().references(() => workspaces.id),
  period: text("period").$type<"day" | "week" | "month" | "custom">().notNull(),
  from: date("from").notNull(),
  to: date("to").notNull(),
  facts: jsonb("facts").$type<Record<string, unknown>>().notNull(),
  ai: jsonb("ai").$type<Record<string, unknown>>(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const auditLog = pgTable("audit_log", {
  id: serial("id").primaryKey(),
  workspaceId: integer("workspace_id"),
  actor: text("actor").notNull(),
  event: text("event").notNull(),
  detail: jsonb("detail").$type<Record<string, unknown>>(),
  at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
});

/* ───────────────────────────── Channels (Threads, PR) & ideas ───────────────────────────── */

export type ChannelKey = "threads" | "pr";

/** Owner-written brief for a channel: target account, the AI prompt, and data pasted by the owner. */
export const channelBriefs = pgTable(
  "channel_briefs",
  {
    id: serial("id").primaryKey(),
    workspaceId: integer("workspace_id").notNull().references(() => workspaces.id),
    channel: text("channel").$type<ChannelKey>().notNull(),
    account: text("account"),
    profileUrl: text("profile_url"),
    prompt: text("prompt").notNull().default(""),
    /** Free text pasted by the owner (posts, stats, notes). Shown and used as owner-provided, unverified. */
    data: text("data").notNull().default(""),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("channel_briefs_ws_channel").on(t.workspaceId, t.channel)],
);

export type IdeaChannel = ChannelKey | "instagram" | "ads" | "general";

export const ideas = pgTable(
  "ideas",
  {
    id: serial("id").primaryKey(),
    workspaceId: integer("workspace_id").notNull().references(() => workspaces.id),
    channel: text("channel").$type<IdeaChannel>().notNull(),
    kind: text("kind").$type<"idea" | "draft">().notNull().default("idea"),
    title: text("title").notNull(),
    body: text("body").notNull().default(""),
    /** What the idea is based on, e.g. "owner data" or "assumption". */
    basis: text("basis"),
    status: text("status").$type<"new" | "approved" | "used" | "rejected">().notNull().default("new"),
    source: text("source").$type<"manual" | "ai">().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("ideas_ws_status").on(t.workspaceId, t.status)],
);

/** Per-post lifetime stats of the owner's own Instagram accounts, imported from a Meta Business Suite CSV export. */
export const igPostStats = pgTable(
  "ig_post_stats",
  {
    id: serial("id").primaryKey(),
    workspaceId: integer("workspace_id").notNull().references(() => workspaces.id),
    postId: text("post_id").notNull(),
    username: text("username").notNull(),
    caption: text("caption"),
    postType: text("post_type"),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    permalink: text("permalink"),
    durationSec: integer("duration_sec"),
    views: integer("views"),
    reach: integer("reach"),
    likes: integer("likes"),
    shares: integer("shares"),
    follows: integer("follows"),
    comments: integer("comments"),
    saves: integer("saves"),
    importedAt: timestamp("imported_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("ig_post_stats_ws_post").on(t.workspaceId, t.postId)],
);
