/**
 * Клиент Lava.top для серверных роутов кабинета.
 *
 * Контракт API (проверен по официальным SDK lava-top-sdk):
 *   - POST /api/v3/invoice  { email, offerId, currency, periodicity, buyerLanguage?,
 *       successful_return_url?, failure_return_url?, cancel_return_url?, paymentProvider? }
 *       -> { id, status, amountTotal, paymentUrl }. Основной способ создать счёт.
 *       paymentProvider (UNLIMINT | PAYPAL) только для EUR/USD; для RUB поле не шлём.
 *       Apple Pay — только разовый счёт (ONE_TIME) не в RUB: v3 получает
 *       paymentProvider UNLIMINT и paymentMethod APPLE_PAY. Откат на v2 идёт обычной картой, без способа.
 *       Цена берётся из карточки оффера, amount от клиента не передаём.
 *   - POST /api/v2/invoice  то же тело, но провайдер в paymentMethod.
 *       Запасной вызов, если v3 ответил не-2xx и это не отказ по email.
 *   - GET  /api/v2/products?feedVisibility=ALL -> { items: [...], nextPage?: string }
 *       items: [{ id, title, description, offers: [{ id, name, prices: [{ currency, amount, periodicity }] }] }]
 *       — источник правды для цен и offerId. feedVisibility=ALL обязателен: по
 *       умолчанию возвращаются только продукты, видимые в общей ленте, а наши
 *       разовые товары (вебинар/книга) опубликованы как «Доступ только по ссылке»
 *       и без этого параметра не попадают в ответ. Страница отдаёт не больше 20
 *       продуктов; следующие страницы приходят в nextPage.
 *   - DELETE /api/v1/subscriptions?contractId=...&email=... — отмена подписки
 *       (contractId = id первого инвойса, он же parentContractId рекуррентных).
 *
 * Вебхуки Lava (настроены в ЛК автора, тип «Результат платежа» + «Регулярный
 * платёж») приходят с заголовком X-Api-Key = LAVATOP_WEBHOOK_SECRET и телом
 * { eventType, product{id,title}, contractId, parentContractId?, buyer{email},
 *   amount, currency, status, timestamp, errorMessage? }.
 *
 * Мультиязычность: Lava не поддерживает несколько языков у одного продукта
 * (title/description/name автор задаёт на одном языке). Поэтому для каждого
 * языка — отдельный продукт Lava, а маппинг (tier, locale) -> offerId живёт
 * в таблице payment_offers. Fallback локали — 'en'. См. docs/02_modules/
 * account_web/lava_integration.md.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { PaidProductTier } from "../../../modules/access/core/tiers";
import { createServiceSupabase } from "../_utils/supabase";

const LAVA_API_BASE = "https://gate.lava.top";

export type LavaCurrency = "RUB" | "USD" | "EUR";

export const LAVA_CURRENCIES: readonly LavaCurrency[] = ["RUB", "USD", "EUR"];

/** Периодичность платежа в Lava. */
export type LavaPeriodicity = "MONTHLY" | "ONE_TIME";

/** Товары, продаваемые через Lava: подписочные тарифы + разовые (вебинар/книга). */
export type LavaProductTier = SellableTier | "webinar" | "book";

/** Локаль fallback, если в payment_offers нет строки для локали пользователя. */
export const LAVA_FALLBACK_LOCALE = "en";

/** Языки, которые принимает платёжная страница Lava (buyerLanguage). */
const LAVA_BUYER_LANGUAGES = new Set(["EN", "RU", "ES"]);

function requiredEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing required env: ${name}`);
  return value;
}

/** Тарифы, продаваемые через Lava; practitioner скрыт и не продаётся. */
export type SellableTier = Exclude<PaidProductTier, "practitioner">;

export function isLavaCurrency(value: string): value is LavaCurrency {
  return (LAVA_CURRENCIES as readonly string[]).includes(value);
}

export function lavaBuyerLanguage(locale: string): string {
  const upper = locale.trim().slice(0, 2).toUpperCase();
  return LAVA_BUYER_LANGUAGES.has(upper) ? upper : "EN";
}

type LavaInvoiceResponse = {
  id: string;
  status: string;
  paymentUrl?: string | null;
  amountTotal?: { amount?: number; currency?: string };
};

/**
 * Разрешить offerId для тарифа под локалью пользователя с fallback на 'en'.
 * Бросает ошибку, если нет ни строки для локали, ни fallback — то есть тариф
 * не сконфигурирован в payment_offers.
 */
export async function resolveLavaOfferId(
  db: SupabaseClient,
  tier: SellableTier,
  locale: string,
): Promise<string> {
  return resolveLavaOfferIdByName(db, tier, locale);
}

/**
 * То же, но принимает любой товар (oracle/master/webinar/book). Используется
 * для разовых покупок, где tier — имя продукта в payment_offers, а не тариф.
 */
export async function resolveLavaOfferIdByName(
  db: SupabaseClient,
  tier: LavaProductTier | string,
  locale: string,
): Promise<string> {
  const norm = locale.trim().slice(0, 2).toLowerCase();
  const localized = await findPaymentOffer(db, tier, norm);
  if (localized) return localized;
  // Единый каталог: оффер Lava, привязанный к продукту в админке.
  const { data: catalog, error: catalogError } = await db
    .from("payment_catalog")
    .select("lava_offer_id")
    .eq("tier", tier)
    .eq("active", true)
    .not("lava_offer_id", "is", null)
    .limit(1)
    .maybeSingle();
  if (catalogError) throw catalogError;
  if (catalog?.lava_offer_id) return catalog.lava_offer_id as string;
  if (norm !== LAVA_FALLBACK_LOCALE) {
    const fallback = await findPaymentOffer(db, tier, LAVA_FALLBACK_LOCALE);
    if (fallback) return fallback;
  }
  throw new Error(`No Lava offer configured for tier "${tier}" (locale ${norm}, fallback ${LAVA_FALLBACK_LOCALE})`);
}

async function findPaymentOffer(db: SupabaseClient, tier: string, locale: string): Promise<string | null> {
  const { data, error } = await db
    .from("payment_offers")
    .select("offer_id")
    .eq("tier", tier)
    .eq("locale", locale)
    .eq("active", true)
    .maybeSingle();
  if (error) throw error;
  return (data?.offer_id as string | undefined) ?? null;
}

export type LavaOffer = {
  id: string;
  name: string;
  prices: { currency: string; amount: number; periodicity: string }[];
};

export type LavaProduct = {
  id: string;
  title: string;
  description?: string;
  offers: LavaOffer[];
};

type LavaProductsResponse = { items?: LavaProduct[]; nextPage?: string | null };

const LAVA_CATALOG_ID = "current";
/** Cron refreshes every 10 minutes; two extra minutes cover a late tick. */
export const LAVA_CATALOG_CURRENT_MS = 12 * 60 * 1000;

export class LavaCatalogUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LavaCatalogUnavailableError";
  }
}

export function isLavaCatalogCurrent(fetchedAt: string | null | undefined, now = Date.now()): boolean {
  if (!fetchedAt) return false;
  const at = Date.parse(fetchedAt);
  return Number.isFinite(at) && now - at <= LAVA_CATALOG_CURRENT_MS;
}

function catalogDb(db?: SupabaseClient): SupabaseClient {
  return db ?? createServiceSupabase({ fetchTimeoutMs: 5_000 });
}

/** Current shared catalog. Page loads never call Lava and never treat a stale row as current. */
async function readCurrentLavaProducts(db?: SupabaseClient): Promise<LavaProduct[]> {
  const { data, error } = await catalogDb(db)
    .from("lava_product_catalog")
    .select("products, fetched_at")
    .eq("id", LAVA_CATALOG_ID)
    .maybeSingle();
  if (error) throw error;
  if (!data || !isLavaCatalogCurrent(data.fetched_at as string | null)) {
    throw new LavaCatalogUnavailableError("Lava catalog is not current");
  }
  return Array.isArray(data.products) ? (data.products as LavaProduct[]) : [];
}

/** Все продукты автора из общего серверного кэша. `fresh` больше не ходит в Lava. */
export async function listLavaProducts(_options: { fresh?: boolean } = {}): Promise<LavaProduct[]> {
  return readCurrentLavaProducts();
}

/** Оффер Lava по id вместе с продуктом, null если его нет у автора. */
export async function findLavaOffer(
  offerId: string,
  _options: { timeoutMs?: number } = {},
): Promise<{ product: LavaProduct; offer: LavaOffer } | null> {
  const products = await readCurrentLavaProducts();
  for (const product of products) {
    const offer = product.offers.find((o) => o.id === offerId);
    if (offer) return { product, offer };
  }
  return null;
}

/** Цена оффера в валюте; null если такой цены в Lava нет. */
export function lavaOfferPrice(
  offer: LavaOffer,
  currency: LavaCurrency,
  periodicity: LavaPeriodicity,
): number | null {
  const price = offer.prices.find((p) => p.currency === currency && p.periodicity === periodicity);
  return price ? price.amount : null;
}

const LAVA_PRODUCTS_PATH = "/api/v2/products";
const LAVA_PRODUCTS_MAX_PAGES = 20;

/** Lava returns at most 20 products per page even when limit=100. Follow nextPage. */
function lavaProductsPageUrl(nextPage: string | null | undefined): string | null {
  if (!nextPage) return null;
  const url = new URL(nextPage, LAVA_API_BASE);
  if (url.origin !== LAVA_API_BASE || url.pathname !== LAVA_PRODUCTS_PATH) {
    throw new Error("Lava products nextPage is not a catalog URL");
  }
  return url.toString();
}

async function fetchLavaProductsFromApi(timeoutMs = 8000): Promise<LavaProduct[]> {
  const products: LavaProduct[] = [];
  const seen = new Set<string>();
  const deadline = Date.now() + 24_000;
  let url: string | null = `${LAVA_API_BASE}${LAVA_PRODUCTS_PATH}?feedVisibility=ALL&limit=100`;
  for (let page = 0; url && page < LAVA_PRODUCTS_MAX_PAGES; page += 1) {
    if (seen.has(url)) throw new Error("Lava products pagination loop");
    seen.add(url);
    const remaining = deadline - Date.now();
    if (remaining <= 0) throw new Error("Lava products timeout");
    const res = await fetch(url, {
      signal: AbortSignal.timeout(Math.min(timeoutMs, remaining)),
      headers: { "X-Api-Key": requiredEnv("LAVATOP_API_KEY"), Accept: "application/json" },
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`Lava products HTTP ${res.status}: ${text.slice(0, 300)}`);
    const data = JSON.parse(text) as LavaProductsResponse;
    products.push(...(data.items ?? []));
    url = lavaProductsPageUrl(data.nextPage);
  }
  if (url) throw new Error("Lava products pagination exceeded");
  return products;
}

export type LavaCatalogRefreshResult = {
  ok: boolean;
  count?: number;
  fetchedAt?: string;
  error?: string;
  keptPrevious: boolean;
};

/** Background refresh. A failed Lava call keeps the last successful products and fetched_at. */
export async function refreshLavaCatalog(db: SupabaseClient): Promise<LavaCatalogRefreshResult> {
  const attemptedAt = new Date().toISOString();
  try {
    const products = await fetchLavaProductsFromApi();
    const { error } = await db.from("lava_product_catalog").upsert({
      id: LAVA_CATALOG_ID,
      products,
      fetched_at: attemptedAt,
      last_attempt_at: attemptedAt,
      last_error: null,
      updated_at: attemptedAt,
    });
    if (error) throw error;
    return { ok: true, count: products.length, fetchedAt: attemptedAt, keptPrevious: false };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const existing = await db
      .from("lava_product_catalog")
      .select("id, fetched_at")
      .eq("id", LAVA_CATALOG_ID)
      .maybeSingle();
    if (existing.error) throw existing.error;
    if (existing.data) {
      const { error } = await db
        .from("lava_product_catalog")
        .update({ last_attempt_at: attemptedAt, last_error: message, updated_at: attemptedAt })
        .eq("id", LAVA_CATALOG_ID);
      if (error) throw error;
    } else {
      const { error } = await db.from("lava_product_catalog").insert({
        id: LAVA_CATALOG_ID,
        products: [],
        fetched_at: null,
        last_attempt_at: attemptedAt,
        last_error: message,
        updated_at: attemptedAt,
      });
      if (error) throw error;
    }
    return {
      ok: false,
      error: message,
      keptPrevious: Boolean(existing.data?.fetched_at),
    };
  }
}

/**
 * Цена товара в запрошенной валюте по offerId из payment_offers.
 * periodicity: MONTHLY — для подписочных тарифов, ONE_TIME — для вебинара/книги.
 * Возвращает null, если оффер не найден или цена для валюты не задана.
 */
export async function resolveLavaPrice(
  db: SupabaseClient,
  tier: LavaProductTier | string,
  locale: string,
  currency: LavaCurrency,
  periodicity: LavaPeriodicity = "MONTHLY",
): Promise<{ amount: number; currency: LavaCurrency } | null> {
  const offerId = await resolveLavaOfferIdByName(db, tier, locale);
  const products = await readCurrentLavaProducts(db);
  for (const product of products) {
    const offer = product.offers.find((o) => o.id === offerId);
    if (!offer) continue;
    const price = offer.prices.find(
      (p) => p.currency === currency && p.periodicity === periodicity,
    );
    if (price) return { amount: price.amount, currency };
  }
  return null;
}

/** UNLIMINT — карта (по умолчанию для EUR/USD), PAYPAL — без 3‑D Secure карты. RUB: только карта. */
/**
 * UNLIMINT (карта) и PAYPAL — провайдеры. APPLE_PAY — способ оплаты у провайдера UNLIMINT
 * (только разовые счета EUR/USD, только /api/v3/invoice).
 */
export type LavaPaymentMethod = "UNLIMINT" | "PAYPAL" | "APPLE_PAY";

type LavaInvoiceParams = {
  email: string;
  offerId: string;
  currency: LavaCurrency;
  locale: string;
  /** Куда Lava вернёт покупателя после успешной оплаты; без него — страница Lava. */
  successUrl?: string | null;
  failureUrl?: string | null;
  cancelUrl?: string | null;
  paymentMethod?: LavaPaymentMethod | null;
};

export async function createLavaSubscriptionInvoice(params: LavaInvoiceParams): Promise<LavaInvoiceResponse> {
  return createLavaInvoice({ ...params, periodicity: "MONTHLY" });
}

/**
 * Разовый инвойс Lava (ONE_TIME): вебинар, книга. Не порождает рекуррентных
 * списаний; вебхук payment.success обрабатывается как разовая покупка.
 */
export async function createLavaOneTimeInvoice(params: LavaInvoiceParams): Promise<LavaInvoiceResponse> {
  return createLavaInvoice({ ...params, periodicity: "ONE_TIME" });
}

/** Normalize buyer email the way Lava expects (trim + lowercase). */
export function normalizeLavaBuyerEmail(email: string): string {
  return email.trim().toLowerCase();
}

function isLavaEmailRejection(lavaBody: string): boolean {
  return /incorrect email/i.test(lavaBody);
}

export class LavaInvoiceError extends Error {
  readonly status: number;
  readonly lavaBody: string;
  readonly code: "lava_buyer_email_rejected" | "lava_invoice_failed";

  constructor(status: number, lavaBody: string) {
    const isEmail = isLavaEmailRejection(lavaBody);
    const code = isEmail ? "lava_buyer_email_rejected" : "lava_invoice_failed";
    super(
      isEmail
        ? "lava_buyer_email_rejected"
        : `Lava invoice HTTP ${status}: ${lavaBody.slice(0, 300)}`,
    );
    this.name = "LavaInvoiceError";
    this.status = status;
    this.lavaBody = lavaBody;
    this.code = code;
  }
}

async function createLavaInvoice(
  params: LavaInvoiceParams & { periodicity: LavaPeriodicity },
): Promise<LavaInvoiceResponse> {
  const email = normalizeLavaBuyerEmail(params.email);
  if (!email || !email.includes("@")) {
    throw new LavaInvoiceError(400, JSON.stringify({ error: "Incorrect email to purchase" }));
  }
  const common = {
    email,
    offerId: params.offerId,
    currency: params.currency,
    periodicity: params.periodicity,
    buyerLanguage: lavaBuyerLanguage(params.locale),
    ...(params.successUrl ? { successful_return_url: params.successUrl } : {}),
    ...(params.failureUrl ? { failure_return_url: params.failureUrl } : {}),
    ...(params.cancelUrl ? { cancel_return_url: params.cancelUrl } : {}),
  };
  // Провайдер (UNLIMINT карта, PAYPAL) задаётся только для EUR/USD.
  const chosen = params.paymentMethod && params.currency !== "RUB" ? params.paymentMethod : null;
  const applePay = chosen === "APPLE_PAY" && params.periodicity === "ONE_TIME";
  const provider = chosen === "APPLE_PAY" ? null : chosen;
  const v3Method = applePay
    ? { paymentProvider: "UNLIMINT", paymentMethod: "APPLE_PAY" }
    : provider
      ? { paymentProvider: provider }
      : {};
  const post = (path: string, body: Record<string, unknown>) =>
    fetch(`${LAVA_API_BASE}${path}`, {
      signal: AbortSignal.timeout(8000),
      method: "POST",
      headers: {
        "X-Api-Key": requiredEnv("LAVATOP_API_KEY"),
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(body),
    });

  // v3 — актуальный метод Lava: провайдер в поле paymentProvider.
  let res = await post("/api/v3/invoice", { ...common, ...v3Method });
  let text = await res.text();
  if (!res.ok && !isLavaEmailRejection(text)) {
    // v2 помечен устаревшим, но ещё работает: счёт не должен сорваться из-за новой версии.
    console.warn("[lava] v3 invoice failed, falling back to v2", res.status, text.slice(0, 300));
    res = await post("/api/v2/invoice", { ...common, ...(provider ? { paymentMethod: provider } : {}) });
    text = await res.text();
  }
  if (!res.ok) {
    throw new LavaInvoiceError(res.status, text);
  }
  const data = JSON.parse(text) as LavaInvoiceResponse;
  if (!data.id) throw new Error("Lava invoice: response has no id");
  return data;
}

export type LavaInvoiceDetails = {
  id: string;
  status?: string | null;
  datetime?: string | null;
  receipt?: { amount?: number; currency?: string } | null;
};

/** Source of truth when the payment.success webhook never arrives. */
export async function getLavaInvoice(invoiceId: string): Promise<LavaInvoiceDetails | null> {
  const res = await fetch(`${LAVA_API_BASE}/api/v1/invoices/${encodeURIComponent(invoiceId)}`, {
    signal: AbortSignal.timeout(8000),
    headers: {
      "X-Api-Key": requiredEnv("LAVATOP_API_KEY"),
      Accept: "application/json",
    },
  });
  if (res.status === 404) return null;
  const text = await res.text();
  if (!res.ok) throw new Error(`Lava invoice HTTP ${res.status}: ${text.slice(0, 300)}`);
  const data = JSON.parse(text) as LavaInvoiceDetails;
  if (!data.id) throw new Error("Lava invoice: response has no id");
  return data;
}

export type LavaRecurrentPayment = {
  id: string;
  datetime?: string | null;
  status?: string | null;
  amount?: number | null;
  currency?: string | null;
  fee?: number | null;
};

/** GET /api/v1/subscriptions/{id}: статус подписки и история фактических списаний. */
export type LavaSubscriptionDetails = {
  id: string;
  /** Статус первого инвойса (COMPLETED / FAILED / …). */
  status?: string | null;
  /** Статус подписки: ACTIVE | FAILED | … (значение после отмены пользователем не задокументировано). */
  subscriptionStatus?: string | null;
  datetime?: string | null;
  cancelledAt?: string | null;
  terminatedAt?: string | null;
  buyer?: { email?: string | null } | null;
  receipt?: { amount?: number; currency?: string } | null;
  /** Фактические рекуррентные списания, новые первыми (подтверждено на live-API 2026-11-17). */
  recurrentPayments?: LavaRecurrentPayment[] | null;
};

/**
 * Статус подписки Lava по id первого инвойса (наш contract_id, он же
 * parentContractId вебхуков): subscriptionStatus (ACTIVE/FAILED) и список
 * фактических списаний recurrentPayments с datetime/status/amount/currency.
 * Источник сверки продлений, чей вебхук не дошёл (ответ поддержки Lava
 * 2026-11-17). 404 → null.
 */
export async function getLavaSubscription(contractId: string): Promise<LavaSubscriptionDetails | null> {
  const res = await fetch(
    `${LAVA_API_BASE}/api/v1/subscriptions/${encodeURIComponent(contractId)}`,
    {
      signal: AbortSignal.timeout(8000),
      headers: {
        "X-Api-Key": requiredEnv("LAVATOP_API_KEY"),
        Accept: "application/json",
      },
    },
  );
  if (res.status === 404) return null;
  const text = await res.text();
  if (!res.ok) throw new Error(`Lava subscription HTTP ${res.status}: ${text.slice(0, 300)}`);
  const data = JSON.parse(text) as LavaSubscriptionDetails;
  if (!data.id) throw new Error("Lava subscription: response has no id");
  return data;
}

export async function cancelLavaSubscription(params: { contractId: string; email: string }): Promise<void> {
  const url = new URL(`${LAVA_API_BASE}/api/v1/subscriptions`);
  url.searchParams.set("contractId", params.contractId);
  url.searchParams.set("email", params.email);
  const res = await fetch(url, {
    signal: AbortSignal.timeout(8000),
    method: "DELETE",
    headers: {
      "X-Api-Key": requiredEnv("LAVATOP_API_KEY"),
      Accept: "application/json",
    },
  });
  // 404 = подписка уже отменена/не найдена на стороне Lava — для нашего
  // сценария это не ошибка (например, пользователь отменил из ЛК Lava).
  if (!res.ok && res.status !== 404) {
    const text = await res.text().catch(() => "");
    throw new Error(`Lava cancel HTTP ${res.status}: ${text.slice(0, 300)}`);
  }
}

/** 30-дневный период MONTHLY-подписки Lava. */
export function nextPeriodEnd(from: Date = new Date()): Date {
  return new Date(from.getTime() + 30 * 24 * 60 * 60 * 1000);
}
