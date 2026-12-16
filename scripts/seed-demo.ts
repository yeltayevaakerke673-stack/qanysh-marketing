/**
 * Seeds the DEMO workspace with clearly fictional data. Never touches the live workspace.
 * Usage: npm run db:seed-demo
 */
import { drizzle } from "drizzle-orm/node-postgres";
import { eq, inArray } from "drizzle-orm";
import pg from "pg";
import * as schema from "../src/db/schema.ts";
import { defaultConfig } from "../src/lib/creative/types.ts";

const dbUrl = process.env.DATABASE_URL || process.env.POSTGRES_URL;
if (!dbUrl) {
  console.warn("DATABASE_URL is not set: skipping demo seed.");
  process.exit(0);
}
const pool = new pg.Pool({ connectionString: dbUrl });
const db = drizzle(pool, { schema });

let seed = 42;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
const between = (a: number, b: number) => a + rnd() * (b - a);
const int = (a: number, b: number) => Math.floor(between(a, b + 1));
const pickOne = <T,>(arr: T[]) => arr[Math.floor(rnd() * arr.length)];

function almatyToday() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Almaty" }).format(new Date());
}
const addDays = (d: string, n: number) => {
  const x = new Date(`${d}T00:00:00Z`);
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
};

async function main() {
  let ws = await db.query.workspaces.findFirst({ where: eq(schema.workspaces.mode, "demo") });
  if (!ws) [ws] = await db.insert(schema.workspaces).values({ mode: "demo" }).returning();
  const W = ws.id;

  if (process.argv.includes("--if-empty")) {
    const any = await db.query.adCampaigns.findFirst({ where: eq(schema.adCampaigns.workspaceId, W) });
    if (any) {
      console.log("Demo workspace already has data; skipping seed.");
      await pool.end();
      return;
    }
  }

  // wipe demo data
  const creativeIds = (await db.select({ id: schema.creatives.id }).from(schema.creatives).where(eq(schema.creatives.workspaceId, W))).map((r) => r.id);
  if (creativeIds.length) await db.delete(schema.creativeVariants).where(inArray(schema.creativeVariants.creativeId, creativeIds));
  const igIds = (await db.select({ id: schema.igAccounts.id }).from(schema.igAccounts).where(eq(schema.igAccounts.workspaceId, W))).map((r) => r.id);
  if (igIds.length) {
    await db.delete(schema.igAnalyses).where(inArray(schema.igAnalyses.accountId, igIds));
    await db.delete(schema.igMedia).where(inArray(schema.igMedia.accountId, igIds));
    await db.delete(schema.igSnapshots).where(inArray(schema.igSnapshots.accountId, igIds));
    await db.delete(schema.igUploads).where(inArray(schema.igUploads.accountId, igIds));
  }
  for (const t of [
    schema.sales, schema.leads, schema.expenses, schema.adInsightsDaily, schema.adInsightsBreakdowns, schema.ads, schema.adSets, schema.adCampaigns,
    schema.actionRequests, schema.creatives, schema.hypotheses, schema.achievements, schema.brandKits, schema.assets, schema.igAccounts, schema.reports, schema.syncRuns,
  ]) {
    await db.delete(t).where(eq((t as typeof schema.sales).workspaceId, W));
  }

  await db.insert(schema.brandKits).values({
    workspaceId: W, name: "Qanysh", brandName: "Qanysh Olympiad Academy", tagline: "Олимпиадная математика для 2–6 классов",
    location: "Алматы, рядом со школами №90 и №147",
    colors: { primary: "#2348c7", secondary: "#0b1f4d", accent: "#ffc83d", text: "#ffffff", background: "#0b1f4d" },
  });

  const achievements = await db.insert(schema.achievements).values([
    { workspaceId: W, studentName: "Ученик А (демо)", grade: "4 класс", result: "Золото, городская олимпиада", verified: true, consentConfirmed: true },
    { workspaceId: W, studentName: "Ученик Б (демо)", grade: "5 класс", result: "Серебро, республиканский этап", verified: true, consentConfirmed: true },
    { workspaceId: W, studentName: "Ученик В (демо)", grade: "3 класс", result: "Призёр, Kangaroo", verified: false, consentConfirmed: false },
  ]).returning();

  // Creatives (hypotheses + POST/STORY variants)
  const briefs = [
    { title: "Достижения детей вашего района", audience: "Родители учеников 2–5 классов рядом со школами №90 и №147", pain: "Сомневаются в качестве ближайших центров", hypothesis: "Реальные результаты соседских детей создают доверие", keyIdea: "Если соседские дети смогли — мой тоже сможет", headline: "Вот чего добиваются школьники вашего района!", sub: "Следующая победа может быть за вашим ребёнком!", layout: "achievements" as const },
    { title: "Пробный урок бесплатно", audience: "Родители 2–4 классов, Алматы", pain: "Не знают, подойдёт ли ребёнку олимпиадная математика", hypothesis: "Бесплатный пробный урок снижает барьер", keyIdea: "Попробовать без риска", headline: "Бесплатный пробный урок олимпиадной математики", sub: "Узнайте уровень ребёнка за 60 минут", layout: "hero" as const },
    { title: "Логика вместо зубрёжки", audience: "Родители 3–6 классов", pain: "Ребёнку скучно на обычной математике", hypothesis: "Акцент на интересных задачах повышает CTR", keyIdea: "Математика может быть интересной", headline: "Математика, которую ребёнок полюбит", sub: "Задачи на логику, а не на зубрёжку", layout: "bold" as const },
    { title: "Подготовка к олимпиаде сезона", audience: "Родители 4–6 классов", pain: "Боятся, что ребёнок не готов к олимпиаде", hypothesis: "Сезонный дедлайн стимулирует запись", keyIdea: "Успеть подготовиться к сезону", headline: "Олимпиада уже скоро. Ребёнок готов?", sub: "Группы 2–6 классов, рядом со школами №90 и №147", layout: "split" as const },
  ];
  const creatives = [];
  for (const [i, b] of briefs.entries()) {
    const [h] = await db.insert(schema.hypotheses).values({ workspaceId: W, audience: b.audience, pain: b.pain, hypothesis: b.hypothesis, keyIdea: b.keyIdea, status: i < 2 ? "won" : "testing" }).returning();
    const [c] = await db.insert(schema.creatives).values({
      workspaceId: W, number: 20 + i, title: b.title, hypothesisId: h.id, audience: b.audience, pain: b.pain, hypothesis: b.hypothesis, keyIdea: b.keyIdea,
      visualConcept: "Фирменные цвета, крупный заголовок, CTA внизу", copy: { headline: b.headline, subheadline: b.sub, cta: "Записаться на пробный урок →" },
      status: i < 3 ? "in_ads" : "approved",
    }).returning();
    for (const format of ["post", "story"] as const) {
      const cfg = defaultConfig(format, { headline: b.headline, subheadline: b.sub }, b.layout);
      if (b.layout === "achievements") cfg.achievementIds = achievements.filter((a) => a.verified && a.consentConfirmed).map((a) => a.id);
      await db.insert(schema.creativeVariants).values({ creativeId: c.id, format, version: 1, config: cfg as unknown as Record<string, unknown> });
    }
    creatives.push(c);
  }
  // A few extra hypotheses / creatives over time for the progress chart
  for (let k = 0; k < 6; k++) {
    await db.insert(schema.hypotheses).values({ workspaceId: W, audience: "Демо аудитория", pain: "Демо боль", hypothesis: `Демо гипотеза ${k + 1}`, createdAt: new Date(Date.now() - (k + 1) * 24 * 3600e3 * 20) });
  }

  // Meta structure
  const camps = [
    { id: "demo_c1", name: "Пробный урок — родители 2–5 кл", budget: 9000, quality: 1.0, status: "ACTIVE" },
    { id: "demo_c2", name: "Достижения района (№90/№147)", budget: 7000, quality: 1.35, status: "ACTIVE" },
    { id: "demo_c3", name: "Ретаргетинг Instagram", budget: 4000, quality: 1.6, status: "ACTIVE" },
    { id: "demo_c4", name: "Тест: интерес «математика»", budget: 5000, quality: 0.45, status: "PAUSED" },
  ];
  const sets = [
    { id: "demo_s1", c: "demo_c1", name: "Женщины 28–45, Алматы +3км", aud: "28–45 · F · Almaty +3km" },
    { id: "demo_s2", c: "demo_c1", name: "Родители, интересы образование", aud: "25–50 · Almaty · Education" },
    { id: "demo_s3", c: "demo_c2", name: "Радиус школ №90/№147", aud: "25–50 · 2 pin(s)" },
    { id: "demo_s4", c: "demo_c3", name: "Посетители профиля 90 дней", aud: "IG engagers 90d" },
    { id: "demo_s5", c: "demo_c4", name: "Интерес математика", aud: "25–55 · Almaty · Mathematics" },
  ];
  const adsDef = [
    { id: "demo_a1", s: "demo_s1", name: "Пробный урок — POST", cr: 1, q: 1.0 },
    { id: "demo_a2", s: "demo_s1", name: "Пробный урок — STORY", cr: 1, q: 0.9 },
    { id: "demo_a3", s: "demo_s2", name: "Логика — POST", cr: 2, q: 0.8 },
    { id: "demo_a4", s: "demo_s2", name: "Логика — STORY", cr: 2, q: 0.55 },
    { id: "demo_a5", s: "demo_s3", name: "Достижения района — POST", cr: 0, q: 1.4 },
    { id: "demo_a6", s: "demo_s3", name: "Достижения района — STORY", cr: 0, q: 1.25 },
    { id: "demo_a7", s: "demo_s4", name: "Ретаргет — отзыв", cr: null, q: 1.5 },
    { id: "demo_a8", s: "demo_s5", name: "Тест интересов — баннер", cr: null, q: 0.35 },
  ];
  for (const c of camps) await db.insert(schema.adCampaigns).values({ workspaceId: W, metaId: c.id, name: c.name, objective: "OUTCOME_LEADS", status: c.status, effectiveStatus: c.status, dailyBudget: c.budget });
  for (const s of sets) {
    const c = camps.find((x) => x.id === s.c)!;
    await db.insert(schema.adSets).values({ workspaceId: W, metaId: s.id, campaignMetaId: s.c, name: s.name, status: c.status, effectiveStatus: c.status, audienceLabel: s.aud, optimizationGoal: "LEAD_GENERATION" });
  }
  for (const a of adsDef) {
    const s = sets.find((x) => x.id === a.s)!;
    const c = camps.find((x) => x.id === s.c)!;
    await db.insert(schema.ads).values({ workspaceId: W, metaId: a.id, adsetMetaId: a.s, campaignMetaId: s.c, name: a.name, status: c.status, effectiveStatus: c.status, creativeId: a.cr == null ? null : creatives[a.cr].id });
  }

  const today = almatyToday();
  const days = 75;
  const metaLeadsByAdDay: { date: string; ad: (typeof adsDef)[number]; leads: number }[] = [];
  for (let d = days - 1; d >= 0; d--) {
    const date = addDays(today, -d);
    for (const a of adsDef) {
      const s = sets.find((x) => x.id === a.s)!;
      const c = camps.find((x) => x.id === s.c)!;
      if (c.status !== "ACTIVE" && d < 20) continue; // paused campaign stopped 20 days ago
      const adsInSet = adsDef.filter((x) => x.s === a.s).length;
      const setsInCamp = sets.filter((x) => x.c === s.c).length;
      const spend = Math.round((c.budget / setsInCamp / adsInSet) * between(0.75, 1.1));
      const cpm = between(900, 1500);
      const impressions = Math.round((spend / cpm) * 1000);
      const ctr = between(0.6, 1.4) * a.q * c.quality / 100;
      const clicks = Math.round(impressions * ctr);
      const leads = Math.max(0, Math.round(clicks * between(0.05, 0.11) * a.q));
      await db.insert(schema.adInsightsDaily).values({
        workspaceId: W, date, adMetaId: a.id, adsetMetaId: a.s, campaignMetaId: s.c, spend, impressions, reach: Math.round(impressions * 0.72), clicks, linkClicks: Math.round(clicks * 0.8), leads,
      });
      metaLeadsByAdDay.push({ date, ad: a, leads });
    }
    for (const s of sets) {
      const c = camps.find((x) => x.id === s.c)!;
      if (c.status !== "ACTIVE" && d < 20) continue;
      for (const [breakdown, values] of [["age", ["25-34", "35-44", "45-54"]], ["gender", ["female", "male"]], ["publisher_platform", ["instagram", "facebook"]]] as const) {
        for (const v of values) {
          const w = v === "35-44" || v === "female" || v === "instagram" ? 0.5 : 0.25;
          const spend = Math.round((c.budget / sets.filter((x) => x.c === s.c).length) * w * between(0.8, 1.1));
          const imp = Math.round(spend);
          await db.insert(schema.adInsightsBreakdowns).values({
            workspaceId: W, date, adsetMetaId: s.id, breakdown, value: v, spend, impressions: imp, clicks: Math.round(imp * 0.011 * c.quality),
            leads: Math.round(spend / between(1200, 2400) * (v === "female" || v === "35-44" ? 1.3 : 0.8) * c.quality),
          });
        }
      }
    }
  }

  // Leads in "CRM": 85% of Meta leads, some with unknown attribution; sales ~14% of leads.
  let n = 0;
  const firstNames = ["Айгуль", "Марат", "Динара", "Ержан", "Светлана", "Асель", "Нурлан", "Ольга", "Гульнара", "Тимур"];
  for (const row of metaLeadsByAdDay) {
    for (let k = 0; k < row.leads; k++) {
      if (rnd() > 0.85) continue;
      n++;
      const unknown = rnd() < 0.12;
      const s = sets.find((x) => x.id === row.ad.s)!;
      const qualified = rnd() < 0.62;
      const contacted = qualified && rnd() < 0.85;
      const won = contacted && rnd() < 0.24 * row.ad.q;
      const createdAt = new Date(`${row.date}T${String(int(9, 21)).padStart(2, "0")}:${String(int(0, 59)).padStart(2, "0")}:00+05:00`);
      const [lead] = await db.insert(schema.leads).values({
        workspaceId: W, externalId: `DEMO-L${n}`, source: "demo", createdAt, name: `${pickOne(firstNames)} (демо)`,
        campaignMetaId: unknown ? null : s.c, adsetMetaId: unknown ? null : s.id, adMetaId: unknown ? null : row.ad.id,
        creativeId: unknown || row.ad.cr == null ? null : creatives[row.ad.cr].id,
        attribution: unknown ? "unknown" : "direct_ids", status: won ? "won" : contacted ? "contacted" : qualified ? "qualified" : rnd() < 0.5 ? "lost" : "new",
        qualified, contacted,
      }).returning();
      if (won) {
        const soldAt = new Date(createdAt.getTime() + int(1, 6) * 24 * 3600e3);
        if (soldAt > new Date()) continue;
        await db.insert(schema.sales).values({
          workspaceId: W, externalId: `DEMO-S${n}`, leadId: lead.id, amount: pickOne([35000, 45000, 45000, 60000]), soldAt,
          paymentStatus: rnd() < 0.9 ? "paid" : "pending", source: "demo",
        });
      }
    }
  }

  for (let mth = 0; mth < 3; mth++) {
    const d = addDays(today, -30 * mth);
    await db.insert(schema.expenses).values([
      { workspaceId: W, date: d, category: "Аренда (демо)", amount: 250000 },
      { workspaceId: W, date: d, category: "Преподаватели (демо)", amount: 600000 },
    ]);
  }

  // Instagram demo accounts
  const igs = [
    { u: "demo_math_center", cat: "olympiad_center" as const, f: 12400, posts: 410 },
    { u: "demo_kids_school", cat: "kids_center" as const, f: 8300, posts: 265 },
    { u: "demo_edu_reference", cat: "reference" as const, f: 56000, posts: 1200 },
  ];
  for (const g of igs) {
    const [acc] = await db.insert(schema.igAccounts).values({ workspaceId: W, username: g.u, url: `https://instagram.com/${g.u}`, category: g.cat, notes: "DEMO" }).returning();
    await db.insert(schema.igSnapshots).values({ accountId: acc.id, source: "demo", name: g.u, biography: "Демо-аккаунт. Олимпиадная математика, пробный урок.", followers: g.f, follows: 300, mediaCount: g.posts });
    for (let k = 0; k < 12; k++) {
      await db.insert(schema.igMedia).values({
        accountId: acc.id, igId: `${g.u}_${k}`, caption: pickOne(["Пробный урок бесплатно!", "Наши ученики — призёры олимпиады", "Задача дня: реши за 1 минуту", "Расписание групп на четверть"]),
        mediaType: pickOne(["IMAGE", "CAROUSEL_ALBUM", "VIDEO"]), productType: pickOne(["FEED", "REELS"]), timestamp: new Date(Date.now() - k * 3 * 24 * 3600e3),
        likeCount: int(40, 600), commentsCount: int(0, 40),
      });
    }
    if (g.cat !== "reference") {
      const sec = (text: string) => ({ text: `[DEMO] ${text}`, basis: "captions" });
      await db.insert(schema.igAnalyses).values({
        accountId: acc.id, dataSources: ["demo"], ideasAdopted: g.cat === "olympiad_center" ? 2 : 1,
        result: {
          positioning: sec("Центр олимпиадной математики для младших школьников."), offering: sec("Групповые занятия и пробный урок."),
          contentStrategy: sec("Чередуют задачи дня, достижения учеников и анонсы."), reelsStrategy: sec("Короткие видео с решением задач."),
          postTopics: sec("Задачи, достижения, расписание."), visualStyle: { text: "Нет скриншотов — визуал не оценивался.", basis: "insufficient_data" },
          offers: sec("Бесплатный пробный урок."), cta: sec("«Запишитесь в директ»."), engagement: sec("Средние лайки по 12 постам: ~300 (демо)."),
          strengths: sec("Регулярный контент с задачами."), weaknesses: sec("Мало отзывов родителей."), uniqueTactics: sec("Еженедельный конкурс решений."),
          ideasToAdapt: sec("Рубрика «Задача недели» с призом."),
          ideas: [{ idea: "Рубрика «Задача недели»", howToAdaptForQanysh: "Публиковать задачу по средам и разыгрывать пробный урок." }],
          scores: { content: 7, visual: null, offer: 6 }, limitations: "DEMO data.",
        },
      });
    }
  }

  await db.insert(schema.actionRequests).values({
    workspaceId: W, source: "ai", level: "campaign", targetMetaId: "demo_c3", targetName: "Ретаргетинг Instagram", action: "set_daily_budget", newDailyBudget: 6000,
    reason: "[DEMO] CPL ниже среднего на 35% — можно увеличить бюджет.",
  });

  console.log(`Demo workspace ${W} seeded: ${n} leads.`);
  await pool.end();
}

main().catch(async (e) => {
  console.error(e);
  await pool.end();
  process.exit(1);
});
