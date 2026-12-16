---
id: 02_modules/profile/history
title: Profile History
version: 1.54
updated: 2026-12-16
depends_on: [01_foundation/architecture, 02_modules/subscription/spec, 02_modules/astro/spec]
code_refs: [modules/auth/AuthProvider.tsx, modules/auth/bootstrapRecoverSession.ts, app/onboarding.tsx, app/(tabs)/profile.tsx, modules/profile/core/localeRebuild.ts, modules/profile/ui/LocaleRebuildModal.tsx, modules/profile/core/periodPresets.ts, modules/profile/core/rangeTrendChart.ts, modules/profile/i18n/profile.ts, modules/profile/ui/PeriodSelector.tsx, modules/profile/ui/ProfileEmptyState.tsx, modules/profile/ui/ProfileReportCard.tsx, modules/profile/ui/ProfileReports.tsx, modules/profile/ui/RangeTrendChart.tsx, services/profileReports.ts, modules/home/ui/NatalBirthDataModal.tsx, modules/onboarding/birthDateFormat.ts, modules/onboarding/MaskedTextInput.tsx, services/homeDayContentReloadRequest.ts, services/localeDayContentEnsure.ts]
---

## 2026-12-16 — Один запуск восстановления и отдельные бюджеты реле

После исправления распаковки в Vercel реле первый запрос токена выбирает маршрут по пробе Supabase. Бюджет на токен вместе с телом — 8 с напрямую и 22 с через реле. Потребители ждут один `getSession()` SDK вместо принудительных обновлений, bootstrap запускает восстановление один раз после пустого события SDK. Через 35 с safety завершает ожидание по локальному снимку и допускает позднюю сессию. Загрузка `users` через реле ограничена двумя попытками по 20 с.

## 2026-12-16 — Supabase через реле при душении Cloudflare из РФ

Cold start без VPN на РФ-операторах висел 2–4 минуты на шагах «Возвращаем вас в приложение» / «Подтягиваем ваши настройки» и заканчивался экраном «Добро пожаловать»; `*.supabase.co` стоит за Cloudflare, который отдельные операторы душат (с VPN всё мгновенно; API через REG.RU-прокси при этом работает). `loggedSupabaseFetch` теперь через `services/netPath.ts` переписывает прямые URL Supabase на `<api-origin>/api/supabase-relay/*`, когда прямой путь мёртв (проба или сетевой сбой прямого запроса); успех прямого запроса возвращает путь к прямому. `AUTH_FETCH_TIMEOUT_MS` 15 с → 8 с: ретрай SDK (~200 мс) уходит через реле и не растягивает bootstrap. Возврат из фона (`AppState` active → `onAppForeground`) перепробивает пути — переключение VPN подхватывается. Детали схемы — `infra/spec.md`, `infra/history.md` (2026-12-16).

## 2026-12-04 — Имя в русской рассылке

Согласованный список имён записан в `given_name_aliases`. У русского профиля латинское имя заменяется точным попаданием в словарь, опечатки из списка и буквы-двойники внутри кириллицы тоже. Приветствие письма по-прежнему берёт только `display_name`. Новая запись имени при русском языке проходит тот же словарь; смена языка с английского на русский уже введённое имя не трогает.

## 2026-11-21 — Урок курса в браузере

Проверка и текст истёкшего доступа курса вынесены в общий helper браузера и native. Даты периода используют зону прохождения; сборка приложения агентом не запускалась.


## 2026-11-19 — Интенсивы в общей истории курсов

Дневной продукт использует существующую карточку истории и окно истёкшего доступа; накопительный архив не открывается. Название следует общей локали, сортировка не меняется.

## 2026-11-18 — Отступ заголовка и общий порядок покупок

Верхний padding карточки урока из Профиля 14 pt, отдельно от gap Дня. Строка урока от 44 pt с навигацией и без неё. Все прохождения сохраняют порядок started_at DESC общего API, включая истёкшие.

## 2026-11-18 — Единые отступы и заголовки курса

Стрелки списка курсов уменьшены и приближены к тексту; общий элемент используется и в списке уроков. Экран курса использует contentTitle 16/22 и новую семантику прокрутки (стрелки без scrollTo, выбор из списка после загрузки); стили одинаковы в обеих темах.

## 2026-11-18 — Пиктограммы и шрифт списка курсов

Стрелка перенесена перед названием, размер общий со списком уроков; отсутствие доступа обозначает нейтральный крестик. Убрана отдельная строка статуса. Названия — screenHint, как текст карточки книги, цвета из общей темы.

## 2026-11-18 — Курсы после первой репетиции

«Мои курсы» без записей показывает пояснение и существующую кнопку личного кабинета с учётом feature flag; интерфейс использует переводы всех восьми локалей и общую тему. Разделитель есть только между курсами. Экран курса повторяет `FullScreenModalScaffold`: текущий урок/закрытый список до окончания `displayUntil`; затем открытый архив без выбранного урока. Метаданные курса восстанавливаются по auth UID, временная ошибка не стирает известные записи.

## 2026-11-17 — Интеграция пилота курсов

После BookProfileCard показывается `MyCoursesCard` из `modules/courses`: все начатые курсы, включая истёкшие; переход на `/course/[id]` показывает открытые материалы либо период и истечение доступа. Подготовленные тесты не видны.


## Decision Log

- **2026-11-09 (OTP send не блокирует экран кода):** Новый Android-билд зависал на «Отправляется…» после 200 от GoTrue (`POST /auth/v1/otp` 200, `content-length: 2`, hook отработал, письмо пришло) — okhttp-промис `signInWithOtp` не зарезолвился. `requestEmailOtpCode` (`modules/auth/sign-in-email.ts`) теперь гоняет `signInWithOtp` с бюджетом `OTP_SEND_RESPONSE_BUDGET_MS` = 10 с (`raceBudget`); по таймауту/abort'у экран кода открывается всё равно, `isOtpClientAbort` отличает наш abort от сетевого сбоя. `set_signin_name_hint` — бюджет `SIGNIN_HINT_BUDGET_MS` = 4 с (та же логика, что и ошибка hint). `services/supabase.ts` добавил `AUTH_OTP_FETCH_TIMEOUT_MS` = 10 с для fetch `/auth/v1/otp`. `markOtpCooldown(60)` больше не await'ится. Тесты `modules/auth/sign-in-email.test.ts`. См. onboarding history (2026-11-09).

- **2026-10-09 (книга не «пропадает» из‑за JWT):** `getSupabaseAccessSession` повторяет refresh один раз и не отдаёт access token вне skew. Иначе протухший JWT уходил в `purchases/book` и `account/ott`: книга показывала paywall, «Личный кабинет» — `gate.cabinetError`, хотя `payment_contracts` книги был active. Карточка пособия на Профиле различает отказ сервера и сбой проверки.

- **2026-09-26 (OTP → Resend yoga, временно):** Amazon SES account suspended. Supabase `EMAIL_OTP=RESEND_ZAMKOVOI_YOGA`. From остаётся `sergei@zamkovoi.yoga` (`MAIL_FROM_EMAIL`). DNS не менялся: Resend DKIM + `send` verified, Amazon `sesmail` оставлен. `SES_*` и `RESEND_ZAMKOVOI_YOGA_API_KEY` не снимать. Маркетинг не трогать (`EMAIL_MARKETING=RESEND_ZAMKOVOI_RU`). Возврат после разблокировки SES: `EMAIL_OTP=AMAZON_ZAMKOVOI_YOGA` + deploy `send-auth-email`. Не переключать OTP на `RESEND_ZAMKOVOI_RU`.

- **2026-09-24 (демо на первом входе):** Суточный trial для импортированной почтовой строки стартует на первом sign-in, не в момент импорта. Уже вошедшие и ещё не вошедшие задним числом не меняются. Детали — `subscription` / `20260924010000_trial_on_first_sign_in.sql`.

- **2026-09-14 (locale combo / iOS Modal):** QA iPhone: выбор English часто крутил спиннер, комбо переключался, страница оставалась на RU, confirm не появлялся; German в той же сессии работал. Причина: probe miss по EN обычно быстрее → spinner-`Modal` (`BlockingStatusToast`) dismiss + `AppDialog` present в одном кадре, iOS глотает второй Modal; плюс `runLocaleEnsure` abort’ил probe-controller на hit; повторный тап по тому же языку при optimistic≠store был no-op. Fix: один `LocaleRebuildModal` на probe/confirm/loading/error; общий AbortController probe→ensure; generation id; retry залипшего optimistic. Палитра без этой гонки (commit сразу). Тесты `localeRebuild.test.ts` (RU + 7 target locales на retry).

- **2026-09-14 (OTP permits / restore-credential):** `otp_issue_send_permit`, `otp_consume_send_permit`, `otp_check_send_limits` (+ helpers `_otp_*`) закрыты от `anon`/`authenticated` — permit выдаёт только Vercel `otp-gate` (service_role) и потребляет `send-auth-email`; клиентские `otp_check_verify_allowed` / `otp_record_verify_failure` / `set_signin_name_hint` остаются публичными (миграция `20260914011000`). `POST /api/auth/restore-credential/register/verify` на 401 `verification_failed` теперь возвращает `reason` (`challenge_expired` / `challenge_not_found` / `registration_not_verified` …) и пишет `console.warn` — единичные 401 в prod-логах были без причины.

- **2026-09-14 (cabinet CTA after book gate):** `AccountGateDialog` книги и апгрейда на Профиле больше не размонтируется через `{flag ? <Dialog visible/> : null}` — `visible={flag}`, чтобы iOS SFSafari не клинил все кнопки «Личный кабинет». Общий фикс в `account_web`.

- **2026-09-05 (locale before Home fetch):** `syncProfile` await `hydrateAppLocale` до `profileLoading=false`, иначе child `useDayContent` стартовал день на языке ОС, а не SecureStore/`users.locale`, и midnight cron miss держал splash на LLM.

- **2026-09-04 (Android locale + sign-out):** Смена языка на Android: `useFocusEffect` cleanup сбрасывал `localeRebuild` при блюре от RN `Modal` (confirm/loading), комбо оставался на optimistic locale, UI — на старом языке. Fix: на blur закрывать только комбо; probe показывает спиннер и имеет таймаут 8 с. «Выйти» зависал на `await revokeRestoreCredentialOnSignOut()` (Credential Manager `clearCredentialState` / сеть) — кабинет disabled, сессия жива. Fix: revoke фоном с бюджетом; `signOut` с таймаутом и fallback `scope: "local"`. `AppDialog` вооружает кнопки через ~320 мс (Android tap-through).

- **2026-08-20 (Ask Next Time → system sheet):** После Settings с «Спросить в следующий раз» сразу системный лист, без второго тапа по CTA.

- **2026-08-20 (Settings grant survives kill):** Флаг ожидания grant после `openSettings` в SecureStore; опрос «Окон возможностей» на cold start; launch не показывает OS-диалог, пока флаг стоит.

- **2026-08-20 (Never silent launch):** При «Никогда» вход без OS-диалога. CTA открывает `openSettings`. Вложенный Location-экран iOS не открывается публичным API.

- **2026-08-20 (Never → Settings fallback):** Если ОС уже не показывает системный диалог («Никогда»), launch / CTA открывают настройки приложения. Сразу после «Don't Allow» Settings не открывается.

- **2026-08-20 (unified OS location dialog):** Launch / onboarding / CTA — один системный `requestForegroundPermissionsAsync`. `acquireAndPersistUserCoordinates` больше не вызывает диалог (чтобы не глотать launch-prompt). `signOut` сбрасывает `autoPromptedThisProcess`.

- **2026-08-20 (launch prompt after sign-out):** `signOut` сбрасывает `autoPromptedThisProcess`; повторный OTP-вход снова вызывает системный запрос гео после settle навигации. Если в Настройках iPhone для приложения стоит «Никогда», iOS диалог не показывает.

- **2026-08-20 (natal edit vs GPS):** Смена даты/времени/места рождения на Профиле по-прежнему не запрашивает текущую геолокацию. Пересчёт дня: `ensureLocaleDayContent` + `markHomeDayContentBlockingReload`; оверлей «Готовим ваш день» на Home, пока нет слогана+рекомендации. Отказ в GPS не мешает пересчёту.

- **2026-08-20 (GPS country_code vs IP):** `users.country_code` только из Nominatim/GPS; IP больше не записывается. Кабинет при пустом поле берёт IP эфемерно. Отказ в гео не обнуляет поле. Cold start без granted — повторный системный prompt (ОС может скрыть диалог после постоянного отказа).

- **2026-08-19 (location optional):** Отказ в геолокации не блокирует приложение. Пустой `users.country_code` заполняется с `GET /api/geo/ip-country` (кабинет/шлюз); GPS Nominatim по-прежнему перезаписывает, когда доступ есть.

- **2026-08-15:** Легенда сфер под life-matrix heatmap: последний пункт заканчивается точкой (не `;`).

- **2026-08-11 (book card):** После «Мои данные» — карточка «Учебное пособие» → `modules/book` (Phase A: Dev unlock / store locked). План: `docs/04_workspace/book_reader_plan.md`.

- **2026-08-06 (store-review sign-out/delete UI):** Для `store_review_account` снова видны «Выйти» и «Удалить аккаунт» (чтобы сменить аккаунт / показать сторам наличие delete). Wipe по-прежнему запрещён: диалог `deleteStoreReviewBlocked` + сервер 403. Кабинет остаётся скрыт.

- **2026-08-05 (store-review account):** Флаг `users.store_review_account` — скрыть «Личный кабинет»; wipe на сервере 403. Вход: фиксированный OTP через сервер (см. onboarding history). Миграция `20260805180000_store_review_account.sql`.

- **2026-08-04 (version 1.2.2):** Маркетинговая версия приложения **1.2.2** (`app.json` / `package.json`; `versionCode`/`buildNumber` — EAS autoIncrement).
- **2026-08-04 (OTP email slim):** OTP-письмо без блока «руководство»; `Auto-Submitted`; SES config set отдельно (`SES_OTP_CONFIGURATION_SET`). См. `email_providers.md` / i18n history.

- **2026-07-31 (cold-start profileLoading gap):** `completeBootstrap` теперь ставит `profileLoading=true` до `initializing=false` при наличии session — иначе один тик `session && !profileLoading && !profile` снимал splash на белый gate (Android). См. infra history.

- **2026-07-31 (LegalFooter crash on Profile):** Store/TestFlight — таб «Профиль» падал на `nativeApplicationVersion` of undefined (неверный default-import `expo-application` в `LegalDocuments.tsx`). См. onboarding history.

- **2026-08-03 (version 1.2.0):** Маркетинговая версия приложения **1.2.0** (`app.json` / `package.json`).
- **2026-07-31 (version + copyright footer):** В `LegalFooter tone="links"` над юрссылками — `{appName} v{version} ({build})` и `© {year} {holder}` тем же шрифтом, без доп. gap. `common.appName` / `profile.about.copyrightHolder` (RU vs `Sergei Zamkovoi, TOO`); год = текущий. Маркетинг из `expo.version`, build из native.

- **2026-07-30 (practice stats stale on Profile):** «День» показывал 19 мин практик, «Статистика практик» — 8 мин (Audrone). В `user_daily_stats` сумма уже была верной; Профиль не перечитывал агрегаты при фокусе таба. Fix: `useFocusEffect` → `loadStats` + reload `practice-by-chakra`; scrub по умолчанию на последний день с практикой.

- **2026-07-30 (OTP App Check rollback):** Enforce снят (`OTP_REQUIRE_APP_CHECK=false`); см. onboarding history.

- **2026-07-30 (OTP abuse A+B):** `otp-gate` + App Check permit; send ledgers/limits; verify failure cap. См. onboarding history / `DEPLOY.md` OTP section.

- **2026-07-30 (EMAIL_OTP profiles):** OTP transport — `EMAIL_OTP` (`AMAZON_ZAMKOVOI_YOGA` production); legacy `AUTH_EMAIL_PROVIDER` fallback. См. `docs/04_workspace/email_providers.md`.

- **2026-07-30 (geo place sync gaps):** `logAppOpen` всегда вызывает `maybeSyncUserGeoPlace` (троттлинг 30 мин только на insert/`last_seen_at`). Онбординг после GPS — см. onboarding history. Иначе админские `country_code`/`city` оставались null при уже заполненных `lat`/`lon`/`location_name`.

- **2026-08-02 (report empty previews):** Для новых пользователей empty-state отчётов показывал только текст. Fix: ghost preview (столбцы / бублики с разными весами / матрица / линия жизни) под полупрозрачной рамкой с тем же empty-copy — `ProfileEmptyState preview` + `reportPreviewCharts.tsx`. Цвета muted (blend к серому); chart и текст в одном боксе `REPORT_PREVIEW_DISPLAY_SIZE` с общим центром.

- **2026-07-29 (profile polish):** Subtitle → «Здесь находится информация о вас и ряд полезных отчетов»; удалены блоки «Текущий доступ», DevTierSwitch (дубль Home), «Скоро здесь»; диагностика остаётся только при `HARMONIZER_TEST_MODE`.

- **2026-07-29 (test UI gate):** `DevTierSwitch` и блок «Диагностика ресурсов» только при `HARMONIZER_TEST_MODE` (не `__DEV__` / не OR с test mode).

- **2026-07-24 (reports polish):** `matrixNotReady` — новый copy про 7 дней и «Что делать?». Practice stats 90д: недельное среднее без `Math.round` (1 мин → empty); scrub-линия светлее (`textFaint`). Legal modal `paddingTop: 10` — в onboarding.

- **2026-07-24 (delete account):** Сбой «Удалить аккаунт» на Profile — не UI, а сервер/БД (`recompute_user_daily_stats` + flaky Admin getUserById). Фикс в `account_web` / миграциях; см. `account_web/history.md`.

- **2026-07-23 (OTP → Resend while SES sandbox pending):** `send-auth-email` switches on `AUTH_EMAIL_PROVIDER` (default Resend, yoga key only). SES path retained as AMAZON SES TAIL. See `docs/04_workspace/email_providers.md`.

- **2026-07-23 (locale ensure — no silent second LLM):** После timeout/peek-fail Profile больше не делает второй `ensureOnce(true)` молча — сразу `rebuildError` dialog. Кабинет: в catch пишется `profile:cabinet_error` / `cabinet:open_failed` (диагностика без смены user-facing текста).

- **2026-07-22 (locale switch translate):** Paid смена языка больше не ждёт полную morning-генерацию до 2 мин — `ensureLocaleDayContent` → monologue `localeSwitch` переводит канонический source из `scenario_cache` (см. `daily_forecast/history`).

- **2026-07-22 (UI palette):** В «Мои данные» — ComboBox палитры (`profile.palette.*`) над «Личный кабинет»; persist `themePreference` (default **light**). Корневой `UiThemeProvider` больше не следует system `useColorScheme`. См. `docs/04_workspace/multiplatform_ui.md`.

- **2026-07-21 (admin geo/last_seen):** `acquireAndPersistUserCoordinates` пишет `users.country_code` + `city` из reverse-geocode; `logAppOpen` обновляет `users.last_seen_at` (тот же 30‑мин троттлинг). Колонки — миграция `20260721120000_admin_dashboard_pulse.sql`; нужны админ-пульсу/geo.

- **2026-07-21:** `refreshProfile` больше не ставит `profileLoading` (silent `syncProfile`). Realtime/foreground membership и locale PATCH иначе мигали loading → `useDayContent` abort’ил загрузку дня и оставлял splash на free midnight. Initial `syncProfile` после login/session по-прежнему blocking.

- **2026-07-20 (o):** QR/dev-client cold start зависал на «Собираем общий настрой дня». Root: `fetchProfile` AbortError за 5 с ×3 → `profile=null` → Home как free → `global-content` (и abort-гонки). Fix: timeout 15 с, 4 attempt; при полном fail без stale — не снимать `profileLoading` до ещё одного круга fetch (не отпускать сплэш в free).

- **2026-07-20 (n):** Уточнение (m): blank только при `profileLoading && profile == null`. Иначе foreground `refreshProfile` (гео/Realtime после Health) размонтировал `(tabs)`/Communicator и диалог самопроизвольно закрывался.

- **2026-07-20 (m):** Cold start Master мигал как «Навигатор» ~10 с (`profile tier: unknown`, free upsell, нет вкладки «День»). Root cause: `RootLayoutNav` снимал blank после `initializing` (сессия), не дожидаясь `syncProfile`; `profile=null` → `getEffectiveAccess` → free; таймаут fetch 10 с оставлял null. Fix: blank пока ждём первый профиль; fetch 3×5 с + keep stale on fail + delayed retry; upsell только при загруженном free-профиле; foreground bridge refresh при `profile_missing`. Логи: client `GET global_daily_content` до появления `users?select=*`.

- **2026-07-20 (l):** Rebuild языка — диалог confirm/error целиком на **целевом** языке (`translate(pendingLocale, …)`); технические EN-таймауты в message не показываем (`rebuildError`). Таймаут/эфемериды — см. `daily_forecast/history` (locale timeout). Текст `rebuildMessage` — «до двух минут».

- **2026-07-20 (k):** Комбобокс языка перенесён в «Мои данные» под email (лейбл `profile.language.appLabel` «Язык приложения:»); отдельная карточка «Язык» убрана. Логика probe/ensure/rebuild без изменений.

- **2026-07-20 (j):** Профиль — ссылки «Выйти» / «Удалить аккаунт» под «Личный кабинет» (одна строка, по центру). Подтверждение через `AppDialog` (`profile.account.*`, 8 локалей). Выход — `signOut()`. Удаление — `deleteAccountRemote` → `DELETE /api/account/delete` (отмена подписок у всех провайдеров, сохранение payment ledger, `auth.admin.deleteUser`) → `signOut()`. Ссылки не зависят от kill-switch кабинета. См. `account_web/history.md`.

- **2026-07-24 (notifications digit link):** В «Мои данные» кликабельна только цифра непрочитанных; подпись «Уведомления:» обычным текстом.

- **2026-07-24 (notifications + support copy):** Карточка «Мои уведомления» убрана; в «Мои данные» под email — ссылка на inbox. Тексты `support.profileHint` / `hint` / `sentMessage` обновлены (i18n fill).

- **2026-07-24 (legal footer):** Внизу вкладки Профиль — `LegalFooter tone="links"` (те же юр. документы / модалка, что шаг 1 мастера; скролл не сбрасывается).

- **2026-07-24:** `NatalBirthDataModal` обёрнут в `WizardOverlayProvider` — список городов рождения без второго RN Modal (на Android Modal прятал IME). См. `onboarding/history.md` (birth place IME).

- **2026-07-20 (i):** Первое открытие «Изменить» — пустое «Место рождения» при заполненном профиле. Root cause в `BirthPlacePicker` (не синхронизировал текст с `value` после mount); см. `onboarding/history.md` (2026-07-20 d). `geoPlaceFromProfileBirthPlace` устойчивее к string coords / `lng`.

- **2026-07-20 (h):** Ожидание после Save натала — UI карточки, не splash. Алгоритм (`markHomeDayContentBlockingReload` → Home focus → `refresh({ blockingReload })`) уже работал; пользователь видел полную заставку со сменяющимися `startup.step.*`, потому что `AppStartupProvider` рисовал только splash. Теперь `blockingReload` запрашивает presentation `day_card` («Готовим ваш день» / `wizard.warm.*`). См. `daily_forecast/history.md` (day_card).

- **2026-07-20 (g):** Save натала на Профиле — корректный пересчёт Home. Убран спиннер на Профиле после Save; вместо него: `clearDayContentCache` + фоновый `ensureLocaleDayContent({forceRefresh:true})` + `markHomeDayContentBlockingReload({forceRefresh:true})` — оверлей «Готовим ваш день» на Навигаторе, пока нет слогана+рекомендации. Сервер natal теперь чистит и morning `scenario_cache` (см. daily_forecast/astro history). No-change skip в модалке без изменений сохранён.

- **2026-07-20 (f):** `NatalBirthDataModal` — зазор над клавиатурой и артефакты выделения сегментов. (1) `KeyboardAvoidingView` + `justifyContent:center` центрировал карточку в оставшейся области → большой пустой зазор над клавиатурой при одновременном сжатии карточки (`maxHeight`/`flexShrink`) — поле места рождения визуально схлопывалось до зелёной линии. Заменено на `Keyboard` show/hide: `paddingBottom = keyboardHeight + 8`, при клавиатуре `justifyContent:flex-end` — карточка почти касается клавиатуры и занимает доступную высоту. (2) iOS selection-handles («палочки с шариками») обрезались из‑за узких/низких `TextInput`-сегментов и `overflow` у bordered-контейнера — сегменты `minHeight:28`, шире, `overflow:visible` на row/input. `BirthPlacePicker.root` получил `minHeight:INPUT_HEIGHT`. tsc clean.

- **2026-07-20 (e):** `NatalBirthDataModal` — форма не открывалась (на скрине — белая «таблетка» поверх «Мои данные»). Root cause: `cardWrapper` имел только `maxHeight`, а `modalCard`/`ScrollView` — `flex:1` → высота схлопывалась до padding SurfaceCardView. Layout упрощён: карточка по контенту (без `flex:1`), `ScrollView` `flexGrow:0`/`flexShrink:1`, кнопки вне скролла. Параллельно: сдвиг цифр между сегментами — flat-строка без padding при укорочении сегмента сжимала следующие слоты; `MaskedTextInput` теперь хранит фиксированные слоты (пробел = пусто), `toSlots` не сжимает позиции. tsc clean.

- **2026-07-20 (d):** `NatalBirthDataModal` — финальная полировка по скриншотам пользователя. (1) **Сегменты рендерятся плотно**: `MaskedTextInput` — каждый сегмент фиксированной ширины (`seg.len*11+4` px), `textAlign:"center"`, `includeFontPadding:false`, разделители `paddingHorizontal:1`, `row` `justifyContent:"center"` → дата/время выглядят как «21-11-1968» / «12:45» по центру поля, а не «21 - 11 - 1968» с разъездами. Сегменты по-прежнему изолированы (отдельные `TextInput` с `selectTextOnFocus`) — правка одного физически не может сдвинуть другой (баг «правлю дату → год 968Y» невозможен); повторные скриншоты пользователя со сдвигом — старый билд (новый код ещё не подхвачен). (2) **Клавиатура не обрезает кнопки**: прежде кнопки «Закрыть»/«Сохранить» были внутри `ScrollView` и при `maxHeight:"86%"` + `KeyboardAvoidingView behavior:"padding"` карточка схлопывалась, обрезая кнопки. Теперь: кнопки вынесены из `ScrollView` (sticky внизу карточки); карточка обёрнута в `cardWrapper` (`maxHeight:"92%"`, `maxWidth:420`), `SurfaceCardView` `flex:1` заполняет его, `ScrollView` `flex:1, minHeight:0` — при клавиатуре карточка не схлопывается, а кнопки остаются видимыми внизу; при нехватке места скроллится только блок полей (заголовок и кнопки фиксированы). tsc clean. Docs `profile/spec.md` §4, `onboarding/*`.

- **2026-07-20 (c):** Профиль — исправление замечаний пользователя к модалке редактирования натальных данных. (1) **Сегментный ввод даты/времени**: `modules/onboarding/MaskedTextInput.tsx` переписан — каждый сегмент маски (DD | MM | YYYY для даты, HH | MM для времени) теперь **отдельный `TextInput`** с `selectTextOnFocus`. Сегменты изолированы, поэтому правка месяца физически не может сдвинуть цифры в годе — баг «правлю месяц → год превращается в 968Y» (скриншот пользователя с «21-11-968Y») невозможен. При фокусе сегмента его содержимое выделяется целиком — пользователь вводит сегмент заново (как просил: «кликнул в год — ввожу целиком»); при заполнении фокус авто-переходит на следующий. `NatalBirthDataModal` передаёт `segmentStyle`/`separatorStyle` (контейнер `style` — поле с бордером, внутри — ряд сегментов + литералы-разделители). (2) **Модалка отцентрирована**: `modalBackdrop` `justifyContent:"center"` + `alignItems:"center"` + `padding:24`; `modalCard` `maxWidth:420`, `maxHeight:"86%"`, `borderRadius:20` (вместо прижатой к низу `borderTopRadius:28`). `KeyboardAvoidingView` (`behavior:"padding"`, iOS) приподнимает карточку при появлении клавиатуры и опускает при уходе — как просил пользователь («форма посередине, при клавиатуре чуть-чуть вверх»). `useSafeAreaInsets`/`insets` убраны (не нужны для центрированной карточки). (3) **No-change skip**: в `submit` добавлена проверка — если дата/время (цифры) и место (lat/lng/timezone) совпадают с исходными (`initialDate`/`initialTime`/`initialPlace` через `geoPlaceFromProfileBirthPlace`), зовётся `onClose()` без `onSubmit` (пользователь мог открыть форму просто посмотреть — «если ничего не менял, то и сохранять не надо»). (4) **Пост-сейв поток — честное ожидание пересчёта**: раньше `onSaveNatal` ждал только `fetchDailyForecast({ forceRefresh })` (который мог вернуться БЕЗ LLM-текстов — morning monologue считается отдельно через Node `after()`/cron) → оверлей «Готовим ваш день» закрывался слишком рано → при переходе на главную показывалась стартовая заставка «Считаем ваш личный день» (скриншот пользователя). Теперь `onSaveNatal` зовёт **`ensureLocaleDayContent({ forceRefresh: true, ... })`** (`services/localeDayContentEnsure.ts`) — она ждёт LLM morning monologue (`fetchMorningMonologue`→`callMonologue`) + `fetchDailyForecast`, мерджит, проверяет `isDayContentComplete` и пишет **полный** phone-кэш (`saveDayContentCache`). После успеха `markHomeDayContentBlockingReload` **НЕ** вызывается → главная при фокусе читает свежий полный кэш (`instantCached.fresh==="fresh"` → `shouldBlockSplash=false` в `useDayContent`) **без заставки**. `markHomeDayContentBlockingReload({ forceRefresh: true })` остался только как fallback в `catch` (ensure упала/таймаут) — в этом случае заставка на главную допустима как страховка. Параметры ensure: `userId=authUser.id`, `locale=getResponseLocale()`, `accessMode/dayAccessMode`, `accessTier/dayContentAccessTier` (из `resolveDayContentAccessKeys(access.tier)`), `userLocation=resolveUserLocation()`, `birthDate/birthTime/birthPlace` из новых данных. `fetchDailyForecast`-импорт убран (не нужен). Импорт `ensureLocaleDayContent` уже был (используется переключением языка). tsc clean, `i18n-sync check` green, vitest 95/96 (1 прежний flaky `globalContentClient`, не связан). Docs `profile/spec.md` §4, `onboarding/*`.

- **2026-07-20 (b):** Профиль — полировка блока «Мои данные» и модалки редактирования натальных данных. (1) Строка имя/тариф: «`<имя> / <тариф>`» (например «Роман / Мастер») — bullet и слово «Тариф:» убраны. (2) Шрифт полей рождения (дата/время/место) поднят с `technicalCaption` до `dialogBody` — совпадает с шрифтом имени. (3) Время рождения показывается только «HH:MM» — `birthTimeText` обрезается до первых 5 символов (секунды из БД `birth_time` отбрасываются). (4) `NatalBirthDataModal` — клавиатура больше не перекрывает форму: контент обёрнут в `KeyboardAvoidingView` (iOS `padding`, Android — `undefined`) + `ScrollView` (`keyboardShouldPersistTaps="handled"`), карточка приподнимается над клавиатурой; `BirthPlacePicker` остаётся внутри `ScrollView` (его suggestions рендерятся над полем, в видимой области). (5) Новый компонент **`modules/onboarding/MaskedTextInput.tsx`** — `TextInput` с фиксированной маской: слоты цифр и разделители не сдвигаются при правке одной цифры (выделили «07» и ввели «2» → «2D-MM-YYYY», месяц/год остаются на местах; пустые слоты показывают плейсхолдер маски «D»/«M»/«Y»/«H»). Реализация: отслеживает выделение через `onSelectionChange`, по diff старого/нового отображаемого текста определяет затронутые слоты и помещает туда новые цифры, курсор выставляет программно. `NatalBirthDataModal` переведён на него для даты («DD-MM-YYYY») и времени («HH:MM»); внутреннее состояние — строки цифр (8 и 4), конвертация ISO↔цифры локальна в модалке (`ddmmyyyyToDigits`/`timeToDigits`/`digitsToDdmmyyyy`/`digitsToHhmm`). (6) Пост-сейв поток: убран `Alert` «Готово» с кнопкой «К калибровке» (калибровка пока не развивается — см. `open_questions.md`); вместо него после `createNatalProfile`+`refreshProfile` форма закрывается и показывается блокирующий оверлей «Готовим ваш день» (переиспользованы `wizard.warm.title`/`wizard.warm.body`, **новых i18n-ключей нет**), профиль ждёт `fetchDailyForecast({ forceRefresh: true, timeoutMs: 90_000, userLocation: resolveUserLocation(), responseLocale: getResponseLocale() })` — чтобы пользователь ушёл на главную уже с готовыми текстами (слоган + короткая рекомендация); затем `markHomeDayContentBlockingReload({ forceRefresh: true })` (главная при фокусе всё равно сделает свой blocking reload). Ошибки пересчёта не блокируют пользователя — Home покажет свой оверлей/ретрай. Универсальная проверка готовности данных главной **уже существует** (`markHomeDayContentBlockingReload` + `useFocusEffect` в `app/(tabs)/index.tsx` + `shouldBlockSplash` в `modules/home/useDayContent.ts` — срабатывает после правки профиля и на ролловере дня); `useDayContent` намеренно не трогался (см. `open_questions.md` про возможный аудит стартовой паузы). tsc clean, `i18n-sync check` green, vitest 95/96 (1 прежний flaky `globalContentClient` timeout-тест, не связан). Docs `profile/spec.md` §4, `onboarding/*`.

- **2026-07-20 (a):** Профиль — новый блок «Мои данные» в самом верху вкладки (`app/(tabs)/profile.tsx`), оформленный как остальные карточки (`styles.card` + `surfaceElevated`). Содержимое: первая строка — `profile.display_name` • «Тариф: <локализованное имя>» (для trial — `profile.myData.tariffTrial` «Демо», иначе `t(\`tier.${access.tier}\`)`); вторая строка — `authUser.email` одной строкой без подписи; кнопка «Личный кабинет» (`gate.openCabinet`, `openAccountCabinet`) — **перенесена** сюда из карточки «Текущий доступ» (оттуда удалена, остальной «Текущий доступ» без изменений: `access.label`, технические подписи, «Обновить профиль», `profile.access.birthHint`). Далее — поля рождения в режиме просмотра (Дата/Время/Место рождения: `<значение>` или `profile.myData.notSet` «не указано») + ряд из двух кнопок одинаковой ширины (`flex:1`): «Карта» (`profile.myData.mapButton`, открывает `BirthPlaceMapModal` из `modules/onboarding` с местом из `profile.birth_place` через `geoPlaceFromProfileBirthPlace`, disabled если нет места) и «Изменить» (`profile.myData.editButton`, открывает `NatalBirthDataModal` через существующий `openBirthEditor`). Поля рождения + «Карта» выводятся **только** при `canUseFeature("personal_daily_forecast")` — т.е. не для бесплатного «Навигатора» (его натальная карта не используется, только универсальный прогноз); демо-период (trial → master) и платные тарифы (oracle/master) показывают. Унификация формата ввода даты/времени рождения: `NatalBirthDataModal` перешёл с ISO «YYYY-MM-DD» на маскированный ввод «DD-MM-YYYY» / «HH:MM», идентичный шагу 2 мастера регистрации — общие хелперы вынесены в `modules/onboarding/birthDateFormat.ts` (`formatDateMask`/`formatTimeMask`/`ddmmyyyyToIso`/`isoToDdmmyyyy`), `app/onboarding.tsx` переведён на них; `initialDate` (ISO из БД) конвертируется в маску при открытии, при сохранении — обратно в ISO. `geoPlaceFromProfileBirthPlace` теперь экспортируется из `NatalBirthDataModal` (переиспользуется картой в Профиле). 9 новых i18n-ключей `profile.myData.*` (`title`/`tariffLabel`/`tariffTrial`/`birthDate`/`birthTime`/`birthPlace`/`mapButton`/`editButton`/`notSet`) во всех 8 локалях; `.sync-meta.json` обновлён для 7 target-локалей; `i18n-sync check` green. tsc clean. Docs `profile/spec.md` §4, `onboarding/*`.

- **2026-07-19:** Упреждающий refresh протухшего access token в **`getSupabaseAccessSession`** (`services/supabase.ts`). Симптом: кнопка «Личный кабинет» (и любые вызовы с Bearer JWT — `dayPlan`, `geoSearchClient`, `purchasesClient`) падали с `gate.cabinetError` после долгого фона (20–30 мин). Корневая причина — не геолокация (`resolveBillingCurrency` перехватывает все geo-ошибки и fallback на `EUR`), а протухший JWT: `autoRefreshToken` в клиенте выключен, `startAutoRefresh` на foreground не успевал до тапа, а `getSupabaseAccessSession` прежде только читал снимок/`getSession()` (supabase-js v2 не фильтрует и не обновляет протухшие токены) → `POST /api/account/ott` уходил с устаревшим JWT → 401. Фикс: если снимок/диск не дают usable token, `getSupabaseAccessSession` зовёт `auth.refreshSession()` через сериализованный `refreshAccessSessionOnce` (один refresh за раз — иначе параллельные вызовы сжигают single-use refresh token → `SIGNED_OUT`), при неудаче fallback на SDK `getSession()`. Текст ошибки оставлен прежним (`gate.cabinetError`) — по запросу. Docs `profile/spec.md`, `account_web/history.md`.

- **2026-07-17:** `requestEmailCode` (в `modules/auth/sign-in-email.ts`) теперь перед `signInWithOtp` вызывает RPC `set_signin_name_hint(p_email, p_name)` — side-channel для приветствия в OTP-письме: для существующих пользователей `signInWithOtp` не обновляет `user_metadata`, поэтому edge-функция иначе видела бы устаревшее имя из БД. См. `i18n/spec.md` §4.1c и миграцию `20260717130000_signin_name_hints.sql`.

- **2026-07-14:** Авторизация переведена на **email-OTP** (Supabase `signInWithOtp`/`verifyOtp`, 6-значный код): `app/sign-in.tsx` переписан (имя+email → OTP-ячейки, resend-таймер), Apple/Google Sign-In удалены полностью (файлы, зависимости `expo-apple-authentication` / `@react-native-google-signin`, плагины `app.config.ts`) — выход из-под Guideline 5.1.1(v). Письма — Send Email Hook → edge `send-auth-email` (8 локалей, SMTP Яндекса). Онбординг расширен до 3 шагов: данные рождения с автодополнением города (`BirthPlacePicker`, Open-Meteo через `/api/geo/search`; шаг пропускается при заполненном `birth_date`) → геолокация → прогрев с префетчем дневного прогноза. `NatalBirthDataModal` использует тот же `BirthPlacePicker` (хардкод Москвы удалён); `POST /api/astro/natal` принимает `birthPlaceName`.

- **2026-07-13 (11):** Free language ensure uses renderable (not complete) day texts; shared `dayContentLocationFallback` when profile has no lat/lon.

- **2026-07-13 (10):** Free locale switch: no second `forceRefresh` when SecureStore peek lags after ensure; commit with warm payload.

- **2026-07-13 (9):** Before `setLocale`, Profile publishes ensured day texts via `publishLocaleDayContentWarm` so Home paints slogan/recommendation immediately when Translating ends (no Loading flash).

- **2026-07-13 (8):** Profile language error dialog maps technical `Day content language mismatch` / `LOCALE_MISMATCH` to `profile.language.rebuildError` (no English technical string under DE UI).

- **2026-07-13 (7):** Paid DE→EN: cache keys via `resolveDayContentAccessKeys` (`accessModeForTier` + `access.tier`, not `trial`); no soft-commit on ensure failure; phone-cache hit skips LLM; Home locale subscribe no longer forces a second monologue after Profile warm.

- **2026-07-13 (6):** Locale switch shows Profile overlay `profile.language.translating` for hit and miss paths; commit only after `peekLocaleDayContentComplete`; Home `subscribeAppLocale` uses `accessModeOverride`/`accessTierOverride` + relaxed peek (dev paid / tier cache key mismatch).

- **2026-07-13 (5):** Combo language value updates immediately (`optimisticLocale`); ensure rejects Cyrillic LLM output for non-RU locales + prefers validated monologue over stale daily-forecast texts (DE→EN no longer paints RU slogan/recommendation).

- **2026-07-13 (4):** Locale rebuild UX: `AppDialog` via RN `Modal` (viewport center); single dialog confirm→spinner; `setLocale` only after `ensureLocaleDayContent` writes complete `dayContentCache` (tier key `free`/`oracle`); Home applies warmed cache on `subscribeAppLocale` without strip/loading flash.

- **2026-07-13 (3):** Умная смена языка: probe готовности текстов дня (`localeDayContentProbe`) → при miss `AppDialog` confirm/cancel + loading ensure (`localeDayContentEnsure` / `forceRefresh`); Cancel откатывает локаль.

- **2026-07-13 (2):** Смена языка на профиле больше не прокручивает экран вверх: убран remount `<Tabs key={locale}>`.

- **2026-07-13:** Выбор языка на профиле — комбо-бокс **`ComboBox`** (`modules/ui/ComboBox.tsx`), тот же элемент, что на карточке практики; сетка кнопок локалей убрана.

- **2026-07-12 (4):** Practice stats polish: callout flush to selection line (left or right edge), default scrub on first bar, Y-labels aligned to bar track, gray callout fill.

- **2026-07-12 (3):** «Статистика практик»: маркеры дат центрируются с учётом flex `gap`; подписи «К-во минут…» / «Среднее к-во минут…»; scrub как в Apple Health (линия + callout минут по столбцу).

- **2026-07-12 (2):** «Статистика практик»: Y-ось минут + даты `ДД.ММ` в одну строку с треугольным маркером (абсолютное позиционирование, без вертикального переноса в узкой колонке). Параллельно: `useDonutVisibilityRefresh` / `useDonutScrollProps` больше не зависят от всего context-объекта (только от стабильных `bumpRevealSession` / `notifyVisibilityCheck`) — иначе focus профиля зацикливал `revealSession` и donut/API-отчёты зависали на «Загружаем…».

- **2026-07-12:** «Статистика практик»: календарное окно по `users.tz` (`loadDailyPracticeStatsInRange`), непрерывные дни с нулями, даты `ДД.ММ`, явная единица «минуты»; 30д — редкие подписи оси без чисел над барами; 90д — недельные средние мин/день. Код: `practiceStatsChart.ts`, `PracticeStatsChart.tsx`, `profile.tsx`, `practiceSessions.ts`.

- **2026-07-09:** `AuthProvider`: кроме `TOKEN_REFRESHED`, повторные auth-события с тем же `user.id` (без `USER_UPDATED`) больше не вызывают `syncProfile` — лишний `profileLoading` и каскадные перерисовки на фоновых вкладках.

- **2026-07-09:** `AuthProvider`: событие `TOKEN_REFRESHED` больше не вызывает `syncProfile` — профиль в `users` от JWT не меняется; лишний `profileLoading` убирался и мог дергать home bootstrap на фоновых вкладках.

- **2026-07-08 (late):** SecureStore-хранилище auth-сессии переведено на двухслотовую запись (`.slot.a` / `.slot.b` + указатель активного слота) вместо in-place перезаписи blob/chunks. Причина: при cold-start refresh чтение persisted session могло попасть между chunked-записью нового токена и cleanup старых чанков, что возвращало устаревший refresh token и снова выбивало пользователя на `/sign-in`. Дополнительно invalid-refresh recover теперь несколько раз перечитывает диск перед локальным sign-out. Код: `services/supabase.ts`, `modules/auth/bootstrapRecoverSession.ts`.

- **2026-07-05:** `_legacy_web/app/api/profile/practice-by-chakra/practiceByChakraWindow.ts` — тип параметра `now` расширен с выведенного `DateTime<true>` (из дефолта `DateTime.utc()`) до явного `DateTime<boolean>`. Почему: тесты передавали `DateTime.fromISO(...)`, который возвращает `DateTime<true> | DateTime<false>` — это не присваивалось к `DateTime<true>` (2 tsc-ошибки TS2345). Функция и так корректно обрабатывает invalid-DateTime через `toISO() ?? new Date().toISOString()`, так что расширение типа безопасно и соответствует естественному контракту (результаты `fromISO` всегда `valid | invalid`). Тип-only правка, поведение не изменилось.

- **2026-06-24 (3):** Profile tab унаследовал общий fix серой полоски над tab bar: shared `TabScreenLayout` больше не inset-ит bottom safe-area, а `useTabContentBottomPadding` не добавляет полную высоту tab bar.

- **2026-06-24 (2):** Profile-facing modal/report surfaces were moved closer to shared UI ownership. `app/onboarding.tsx` now uses the shared centered-card form shell, profile report cards use `SectionHeader` + `StateCard` instead of local heading/error boilerplate, and `NatalBirthDataModal` now renders through the common surface/header language rather than a bespoke modal card.

- **2026-06-24:** Profile tab `ScrollView` переведён с фиксированного нижнего отступа на общий helper `useTabContentBottomPadding(...)` и теперь держит `scrollIndicatorInsets` выше нижней навигации. Это синхронизирует Profile с Home/Day/Practices и убирает риск, что нижние карточки или индикатор скролла визуально залезут под tab bar на устройствах с другой safe-area высотой.

- **2026-06-22:** Ошибки загрузки отчётов: в UI больше не показывается debug-текст `[profile-reports] transient network` — используется `resolveUserFacingMessage`; на карточках кнопка «Повторить». Корневая причина сбоев при кратковременной потере сети: `withTransientNetworkRetry` не повторял запрос после `wrapConnectivityFailure` (исправлено на уровне `services/withTransientNetworkRetry.ts` для всех API-клиентов).

- **2026-06-21:** `GET /api/profile/practice-by-chakra?days=N` переведён со скользящего окна `N * 24h` на последние **N локальных календарных дней пользователя** (`users.tz`, включая текущий день). Причина: состав чакр мог меняться в течение часа без новых практик, если старая сессия выпадала за часовую границу окна.

- **2026-06-21:** «Практики по чакрам» теперь, как и остальные donut-отчёты, стартуют при появлении chart-area в viewport; при смене `7/30/90` визуализация мгновенно очищается и заново анимируется после ответа API, без залипания старого бублика.

- **2026-06-21:** «Практики по чакрам»: при смене периода donut остаётся на экране с предыдущими данными до прихода нового `report`; `animationKey` не меняется во время `loading`, чтобы viewport-анимация не перезапускалась ошибочно (реgress 7д после 30/90).

- **2026-06-20:** Профильные donut-отчёты («Сферы жизни», «Проживаемые состояния», «Практики по чакрам») переведены на общий `DonutChart` с дугой баланса и подписью «balance» в центре; легенда справа. Названия карточек и hint-тексты отчётов без изменений.

- **2026-06-18:** `AuthProvider` на каждом `onAuthStateChange` вызывает **`rememberSupabaseSession`**, чтобы **`getSupabaseAccessSession`** / **`getSupabaseAccessToken`** могли отдавать bearer из in-memory или persisted snapshot до fallback на `auth.getSession()`. Цель — убрать зависание Day tab и других authenticated fetch при медленном token refresh; skew 60s до `expires_at`.

- **2026-06-14:** Profile reports i18n — `ProfileLocale = AppContentLocale`, sentence-case titles, `getPeriodPresets(locale)`, locale-aware `RangeTrendChart` axis (`formatAxisLabel` / Luxon), life-sphere labels via `modules/life-spheres/labels.ts`; report cards получают locale из `useAppLocale()`.

- **2026-06-11:** `AuthProvider.syncProfile` при наличии `lat`/`lon` в строке `users` пишет координаты в локальный кэш `userLocationProfileCache` — cold start Home не зависит только от live-профиля и GPS.
- **2026-06-07:** Отчёт `life-matrix` расширен двумя radial-проекциями под heatmap: `sphereProjection` (суммы по сферам/столбцам) и `stateProjection` (суммы по состояниям/строкам). Названия сфер обновлены до новой продуктовой семёрки (`Тело и безопасность` … `Высшие смыслы, вера`), а `RangeTrendChart` перешёл на фиксированную нормированную шкалу 0–100%, чтобы точки не выглядели как «ноль» из-за автонормализации.
- **2026-06-08:** Профильные отчёты «Сферы жизни» и «Проживаемые состояния» стали самостоятельными карточками в donut-формате, с цветами по порядку состояний/чакр и серыми нулевыми пунктами в легенде. «Практики по чакрам» теперь сортирует легенду по чакрам 1–7 и использует подписи «Первая чакра» … «Седьмая чакра». «Толщина линии жизни» переведена с 5-дневных на 7-дневные блоки; snapshot cache bump: `PROFILE_REPORT_SNAPSHOT_VERSION = 3`.
- **2026-06-02:** Отчёты `life-matrix` / `Толщина линии жизни` были скрыты лишним суррогатным gate `active_days_count >= 5`, хотя продуктово readiness определяется иначе: нужно не меньше **5 summarized events** и минимум **5 календарных дней** с первого summary. Backend `GET /api/profile/life-matrix` теперь считает readiness по `daily_matrices.events_count + firstSummaryLocalDate`, а `calendarTrend` строит по календарным 5-дневным окнам от первой summary-даты, даже если внутри окна были дни без summary. Для форсированного rebuild кэша повышена `PROFILE_REPORT_SNAPSHOT_VERSION`.
- **2026-06-02:** Ложный баннер «Нужна дата рождения» на Home: персональный прогноз ошибочно ждал успешный fetch `user_natal_charts`, хотя в БД достаточно `users.birth_date`. Фикс: `need_birth_data` только без `birth_date` в профиле; загрузка натала — только для UI карты. Кэш натала: не доверять сохранённому «нет карты» и не писать `null` при сетевой ошибке.
- **2026-05-25:** `life-matrix` больше не тянет исторические `planned_events` для сборки профиля. Отчёт теперь читается из `profile_report_snapshots`, которые сервер обновляет при подытоживании и при необходимости rebuild-ит из `daily_matrices`. Это делает оба профильных отчёта (`Матрица состояний`, `Толщина линии жизни`) быстрыми на чтении и независимыми от хранения старых текстов/планов.
- **2026-07-08 (вечер):** Исправлена гонка cold-start refresh ↔ **`recoverAuthSessionFromPersistedStorageWithRetries`**: при `Invalid Refresh Token` recover перечитывает SecureStore и повторяет `setSession` с **ротированным** refresh token вместо слепого **`clearPersistedAuthSession`** (из‑за этого залогиненный пользователь терял сессию после перезапуска Metro/QR). Добавлены пауза ~400 ms перед recover, пропуск recover при пустом диске после `INITIAL_SESSION === null`, read-back verify в **`secureSetChunked`**, экспорт **`sessionHasUsableAccessToken`**. Код: **`modules/auth/bootstrapRecoverSession.ts`**, **`modules/auth/AuthProvider.tsx`**, **`services/supabase.ts`**, тест **`modules/auth/bootstrapRecoverSession.test.ts`**.
- **2026-07-08:** Cold start с мёртвым refresh token (`Invalid Refresh Token: Refresh Token Not Found` после сброса пароля админки, sign-out everywhere или неудачной ротации) больше не даёт красный LogBox и шесть бесполезных `setSession`: **`isInvalidRefreshTokenError`**, **`clearPersistedAuthSession`**, ранний выход в **`bootstrapRecoverSession.ts`**, понижение в **`supabase-auth-console-filter.ts`**. Запись JSON сессии в SecureStore (**`secureSetChunked`**) сначала пишет новое значение, затем удаляет устаревшие чанки — чтобы перезапуск Metro не оставлял пустое хранилище между remove и set. Код: **`modules/auth/authNetworkErrors.ts`**, **`services/supabase.ts`**, **`modules/auth/bootstrapRecoverSession.ts`**.

- **2026-05-21 (блоки UX):** Страница профиля — 4 независимые карточки (статистика → практики по чакрам → матрица → толщина). Селектор периода только у первых двух. `life-matrix` API: активные дни из `planned_events` (`summarized` / `planned_local_date`), `calendarTrend` по блокам 5 дней, без query `days`. Единые пустые состояния (`ProfileEmptyState`). Sanity: unit-тест `buildCalendarRangeTrend` (6 активных дней → 1 точка на 5-й дате).
- **2026-05-20:** Profile reports UX: `PeriodSelector` + `periodPresets` (дефолт **7 дней**), i18n `getProfileReportStrings`; `ProfileReports` разбит на `LifeMatrixBlock` и `PracticeByChakraBlock` с **независимым** периодом; bar-chart статистики на вкладке тоже через `PeriodSelector` (раньше hardcoded 14д); длительности в легенде pie — `mm:ss`; heatmap — константы layout; легенда pie показывает все 7 чакр (нулевые — серый swatch). Код: `modules/profile/*`, `app/(tabs)/profile.tsx`.
- **2026-05-21:** Владелец подтвердил: `practice_sessions` остаются **только при завершении** практики — insert при «Начать» не нужен. Запись в `open_questions.md` обновлена с «открытый вопрос» на «решено».
- **2026-05-18:** Profile API routes `life-matrix` и `practice-by-chakra` больше не импортируют клиентский `modules/home/planetChakra`; легенда чакр вынесена в **`buildChakraLegend()`** (`_legacy_web/app/api/_utils/planetChakraLegend.ts`, данные `_legacy_web/data/planet_chakra_map.json`) — Vercel-safe, контракт поля `chakras` без изменений.
- **2026-05-16:** На вкладке профиля добавлен блок `ProfileReports` для HARMONIZER v2: общий interval switcher `7 / 30 / 90`, heatmap `life matrix`, line chart `range trend` и donut `practice-by-chakra`. Данные приходят не напрямую из Supabase SDK, а через новые backend routes `GET /api/profile/life-matrix` и `GET /api/profile/practice-by-chakra` (`services/profileReports.ts`, Bearer JWT). Gate остаётся на ключе `stats`, без изменения тарифной модели.
- **2026-05-14:** Cold start: при транзиентной сети GoTrue мог отдать `INITIAL_SESSION` с `session === null` или задержать событие, а safety-таймаут вызывал `completeBootstrap(sessionRef.current)` — на первом кадре `sessionRef` всегда `null`, из‑за чего залогиненный пользователь ошибочно попадал на `/sign-in`. Добавлены **`readPersistedAuthSessionFromStorage` / `computeSupabaseAuthStorageKey`** в `services/supabase.ts` (чтение JSON сессии из того же SecureStore без lock) и **`recoverAuthSessionFromPersistedStorageWithRetries`** (`modules/auth/bootstrapRecoverSession.ts`): перед завершением bootstrap с «пустой» сессией SDK выполняется `auth.initialize()` + несколько попыток **`auth.setSession`** по токенам с диска, чтобы синхронизировать in-memory клиент Supabase. **`AUTH_BOOTSTRAP_SAFETY_MS`** увеличен до 35 с. Код: **`modules/auth/AuthProvider.tsx`**.

- **2026-05-14:** Вкладка **`app/(tabs)/profile.tsx`**: кнопка **«Обновить профиль»** снова ведёт в продуктовый поток смены натала — **`NatalBirthDataModal`** + `createNatalProfile` (как на главном), gate по **`canUseFeature("calibration")`**, после сохранения **`markHomeDayContentBlockingReload({ forceRefresh: true })`** и алерт с переходом на калибровку/главную. Ранее кнопка вызывала только **`refreshProfile()`** без UI, из-за чего воспринималась как «не нажимается» / «ничего не происходит». Параллельно на главном: **`useFocusEffect`** потребляет флаг blocking-reload; загрузка активного натала на Home дополнительно зависит от **`profile.birth_date` / `profile.birth_time`**, чтобы текст/мат. уровень не залипали после смены даты.

- **2026-05-14:** После срабатывания таймаута refresh в `services/supabase.ts` RN показывал красный LogBox на `AbortError` / `AuthRetryableFetchError: Aborted` — auth-js логирует их через `console.error`, а существующий фильтр понижал только «сетевые» TypeError. Добавлены **`isLikelyAuthJsFetchAbort`** и явное понижение для **`isAuthRetryableFetchError`** в `services/supabase-auth-console-filter.ts`; transient-классификация в **`modules/auth/authNetworkErrors.ts`** расширена на abort из polyfill. **Дополнение:** детектор abort учитывает стек `@supabase/auth-js` без обязательного `fetch.umd.js` (Hermes), **`LogBox.ignoreLogs(/AbortError:\s*Aborted/i)`**, и понижение любого аргумента с `name === "AbortError"` и сообщением «Aborted» (обрезанный стек).

- **2026-05-13:** Устранение краткой вспышки `/sign-in` у уже залогиненного пользователя: в `AuthProvider` **`session` и `initializing` коммитятся одним обновлением состояния** при завершении bootstrap (React 19 больше не может «разъединить» два `setState`). Если первое событие — `INITIAL_SESSION` с `session === null`, завершение bootstrap **откладывается на ~1,2 с** (`INITIAL_SESSION_NULL_DEBOUNCE_MS`): иногда SDK отдаёт пустую сессию и сразу второй колбэк с валидной. В `app/_layout.tsx` (`useAuthRouteGate`) редирект на `/sign-in` при `session === null`, если пользователь **уже имел сессию в этом JS-рантайме**, откладывается на **~0,5 с** — переживаются кратковременные `null` от refresh/SDK без показа экрана входа.

- **2026-05-12:** Cold start `AuthProvider` упрощён: удалены `resolveInitialSession()` и параллельный `getSession()`. Единственный источник сессии при холодном старте — `onAuthStateChange` (SDK сам читает SecureStore / рефрешит токен). Причина: параллельный `getSession()` захватывал внутренний lock SDK и блокировал событие `INITIAL_SESSION` при медленной сети, вызывая зависание splash. Безопасный таймаут (`AUTH_BOOTSTRAP_SAFETY_MS`) теперь передаёт `sessionRef.current` (а не `null`), чтобы не терять уже полученную сессию. В `services/supabase.ts` добавлен `AUTH_FETCH_TIMEOUT_MS` (15 с) — abort для `/auth/v1/token` fetch, чтобы зависший refresh не блокировал SDK бесконечно.

- **2026-05-12:** `fetchProfile` в `AuthProvider` получил таймаут `10s` через `AbortController` + PostgREST `.abortSignal(...)`. Причина: холодный Supabase мог задерживать ответ `users` на десятки секунд, блокируя splash-screen и downstream `useDayContent`. При таймауте логируется явное предупреждение; профиль считается `null`, и приложение продолжает с graceful degradation.

- **2026-05:** Зафиксирован разделённый контур: **Supabase Auth** (`session`) и расширенная строка **`public.users`** подтягиваются в `AuthProvider` через `select("*")` после `onAuthStateChange` / cold `getSession`; cold-start не очищает сессию при транзиентных сетевых ошибках (`resolveInitialSession`), чтобы не выбивать пользователя.

- **2026-05:** Онбординг (`app/onboarding.tsx`) записывает геолокацию и `onboarded_at` в `users` и зависит от `refreshProfile()` для согласования с остальным приложением.

- **Не датировано (MASTER_README / архитектурный снимок):** В `docs/tmp_docs/29042026/MASTER_README.md` продукт описан как связка astro-core → daily-engine → calibration → assistant с общим `UserContext` (натал, калибровка, прогноз, история практик). Текущая реализация профиля как **хаба данных** совпадает по духу (одна строка `users` + связанные таблицы), но **отдельного типа `UserContext` в одном объекте на клиенте нет** — данные разнесены по `useAuth().profile`, отдельным fetch натала и кэшам главного экрана.

- **2026-05:** Экран `app/(tabs)/profile.tsx` остаётся лёгким по набору карточек (доступ, диагностика, статистика); **редактор даты/времени рождения** добавлен в 2026-05-14 (см. запись выше), расширенные настройки вне натала — в карточке «Скоро здесь».
