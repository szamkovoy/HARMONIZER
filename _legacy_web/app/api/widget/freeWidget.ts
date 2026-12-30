import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { clientIpFromHeaders, isPublicIp, PROXY_CLIENT_IP_HEADER } from "../_utils/ipCountry";
import { generateUnsubscribeToken } from "../_utils/emailUnsubscribe";
import { applyEmailPlaceholders, wrapMarketingEmailHtml } from "../_utils/emailTemplate";
import { htmlToPlaintext, sendMarketingEmail } from "../_utils/marketingMail";
import { purchaseLetterLocale, ownI18nText } from "../_utils/webinarNoticeCopy";
import { plainLetterToHtml } from "../account/widgetFulfillment";
import { widgetJson, type LoadedWidget } from "./widgetServer";

/** No payment, session, purchase entitlements or course enrollment. */
export async function receiveFreeProduct(db: SupabaseClient, widget: LoadedWidget, input: {
  id: string; email: string; name: string; locale: string; headers: Headers;
}) {
  const { id, email, name, locale, headers } = input;
  const proxyIp = headers.get(PROXY_CLIENT_IP_HEADER)?.trim();
  const ip = proxyIp && isPublicIp(proxyIp) ? proxyIp : clientIpFromHeaders(headers);
  const success = () => widgetJson({ received: true, successUrl: widget.config.successUrl });
  const failure = () => widgetJson({ error: "unavailable" }, { status: 409 });
  const { data: claim, error } = await db.rpc("reserve_free_widget", {
    p_id: id, p_widget: widget.id, p_catalog: widget.catalog!.id, p_email: email,
    p_ip_key: ip ? createHash("sha256").update(ip).digest("hex") : null,
  });
  if (error) throw error;
  if (claim.result === "done") return success();
  if (claim.result === "pending") return widgetJson({ pending: true }, { status: 202 });
  if (claim.result === "too_many") return widgetJson({ error: "too_many" }, { status: 429 });
  if (claim.result !== "reserved") return failure();

  try {
    if (!claim.userId) {
      // Only a later OTP sign-in proves ownership. Do not issue a session or change an existing profile.
      const { data, error: createError } = await db.auth.admin.createUser({
        email, email_confirm: false, user_metadata: { ...(name ? { full_name: name } : {}), locale },
      });
      if (createError && createError.code !== "email_exists") throw createError;
      if (data.user?.id) {
        const { error: trialError } = await db.from("users").update({ trial_expires_at: null })
          .eq("id", data.user.id).is("last_seen_at", null).is("onboarded_at", null);
        if (trialError) throw trialError;
      }
    }
    const { data: action, error: applyError } = await db.rpc("apply_free_widget", {
      p_id: id, p_email: email, p_locale: locale, p_token: generateUnsubscribeToken(),
    });
    if (applyError) throw applyError;
    if (action.mode === "letter") {
      const lang = purchaseLetterLocale(locale, action.subjects, action.bodies);
      if (!lang) throw new Error("Missing free letter");
      const subject = applyEmailPlaceholders(ownI18nText(action.subjects, lang), { name });
      const bodyHtml = applyEmailPlaceholders(plainLetterToHtml(ownI18nText(action.bodies, lang)), { name });
      const result = await sendMarketingEmail({
        to: email, subject, html: wrapMarketingEmailHtml({ bodyHtml, lang, footer: null }),
        text: htmlToPlaintext(bodyHtml), locale: lang, singleAttempt: true,
        idempotencyKey: "free-widget-" + id, tags: [{ name: "kind", value: "widget_free" }],
      });
      if (!result.ok) throw new Error("Free letter delivery failed");
      const { error: markError } = await db.from("free_widget_requests").update({ status: "done" })
        .eq("id", id).eq("status", "sending");
      if (markError) console.error("[widget-free] delivery status", id, markError.code);
    }
    return success();
  } catch (err) {
    console.error("[widget-free] failed", id, (err as { code?: string })?.code);
    await db.from("free_widget_requests").update({ status: "failed" }).eq("id", id).neq("status", "done");
    return failure();
  }
}
