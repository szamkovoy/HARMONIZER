import { cleanConsultationContent, runWidgetMail } from "../../account/consultationJobs";
import { cronSecretDenied } from "../../_utils/emailCronIdle";
import { createServiceSupabase, json } from "../../_utils/supabase";

export const runtime = "nodejs";
export const maxDuration = 120;

export async function POST(req: Request) {
  const denied = cronSecretDenied(req);
  if (denied) return denied;
  const db = createServiceSupabase({ fetchTimeoutMs: 20_000 });
  const [mail, cleanup] = await Promise.allSettled([runWidgetMail(db), cleanConsultationContent(db)]);
  const ok = mail.status === "fulfilled" && cleanup.status === "fulfilled";
  if (!ok) console.error("[consultations-cron]", { mail: mail.status, cleanup: cleanup.status });
  return json({
    ok,
    mail: mail.status === "fulfilled" ? mail.value : null,
    cleanup: cleanup.status === "fulfilled" ? cleanup.value : null,
  }, { status: ok ? 200 : 503 });
}
