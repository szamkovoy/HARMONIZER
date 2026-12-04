import { json } from "../../../../_utils/supabase";
import { adminConsultation, detail, fail } from "../../service";
import { answerPlaybackPath, AUDIO_BUCKET, ownAnswerPath, uploadSpec } from "../../validation";
import { prepareRecording } from "../../prepareRecording";

export const maxDuration = 60;

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return adminConsultation(req, async db => {
    const { id } = await ctx.params;
    const body = await req.json().catch(() => null);
    if (!body || !Number.isSafeInteger(body.revision) || body.revision < 0) fail(400, "Некорректный запрос");
    const row = await detail(db, id);
    const storage = db.storage.from(AUDIO_BUCKET);
    const uploadPath = ownAnswerPath(id, body.path) && body.path.startsWith(id + "/answers/") ? body.path : null;
    const finalPath = uploadPath ? answerPlaybackPath(id, uploadPath) : null;
    if (body.action === "publish" && finalPath && row.status === "answered" &&
        row.answer_path === finalPath && row.revision === body.revision + 1) return json({ revision: row.revision });
    if (!row.paid_contract_id || !["paid", "answered"].includes(row.status) || row.revision !== body.revision)
      fail(409, "Консультация изменилась. Обновите карточку.");
    if (body.action === "upload") {
      const spec = uploadSpec(body.contentType, body.bytes);
      if (!spec) fail(400, "Нужна запись WebM, MP4 или Ogg до 32 МиБ");
      const path = `${id}/answers/${crypto.randomUUID()}.${spec.ext}`;
      const reservation = await db.from("consultation_answer_uploads").insert({
        path, playback_path: answerPlaybackPath(id, path), consultation_id: id, expected_revision: row.revision, bytes: spec.bytes, content_type: spec.type,
      });
      if (reservation.error) throw reservation.error;
      const { data, error } = await storage.createSignedUploadUrl(path, { upsert: false });
      if (error) throw error;
      return json({ path, token: data.token, contentType: spec.type });
    }
    if (body.action !== "publish" || !uploadPath || !finalPath) fail(400, "Некорректная запись");
    const { data: ticket, error } = await db.from("consultation_answer_uploads")
      .select("bytes,content_type").eq("path", uploadPath).eq("consultation_id", id)
      .eq("expected_revision", body.revision).gt("publish_until", new Date().toISOString()).maybeSingle();
    if (error) throw error;
    if (!ticket) fail(409, "Срок загрузки истёк. Загрузите запись ещё раз.");
    const info = await storage.info(uploadPath);
    if (info.error || !info.data) fail(409, "Загрузка не завершена");
    const bytes = Number(info.data.size ?? info.data.metadata?.size);
    const mime = String(info.data.contentType ?? info.data.metadata?.mimetype ?? "").split(";")[0];
    const spec = uploadSpec(mime, bytes);
    if (!spec || bytes !== ticket.bytes || mime !== ticket.content_type) fail(422, "Файл не соответствует заявленной записи");
    const file = await storage.download(uploadPath);
    if (file.error) throw file.error;
    if (file.data.size !== bytes) fail(422, "Не удалось прочитать аудиозапись");
    const recording = await prepareRecording(await file.data.arrayBuffer(), spec.type);
    if (!recording) fail(422, "Не удалось прочитать аудиозапись");
    const saved = await storage.upload(finalPath, recording, { contentType: "audio/mp4", upsert: true, cacheControl: "0" });
    if (saved.error) throw saved.error;
    const published = await db.rpc("publish_consultation_answer", {
      p_id: id, p_path: uploadPath, p_revision: body.revision,
    });
    if (published.error) throw published.error;
    if (published.data == null) fail(409, "Консультация изменилась. Обновите карточку.");
    return json({ revision: published.data });
  });
}
