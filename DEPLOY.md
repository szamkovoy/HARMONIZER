# HARMONIZER Deploy Checklist

## Supabase Edge Functions

Required secrets for deployed functions:

- `SUPABASE_URL` - Supabase project URL.
- `SUPABASE_SERVICE_ROLE_KEY` - service-role key for cron/server-side writes.
- `CRON_SECRET` - shared secret required by scheduled functions. Send it as `Authorization: Bearer <secret>` or `x-cron-secret`.
- `HARMONIZER_APP_URL` (or `VERCEL_APP_URL`) - origin of the deployed `_legacy_web` backend (no `/api` suffix). Used by Edge `precompute-global-recommendations` to call `POST /api/ai/global-content/warm` for LLM + `text_i18n` after structural upsert. Server-to-server value stays `https://harmonizer-ten.vercel.app` (Supabase and payment providers are outside the RU block). Phones, browsers, and email links use `https://harmonizer.zamkovoi.yoga` instead — `*.vercel.app` is blocked in Russia. The `vercel.app` name must keep serving the deployment (alias), not 307-redirect to the custom domain: redirects drop webhook and cron POSTs.
- `GEMINI_API_KEY` - Gemini key for `auto-calibrate` LLM digest. If absent, `auto-calibrate` falls back to heuristic digest.

Functions to deploy:

- `auto-calibrate`
- `precompute-daily-forecasts`
- `precompute-global-recommendations`
- `cleanup-expired-proposals`
- `cleanup-expired-stories`
- `reconcile-expired-memberships`

Recommended schedules (canonical = `pg_cron` via migrations; self-healed by `ensure_harmonizer_cron_jobs`):

- `precompute-daily-forecasts` / `precompute_daily_forecasts_hourly`: `0 * * * *`
- `precompute-global-recommendations` / `precompute_global_recommendations_hourly`: `0 * * * *`
- `cleanup-expired-stories` / `cleanup_expired_stories_hourly`: `15 * * * *`
- `reconcile-expired-memberships` / `reconcile_expired_memberships_hourly`: `20 * * * *`
- watchdog `ensure_harmonizer_crons_watchdog`: `*/15 * * * *` → `select public.ensure_harmonizer_cron_jobs();`
- optional (not in ensure registry yet): `auto-calibrate` `0 3 * * *`, `cleanup-expired-proposals` `0 4 * * 0`

After DB restore / project move: run `select public.ensure_harmonizer_cron_jobs();` and confirm Vault secrets (`precompute_global_cron_secret`, cleanup/reconcile secrets) still match Edge `CRON_SECRET`.

## Russia proxy (REG.RU)

Phones and browsers must not open Vercel anycast addresses. Some of them accept TCP and then stall the TLS handshake, so a page can sit for a minute and a button never becomes clickable. `vercel.com` is a different address and stays fast.

`harmonizer.zamkovoi.yoga` stays the public name. Since 2026-09-25 its DNS is `A 31.31.196.134` and `AAAA 2a00:f940:2:2:1:1:0:147` (REG.RU shared hosting, Moscow, site docroot `/www/harmonizer.zamkovoi.yoga`). Shared hosting cannot `proxy_pass`, so the site runs the PHP reverse proxy in `deploy/reg-ru-harmonizer-proxy.php` (Apache + PHP 8.2). Since 2026-11-17 it connects to eight pinned Vercel addresses (`64.29.17.{1,67,131,195}`, `216.198.79.{1,67,131,195}` — verified by DNS answers that day) with SNI `harmonizer-ten.vercel.app`, a 3-second connect timeout, and a local cache for widget-config GETs (`/api/widget/:id`: fresh ≤60 s served without touching Vercel; when the first pinned IP is dead or Vercel answers 5xx, the last copy serves for up to 24 h — header `X-Hz-Widget-Cache: live|fresh|stale`). The 2026-12-22 proxy code keys the cache by hashed request path (including query) and visitor IP, never by URL alone, bounds the entire config GET upstream attempt across pinned IPs to 7 s, remembers the last working transport (advances the starting IP after transport failure so later addresses are tried on later requests), and caches fully decoded JSON only. No raw IP is stored in the cache body. Checkout POSTs and other paths keep the old timeout/streaming behavior. `PATH_PREFIX = 'auto'`: the same file also works inside a folder named `hz`. A healthy response carries `X-Harmonizer-Proxy: reg.ru`.

### Widget folder `/hz` on zamkovoi.yoga (2026-11-17)

Landing payment widgets no longer depend on the proxy for the script itself. Files on the WP host (folder `/www/zamkovoi.yoga/hz/`):

- `widget.js` — a copy of `_legacy_web/public/widget.js`, served by Apache straight from disk (no PHP, no Vercel). Re-upload this copy whenever `widget.js` changes in the repo.
- `proxy.php` — the same `deploy/reg-ru-harmonizer-proxy.php` (auto-detects the `/hz` prefix).
- `.htaccess` — `deploy/hz/.htaccess`; routes `/hz/api/*` to `proxy.php` and sets `Cache-Control: no-cache, must-revalidate` for `widget.js` (including old query strings), never touches the WordPress site.
- nginx on `zamkovoi.yoga` must not list `js` among static extensions. Otherwise nginx serves `widget.js` itself and the `.htaccess` header never appears. Do not change DNS or SSL for this. After a hosting change, check `Cache-Control: no-cache, must-revalidate` on `https://zamkovoi.yoga/hz/widget.js` and on old `?v=` URLs.

Copy the current embed from the widget editor. Example for a payment-only widget:

```html
<script src="https://zamkovoi.yoga/hz/widget.js" data-id="WIDGET_ID" data-lang="ru" data-api="https://zamkovoi.yoga/hz" async></script>
```

For config GETs the client starts in order with a 1.5 s head start per path, immediately moving on after a failure, and accepts the first valid JSON (8 s full-body deadline per path, at most ~11 s for the three paths). Checkout POSTs remain sequential. The paths are: `data-api` → Supabase Edge Function `hz-proxy` (`<project-ref>.supabase.co/functions/v1/hz-proxy`, `/api/widget/*` and the consultation intake POST/OPTIONS routes) → direct `harmonizer-ten.vercel.app`. When nothing answers it shows a localized "form did not load" plate and keeps retrying every 20 s. Old embeds pointing at `harmonizer.zamkovoi.yoga/widget.js` keep working. Landing embeds use a stable, versionless URL. Legacy `/hz/widget.js?v=…` addresses also serve the current file; no mass replacement is needed. After updating the hosting files, verify the cache header and the script version at both the bare URL and existing query-string URLs. Previously fresh browser-cache entries can survive until their original expiry; a one-time update to the stable embed on a critical landing can avoid this delay. Internal API config and admin preview script versioning are unchanged.


The consultation widget requires the current `widget.js` and an updated `hz-proxy`. The editor-generated consultation embed has the same stable script URL as the payment-only embed and includes `data-flow="consultation"`, which lets the script reject a stale payment-only configuration. If an existing consultation embed lacks that attribute, update it once; later script releases do not require editing the page. Check the landing, signed Storage upload and audio playback from iOS Safari and Android Chrome after updating the web app and hosting copies. The five-minute Supabase job `consultations_due_every_five_minutes` calls Vercel directly with the existing Vault secret. Set `PAYMENT_ALERT_EMAIL` to the payment-notification recipient. Validate checkout return, one notification per confirmed payment and recipient links with test payments before adding the new embed to the live landing.

**Updating the hosting files after a change.** The shared-hosting server cannot fetch `*.vercel.app` directly (RKN) and the panel's "upload by URL" creates broken symlinks. Use the one-shot helper instead: upload `deploy/hz/update-from-vercel.php` into `/www/zamkovoi.yoga/hz/`, open `https://zamkovoi.yoga/hz/update-from-vercel.php` (add `?subdomain=1` to also refresh the subdomain `index.php`, a dated backup is kept), verify the sizes it prints, then delete the helper from the hosting. Everything it fetches is served from `_legacy_web/public/` (`widget.js`, `hz-hosting/proxy.php`, `hz-hosting/htaccess`), so deploy to Vercel first. Deployed state on 2026-11-17: `/hz` holds widget.js 25 552 B, proxy.php 11 662 B, .htaccess 413 B (all byte-identical to the repo); the subdomain runs the new proxy with `index.backup-20261117.php` next to it; widget-config cache verified live→fresh.

**SSL (Let's Encrypt on REG.RU, panel auto-renew).** Re-issued **2026-11-17** via HTTP-01 (support ticket u0397491 / server147). Panel id `harmonizer.zamkovoi.yoga_le`. Valid **through 2027-02-15** (~89 days at issuance); names `harmonizer.zamkovoi.yoga` and `www.harmonizer.zamkovoi.yoga`. Auto-renewal stays enabled while DNS stays on `ns1.hosting.reg.ru` / `ns2.hosting.reg.ru`, A/AAAA match the site IPs in the panel (`31.31.196.134`, `2a00:f940:2:2:1:1:0:147`), all site aliases resolve to this host, and `/.well-known/acme-challenge/` is **not** proxied to Vercel (REG.RU nginx serves it; ordinary traffic still goes through `deploy/reg-ru-harmonizer-proxy.php`). Sanity check ~**late Jan 2027** if the cert was extended again. Ops that can break renewal — `docs/04_workspace/reg_ru_harmonizer_ssl_guard.md` (read before DNS / Vercel domain / origin migrations).

Lava.top webhooks are the exception: they must use `https://harmonizer.zamkovoi.yoga/api/account/webhooks/lava`. Lava sends them from a Russian network, and on 2026-11-06 every delivery to `harmonizer-ten.vercel.app` (`*.131`) timed out before reaching the function.

Do not point YooKassa, SES, Resend, or Supabase cron at this proxy. Those callers stay on `https://harmonizer-ten.vercel.app`. That alias stays attached in the Vercel project and must not 307-redirect. The custom name is not attached there: DNS does not point at Vercel, so the dashboard marks it invalid and emails about it. Removing `harmonizer.zamkovoi.yoga` from the project stops the mail. Do not add it back, and do not point its DNS at the Vercel CNAME.

Since 2026-10-07 the proxy forwards the visitor address as `X-Harmonizer-Client-Ip` (any incoming copy is stripped). `ipCountry.ts` geolocates that address. A request coming from the proxy addresses without that header gets an unknown country, so the payment widgets fall back to the browser time zone and don't show every visitor as RU. Every change to the PHP file needs a manual re-upload to `/www/harmonizer.zamkovoi.yoga` on REG.RU.

`deploy/reg-ru-harmonizer-proxy.conf` is a nginx snippet for a VPS only. It is not installed here.

### Direct-first API origin + Supabase relay (2026-12-16)

`*.supabase.co` sits behind Cloudflare, which some Russian consumer networks throttle (observed 2026-12-16: direct phone requests to auth/REST hang for minutes while Supabase itself answers instantly and the same phone reaches this proxy in seconds; with VPN everything works). The mobile app therefore probes both direct paths at startup (`services/netPath.ts`, 2.5 s probes: `GET /api/health` on Vercel and `GET /auth/v1/health` on Supabase; HTTP status below 500 = alive):

- **Foreign users and VPN users:** direct paths answer → the API goes straight to `EXPO_PUBLIC_API_DIRECT_URL` (Vercel, bypassing the REG.RU proxy entirely — also faster for them), Supabase goes direct. The proxy is not used at all.
- **Russia without VPN:** the direct Supabase path is marked dead (probe, or reactively by a failed direct request) → Supabase SDK traffic is rewritten to `<api-origin>/api/supabase-relay/*` (`_legacy_web/app/api/supabase-relay/[...path]/route.ts`, only `/auth/v1/*` `/rest/v1/*` `/storage/v1/*`, `apikey` required, no-store). Vercel reaches Supabase outside the throttled operator network. The API origin stays on `harmonizer.zamkovoi.yoga` while the direct Vercel probe fails.
- The first token request and profile read wait for the in-flight Supabase probe if its result is unknown. A healthy Supabase path is used as soon as its probe completes. The direct Vercel probe runs independently. Foregrounding starts new probes. The per-request token budget is 8 s direct and 22 s on the relay, including reading the body.
- The relay removes the upstream encoding and length after Node fetch decompresses the response. It reads the token response completely before sending its status (18 s upstream budget), while other responses stream. This server fix takes effect in already-installed clients with relay support once Vercel deploys it, without a PHP upload. The route-selection and retry changes take effect after updating the mobile JS bundle. For device acceptance, use the steps in `docs/04_workspace/open_questions.md`.

Not relayed (phase-2 candidates, see `docs/04_workspace/open_questions.md`): Realtime websockets and storage URLs consumed directly by `<Image>` (story avatars, media) — on throttled networks those may still lag while all JSON/auth traffic works. The server relay needs no new env; it reads `SUPABASE_URL` (already set on Vercel).

Rollback: in the Vercel project add `harmonizer.zamkovoi.yoga` again and wait until it has a certificate, then restore CNAME `harmonizer` → `30e747ace3367cc1.vercel-dns-017.com.` and delete the A/AAAA. Until that certificate exists, do not switch DNS back.

Store builds wait until a phone in Russia opens `https://harmonizer.zamkovoi.yoga/admin/login` in a few seconds without VPN. Some resolvers keep the old CNAME for up to an hour after the switch (TTL was 3600). The origin string in EAS is already `https://harmonizer.zamkovoi.yoga`.

## Vercel production workflow

1. Sergey presses Commit & Push in `/Users/sergey/Desktop/HARMONIZER`. That folder stays on `main`. Before taking over from another chat, run `git status --short --branch` and `git worktree list`. Unsaved files in `.worktrees/consultations` belong to that folder; do not delete them and do not publish them unless he asked to include that work.
2. The live site builds only from GitHub `main`. Project `harmonizer` has Root Directory `_legacy_web`, default Next.js output, and Production branch `main`. `_legacy_web/vercel.json` builds `main` only. A push of another name does not change the site. An older commit that lacks this setting can still build a test copy; do not treat that copy as the site.
3. For a release, commit the intended files on `main` and push `main` without force. The commit includes everything already on `main` plus this work. Apply only the new required Supabase migrations and platform changes for that release. Compare newly required server variables against Production through `vercel env ls production`. Use the deployment's Git SHA and `Ready / Production` status to verify that `https://harmonizer-ten.vercel.app` serves the release. Test the changed behavior on the live address.
4. Use manual `npx vercel --prod --yes` only when he explicitly asks to publish without waiting, from a clean checkout of that pushed `main` revision at the repository root. Never publish from inside `_legacy_web`, from `.worktrees/consultations`, or from a dirty tree. The CLI uploads local files and can publish changes missing from Git.

## Vercel deployment retention

Hobby functions storage is 10 GB. Each production deployment is about 130 MB. `scripts/prune-vercel-deployments.mjs` keeps the 10 newest deployments and never deletes the newest READY production deployment.

```bash
VERCEL_TOKEN=... node scripts/prune-vercel-deployments.mjs
VERCEL_PRUNE_DRY_RUN=1 VERCEL_TOKEN=... node scripts/prune-vercel-deployments.mjs
```

GitHub Action `.github/workflows/prune-vercel-deployments.yml` runs daily. Add repository secret `VERCEL_TOKEN` (Vercel account token that can delete deployments). `VERCEL_ORG_ID` and `VERCEL_PROJECT_ID` are optional; the script defaults to team `szamkovoys-projects` and project `harmonizer`.

## Next.js Backend (`_legacy_web`)

Required Vercel environment variables:

- `NEXT_PUBLIC_SUPABASE_URL` - Supabase project URL for auth validation and server clients.
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` - Supabase anon key for JWT validation.
- `SUPABASE_SERVICE_ROLE_KEY` - service-role key for backend writes and protected reads.
- `CRON_SECRET` - shared secret required by scheduled functions and by `POST /api/ai/global-content/warm`.
- New letter images: `POST /api/admin/email/assets` uses the existing public Supabase Storage bucket `email-assets` through the existing service-role client; no additional secret is required. The response contains a direct public Storage URL, preserved by send preparation. Files are uploaded unchanged (3 MB; JPEG/PNG/WebP/GIF; cache-control one year). Historical Vercel Blob `/email-cdn` and `/api/email/asset` URLs remain supported; existing `BLOB_READ_WRITE_TOKEN` configuration is not removed by this change.
- `DISABLE_EMAIL_OPEN_TRACKING=false` - new letters include the open-tracking image. Click redirects stay either way. Set to `true` to omit the pixel again, then deploy once. The switch in code is `emailOpenTrackingDisabled()` in `_legacy_web/app/api/_utils/emailFirstPartyTracking.ts`.
- `GEMINI_API_KEY` - Gemini key for calibration extraction, orchestrator, responder, and recommendation text.
- `AI_MODEL_STANDARD` - concrete Gemini model for `standard` prompt/scenario tier.
- `AI_MODEL_PREMIUM` - concrete Gemini model for `premium` prompt/scenario tier.
- `AI_MODEL_FALLBACK` - shared retry model for 503/429/timeout-style overloads (`gemini.ts`).
- `MAX_DIALOG_LENGTH=9` - hard stop for daily dialog v3 before forced final recommendation.
- `GEMINI_TIMEOUT_MS=90000` - Gemini request timeout for production.
- `GROQ_API_KEY` - Groq Whisper key for `/api/communicator/v2/transcribe` (primary STT).
- `OPENAI_API_KEY` - OpenAI Whisper (`whisper-1`) fallback when Groq returns 429/5xx or circuit is open.
- `SENTRY_DSN=https://fa0cbb049716d242310a11464f1684e2@o4511304250884096.ingest.de.sentry.io/4511304290533456` - Sentry project DSN for backend error monitoring.
- `PAYMENT_ALERT_EMAIL` - inbox for a failed charge, a failed renewal, and an invoice that could not be created. Missing value skips the letter and does not fail the webhook.

Optional environment variables:

- `SENTRY_TRACES_SAMPLE_RATE` - Sentry traces sample rate, defaults to `0.05`.
- `ALLOW_LEGACY_GEMINI_MODELS=true` - rewrites legacy `gemini-1.5-*` ids to `2.5` during migration.
- `WEBAUTHN_ANDROID_ORIGINS` - JSON map of Android package → `android:apk-key-hash:…` for Restore Credentials origin verification (e.g. `{"com.zamkovoi.harmonizer":"android:apk-key-hash:…"}`). Without it, any `android:apk-key-hash:` origin is accepted (sufficient for internal testing).

## Mobile Client

**Правило работы с агентом (17.11.2026):** сборку и загрузку выполняет Сергей. Агент предлагает готовые команды и запускает сборку только по отдельному прямому поручению. Изменение кода/версии и подготовка теста сами по себе не разрешают сборку.


### Three lanes (side-by-side on one phone)

`APP_VARIANT` (via `eas.json` → `env`) changes **display name** and **bundle / package id** so installs do not overwrite each other:

| Lane | Home-screen name | iOS bundle id | Android package | How you run | Env source |
| --- | --- | --- | --- | --- | --- |
| **Dev (QR)** | Harmonizer **Expo** | `…harmonizer.dev` | `…harmonizer.dev` | `eas build --profile development` once, then daily `npx expo start --dev-client` | `.env.local` |
| **Testers** | Harmonizer **Test** | `…harmonizer.preview` | `…harmonizer.preview` | `eas build --profile preview --local` → APK | EAS **`preview`** |
| **Store / TestFlight** | Harmonizer | `…harmonizer.app` | `com.zamkovoi.harmonizer` | `eas build --profile production --local` | EAS **`production`** |

**Important:** Apple TestFlight always uses the **production** bundle id. Installing TestFlight will offer to replace the store/TestFlight app — that is normal. It must **not** replace «Harmonizer Expo» / «Harmonizer Test» once those use `.dev` / `.preview` ids (rebuild those profiles after this change).

### App version (marketing + build)

Three different numbers — do not mix them up:

| What | Where | Who bumps it |
| --- | --- | --- |
| **Marketing** `MAJOR.MINOR.PATCH` | `expo.version` in `app.json` (+ mirrored in `package.json`) | **Manual** when shipping a meaningful release (e.g. 1.2.5 → 1.2.6). Current: **1.3.2**. |
| **Android `versionCode`** | `expo.android.versionCode` | **EAS autoIncrement** on every `production` / `preview` build |
| **iOS `buildNumber`** | `expo.ios.buildNumber` | **EAS autoIncrement** on every `production` / `preview` build |

EAS: `cli.appVersionSource: "local"`; `autoIncrement: true` on **production** and **preview**.  
Rule of the increment: **AAB/IPA gets `(value in app.json) + 1`**, then EAS writes that new value back into `app.json`.

Play / App Store do **not** invent the next build number. They only reject a code that was already uploaded (including draft / library artifacts — not only what testers currently see).

#### Routine store build (no agent reminder needed)

```bash
npm run build:android:prod   # autoIncrement android.versionCode
npm run build:ios:prod       # autoIncrement ios.buildNumber
```

After a **successful** local prod build:

1. **Commit `app.json`** if `versionCode` / `buildNumber` changed (script `scripts/after-store-build.mjs` prints the values).
2. Upload that artifact **once** (`npm run submit:android` / `submit:ios` or Console).
3. Do **not** re-upload the same AAB/IPA. Do **not** hand-edit `versionCode` / `buildNumber` before the next prod build.

You do **not** need to tell the agent to “increment the Google/Apple build” for a normal release — Android and iOS both auto-increment via the same EAS setting.

#### Only bump marketing version by hand

When changing `1.2.x` → next marketing version, bump **`expo.version`** (and root `package.json` version).  
**Leave** `android.versionCode` and `ios.buildNumber` alone — the next `build:*:prod` will autoIncrement them.

#### Recovery only (Play/App Store «already used»)

If Console rejects a code that is already in its artifact library:

1. Open Play **App bundle explorer** (or App Store build list) and note the **highest used** integer.
2. Set `app.json` to that **highest used** value (not “desired next”).
3. Next `build:*:prod` produces **highest + 1**.
4. Commit `app.json`, upload **once**.

Agents must follow `.cursor/rules/store-build-version.mdc` — no routine hand-bumps of store build integers while `autoIncrement` is on.

`.env.local` is **never** uploaded to EAS (cloud or local credential fetch still uses EAS env for `EXPO_PUBLIC_*` on profile). If a variable is only in `.env.local`, store builds will miss it (classic symptom: «Supabase is not configured»).

### Default: local EAS builds (not expo.dev cloud)

Free plan ≈ **30 cloud builds/month**; queues are often hours. On this Mac **always prefer `--local`**. Do **not** start cloud builds unless explicitly asked. Agent rule: `.cursor/rules/eas-local-builds.mdc`.

Before every store build:

```bash
npm run check:eas-env -- production
```

Required EAS **production** (and usually **preview**) client vars:

- `EXPO_PUBLIC_SUPABASE_URL`
- `EXPO_PUBLIC_SUPABASE_ANON_KEY`
- `EXPO_PUBLIC_COMMUNICATOR_API_URL` — public API origin, no `/api` suffix. Production value is `https://harmonizer.zamkovoi.yoga` (not `*.vercel.app`, which is blocked in Russia). Baked in at build time: a new store binary is required after changing it. Used as the **relay** origin when the direct Vercel path is unreachable (see “Direct-first API origin + Supabase relay” in the Russia proxy section).
- `EXPO_PUBLIC_API_DIRECT_URL` — direct Vercel origin the app probes and uses for the API when reachable (foreign + VPN users bypass the REG.RU proxy entirely). Default if unset: `https://harmonizer-ten.vercel.app`.
- `EXPO_PUBLIC_GOOGLE_MAPS_API_KEY` — Android maps
- `GOOGLE_SERVICES_JSON` — EAS file secret for FCM (+ Firebase App Check on Android)
- `GOOGLE_SERVICES_PLIST` — EAS file secret for iOS Firebase App Check (`GoogleService-Info.plist`)
- `EXPO_PUBLIC_APP_ENV` — e.g. `production`

Also useful: `EXPO_PUBLIC_SENTRY_DSN`, `EXPO_PUBLIC_SENTRY_TRACES_SAMPLE_RATE`.

### OTP abuse protection (App Check + rate limits)

Server (always on after deploy):

- Migration `otp_rate_limits` — ledgers/permits
- Edge `send-auth-email` — `otp_consume_send_permit` (rate limits always; permit when `OTP_REQUIRE_APP_CHECK=true`)
- Vercel `POST /api/auth/otp-gate` — App Check verify + issue permit

Vercel env:

- `FIREBASE_PROJECT_ID=harmonizer-777`
- `FIREBASE_SERVICE_ACCOUNT_JSON` — service account JSON (Firebase Admin / App Check verify)
- `OTP_APP_CHECK_DEBUG_SECRET` — shared secret for Expo/Test debug attestation
- `OTP_REQUIRE_APP_CHECK` — currently **`false`** (2026-07-30): store clients failed App Check before Play Integrity token was ready. Rate limits still apply. Set `true` only after store builds reliably send `appCheckToken` (see client retry in `modules/auth/appCheck.ts`)

Supabase edge secret: same `OTP_REQUIRE_APP_CHECK`.

### Store-review login (App Store / Google Play Notes)

Server-only secrets (never `EXPO_PUBLIC_*`):

| Variable | Where | Purpose |
| --- | --- | --- |
| `STORE_REVIEW_EMAIL` | Vercel **and** Supabase edge `send-auth-email` | Allowlist email; edge skips mailbox after gate |
| `STORE_REVIEW_OTP` | Vercel only (`POST /api/auth/otp-verify`) | Fixed 6-digit code for Review Notes |

Flow: same UI → otp-gate → `signInWithOtp` → edge skip send → client `otp-verify` mints session + ensures Master / `store_review_account` / natal. Revoke = change secrets or ban auth user (no app rebuild).

Review Notes template: Email / Name (Alex) / OTP (value of `STORE_REVIEW_OTP`). Letter will not arrive — expected.

EAS / `.env.local` for Expo/Test:

- `EXPO_PUBLIC_OTP_APP_CHECK_DEBUG_SECRET` = same value as `OTP_APP_CHECK_DEBUG_SECRET`

Firebase Console checklist:

1. App Check → register Android (`com.zamkovoi.harmonizer`) Play Integrity + iOS App Attest
2. Register debug tokens for Expo/Test devices (or use debug secret above)
3. iOS Firebase client file (required for App Check in the IPA):
   - Firebase Console → iOS app `com.zamkovoi.harmonizer.app` → download `GoogleService-Info.plist`
   - Copy to repo root (gitignored; included in EAS archive via `.easignore`)
   - Upload file-env: `eas env:create --name GOOGLE_SERVICES_PLIST --type file --value ./GoogleService-Info.plist --environment production` (also preview/development as needed)
   - Without it, `app.config.ts` skips Firebase config plugins and `react-native.config.js` disables iOS autolink so `pod install` does not pull AppCheckCore; App Check on device stays off
   - If you *do* have the plist and CocoaPods still fails on `AppCheckCore`, run: `node scripts/refresh-cocoapods-appcheck-cdn.mjs` (stale CDN etag can hide 11.3.x; iOS local build scripts + Podfile preamble plugin do this automatically)

Turnstile / invisible captcha: **not** used (RN WebView UX risk).

Legacy Google Sign-In client ids may still sit in **development** EAS env; OTP-only auth does not require them in production.

### Rebuild after env changes

Changing EAS env does **not** patch an already-uploaded AAB/IPA. Rebuild + resubmit.

### Local builds + submit (fixed paths, no copy-paste)

Artifacts always land in gitignored `dist/` (same filename every time). After build, submit needs **no** path typing.

```bash
source ~/.zshrc   # JAVA_HOME / ANDROID_HOME

# Android production → dist/harmonizer-production.aab → Play
npm run build:android:prod
npm run submit:android

# iOS production → dist/harmonizer-production.ipa → TestFlight
npm run build:ios:prod
npm run submit:ios

# Development clients (install on device; no store submit)
npm run build:android:dev    # → dist/harmonizer-development.apk
npm run build:ios:dev:local  # → dist/harmonizer-development.ipa
```

Prereqs: Android SDK + JDK 17 in `~/.zshrc`; Xcode + CocoaPods + Fastlane for iOS.  
`EXPO_NO_CAPABILITY_SYNC=1` is baked into the iOS npm scripts.  
iOS Archive on Xcode 26.4: keep precompiled RN (do **not** set `buildReactNativeFromSource`). `plugins/with-ios-xcode26-archive.js` turns off user-script sandboxing; `patches/react-native+0.81.5.patch` hardens the `[RNDeps]` tarball swap. Compiling RN from source hits a `fmt` 11.0.2 consteval error on Apple Clang 21.  
`npm run build:ios:prod` prefetches RN/Hermes Maven tarballs into `~/.cache/harmonizer/react-native-artifacts/` (HTTP/1.1 + mirrors) so `pod install` uses `file://` and does not stall on `repo1.maven.org` (`curl: 56`). Re-prefetch: `npm run prefetch:rn-ios`.  
`ascAppId` is in `eas.json` → `submit.production.ios`.  
Do **not** rely on `eas submit --latest` after `--local` (cloud-oriented); use the fixed `--output` paths above.

## Production SQL Migrations

Apply these migrations in timestamp order:

1. `supabase/migrations/20260423080000_init.sql`
2. `supabase/migrations/20260423080500_fix_get_user_stories.sql`
3. `supabase/migrations/20260429051600_calibration_dialogue_orchestrator.sql`
4. `supabase/migrations/20260429180000_rls_tighten_natal_forecasts_proposals.sql`
5. `supabase/migrations/20260429183000_fix_auto_calibration_proposals_missing_expires_at.sql`

After migrations, run the idempotent seed:

```bash
supabase db execute --file supabase/seed.sql
```

## Pre-Launch Verification

- `npm test` passes.
- Supabase Edge Functions are deployed with the secrets above.
- `precompute-global-recommendations` can be triggered manually with `curl -X POST "$SUPABASE_URL/functions/v1/precompute-global-recommendations" -H "Authorization: Bearer $CRON_SECRET" -H "Content-Type: application/json" -d '{}'` and returns `ok: true`.
- `user_event_log` receives `llm_prompt_size` events from `communicator/v2/dialog`, `calibration/extract`, `greeting`, and `auto-calibrate`.
- A manual calibration returns `ultraMode.enabledUntil` and writes `preferences.ultraModeUntil` in `user_settings`.

