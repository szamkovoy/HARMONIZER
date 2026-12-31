---
id: 02_modules/marketing_email/spec
title: Marketing Email Spec
version: 1.67
updated: 2026-12-31
depends_on: [02_modules/admin_panel/spec, 02_modules/infra/spec, 02_modules/i18n/spec, 02_modules/profile/spec]
code_refs:
  [
    supabase/migrations/20261231010000_free_widget_products.sql,
    _legacy_web/app/admin/email/page.tsx,
    _legacy_web/app/admin/email/[id]/page.tsx,
    _legacy_web/app/admin/email/automations/page.tsx,
    _legacy_web/app/admin/email/automations/[id]/page.tsx,
    _legacy_web/app/admin/email/automations/[id]/steps/[stepId]/page.tsx,
    _legacy_web/app/admin/email/_components/EmailMessageWorkspace.tsx,
    _legacy_web/app/admin/email/_components/EmailListRow.tsx,
    _legacy_web/app/admin/email/deliverability/page.tsx,
    _legacy_web/app/api/admin/email/deliverability/route.ts,
    _legacy_web/app/api/admin/email/campaigns/route.ts,
    _legacy_web/app/api/admin/email/automations/route.ts,
    _legacy_web/app/api/cron/email-automations/route.ts,
    _legacy_web/app/api/cron/email-welcome/route.ts,
    _legacy_web/app/api/cron/email-campaigns/route.ts,
    _legacy_web/app/api/_utils/emailCampaignSend.ts,
    _legacy_web/app/api/_utils/emailCampaignWarmup.ts,
    _legacy_web/app/api/_utils/emailCampaignAccessWindow.ts,
    _legacy_web/app/api/admin/email/campaigns/[id]/halt/route.ts,
    _legacy_web/app/api/cron/email-suppressions-sync/route.ts,
    supabase/migrations/20260727180000_email_suppressions_sync_cron.sql,
    _legacy_web/app/api/webhooks/resend-marketing/route.ts,
    _legacy_web/app/api/webhooks/ses-marketing/route.ts,
    _legacy_web/app/api/_utils/marketingMail.ts,
    _legacy_web/app/api/_utils/emailTransportProfile.ts,
    _legacy_web/app/api/_utils/sesMarketingSend.ts,
    _legacy_web/app/api/_utils/marketingDeliveryEvents.ts,
    _legacy_web/app/api/_utils/emailSegment.ts,
    _legacy_web/app/api/_utils/emailAutomationRunner.ts,
    _legacy_web/app/api/_utils/emailDeliverability.ts,
    _legacy_web/app/api/_utils/resendMarketingApi.ts,
    _legacy_web/app/api/_utils/emailUnsubscribe.ts,
    _legacy_web/app/api/_utils/emailUnsubscribeCopy.ts,
    _legacy_web/app/api/_utils/emailTemplate.ts,
    _legacy_web/app/api/_utils/emailRichHtml.ts,
    scripts/email-optimize-stored-html.mjs,
    _legacy_web/app/unsubscribe/route.ts,
    _legacy_web/app/unsubscribe/email/route.ts,
    _legacy_web/app/api/unsubscribe/route.ts,
    supabase/migrations/20260724200000_marketing_email.sql,
    supabase/migrations/20260914132243_email_contacts_delete_with_user.sql,
    supabase/migrations/20260912120000_email_automation_welcome_realtime.sql,
    supabase/migrations/20260912102150_email_automation_pause_freeze.sql,
    supabase/migrations/20260727150000_email_automations_b2_c1_c2.sql,
    supabase/migrations/20260727160000_email_deliverability_indexes.sql,
    supabase/migrations/20260728010000_email_automation_step_name.sql,
    supabase/migrations/20260728140000_email_tracking_keys.sql,
    _legacy_web/app/api/admin/email/automations/[id]/steps/[stepId]/copy/route.ts,
    _legacy_web/app/api/email/track/open/route.ts,
    _legacy_web/app/api/email/track/click/route.ts,
    _legacy_web/app/api/_utils/emailFirstPartyTracking.ts,
    docs/04_workspace/email_providers.md,
    supabase/migrations/20260915184713_email_campaign_waves.sql,
    supabase/migrations/20260924201000_email_campaign_access_grants.sql,
    supabase/migrations/20261006020000_email_campaign_batch_send.sql,
    supabase/migrations/20261006101500_claim_batch_pgcrypto.sql,
    supabase/migrations/20261006102000_finalize_batch_safeupdate.sql,
    supabase/migrations/20261016014242_email_campaign_single_queue.sql,
    supabase/migrations/20261016025609_email_campaign_counter_rollup.sql,
    supabase/migrations/20261204170000_email_mailing_rounds.sql,
    supabase/migrations/20261204180000_email_chain_exempt_from_silence.sql,
  ]
---

## 1. Назначение (продукт)

Админские маркетинговые письма. Транспорт выбирается **`EMAIL_MARKETING`** (`RESEND_ZAMKOVOI_*` | `AMAZON_ZAMKOVOI_*` — см. `docs/04_workspace/email_providers.md`). Сейчас по умолчанию **`RESEND_ZAMKOVOI_RU`**. OTP изолирован (`EMAIL_OTP`, edge `send-auth-email`) и **не** использует marketing-ключ.

**Фаза A–D + F (сейчас):** кампании, сегменты, блочный редактор, цепочки B2+C1/C2, user card, **deliverability** + auto-suppress; **F** — уведомления list-first как рассылки (черновик/`sent_at`); списки `/admin/email` и `/admin/notifications` с `?page=&limit=50&user_id=` + infinite scroll в UI.

## 2. Публичный контракт

Курсы используют тип автоматизации `course`, существующий редактор шагов и историю sends. `runEmailAutomations` вызывает отдельный `runCourseEmails`; generic runner исключает `course_enrollment_id != null`. `sendMarketingEmail` принимает необязательный `idempotencyKey` (заголовок Resend и таймаут 20 с). Course runner считает абсолютный календарь, применяет RU-fallback, не использует рекламную отписку, но запрещает complained/suppressed; остальные цепочки сохраняют прежние правила. Отмена связанного enrollment SQL-триггером останавливает письма курса.


**Админка (`requireAdmin`):**

- Кампании / сегмент / assets / automations / steps — как ранее
- `GET /api/admin/email/campaigns?page=&limit=50&user_id=` — пагинация (UI — infinite scroll); `user_id` → кампании с send на контакт пользователя (`email_campaign_sends`)
- **Locale exact-match (автоцепочки):** `resolveExactEmailCopy` — только авторский перевод на `contact`/`users.locale`, без fallback на EN/RU. Нет перевода → шаг пропускается (`email_automation_sends.status=skipped` + `advanceEnrollment`, drip продолжается). Перед due-send — `sync_email_contacts_from_users` + приоритет `users.locale` (смена языка mid-chain).
- **Locale рассылок (временная заглушка):** `resolveCampaignEmailCopy` (send / segment / test) + `MARKETING_CAMPAIGN_FORCE_COPY_LOCALE = "ru"` в `emailCopy.ts` — кампания шлёт русскую копию всем, независимо от `users.locale`. Счётчик `skipped_locale` из‑за языка не растёт. Снять: константа → `null` — `resolveCampaignEmailCopy` снова = exact-match как у цепочек.
- **Подсчёт получателей рассылки:** `POST /api/admin/email/segment` с телом copy → `count` = send-eligible (`resolveCampaignRecipients`); пустое письмо (`isEmailCopyEmpty`) → `copy_empty: true`, `count` = размер сегмента, `skipped_locale_count=0` (не «все без перевода»). UI без «примерно». Разрешение сегмента — SQL RPC `email_segment_resolve` (`p_mode=count|list`, миграция `20260915122437`): один round-trip, join `email_contacts`×`users`, list как jsonb (обход PostgREST `max_rows=1000`). Превью **не** вызывает `sync_email_contacts_from_users` (только `sync: true`); sync остаётся на send / due-runner. Legacy-fallback: `fetchAllPostgrestRows` по 1000, если RPC ещё не задеплоен. Аудитория: `all_contacts` («Вся база» — все `email_contacts`, в т.ч. импорт Геткурса); `all_installed` («Все установившие» — `user_id` после OTP); `include_demo` («Демо» = `trial_expires_at > now()`, как `/admin/users`); `include_new_24h` («Новые 24ч» = `created_at` за сутки); `not_in_harmonizer` (есть `user_id`, `onboarded_at IS NULL`, **не** email-only импорт); `email_only` («Только рассылки» = `crm_imported_at` + нет `onboarded_at`/`last_seen_at`); тарифные чипы (для `free`/«Навигатор» — без активного trial и без email-only). Доп. фильтры UI: `locales` (язык профиля), last_seen days (вход в приложение), даты регистрации в системе / в Гармонизаторе (`account_created_*` требуют связанный `users` ряд — контакты без аккаунта выпадают). `email_contains` без чипов ≡ `all_contacts` + фильтр email.
- Карточка пользователя: в истории писем — статус send (delivered/opened/clicked/…); у уведомлений — прочитано/нет.
- **Предпросмотр картинок в админке:** `imagePreview.ts` переводит известные HTTPS-адреса `/email-cdn/` и Blob в относительный `/email-cdn/` только для отображения: iframe после сохранения, image-блоки и legacy HTML редактора, определение natural size. Файл получает тот же origin, на котором открыта админка; локальный `blob:` preview не меняется. В БД и отправляемом HTML сохраняются абсолютные публичные URL. Это устраняет зависимость Vercel-админки от доступности REG.RU, но не доказывает доступность публичной картинки у получателя.
- **Картинки письма:** `POST /api/admin/email/assets` сохраняет исходные байты в существующий публичный Supabase Storage bucket `email-assets` и регистрирует `email_assets`: `path` — object key `campaigns/<timestamp>-<uuid>.<ext>`, `public_url` — прямой `/storage/v1/object/public/email-assets/…`. Ответ остаётся `{path, public_url}`. Лимит 3 МБ, JPEG/PNG/WebP/GIF, `cacheControl=31536000`, `upsert=false`; нет ресайза, пережатия или signed URL с истечением. `requireAdmin` обязателен, принимаются raw image и прежний multipart. Отправка (`rewriteEmailAssetUrlsForCache`) сохраняет прямой Storage URL, не заворачивает его в REG.RU `/api/email/asset`. Это относится и к тестам, и к массовой отправке через общий `prepareTrackedMarketingEmailHtml`. Старые Blob URL продолжают переписываться на `/email-cdn`, ранее сохранённые proxy URL не мигрируются автоматически; старые маршруты оставлены для совместимости. Импорт курса может вставить такие же image-блоки внутрь письма, на место строки `![подпись](https://…)`, и регистрирует эти файлы в `email_assets`.
- **Open/click UX:** пиксель открытия в новых письмах **включён** (`DISABLE_EMAIL_OPEN_TRACKING=false` или пусто). Выключить: `true` / `1` / `yes` / `on` на Production, Preview, Development, один деплой. Клик `GET /api/email/track/click` — Node: 302 сразу, запись в `after()`. `GET /api/email/track/open` — Edge, GIF сразу, запись одним RPC `record_first_party_email_open` в `after()` (миграция `20260927153000`). Переключатель — `emailOpenTrackingDisabled()` в `emailFirstPartyTracking.ts`.
- Карточка пользователя: `active_enrollments` + `POST …/messaging` `cancel_chain` (enrollment → `cancelled`); история sends — имена цепочки/письма/рассылки
- **Автоцепочки × удаление аккаунта:** `wipeUserAccount` вызывает `cancelActiveEmailAutomationsForUser` (все `active` enrollments контакта → `cancelled`) до `deleteUser`. `email_contacts.user_id` → `users(id)` **ON DELETE CASCADE** (`20260914132243`) — контакт рассылки удаляется вместе с аккаунтом, не остаётся в «Вся база». Due-send не шлёт, если контакта уже нет / `user_id` пуст (страховка). **Welcome (`account_registered`):** enroll после первого `users.onboarded_at` (мастер Harmonizer) + `auth.email_confirmed_at`; `cycle_key` = `onboarded_at`. OTP-only / «Не в гармонизаторе» в welcome не попадают; due-send отменяет enrollment без `onboarded_at`. Событие — trigger `trg_users_onboarded_email_welcome` → `POST /api/cron/email-welcome` (письмо 1 сразу, delay 0); страховка — `run_email_automations_every_5m`. **Предпроверка инвокера (`20260914130000`):** `invoke_run_email_automations` вызывает Vercel безусловно на тиках :00/:15/:30/:45 (enroller-фазы welcome-safety-net / C1 / C2 — задержки суточного масштаба), а на промежуточных 5-минутных тиках — только если есть `active` enrollment с `next_step_at <= now()` у активной непаузированной автоматизации (сюда входят и retry после сбоя send). Так due-письма и retry сохраняют 5-минутный SLA, а фон Vercel→PostgREST падает с 288 до ~96 запусков/сутки при отсутствии due-работы. Полный `sync_email_contacts_from_users` на welcome не гоняется (только `sync_email_contact_for_user`). **Пауза:** выключение ставит `paused_at` и не отменяет active enrollments / не шлёт due. Включение сдвигает `next_step_at` активных enrollments на длительность паузы (оставшееся ожидание до следующего письма сохраняется), затем `activated_at=now`, `paused_at=null` — новые события во время паузы не догоняются (welcome / C1 / C2). C1 срабатывает в `periodEnd+3d ≥ activated_at`; C2 в `last_seen|created+14d ≥ activated_at`. Сбой send — retry через 5 мин, до 5 попыток, затем шаг пропускается. **Повторная регистрация** с тем же email: skip при **активном** enrollment или том же `cycle_key`; иначе новый цикл.
- **Бесплатная заявка с лендинга** (`account_web` §3.4). Подписка выполняется независимо от заполнения поля «Текст под кнопкой». `apply_free_widget` создаёт контакт или возобновляет общую рассылку, включая `unsubscribed`, `exhausted`, `resting` и `retired`. Статус и фаза переходят в `active`, счётчики отдыха и проб обнуляются. `prepare_general_mailing_round` считает непрочитанный остаток с `mail_restart_at`, сохраняя события открытий и историю. Контакт снова доступен для следующей общей рассылки с учётом сегмента и языка. Жалобы и подавленные адреса (`complained`, `suppressed`) не разблокируются.
- При новой заявке одиночное письмо отправляется заново. Для активной цепочки `manual` с шагами в одной транзакции отменяется предыдущее активное прохождение этой цепочки у контакта и создаётся новое с позиции 0, задержкой первого шага и `cycle_key=free:<uuid>`. Отправка следует расписанию обычного обработчика. Проверка актуальности перед отправкой исключает уже отменённые шаги из ранее прочитанной очереди. Запрет `skip_email_automations` сохраняется. Другие цепочки и курсы не затрагиваются.
- Бесплатная заявка явно создаёт контакт даже до первого входа. У нового аккаунта нет сессии, подтверждения email или запущенного демо. Подтверждение проходит при обычном входе по коду. Аккаунт с заявкой в состоянии `sending` или `done` исключён из чистки неподтверждённых регистраций.
- **`sync_email_contacts_from_users`:** только `auth.users` с `email_confirmed_at IS NOT NULL` — неподтверждённый OTP не становится маркетинговым контактом и не входит в «Вся база» / «Все установившие» через app-sync. Upsert пишет **только изменившиеся** строки (`ON CONFLICT … WHERE … IS DISTINCT FROM`), `updated_at` бампается лишь при фактическом изменении; `upserted` в ответе = число реально записанных строк, а не размер базы.
- Карточка кампании `/admin/email/[id]`: заголовок «Рассылка»; статус RU (`черновик` / `отправка…` / `пауза` / `отправлено · дата` / `ошибка`); KPI после первых accepts; блок «Отправка» + «Отправить всем» / «Остановить» (пока не `sent`); копирование доступно
- Общий UI-фундамент: `EmailListRow`, `EmailDeliveryStats`, `EmailMessageWorkspace`; названия/копии — `emailNaming` (`emailListTitle`, `emailCopyName`) для рассылок и шагов. Письмо цепочки: `name` в GET steps; «Копировать» → `POST …/steps/[stepId]/copy` → редирект на копию (`… (копия)`); delay; `POST …/send` `{test_to}`. «Редактировать»: если название изменено и не сохранено — confirm «Новое название будет сохранено» → save → редактор (рассылка и шаг цепочки).
- Сегмент JSON дополнительно: `account_created_on_or_after|before` (`users.created_at`), `onboarded_on_or_after|before` (`users.onboarded_at`) — границы включительно (≥ / ≤)
- From display name: RU «Сергей Замковой», иначе «Sergei Zamkovoi» (`marketingSenderName`, как OTP); footer unsubscribe 14px; chrome/body **Arial 16px / line-height 24px**. Центр: `td align=center` + table `width:100%;max-width:560px;table-layout:fixed` (без `min-width:100%`). `-webkit-text-size-adjust:none`; `word-break:break-word` / `overflow-wrap:anywhere` на td/p (длинный непробельный кусок не раздувает канву). Ссылка в теле — одно слово: `word-break:normal` / `overflow-wrap:break-word`, без `break-all` (он резал адрес посередине, хотя целиком он помещался на следующую строку). Если видимый текст ссылки сам является URL, якорь — `inline-block; max-width:100%`, внутри `<wbr>` по правилам переноса URL (после `://` и `/`, перед `.` `-` `_` `?` `#` `%`, после `=` и `&`): целиком на следующую строку, если помещается в колонку; если длиннее колонки — разрыв только на этих границах. `<wbr>` не попадает в адрес при копировании и не пишется в сохранённый HTML редактора (только preview и send). Кнопки и картинки не трогаются. Ссылка «отписаться» в футере — `white-space:nowrap` (Яндекс iOS иначе режет слово). Preheader: `max-width:0`, без `&zwnj;`/`nowrap`. Preheader = первый видимый текст тела (`emailBodyPreheader`), не тема письма — иначе iOS Mail в списке показывает «тема + тема + начало тела». Явный `previewText` (если задан) перекрывает вывод из тела. Без MSO `width=560` (Яндекс iOS иногда читает условные комментарии). На `<p>` инлайн 16px + `<font size="3">`. Блоки: heading/text/image/button (legacy `logo` → `image` при parse)
- **Окно доступа на волну** (`warmup_plan.access_window_hours`, необязательное поле плана): перед постановкой волны в очередь. Уже вошедший «Навигатор» (нет живого демо и оплаченного тарифа) получает демо до `now+hours` — само гаснет обратно в «Навигатор». Живое демо не двигаем. Кто ещё не входил (`app_first_open_at`/`last_seen_at`/`onboarded_at` пусты) не получает дату демо, чтобы первый OTP по-прежнему выдал свои сутки. «Наставник» (`oracle`/`practitioner` с живым сроком) на те же часы становится «Мастер»; снимок срока пишется в `email_campaign_access_grants`, cron возвращает его, если за окно не куплен свой «Мастер». Долгий «Мастер» (срок пуст или дальше 48 ч) в такую волну не входит. Повтор волны не продлевает окно: грант уникален по `(campaign_id, user_id)`.
- **Отправка всей аудитории:** черновик не режет день на порции. `warmup_plan.sizes` по умолчанию `[1000000]` — одна непрерывная очередь на весь сегмент (`20261016014242`: то же значение у колонки и у всех черновиков, где ещё лежала лестница `500/500/1000/1000/2000/2000/3000`). Дневные порции в 16:00 больше не ставятся. `split_half` и `pinned_next_wave_at` остаются только у уже отправленной кампании, где этот план записан. `warmup_plan.wave_base_sent` — `sent_count` на старте текущей порции; порция **не** закрывается, пока `queued + sent_this_wave < next_wave_size`. Набор — upsert пачками по 200. В набор попадают только контакты без строки в этой кампании: `failed`/`sending` автоматически не переставляются (зависшие `sending` повторяет claim). Если upsert ничего не вставил и очередь пуста, кампания завершается (`sent` или пауза до следующей порции), а не пересчитывает сегмент на каждом 5-минутном тике. **Отправка пачками (с 2026-10-06):** воркер берёт ≤100 строк одним RPC `claim_email_campaign_batch` (статус `sending`, общий `batch_key`), шлёт их одним запросом Resend `/emails/batch` с `Idempotency-Key = batch_key`, затем одним RPC `finalize_email_campaign_batch` записывает статусы, `resend_id`, ключи пикселя, `last_sent_at` контактов и счётчики кампании. Три обращения к базе на пачку вместо ~9 на письмо. Между пачками в коде 120 с. Сколько строк отдать и как часто — строка `email_send_pace` (`20261016161000`): `batch_limit` 1–100 и `claim_interval_seconds` 60–900, по умолчанию 100 и 120 (`20261016220000`): на Small 16 октября 2026 эта ступень ни разу не ушла в жёлтую зону. Тот же запуск воркера делает второй заход через 120 с; если интервал ещё не прошёл, claim пустой. При 100/120 это две пачки по 100 за тик крона, около 2400 писем в час. Поля `warmup_plan.batch_limit` и `warmup_plan.claim_interval_seconds` перекрывают строку для одной кампании. Потолок 100 — один запрос Resend. Вебхук `email.sent` подтверждается сразу и в базу не пишется — статус уже стоит после `finalize`. Если запись «доставлено» не успела из‑за таймаута, ответ всё равно 200: иначе провайдер повторяет тот же вызов и добивает соединения. Отказ и жалоба по-прежнему отвечают ошибкой и повторяются. Если соединений уже 65 или больше, крон волну не начинает (на Small это оставляет запас от потолка 90). **Тормоз по здоровью базы:** перед пачками воркер замеряет тривиальный `select` к `email_campaigns`; дольше `CAMPAIGN_DB_SLOW_MS` (1 500 мс) или ошибка — тик пропускается и `send_slow_strikes += 1`; третий подряд → `send_halted_at`, `status=paused`, `send_halt_reason` (видно в карточке), админ продолжает кнопкой «Отправить». Успешная пачка сбрасывает страйки. Resend HTTP 429 / 4xx — строки возвращаются в `queued` (429) или `failed`; сетевая ошибка / 5xx / несовпадение числа id — строки остаются `sending` и через 15 мин (`CAMPAIGN_STALE_BATCH_MINUTES`) переотправляются с тем же `Idempotency-Key` и тем же `track_id` (= id строки отправки), поэтому дубля письма не будет. Resend 409 `invalid_idempotent_request` (ключ уже использован) считается sent, не failed. `claim_email_campaign_batch` search_path включает `extensions` (pgcrypto). `finalize` чистит temp-таблицу через `DELETE … WHERE true` (safeupdate). Размер пачки — `CAMPAIGN_BATCH_SIZE` (1–100). Профиль SES пачек не имеет — те же строки уходят по одному письму через `sendMarketingEmail`. Получатели сортируются по самой поздней из дат: открытие приложения (`users.last_seen_at`), открытие или клик письма (`email_contacts.last_open_at`, `last_click_at`) и импортированная активность (`users.getcourse_last_activity_at`). `claim_email_campaign_batch` берёт пачку в этом порядке (`20261020151508`). `created_at` строки очереди записывает тот же порядок. `audience_cap` (опционально; PATCH) ограничивает письмо N самыми свежими. `GET …/campaigns/[id]` отдаёт `progress`. `POST …/send` → `sending` + drain в `after()`. `POST …/halt` останавливает очередь. Повторный send не трогает `sent|delivered|opened|clicked`. Lease `send_lease_until` + RPC `try_lock_email_campaign_send` не дают двум воркерам слать одно письмо. Пока `sending` — UI read-only + «Остановить». Когда eligible кончились — `sent`.
- **Публичный origin писем:** `EMAIL_PUBLIC_BASE_URL=https://harmonizer.zamkovoi.yoga` (трекинг кликов/открытий, отписка, картинки). `harmonizer-ten.vercel.app` для ссылок в письмах не используется: `*.vercel.app` блокируется в РФ. Уже отправленные письма хранят старый хост в HTML и сами не переписываются. Cron и вебхуки провайдеров остаются на алиасе `vercel.app`.
- **Отписка (публично, без логина):** персональный токен на `email_contacts.unsubscribe_token` (24 байта hex). URL `EMAIL_PUBLIC_BASE_URL/unsubscribe?t=` HMAC-подписывается, если задан `EMAIL_UNSUBSCRIBE_SECRET`. Алиасы: `/unsubscribe/email`, `/api/unsubscribe`; query `t` или `token`. GET — сразу `marketing_status=unsubscribed` (запись не удаляется) + страница «Вы отписаны». Ошибка чтения контакта (таймаут / 502–504) не показывается как «Ссылка недействительна»: один повтор, затем страница «Не получилось отписать» (8 локалей, HTTP 503), чтобы почтовый клиент и человек открыли ссылку ещё раз. / «Я больше не буду отправлять вам подобные письма.» на языке контакта (8 локалей); POST — RFC 8058 One-Click (`List-Unsubscribe=One-Click`), ответ `200 OK` без подтверждения в браузере. Цепочки `active` → `cancelled`. В теле письма: `{{unsubscribe_url}}` и кнопки с надписью «Отписаться»/Unsubscribe/… привязываются к персональной ссылке при send; клик по отписке **не** идёт в first-party click tracking. Send (Resend и SES) всегда шлёт `List-Unsubscribe` + `List-Unsubscribe-Post`. Выборка получателей кампании всегда только `marketing_status=active` (отписавшиеся / bounce / spam-complaint не получают писем).
- **Молчание и пробы** (`20261204170000`, уточнение `20261204180000`, точка отсчёта `mail_restart_at` — `20261231010000`). Считаются только обычные рассылки (`email_campaigns`): письмо со статусом `sent`/`delivered`/`opened`/`clicked`. Письма автоцепочек и курсов в счёт не входят и не возвращают человека в общую базу. Если у контакта задан `mail_restart_at`, непрочитанный остаток считается только по письмам с `created_at >= mail_restart_at`; прежние открытия остаются в истории. Шесть таких писем подряд без открытия: кто не открыл ни одной обычной рассылки → `marketing_status=exhausted`, `mailing_exit=never_opened` (повторных проб нет). Кто открывал обычную рассылку хотя бы раз → `mailing_phase=resting`: следующие 6 общих рассылок (`all_contacts`) пропускает, затем получает две обычные общие. Не открыл обе — снова 6 пропусков. Три круга без открытия → `exhausted`, `mailing_exit=probes_failed`. Открытие или клик обычной рассылки возвращает `resting` и `exhausted` в обычный список; отписка, жалоба и `suppressed` не возвращаются. `exhausted` и `resting` не останавливают цепочку: кто в неё попал, получает все её письма, и новая цепочка для `exhausted` тоже стартует. Отписка, жалоба и `suppressed` цепочку по-прежнему останавливают. Раунд считается один раз, когда общая кампания впервые становится `sending`. На этом же старте заново проверяются те, кто ещё в обычном списке. В «Всю базу» молчащий попадает только в свою пробную рассылку.
- Preview (`EmailInlinePreview`) = iframe с тем же `wrapMarketingEmailHtml` (колонка 560px), что уходит в Resend. Высота iframe = высота контента (collapse → measure outer table); не сохраняет высоту от предыдущего/длинного письма. `normalizeEmailBodyHtml`: у `<p>` margin 0; пустой абзац = одна пустая строка; `<br>` без доп. интервала. **Save:** `sanitizeEmailRichHtml` / `sanitizeEmailBlocks` чистят paste-bloat (class, Apple/Word font longhands) в `blocks_i18n` + `html_body` — preview ≈ send. У ссылки с `background` сохраняются заливка, рамка, `display`, белый `color` и `text-decoration:none`: превью строится из блоков и проходит эту очистку, а редактор показывает сырой HTML. Без этого кнопка урока оставалась белым текстом на белом фоне только в просмотре. Новое изображение по умолчанию `100%` (на всю колонку). В поле ширины можно задать px. У `<img>` — integer `width`/`height` (из `naturalWidth`/`naturalHeight` блока или probe при `prepareMarketingEmailHtml` на send). В редакторе ссылка внутри текста подчёркнута (`email-richtext a`).
- Список `/admin/email/automations`: в карточке цепочки шаги показывают **`name`** (`emailListTitle`), не тему.
- `GET /api/admin/email/deliverability?days=7|30|90` — KPI, series, recent problems (с `user_id` / `display_name`), Resend suppressions, статус tracking домена; KPI bounce подписан «Не доставлено»
- `POST /api/admin/email/deliverability` — `{action:"suppress"|"unsuppress", email?}`
- UI: `/admin/email/deliverability` (метрики + просмотр Resend list; без sync на GET); цифры статусов подписки (>0) → `/admin/email/contacts?status=`
- `GET /api/admin/email/contacts?status=` — список контактов по `marketing_status` (до 200)
- **Open/click:** редирект `GET /api/email/track/click` всегда (Resend tracking на `.ru` недоступен). Пиксель `GET /api/email/track/open` (Edge + RPC) вставляется в HTML, когда `DISABLE_EMAIL_OPEN_TRACKING` не равен `1`/`true`/`yes`/`on`. Ключи в `email_tracking_keys`. Bounce/complaint — webhook провайдера (Resend и/или SES).
- **Адрес получателя:** `normalizeMarketingRecipient` перед Resend/SES. Убирает невидимые символы, берёт адрес из `Имя <email>` и заменяет кириллические двойники латинских букв. Адрес, который после этого всё ещё не латинский, не уходит провайдеру: админка получает короткое сообщение, а не сырой HTTP 422.
- **Пустой cron:** `POST /api/cron/email-campaigns` и `POST /api/cron/email-automations` до загрузки раннера отвечают `{ skipped: "idle" }`, если нет волны, отката master-гранта или (вне тиков :00/:15/:30/:45) due-enrollment. Раннер подключается динамическим `import()` только когда работа есть.
- Cron daily `20 5 * * *` → `invoke_sync_email_suppressions` → `/api/cron/email-suppressions-sync` — Resend suppressions → `email_contacts` **только если** `EMAIL_MARKETING` = Resend; иначе skip. Жёсткий отказ/спам — сразу через webhook.

**Send:** `sendMarketingEmail()` → Resend или SES по `EMAIL_MARKETING`; provider message id пишется в `resend_id`.

**Webhooks**

- `POST /api/webhooks/resend-marketing` — Resend Svix/Bearer (`RESEND_MARKETING_WEBHOOK_SECRET`).
- `POST /api/webhooks/ses-marketing?token=` — SES via SNS (`SES_MARKETING_WEBHOOK_SECRET`); SubscriptionConfirmation supported.
- OTP (from `@zamkovoi.yoga` / subject «sign-in code» / «код входа») на Resend webhook **игнорируется** — тот же аккаунт Resend может слать OTP; в marketing deliverability не пишется.
- `GET …/deliverability` при агрегации тоже отфильтровывает исторические OTP-события по from/subject.

Оба пути → `applyMarketingDeliveryEvent`. У шага цепочки счётчик пишется сразу. У рассылки вебхук меняет только строку этого письма (статус, отписка, открытие); общие цифры кампании (`delivered_count` и соседние) пересчитываются одним проходом `refresh_email_campaign_counters` (`20261016025609`), а не `+1` на каждое событие. В проход входят кампании `sending`/`paused` и уже отправленные за последние 14 суток (`20261021132644`). Пиксель открытия помечает строку этого письма `opened` и не увеличивает `opened_count` кампании (`20261016040000`). Match по `resend_id` (= Resend id или SES MessageId). Сам проход запускает pg_cron `refresh_email_campaign_counters_hourly` в минуту :07 (`20261021132651`) прямо в Postgres, без запроса на Vercel; если соединений уже 65 или больше, этот час пропускается. `invoke_run_email_campaigns` вызывает тот же проход только когда есть волна или откат доступа.

| Event (Resend / SES) | Действие |
| --- | --- |
| sent / Send | send status |
| delivered / Delivery | `delivered_count` |
| opened/clicked / Open/Click | статус строки письма; цифра карточки — часовой пересчёт (и тот же проход, когда крон реально берёт волну) |
| bounced Permanent / Bounce Permanent | `bounced_count` + local suppressed (+ Resend suppressions API if Resend) |
| bounced Transient + subType MailboxFull | `bounced_count` + local suppressed (маркетинг стоп; OTP не трогаем) |
| bounced Transient (прочее) | bounce counter, **no** suppress |
| complained / Complaint | `complained_count` + local complained |

**Публично:** unsubscribe (`GET|POST /unsubscribe`, `/unsubscribe/email`, `/api/unsubscribe`) · webhook.

## 3. Данные

Tables as in B2 + indexes on `email_events(created_at)`, `(event_type, created_at)`.

**`email_contacts.source = 'widget'`** (`20261007190000`): a buyer from a landing-page payment widget, or a contact created by a free landing request (`apply_free_widget`). Added after payment or a free request without a consent question (product decision). A later purchase sets `unsubscribed` back to `active` (`resubscribeContactOnPurchase`). A free request also returns `exhausted` and resting/retired contacts to the regular list; see «Бесплатная заявка с лендинга». `complained` and `suppressed` stay. Campaigns and automations still send only to `active`. Purchase letters (catalog letter, webinar invite, recording) go out through `sendMarketingEmail` regardless of status. If the catalog row has `after_pay_mode=automation`, the catalog letter is not sent: a course purchase starts the course chain, a generic automation is enrolled with `enrollContactManual`. They use `wrapMarketingEmailHtml` with `footer: null` and no `List-Unsubscribe` header: the buyer gets only the authored text, with a blank line in the editor kept as a blank line in the inbox. A manual send from the user card (`POST /api/admin/users/[id]/messaging` `send_campaign`) uses the same letter without that footer and without `List-Unsubscribe`. A campaign sent to its segment, and an automation step, still add the marketing footer. The whole letter is one language (`webinarNoticeCopy.ts`). The recording letter is the subject and body written on the admin tab (the template already has the greeting and the signature).

**`email_events` — только значимые события (с 2026-10-06).** `email.sent` и `email.delivered` строк не создают: статус письма живёт в `email_campaign_sends.status` (дедуп по рангу `queued<sent<delivered<opened<clicked<bounced/complained/failed`). Для bounce / complaint / failed / delayed / opened / clicked хранится компактный `payload` `{type, created_at, data:{to:[1 адрес], bounce{type,subType,message}, failed{reason}, suppressed, click{link}, complaint}}` вместо сырого вебхука (~830 Б → ~150 Б). Исторические sent/delivered удалены миграцией (75 600 строк, 114 МБ → 4 МБ; база 227 → 120 МБ). Отчёт deliverability берёт sent/delivered из `email_campaign_sends` (+ `email_automation_sends`, у которых известно только «sent») по `created_at`, остальные ряды — из `email_events`.

`email_campaign_sends` (`20261006020000`): status CHECK + `sending`; колонки `batch_key uuid`, `claimed_at`; индекс `(campaign_id, status)` вместо `(campaign_id)`. `email_campaigns`: `send_slow_strikes int`, `send_halt_reason text`; autovacuum агрессивнее (кампании: порог 50 строк, fillfactor 70; контакты 2 %/200; sends 2 %/500). RPC (service_role): `claim_email_campaign_batch(p_campaign_id, p_limit, p_stale_minutes)` → строки + email/locale/token/статус контакта/display_name; `finalize_email_campaign_batch(p_campaign_id, p_results jsonb)` → `(sent, failed, skipped)`; `apply_email_campaign_delivery(p_resend_id, p_event_type, p_send_status, p_counter, p_record_event, p_detail, p_suppress_status, p_touch)` → jsonb `{send_id, contact_id, campaign_id, duplicate}` или `null`, если id не письмо кампании (вебхук тогда идёт по пути автоматизаций). Тела `claim`/`finalize` переопределены: `20261006101500` (`search_path = public, extensions` для `gen_random_bytes`), `20261006102000` (`DELETE FROM _batch_results WHERE true` под safeupdate); исходный `20261006020000` тоже правит finalize на `WHERE true`.

`email_campaigns` (`20260915184713`): status CHECK включает `paused`; колонки `warmup_plan`, `warmup_wave_index`, `next_wave_at`, `next_wave_size`, `audience_cap`, `send_halted_at`, `send_lease_until`; индексы due (`sending`/`paused`) и `email_campaign_sends` queued; RPC `try_lock_email_campaign_send` / `unlock_email_campaign_send` (service_role); cron job `run_email_campaigns_every_5m` → `invoke_run_email_campaigns`.

`email_campaign_access_grants` (`20260924201000`): PK `(campaign_id, user_id)`; `kind` ∈ `trial`|`master`; снимок `previous_tier` / `previous_expires_at` / `previous_trial_expires_at`; `revert_at` / `reverted_at`; RLS off для anon/authenticated, только `service_role`. Индекс due на `revert_at` где `kind=master` и `reverted_at IS NULL`. `invoke_run_email_campaigns` также due, если пора откатить master-гранты (cron → `revertDueMasterGrants` перед send).

## 4. Roadmap

| Шаг | Содержание |
| --- | --- |
| **A–D** (эта спека) | Кампании + цепочки + deliverability |
| **A2** | CSV-импорт *(отложено)* |
| **E** | Формы подписки сайта |
| **F** | UX push list/create как у писем |

## 5. Ограничения

- Open/click ≈ pixel/link tracking.
- Gmail rarely emits `complained`.
- Resend suppression list is **region-wide** (affects all domains in region).


## Отступы и связь с уроками курса

Общий `courseMarkdownHtml` использует `shared_core/courseInline.ts`: поддерживаются жирный, курсив, зачёркивание и HTTPS-ссылки, включая подпись/экранированные символы. Авторский HTML экранируется. Правило сохранения пустых строк прежнее; существующие HTML-письма и записанные шаги не перегенерируются при изменении редактора урока.

Конвертация course Markdown сохраняет каждую авторскую пустую строку явным email-safe абзацем, одиночный перевод — `<br>`. Восемь известных копий пилота исправляются миграцией `20261118010000`; последующие ручные правки защищены условием совпадения. GET автоцепочки дополняет шаг `course_lesson_id` для перехода к учебному редактору; текст письма и текст урока сохраняются независимо. Первые письма семи практикумов `month-*`, кроме `month-health`, содержат абзац со ссылкой на `https://zamkovoi.yoga/yoga7-lessons` между кнопкой урока и подписью. Письмо `month-health` и практикум `month-neck` этим абзацем не дополнялись. Русские вводные письма интенсивов `intensive-*` содержат абзац про Гармонизатор и вкладку «День» со ссылкой `https://zamkovoi.yoga/hru/` перед фразой «Каждый день в полночь»; письма других локалей этим абзацем не дополнялись.


### Завершение курса без урока

Course runner после учебных писем поддерживает отдельный `completion_email_step_id/completion_mail_at` из снимка прохождения. Это обычный редактируемый шаг той же course-цепочки, но без course_lesson; общий generic runner по-прежнему не отправляет course-enrollment. Курсор, Resend idempotency key, аренда, sends/статистика/cleanup работают также для последнего письма. Его доставка не управляет показом курса/архивным доступом. Первый допустимый слот — 07:00 не раньше окончания показа последнего реального урока, в тесте — ускоренная граница.


### Письма «Месяца наслаждений»

Миграция `20261118040000` импортирует course-цепочку `course_month-pleasure` с восемью шагами: семь учебных писем и завершающее без course_lesson. Тексты взяты из утверждённого авторского Markdown; общий первый image-блок — собственная GIF 530×135 (`email-assets/courses/month-pleasure/m2_email-f006de02dc78.gif` через публичный `/email-cdn`), `align=center`. Цепочка не активирована; подготовка теста не создаёт email-enrollment и не отправляет письма.


Редактор писем использует ту же нормализацию пустых абзацев (`emailTextBlockHtml`), что итоговый HTML: и общий экран блоков, и contentEditable показывают `<p></p>`/`<p><br></p>` как явную пустую строку. Вход в редактирование не схлопывает авторские интервалы; повторное сохранение сохраняет количество пустых абзацев и одиночные `<br>`. Ускоренное завершающее письмо курса (+120 секунд после последнего урока) не сокращает трёхдневный показ на «Дне».


Миграция `20261118060000` импортирует `course_month-strength`: восемь неактивных email-шагов, из них последний без нового урока. Авторские тексты/пустые строки сохранены из утверждённого MD; шапка — собственная PNG 530×125 (`email-assets/campaigns/1795005080738-natxf3.png` через публичный email CDN), первый image-блок `align=center`. Подготовленный тест не создаёт email-enrollment и не отправляет письма.


Быстрый content-тест курса выдаёт все материалы сразу; course runner отправляет учебные письма и отдельное завершающее подряд с паузой 600 мс, прежними lease/ключами/счётчиками и остановкой при ошибке. Остаток после лимита времени забирает следующий cron, успех не дублируется. Normal/timed-курсы сохраняют прежний календарь и один шаг за проход. Запуск выполняется новым service-only start_course_content_test; сам импорт писем не запускает.


### Письма «Месяца любви»

Миграция `20261118080000` импортировала неактивную цепочку `course_month-love`: семь учебных писем и одно завершающее без урока. Тексты/HTML совпадают с последней авторской программой; первый image-блок каждого письма — собственная PNG 530×125, align=center, `email-assets/courses/month-love/m4_email-6b6406763ee6.png` через публичный email CDN. Подготовка теста не создаёт email-enrollment и не отправляет письма.


## Интервалы в списке автоцепочек

Список автоцепочек для trigger_type=course показывает только реальные интервалы в днях: course_lessons.gap_days у учебных писем, courses.day_card_extra_days у отдельного завершающего письма. GET /api/admin/email/automations дополняет шаг курса nullable course_delay_days; при отсутствии привязки — null и «—» в UI, без подстановки ложного нуля. Курсы выводятся как 0д/2д/7д, обычные цепочки сохраняют +Nч из delay_hours. Это только отображение; редактирование, расписания, текущие прохождения и отправки не меняются.


## Письма «Месяца свободы»

Миграция `20261118150000` создала неактивную цепочку `course_month-freedom`: 7 учебных писем и отдельное завершающее без урока. Авторские тексты взяты из утверждённого MD готовым импортом; общий первый image-блок PNG 530×154, align=center, `email-assets/courses/month-freedom/m5_email-9b2159e146d3.png` через email CDN. Content-тест завершён: 8/8 писем отправлено, ошибок нет; Сергей подтвердил результат.


## Письма «Месяца мудрости»

Миграция `20261118160000` создала неактивную цепочку `course_month-wisdom`: 7 учебных писем и отдельное завершающее без урока, из последнего утверждённого MD. Общая шапка — GIF 530×163, align=center, `email-assets/courses/month-wisdom/m6_email-f78b85e22f8b.gif` через email CDN. Авторские тексты сохранены; по отдельной команде выполнен content-тест: 8/8 писем отправлено, ошибок нет. Сергей подтвердил результат.


## «Месяц святости» — импорт 18.11.2026

«Месяц святости» (`month-holiness`) импортирован 18.11.2026 из последнего отредактированного Сергеем Markdown готовым MD→JSON→SQL конвейером. Применена только `20261118170000_month_holiness_content.sql` через Supabase CLI; перед применением dry-run показал одну эту миграцию. 7 материалов, 7 Vimeo, 8 писем (последнее без урока), два существующих practiceId; интервалы `[0,2,7,3,4,3,4]`. Доступ 90 дней после последнего урока подтверждён Сергеем: последняя выдача D23, обычное завершение D26, доступ D113, вебинарное окно обычного прохождения D28. Новая приложенная PNG 533×168 сохранена в `content/courses/assets/month-holiness-email.png`, SHA-256 `c7a920a26246dbcefa0c44ce1a9f790b1d5339eda59cdf271298e3310d4aaa2a`; email CDN `email-assets/courses/month-holiness/m7_email-c7a920a26246.png`, align=center. Тест `95ba252f-d5c2-4da6-95a1-4af4b91e8492` для sergei@zamkovoi.yoga / Europe/Moscow только prepared: расписание пустое, 0 отправок, started_at/next_mail_at/last_error NULL; цепочка неактивна. Код приложения не менялся, новый билд не нужен. Запуск ждёт отдельной команды «запускай»; commit/push не выполнялись.


## Импорт «Месяца М+Ж» (18.11.2026)

Миграция `20261118180000` импортировала неактивную `course_month-male-female`: 5 учебных писем и отдельное завершающее без урока из последнего авторского MD. Собственная PNG 600×232 через email CDN, align=center; тексты сохранены. Тест `24761edc-4ffb-490f-aee5-f86c1e99ebba` только prepared, 0 отправок, ошибок нет; запуск требует отдельной команды Сергея.


### Завершение проверки практикумов, 18.11.2026

18.11.2026 Сергей подтвердил результат «всё хорошо» и поручил общий commit/push для «Месяца М+Ж», «Месяца святости» и всех оставшихся практикумов. Этап переноса практикумов завершён; следующий этап — интенсивы, их импорт этим поручением не запускался. «Месяц М+Ж»: 5/5 уроков, 6/6 писем; «Месяц святости»: 7/7 материалов, 8/8 писем. Оба content-теста запущены отдельными командами и завершили отправку без ошибок; прежние отметки prepared выше описывают состояние на момент импорта. Мобильный код не менялся.

## Два письма ежедневного интенсива

Интенсив использует существующий trigger_type=course, редактор и восемь локалей subject/html/blocks_i18n. У него ровно два шага без привязки к отдельному уроку: intro_email_step_id сразу, completion_email_step_id в 07:00 дня 30-го урока. Отдельный mail_schedule прохождения выбирает эти шаги; обычные курсы с null mail_schedule остаются на прежних учебных/финальном шагах. Один runner сохраняет claim/finish, журнал, suppression, сверку пользователя/адреса и provider key course/:enrollment/:position. Review отправляет обе записи последовательно, обычный режим ждёт календарной даты. Окончание просмотра не отправляет письма заново. Авторские тексты о ежедневных письмах по прямому решению Сергея не исправляются. В русском вводном письме перед «Каждый день в полночь» стоит абзац про Гармонизатор; остальные локали вводного письма сохранены без этого абзаца. В списке цепочек интенсив обозначен «Сразу» / «День 30, 07:00», чтобы не выдавать условные 30 суток за точный интервал.

### RU-кнопка браузерного урока (21.11.2026)

Course runner перед общей подстановкой имени персонализирует `{{course_lesson_url}}` → https://zamkovoi.yoga/cabinet/lesson.html?enrollment=…&lesson=… только для RU-письма, связанного с настоящим уроком. Кнопка повторяет подпись и цвет кнопки этого урока в GetCourse; неизвестный урок получает зелёную «Открыть урок». Общий `courseLessonEmail` добавляет кнопку в старые шаблоны без неё, заменяя только известное предложение доступа, и используется новым машинным импортом. Авторская остальная копия/полезные ссылки сохраняются. Ссылку конкретной покупки не сохраняют в общем шаблоне. Финальное письмо без урока, письма интенсива из mail_schedule, другие локали/автоматизации остаются прежними; отправленные письма не меняются. Персонализация выполняется именно course runner, а не обычным тестовым send редактора без прохождения.

## Письма по консультациям и платежам с виджетов

Покупателю уходит существующее письмо продукта. Для неоплаченной консультации дополнительно предусмотрено одно напоминание с возвратом к сохранённому вопросу через час после отправки контактов. После публикации голосового ответа отправляется персональная ссылка на плеер. Замена ответа обновляет срок и создаёт новое уведомление.

Владельцу поступает письмо о подтверждённой покупке с виджета с суммой, валютой, временем и покупателем. Для консультации письмо содержит прямую ссылку в админку. Событие оплаты и запись для отправки письма создаются в одной транзакции. Адрес владельца берётся из `PAYMENT_ALERT_EMAIL`. Повтор вебхука использует тот же ключ письма. При неопределённом исходе отправки через SES запись переходит в `review`, чтобы исключить автоматический дубль.
