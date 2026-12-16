# Qanysh Olympiad Academy — AI Marketing Management System
## Жоспар (Plan) — 2026-12-16

### 0. Қазіргі жағдай (ТЗ §14, 1–3 қадамдар)

- Қолданыстағы жоба **жоқ**: жобаға GitHub репозиторийі қосылмаған, сондықтан жүйе нөлден құрылады (greenfield).
- Қосылған интеграциялар **жоқ**: Meta Ads, Instagram, Google Sheets, Figma, AI API кілттерінің ешқайсысы әлі берілмеген.
- Сондықтан әр интеграция кодта толық жазылады, бірақ кілт болмаса Settings бетінде **«Қосылмаған»** деп көрсетіледі. Жұмыс істеп тұрғандай көрсетілмейді.

### 1. Архитектура

| Қабат | Технология | Не үшін |
|---|---|---|
| Frontend + Backend | Next.js 16 (App Router, TypeScript), Node.js runtime | Бір қосымша: UI + API routes. Кілттер тек серверде |
| Database | PostgreSQL + Drizzle ORM (SQL миграциялар) | Барлық деректер, синхрондау тарихы |
| Charts | Recharts | Графиктер, воронка |
| UI | Tailwind CSS | SaaS стиліндегі Dashboard, responsive |
| i18n | Өз сөздігі: `kk` / `ru` | Қазақша / орысша интерфейс |
| Auth | Google OAuth (OpenID) + рұқсат етілген email тізімі | Тек сіз (және қосқан адамдар) кіреді |
| LLM | Anthropic Claude API (Claude Opus 5.5) | AI Analyst, креатив ТЗ, Instagram талдау, есептер |
| Image Generation | OpenAI Images API (`gpt-image-*`, модель `.env`-те өзгереді) | Креатив фондары (мәтінсіз) |
| Мәтін рендері | Satori + Resvg + Sharp (серверде) | Мәтін суретке бөлек салынады → **әріп қатесі болмайды** |
| Кесте | `/api/cron/sync` (CRON_SECRET) | Meta + Sheets күнделікті синхрондау |

```
Meta Marketing API ─┐
Instagram Graph API ─┤        ┌── Overview / Target / Creative Studio / IG Analytics
Google Sheets API ───┼─► sync ─► PostgreSQL ─► metrics (CPL, CPA, ROAS, funnel) ─┤
Figma API ───────────┘                          └─► AI Analyst (тек нақты сандар) ─► Reports
Claude API / Image API ─► Creative Studio (ТЗ → фон → мәтін рендері → POST + STORY)
```

**Demo / Live режимдері.** Екі бөлек workspace: `demo` (жалған деректер, әр бетте сары «DEMO — жалған деректер» белгісі) және `live` (тек нақты дереккөздер). Live режимде mock дерек ешқашан пайда болмайды. Дерек жоқ болса — «Дерек жоқ», болжамды сан көрсетілмейді.

**AI шекарасы.** AI тек ұсыныс жасайды. Кампанияны тоқтату / іске қосу / бюджет өзгерту → `action_requests` кестесіне «күтуде» деп жазылады → сіз UI-да растайсыз (әрекет пен соманы қайта теріп) → содан кейін ғана сервер Meta API-ға жібереді. Әр әрекет журналға жазылады.

### 2. Database схемасы (негізгі кестелер)

- `workspaces` (demo/live), `users`, `sessions`
- `integrations` — әр интеграцияның статусы, соңғы синхрондау уақыты, қатесі (кілттер DB-да емес, `.env`-те)
- `sync_runs` — синхрондау журналы (қашан, неше жол, қате)
- **Meta:** `ad_campaigns`, `ad_sets`, `ads` (+ `creative_id` байланысы), `ad_insights_daily` (date × level × entity: spend, impressions, reach, clicks, leads, purchases, revenue) — CTR/CPC/CPM/CPL/CPA/ROAS есептеледі, сақталмайды
- `action_requests` — AI немесе сіз ұсынған әрекет, статус: pending → approved/rejected → executed/failed
- **Creative Studio:** `brand_kits` (түстер, логотип, шрифт), `hypotheses` (ЦА, боль, гипотеза, негізгі ой), `creatives` (ТЗ №, мәтіндер, визуал концепциясы, статус), `creative_variants` (POST/STORY бөлек: фон, layout, элемент позициялары, экспорт), `assets` (лого, фото; фото үшін `consent_confirmed` + `verified_achievement` міндетті)
- **Instagram:** `ig_accounts` (сілтеме, түрі: бәсекелес/референс), `ig_snapshots` (API берген нақты сандар + дерек көзі), `ig_media`, `ig_analyses` (13 пункттік AI талдау), `ig_uploads` (сіз жүктеген скриншот/экспорт)
- **Sales:** `leads` (күні, аты/ID, campaign/adset/ad/creative, UTM, fbclid, статус, сапалы ма), `sales` (сома, күні, төлем статусы, lead_id), `expenses` (жарнамадан тыс шығындар → таза пайда), `sheet_mappings` (баған сәйкестігі)
- **Reports:** `reports` (күнделікті/апталық/айлық, фактілер JSON + AI мәтіні: «Факт» және «Болжам/Ұсыныс» бөлек)

### 3. Қажетті кілттер мен рұқсаттар (ТЗ §14, 4-қадам)

| Интеграция | Сізден не керек | Рұқсат / шектеу |
|---|---|---|
| **Meta Ads** | Meta for Developers-те Business app; Business Manager-де **System User** токені; Ad Account ID (`act_…`) | `ads_read` (оқу), `ads_management` (тоқтату/бюджет — тек растаумен), `business_management`. Өз жарнама аккаунтыңыз үшін App Review әдетте керек емес (Standard access, rate limit төменірек) |
| **Instagram (өз аккаунт + бәсекелестер)** | Instagram Professional (Business/Creator) аккаунты, Facebook Page-ке байланған; сол токен | `instagram_basic`, `instagram_manage_insights`, `pages_show_list`, `pages_read_engagement`. Бәсекелестер **Business Discovery** арқылы |
| **Google Sheets** | Google Cloud жобасы, Sheets API қосылған, **Service Account** JSON; кестені сол service account email-імен бөлісу (экспорт үшін Editor) | Тек сіз бөліскен кестелер оқылады |
| **Google Login** | OAuth Client ID/Secret, рұқсат етілген email тізімі | openid, email |
| **AI (LLM)** | `ANTHROPIC_API_KEY` | — |
| **Image Generation** | `OPENAI_API_KEY` (gpt-image модельдері үшін OpenAI ұйымды верификациялауды сұрауы мүмкін) | Модель `.env`-те ауыстырылады |
| **Figma (міндетті емес)** | Personal Access Token (`file_content:read`), бренд файлының key-і | Тек оқу: логотип, түстер, референстер |
| **Database / хостинг** | PostgreSQL (мыс. Neon/Supabase/Railway) және Node хостинг (Vercel/Railway) | — |
| **GitHub** | Код сақталатын репозиторий | Ол болмаса код 30 күнде жойылуы мүмкін |

### 4. Шынайы мүмкіндіктер мен платформа шектеулері

**Толық мүмкін:**
- Өз жарнама аккаунтыңыздың барлық статистикасы: Campaign / Ad Set / Ad, spend, impressions, reach, clicks, CTR, CPC, CPM, leads, purchases, revenue (pixel/CAPI болса), ROAS; күн/апта/ай бөлінісі; аудитория бөлінісі (жас, жыныс, платформа, placement).
- Өз Instagram аккаунтыңыздың insights-ы (reach, views, saves т.б.).
- Google Sheets-тен лид/сатылым/төлем → нақты ROAS, CPA, воронка.
- AI креатив: ТЗ → фон генерациясы → мәтін бөлек рендері → POST 1080×1350 және STORY 1080×1920 → PNG/JPG.

**Шектеулі:**
- **Бәсекелес Instagram аккаунттары** (Business Discovery): тек ашық негізгі деректер — username, аты, bio, сайт, followers, posts саны, соңғы посттардың caption, түрі, уақыты, like/comment саны (егер иесі жасырмаса). **Қолжетімсіз:** reach, impressions, saves, shares, сторис, аудитория демографиясы, жарнама бюджеті. Жеке (personal) немесе жабық аккаунттар мүлдем талданбайды → жүйе скриншот/экспорт жүктеуді сұрайды, AI оларды көру арқылы талдайды және дерек көзін «скриншот» деп белгілейді.
- **Бәсекелестердің жарнамалары:** Meta Ad Library API Қазақстан үшін тек саяси жарнаманы береді → сілтеме арқылы қолмен қарау немесе скриншот.
- **Сатылым атрибуциясы:** лид формасына/сайтқа UTM (`utm_campaign`, `utm_content` = ad id) немесе Meta Lead Form ID жазылмаса, сатылым «Атрибуция белгісіз» болып көрсетіледі.
- **Image модельдері** мәтінді қате жазуы мүмкін → сондықтан AI тек мәтінсіз фон жасайды, мәтінді жүйе өзі салады.
- **Оқушы фотосы/жетістігі** тек `рұқсат алынды` және `дерек расталды` белгілері қойылғанда ғана креативке қосылады.

### 5. Іске асыру реті (ТЗ §14, 5–15)

1. ✅ Жоспар + DB схемасы
2. Dashboard shell: Sidebar (8 бөлім), жоғарғы навигация, KZ/RU, күн/апта/ай/аралық фильтрі, Demo/Live
3. Target: кампания/adset/ad кестелері, салыстыру, графиктер, жақсы/нашар жарнама ережелері, AI Target Analyst, растаумен әрекеттер
4. Creative Studio: ТЗ генераторы, POST/STORY бөлек композиция, редактор, нұсқалар, PNG/JPG, креатив ↔ Meta ad байланысы
5. Instagram Analytics: аккаунт қосу, Business Discovery, 13 пункттік талдау, салыстыру, скриншот жүктеу
6. Marketing Progress
7. Google Sheets + Sales Tracking + Funnel + шығындар
8. Meta Ads sync + Instagram sync (cron)
9. AI Analyst + Reports (күн/апта/ай, Sheets-ке экспорт)
10. Барлығын байланыстыру, тест, `.env.example`, README
