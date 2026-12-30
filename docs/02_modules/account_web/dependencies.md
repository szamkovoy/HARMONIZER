---
id: 02_modules/account_web/dependencies
title: Account Web Dependencies
version: 1.27
updated: 2026-12-31
depends_on: [02_modules/account_web/spec]
code_refs:
  [
    modules/account/core/openAccountCabinet.ts,
    modules/account/core/presentCabinetBrowser.ts,
    modules/account/core/useModalDismissForBrowser.ts,
    modules/account/core/accountLinksConfig.ts,
    modules/account/ui/MembershipEventsBridge.tsx,
    modules/access/ui/AccountGateDialog.tsx,
    _legacy_web/app/api/account/session/route.ts,
    web_cabinet/cabinet/index.html,
  ]
---

## 1. Зависит от

- `marketing_email` — регистрация бесплатного продукта использует контакт и обычную автоцепочку с ручным запуском. Исключения из очистки Auth и возврат в общую базу см. в `marketing_email/spec.md`.

- **`profile` (auth)** — `useAuth()` даёт `authUser`, `profile`, `refreshProfile`, `signOut`; OTT-запрос и `deleteAccountRemote` подписываются `getSupabaseAccessToken()`. `MembershipEventsBridge` монтируется в `app/_layout.tsx` строго под `AuthProvider`. Профиль вызывает `DELETE /api/account/delete` при «Удалить аккаунт».
- **`subscription`** — `baseTierFromRow` / `hasActiveTrial` / `TIER_ORDER` для детекта смены уровня; `VISIBLE_PAID_PRODUCT_TIERS` для `upgradeTiers` в overview. Сервер использует vendored-копию `_legacy_web/modules/access` (`scripts/sync-vercel-server-modules.mjs`).
- **`i18n`** — тексты `gate.*` и `tier.*` из JSON-каталога; язык страницы кабинета передаётся параметром `lang` (из `getResponseLocale()`), словари страницы зашиты в `web_cabinet/cabinet/index.html` (8 локалей) и НЕ входят в i18n-sync gate.
- **`infra`** — Vercel-роуты `/api/account/*` (общие утилиты `_legacy_web/app/api/_utils/supabase.ts`); Supabase-таблицы `web_ott_tokens`, `app_config`, `payment_contracts`, `payment_events`, `payment_alert_sends`, `payment_renewal_failures`, `lava_product_catalog` и service-role RPC `apply_subscription_renewal` / `record_yookassa_renewal_failure` (`20261116120000`, миграция применена в production 2026-11-17); publication `supabase_realtime` для `users`.
- **`marketing_email`** — письма о конце оплаченных 30 дней, об отказе продления, об отказе первой оплаты из кабинета (тариф, 30 дней, вебинар, книга) и об отказе оплаты с виджета (`runWidgetFailedNotices`) уходят через `sendMarketingEmail` / `wrapMarketingEmailHtml` без футера отписки (письмо о покупке). `wipeUserAccount` отменяет активные `email_automation_enrollments` через `cancelActiveEmailAutomationsForUser` (`emailAutomationRunner`), чтобы рассылки не шли после удаления аккаунта.
- **`location`** — `resolveBillingGeo`: приоритет `users.country_code` (только GPS/Nominatim; не обнуляется при позднем отказе в гео), иначе эфемерный `GET /api/geo/ip-country` (VPN egress = страна VPN; **не** пишется в `users.country_code`). Таймаут 800 мс без sticky EUR/IP в SecureStore. Сервер: Vercel `x-vercel-ip-country`, fallback **ipwho.is**.
- **`webinars`** — разовая оплата вебинара (ONE_TIME) через Lava или ЮKassa: вебхук успеха upsert `webinar_registrations`; `MembershipEventsBridge` детектит one_time `kind=webinar` через `GET /api/account/purchases/last` после визита в кабинет с **любым** ctx и показывает модалку `gate.webinarPaid.*`; `WebinarScreen` повторно проверяет `isRegistered` в foreground; кнопки «Отменить запись» нет.
- **Lava.top (внешний)** — `gate.lava.top`: `POST /api/v3/invoice` (провайдер в `paymentProvider`; Apple Pay у разового счёта EUR/USD — `paymentProvider: UNLIMINT` и `paymentMethod: APPLE_PAY`, на v2 способ не уходит; при не-2xx, кроме отказа по email, повтор `POST /api/v2/invoice` с `paymentMethod`; для тарифа — `successful_return_url` / `failure_return_url` / `cancel_return_url` (поддерживаются только v3), PayPal только EUR/USD), `GET /api/v1/invoices/{id}` (один-два раза, только если pending-счёт висит 10–22 минуты), `GET /api/v1/subscriptions/{id}` (статус подписки + фактические списания; сверка продлений с 2026-11-17), `GET /api/v2/products` (только cron `/api/cron/lava-catalog` раз в 10 минут пишет общий кэш `lava_product_catalog`; страницы читают кэш и не ждут Lava; просроченный каталог не выдаётся как текущая цена; российский checkout и конфигурация для подтверждённого RU не обращаются к Lava), `DELETE /api/v1/subscriptions`, вебхуки `/api/account/webhooks/lava`. Маппинг — `payment_offers`. Используется при `PAYMENT_LAVATOP_ENABLED` + `REGION=INT` (или country-match). См. `lava_integration.md`, `docs/04_workspace/payment_gateways.md`.
- **ЮKassa (внешний)** — `api.yookassa.ru/v3`: create payment (redirect; подписки с `save_payment_method`, 403 → retry без save; тариф возвращается на `/pay/return`, статус читаем GET payment), charge saved method, GET payment, POST refund (админка); уведомления на `/api/account/webhooks/yookassa` (+ `refund.succeeded`). Цены RUB — `payment_catalog`. Выбор — `resolvePaymentGateway({ country })` (`PAYMENT_YOOKASSA_ENABLED` + `REGION`). Cron `/api/cron/yookassa-renewals`. Cancel/wipe → methods `inactive`. Fee 2.5% (`YANDEX_GATEWAY_FEE_RATE`). Ops: `docs/04_workspace/payment_gateways.md`.
- **Supabase Edge Function `hz-proxy` (2026-11-17)** — публичный запасной путь виджетов лендингов: `https://<project-ref>.supabase.co/functions/v1/hz-proxy/api/widget/*` → `harmonizer-ten.vercel.app` (только `/api/widget/*`, метод/тело/заголовки насквозь, IP посетителя как `X-Harmonizer-Client-Ip`). `widget.js` обращается к нему автоматически при сбое основной базы (`data-api`, обычно `https://zamkovoi.yoga/hz`) либо через 1,5 с ожидания валидной GET-конфигурации; POST не распараллеливается. REG.RU-кэш конфигураций разделён по адресу запроса и IP посетителя (см. `infra/spec.md`, `DEPLOY.md`). Изменения функций — `supabase functions deploy hz-proxy` (CLI v2; в v3 сначала миграция `config.toml` с `[inbucket]` на `[local_smtp]`).
- **FX-источники (внешние, settlement)** — Т-Банк `GET https://api.tinkoff.ru/v1/currency_rates` (категория `DebitCardsOperations`); ЦБ через `https://www.cbr-xml-daily.ru/daily_json.js`. Цепочка T-Bank → CBR; суточный кэш `fx_daily_quotes` (дата по Москве); при сбое Т-Банка в этот день — только ЦБ до завтра. Результаты — `payment_settlements` + net-колонки на `payment_contracts`.
- **`courses`** — после оплаты `tier=course` вызываются `prepare_course_purchase` и `startPreparedCourse`, затем `runCourseEmails`; возврат — `revoke_course_purchase`. Обычная автоцепочка без slug курса — `enrollContactManual` из `marketing_email`.

## 2. От него зависят

- `courses`: `openAccountCabinet` / `useAccountLinksEnabled` для кнопки из пустой карточки «Мои курсы». Оплата продукта `tier=course` готовит и запускает обычное прохождение (`prepare_course_purchase` / `startPreparedCourse`); возврат отзывает его (`revoke_course_purchase`).

- **`subscription`** — `AccountGateDialog` / `AccountUpsellPanel` вызывают `openAccountCabinet()` / `prefetchAccountCabinetOtt` и `useAccountLinksEnabled()`; gate скрывает свой Modal через `useModalDismissForBrowser` (`beforeOpen: hideAndWait`) и держит компонент смонтированным (`visible={flag}`), пока native dismiss не завершится.
- **`profile`** — ссылки «Выйти» / «Удалить аккаунт» на `app/(tabs)/profile.tsx` (`deleteAccountRemote`).
- **`admin_panel`** — KPI/графики **net**-выручки и `/admin/payments/stats` читают `payment_settlements` (`lavatop` / `yookassa`); ручной леджер `payments` — отдельно как гранты.
- **Веб-страница кабинета (standalone на zamkovoi.yoga)** — контракт `POST /api/account/session` и `GET /api/account/overview` (форма `AccountOverview`); при изменении полей overview синхронно править `web_cabinet/cabinet/index.html`. При `provider = lavatop` страница шлёт `POST /api/account/checkout` с `method` (`paypal` | `applepay`). Виджет лендинга шлёт `via` на `POST /api/widget/:id/checkout`. Оферта — статика Vercel `/cabinet/offer/{lang}.json` (только по клику). Страница не должна отдаваться через тему WordPress.

## 3. Контрактные точки риска

- **CORS** — `/api/account/session|overview` отвечают только для `ACCOUNT_CABINET_ALLOWED_ORIGIN`. Смена домена сайта = правка env + `API_BASE` в `web_cabinet/cabinet/index.html`.
- **Форма `AccountOverview`** — единственный контракт «Vercel API ↔ страница кабинета»; поле `tier` наружу никогда не равно `practitioner` (маппится в `oracle`).
- **`app_config.account_links_enabled`** — читается клиентом напрямую из Supabase (RLS anon+authenticated на этот ключ) с fail-safe `false`; персист последнего явного значения; удаление строки = скрытие всех кнопок ЛК. Краткий PostgREST 503 (schema cache) не должен оставлять кнопку скрытой навсегда — ретраи + персист.
- **Realtime на `users`** — требует, чтобы строка оставалась в publication `supabase_realtime` и RLS-select своей строки не сузился; иначе подхват уровня деградирует до foreground-refetch. С 2026-09-14 подписка **не постоянная**: канал живёт 30 мин после `markCabinetVisit` (`openAccountCabinet.ts` → `subscribeCabinetVisit`), поэтому любой новый call-site, который ведёт пользователя платить, обязан проходить через `markCabinetVisit` — иначе мгновенного подхвата не будет (останется foreground-refetch).
- **Секрет `ACCOUNT_CABINET_SECRET`** — ротация мгновенно инвалидирует активные кабинетные сессии (это ок: страница перезапросит OTT-переход из приложения).
- **Цены в кабинете** — из overview: общий кэш `lava_product_catalog` или `payment_catalog` (ЮKassa/RUB). Смена Lava-цены появляется после успешного cron-обновления; просроченный кэш не показывается как текущая цена. Смена ЮKassa — SQL/`payment_catalog`.
- **Хостинг кабинета** — standalone HTML на том же origin (`https://zamkovoi.yoga`), иначе CORS сломает `session`/`overview`. После оплаты ЮKassa return без OTT опирается на `sessionStorage` кабинетной сессии.
- **Маппинг `payment_offers`** — Lava: язык/тариф = строка + продукт в Lava. ЮKassa RUB — строки `payment_catalog`.
- **Вебхуки Lava** — 2xx останавливает ретраи: «неизвестный контракт» → 200; транзиентные ошибки БД — 5xx. Смена `LAVATOP_WEBHOOK_SECRET` — одновременно в ЛК Lava и Vercel.
- **Страницы `/pay/*`** — живут на `harmonizer.zamkovoi.yoga` (REG.RU-прокси; 303 и urlencoded-формы проходят). Токен подписан `ACCOUNT_CABINET_SECRET`: ротация секрета гасит ссылки «Оплата не удалась» (24 ч) и из писем о продлении (10 дней) — человек попадёт на «Ссылка устарела» → кабинет. Разовые продукты Lava «30 дней» — `payment_offers` `oracle_30d` / `master_30d`; цены в Lava задаются вручную в карточках.
- **Вебхуки ЮKassa** — секрета нет: ЮKassa не подписывает тело и не шлёт своих заголовков. Перед любым изменением контракта платёж перечитывается `GET /v3/payments/{id}`. URL уведомлений в кабинете ЮKassa должен совпадать с production Vercel origin.

- **`courses`** — `cabinet/lesson.html` использует read-only `/api/courses/browser` без кабинетной сессии; сервер проверяет конкретное прохождение/урок и возвращает общую с Profile notice при окончании доступа. Самостоятельных правил сроков и копии текстов на странице нет.

Раздел админки использует `consultations.id` и `payment_contracts.consultation_id`. Письма владельцу и клиенту передаются транспорту `marketing_email` через очередь `widget_mail_jobs`.
