import { verifyAnswerToken } from "../../api/_utils/consultationTokens";
import { createServiceSupabase } from "../../api/_utils/supabase";
import { AUDIO_BUCKET, ownAnswerPath } from "../../api/admin/consultations/validation";

export function playbackSeconds(expires: string | null, now = Date.now()) {
  const remaining = Math.floor((Date.parse(expires ?? "") - now) / 1000);
  return Number.isFinite(remaining) && remaining > 0 ? Math.min(300, remaining) : 0;
}

export async function lookupAnswer(token: string) {
  const id = verifyAnswerToken(token);
  if (!id) return null;
  const db = createServiceSupabase();
  const result = await db.from("consultations").select("status,buyer_locale,answer_path,expires_at,revision")
    .eq("id", id).maybeSingle();
  if (result.error) throw new Error("Consultation lookup unavailable");
  const row = result.data;
  if (!row) return null;
  const active = row.status === "answered" && ownAnswerPath(id, row.answer_path) && playbackSeconds(row.expires_at) > 0;
  return { locale: row.buyer_locale as string | null,
    answer: active ? { path: row.answer_path as string, expires: row.expires_at as string, revision: row.revision as number } : null };
}

export async function playbackTicket(token: string, revision: string | null) {
  const row = await lookupAnswer(token);
  if (!row?.answer || String(row.answer.revision) !== revision) return null;
  const ttl = playbackSeconds(row.answer.expires);
  if (!ttl) return null;
  const { data, error } = await createServiceSupabase().storage.from(AUDIO_BUCKET).createSignedUrl(row.answer.path, ttl);
  if (error) throw new Error("Consultation audio unavailable");
  return data.signedUrl;
}
