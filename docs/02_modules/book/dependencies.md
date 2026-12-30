---
id: 02_modules/book/dependencies
title: Book Dependencies
version: 2.3
updated: 2026-12-30
depends_on: [02_modules/book/spec]
code_refs:
  [
    modules/book/index.ts,
    modules/book/ui/BookReaderScreen.tsx,
    app/(tabs)/profile.tsx,
    _legacy_web/app/api/account/purchases/book/route.ts,
    _legacy_web/app/api/book/manifest/route.ts,
    _legacy_web/app/api/book/progress/route.ts,
  ]
---

## 1. Зависит от

- **`profile`** — карточка в `app/(tabs)/profile.tsx`.
- **`subscription` / access UI** — `AccountGateDialog` + `bodyKey="gate.body.book"` (ownership **не** через `FeatureKey`).
- **`i18n`** — `book.*`, `gate.body.book`.
- **`ui/theme`** — light/dark ридера.
- **`auth`** — JWT для purchases/book, manifest, progress; `user.id` для local progress keys.
- **`account_web`** — покупка `tier=book` в кабинете и виджетом лендинга (после оплаты контракт вешается на аккаунт с тем же email); `GET /api/account/purchases/book` / shared `bookOwnership.ts`; флаг подтверждённой покупки в `accountFlagsStore` (`bookOwned.<userId>`). Покупка `tier=book_print` в ownership ридера не входит.
- **`infra`** — Vercel env CDN; Supabase `book_reading_progress`; HTTPS на zamkovoi.yoga.
- **EPUB pipeline** — `scripts/book-build-epub.mjs` + `Book/*.docx` / `cover_*.jpg`.

## 2. От него зависят

- **`profile`** — `BookProfileCard`, `resolveBookAccess`, `bookLocaleForAppLocale`.
- **`account_web`** — парный ownership endpoint для ридера.

## 3. Контрактные точки риска

- Store: сервер явно ответил `owned: false` → gate. Сбой проверки не считается отсутствием покупки; без сети открывается уже скачанный EPUB, если на устройстве есть прогресс или флаг покупки. Без `BOOK_CDN_*` и без локального файла manifest падает.
- Dev: Metro fallback `/hz-book/{locale}.epub` из `book/build/{locale}/book.epub` для локалей без CDN.
- Не ломать существующие `/api/account/{ott,session,overview,checkout,webhooks}` — только новые routes.
