import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { asWidgetLocale } from "../../../lib/paymentWidget/copy";
import { normalizeWidgetConfig } from "../../../lib/paymentWidget/config";
import { getMarketingFrom, getMarketingTransportProfile, sendMarketingEmail } from "../_utils/marketingMail";
import { paymentAlertRecipient } from "./paymentAlerts";
import { consultationLetter, widgetOwnerLetter, type WidgetReceipt } from "./consultationLetters";

type Job = {
  id: string; lease: string; kind: "owner" | "reminder" | "answer"; event_key: string;
  consultation_id: string | null; details: { landing?: string; revision?: number } & Partial<WidgetReceipt>;
  sending_since: string | null; transport: string | null; attempts: number;
};

async function prepare(db: SupabaseClient, job: Job) {
  if (job.kind === "owner") {
    const to = paymentAlertRecipient();
    if (!to) throw new Error("Missing PAYMENT_ALERT_EMAIL");
    return { to, ...widgetOwnerLetter(job.details as WidgetReceipt, job.event_key.slice("owner/".length), job.consultation_id) };
  }
  const { data: c, error } = await db.from("consultations")
    .select("id,status,revision,question_ready,buyer_email,buyer_name,buyer_locale,expires_at,widget_id")
    .eq("id", job.consultation_id!).single();
  if (error) throw error;
  if (!c.buyer_email || !(Date.parse(c.expires_at) > Date.now())) return null;
  const locale = asWidgetLocale(c.buyer_locale) ?? "ru";
  if (job.kind === "answer") {
    if (c.status !== "answered" || c.revision !== job.details.revision) return null;
    return { to: c.buyer_email, ...consultationLetter("answer", c.id, locale, { name: c.buyer_name }) };
  }
  if (c.status !== "pending" || !c.question_ready || !c.widget_id) return null;
  const widget = await db.from("payment_widgets").select("config,active").eq("id", c.widget_id).maybeSingle();
  if (widget.error) throw widget.error;
  const config = normalizeWidgetConfig(widget.data?.config);
  if (!widget.data?.active || !config.consultation) return null;
  return { to: c.buyer_email, ...consultationLetter("reminder", c.id, locale, {
    ...config.texts[locale], name: c.buyer_name, landing: job.details.landing,
  }) };
}

async function updateClaim(db: SupabaseClient, job: Job, patch: Record<string, unknown>) {
  const { data, error } = await db.from("widget_mail_jobs").update(patch)
    .eq("id", job.id).eq("lease", job.lease).eq("state", "queued").select("id").maybeSingle();
  if (error) throw error;
  return Boolean(data);
}

export function canReplayMail(since: string | null, sameEnvelope: boolean, provider: string, now: number) {
  return !since || (sameEnvelope && provider === "resend" && now - Date.parse(since) < 23 * 3600_000);
}

async function deliver(db: SupabaseClient, job: Job) {
  const mail = await prepare(db, job);
  if (!mail) {
    await updateClaim(db, job, { state: "cancelled", details: {}, lease: null });
    return;
  }
  const profile = getMarketingTransportProfile();
  const fingerprint = createHash("sha256").update(JSON.stringify([profile.id, getMarketingFrom(mail.locale), mail])).digest("hex");
  if (!canReplayMail(job.sending_since, fingerprint === job.transport, profile.provider, Date.now())) {
    await updateClaim(db, job, { state: "review", lease: null });
    console.error("[widget-mail] ambiguous delivery requires review", job.id);
    return;
  }
  // An answer replacement or payment can cancel the lease during preparation.
  const started = job.sending_since || new Date().toISOString();
  if (!await updateClaim(db, job, { sending_since: started, transport: fingerprint })) return;
  const sent = await sendMarketingEmail({ ...mail, idempotencyKey: "widget-mail/" + job.id, singleAttempt: true });
  if (sent.ok) {
    await updateClaim(db, job, { state: "sent", provider_id: sent.resendId, details: {}, lease: null });
    return;
  }
  // Once a dispatch has an unknown outcome, retain its original key and deadline.
  if (!job.sending_since && !sent.uncertain) {
    await updateClaim(db, job, { sending_since: null, transport: null });
  }
  throw new Error("Mail provider did not acknowledge delivery");
}

export async function runWidgetMail(db: SupabaseClient) {
  const until = Date.now() + 60_000;
  let processed = 0;
  while (processed < 50 && Date.now() < until) {
    const { data, error } = await db.rpc("claim_widget_mail");
    if (error) throw error;
    const job = data?.[0] as Job | undefined;
    if (!job) break;
    try {
      await deliver(db, job);
    } catch {
      const waitMinutes = Math.min(60, 2 ** Math.min(6, job.attempts));
      await updateClaim(db, job, { lease: null, due_at: new Date(Date.now() + waitMinutes * 60_000).toISOString() });
      console.error("[widget-mail] retry scheduled", job.id);
    }
    processed++;
  }
  return processed;
}

export async function cleanConsultationContent(db: SupabaseClient) {
  const { data: expired, error } = await db.rpc("expire_consultation_content", { p_limit: 100 });
  if (error) throw error;
  const now = new Date().toISOString();
  const due = await db.from("consultation_file_deletions").select("path")
    .lte("due_at", now).order("due_at").limit(100);
  if (due.error) throw due.error;
  const paths = (due.data ?? []).map(row => row.path as string);
  if (paths.length) {
    // All paths here have been detached, or their publication reservation has expired.
    const removed = await db.storage.from("consultation-audio").remove(paths);
    if (removed.error) throw removed.error;
    const ack = await db.from("consultation_file_deletions").delete().in("path", paths).lte("due_at", now);
    if (ack.error) throw ack.error;
  }
  return { expired, removed: paths.length };
}
