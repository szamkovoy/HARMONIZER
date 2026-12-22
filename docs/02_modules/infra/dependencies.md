---
id: 02_modules/infra/dependencies
title: Infra Dependencies
version: 1.16
updated: 2026-12-23
depends_on: [01_foundation/repository_structure, 01_foundation/tech_stack]
code_refs: [_legacy_web/app/layout.tsx, _legacy_web/next.config.ts, _legacy_web/instrumentation.ts, _legacy_web/sentry.server.config.ts, _legacy_web/app/api/_utils/monitoring.ts, _legacy_web/app/api/health/route.ts, _legacy_web/app/api/supabase-relay/[...path]/route.ts, services/netPath.ts, _legacy_web/public/manifest.json, _legacy_web/package.json, .vercelignore, package.json, sentry.client.config.ts, supabase/README.md]
---

## 1. Зависит от

- **`01_foundation/*` (документы)**  
  Канонические описания репозитория, стека и интеграций задают терминологию и ожидаемые переменные окружения; `infra` не дублирует их содержание, но опирается на них при описании деплоя и границ клиент/сервер.

- **Vercel / Node runtime**  
  `_legacy_web/next.config.ts` и `instrumentation.ts` предполагают развёртывание Next на Vercel (или совместимом хосте) с поддержкой `instrumentation` hook и env `VERCEL_ENV`. Для dialog v3 сервер также опирается на поведение инстанса Node-процесса, потому что explicit Gemini cache names временно хранятся в памяти процесса.

- **Sentry (SaaS)**  
  `withSentryConfig`, `sentry.server.config.ts` и `monitoring.ts` используют DSN и параметры проекта `harmonizer-backend` (орг в конфиге Next). Без `SENTRY_DSN` серверный SDK отключён (`enabled: false`), но обёртка сборки остаётся.

- **Supabase**  
  `reportRouteError` / `logUserEvent` принимают `SupabaseClient`; запись в `user_event_log` требует рабочей схемы и RLS, описанных в миграциях. Edge Functions и cron из `supabase/README.md` зависят от облачных секретов. Таблица `public.prompts` получает и обновляет runtime prompt **`dialog_system_v3`** цепочкой миграций, начиная с `20260511161000_dialog_system_v3.sql` и далее пакетами «А»/«B» (активная версия и archived v7 prompts — в модуле **`assistant`**, см. `docs/02_modules/assistant/spec.md` и `docs/05_archive/migrated/assistant/dialog_v7_prompts-reference.md`). Для `author_presence` infra держит cleanup `cleanup-expired-stories`; для `subscription`/`admin_panel` — `reconcile-expired-memberships` (пересчёт membership из `payments`). Маршрут `_legacy_web/app/api/supabase-relay/[...path]/route.ts` проксирует `/auth/v1/*`, `/rest/v1/*` и `/storage/v1/*` на `SUPABASE_URL` (fallback `NEXT_PUBLIC_SUPABASE_URL`).

- **Groq API**  
  Косвенно: инфраструктура API включает маршруты транскрипции, использующие `GROQ_API_KEY` (+ `OPENAI_API_KEY` fallback) и utils `whisperTranscription.ts` / `whisperCircuitBreaker.ts` / `whisperWaitTime.ts` / `whisperPrompts.ts` (optional `language` с 8 aliases или auto-detect, domain prompt, verbose_json, circuit на 429/5xx). Это граница с модулем `communicator`, но env и лимиты провайдера — инфраструктурный контракт сервера.

- **Node native/binary deps**  
  Stories media pipeline в `_legacy_web` опирается на `sharp`, `ffmpeg-static` и `ffprobe-static`; значит, server runtime и bundling должны уметь притянуть native image lib + ffmpeg binaries.

## 2. От него зависят

- **`marketing_email`** — существующие таблицы рассылок и публичный Storage bucket `email-assets`. Новая загрузка использует service-role Storage upload и прямой public URL; отправка сохраняет этот URL, не маршрутизируя его через REG.RU. Старые Blob/CDN URL остаются совместимыми.

- **`courses`** — Supabase, RLS, cron/pg_net и Vercel; отдельные таблицы/миграции пилота.


- **`astro`**  
  Использует HTTP API под `_legacy_web/app/api/astro/*` и edge `supabase/functions/daily-forecast`; деплой и env Vercel/Supabase задаются инфраструктурой.

- **`calibration`**  
  Маршруты `_legacy_web/app/api/calibration/*`, `supabase/functions/auto-calibrate`; требуют сервисных ключей и защищённых миграций (в т.ч. RLS).

- **`profile`**, **`daily_forecast`**, **`assistant`**, **`communicator`**, **`practices`**, **`bindu`**, **`audio`**, **`biofeedback`**, **`subscription`**  
  Читают `EXPO_PUBLIC_*` URL/ключи, ходят на задеплоенный Next API, используют Supabase клиент схемы из `supabase/migrations`. Дополнительно `profile` (`modules/auth/AuthProvider.tsx` → `onAppForeground`, `waitForSupabasePath`, `shouldRelaySupabase`, `getSupabaseRelayBaseUrl`; `services/supabase.ts` → `ensureNetPathProbed`, `waitForSupabasePath`, `rewriteSupabaseUrl`, `markSupabaseFetchFailed`/`markSupabaseFetchSucceeded`) и `communicator` (`services/communicatorConfig.ts` → `getDirectApiOrigin`) опираются на `services/netPath.ts`, `GET /api/health` и `/api/supabase-relay/*`. Для daily dialog v3 особенно критичны серверные env `AI_MODEL_STANDARD`, `AI_MODEL_PREMIUM`, `AI_MODEL_FALLBACK`, `MAX_DIALOG_LENGTH` и наличие prompt `dialog_system_v3`; любое изменение `.vercelignore`, корневых путей трейсинга или базового URL API затрагивает всех потребителей.

- **`webinars`**, **`author_presence`**  
  В `MAP.md` помечены как зависящие от `infra` и `subscription`; для `author_presence` это теперь не только общий Supabase/storage слой, но и фактические infra entry points: server-side stories processing в `_legacy_web` и edge cleanup `cleanup-expired-stories`.

- **`account_web`** — платежные виджеты на WordPress используют GET-конфигурацию через REG.RU `/hz`, `hz-proxy` и direct Vercel. REG.RU обязан сохранять IP посетителя в `X-Harmonizer-Client-Ip`, разделять кэш по IP (включая разные VPN egress) и ограничивать только конфигурационные GET общим бюджетом 7 с. `/hz/widget.js` должен отвечать `Cache-Control: no-cache, must-revalidate` на постоянном URL и на старых `?v=`. Цены Lava страницы читают из `lava_product_catalog`; cron `refresh_lava_catalog_every_10m` обновляет каталог. Остальные API и POST сохраняют прежнее поведение; см. `account_web/dependencies.md`, `DEPLOY.md`.

## 3. Контрактные точки риска

- **Сигнатура и поведение `reportRouteError`** — все вызовы из API-роутов завязаны на shape `RouteErrorContext` (`endpoint`, `stage`, `userId`, `payload`); изменение тегов Sentry или полей `user_event_log` ломает аналитику и алерты. `errorResponse` для `isTimeoutError` отдаёт **504**, не 500; клиентские retry (`withTransientNetworkRetry`) **не** ретраят 504 (только 502/503).
- **`SUPABASE_FETCH_TIMEOUT_MS` (20s)** — общий abort на PostgREST fetch в `createServiceSupabase` / `createAnonSupabase`. `createServiceSupabase({ fetchTimeoutMs })` переопределяет бюджет (otp-gate / unsubscribe — 6 s). Запросы длиннее 20s (админские батчи) должны идти чанками, а не одним select. Gateway `502/503/504` на `GET`/`HEAD` повторяется до двух раз (+300/+800 ms) — worst case одного чтения ≈ 3×timeout; POST RPC/записи в обёртке не ретраятся (read-only RPC → `{ get: true }` + `STABLE`); идемпотентный permit OTP ретраит вызывающий роут.
- **Grants на `public.*` functions** — новая server-only SQL-функция без `revoke … from public, anon, authenticated` становится доступной через `/rest/v1/rpc/*` с publishable key (Supabase default privileges). Клиентские RPC перечислены в `spec.md`; всё остальное — `postgres, service_role`.
- **`outputFileTracingRoot`** — должен указывать на `_legacy_web`; смещение ломает Vercel file tracing (правило в `.cursor/rules/vercel-deploy.mdc`).
- **`.vercelignore` список `/modules/*`** — сейчас явно разрешён импорт из `modules/practices/**`; добавление API-импорта из другого поддерева `modules/` без правки ignore даёт «модуль не найден» на сервере.
- **`SENTRY_DSN` / `EXPO_PUBLIC_SENTRY_DSN`** — разные ключи для сервера и клиента; перепутывание префиксов даёт молчаливое отключение (`enabled: false`).
- **RLS и миграции** — сужение политик (как в `20260429180000_rls_tighten_natal_forecasts_proposals.sql`) требует синхронного перевода всех write-путей на `service_role`; иначе API начнёт получать `42501` от PostgREST.
- **`tunnelRoute: "/monitoring"`** — конфликт с собственным маршрутом приложения по тому же пути сломает туннель Sentry.
- **Gemini env rename** — legacy `AI_MODEL_STANDARD_FALLBACK` / `AI_MODEL_PREMIUM_FALLBACK` удалены; если Vercel/локальное окружение не синхронизировано на единый `AI_MODEL_FALLBACK`, dialog-маршруты будут падать ещё до обращения к модели.
- **Сетевой путь и `/api/supabase-relay/*`** — удаление `GET /api/health`, отсутствие `SUPABASE_URL`/`NEXT_PUBLIC_SUPABASE_URL` на Vercel (отдаёт `503`) или изменение `ALLOWED_PREFIXES` / проверки `apikey`/`Authorization` ломают выбор прямого пути в `services/netPath.ts` или fallback Supabase-запросов для РФ-сетей; дефолт `EXPO_PUBLIC_API_DIRECT_URL` зашит как `https://harmonizer-ten.vercel.app`.

courses: новая миграция ежедневных интенсивов, service-only RPC, прежний cron/lease и RLS. TypeScript flags поддерживают явные .ts-импорты операторских Node-команд.

Веб-виджет и админка используют закрытый `consultation-audio` через одноразовое создание объекта и ограниченные по времени ссылки на воспроизведение.
