import { json } from "../../../../_utils/supabase";
import { prepareRecording } from "../../prepareRecording";
import { adminConsultation, detail, fail, ownQuestionPath, QUESTION_PLAYBACK_TTL_S } from "../../service";
import { AUDIO_BUCKET, uploadSpec } from "../../validation";

export const maxDuration = 60;

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return adminConsultation(req, async db => {
    const { id } = await ctx.params;
    const row = await detail(db, id);
    if (row.status === "expired" || !row.question_ready || !ownQuestionPath(id, row.question_path)) {
      fail(404, "Запись вопроса недоступна");
    }

    const storage = db.storage.from(AUDIO_BUCKET);
    const info = await storage.info(row.question_path);
    if (info.error || !info.data) fail(404, "Запись вопроса недоступна");
    const spec = uploadSpec(info.data.contentType ?? info.data.metadata?.mimetype,
      Number(info.data.size ?? info.data.metadata?.size));
    if (!spec || spec.bytes > 16 * 1024 * 1024) fail(422, "Не удалось прочитать запись вопроса");

    const original = await storage.download(row.question_path);
    if (original.error) throw original.error;
    if (original.data.size !== spec.bytes) fail(422, "Не удалось прочитать запись вопроса");
    const playback = await prepareRecording(await original.data.arrayBuffer(), spec.type);
    if (!playback) fail(422, "Не удалось подготовить запись к перемотке");

    const current = await detail(db, id);
    if (current.status === "expired" || !current.question_ready || current.question_path !== row.question_path) {
      fail(404, "Запись вопроса недоступна");
    }
    const now = Date.now();
    const retentionDeadline = current.expires_at ? Date.parse(current.expires_at) : Infinity;
    const lifetime = Math.min(QUESTION_PLAYBACK_TTL_S, Math.floor((retentionDeadline - now) / 1000));
    // Reserve enough time for the signed upload and response before the cleanup job is due.
    if (lifetime <= 60) fail(410, "Срок хранения записи истекает");
    const path = `${id}/question-playback/${crypto.randomUUID()}.m4a`;
    const dueAt = new Date(now + lifetime * 1000).toISOString();
    const queued = await db.from("consultation_file_deletions").insert({ path, due_at: dueAt });
    if (queued.error) throw queued.error;

    const saved = await storage.upload(path, playback, { contentType: "audio/mp4", upsert: false, cacheControl: "0" });
    if (saved.error) throw saved.error;
    const remaining = Math.floor((Date.parse(dueAt) - Date.now()) / 1000);
    if (remaining <= 0) fail(410, "Срок хранения записи истекает");
    const signed = await storage.createSignedUrl(path, remaining);
    if (signed.error) throw signed.error;
    return json({ url: signed.data.signedUrl });
  });
}
