import type { SupabaseClient } from "@supabase/supabase-js";
import { createServiceSupabase, json, requireAdmin } from "../../_utils/supabase";
import { answerToken } from "../../_utils/consultationTokens";
import { AUDIO_BUCKET, ownAnswerPath, UUID } from "./validation";

export function fail(status: number, message: string): never {
  throw json({ error: message }, { status });
}

export async function adminConsultation(req: Request, action: (db: SupabaseClient) => Promise<Response>) {
  try {
    await requireAdmin(req);
    return await action(createServiceSupabase());
  } catch (error) {
    return error instanceof Response ? error : json({ error: "Не удалось выполнить запрос" }, { status: 503 });
  }
}

export const summaryFields = "id,created_at,status,buyer_name,buyer_email,buyer_locale,paid_at,answered_at,expires_at,revision";
export async function detail(db: SupabaseClient, id: string) {
  if (!UUID.test(id)) fail(404, "Консультация не найдена");
  const { data: row, error } = await db.from("consultations")
    .select("id,created_at,status,buyer_name,buyer_email,buyer_locale,paid_at,answered_at,expires_at,revision,question_text,question_path,question_ready,answer_path,paid_contract_id")
    .eq("id", id).maybeSingle();
  if (error) throw error;
  if (!row) fail(404, "Консультация не найдена");
  return row;
}

export const QUESTION_PLAYBACK_TTL_S = 30 * 60;

export function ownQuestionPath(id: string, path: unknown): path is string {
  return typeof path === "string" && path.startsWith(id + "/") &&
    /^question\.(webm|m4a|ogg|aac|mp3)$/.test(path.slice(id.length + 1));
}

export async function adminDetail(db: SupabaseClient, id: string) {
  const { question_ready, question_path, answer_path, paid_contract_id, ...row } = await detail(db, id);
  const storage = db.storage.from(AUDIO_BUCKET);
  async function signed(path: string | null, ttl = 600) {
    if (!path || row.status === "expired" || ttl < 1) return null;
    const { data, error } = await storage.createSignedUrl(path, ttl);
    if (error) throw error;
    return data.signedUrl;
  }
  const questionFile = question_ready && ownQuestionPath(id, question_path);
  const questionTtl = row.expires_at
    ? Math.min(QUESTION_PLAYBACK_TTL_S, Math.floor((Date.parse(row.expires_at) - Date.now()) / 1000))
    : QUESTION_PLAYBACK_TTL_S;
  const [questionUrl, answerUrl] = await Promise.all([
    signed(questionFile ? question_path : null, questionTtl),
    signed(ownAnswerPath(id, answer_path) ? answer_path : null),
  ]);
  return { ...row, question_text: row.status === "expired" ? null : row.question_text,
    questionUrl, answerUrl, canPublish: Boolean(paid_contract_id) && ["paid", "answered"].includes(row.status),
    publicPath: row.status === "answered" && Date.parse(row.expires_at) > Date.now() && answerUrl
      ? "/consultations/answer/" + answerToken(id) : null };
}
