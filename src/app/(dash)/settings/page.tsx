import { and, desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { pageCtx } from "@/lib/workspace";
import { getT } from "@/lib/i18n-server";
import { integrationStatus, env, type IntegrationKey } from "@/lib/env";
import { getMapping, LEAD_FIELDS, SALE_FIELDS, serviceAccountEmail } from "@/lib/integrations/sheets";
import { listBrandFrames } from "@/lib/integrations/figma";
import { errMsg } from "@/lib/sync";
import { fmtDateTime } from "@/lib/format";
import { BRAND_DEFAULT } from "@/lib/creative/types";
import { L } from "@/lib/l";
import { PageHeader, Section, Badge } from "@/components/ui";
import { BrandKitForm, SheetsMappingForm, FigmaFrameButton } from "@/components/settings-forms";
import { UploadAssetForm } from "@/components/creative-forms";

export default async function SettingsPage() {
  const { ws } = await pageCtx();
  const { t, lang } = await getT();
  // Only integrations in use are shown; optional ones appear once their keys are set.
  const ALWAYS: IntegrationKey[] = ["meta_ads", "sheet_daily", "llm"];
  const allStatus = integrationStatus();
  const status = allStatus.filter((s) => ALWAYS.includes(s.key) || s.configured);
  const sheetsApiOn = allStatus.find((s) => s.key === "google_sheets")?.configured;
  const [kit, logos, mapping, integ, runs] = await Promise.all([
    db.query.brandKits.findFirst({ where: eq(schema.brandKits.workspaceId, ws.id) }),
    db.select({ id: schema.assets.id, name: schema.assets.name }).from(schema.assets).where(and(eq(schema.assets.workspaceId, ws.id), eq(schema.assets.kind, "logo"))),
    getMapping(ws.id),
    db.select().from(schema.integrations).where(eq(schema.integrations.workspaceId, ws.id)),
    db.select().from(schema.syncRuns).where(eq(schema.syncRuns.workspaceId, ws.id)).orderBy(desc(schema.syncRuns.startedAt)).limit(10),
  ]);
  const figmaOn = allStatus.find((s) => s.key === "figma")?.configured;
  let frames: { id: string; name: string; page: string }[] = [];
  let figmaErr: string | null = null;
  if (figmaOn) { try { frames = (await listBrandFrames()).slice(0, 30); } catch (e) { figmaErr = errMsg(e); } }
  const saEmail = serviceAccountEmail();

  const howTo: Record<IntegrationKey, [string, string]> = {
    auth: ["Google Cloud Console → OAuth client (Web). Redirect URI: " + env.appUrl + "/api/auth/callback. ALLOWED_EMAILS — кіруге рұқсат етілген email-дар.", "Google Cloud Console → OAuth client (Web). Redirect URI: " + env.appUrl + "/api/auth/callback. ALLOWED_EMAILS — email-ы с доступом."],
    meta_ads: ["Meta Business → System User → токен: ads_read (статистика), ads_management (тоқтату/бюджет — тек сіздің растауыңызбен), leads_retrieval. META_AD_ACCOUNT_ID = act_…", "Meta Business → System User → токен: ads_read, ads_management (пауза/бюджет — только с вашим подтверждением), leads_retrieval. META_AD_ACCOUNT_ID = act_…"],
    instagram: ["Сіздің Instagram Business аккаунтыңыз Facebook бетіне қосылған болуы керек. Токенге instagram_basic, pages_read_engagement керек. Бәсекелестер бойынша тек ашық профиль деректері (Business Discovery) қолжетімді.", "Ваш Instagram Business должен быть привязан к странице Facebook. Токену нужны instagram_basic, pages_read_engagement. По конкурентам доступны только публичные данные (Business Discovery)."],
    google_sheets: ["Google Cloud → Service account → JSON кілт. Кестені осы service account email-мен (Editor) бөлісіңіз.", "Google Cloud → Service account → JSON ключ. Поделитесь таблицей с email сервисного аккаунта (Editor)."],
    sheet_daily: ["Кесте «сілтемесі бар кез келген адам: көруші» болып бөлісілген болуы керек (кілт қажет емес). SHEET_DAILY_GID = күндік парақ (Продажа …), SHEET_MONTHLY_GID = «Деректер», SHEET_ADS_GID = «Таргет&Продажа» (Meta API қосылғанша жарнама сандары осы парақтан алынады), SHEET_PROJECT = жоба атауы. Бұл жиынтық сандар: лидтер мен сатылымдар кампанияға/креативке бөлінбейді (атрибуция белгісіз). Сапалы лид = лид − (Не целевой + Спам + Дубль + Другой город + Вакансия). Табыс тек толық айлар үшін «Деректер» парағынан алынады, 0 болса «енгізілмеген» деп саналады.", "Таблица должна быть открыта «всем, у кого есть ссылка: читатель» (ключ не нужен). SHEET_DAILY_GID = дневной лист (Продажа …), SHEET_MONTHLY_GID = «Деректер», SHEET_ADS_GID = «Таргет&Продажа» (пока Meta API не подключён, рекламные цифры берутся отсюда), SHEET_PROJECT = проект. Это суммарные цифры: лиды и продажи не распределяются по кампаниям/креативам (атрибуция неизвестна). Квал. лид = лиды − (Не целевой + Спам + Дубль + Другой город + Вакансия). Выручка берётся только за полные месяцы из листа «Деректер»; 0 считается «не заполнено»."],
    llm: ["console.anthropic.com → API key. AI талдау, креатив брифтері және есептер үшін.", "console.anthropic.com → API key. Для AI-анализа, брифов креативов и отчётов."],
    image: ["platform.openai.com → API key. Тек фон суреттері үшін (мәтін бөлек рендерленеді).", "platform.openai.com → API key. Только для фоновых изображений (текст рендерится отдельно)."],
    figma: ["Figma → Settings → Personal access token (file_content:read). FIGMA_BRAND_FILE_KEY — бренд файлының URL-індегі кілт.", "Figma → Settings → Personal access token (file_content:read). FIGMA_BRAND_FILE_KEY — ключ из URL файла бренда."],
    cron: ["CRON_SECRET орнатыңыз да, сыртқы cron-нан күніне 1–4 рет GET " + env.appUrl + "/api/cron/sync шақырыңыз (Authorization: Bearer CRON_SECRET).", "Задайте CRON_SECRET и вызывайте GET " + env.appUrl + "/api/cron/sync 1–4 раза в день (Authorization: Bearer CRON_SECRET)."],
  };
  const names: Record<IntegrationKey, string> = { auth: "Google login", meta_ads: "Meta Ads", instagram: "Instagram", google_sheets: "Google Sheets (API)", sheet_daily: "Google Sheet (күндік жиынтық)", llm: "AI (Claude)", image: "AI images", figma: "Figma", cron: "Auto sync (cron)" };
  const l = {
    save: t.common.save, brandName: L(lang, "Бренд атауы", "Название бренда"), location: L(lang, "Мекенжай", "Адрес"), logo: L(lang, "Логотип", "Логотип"),
    upload: L(lang, "Жүктеу", "Загрузить"), consent: L(lang, "Ата-ананың жазбаша рұқсаты бар", "Есть письменное согласие родителей"), consentNote: L(lang, "Рұқсат туралы ескерту", "Комментарий о согласии"),
  };

  return (
    <div className="space-y-5">
      <PageHeader title={t.nav.settings} subtitle={`Workspace: ${ws.mode.toUpperCase()} · ${ws.currency} · ${ws.timezone}`} />
      <Section title={t.settings.integrations}>
        <div className="grid gap-3 md:grid-cols-2">
          {status.map((s) => {
            const row = integ.find((i) => i.kind === s.key);
            return (
              <div key={s.key} className="rounded-lg border border-slate-200 p-3">
                <div className="flex items-center justify-between">
                  <b className="text-sm">{names[s.key]}</b>
                  <Badge tone={s.configured ? "green" : "slate"}>{s.configured ? t.common.connected : t.common.notConnected}</Badge>
                </div>
                {s.missing.length > 0 && <p className="mt-1 text-xs text-rose-700">{t.common.missing}: <code>{s.missing.join(", ")}</code></p>}
                {row?.lastSyncedAt && <p className="mt-1 text-xs text-slate-500">{t.common.lastSync}: {fmtDateTime(row.lastSyncedAt, lang)}</p>}
                {row?.lastError && <p className="mt-1 text-xs text-rose-600">{row.lastError}</p>}
                <p className="mt-2 text-xs text-slate-600"><b>{t.settings.howTo}:</b> {howTo[s.key][lang === "ru" ? 1 : 0]}</p>
                {s.key === "google_sheets" && saEmail && <p className="mt-1 text-xs">Service account: <code>{saEmail}</code></p>}
              </div>
            );
          })}
        </div>
        <p className="mt-3 text-xs text-slate-500">{L(lang, "Кілттер тек серверде (.env) сақталады және браузерге жіберілмейді.", "Ключи хранятся только на сервере (.env) и не передаются в браузер.")}</p>
      </Section>

      <Section title={t.settings.brand}>
        <BrandKitForm
          l={l}
          logos={logos}
          kit={{ brandName: kit?.brandName ?? "Qanysh Olympiad Academy", tagline: kit?.tagline ?? "", location: kit?.location ?? "", colors: (kit?.colors as Record<string, string>) ?? { ...BRAND_DEFAULT }, logoAssetId: kit?.logoAssetId ?? null }}
        />
        <div className="mt-4 border-t border-slate-100 pt-3">
          <h4 className="label">{L(lang, "Логотип / фото жүктеу", "Загрузить логотип / фото")}</h4>
          <UploadAssetForm l={l} />
        </div>
        {figmaOn && (
          <div className="mt-4 border-t border-slate-100 pt-3">
            <h4 className="label">Figma</h4>
            {figmaErr ? <p className="text-xs text-rose-600">{figmaErr}</p> : (
              <ul className="space-y-1 text-sm">{frames.map((f) => (
                <li key={f.id} className="flex items-center justify-between gap-2"><span>{f.page} / {f.name}</span><FigmaFrameButton id={f.id} label={L(lang, "Логотип ретінде импорттау", "Импортировать как логотип")} /></li>
              ))}</ul>
            )}
          </div>
        )}
      </Section>

      {sheetsApiOn && <Section title={t.settings.sheetsMapping}>
        <p className="mb-2 text-xs text-slate-500">{L(lang, "Кестедегі баған тақырыптарын жазыңыз (регистр маңызды емес). Ауқым:", "Укажите заголовки столбцов вашей таблицы (регистр не важен). Диапазоны:")} <code>{env.google.leadsRange}</code>, <code>{env.google.salesRange}</code></p>
        <SheetsMappingForm l={l} mapping={mapping as { leads: Record<string, string>; sales: Record<string, string> }} leadFields={LEAD_FIELDS} saleFields={SALE_FIELDS} />
      </Section>}

      <Section title={L(lang, "Синхрондау журналы", "Журнал синхронизаций")}>
        {runs.length === 0 ? <p className="text-sm text-slate-500">{t.common.noData}</p> : (
          <table className="tbl"><thead><tr><th>{t.common.source}</th><th>{t.common.status}</th><th>{t.common.date}</th><th></th></tr></thead>
            <tbody>{runs.map((r) => (
              <tr key={r.id}><td>{r.kind}</td><td><Badge tone={r.status === "ok" ? "green" : r.status === "error" ? "red" : "slate"}>{r.status}</Badge></td><td>{fmtDateTime(r.startedAt, lang)}</td><td className="text-xs text-slate-500">{r.message ?? ""}</td></tr>
            ))}</tbody>
          </table>
        )}
      </Section>
    </div>
  );
}
