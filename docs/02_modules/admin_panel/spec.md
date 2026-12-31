---
id: 02_modules/admin_panel/spec
title: Admin Panel Spec
version: 1.36
updated: 2026-12-31
depends_on: [02_modules/subscription/spec, 02_modules/infra/spec, 02_modules/author_presence/spec]
code_refs:
  [
    _legacy_web/app/api/admin/payment-catalog/saveCatalogProduct.ts,
    _legacy_web/app/admin/layout.tsx,
    _legacy_web/app/admin/_components/AdminChrome.tsx,
    _legacy_web/app/admin/_components/DashboardPulse.tsx,
    _legacy_web/app/admin/_lib/supabaseBrowser.ts,
    _legacy_web/app/admin/_lib/adminApi.ts,
    _legacy_web/app/admin/_lib/adminDates.ts,
    _legacy_web/app/admin/_lib/countryNamesRu.ts,
    _legacy_web/app/admin/login/page.tsx,
    _legacy_web/app/admin/page.tsx,
    _legacy_web/app/admin/payments/page.tsx,
    _legacy_web/app/admin/payments/stats/page.tsx,
    _legacy_web/app/admin/payments/catalog/page.tsx,
    _legacy_web/app/api/admin/payment-catalog/route.ts,
    _legacy_web/app/api/admin/payment-catalog/[id]/route.ts,
    _legacy_web/app/admin/users/stats/page.tsx,
    _legacy_web/app/api/admin/me/route.ts,
    _legacy_web/app/api/admin/dashboard/route.ts,
    _legacy_web/app/api/admin/feedback/route.ts,
    _legacy_web/app/api/admin/feedback/attachments/[id]/route.ts,
    _legacy_web/app/api/admin/users/route.ts,
    _legacy_web/app/api/admin/users/[id]/route.ts,
    _legacy_web/app/api/admin/users/[id]/dialogs/route.ts,
    _legacy_web/app/admin/users/[id]/dialogs/page.tsx,
    _legacy_web/app/api/admin/users/stats/route.ts,
    _legacy_web/app/api/admin/payments/route.ts,
    _legacy_web/app/api/admin/payments/unsuccessful/route.ts,
    _legacy_web/app/api/admin/payments/[id]/route.ts,
    _legacy_web/app/api/admin/payments/stats/route.ts,
    _legacy_web/app/api/admin/_utils/payments.ts,
    _legacy_web/app/api/admin/_utils/membershipFromPayments.ts,
    _legacy_web/app/api/admin/metrics/route.ts,
    _legacy_web/app/api/admin/prompts/route.ts,
    _legacy_web/app/api/admin/stories/process/route.ts,
    _legacy_web/app/api/admin/stories/cleanup/route.ts,
    _legacy_web/app/api/_utils/supabase.ts,
    _legacy_web/public/admin-manifest.json,
    modules/access/core/tiers.ts,
    modules/support/core/supportClient.ts,
    modules/metrics/core/appOpen.ts,
    modules/location/acquireAndPersistUserCoordinates.ts,
    supabase/migrations/20260708010000_admin_panel_tier_foundation.sql,
    supabase/migrations/20260708160000_support_messages.sql,
    supabase/migrations/20260708170000_payments_users_admin.sql,
    supabase/migrations/20260708180000_admin_dashboard_metrics.sql,
    supabase/migrations/20260708190000_payments_edited_at.sql,
    supabase/migrations/20260710023000_reconcile_expired_memberships.sql,
    supabase/migrations/20260721120000_admin_dashboard_pulse.sql,
  ]
---

## 1. Назначение

Внутренняя админ-панель владельца продукта (единственный пользователь, только русский язык, не публикуется в сторах). Встроена в существующий Vercel-проект `_legacy_web` как обычные роуты: UI-страницы `app/admin/*` (PWA, mobile-first) и серверные API `app/api/admin/*`. Управляет контентом сообщества (сторис, видео, вебинары), коммуникациями (уведомления, обратная связь), пользователями/тарифами и наблюдаемостью (метрики, промпты).

Полный план внедрения (этапы 0–8) — в утверждённом плане «Архитектура админ-панели HARMONIZER»; спека описывает только реализованное.

## 2. Публичный контракт

`POST /api/admin/courses/tests` (requireAdmin) поддерживает prepare/start/cleanup с отдельным явным подтверждением старта/очистки. Письма курса доступны в существующем редакторе; тип `course` нельзя менять на generic. Подсказка объясняет календарь курса; delay_hours отдельных шагов его не меняет. Пауза письма не приостанавливает выдачу уроков.


**Авторизация (реализовано, этап 0):**

- **`requireAdmin(req): Promise<string>`** (`_legacy_web/app/api/_utils/supabase.ts`) — гейт каждого роута `app/api/admin/*`: `requireUser` (JWT) + проверка `public.user_roles.role = 'admin'` через service client. 401 без токена, 403 без роли, 503 если Auth/API недоступны. `requireUser` сначала валидирует JWT через PostgREST (без `/auth/v1/user`), затем один `getUser` с таймаутом 8s — чтобы зависание Auth не блокировало всю админку.
- **`POST /api/admin/login`** — серверный password-grant (обход зависаний browser → Supabase Auth): body `{ email, password }` → `{ access_token, refresh_token, user, ... }` или 401/403/504. Клиент применяет токены через `applyAdminServerSession` (stubs browser → `/auth/v1/user` during `setSession` — тот же хрупкий edge, что ломал password-grant; роль admin уже проверена на сервере).
- **`GET /api/admin/me`** — проба «я админ» для клиентского гейта: `{ userId, displayName }` или 401/403.

**Сторис (реализовано, этап 1, доработано 2026-07-10):** `GET /api/admin/stories`, `POST /api/admin/stories/process`, `PATCH/DELETE /api/admin/stories/[id]`, `POST /api/admin/stories/cleanup`, UI `/admin/stories`. `GET /api/admin/stories` теперь opportunistically запускает cleanup истёкших published non-evergreen stories перед возвратом списка, а регулярное удаление поддерживается тем же helper + hourly cron invoke `cleanup-expired-stories`. Контракт и данные — в `02_modules/author_presence/spec.md` (владелец функциональности).

**Вебинары:** `GET/POST /api/admin/webinars` (`GET ?limit=&offset=` + infinite scroll), `GET/PATCH/DELETE /api/admin/webinars/[id]`, `PUT /api/admin/webinars/[id]/recording` (черновик письма, `is_published=false`). Сохранение опубликованного анонса со ссылкой на комнату отправляет приглашения. Кнопка «Отправить письмо участникам» на вкладке «Запись» отправляет письмо и не публикует запись в приложении (см. `webinars` spec). Ответ содержит `notices: { sent, failed, already }`. UI — вкладки Анонс/Запись; у записи нет обложки, русский шаблон уже вставлен. Контракт — `02_modules/webinars/spec.md`.

**Видео и комментарии (реализовано, этап 2):** `GET/POST /api/admin/posts` (`GET` — cursor infinite scroll, `limit` default 20), `GET/PATCH/DELETE /api/admin/posts/[id]`, `PATCH/DELETE /api/admin/comments/[id]` (модерация: скрыть/удалить; клик по автору → `/admin/users/[id]`), UI `/admin/posts` («Видео»; +`/new`, `/[id]` — `PostEditor`: дата публикации + длительность ЧЧ/ММ/СС (`duration_seconds`), статусы Черновик/Планируется/Опубликовано; без галочки кнопка «Запланировать»). Контракт — в `author_presence`.

**Уведомления (фаза F, list-first):** `GET /api/admin/notifications?page=&limit=50&user_id=` — список; `POST` `{draft:true}` → черновик (`sent_at=null`) или без draft — сразу send (карточка пользователя); `PATCH /[id]` — правка черновика; `POST /[id]` `{action:"send"|"delete"}`. UI: `/admin/notifications` infinite scroll + «Новое»; редактор `/admin/notifications/[id]`. Exact copy на `users.locale`. Контракт — `02_modules/notifications/spec.md`.

**Рассылки / marketing_email:** nav «Рассылки» → `/admin/email` (`?page=&limit=50&user_id=`, UI — infinite scroll); цепочки `/admin/email/automations` + редактор `[id]` (welcome = мастер Harmonizer, не OTP; выкл. = пауза, у уже записанных интервал до следующего письма замораживается); deliverability; карточка пользователя — Общее/Гармонизатор, письма/пуши ≤10 + «все», send (без футера «отписаться»; рассылка по сегменту его сохраняет), launch chain, `skip_email_automations`, отмена оплаты. Контракт — `02_modules/marketing_email/spec.md`.

**Клиентский гейт:** `adminFetch` — Bearer + mutex на `refreshSession`, `AdminApiError` со статусом; опциональный `timeoutMs` (дефолт 45s; перевод видео — 180s); `AdminChrome` вызывает `signOut` только при 401/403 от `/api/admin/me` (сетевые сбои не разлогинивают). `getBrowserSupabase()` (`supabaseBrowser.ts`): (1) перед `createClient` подчищает из `localStorage` непригодные `*-auth-token` сессии — нет access/refresh, битый JSON, `expires_at`/JWT `exp` в прошлом или в margin 90 c (число или строка; legacy `currentSession`); (2) ставит узкий фильтр `console.error` на известные refresh `AuthApiError` / `AuthSessionMissingError` от supabase-js, чтобы Next.js 15 dev overlay не перекрывал `/admin/login` после отозванного refresh (задание пароля через Auth Admin API). Без этого `_recoverAndRefresh` / auto-refresh пишет `console.error` даже когда сам удаляет сессию.

**Поддержка (реализовано, этап 5):**

- Таблица `support_messages` (`20260708160000_support_messages.sql`): `user_id`, `body`, `created_at`, `processed_at`. RLS: пользователь пишет/читает свои, админ — всё; API идёт через service role.
- Вложения: бакет `support-attachments` (private, JPEG/PNG/WebP ≤ 3 МБ) + `support_message_attachments` (max 3, cascade). Клиент: `POST /api/support/uploads` → `{path,token,signedUrl}`; PUT через **`FileSystem.uploadAsync`** на `signedUrl` (path с bucket `support-attachments/…`; иначе InvalidSignature). Fallback: `fetch(fileUri).arrayBuffer()` + `uploadToSignedUrl` (не base64). Без `expo-image-manipulator`. `SupportModal`: warm пикера; «Открываю галерею…» / «Отправляю…»; Cancel закрывает форму. Админ: «Файл N» → `adminFetchBlob`; bulk DELETE; бейдж из `unprocessedSupportCount`.
- Клиент: `modules/support` — `sendSupportMessage()` (insert под RLS, лимит 4000 симв.) + `SupportModal` как **View-overlay** (не RN `Modal`): медиатека открывается поверх формы без её размонтирования; иначе PHPicker поверх Modal ломает тачи, а hide-on-pick даёт «форма пропала». Пикер: `preferredAssetRepresentationMode: Compatible` (HEIC→JPEG). Клавиатура: iOS — `KeyboardAvoidingView` `padding` + center; Android — `paddingBottom = IME` + `flex-end`. Успех/ошибки — `AppDialog`. Тексты — i18n `support.*`.
- Админ: `GET|DELETE /api/admin/feedback` — `GET ?limit=&offset=` → `{ messages, total, unprocessedCount, limit, offset }` (вложения в списке — только metadata); `GET /api/admin/feedback/attachments/[id]` (байты через service-role + Bearer; signed URL private bucket в браузере давал пустую вкладку), `PATCH|DELETE /api/admin/feedback/[id]`, UI `/admin/feedback` с infinite scroll по 50.

**Пользователи и платежи (реализовано, этап 6):**

- Таблица `payments` (`20260708170000_payments_users_admin.sql` + `20260708190000_payments_edited_at.sql`) — леджер выдачи **подписок** (`oracle`/`practitioner`/`master`): `amount/currency/tier/paid_until/source('manual'|'store'|'promo')/comment` + `edited_at`. RLS admin-only. Разовые **книга/вебинар** в этот CHECK не входят — грант через `payment_contracts` (`grantOneTimeAddon`).
- `PATCH /api/admin/users/[id]` с `tier=book|webinar` — создаёт active `payment_contracts` (one_time); для вебинара + регистрация на ближайший опубликованный (или `product_ref`). Дата окончания для addons не нужна.
- RPC `admin_search_users` (`20260728160000`): `p_query`, `p_tier` (product free/oracle/master), `p_locale`, `p_country_code`, `p_city`, `p_marketing_status`, `p_onboarded_from/to`, `p_created_from/to`, `p_limit` — security definer + join `auth.users` + left join `email_contacts`; execute только service role.
- `GET /api/admin/users?…` — фильтры + пагинация: `limit` (default 50, max 100), `offset`; ответ `{ users, total, limit, offset }`. Фильтры: `access` (trial/navigator/oracle/master/**not_in_harmonizer**/**email_only**), activity days, addon, locale/geo/marketing, onboarded/created ranges; **sort** + `order`. RPC `admin_search_users` (+ `p_offset`) и `admin_count_users` (`20260809230000`). UI: счётчик «Всего/Найдено», поиск по кнопке «Найти» (не на каждый keystroke), infinite scroll по 50; чипы сегментов; «Добавить пользователя». После списка — batch-enrich `auto_renew_cancelled` + `current_period_end` / `subscription_status`.
- `POST /api/admin/users` — ручное добавление в маркетинговую базу без OTP (`createUser` + `email_confirm`, `crm_imported_at`, сегмент email_only). Body: `email` (обяз.) + опц. имя/фамилия/телефон/страна/город/`birth_date`. Пустые и UI-placeholder строки (`Имя`, `Фамилия`, `Телефон`, `Город`…) **не** пишутся в БД — только реально заполненные поля. До create не вызываем `generateLink` (иначе ложный «уже есть» и пустой CRM-профиль). Незавершённый auth-only ряд дописывается в CRM и возвращает **201**. Реальный дубликат — **409** `{ code:"exists", userId, email }`, если уже есть `crm_imported_at` или «живой» вход в Гармонизатор (`onboarded_at` / `last_seen_at` / `app_first_open_at`). UI после успеха — «Пользователь добавлен» + ссылка на карточку / «Закрыть». Список: для email_only — `getcourse_last_activity_at` (если есть); страна/город из полей строки (без доп. запросов); в карточке списка — имя + фамилия, если фамилия есть.
- Карточка `/admin/users/[id]`: блок **Общее** — имя (жирный заголовок) + «изменить» → модалка `PATCH {action:"set_name"}`; без дублей Имя/Фамилия и без UUID в UI; для импорта Геткурса — «Регистрация в Геткурсе» + «Последняя активность в Геткурсе» (`getcourse_last_activity_at`); курсы — «Курсы в Геткурсе». Блок **Гармонизатор** только при `onboarded_at`: шапка = бейдж + «Отменил автоплатеж» + период тарифа (`current_period_end` без renewal-grace; «с» = начало 30-дневного биллинга = `period_end − 30d`, не дата онбординга) + «изменить» (`set_access`); ниже только «Регистрация» / «Последняя активность» (+ след. списание при active). Ссылка **«Диалоги ассистента (7 дней)»** → `/admin/users/[id]/dialogs` (`GET/PATCH /api/admin/users/[id]/dialogs`): лента `daily_dialog_archives` по `started_at`, бейдж исхода, отметка разбора. Клиент приложения таблицу не читает. Колонка `crm_legacy_id` удалена (`20260808190000`). `email_history` (рассылки, цепочки и письма о вебинаре из `webinar_notice_sends`: «вебинар · Приглашаю на вебинар» / «Запись вебинара», ссылка на `/admin/webinars/[id]`) со статусом доставки; уведомления — прочитано/нет. `DELETE …/subscription` — отмена оплаты. `POST …/messaging` — `launch_chain` / `cancel_chain` / `send_campaign`. `GET /api/admin/users/stats?days=7|30|90|all` — всего = `onboarded_at IS NOT NULL`; «Распределение по тарифам сейчас»; «Покупали допов» = unique users с active `payment_contracts` webinar/book за период.
- `GET /api/admin/payments/unsuccessful` — вкладка «Неуспешные», один список по времени: `failed`; `cancelled` с `failure_reason` на `renewal` / `lapsed`; pending старше часа (статус `abandoned` не вводится). До 100 строк каждого вида до объединения. Строка скрывается, если другой контракт того же человека (`buyer_email` или `user_id`) с тем же `tier` + `product_kind` + `product_ref` стал оплатой (`active`, `refunded` или `cancelled` без renewal/lapsed) в течение 3 суток после времени строки. Сумма и валюта не сравниваются. Запись в `payment_contracts` не удаляется. Ответ `{ rows }`. Колонки: время, email (ссылка на `/admin/users/<id>`), продукт, сумма, шлюз, что случилось (отказ / брошен / продление), причина. Вкладка оплаченных контрактов называется «Успешные».
- `GET /api/admin/payments?limit=&offset=` — единый список: ручные гранты (`payments`) + оплаченные контракты шлюза (`payment_contracts` active/cancelled/refunded; Lava.top и ЮКасса). Ответ `{ payments, total, limit, offset }`; у gateway-строк есть `product_kind` / `product_ref` — UI показывает «подписка» / «разовый тариф» / «разовая оплата», у грантов — «грант». Суммы **gross** в исходной валюте. Default `limit=50` (max 200). Email: сначала `buyer_email` на строке, Auth Admin — только для пропусков (избегает 504/timeout). UI — infinite scroll. `PATCH /api/admin/payments/[id]` — только гранты (`gw:*` запрещён). Хелпер: `_utils/paymentLedger.ts`.
- `POST /api/admin/payments/refund` — `{ contractId, mode: lavatop_mark|yookassa_api|yookassa_mark|manual_mark }`. `manual_mark` — ручные гранты книги/вебинара (`provider=manual`); без текста про Lava.top.
- `GET /api/admin/payments/stats?days=&grain=&currency=` — **Статистика выручки** (net): сверху тарифы (Lava+ЮКасса) → блоки Lava.top / ЮКасса → «Общая динамика» → «по странам»; `days` = `7|30|90|all` (при `all` зерно принудительно `week`, `range_all_time: true`); валюта/зерно из query. UI `/admin/payments/stats` — периоды 7/30/90/«Всё время», разделитель перед «Дни/Недели». Пустой блок ЮКасса — «Оплат нет», без бейджа «скоро».
- **Каталог продуктов → «Создать бесплатный продукт»**. `POST /api/admin/payment-catalog` создаёт только бесплатную строку. Общий редактор и PATCH позволяют менять название, описание, активность и действие после получения (без письма, одиночное письмо с обязательной русской версией, активная цепочка с ручным запуском и шагами). Цены, офферы и пропуска скрыты и недоступны через API. Тип существующего продукта не меняется.
- **Виджеты лендингов**. Выбор бесплатного продукта автоматически убирает настройку карт и цены из формы и предпросмотра. Режим «Вопрос перед оплатой» для бесплатного продукта недоступен. Поле перехода принимает полный `http://` или `https://` адрес либо остаётся пустым. Пустое поле означает благодарность внутри формы. Вставка в WordPress общая для платного и бесплатного продуктов, см. `account_web/spec.md` §3.4.
- `GET /api/admin/payment-catalog` / `POST /api/admin/payment-catalog` / `PATCH /api/admin/payment-catalog/[id]` — «Каталог продуктов» (`payment_catalog`: title, description ≤128, amount RUB, `lava_offer_id` (проверяется по общему кэшу каталога Lava, куда cron кладёт все страницы списка), `webinar_credits`/`webinar_window_days`, `letter_subject_i18n`/`letter_body_i18n`, `after_pay_mode` у платных `letter|automation`, у бесплатных ещё `none`, `automation_id`; tier/kind/currency/`product_ref` read-only). POST создаёт только бесплатную строку. GET добавляет `lava` (продукт, оффер, цены из общего кэша `lava_product_catalog`, read-only) и `lavaError`. Страница не ждёт ответ Lava. UI `/admin/payments/catalog`: мини-карточки (ЮKassa ₽ + Lava €/$) → форма с выбором оффера Lava (поиск, `GET /api/admin/lava-offers` читает общий кэш; параметр `fresh` больше не обходит его). Открытый продукт пишется в адрес `?id=`; ссылка вверху формы — «Продукты» и возвращает к списку, стрелка браузера «назад» тоже. Со списка ссылка вверху ведёт в «Платежи». После оплаты радиокнопка: одиночное письмо (поля письма по локалям) или автоцепочка (список `GET /api/admin/email/automations`). Для `automation` без выбранной цепочки сохранение отклоняется. `spb_practicum` («Практикум в Санкт-Петербурге», 2500 ₽) и `surcharge` («Доплата», 13000 ₽) без оффера Lava; `yoga_course` («Месячный курс йоги с 20% скидкой», 24000 ₽, оффер Lava привязан); `diagnostics` («Диагностика», 3000 ₽), `consultation` («Консультация», 10000 ₽), `healing_session` («Целительная сессия», 30000 ₽) и `talk_30` («30 минут общения», 3000 ₽) — тоже с оффером Lava и своим виджетом. Строки `course` отличаются `product_ref` и после оплаты запускают автоцепочку курса: восемь «Учебный курс …» по 20000 ₽, восемь «Практикум …» по 9950 ₽, семь «Интенсив …» по 9950 ₽, «Практикум "Месяц здоровья шеи"» за 9950 ₽ и учебные курсы «Йога для ЖКТ» и «Мужская сила» за 4950 ₽. `book_print` («Книга «Йога — путь волшебника» (типографская)», 2500 ₽) — отдельный продукт от электронной книги; после оплаты уходит одиночное письмо с просьбой прислать адрес. В кабинет приложения эти продукты не выводятся.
- `GET|POST /api/admin/payment-widgets`, `GET|PATCH|DELETE /api/admin/payment-widgets/[id]` — виджеты лендингов (`payment_widgets`; POST `copy_from` = копия). UI `/admin/payments/widgets` (список, копировать, удалить) и `/admin/payments/widgets/[id]` (слева элементы с порядком/видимостью и их тексты по локалям, благодарность, оформление, код вставки с `data-lang`; справа предпросмотр через тот же `/widget.js`). Кнопка «Виджеты» в шапке `/admin/payments`.
- `POST /api/admin/translate` `type: "fields"` — `{ fields: {key: text}, source_locale?, fill_locales? }` → `{ translations: { locale: {key: text} } }` (тексты виджета, письмо продукта; `{{name}}` сохраняется).
- UI: `/admin/users`…, `/admin/users/[id]` (история = гранты + Lava.top + ЮКасса в карточке-секции «История платежей»; «Редактировать» только у грантов), `/admin/payments` — плоский список записей под заголовком страницы (без вложенного блока «История платежей»). Бренд шлюзов: **Lava.top** / **ЮКасса**.

**Дашборд «пульс» (реализовано, этап 7 → pulse 2026-07-21):**

- Главная `/admin` — `DashboardPulse`. Контролы: `7|30|90|all` (дефолт **7**) + `day|week` (`all` → только `week`) + валюта ₽/€/$. Порядок блоков: рег/активность → Lava.top/ЮКасса → LLM (топ-3 токенов за 24ч) + страны → воронки Наставник/Мастер.
- RPC `admin_dashboard_pulse` (v3 + `20260809160000` / `20260809220000` / `20260809223000`): KPI — пользователи **4 числа**: всего (все `users`) / с Гармонизатором (`onboarded_at`) / активны 24ч / 7д; когортная конверсия (рег / купили oracle / купили master за период); распределение тарифов «сейчас» **только среди onboarded** (CRM email-only не в Демо/Навигатор/…); series с итогами; воронки подписки oracle/master (мес. 1–7): глубина = невозвращённые `payment_settlements` на **первом** оплаченном subscription-контракте (не re-checkout); месяц k≥2 в расчёте только после `(k−1)×30d`; UI: число и **% / ширина от 1-го месяца** (монотонно не шире предыдущего шага); пока `eligible=0` — «ещё рано», не 0%; ручные гранты не входят. LLM 24ч + серия токенов; geo по новым за период. KPI «Выручка» — net Lava.top+ЮКасса за период. Верхний ряд KPI — `text-base`.
- `GET /api/admin/dashboard?range=&grain=&currency=` → pulse + overlays net-settlements (`revenue_gateways_net` / lava / yukassa series) + alerts.
- `GET/DELETE /api/admin/users/[id]` — карточка с `country_code`/`city`; delete через общий `wipeUserAccount` (cancel шлюзов → `buyer_email` → deleteUser); платежи сохраняются. Список платежей: имя из `users.display_name`, иначе local-part email.
- Клиент: `app_open` → `last_seen_at` (троттлинг 30 мин); payload `{ platform, version?, build? }` (`Platform` + `expo-application`); `maybeSyncUserGeoPlace` → `country_code`/`city` вызывается и при throttle события (и после GPS в онбординге).
- **Cleanup OTP-ghosts:** hourly `cleanup_unconfirmed_auth_users` (cron `35 * * * *`, в реестре `ensure_harmonizer_cron_jobs`). Удаляет только `auth.users` где `email_confirmed_at IS NULL` **и** `last_sign_in_at IS NULL` **и** `created_at < now()-1h` (TTL = жизнь OTP), без admin/payments/contracts/onboarded/last_seen. Подтверждённые аккаунты при повторном OTP **не** затрагиваются (`email_confirmed_at` остаётся). Отдельное исключение для заявок бесплатного виджета описано в `marketing_email/spec.md`. Обычная попытка OTP сама по себе не создаёт контакт рассылки.

**Промпты (реализовано, этап 8):**

- `GET /api/admin/prompts` — сводка по `prompt_key` (активная/последняя версия, число версий). `GET /api/admin/prompts/[key]` — все версии (+ `resolved_model` = `getModelByHint(model_hint)` из `AI_MODEL_*`). `POST /api/admin/prompts/[key]` — новая версия (version = max+1, метаданные наследуются, `activate` — деактивирует остальные). `PATCH /api/admin/prompts/versions/[id]` — активация (единственная активная на ключ; деактивировать активную напрямую нельзя) и правка notes. `POST /api/admin/prompts/test` — playground: рендер шаблона + прогон на **той же** resolved-модели, без `AI_MODEL_FALLBACK` (`maxDuration 120`), в БД не пишет.
- UI `/admin/prompts` (список ключей) и `/admin/prompts/[key]` (версии, редактор шаблона, playground с автозаготовкой `{{переменных}}` — значения из `prompts.variables`, если заданы; рядом с «Прогнать» — id модели). В т.ч. `affirmation_generate` / `affirmation_refinement` / `breath_practice_interpretation` (живой шаблон `POST …/practice-interpretation`; playground seed `{{outcome}}` с `seriesInsights`).
- Временный Prompt Studio (`/api/ai/prompt-studio` + `middleware.ts` + WordPress-страница) выведен из эксплуатации: роут и middleware удалены, функциональность покрыта этим разделом. `PROMPT_STUDIO_TOKEN` в Vercel больше не нужен.

**Загрузки:** `POST /api/admin/uploads` `{bucket: 'story-media'|'post-covers', contentType}` → signed upload URL (браузер грузит напрямую в Storage, мимо лимита тела Vercel). Для stories raw upload: файлы ≤45 MiB — signed URL в `tmp/stories/*`; **>45 MiB и до 100 MiB** — chunked `POST /api/admin/stories/upload-chunk` (части в shared Storage `story-media/tmp/stories/sessions/*`, не в `/tmp` isolate), сборка в `process` (обход Supabase Free global limit 50 MiB без Pro). После загрузки — `POST /api/admin/stories/process` (клиентский `adminFetch` timeout 180s; Vercel `maxDuration` 120). На Free-тарифе `supabase config push` **не** поднимет global limit выше 50 MiB (402); chunked path — штатный.
- **Клиент админки** (`app/admin/_lib/`): `getBrowserSupabase()` — anon-клиент только для аутентификации (email/password, сессия в localStorage); `adminFetch(path, init)` — fetch к `/api/admin/*` с Bearer текущей сессии. Данные админка получает **только через API** (service role на сервере), не прямыми запросами к БД.

**Списки (канон UI):** одна карточка на запись (`AdminListCard` / `rounded-2xl border … gap-3`), не строки внутри одного `divide-y` блока. Так устроены сторис, видео, вебинары, уведомления, рассылки, письма цепочек, поддержка, пользователи, платежи. **Infinite scroll** (sentinel + `useAdminInfiniteScroll`): пользователи, платежи, поддержка, вебинары, уведомления, рассылки; видео — cursor (`before_created_at`/`before_id`). Сторис / промпты / каталог — без (малый объём). Где безопасно — корзина в правой части карточки + confirm (уведомления, рассылки, видео, вебинары, шаги цепочки, сторис; платежи/пользователи с списка — нет).

**UI-каркас (реализовано, этап 0):**

- `app/admin/layout.tsx` — тёмная тема (палитра `modules/ui/theme.ts`, Tailwind v4), PWA-манифест `public/admin-manifest.json` (`start_url`/`scope: /admin`), `robots: noindex`.
- `AdminChrome` — гейт по фазам `checking/admin/anonymous` (редиректы на `/admin/login`), навигация: сайдбар (desktop) + нижняя панель (mobile). Разделы: Дашборд, Сторис, Видео, Вебинары, Уведомления, Поддержка, Пользователи, Платежи, Промпты.
- `/admin/login` — email/password через Supabase Auth; после входа дополнительная проверка `/api/admin/me` (не-админ выкидывается с ошибкой).

## 3. Внутренняя архитектура

- Один деплой с остальным сервером; никакого отдельного проекта Vercel.
- Service role key живёт только в серверных роутах (`createServiceSupabase()`); браузерный клиент — anon key.
- Роль admin назначается вручную SQL-ом (`supabase/README.md` §«Как назначить себе роль admin»).
- Стили — Tailwind v4 без конфига (v4 через `@import "tailwindcss"`), иконки lucide-react. RN UI-kit (`modules/ui/`) на веб не переносится; заимствуются только цветовые токены.
- Формат дат админки централизован в `app/admin/_lib/adminDates.ts`: везде `ДД.ММ.ГГГГ` и `ДД.ММ.ГГГГ ЧЧ:ММ`; сохранение срока оплаты из date-input добавляет текущее локальное время браузера, а не `23:59`.
- Stories upload flow стал двухшаговым: browser signed-upload только складывает raw media в `story-media/tmp/stories/*`, а финальная запись в `stories` создаётся лишь после `process`-роута. Это снижает вес клиентского контракта и держит crop/transcode/poster/thumb generation полностью на сервере.

Предпросмотр и редактор писем используют относительный `/email-cdn/` для известных публичных URL картинок; сохранение и отправка сохраняют абсолютные адреса. Контракт и ограничения — `marketing_email/spec.md`, «Предпросмотр картинок в админке».

## 4. Конфигурация

- Env (уже есть в `_legacy_web/.env.local` / Vercel): `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`.
- Миграция `20260708010000_admin_panel_tier_foundation.sql`: `users.membership_tier` расширен до `free/oracle/practitioner/master` (данные `premium` → `oracle`), добавлен `users.membership_expires_at` (истечение ручного гранта/оплаты; NULL = бессрочно). Семантика доступа — `modules/access/core/paidAccess.ts` (см. subscription).

## 5. Известные ограничения

- Вход только email/password: если аккаунт владельца создан через Apple/Google OAuth, пароль нужно один раз задать в Supabase Studio (Authentication → Users).
- Все разделы этапов 0–8 реализованы; заглушек не осталось.
- `is_admin()` в RLS остаётся защитой на уровне БД; серверные админ-роуты работают через service role + `requireAdmin` и на RLS не полагаются.
- Списки платежей показывают **gross** (как платил пользователь). Выручка (дашборд / `/admin/payments/stats`) — **net** в выбранной валюте: шлюзы из `payment_settlements` (комиссия + FX; `provider` lavatop|yookassa), гранты из `payments.net_amount_*`. Воронки Наставник/Мастер считают все `payment_contracts` подписок (оба шлюза). Renewal ЮKassa — cron `yookassa-renewals` по сохранённым `payment_method_id` (см. `payment_gateways.md`).
- KPI active_24h/7d на пульсе — по `users.last_seen_at` (заполняется с клиента при `app_open`); до раскатки нового клиента цифры занижены. Серия `active_users` в pulse — distinct `user_id` в `user_event_log` за бакет.
- Geo (`country_code`/`city`) появляется только после раскатки клиента с persist reverse-geocode; исторической ретроспективы нет — `meta.partial` содержит `geo`, пока срез пуст.
- LLM load/top-tokens зависят от событий `dialog_turn` / `llm_prompt_size` (пишутся из communicator dialog после успешного insert хода). Пока логов мало — `meta.partial` включает `top_tokens_sparse`; карточки не притворяются нулевой истиной без оговорки.
- Пороги алертов захардкожены в `/api/admin/dashboard` (`TOKEN_ALERT_THRESHOLD_24H=80000`, `LLM_ERROR_ALERT_THRESHOLD_24H=15`); UI настроек порогов пока нет.
- Stories media pipeline рассчитан на короткий контент: фото до 30 МБ, raw video до **100 МБ** и до **45 секунд**. Ограничения enforced уже на upload/process-роутах, чтобы `ffmpeg` укладывался в serverless runtime.


## Просмотр и редактор урока из письма

Текстовые блоки урока имеют визуальную панель: жирный, курсив, зачёркивание, заголовок/абзац, вставка подписанной HTTPS-ссылки и снятие ссылки. При просмотре голые HTTPS-адреса также автоматически кликабельны. `LessonTextEditor` хранит выделение при переходе к панели/форме ссылки, не сбрасывает DOM и курсор при вводе. Поддерживаемый clipboard HTML преобразуется в безопасный Markdown; исполняемые/неподдерживаемые элементы отбрасываются. Пустые абзацы сохраняются, вход/выход без правок не нормализует блоки. Сохраняется прежний PATCH `{title,blocks}`, без миграции данных.

У course-шага автоцепочки есть «Урок» → `/admin/courses/lessons/:id`: сразу поле «Название урока» с отдельным сохранением; затем редактор упорядоченных текстовых/Vimeo-блоков (добавить, удалить, переместить). `GET/PATCH /api/admin/courses/lessons/:id` защищены `requireAdmin`; сохраняется `course_lessons`, календарь не меняется. PATCH `{title}` обновляет только название, PATCH `{title,blocks}` — название и блоки; тема и имя письма независимы. Generic перестановка/удаление/delay в списке course-цепочки скрыты; добавление отключено. Письмо по-прежнему редактируется отдельно.


У завершающего письма курса без материала отсутствует `course_lesson_id`, поэтому кнопки «Урок» нет; подпись — «Письмо N · без нового урока». Редактор письма сохраняется. Подготовка теста принимает необязательный courseSlug (без него month-health); prepare возвращает default testMode=content/intervalSeconds=0; start принимает optional testMode content|timed, по умолчанию открывает все материалы сразу и запускает последовательную очередь писем. Start возвращает также сроки accessUntil/displayUntil/completionMailAt; отдельное подтверждение обязательно.


Пустые абзацы писем показываются с явной высотой как в просмотре, так и в полном редакторе и поле редактирования текста; один HTML-нормализатор сохраняет интервалы при повторном сохранении.


## Интервалы в списке автоцепочек

Список автоцепочек для trigger_type=course показывает только реальные интервалы в днях: course_lessons.gap_days у учебных писем, courses.day_card_extra_days у отдельного завершающего письма. GET /api/admin/email/automations дополняет шаг курса nullable course_delay_days; при отсутствии привязки — null и «—» в UI, без подстановки ложного нуля. Курсы выводятся как 0д/2д/7д, обычные цепочки сохраняют +Nч из delay_hours. Это только отображение; редактирование, расписания, текущие прохождения и отправки не меняются.

## Управление ежедневным интенсивом

В существующем списке автоцепочек интенсив имеет два редактируемых письма: «Сразу» и «День 30, 07:00»; ordinary course_delay_days и часы остальных цепочек не меняются. GET /api/admin/email/automations возвращает optional course_timing_label. Уроки/советы записывает машинный импорт; дневных email-step нет. Admin tests action=start выбирает специальный starter по kind=intensive; action=finish с confirmFinish=true выключает просмотр всех дней только у теста, после отправки обоих писем. Календарь начинается с первого дня, отправки сохраняются. Публичные клиенты эти действия выполнять не могут.

## Консультации

В настройках виджета «Вопрос перед оплатой» переключатель «Вопрос / Оплата» синхронизирует список элементов с предпросмотром. Для бесплатного продукта этот режим выключен. Заголовок, текст и подпись под кнопкой редактируются отдельно для каждого шага. Пустые поля не показываются в предпросмотре и на сайте. Поле вопроса с микрофоном и кнопка «Отправить» обязательны. Оформление применяется к обоим шагам. Благодарность и письмо-напоминание доступны отдельными настройками.

Раздел `/admin/consultations` показывает отдельную карточку на каждый вопрос. Сортировка идёт по времени создания и ID по убыванию. Следующая порция загружается по курсору, доступны фильтр ожидания ответа и история с истёкшим сроком хранения. Платёж с привязкой к консультации ведёт на её карточку.

В карточке администратор читает или слушает вопрос. Плеер показывает текущее время и полную длительность. Если браузер не может прочитать длительность, закрытый маршрут `POST /api/admin/consultations/:id/question-playback` готовит временную копию AAC/M4A с перемоткой. Её подписанная ссылка действует до 30 минут в пределах срока хранения вопроса. Копия проходит через существующую очередь удаления файлов. Ответ до 30 минут можно прослушать и перезаписать перед публикацией. При замене прежняя версия доступна до публикации новой. Проверка версии защищает от перезаписи параллельной правки. Срок доступа после публикации — 30 дней. Перед публикацией запись преобразуется в AAC/M4A с индексом для перемотки. Пользователь открывает плеер по персональной ссылке. Доступ к файлу выдаётся короткой подписанной ссылкой, срок которой ограничен сроком хранения ответа.
