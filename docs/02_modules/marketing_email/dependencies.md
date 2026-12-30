---
id: 02_modules/marketing_email/dependencies
title: Marketing Email Dependencies
version: 1.26
updated: 2026-12-31
depends_on: [02_modules/admin_panel/spec, 02_modules/infra/spec, 02_modules/account_web/spec]
code_refs:
  [
    _legacy_web/app/api/_utils/marketingMail.ts,
    _legacy_web/app/api/_utils/emailAutomationRunner.ts,
    _legacy_web/app/api/_utils/emailCampaignAccessWindow.ts,
    _legacy_web/app/api/_utils/emailDeliverability.ts,
    _legacy_web/app/api/_utils/resendMarketingApi.ts,
    _legacy_web/app/api/_utils/emailSegment.ts,
    supabase/migrations/20260724200000_marketing_email.sql,
    supabase/migrations/20260727150000_email_automations_b2_c1_c2.sql,
    supabase/migrations/20260727160000_email_deliverability_indexes.sql,
    supabase/migrations/20260915122437_email_segment_count_rpc.sql,
    supabase/migrations/20260915184713_email_campaign_waves.sql,
    supabase/migrations/20260924201000_email_campaign_access_grants.sql,
    supabase/migrations/20260927153000_record_first_party_email_open.sql,
    supabase/migrations/20261006020000_email_campaign_batch_send.sql,
    supabase/migrations/20261006101500_claim_batch_pgcrypto.sql,
    supabase/migrations/20261006102000_finalize_batch_safeupdate.sql,
    supabase/migrations/20261016014242_email_campaign_single_queue.sql,
    supabase/migrations/20261016025609_email_campaign_counter_rollup.sql,
    supabase/migrations/20261016040000_email_open_no_campaign_lock.sql,
    supabase/migrations/20261016050000_email_campaign_claim_pace.sql,
    supabase/migrations/20261016161000_email_send_pace.sql,
    supabase/migrations/20261016220000_email_send_pace_small_default.sql,
    supabase/migrations/20261021132644_email_campaign_counter_window_14d.sql,
    supabase/migrations/20261021132651_email_campaign_counter_hourly_cron.sql,
    supabase/migrations/20261021132659_email_campaign_send_status_backfill.sql,
    supabase/migrations/20261204170000_email_mailing_rounds.sql,
    _legacy_web/app/api/_utils/emailCampaignSend.ts,
    _legacy_web/app/api/_utils/marketingDeliveryEvents.ts,
  ]
---

## 1. Зависит от

- `account_web` — `freeWidget.ts` использует RPC бесплатной заявки, шаблон письма каталога и общий почтовый транспорт. Выдача не вызывает платёжные обработчики.

- **`courses`** — Список автоцепочек читает интервалы уроков и срок завершения через nullable course_delay_days (дни, только отображение). Курсы используют тип автоматизации `course`, существующий редактор шагов и историю sends, включая отдельное завершающее письмо без учебного материала. `runEmailAutomations` вызывает отдельный `runCourseEmails` (content-тесты проходят очередь последовательно с прежними lease/ключами, normal/timed — по одному шагу); generic runner исключает `course_enrollment_id != null`. `sendMarketingEmail` принимает необязательный `idempotencyKey` (заголовок Resend и таймаут 20 с). Course runner считает абсолютный календарь, применяет RU-fallback, не использует рекламную отписку, но запрещает complained/suppressed. Статус `exhausted` и фаза `resting` цепочки не останавливают (`20261204180000`): отписка, жалоба и `suppressed` по-прежнему останавливают. Отмена связанного enrollment SQL-триггером останавливает письма курса.


- **`admin_panel`** — UI `/admin/email*`, `/admin/email/automations/*/steps/*`, `/admin/email/deliverability`, `/admin/users/[id]` messaging, `requireAdmin`, translate API.
- **Resend Batch API** — `POST https://api.resend.com/emails/batch` (≤100 писем, заголовок `Idempotency-Key`, ответ `{data:[{id}]}` в порядке запроса; без `tags` — вебхуки матчатся по `resend_id`). Профиль SES — по одному письму.
- **Supabase RPC** (service_role) — `prepare_general_mailing_round` (`20261204170000`, из триггера при первом `sending` общей кампании); `claim_email_campaign_batch`, `finalize_email_campaign_batch`, `apply_email_campaign_delivery` (`20261006020000`; тела claim/finalize — `20261006101500` / `20261006102000`); воркер, вебхук и пиксель открытия не пишут в строку `email_campaigns` на каждое письмо (`20261016025609`, `20261016040000`). Пиксель по-прежнему обновляет `email_contacts.last_open_at`. Размер и пауза claim читаются из `email_send_pace` (`20261016161000`), ключи `warmup_plan` той же кампании перекрывают строку. После зелёной рассылки 2026-10-16 строка по умолчанию — 100 писем / 120 с (`20261016220000`). Порядок пачки — самая поздняя из открытия приложения, открытия или клика письма и импортированной активности (`20261020151508`).
- **`infra`** — Supabase tables/storage (существующий публичный bucket `email-assets`: новые загрузки возвращают прямые публичные URL; исходные байты и срок cache-control сохраняются), Vercel env (`EMAIL_MARKETING`, `RESEND_ZAMKOVOI_*` / `SES_*`, webhook secrets, `CRON_SECRET`, `EMAIL_PUBLIC_BASE_URL`, `EMAIL_UNSUBSCRIBE_SECRET`, `DISABLE_EMAIL_OPEN_TRACKING`: `true`/`1`/`yes`/`on` опускает пиксель, `false` или пусто — пиксель в новых письмах), темп рассылки (`CAMPAIGN_BATCH_SIZE` 1–100, по умолчанию 100; `CAMPAIGN_BATCH_GAP_MS` 0–240 000, по умолчанию 120 000; `CAMPAIGN_DB_SLOW_MS` 200–20 000, по умолчанию 1 500 — все необязательные), Resend and/or Amazon SES; first-party click and open pixel unless that flag is on; pg_cron → email-welcome trigger + email-automations every 5m (pg_net timeout 120s) + **email-campaigns every 5m** (pg_net 300s) + **`refresh_email_campaign_counters_hourly` at minute :07** (Postgres only, no Vercel; skips the hour at 65 connections; campaigns sent in the last 14 days, `20261021132644` / `20261021132651`) + suppressions-sync (Resend-only when profile is Resend).
- **`i18n`** — 8 content locales; automations exact copy per contact locale; campaigns temporarily force RU (`MARKETING_CAMPAIGN_FORCE_COPY_LOCALE`); admin translate (`type=post` reuse for subject/body HTML).
- **`profile` / auth** — `email_contacts.user_id` → `users`; welcome enroll по первому `onboarded_at` (+ confirmed); trigger на `users.onboarded_at`; `skip_email_automations` / `last_seen_at` / `display_name`.
- **`account_web`** — `wipeUserAccount` отменяет активные enrollments перед `deleteUser` (`cancelActiveEmailAutomationsForUser`).
- **`subscription` / payments** — C1 via `payment_contracts` / `payments.paid_until` / `membership_*` (любой paid tier); сегмент «Демо» читает `users.trial_expires_at` (как admin access-now). Волна с `access_window_hours` пишет `users.trial_expires_at` или временный `membership_tier=master` и читает `payment_contracts`/`payments`, чтобы не затереть покупку «Мастера» при откате.
- **`notifications`** — user-card push через `segment=user:<id>`.

## 2. От него зависят

- **`courses`** — редактор, транспорт и журнал писем; связанный course runner.


- **`admin_panel`** — карточка пользователя читает sends / запускает цепочки.
- **`account_web`** — единый wipe вызывает cancel enrollments из `emailAutomationRunner`. Покупка возвращает `unsubscribed` → `active` и шлёт письмо о продукте вне сегмента рассылки. Бесплатная заявка с лендинга создаёт или возобновляет контакт, при `after_pay_mode=letter` шлёт письмо каталога, при `automation` перезапускает ручную цепочку. Если у платного продукта `after_pay_mode=automation`, одиночное письмо каталога не уходит: для курса стартует обычное прохождение и его письма, для обычной цепочки — `enrollContactManual`. Отказ оплаты (кабинет и виджет) шлёт `sendMarketingEmail` без футера отписки.
- **`webinars`** — приглашение и письмо о записи (`webinarNotices.ts`) используют тот же транспорт и футер.

## 3. Риски

- Смешение ключей yoga/ru ломает изоляцию репутации.
- Webhook без verify secret → spoofed events.
- Compute Nano (Free): непрерывная поштучная отправка ~23 письма/мин валила проект через ~4 ч (2026-09-25, 2026-10-05: pg_cron `job startup timeout`, PostgREST timeouts, auth 504). Лечение — пачки + пауза + тормоз по латентности; темп `CAMPAIGN_BATCH_GAP_MS` не уменьшать без наблюдения за логами.
- `email_events` без sent/delivered: если когда-нибудь понадобится история «когда именно доставлено», её нет — есть только текущий статус строки отправки.

courses: optional mail_schedule выбирает два письма интенсива; старые grants с null продолжают прежние учебные шаги. Окончание тестового просмотра не сбрасывает email cursor.

`courses`: общий `shared_core/courseLessonEmail.ts` персонализирует браузерную RU-кнопку по уже закреплённым grant/lesson, не меняя lease/claim/finish/idempotency. Шаблон содержит placeholder, конкретный URL формируется только при учебной отправке.

Виджеты и админка инициируют письма через `widget_mail_jobs`. Подтверждение платежа, отдельные заявки и версии ответа служат ключами для устранения дублей.
