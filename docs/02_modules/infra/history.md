---
id: 02_modules/infra/history
title: Infra History
version: 1.48
updated: 2026-12-23
depends_on: [01_foundation/repository_structure, 01_foundation/tech_stack]
code_refs: [_legacy_web/app/layout.tsx, _legacy_web/next.config.ts, _legacy_web/instrumentation.ts, _legacy_web/sentry.server.config.ts, _legacy_web/app/api/_utils/monitoring.ts, _legacy_web/public/manifest.json, _legacy_web/package.json, .vercelignore, package.json, sentry.client.config.ts, supabase/README.md, supabase/migrations/20260721010000_ensure_harmonizer_cron_watchdog.sql, supabase/migrations/20260724190000_cleanup_stale_notification_deliveries.sql]
---

## 2026-12-23 — nginx пропускает widget.js в Apache; cron общего каталога Lava

`.htaccess` не влиял на `/hz/widget.js`, потому что nginx отдавал `.js` сам и не ставил `Cache-Control`. Из списка статики сайта `zamkovoi.yoga` убрано расширение `js`: Apache отдаёт скрипт, заголовок `no-cache, must-revalidate` появляется на постоянном URL и на старых `?v=`. DNS и SSL не менялись. Миграция `20261223010000` добавляет таблицу `lava_product_catalog` и job `refresh_lava_catalog_every_10m`.

## 2026-12-22 — REG.RU: изоляция геоконфигурации и бюджет GET виджетов

Раньше кэш хэшировал только путь: клиенты с одинаковыми lang/tz могли получить результат чужой IP-геолокации. Теперь ключ v2 включает IP, кэш проверяет предел stale 24 ч; распакованный JSON буферизуется до конца, не выдаётся оборванное тело. Общий бюджет обращения к Vercel для конфигурационных GET — 7 с (вместо ожидания до 300 с на IP); запоминается последний рабочий IP или следующий после сбоя, чтобы короткий бюджет не блокировал поздние адреса навсегда. POST, webhook, DNS, SSL и остальные маршруты не изменены. Для `/hz/widget.js` добавлена обязательная revalidation через `.htaccess`, без смены URL при выпусках. Канонические и public PHP/.htaccess-копии идентичны; выкладка на REG.RU после Vercel — по `DEPLOY.md`.

## 2026-12-16 — Доставка тела ответа Supabase через реле

Локально воспроизвели `200` с распакованным JSON и оставшимся `Content-Encoding: gzip`. Клиент повторно распаковывал тело и получал ошибку декодирования. Реле теперь снимает исходную кодировку и длину. Ответ токена дочитывается в пределах 18 с перед отправкой, при обрыве возвращается 502. Запрос токена и первое чтение `users` ждут только уже запущенную пробу Supabase (до 2,5 с), поэтому при недоступном прямом пути первая попытка сразу идёт через реле. Проверка на iPhone в РФ описана в `open_questions.md`.

## 2026-12-16 — Версия 1.3.2

Общая маркетинговая версия клиента поднята с `1.3.1` до `1.3.2` в `app.json`, `package.json`, корневых записях `package-lock.json` и `DEPLOY.md`. Нативные счётчики (`android.versionCode` / `ios.buildNumber`) не менялись (управляются EAS `autoIncrement`).

## 2026-12-16 — Прямой путь сначала, реле Supabase для РФ без VPN

Две новые сущности против душения Cloudflare (за ним стоит `*.supabase.co`) на РФ-операторах: cold start без VPN висел 2–4 минуты на шагах «Возвращаем вас в приложение» / «Подтягиваем ваши настройки» и заканчивался экраном «Добро пожаловать»; сторис и видео не грузились при живом API через REG.RU-прокси; с VPN всё работало мгновенно. `services/netPath.ts` пробит прямые пути (Vercel `/api/health`, Supabase `/auth/v1/health`, 2.5 с): живые (зарубежные, VPN) → API-клиенты идут на Vercel напрямую (`EXPO_PUBLIC_API_DIRECT_URL`, по умолчанию harmonizer-ten.vercel.app), минуя REG.RU-прокси, Supabase — напрямую; мёртвые (РФ без VPN) → API через REG.RU-прокси, Supabase-запросы SDK через `_legacy_web/app/api/supabase-relay/[...path]/route.ts` (только auth/rest/storage, `apikey` обязателен, no-store, таймаут 45 с; Vercel→Supabase из США). `AUTH_FETCH_TIMEOUT_MS` 15 с → 8 с: ретрай SDK (~200 мс) уходит через реле, а не растягивает cold start. Реактивная пометка мёртвого пути по сетевому сбою прямого запроса; возврат из фона — перепроба (переключение VPN). Realtime (wss) и storage-URL в `<Image>` пока не релеятся (фаза 2). Тесты: `services/netPath.test.ts`, `_legacy_web/app/api/supabase-relay/[...path]/route.test.ts`.

## 2026-12-11 — Одна папка для настоящего сайта

Повседневная работа Сергея идёт в `/Users/sergey/Desktop/HARMONIZER` на `main`. Commit & Push этой папки и есть выпуск сайта. Другое имя ветки сайт не обновляет. Несохранённые файлы во второй папке не удаляются и не публикуются, пока он сам не попросил включить их.

## 2026-12-11 — Источник Production Vercel

Исправления виджета оставались незакоммиченными в отдельном worktree. На рабочем домене Vercel сборка `dpl_BFmmnos2NrifENox5dAmzyghgXi2` отдавала ранний редактор и файл виджета из `292842dc`. Более ранняя сборка Production `dpl_3r1S8ifWDRWSbHFxAgHWzULax9KK` отдавала редактор с двумя шагами и файл версии `2026120502`. Четыре последующих Preview соответствовали Git-коммитам `5e20c3d5`, `1ffd9732`, `5e4b08b3`, `7cb78d5d`. Правила выпуска закрепляют GitHub `main` как источник Production, а конфигурация проекта разрешает автосборку только для этой ветки.

## 2026-12-04 — Консультации

Короткие запросы виджета используют запасной маршрут через hz-proxy. Закрытое аудио загружается в Storage, удаление файлов отделено от сохранения платёжной истории.

## 2026-11-27 — Публикация прямой выдачи картинок писем

Production `dpl_6PwnQE8pEUTStTMUXYP5CkvXYeJA`, alias `harmonizer-ten.vercel.app`, снимок `56955c47`. Письма не отправлялись. Подтверждение Яндекс.Почты ещё впереди.

## 2026-11-27 — Прямая выдача новых картинок писем

Upload писем использует существующий публичный Storage bucket `email-assets` и прежние Supabase credentials. Прямые Storage URL сохраняются при подготовке отправки; правило, заворачивавшее их в REG.RU `/api/email/asset`, удалено. Старые Blob/CDN и asset-proxy маршруты совместимы; глобальная миграция старых писем не выполнялась. Содержимое файлов не преобразуется. DNS, SSL, публичный API origin, RLS и bucket settings не менялись. Успех в админке/Apple Mail не считается проверкой Яндекс.Почты; новая проверка после выпуска обязательна.

## 2026-11-27 — Картинки `/email-cdn` без CSP Blob

`deploy/reg-ru-harmonizer-proxy.php` для `/email-cdn` не пересылает `Content-Security-Policy` и отдаёт тело с `Content-Length`. Иначе браузер рисует битую картинку, хотя файл целый. DNS и `/.well-known/` не менялись. На хостинге заменён `index.php`.

## 2026-11-21 — Урок курса в браузере

Лёгкая статика lesson.html размещена в прежней cabinet и сверена по SHA-256. Сервер опубликован в production Vercel: `dpl_DQHDZz9aNhh5sbo8VcJa3xdKryAN`, READY, alias harmonizer-ten.vercel.app; рабочий API через harmonizer.zamkovoi.yoga проверен. Новых env/миграций и изменений DNS/SSL нет. Проверены 58 тестов, TypeScript web/native и UI шириной 375/1280 с Vimeo; native-билд и проверочные отправки не запускались.

Повторная выкладка того же `lesson.html` (7693 байт, SHA-256 совпал с репозиторием): шапка — название курса, в карточке только урок, внизу копирайт текущего года. DNS/SSL и кабинет `index.html` не менялись.


## 2026-11-19 — SSL harmonizer.zamkovoi.yoga и guard-инструкция

REG.RU перевыпустил Let's Encrypt по HTTP-01 (тикет support, server147): действует до **2027-02-15**, имена apex + `www`, автопродление панели при сохранении DNS/IP и исключения `/.well-known/acme-challenge/` из PHP-прокси. Обновлены `DEPLOY.md`, `open_questions.md`, `MAP.md`; добавлены `docs/04_workspace/reg_ru_harmonizer_ssl_guard.md` (STOP-операции для агента) и `.cursor/rules/reg-ru-ssl-guard.mdc` + п.5 в `.cursorrules` / `AGENTS.md`.

## 2026-11-19 — Совместимость импортёров с Node type stripping

Общий courseSchedule импортирует courseInline по относительному пути с расширением .ts, чтобы прежние Node --experimental-strip-types команды импортёра работали без runtime alias resolver. Корневой и web tsconfig разрешают allowImportingTsExtensions при noEmit; пути Expo/Vercel не меняются. Новая server-only миграция интенсивов сохраняет RLS и явный revoke/grant новых операторских RPC.


## 2026-11-18 — Промежуточный заголовок и предупреждение SDK

По согласию Сергея добавлен общий contentTitle 16/22 без нового семейства шрифтов. Проверены Xcode/Info.plist готового IPA и официальные сроки Apple: SDK 26.4 удовлетворяет текущему минимуму, SDK 27 требуется с апреля 2027. Обновление инструментов не выполнялось, задача будущей совместимости записана в open_questions.

## 2026-11-17 — Версия 1.3.1 и запрет самостоятельных сборок

Общий marketing version поднят до 1.3.1 в app.json, package.json и корневой записи lockfile. Текущие buildNumber 37/versionCode 77 сохранены, следующий счётчик поднимет EAS при сборке Сергеем. Инструкция о сборке только по прямому поручению добавлена в AGENTS.md, Cursor rule и DEPLOY.md. Новые IPA/AAB в этой задаче не собирались. В production применена миграция вебинарного пропуска курса `20261117180000`; подготовленный тест не запущен.


## 2026-11-17 (вечер) — REG.RU-прокси: 8 IP, кэш конфигов виджетов, размещение /hz

Повод — молчаливое пропадание форм оплаты на `zamkovoi.yoga/consult` около 15:20–15:40 МСК (плечо REG.RU→Vercel; `widget.js` и API шли только через него). `deploy/reg-ru-harmonizer-proxy.php`: 8 запиненных IP Vercel (`64.29.17.{1,67,131,195}`, `216.198.79.{1,67,131,195}`, проверены DNS 17.11), connect-timeout 6→3 с, `PATH_PREFIX='auto'` (один файл в корне поддомена и в `/www/zamkovoi.yoga/hz/`), кэш только GET `/api/widget/*` (fresh ≤60 с — без похода в Vercel; первый мёртвый IP или 5xx — отдача последней копии ≤24 ч за один connect-timeout; POST не кэшируются), `curl_close()` убран (deprecation в PHP 8.5 портил тело). Протестировано локально на PHP 8.5 по всем веткам: live/fresh/stale/502/префикс/POST. `.htaccess` для `/hz` — `deploy/hz/.htaccess`. Запасной путь виджетов — Supabase Edge Function `hz-proxy` (см. `account_web`); `config.toml`: `[functions.hz-proxy] verify_jwt = false`. Supabase CLI v3 требует замены `[inbucket]` → `[local_smtp]` в `config.toml` — деплой функций пока CLI v2.

## 2026-11-17 — Интеграция пилота курсов

Миграции `20261117160000`/`20261117160100` добавляют изолированные course grants и неактивный контент пилота. `course_tests_due_every_minute` делает SQL precheck и вызывает защищённый `/api/cron/course-tests` через pg_net только при наступившем активном тесте; использует существующий `precompute_global_cron_secret`. Prepared-тест не создаёт HTTP/писем. Обычный course runner включён в существующий cron автоматизаций.



Обе course-миграции применены в production, локальный/remote журнал совпадает. Vercel `dpl_8cMbGWUJtkK5bo8umVrwhxiVj4sM` READY и aliased; новые маршруты без авторизации возвращают 401. iOS 1.2.8 (37) собрана локально, отправка в TestFlight в работе. Тест Сергея только prepared, отправок нет; не считать UAT завершённым.

## 2026-11-17 — Выпуск исправлений продления

Применена единственная ожидающая миграция `20261116120000`; Supabase подтвердил актуальный журнал миграций. Production Vercel `dpl_EjwB6WnbUAFhqB22pdWMpDozMaEi` готов, alias `harmonizer-ten.vercel.app` назначен. Оба новых RPC доступны service role и недоступны anon; тесты выполнялись на несуществующем контракте, без изменения рабочих записей.


## 2026-11-16 — Транзакции продления платежей

Подготовлена миграция `20261116120000_subscription_renewal_safety`: RPC `apply_subscription_renewal` и `record_yookassa_renewal_failure`, таблица дедупликации `payment_renewal_failures` (RLS, доступ только service role). Проверены локально на PostgreSQL, включая откат контракта при сбое записи пользователя; на production ещё не применены.



## Decision Log

- **2026-11-16 (проверка автодокументации):** GitHub workflow активен, 10 последних запусков успешны. По логам 15 ноября подтверждён полный цикл diff → Cursor → структурная проверка → docs-коммит `b1035ceb`; 16 ноября 01:43 МСК docs-only push корректно пропущен. Локальные hooks повторно не включались. Выборочно сверены регистрация push (`push_registration`, stages/throttle) и письма об отказе оплаты (`buildPayLetterBody`, имя/покупка) — описания соответствуют коду. Проверка триад расширена со статического списка 14 модулей на все пакеты в `02_modules` и пути из MAP; триггеры дополнены Edge-функциями, серверным UI/shared/data и клиентскими конфигурациями. Добавлен `AGENTS.md` с порядком чтения и обновления документации для Codex. Полный семантический аудит не проводился; новые AI-запуски для проверки не создавались.

- **2026-11-15 (бэкапы):** Ежедневные снимки Supabase — физические (WAL-G), PITR выключен. Storage в них не входит. Своя копия базы снимается `supabase db dump` тремя файлами (схема, данные, роли) в `~/Backups/harmonizer/`, вне git. Настройки бэкапов не менялись.

- **2026-11-14 (функции в dub1):** Node-функции Vercel стояли в `iad1`, база Supabase — в `eu-west-1`. В `_legacy_web/vercel.json` задано `regions: ["dub1"]`. Панель проекта (`serverlessFunctionRegion` / `functionDefaultRegions`) остаётся `iad1`; у этого деплоя её перекрывает файл, и `x-vercel-id` показывает `dub1`. Два edge-маршрута (`/api/email/asset`, `/api/email/track/open`) своего `preferredRegion` не имеют и в `dub1` не переезжают. Замер с той же машины (Амстердам, AS216071), по 5 запросов, время ответа целиком, мс. До — 18:59:50Z, край `fra1`, функция `iad1`. После — 19:06:05Z, край `fra1`, функция `dub1`. `GET /api/widget/5313acc9-56d3-4b39-853e-4ea31a2efc00` (виджет + каталог, гео, прайс Lava): до 2721, 880, 829, 666, 1031; после 875, 730, 514, 815, 517. `GET /api/admin/login/health` (подряд PostgREST `user_roles` и Auth `/health`): до 2474, 896, 1510, 1309, 926; после 820, 616, 528, 590, 615. `GET /api/unsubscribe` с несуществующим токеном (один select `email_contacts`, без записи): до 721, 605, 1040, 990, 685; после 624, 445, 430, 571, 596. День и прогноз без сессии не вызывались: они пишут в базу. Логи production с 19:04:50Z по 19:21:00Z (15 минут после готовности деплоя): 50 запросов, статусы 200×45, 401×2, 303×2, 400×1. Ответов 5xx и сообщений о таймауте нет.

- **2026-10-16 (Pro + Small):** Организация переведена на Pro, compute проекта — Small (2 ГБ RAM, `max_connections` 90, пулер 400). Это ответ на зависания рассылки на Nano, а не замена тормозов в коде. Порог крона рассылки поднят с 45 до 65 соединений. Вопрос «апгрейд не планируется» в `open_questions` закрыт.

- **2026-10-06 (затор Nano №3):** 14:46–15:20 UTC проект снова встал (cron `job startup timeout` на всех job, edge 5xx, auth 504), пользователь перезапустил проект в 15:20. Письма перестали уходить в 11:55 UTC, но кампания осталась в `sending` и каждые 5 мин заново пересчитывала сегмент на ~17k контактов (баг, `marketing_email/history.md` за эту дату). До 14:45 трафика было мало, cron отрабатывал быстро. С 14:45:00 до 14:59:36 Postgres не записал в лог ни строки, checkpoint 14:46:44 пропущен — замер весь инстанс. Dashboard → Observability → Database за 14:30–15:30 UTC: ~500 MB в swap при ~400 MB RAM. Committed ~1.6 GB при commit limit ~1.3 GB. IOwait 85 %/55 %/50 % пиками, синхронно с всплесками network out ~330 KB/s, то есть с тиками пересчёта. Диск: IOPS ≈ 8, throughput < 1 MB/s, IO-бюджет не упирался. Механизм — нехватка памяти Nano (0.5 GB): тяжёлый периодический тик вытягивал страницы из swap, пока система не встала. После рестарта swap ~250 MB, committed ~1.1 GB. Фикс цикла задеплоен. Хронический swap остаётся риском (`open_questions`).

- **2026-10-06 (`createServiceSupabase({ fetchTimeoutMs })`):** Опциональный per-client abort короче дефолтных 20 s — otp-gate и unsubscribe передают 6 s, чтобы Vercel-изолят успел ответить JSON до платформенного 504 при заторе PostgREST.

- **2026-10-06 (затор Nano №2 и ответ на него):** 22:38–22:45 UTC 2026-10-05 — повтор: `/auth/v1/user` 504×115 и 522×13, админка входила 2 минуты, в приложении «Сервис авторизации временно недоступен». Причина та же — рассылка 11 000 писем поштучно ~4 ч подряд. Кампания поставлена на паузу (22:58 UTC), пользователь перезапустил проект, статус `ACTIVE_HEALTHY`. План Free подтверждён через API организации (`plan: free`), compute Nano. `cron.max_running_jobs` на Free поменять нельзя (`permission denied`). Решение — не апгрейд, а снижение нагрузки в самом коде рассылки: пачки по 100 через Resend batch, 3 обращения к базе на пачку, пауза 120 с, тормоз по латентности с автопаузой; вебхуки одним RPC, без хранения sent/delivered; `email_events` 114 → 4 МБ после `VACUUM FULL`. Подробно — `marketing_email/history.md`. Pro ($25, Micro включён) остаётся рекомендацией только ради ежедневных бэкапов и 7-дневных логов, не ради скорости рассылки.

- **2026-10-05 (OTP во время затора Nano):** 15:51–16:54 UTC все pg_cron job падали с `job startup timeout`, PostgREST не мог загрузить schema cache (`57014`). `cron.max_running_jobs=32` при `max_connections=60` (настройка postmaster, без рестарта не меняется) удерживал слоты и растягивал затор примерно на час. Шлюз OTP ждал PostgREST дольше, чем Vercel держит изолят. Фикс шлюза — в `onboarding/history.md` за эту дату. Кап cron — после рестарта проекта, не во время идущей рассылки.

- **2026-09-27 (deployment retention):** `scripts/prune-vercel-deployments.mjs` и GitHub Action `prune-vercel-deployments` оставляют 10 последних деплоев `harmonizer` и не удаляют самый новый production READY. Нужен секрет `VERCEL_TOKEN`.

- **2026-09-26 (OTP secret → Resend yoga):** Supabase `EMAIL_OTP=RESEND_ZAMKOVOI_YOGA` while the Amazon SES account is suspended. `SES_*`, `MAIL_FROM_EMAIL=sergei@zamkovoi.yoga`, and `RESEND_ZAMKOVOI_YOGA_API_KEY` stay. Revert is the same secret set back to `AMAZON_ZAMKOVOI_YOGA`. Ops checklist: `docs/04_workspace/email_providers.md`.

- **2026-09-18 (ffmpeg-static on Vercel):** Prod `ffmpeg binary is unavailable` на stories `process`: Vercel npm пропускал install script `ffmpeg-static` (нет `allowScripts`) → бинарник не скачивался; плюс NFT не включал native files. Fix в `_legacy_web`: `allowScripts` + `postinstall` install.js, `outputFileTracingIncludes`/`serverExternalPackages`, `vercel.json` `maxDuration: 120` для `stories/process`.
- **2026-09-14 (Nano без апгрейда: авторизация без DB, cron-предпроверки, vacuum):** Продукт: апгрейд compute не планируется, всё должно работать на Nano. (1) `requireUser` проверяет подпись JWT локально по JWKS проекта (ES256, `crypto.subtle`, кэш 10 мин; HS256/недоступный JWKS → прежний probe `user_roles`, семантика 401/503 не изменилась). Убирает по одному PostgREST-запросу с каждого авторизованного роута — на старте приложения их было три (`day`, `daily-forecast`, `ott`/`purchases`). Контроль: поддельный ES256-токен с реальным `kid` → 401 без обращения к БД. (2) `invoke_run_email_automations` (`20260914130000`): между четвертьчасовыми тиками HTTP в Vercel только при due-enrollment (частичный индекс по `next_step_at where status='active'`) — было 288 запусков/сутки × ~10 PostgREST-запросов, каждый первый после простоя ловил 504; SLA due-шагов и retry (5 мин) сохранён, enroller-фазы идут каждые 15 мин, welcome — по триггеру мгновенно. (3) `VACUUM FULL net._http_response`: 76 MB на 87 строк → 96 kB. (4) `getActivePrompt` получил 60 s memory-кэш по образцу `getScenario`; `loadCachedMorningRecommendation` читает `users` параллельно со scenario; `daily-forecast` на cache-hit читает `user_daily_forecasts` и morning-кэш параллельно — тёплый путь ~2 последовательных round-trip вместо ~6. Не трогали: 20-секундный poll `get_story_feed` (осознанное решение 2026-07-09, вынесено в open_questions с расчётом нагрузки).
- **2026-09-14 (504 root cause + load hygiene):** Уточнение причины 504 по `response.origin_time` в edge-логах: 504 отдаются ровно на ~5 s **origin-времени** (5016/5028/6411 ms), а соседние 200 на тех же тривиальных запросах — 0.7–1.1 s; при холодном старте приложения (16 параллельных запросов) origin-время доходило до **6–9 s при статусе 200** (`GET /rest/v1/webinars` 9065 ms, `user_natal_charts` 8959 ms, Vercel `users` 6803 ms). Это не keep-alive гонка, а насыщение PostgREST/Postgres на Nano под небольшой параллельностью; 5 s — таймаут гейтвея на upstream. Регион не при чём: Edge-функции в eu-west-1 ловили те же 504. `pg_stat_statements` (с 23.04): Realtime WAL-poller 3.1M вызовов / 5.3 ч CPU (подписки `users` в `MembershipEventsBridge`, `tv_sessions`), ~3000 перезагрузок schema cache PostgREST (DDL партиций `realtime.messages` при рестартах Realtime → `pg_timezone_names` 0.8 s каждая), `sync_email_contacts_from_users` 1305 вызовов × 15.6k row-rewrite (12M update `email_contacts`), `cron.job_run_details` 90k строк без ретенции, `net._http_response` 76 MB (тела ответов precompute). Fix в `20260914120000`: sync пишет только изменившиеся строки (`ON CONFLICT ... WHERE is distinct from`; контроль: `upserted: 1` вместо 15 619), `cleanup_cron_job_run_details` (7 дней, `40 4 * * *`; 90 269 → 12 456 строк), компактные ответы precompute. Полный фикс остаётся апгрейдом compute (Micro/Small) — см. open_questions.
- **2026-09-14 (health audit → ops hardening):** Аудит prod (Vercel logs, `pg_stat_statements`, `net._http_response`, advisors). Находки: ~40/ч PostgREST `504 Gateway Timeout` через 5 s при idle БД (Nano compute; pg_net default timeout 5 s); minutely `notify_webinar_start` бил в Edge вхолостую; `cleanup-expired-stories` и `reconcile-expired-memberships` не были задеплоены (404 hourly), Vault `reconcile_expired_memberships_cron_secret` отсутствовал, SQL `reconcile_expired_memberships` на remote не существовал; 40 SECURITY DEFINER функций исполнялись `anon`. Edge-логи показали, что 504 бьют по **первому запросу после простоя** (keep-alive гонка gateway↔PostgREST, ровно 5 s; 25 из 205 запросов/ч ночью), поэтому cron `email-automations` (~6 последовательных запросов) падал 4/4. Fix: retry `GET/HEAD` до 2 раз (300/800 ms) в обоих Supabase fetch-обёртках, read-only RPC `email_automation_welcome_candidates` → `{ get: true }` + `STABLE` (`20260914012000`), stage-префикс в ошибках раннера; после деплоя плановый прогон 00:15 UTC: 504 → retry → 200. Миграция `20260914010000` (явные `timeout_milliseconds`, `_cron_secret` chain, SQL-предпроверки, `reconcile_expired_memberships` поверх `restore_membership_from_ledger`, Vault-секрет скопирован SQL-ом); миграция `20260914011000` (revoke anon/authenticated, `search_path` на 6 helpers, `pg_trgm` → `extensions`); деплой 5 Edge-функций; `@sentry/nextjs` 10.51 → 10.74 (уходит `DeprecationWarning url.parse()` из `@opentelemetry/instrumentation-http`); `restore-credential/register/verify` логирует причину 401. Advisor: 40 → 11 (только намеренно клиентские RPC). История миграций (remote писалась MCP с другими timestamps) выровнена `supabase migration repair` (76 applied / 73 reverted) после проверки, что все local-only файлы фактически применены; `db push --dry-run` = up to date — дальше только `db push`. Edge-логи за 24 ч: 504 у мобильных клиентов 2 из ~2100 запросов (Android 2, iOS 0) — проблема почти целиком серверная/cron (edge_fn 35%, vercel 7%).

- **2026-09-14 (Gateway Timeout):** Production Sentry `Error: Gateway Timeout` on dialog (`stage=load_context`) and daily-forecast (`handled=no`). LLM/day routes lacked `maxDuration`; PostgREST fetch had no abort; `errorResponse` always 500. Fix: explicit `maxDuration` on dialog (300) / daily-forecast+sibling LLM routes (120) / transcribe+day+natal (60); `SUPABASE_FETCH_TIMEOUT_MS=20s`; timeout → HTTP 504.

- **2026-09-12 (email automations every 5m + 120s pg_net):** Welcome больше не hourly/`timeout 5s`. Реестр: `run_email_automations_every_5m` + `invoke_email_welcome_for_user` (trigger на первый `onboarded_at`). Миграция `20260912120000`.

- **2026-09-11 (iOS Maven prefetch):** Local `pod install` падал на `Error installing ReactNativeDependencies`: `curl: (56) Recv failure: Operation timed out` с `repo1.maven.org` (~19 КБ из 18–78 МБ). Hermes с того же Maven иногда проходил. Fix: `scripts/prefetch-rn-ios-artifacts.mjs` + кэш `~/.cache/harmonizer/react-native-artifacts/` + RN patch отдаёт CocoaPods `file://` (не `RCT_USE_LOCAL_RN_DEP`, чтобы Release-swap `[RNDeps]` остался). Не уходить в source-build: на Xcode 26.4 это fmt 11.0.2.

- **2026-09-11 (iOS Archive Xcode 26.4):** Local production Archive на Xcode 26.4 / iPhoneOS26.4.sdk сначала падал на `PhaseScriptExecution [RNDeps]` (exit 65), затем — после ошибочного `buildReactNativeFromSource: true` — на `fmt` 11.0.2 consteval (`format-inl.h`). Рабочий путь 8 сент. — precompiled RN + static frameworks. Fix: оставить precompiled; `plugins/with-ios-xcode26-archive.js` (`ENABLE_USER_SCRIPT_SANDBOXING=NO`, fmt `FMT_USE_CONSTEVAL=0` если под компилируется); `patches/react-native+0.81.5.patch` — абсолютные пути и проверка `tar` в `[RNDeps]`. Source-build не использовать: на Clang 21 он компилирует fmt 11.0.2 и падает.

- **2026-09-11 (remove AI_MODEL_LOW):** Снят неиспользуемый env `AI_MODEL_LOW` (локально и Vercel Production/Preview/Development). Рабочий набор LLM: `AI_MODEL_STANDARD`, `AI_MODEL_PREMIUM`, `AI_MODEL_FALLBACK`.

- **2026-09-06 (daily dialog archive cron):** Hourly `cleanup_daily_dialog_archives` (`50 * * * *`) deletes QA journal rows older than 7 server days. Registry entry in `ensure_harmonizer_cron_jobs` (миграция `20260906091502`).

- **2026-08-23 (OTP email — webhook verify inlined, no esm.sh):** After the SES SigV4 fix, `signInWithOtp` for **new** users still hung (30s, 0 bytes, no `otp_send_events` row, DB idle) while **existing** users (iPhone) worked. Root cause: `send-auth-email/index.ts` did `await import("https://esm.sh/standardwebhooks@1.0.0")` inside the handler. The unsigned direct probe returned 401 in ~0.8s (warm isolate), but GoTrue's hook invocation hit a **cold edge isolate** where the remote `esm.sh` fetch hung — so the hook never reached `consumeOtpSendPermit` and GoTrue waited indefinitely (no hook timeout on managed GoTrue). Existing users hit warm isolates (kept warm by repeated sign-ins), so they were unaffected. Fix: replaced the `esm.sh` dynamic import with an **inline Standard Webhooks verify** (Web Crypto HMAC-SHA256, base64-decoded secret key, comma-split `v1,<sig>` signatures) mirroring the official JS library exactly — no external fetch on cold start. Verified: `signInWithOtp` for a brand-new email → `200 {}` in ~2.2s, `otp_send_events` row written, Amazon SES `SendEmail` delivered. No app rebuild needed (edge-only change).

- **2026-08-23 (OTP email — Amazon SES via raw HTTP + SigV4):** Registration hung: `signInWithOtp` never returned (40s+, 0 bytes), app stuck on «Отправляется..». Root cause: `mail/send.ts` imported `./providers/ses.ts` (→ `npm:@aws-sdk/client-sesv2` v3) **statically at module top level**. The multi-MB AWS SDK v3 module tree exceeds the Supabase edge-runtime cold-start budget, so the `send-auth-email` auth hook failed to respond within GoTrue's hook timeout → `signInWithOtp` hung. Amazon SES itself is healthy and out of sandbox (delivers to `sezam777@yandex.ru`); the failure was purely the SDK cold-start, not SES. Fix (Amazon SES retained as the OTP provider): (1) `send.ts` now lazy-imports `./providers/ses.ts` only on the `AMAZON_*` path so the Resend cold start stays lightweight; (2) `providers/ses.ts` rewritten from `@aws-sdk/client-sesv2` to a lightweight raw HTTP `POST /v2/email/outbound-emails` signed with **AWS Signature V4** (service `ses`, IAM keys used directly — same auth path the SDK used, no SMTP-password derivation), with a 12s `AbortController`; (3) `sendViaResend` also got a 12s `AbortController`. Verified on Supabase with real SES creds: `SendEmail` → 200 + `MessageId` in ~0.9s. `EMAIL_OTP=AMAZON_ZAMKOVOI_YOGA` kept on Supabase + `.env.local`. The heavy `@aws-sdk/client-sesv2` dependency is now gone from the OTP edge path.

- **2026-08-16 (STT circuit):** Groq Whisper primary; on HTTP 429/5xx → OpenAI `whisper-1` with cooldown from `retry-after` / reset headers / message, else ladder 2m → 70m → 23h. State: in-memory + `stt_circuit_breaker` (service role). Requires `OPENAI_API_KEY`.

- **2026-08-13 (JS splash blank after Metro -c):** После Downloading JS-оверлей показывал только TEMP имя без картинки: `splash.png` ~2.4MB с пустого Metro cache часто не успевал/не рисовался. Фикс: `assets/images/splash-js.jpg` (~80KB) в `splashSource.ts` для EarlySplashCover/AppStartup; native plugin по-прежнему `splash.png` в app.json (без native rebuild). EarlyCover ждёт onLoad и на Android.

- **2026-08-07 (OTP ghost 1h + welcome onboarded):** `cleanup_unconfirmed_auth_users` TTL 24h→**1h**; `sync_email_contacts_from_users` только confirmed; welcome-цепочка enroll по `onboarded_at` (`email_automation_onboarded_users`). Миграция `20260807180000`.

- **2026-08-05 (store-review OTP):** Vercel `POST /api/auth/otp-verify` + secrets `STORE_REVIEW_EMAIL`/`STORE_REVIEW_OTP`; edge `send-auth-email` skip-send для allowlist; миграция `store_review_account`. См. `DEPLOY.md` / onboarding history.

- **2026-08-04 (store versioning process):** Причина коллизий Play «код уже использован»: ручные бампы `versionCode` поверх `eas.json` `autoIncrement`, повторная заливка того же AAB, и рассинхрон git (`versionCode` отставал от уже принятых артефактов). Fix процесса: канон в `DEPLOY.md` «App version»; агент-правило `.cursor/rules/store-build-version.mdc`; post-step `scripts/after-store-build.mjs` на `build:android:prod` / `build:ios:prod` (закоммитить `app.json`, заливать один раз). Обычный релиз — без ручного инкремента Android/iOS build integers.

- **2026-08-04 (Android versionCode 30):** `app.json` `android.versionCode` → **30** — Play уже занял 27–29 (в т.ч. артефакты в библиотеке релиза без выката на тест); следующий store AAB должен идти с ≥30.

- **2026-08-04 (app version 1.2.1):** Маркетинговая версия **1.2.1** (`app.json` / `package.json`).

- **2026-08-03 (Expo Dev iOS splash):** TestFlight OK; Dev cold start — black blink + stuck splash after Metro «Downloading». Causes: EarlyCover dismiss over dark `screenBg`; `useDayContent` effect on `refresh` identity → abort loop. Fix: splash-white underlay while EarlyCover/auth gate; `__DEV__` rAF defer dismiss; overlay paint safety + pointerEvents/force-unmount; day refresh keyed on `profileId`/`profileLoading`; force-complete 25s Dev / 60s prod.

- **2026-08-03 (app version 1.2.0):** Маркетинговая версия **1.2.0** (`app.json` / `package.json`).
- **2026-07-31 (app versioning):** Маркетинговая версия в `app.json` / native; `eas.json` `appVersionSource: "local"`, `autoIncrement` на **production** и **preview** (build number монотонный, не сбрасывается при major). В Профиле видна строка `v{version} ({build})`.

- **2026-07-31 (SurfaceHelpModal scroll):** «?» help modals (`SurfaceHelpModal`) vertically centered the whole card without a body `ScrollView`, so long copy / large system font pushed the opening lines off-screen and made the tip unreadable. Fix in shared UI: card `maxHeight` ≈ 90% viewport, sticky title/× + «Закрыть», scrollable body from the first line (`nestedScrollEnabled`, reset scroll on open).

- **2026-07-30 (splash full-bleed):** Холодный старт: крошечный centered logo (Android 12 Splash API / iOS без legacy full-screen), пока `useFonts` держал `return null`. Fix: `EarlySplashCover` (cover) до шрифтов + сразу `hideAsync`; plugin `enableFullScreenImage_legacy: true` (iOS) + `imageWidth: 288` (макс. Android icon canvas). Полный full-bleed на Android 12+ системно недоступен — минимизируем время мелкого кадра.

- **2026-07-31 (Android splash no small icon):** QA: на Android мелькал маленький centered splash, затем большой кадр (iOS уже full-bleed). Android 12+ не даёт full-bleed image. Fix: `with-android-splash-hide-icon` → прозрачный `windowSplashScreenAnimatedIcon`; `EarlySplashCover` ждёт `onLoadEnd` перед `hideAsync`.
- **2026-07-31 (Android splash plugin order):** Первый проход плагина не патчил `styles.xml` (`withAndroidStyles` / `withDangerousMod` шли до записи темы `expo-splash-screen`). Переведено на `withFinalizedMod` — патч после всех модов.
- **2026-07-31 (splash white flicker):** После скрытия мелкой иконки QA: большая заставка «дышала» в белый. Причина — `logoBreath` opacity 0.58–0.74 на `#fff` + размонтирование `EarlySplashCover` до paint `AppStartupSplashOverlay`. Fix: картинка всегда opacity 1; early cover до `onSplashReady`.
- **2026-07-31 (Android white hang):** После splash-фикса cold start залипал на белом. Гонка: пустые `segments` → `!isHomeRoute` → splash off, под ним белый `waitingForProfile`. Fix: hold splash while profile gate; не снимать blocking на cold-start.
- **2026-07-31 (Android white hang v2):** QA: снова белый экран после AAB. Прозрачный `windowSplashScreenAnimatedIcon` + ранний `hideAsync` = blank native без fallback. Откат hide-icon плагина; hide native только после `Image.onLoad`; splash bg `#f7f7f7`; truecolor PNG; auth поднимает `profileLoading` до `initializing=false`.
- **2026-07-31 (Android splash reset):** QA: mini → огромная растянутая. Reset: iOS снова EarlySplashCover + `useWindowDimensions`; Android без EarlySplashCover (native → AppStartup с явными winW/winH); overlay bg `#ffffff`; без absoluteFill Image.
- **2026-08-01 (Android splash mini icon again):** QA: снова мелкая системная иконка перед большим кадром (dev APK). Restore `with-android-splash-hide-icon` + EarlySplashCover на обеих платформах с handoff через `onSplashReady`; hide native только после `Image.onLoadEnd` (прозрачный icon без cover = белый hang).
- **2026-08-02 (Android splash full-bleed v4):** QA Pixel: hang/flash ушли, но снова mini→large splash. Android 12 не даёт full-bleed (в отличие от iOS legacy). Fix: re-enable hide-icon **с** full-bleed `windowBackground` (`splash.png` nodpi) на Splash+AppTheme + `SplashScreenManager.hide()` сразу в `MainActivity.onCreate` — большая заставка без ожидания JS, без mini-icon.
- **2026-08-02 (Android splash hang v3 + empty underlay flash):** QA Pixel после v2: снова белый hang; dark: splash→тёмный пустой→белый пустой→Home. Causes: (1) transparent Android 12 icon всё ещё в AAB; (2) пустые `segments` → `isHomeRoute=false` → splash off на белый root. Fix: **отключить** `with-android-splash-hide-icon` (native icon обратно); unsettled route = Home; root/Stack `contentStyle` = `screenBg`; eager `hydrateThemePreference`.
- **2026-08-02 (Android splash white hang + theme flash):** QA Pixel: ~2/5 cold start залипал на белом до заставки; после splash — мелькание; dark: splash→чёрный→белый→тёмный Home. Causes: (1) EarlySplashCover `hideAsync` на 400 ms до paint при transparent Android 12 icon; (2) Stack/theme default light до SecureStore hydrate. Fix: hide native только после `onLoad` (+ safety 3 с); EarlyCover/Stack ждут `theme.ready`; underlay после hydrate = `screenBg`. Stories cold placeholder без spinner.
- **2026-08-01 (iOS splash brightness flash):** QA: первое мгновение заставки ярче, чем AppStartup. Cause: EarlySplashCover без veil → handoff. Fix: лёгкий `iosMatchVeil` на EarlySplashCover only.

- **2026-07-31 (iOS Firebase autolink gate):** After config-plugin skip, `pod install` still failed: CocoaPods resolved `RNFBAppCheck` → missing `AppCheckCore (~> 11.3)`. Added `react-native.config.js` to disable iOS autolink for `@react-native-firebase/*` when plist/`GOOGLE_SERVICES_PLIST` is absent (matches plugin gate).
- **2026-07-31 (iOS EAS AppCheckCore specs):** With plist present, local EAS still hit Install pods exit 31: stale CocoaPods trunk could not resolve `AppCheckCore (~> 11.3)` for Firebase 12.15. Fix: `package.json` `eas-build-post-install` → `pod repo update` before Install pods.
- **2026-07-31 (iOS AppCheckCore CDN etag):** Root cause: local `all_pods_versions_3_b_6.txt` stopped at AppCheckCore 11.2.0 while remote CDN had 11.3.1; stale etag made `pod repo update` a no-op. Local EAS also skipped `eas-build-post-install`. Fix: `scripts/refresh-cocoapods-appcheck-cdn.mjs` (build scripts + post-install) + `plugins/with-ios-appcheckcore-cdn-refresh.js` Podfile preamble.

- **2026-07-31 (iOS GoogleService-Info.plist):** `app.config.ts` wires `ios.googleServicesFile` from `GOOGLE_SERVICES_PLIST` / local plist; RNFirebase plugins + `forceStaticLinking` only when the platform file exists (`EAS_BUILD_PLATFORM`). `.easignore` keeps Firebase client configs in EAS archives while gitignore excludes them. Unblocks iOS local production prebuild without hard-fail.

- **2026-07-30 (APP_VARIANT side-by-side):** `APP_VARIANT` in `eas.json` + `app.config.ts` → distinct names/ids: Expo (`*.dev`), Test (`*.preview`), Store (production). Localized display names get « Expo» / « Test» via `buildLocales`. TestFlight still shares production id (Apple). See `DEPLOY.md`.

- **2026-07-30 (store env bake-in):** Production/preview EAS envs were missing `EXPO_PUBLIC_SUPABASE_*` (only development had them) → store AAB/IPA crashed «Supabase is not configured». Synced URL+anon to production/preview + `EXPO_PUBLIC_APP_ENV`; `eas.json` binds profiles to environments + `autoIncrement` + iOS `ascAppId`; `scripts/check-eas-client-env.mjs` / `npm run check:eas-env`; restored direct `babel-preset-expo` for Metro/QR; documented three lanes in `DEPLOY.md`.

- **2026-07-29 (expo-doctor hygiene):** Removed project `eas-cli` dep (use `npx eas-cli`); aligned Expo SDK 54 package versions; kept `@sentry/react-native` 8.x via `expo.install.exclude`; registered `expo-font` / `expo-web-browser` plugins; bumped `eas.json` `cli.version` to `>= 16.26.1`. `npx expo-doctor` → 18/18.

- **2026-07-29 (Play AAB location permissions):** Upload rejected — `ACCESS_COARSE/FINE_LOCATION` declared with conflicting `maxSdkVersion` (BLE plugin `uses-permission-sdk-23` + `maxSdkVersion=30` vs unrestricted `expo-location`). Fix: `plugins/with-android-location-permission-merge.js` after BLE — remove sdk-23 location, `tools:node=replace` unrestricted location; also cap legacy Bluetooth @30 and external storage @32; force `BLUETOOTH_SCAN` `neverForLocation` (Expo permissions list otherwise skips the BLE flag). Synced `android/app/src/main/AndroidManifest.xml`.

- **2026-07-28 (geo reverse city):** Shared `geoCity.ts` + Nominatim reverse prefer settlement names; reject district labels. Used by onboarding geo persist and admin city repair.

- **2026-07-27 (email suppressions sync cron):** `sync_email_suppressions_daily` (`20 5 * * *` → `invoke_sync_email_suppressions` → Vercel `/api/cron/email-suppressions-sync`). Миграция `20260727180000`.

- **2026-07-25 (email automations cron):** В реестр `ensure_harmonizer_cron_jobs` добавлен `run_email_automations_hourly` (`40 * * * *` → `invoke_run_email_automations` → Vercel). Миграция `20260725020000`.

- **2026-07-24 (webinar start notify cron):** `notify_webinar_start_minutely` → Edge `notify-webinar-start` (Vault secret fallback chain). Миграция `20260724193000`.

- **2026-07-24 (notification deliveries retention):** Weekly SQL cron `cleanup_stale_notification_deliveries_weekly` (`37 4 * * 0`) в `ensure_harmonizer_cron_jobs` — батчевый prune `notification_deliveries` старше 30 дней (`SKIP LOCKED`, lock/statement timeout). Без Edge/Vault. Миграции `20260724190000`, `20260724190500`.

- **2026-07-23 (auth email providers):** Edge `send-auth-email` — pluggable `resend`/`ses` via `AUTH_EMAIL_PROVIDER`; dual Resend keys (`RESEND_ZAMKOVOI_YOGA_API_KEY` OTP vs `RESEND_ZAMKOVOI_RU_API_KEY` future marketing). SES secrets/DNS documented as tails in `docs/04_workspace/email_providers.md`.

- **2026-07-21 (OTP ghost cleanup):** `cleanup_unconfirmed_auth_users()` + cron hourly в `ensure_harmonizer_cron_jobs` — удаляет только never-confirmed / never-signed-in аккаунты старше 24ч (без payments/admin/onboarded).

- **2026-07-21 (dialog metrics):** `monitoring.ts` — `logDialogTurn` / `logLlmPromptSize`; communicator `v2/dialog` пишет их после успешного insert хода (оценка `total_tokens` ≈ chars/3.5). Сырьё для админ RPC `admin_llm_metrics` / пульса.

- **2026-07-21 (8):** Root cause paid midnight cold: Edge `precompute-daily-forecasts` был задеплоен, но `pg_cron` job жил только в runbook (`DEPLOY.md`/`README`), без миграции — в prod schedule отсутствовал месяцами. Параллельно пропал invoker/job `reconcile_expired_memberships_hourly`. Fix: (1) `20260721003000` — schedule paid hourly; (2) `20260721010000` — `ensure_harmonizer_cron_jobs()` как единый реестр + watchdog каждые 15 мин + re-assert из free/paid invokers; (3) `20260721011000` — restore `invoke_reconcile_expired_memberships` и re-schedule через ensure.

- **2026-07-10 (7):** Добавлен hourly membership reconcile: Edge `reconcile-expired-memberships`, SQL RPC `recompute_user_membership` / `reconcile_expired_memberships`, миграция `20260710023000_reconcile_expired_memberships.sql` (`pg_cron` `20 * * * *`, Vault `reconcile_expired_memberships_cron_secret`). Назначение — синхронизировать `users.membership_*` с леджером `payments` после истечения срока без автооплаты store. Документы: `supabase/README.md`, `DEPLOY.md`, `config.toml`.

- **2026-07-10 (6):** Stories cleanup переведён из “операционного обещания” в более жёсткий infra-контракт. Added migration `20260709215553_schedule_cleanup_expired_stories.sql`: `pg_cron + pg_net + vault` invoke edge-функции `cleanup-expired-stories` каждый час в `15 * * * *`, по паттерну уже существующих precompute jobs. Параллельно `_legacy_web/app/api/admin/stories/route.ts` получил safety-net cleanup перед возвратом списка, чтобы отсутствие/сбой внешнего scheduler не оставлял истёкшие rows в админке бесконечно.

- **2026-07-09 (5):** Укреплён stories media runtime в `_legacy_web`. Выяснилось, что `ffprobe-static`/`ffmpeg-static` как npm-зависимости были установлены корректно, но bundled Node route мог передавать в spawn несуществующий путь к бинарнику (`/ROOT/node_modules/...`, `ENOENT`). Решение: stories media pipeline теперь вычисляет абсолютные binary paths от `package.json` пакетов через `createRequire(import.meta.url)` и проверяет `existsSync + X_OK` перед запуском. Заодно обновлён video preset под mobile stories (`1080x1920`, `30 fps`, `H.264 High`, `AAC 128k`, `+faststart`).

## Decision Log

- **2026-07-09 (5):** Supabase Free tier жёстко держит global Storage limit 50 MiB (`config push` с 150 MiB → HTTP 402). Chunked stories upload на Vercel обходит потолок для raw-файлов до ffmpeg; `config.toml` оставлен на 50 MiB для успешного sync с remote.

- **2026-07-08 (4):** Stories media infra expanded in two directions. First, `_legacy_web/package.json` gained `sharp`, `ffmpeg-static` and `ffprobe-static`, because Stories uploads are now normalized server-side (crop/resize for images; mp4 transcode, poster frame and tiny thumbnail for videos) before any DB row is created. Second, Supabase cron surface gained `cleanup-expired-stories` (`supabase/functions/cleanup-expired-stories`, `supabase/config.toml`, `supabase/README.md`, `DEPLOY.md`) so expired stories are deleted not only from feed SQL but also from Storage.

- **2026-06-27 (3):** Expo prebuild contract expanded for BLE chest straps. `package.json` now includes `@sfourdrinier/react-native-ble-plx`, and `app.config.ts` wires the BLE config plugin plus iOS `NSBluetoothAlwaysUsageDescription` and Android `BLUETOOTH(_SCAN/_CONNECT)` permissions. Result: Polar/generic BLE HRM support is available in dev-client / prebuild builds, while Expo Go remains unsupported for that path.

- **2026-06-27 (2):** `precompute-daily-forecasts` bundling fix: cron function no longer imports `modules/daily-engine` or `_legacy_web/*` across the repo root (Supabase remote bundler cannot resolve those paths). Morning precompute now uses `_shared/dailyForecast.ts` for `computeActivation` / aspect weights, plus Edge copies of `contentLengths`, `mathLevelI18n` (+ targets) and `contentLocales`. Deploy unblocked for paid `scenario_cache` pre-warm.

- **2026-06-27:** Supabase Edge bundler fix for shared ephemeris: `supabase/functions/_shared/dailyForecast.ts` switched `astronomia` imports from bare package paths to `https://esm.sh/astronomia@4.2.0/...`, unblocking deploy of `precompute-global-recommendations` (and any function importing the shared module). `supabase/functions/deno.json` now includes `astronomia/base`; Vitest parity aliases cover the new `base` URL.

- **2026-06-26:** LLM infra fallback contract was tightened. `_legacy_web/app/api/_utils/gemini.ts` no longer silently demotes `premium -> standard` before `AI_MODEL_FALLBACK` on interactive routes; it now tries the exact requested tier once and then falls back directly on retryable overload/timeout. In parallel, Supabase cron functions `precompute-daily-forecasts` and `precompute-global-recommendations` gained their own background retry policy: up to 3 primary-model attempts with 60-second pauses, then one fallback attempt for that generation.

- **2026-06-16:** Groq Whisper pipeline: `whisperPrompts.ts` — `LANGUAGE_ALIASES` для 8 локалей, optional `language` (omit → `AUTO_DETECT_DOMAIN_PROMPT`), `normalizeWhisperLanguage` → `string | undefined`; `whisperTranscription.ts` и `/transcribe` клиент пропускают `language` в form, когда hint не задан. Контракт STT — `communicator/spec.md`, `i18n/spec.md` §8.

- **2026-06-09 (4):** Sentry-шум от штатной перегрузки LLM и обрыва SSE снижен: `reportRouteError` логирует «Сервис временно недоступен…» как `warning` (не `error`), `sentry.server.config.ts` фильтрует `failed to pipe response`, dialog SSE при ошибке responder закрывается событием `error` + `controller.close()` вместо `controller.error()`. Аналитика перегрузок остаётся в `user_event_log`.
- **2026-06-08 (3):** Добавлена follow-up миграция `20260608170000_activate_dialog_system_v3_v6.sql`: она деактивирует старые версии `dialog_system_v3` и явно поднимает `version = 6` в `is_active = true`, чтобы новые окружения не оставались без активного daily-dialog prompt после `db push`.
- **2026-06-08 (2):** В Supabase добавлена follow-up миграция `20260608153000_allow_day_entry_source.sql`: она расширяет CHECK `public.conversations.entry_source`, добавляя значение `day`. Это синхронизирует БД с уже существующим клиентским/серверным контрактом Day tab modal и убирает `23514 conversations_entry_source_check` при создании новой беседы.
- **2026-06-08:** Native health prebuild-конфиг добавлен в Expo: зависимости `@kingstinct/react-native-healthkit`, `react-native-nitro-modules`, `react-native-health-connect`, `expo-build-properties`; `app.config.ts` включает HealthKit entitlement, Android Health Connect permissions и SDK 35/minSdk 26, а `plugins/with-native-health.js` добавляет iOS usage descriptions и Android `HealthConnectPermissionDelegate`.

- **2026-05-21:** `instrumentation.ts` при старте Node вызывает `logTestModeStartupWarning` из `testMode.ts` до загрузки Sentry — диагностика активного `TEST_MODE_FAST_INTERVALS` без влияния на клиент Expo.

- **2026-05-15:** В **`dependencies.md`** §1 (Supabase) уточнено, что строка **`dialog_system_v3`** в **`public.prompts`** поддерживается цепочкой миграций (не только `20260511161000_dialog_system_v3.sql`), со ссылкой на модуль **`assistant`** для актуальной версии. **`MAP.md`** — в точках входа **`assistant`** добавлена миграция **`20260515030000_dialog_system_v3_pack_b.sql`**.

- **2026-05-12:** Для cold-start Supabase сознательно не добавлялся high-frequency keep-warm/ping job. Текущий приоритет зафиксирован как `cache-first + precompute + timeouts`: локальный кэш натала, частичный кэш дня, hourly global precompute, timebox на `global-content` и `fetchProfile`. Если после этого холодные задержки останутся заметными, keep-warm рассматривается как операционная мера поверх уже ускоренного контура, а не как базовая архитектура.

- **2026-05-12:** Контур free precompute для `global_daily_content` доведён до самостоятельного infra-path: `precompute-global-recommendations` теперь поддерживает rolling window `yesterday/today/tomorrow`, а новая SQL-миграция переводит invoke `public.invoke_precompute_global_recommendations()` на ежечасный cron вместо разового полуночного запуска. Параллельно `supabase/config.toml`, `supabase/README.md` и `DEPLOY.md` синхронизированы с этим сценарием как с поддерживаемым серверным контуром.

- **2026-05-11:** Infra-контракт для dialog v3 обновлён: Gemini env сведены к `AI_MODEL_STANDARD`, `AI_MODEL_PREMIUM`, единому `AI_MODEL_FALLBACK` и `MAX_DIALOG_LENGTH`; soft-cap env удалены. В `supabase/migrations` добавлен `20260511161000_dialog_system_v3.sql`, а в `_legacy_web/app/api/_utils/gemini.ts` появился explicit context caching с in-memory TTL map как временным storage cache names между вызовами одного инстанса.
- **2026-05-09:** В **`docs/02_modules/infra/spec.md`** задокументированы серверные переменные **`AI_MODEL_*`** и **`AI_MODEL_*_FALLBACK`** для Gemini на Vercel (реализация в **`_legacy_web/app/api/_utils/gemini.ts`**).

- **2026-05:** Зафиксирована миграция документации модуля `infra` по коду и плану `_proposal.md`. Исторические патчи PATCH_5 (RLS) и PATCH_11 (Whisper) перенесены в `docs/05_archive/migrated/infra/`; содержательные решения ниже сверены с репозиторием, а не с текстом патчей «как ТЗ».

- **Не датировано (реализовано в коде):** Сужение RLS для кешей натала/прогноза и защита содержимого `ai_state_proposals` воплощены миграцией `supabase/migrations/20260429180000_rls_tighten_natal_forecasts_proposals.sql`, что соответствует намерению `PATCH_5_RLS_tightening.md`. Канон — SQL-файл и фактические политики в БД.

- **Не датировано (частичное расхождение с PATCH_11):** Патч требовал отдельный UI confidence & кастомный 16 kHz preset на клиенте. В коде на сервере уже есть `getDomainPrompt`, `normalizeWhisperLanguage`, `temperature: "0"`, `response_format: "verbose_json"` и расчёт `confidence` в `_legacy_web/app/api/_utils/whisperTranscription.ts` с тестами `whisperPrompts.test.ts`. Потребительский UX «редактирование при низкой уверенности» и отдельный `WHISPER_OPTIMIZED_PRESET` в патче как единый эталон **не подтверждены** полнотой по всему `modules/communicator` — детали относятся к будущей миграции `communicator`, не к инфраструктурному минимуму.

- **Не датировано:** В корне есть `sentry.client.config.ts` (`@sentry/react-native`) и зависимость в `package.json`, но поиск по `app/*.tsx` не показывает импорта этого файла в entry. Документ `error_tracking.md` описывает оба контура; до явного подключения в корневом layout инициализация RN-Sentry считается **подготовленной, а не гарантированно активной** в рантайме.

- **Не датировано (док ↔ продукт):** `docs/tech_stack.md` заявляет, что PWA/manifest не являются целевой платформой, при этом `_legacy_web/app/layout.tsx` продолжает отдавать `manifest`, иконки и `appleWebApp`. Это осознанный остаточный web-shell для API и опциональной установки страницы, а не противоречие в коде — приоритет продукта на стороне Expo.

- **Не датировано:** `.vercelignore` исключает `/supabase` из upload при деплое из корня; операции с миграциями выполняются через Supabase CLI локально/в CI, а не через артефакт Vercel — это снижает размер билда и отделяет жизненный цикл БД от Next bundle.


## 2026-11-17 — Ручная доставка IPA по указанию Сергея

Автоматическая отправка 1.2.8 (37) остановлена по прямому указанию Сергея: очередь EAS отменена, локальный Transporter завершил неудачную попытку, активных загрузок нет. IPA готов в `dist/harmonizer-production.ipa`; Сергей загружает его сам. Шапка всех восьми писем добавлена применённой миграцией `20261117170000`; публичный CDN отдаёт оригинальные байты PNG, тест остаётся prepared без email-enrollment.
