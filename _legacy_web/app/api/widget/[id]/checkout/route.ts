import { receiveFreeProduct } from "../../freeWidget";
import { randomUUID } from "crypto";

import { tokenHash, uuidPattern, verifyResumeToken } from "../../../_utils/consultationTokens";
import { consultationLanding } from "../../consultationLanding";
import { resolveIpCountry } from "../../../_utils/ipCountry";
import { normalizeMarketingRecipient } from "../../../_utils/marketingMail";
import { createServiceSupabase, errorResponse } from "../../../_utils/supabase";
import {
  createLavaOneTimeInvoice,
  createLavaSubscriptionInvoice,
  LavaInvoiceError,
  nextPeriodEnd,
} from "../../../account/lava";
import { emailHasActiveBook } from "../../../account/bookOwnership";
import { userIdFromContact } from "../../../account/widgetFulfillment";
import { createYookassaPayment } from "../../../account/yookassa";
import { TIER_ORDER } from "../../../../../modules/access/core/tiers";
import { resolveWidgetLocale } from "../../../../../lib/paymentWidget/config";
import { asWidgetLocale } from "../../../../../lib/paymentWidget/copy";
import {
  loadWidget,
  resolveWidgetOffer,
  thanksReturnUrl,
  unpaidReturnUrl,
  widgetCorsHeaders,
  widgetJson,
  widgetPreflight,
} from "../../widgetServer";
import { returnPageUrl, widgetReturnUrl } from "../../widgetReturn";

export const runtime = "nodejs";
export const maxDuration = 60;

export function OPTIONS() {
  return widgetPreflight();
}

type CheckoutBody = {
  catalogId?: string;
  name?: string;
  email?: string;
  method?: string;
  /** Международный шлюз: paypal | applepay; пусто — карта. */
  via?: string;
  lang?: string;
  pageUrl?: string;
  consultationId?: string;
  consultationToken?: string;
  checkoutAttemptId?: string;
  /** Honeypot: real visitors never fill it. */
  website?: string;
};

const RECENT_WINDOW_MS = 10 * 60 * 1000;
const RECENT_MAX = 5;

/**
 * Landing widget checkout: { name, email, method: ru|int, lang, pageUrl }.
 * Free catalog items instead accept method=free and return { received, successUrl }.
 * Paid checkout creates a pending widget contract (account is created after payment) and
 * returns { paymentUrl }. Errors carry a machine `error` code the widget maps to copy.
 */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const body = (await req.json().catch(() => null)) as CheckoutBody | null;
    if (!body || (body.website != null && typeof body.website !== "string")
      || (body.name != null && typeof body.name !== "string") || typeof body.email !== "string"
      || body.email.length > 320) return widgetJson({ error: "bad_request" }, { status: 400 });
    if ((body.website ?? "").trim()) return widgetJson({ error: "bad_request" }, { status: 400 });

    // Покупатель ждёт ответа на кнопке виджета: пишем, на что уходит время.
    const startedAt = Date.now();
    const steps: string[] = [];
    const mark = (name: string) => steps.push(`${name}=${Date.now() - startedAt}`);
    const done = (provider: string) => console.info("[widget-checkout] timing ms", provider, steps.join(" "));

    const db = createServiceSupabase();
    const widget = await loadWidget(db, id);
    mark("widget");
    if (!widget?.catalog) return widgetJson({ error: "unavailable" }, { status: 404 });
    const catalog = widget.catalog;

    const consultationId = body.consultationId;
    if (widget.config.consultation) {
      if (catalog.product_kind !== "one_time" || typeof consultationId !== "string"
        || typeof body.consultationToken !== "string" || !verifyResumeToken(consultationId, body.consultationToken)
        || (body.checkoutAttemptId != null && !uuidPattern.test(body.checkoutAttemptId))) {
        return widgetJson({ error: "unavailable" }, { status: 409 });
      }
    } else if (consultationId != null || body.consultationToken != null) {
      return widgetJson({ error: "unavailable" }, { status: 409 });
    }

    const recipient = normalizeMarketingRecipient(body.email ?? "");
    if (!recipient.ok) return widgetJson({ error: "invalid_email" }, { status: 400 });
    const email = recipient.email;

    const nameVisible = widget.config.elements.some((e) => e.type === "name" && e.visible);
    const name = (body.name ?? "").trim().replace(/\s+/g, " ").slice(0, 120);
    if (nameVisible && widget.config.requireName && !name) {
      return widgetJson({ error: "invalid_name" }, { status: 400 });
    }

    const locale = resolveWidgetLocale(widget.config, asWidgetLocale(body.lang));
    if (catalog.product_kind === "free") {
      if (!widget.active || !catalog.active || body.method !== "free" || body.catalogId !== catalog.id
        || typeof body.checkoutAttemptId !== "string" || !uuidPattern.test(body.checkoutAttemptId)) {
        return widgetJson({ error: "unavailable" }, { status: 409 });
      }
      if (/[<>]/.test(name)) return widgetJson({ error: "invalid_name" }, { status: 400 });
      return await receiveFreeProduct(db, widget, {
        id: body.checkoutAttemptId, email, name, locale, headers: req.headers,
      });
    }
    const method = body.method === "ru" || body.method === "int" ? body.method : null;
    if (!method) return widgetJson({ error: "unavailable" }, { status: 409 });
    // RUB checkout already knows the gateway and currency; neither external
    // geolocation nor Lava prices are needed to create a YooKassa invoice.
    const country = method === "int" ? (await resolveIpCountry(req.headers)).country || null : null;
    mark("geo");
    const offer = await resolveWidgetOffer(widget, country, { method });
    mark("offer");
    if (!offer[method]) return widgetJson({ error: "unavailable" }, { status: 409 });

    const since = new Date(Date.now() - RECENT_WINDOW_MS).toISOString();
    const { count: recent, error: recentErr } = await db
      .from("payment_contracts")
      .select("contract_id", { count: "exact", head: true })
      .eq("source", "widget")
      .eq("buyer_email", email)
      .gte("created_at", since);
    if (recentErr) throw recentErr;
    if ((recent ?? 0) >= RECENT_MAX) return widgetJson({ error: "too_many" }, { status: 429 });

    mark("recent");
    const existingUserId = await userIdFromContact(db, email);
    mark("contact");
    const isSubscription = catalog.product_kind === "subscription";
    if (
      catalog.tier === "book" &&
      catalog.product_kind === "one_time" &&
      (await emailHasActiveBook(db, email, existingUserId))
    ) {
      return widgetJson({ error: "already_active" }, { status: 409 });
    }
    if (isSubscription && existingUserId) {
      const { data: active, error: activeErr } = await db
        .from("payment_contracts")
        .select("tier")
        .eq("user_id", existingUserId)
        .eq("status", "active")
        .eq("product_kind", "subscription")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (activeErr) throw activeErr;
      const order = TIER_ORDER as Record<string, number>;
      if (active && (order[catalog.tier] ?? 0) <= (order[active.tier as string] ?? 0)) {
        return widgetJson({ error: "already_active" }, { status: 409 });
      }
    }

    const pageUrl = consultationId ? consultationLanding(body.pageUrl) : returnPageUrl(body.pageUrl ?? null);
    let attemptId: string | null = null;
    if (consultationId) {
      if (!pageUrl) return widgetJson({ error: "unavailable" }, { status: 409 });
      const { data: attempt, error } = await db.rpc("submit_consultation_checkout", {
        p_id: consultationId, p_widget: widget.id, p_hash: tokenHash(body.consultationToken!),
        p_email: email, p_name: name || null, p_locale: locale, p_landing: pageUrl,
        p_attempt: body.checkoutAttemptId ?? null, p_method: method === "ru" ? "ru/card"
          : `int/${offer.int!.currency}/${body.via === "paypal" || body.via === "applepay" ? body.via : "card"}`,
      });
      if (error) throw error;
      if (!attempt) return widgetJson({ error: "unavailable" }, { status: 409 });
      if (attempt.state === "ready") return widgetJson({ paymentUrl: attempt.url });
      if (attempt.state === "busy") return widgetJson({ error: "checkout_in_progress" }, { status: 409 });
      attemptId = attempt.id;
    }

    async function paymentResponse(contractId: string, paymentUrl: string) {
      if (attemptId) {
        const { error } = await db.from("consultation_checkouts")
          .update({ contract_id: contractId, payment_url: paymentUrl }).eq("id", attemptId);
        if (error) throw error;
      }
      return widgetJson({ paymentUrl });
    }
    const successUrl = widget.config.successUrl;
    const periodicity = isSubscription ? "MONTHLY" : "ONE_TIME";
    const baseRow = {
      user_id: existingUserId,
      buyer_email: email,
      buyer_name: name || null,
      buyer_locale: locale,
      source: "widget",
      // Страница с виджетом: на неё ведёт кнопка письма об отказе оплаты.
      page_url: returnPageUrl(pageUrl),
      widget_id: widget.id,
      consultation_id: consultationId ?? null,
      catalog_id: catalog.id,
      tier: catalog.tier,
      periodicity,
      product_kind: catalog.product_kind,
      product_ref: catalog.product_ref?.trim() || null,
      status: "pending",
      ...(isSubscription ? { current_period_end: nextPeriodEnd().toISOString() } : {}),
    };

    if (method === "ru") {
      const contractId = randomUUID();
      const { error: insertErr } = await db.from("payment_contracts").insert({
        ...baseRow,
        contract_id: contractId,
        provider: "yookassa",
        currency: "RUB",
        amount: catalog.amount,
      });
      if (insertErr) throw insertErr;
      let confirmationUrl: string;
      try {
        const { payment, confirmationUrl: createdUrl } = await createYookassaPayment({
          contractId,
          userId: existingUserId,
          amount: catalog.amount,
          currency: "RUB",
          description: catalog.description?.trim() || catalog.title,
          tier: catalog.tier,
          kind: isSubscription ? "subscription" : "one_time",
          cardOnly: isSubscription,
          // Один return_url на успех и отказ: статус проверяет /pay/widget-return.
          returnUrl: widgetReturnUrl({ contractId, widgetId: widget.id, pageUrl }),
        });
        confirmationUrl = createdUrl;
        const { error: saveError } = await db
          .from("payment_contracts")
          .update({ provider_payment_id: payment.id, updated_at: new Date().toISOString() })
          .eq("contract_id", contractId);
        mark("yookassa");
        done("yookassa");
        if (saveError) throw saveError;
      } catch (err) {
        await db
          .from("payment_contracts")
          .update({ status: "failed", updated_at: new Date().toISOString() })
          .eq("contract_id", contractId)
          .eq("status", "pending");
        throw err;
      }
      return await paymentResponse(contractId, confirmationUrl);
    }

    const intOffer = offer.int!;
    const invoiceParams = {
      email,
      offerId: intOffer.offerId,
      currency: intOffer.currency,
      locale,
      successUrl: successUrl || thanksReturnUrl(pageUrl, widget.id),
      // Apple Pay Lava принимает только для разовых счетов.
      paymentMethod:
        body.via === "paypal"
          ? ("PAYPAL" as const)
          : body.via === "applepay" && !isSubscription
            ? ("APPLE_PAY" as const)
            : null,
      failureUrl: unpaidReturnUrl(pageUrl, widget.id),
      cancelUrl: unpaidReturnUrl(pageUrl, widget.id),
    };
    const invoice = isSubscription
      ? await createLavaSubscriptionInvoice(invoiceParams)
      : await createLavaOneTimeInvoice(invoiceParams);
    if (!invoice.paymentUrl) throw new Error("Lava invoice created without paymentUrl");
    const { error: insertErr } = await db.from("payment_contracts").insert({
      ...baseRow,
      contract_id: invoice.id,
      provider: "lavatop",
      currency: intOffer.currency,
      amount: invoice.amountTotal?.amount ?? intOffer.amount,
    });
    if (insertErr) throw insertErr;
    mark("lava");
    done("lavatop");
    return await paymentResponse(invoice.id, invoice.paymentUrl);
  } catch (error) {
    if (error instanceof LavaInvoiceError && error.code === "lava_buyer_email_rejected") {
      return widgetJson({ error: "email_rejected" }, { status: 400 });
    }
    console.error("[widget-checkout]", error);
    const res = errorResponse(error);
    const headers = new Headers(res.headers);
    for (const [k, v] of Object.entries(widgetCorsHeaders())) headers.set(k, v);
    return new Response(JSON.stringify({ error: "checkout_failed" }), { status: res.status >= 500 ? 502 : res.status, headers });
  }
}
