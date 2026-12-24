---
id: 02_modules/courses/dependencies
title: Courses Dependencies
version: 1.3
updated: 2026-12-24
depends_on: [02_modules/courses/spec]
code_refs: [modules/courses/CoursesProvider.tsx, modules/courses/CourseContent.tsx, _legacy_web/app/api/_utils/courseMailRunner.ts]
---

## 1. Зависит от

- `account_web`: существующие `openAccountCabinet` и feature flag для CTA пустого списка курсов. Успешная оплата `tier=course` вызывает `prepare_course_purchase` и `startPreparedCourse`; возврат — `revoke_course_purchase`.

- `webinars`: существующие webinar_passes/регистрации, apply_webinar_passes и sendPassWebinarInvites; источник пропуска — обычное прохождение курса.

- `profile`: auth/JWT, `users` и `email_contacts` для адреса, имени, локали и зоны; provider сбрасывает данные при смене пользователя.
- `marketing_email`: транспорт Resend, оболочка/подстановка письма, редактор `email_automation_steps`, история отправок, отдельный завершающий email_step без course_lesson. Связанные email-enrollment исключены из generic runner. Content-тест проходит учебные/финальный шаги подряд через тот же claim/finish, lease и ключи, с остановкой и продолжением cron.
- `practices`: общий `PhoneVimeoPlayer`, Vimeo helpers и существующие practice ID бонусов; каталог и тарифный гейт асан не меняются.
- `remote-play`: `useRemotePlay` и существующие экраны `/connect-tv`, `/tv-remote` для видео урока.
- `i18n`: `useAppLocale`, восемь локалей интерфейса в `modules/courses/strings.ts`; учебный пилот RU.
- `infra`: Supabase/Postgres, RLS, cron/pg_net, Vercel и существующий cron secret, Expo Router, общие UI-токены.
- `admin_panel`: `requireAdmin` для подготовки/старта/очистки теста и существующий редактор писем; отдельное сохранение названия урока PATCH {title} без записи блоков.

## 2. От него зависят

- `webinars`: проверка активности/пользователя course-enrollment при применении пропусков; отзыв через жизненный цикл курса.

- `profile`: карточка «Мои курсы», история и истёкший доступ.
- `daily_forecast`: независимый учебный блок на «Дне», без изменения DayPlan payload/кэша.
- `subscription`: tab layout допускает курс на free, сохраняя гейт платного планировщика и других функций.
- `marketing_email`: `runEmailAutomations` вызывает отдельный course runner; тип `course` в редакторе.
- `admin_panel`: список автоцепочек читает gap_days уроков и срок показа последнего материала для read-only course_delay_days; тестовый API курса, запрет менять тип course-цепочки на generic и пояснение независимого календаря.
- `account_web`: оплата `tier=course` готовит и запускает обычное прохождение; возврат отзывает прохождение этой оплаты. Страница урока `cabinet/lesson.html` читает `/api/courses/browser`.

## 3. Риски

Привязка к email-шагам должна оставаться стабильной при авторской правке; delay_hours шага не задаёт календарь курса. Смена пользователя не должна показывать предыдущий снимок. Одно завершающее письмо без урока поддержано. Произвольные вводные/промежуточные письма накопительных продуктов и несколько выдач в день требуют решения до импорта; парсер не должен молча терять неподдержанное письмо. Ежедневные интенсивы с двумя письмами поддержаны отдельной веткой intensive.

Ежедневный kind=intensive расширяет те же связи: marketing_email получает mail_schedule из двух шагов; i18n — title_i18n/blocks_i18n; profile — текущий день без архива; practices/remote-play — прежний ru/en selector. Новые межмодульные рёбра не добавлены.

`account_web` → `courses`: новая standalone-страница cabinet/lesson.html читает только `/api/courses/browser`, использует общие доступ/notice, safe Markdown и Vimeo helper. OTT/кабинетная сессия для неё не нужны. Course runner и импортёр используют общий `courseLessonEmail` для RU-кнопки и персональной ссылки конкретного прохождения; intensives/completion не затронуты.
