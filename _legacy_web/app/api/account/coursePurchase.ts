/**
 * После оплаты курса: обычное прохождение и письма автоцепочки.
 * Одиночное письмо каталога для таких продуктов не уходит.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { startPreparedCourse } from "../_utils/courseService";
import { enrollContactManual } from "../_utils/emailAutomationRunner";
import { runCourseEmails } from "../_utils/courseMailRunner";

export type CatalogAfterPay = {
  after_pay_mode: string | null;
  automation_id: string | null;
  product_ref: string | null;
  tier: string | null;
};

export function catalogSendsLetter(catalog: { after_pay_mode?: string | null } | null): boolean {
  return (catalog?.after_pay_mode ?? "letter") !== "automation";
}

export async function loadCatalogAfterPay(
  db: SupabaseClient,
  params: { catalogId: string | null; tier: string; productRef: string | null },
): Promise<CatalogAfterPay | null> {
  let query = db
    .from("payment_catalog")
    .select("after_pay_mode,automation_id,product_ref,tier");
  if (params.catalogId) {
    query = query.eq("id", params.catalogId);
  } else {
    query = query
      .eq("provider", "yookassa")
      .eq("tier", params.tier)
      .eq("currency", "RUB")
      .eq("product_ref", params.productRef?.trim() || "");
  }
  const { data, error } = await query.maybeSingle();
  if (error) throw error;
  return (data as CatalogAfterPay | null) ?? null;
}

async function courseSlugForAutomation(
  db: SupabaseClient,
  automationId: string,
): Promise<string | null> {
  const { data, error } = await db
    .from("courses")
    .select("slug")
    .eq("automation_id", automationId)
    .maybeSingle();
  if (error) throw error;
  return (data?.slug as string | undefined) ?? null;
}

async function buyerTimezone(db: SupabaseClient, userId: string): Promise<string> {
  const { data } = await db.from("users").select("tz").eq("id", userId).maybeSingle();
  const tz = typeof data?.tz === "string" ? data.tz.trim() : "";
  return tz || "Europe/Moscow";
}

/** Старт курса или generic-цепочки. Идемпотентно по контракту. */
export async function fulfillCatalogAutomation(
  db: SupabaseClient,
  params: {
    contractId: string;
    userId: string | null;
    buyerEmail: string | null;
    catalog: CatalogAfterPay;
    sendMail: boolean;
  },
): Promise<Record<string, unknown>> {
  const result: Record<string, unknown> = {};
  if (params.catalog.after_pay_mode !== "automation" || !params.catalog.automation_id) {
    return result;
  }
  if (!params.userId) throw new Error("course purchase: buyer user missing");

  const { data: automation, error: autoErr } = await db
    .from("email_automations")
    .select("id, trigger_type")
    .eq("id", params.catalog.automation_id)
    .maybeSingle();
  if (autoErr) throw autoErr;
  if (!automation) throw new Error("course purchase: automation missing");

  const slug =
    (params.catalog.tier === "course" && params.catalog.product_ref?.trim()) ||
    (automation.trigger_type === "course"
      ? await courseSlugForAutomation(db, automation.id)
      : null);

  if (slug) {
    const email = (params.buyerEmail ?? "").trim().toLowerCase();
    const tz = await buyerTimezone(db, params.userId);
    const { data: enrollmentId, error } = await db.rpc("prepare_course_purchase", {
      p_user_id: params.userId,
      p_slug: slug,
      p_timezone: tz,
      p_email: email,
      p_source_key: `pay:${params.contractId}`,
    });
    if (error) throw error;
    const { data: enrollment, error: readErr } = await db
      .from("course_enrollments")
      .select("id,status")
      .eq("id", enrollmentId)
      .single();
    if (readErr) throw readErr;
    if (enrollment.status === "prepared") {
      await startPreparedCourse(db, enrollment.id);
    }
    result.courseEnrollment = enrollment.id;
    if (params.sendMail) {
      try {
        result.courseMail = await runCourseEmails(db);
      } catch (mailErr) {
        console.error("[course-purchase] first mail failed", params.contractId, mailErr);
      }
    }
    return result;
  }

  if (!params.sendMail) return result;
  const email = (params.buyerEmail ?? "").trim().toLowerCase();
  const { data: contact, error: contactErr } = await db
    .from("email_contacts")
    .select("id")
    .eq("email_normalized", email)
    .maybeSingle();
  if (contactErr) throw contactErr;
  if (!contact?.id) throw new Error("course purchase: mailing contact missing");
  const enrolled = await enrollContactManual(db, automation.id, contact.id);
  result.automation = enrolled;
  return result;
}

export async function revokeCoursePurchase(
  db: SupabaseClient,
  contractId: string,
): Promise<void> {
  const { error } = await db.rpc("revoke_course_purchase", {
    p_source_key: `pay:${contractId}`,
  });
  if (error) throw error;
}
