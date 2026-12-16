# Qanysh Olympiad Academy — AI Marketing Management System

Жоспар / план: [docs/PLAN.md](docs/PLAN.md)

Next.js 16 (App Router) · PostgreSQL + Drizzle · Recharts · Claude (Anthropic) · Meta Marketing API · Google Sheets · satori/resvg (креатив мәтіні бөлек рендерленеді).

## Бөлімдер
1. **Overview** — бюджет, шығын, лид, сапалы лид, сатылым, конверсия, CPL, бір сатылым құны, табыс, ROAS, таза пайда (шығындар енгізілсе). Күн / апта / ай / custom.
2. **Target** — Meta кампания / adset / ad, Spend…ROAS, салыстыру, аудитория (жас, жыныс, платформа), AI Target Analyst. Тоқтату / іске қосу / бюджет — тек «CONFIRM» жазып растағаннан кейін.
3. **Creative Studio** — ТЗ №, AI бриф, POST 1080×1350 және STORY 1080×1920 бөлек композициялар, редактор, нұсқалар, PNG/JPG, бекіту, Meta ad-қа байланыстыру.
4. **Instagram Analytics** — ашық профиль деректері (Business Discovery) + скриншоттар, 13 пункттік AI талдау, салыстыру.
5. **Marketing Progress**, 6. **Sales & Revenue** (Sheets/CRM, воронка, атрибуция), 7. **Reports** (AI: факт пен болжам бөлек, Sheets-ке экспорт), 8. **Settings** (интеграция статусы, жетіспейтін кілттер, бренд, Sheets бағандары).

## Ережелер
- Demo деректер тек DEMO workspace-та, сары баннермен. LIVE-та ойдан шығарылған сан жоқ: дерек жоқ болса «—» / «Дерек жоқ».
- Кілт жоқ интеграция «Қосылмаған» деп, нақты қандай env керек екенімен көрсетіледі.
- AI тек ұсыныс береді; Meta-дағы өзгеріс тек иесінің растауымен.
- Оқушы фотосы тек ата-ана рұқсаты белгіленсе, жетістік тек «расталған» болса креативке шығады.
- Кілттер тек серверде; токен Authorization header-мен жіберіледі, логқа шықпайды.

## Іске қосу
```bash
npm install
cp .env.example .env        # толтырыңыз; AUTH_SECRET: openssl rand -base64 32
npm run db:migrate          # DATABASE_URL керек
npm run db:seed-demo        # тек demo workspace (міндетті емес)
npm run dev                 # http://localhost:3000
npm test                    # unit тесттер
npm run build && npm start  # production
```

### Қажетті кілттер (Settings бетінде де көрсетіледі)
| Интеграция | env | Рұқсаттар |
|---|---|---|
| Кіру | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `ALLOWED_EMAILS`, `AUTH_SECRET` | Redirect URI: `APP_URL/api/auth/callback` |
| Meta Ads | `META_ACCESS_TOKEN`, `META_AD_ACCOUNT_ID` (`act_…`) | System User токені: `ads_read`, `ads_management`, `leads_retrieval` |
| Instagram | + `META_IG_BUSINESS_ACCOUNT_ID` | `instagram_basic`, `pages_read_engagement` |
| Google Sheets | `GOOGLE_SERVICE_ACCOUNT_JSON`, `GOOGLE_SHEETS_SPREADSHEET_ID` | Кестені service account email-мен бөлісу (Editor) |
| AI | `ANTHROPIC_API_KEY` (`AI_MODEL`, default `claude-opus-5-5`) | — |
| AI фон суреттері | `OPENAI_API_KEY` (`IMAGE_MODEL`) | — |
| Figma (міндетті емес) | `FIGMA_TOKEN`, `FIGMA_BRAND_FILE_KEY` | `file_content:read` |
| Авто-синхрондау | `CRON_SECRET` | `GET /api/cron/sync` + `Authorization: Bearer …` (тек оқу) |

### Google Sheets форматы
`Leads` парағы: ID, Дата, Имя, campaign_id, adset_id, ad_id, Кампания, utm_source, utm_campaign, utm_content, fbclid, Статус, Квалифицирован, Связались.
`Sales` парағы: ID, Lead ID, Сумма, Дата продажи, Оплата. Баған атауларын Settings-те өзгертуге болады.
Атрибуция: Meta id → `direct_ids`; utm → `utm`; әйтпесе `unknown` (белгісіз деп көрсетіледі).

## Хостинг (Vercel + Neon, тегін тарифтер)
1. vercel.com → GitHub арқылы кіру → **Add New → Project** → `qanysh-marketing` → Environment Variables: `ACCESS_PASSWORD` = ұзын құпиясөз → **Deploy**.
2. Жоба → **Storage** → **Neon (Postgres)** → Create/Connect (`DATABASE_URL` автоматты қосылады) → **Redeploy**.
3. `vercel-build` миграцияларды өзі жасайды және demo деректерін (тек demo workspace) бір рет толтырады.
4. Кілттер келгенде Vercel → Settings → Environment Variables-қа қосып, Redeploy. Күнделікті синхрондау `vercel.json` cron арқылы (`CRON_SECRET` орнатылса).
Сайт құпиясөзсіз ашылмайды; `ALLOW_DEMO_LOGIN` production-да қоспаңыз.
