/**
 * Выбор сетевого пути: напрямую или через РФ-доступный relay.
 *
 * Почему это нужно: `*.supabase.co` стоит за Cloudflare, который отдельные
 * российские операторы душат (TSPU, декабрь 2026: прямые запросы телефона
 * зависают на минуты, при этом тот же телефон доходит до нашего API через
 * REG.RU-прокси за секунды; с VPN всё работает). А `*.vercel.app` из РФ
 * недоступен вовсе — поэтому API-origin приложения уже давно РФ-прокси.
 *
 * Модель:
 * - «Прямой» API-origin (Vercel) и «прямой» Supabase пробятся короткими
 *   запросами (2.5 с). Ответ любого статуса = путь жив; сетевой сбой = мёртв.
 * - Зарубежные пользователи и VPN: прямые пути живы → работает всё напрямую,
 *   прокси не используется вовсе.
 * - РФ без VPN: прямой путь мёртв → API идёт через REG.RU-прокси
 *   (`EXPO_PUBLIC_COMMUNICATOR_API_URL`), а Supabase-запросы SDK переписываются
 *   на `<api-origin>/api/supabase-relay/*` (Vercel обращается к Supabase
 *   вне сети мобильного оператора).
 * - Пока пути неизвестны, обычные запросы сохраняют прежний маршрут.
 *   Запрос токена и первое чтение профиля дожидаются только пробы Supabase.
 * - Прямой Supabase дополнительно помечается мёртвым реактивно — по факту
 *   сетевого сбоя прямого запроса (замедление не 100%, проба может выиграть
 *   лотерею соединений, а рабочий запрос — проиграть). Возврат из фона —
 *   перепроба (пользователь включил/выключил VPN).
 *
 * Не релеится: Realtime (wss) и storage-URL, отданные в <Image> напрямую
 * (см. netPath.open_questions / infra spec).
 */

const DIRECT_API_ORIGIN_RAW =
  process.env.EXPO_PUBLIC_API_DIRECT_URL?.trim() || "https://harmonizer-ten.vercel.app";
const RELAY_API_ORIGIN_RAW = (
  process.env.EXPO_PUBLIC_COMMUNICATOR_API_URL ??
  process.env.EXPO_PUBLIC_BACKEND_API_URL ??
  ""
).trim();
const SUPABASE_ORIGIN_RAW = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim() || "";

const DIRECT_API_ORIGIN = DIRECT_API_ORIGIN_RAW.replace(/\/+$/, "");
const RELAY_API_ORIGIN = RELAY_API_ORIGIN_RAW.replace(/\/+$/, "");
const SUPABASE_ORIGIN = SUPABASE_ORIGIN_RAW.replace(/\/+$/, "");

const PROBE_TIMEOUT_MS = 2_500;
const HEALTHY_TTL_MS = 5 * 60_000;
const UNHEALTHY_RECHECK_MS = 30_000;
const RECHECK_TICK_MS = 15_000;

type PathHealth = "unknown" | "healthy" | "unhealthy";

type PathState = {
  health: PathHealth;
  checkedAtMs: number;
};

let apiDirect: PathState = { health: "unknown", checkedAtMs: 0 };
let sbDirect: PathState = { health: "unknown", checkedAtMs: 0 };

let probeInFlight: Promise<void> | null = null;
let supabaseProbeInFlight: Promise<void> | null = null;
let recheckTimer: ReturnType<typeof setTimeout> | null = null;

function isStale(state: PathState): boolean {
  if (state.health === "unknown") return true;
  const ttl = state.health === "healthy" ? HEALTHY_TTL_MS : UNHEALTHY_RECHECK_MS;
  return Date.now() - state.checkedAtMs > ttl;
}

async function probeUrl(url: string): Promise<boolean> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const request = fetch(url, { method: "GET", signal: controller.signal });
    const timeout = new Promise<null>((resolve) => {
      timer = setTimeout(() => {
        resolve(null);
        controller.abort();
      }, PROBE_TIMEOUT_MS);
    });
    const res = await Promise.race([request, timeout]);
    return res !== null && res.status > 0 && res.status < 500;
  } catch {
    return false;
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

function probeOnce(): Promise<void> {
  const jobs: Promise<void>[] = [];
  if (isStale(apiDirect)) {
    const checkedState = apiDirect;
    jobs.push(
      probeUrl(`${DIRECT_API_ORIGIN}/api/health`).then((ok) => {
        if (apiDirect === checkedState) {
          apiDirect = { health: ok ? "healthy" : "unhealthy", checkedAtMs: Date.now() };
        }
      }),
    );
  }
  if (isStale(sbDirect) && SUPABASE_ORIGIN) {
    const checkedState = sbDirect;
    const probe = probeUrl(`${SUPABASE_ORIGIN}/auth/v1/health`)
      .then((ok) => {
        // A real request can settle while the health check is still running.
        if (sbDirect === checkedState) {
          sbDirect = { health: ok ? "healthy" : "unhealthy", checkedAtMs: Date.now() };
        }
      })
      .finally(() => {
        if (supabaseProbeInFlight === probe) supabaseProbeInFlight = null;
      });
    supabaseProbeInFlight = probe;
    jobs.push(probe);
  }
  return Promise.all(jobs).then(() => undefined);
}

/** Запускает пробу устаревших путей (безопасно звать часто). */
export function ensureNetPathProbed(): void {
  if (!probeInFlight) {
    if (!isStale(apiDirect) && (!SUPABASE_ORIGIN || !isStale(sbDirect))) {
      scheduleRecheck();
      return;
    }
    const probe = probeOnce().finally(() => {
      if (probeInFlight === probe) probeInFlight = null;
    });
    probeInFlight = probe;
  }
  scheduleRecheck();
}

/** На холодном старте ждём только пробу Supabase, не дожидаясь прямого Vercel. */
export function waitForSupabasePath(): Promise<void> | null {
  ensureNetPathProbed();
  return sbDirect.health === "unknown" ? supabaseProbeInFlight : null;
}

function scheduleRecheck(): void {
  if (recheckTimer != null) return;
  recheckTimer = setTimeout(() => {
    recheckTimer = null;
    ensureNetPathProbed();
  }, RECHECK_TICK_MS);
  // vitest/node: не держим процесс открытым; RN-таймеры игнорируют unref.
  (recheckTimer as unknown as { unref?: () => void }).unref?.();
}

/**
 * Прямой API-origin, если он подтверждён пробой. `null` = использовать
 * РФ-прокси (`EXPO_PUBLIC_COMMUNICATOR_API_URL`) — как до этого изменения.
 */
export function getDirectApiOrigin(): string | null {
  ensureNetPathProbed();
  return apiDirect.health === "healthy" ? DIRECT_API_ORIGIN : null;
}

/** Origin, через который доступен наш API (прямой Vercel, иначе REG.RU-прокси). */
export function getApiOrigin(): string {
  return getDirectApiOrigin() ?? RELAY_API_ORIGIN;
}

/** База для переписанных Supabase-запросов: `<api-origin>/api/supabase-relay`. */
export function getSupabaseRelayBaseUrl(): string | null {
  if (!SUPABASE_ORIGIN) return null;
  const origin = getApiOrigin();
  if (!origin) return null;
  return `${origin}/api/supabase-relay`;
}

/** True — Supabase-запросы должны идти через реле (прямой путь мёртв). */
export function shouldRelaySupabase(): boolean {
  ensureNetPathProbed();
  return Boolean(SUPABASE_ORIGIN) && sbDirect.health === "unhealthy";
}

/** Переписывает URL Supabase на реле, если прямой путь мёртв. Иначе — как есть. */
export function rewriteSupabaseUrl(url: string): string {
  if (!shouldRelaySupabase()) return url;
  if (!url.startsWith(`${SUPABASE_ORIGIN}/`)) return url;
  const relayBase = getSupabaseRelayBaseUrl();
  if (!relayBase) return url;
  return relayBase + url.slice(SUPABASE_ORIGIN.length);
}

/** Реактивно: сетевой сбой ПРЯМОГО Supabase-запроса → считаем путь мёртвым. */
export function markSupabaseFetchFailed(): void {
  sbDirect = { health: "unhealthy", checkedAtMs: Date.now() };
  scheduleRecheck();
}

/** Реактивно: прямой Supabase-запрос прошёл → путь жив (реле не нужен). */
export function markSupabaseFetchSucceeded(): void {
  sbDirect = { health: "healthy", checkedAtMs: Date.now() };
}

/**
 * Возврат приложения из фона (AppState active): пользователь мог включить или
 * выключить VPN — сбрасываем состояние и перепробиваем немедленно.
 */
export function onAppForeground(): void {
  resetPathState();
  ensureNetPathProbed();
}

function resetPathState(): void {
  apiDirect = { health: "unknown", checkedAtMs: 0 };
  sbDirect = { health: "unknown", checkedAtMs: 0 };
  probeInFlight = null;
  supabaseProbeInFlight = null;
}

/** Только для тестов: сброс внутреннего состояния. */
export function __resetNetPathForTests(): void {
  resetPathState();
}
