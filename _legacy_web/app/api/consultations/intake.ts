import { audioExtensions, matchesContainer, type AudioType } from "../_utils/consultationAudio";
import { createServiceSupabase } from "../_utils/supabase";
import { draftId, resumeToken, sourceHash, tokenHash, uuidPattern, verifyResumeToken } from "../_utils/consultationTokens";
import { clientIpFromHeaders, PROXY_CLIENT_IP_HEADER } from "../_utils/ipCountry";
import { loadWidget, widgetJson } from "../widget/widgetServer";

type Body = Record<string, unknown>;
type Database = ReturnType<typeof createServiceSupabase>;
const bucket = "consultation-audio";
const fail = (status: number, error: string) => widgetJson({ error }, { status });

export function parseQuestion(body: Body) {
  if (typeof body.text === "string" && body.text.trim() && body.text.trim().length <= 12000 && body.contentType == null) {
    return { text: body.text.trim(), ext: null, mime: null, bytes: null };
  }
  const mime = typeof body.contentType === "string" ? body.contentType.split(";")[0].trim().toLowerCase() : "";
  const ext = Object.hasOwn(audioExtensions, mime) ? audioExtensions[mime as AudioType] : null;
  if (!ext || body.text != null || typeof body.bytes !== "number" || !Number.isSafeInteger(body.bytes)
      || body.bytes < 1 || body.bytes > 16 * 1024 * 1024 || typeof body.duration !== "number"
      || !Number.isFinite(body.duration) || body.duration <= 0 || body.duration > 901) return null;
  return { text: null, ext, mime, bytes: body.bytes };
}

async function draft(db: Database, body: Body, req: Request) {
  if (typeof body.widgetId !== "string" || !uuidPattern.test(body.widgetId)
      || typeof body.requestId !== "string" || !uuidPattern.test(body.requestId)) return fail(400, "bad_request");
  const question = parseQuestion(body);
  if (!question) return fail(400, "bad_question");
  const widget = await loadWidget(db, body.widgetId);
  if (!widget?.active || !widget.catalog?.active || widget.catalog.product_kind !== "one_time" || !widget.config.consultation)
    return fail(404, "unavailable");

  const id = draftId(widget.id, body.requestId);
  const token = resumeToken(id);
  const path = question.ext ? `${id}/question.${question.ext}` : null;
  const source = req.headers.get(PROXY_CLIENT_IP_HEADER) || clientIpFromHeaders(req.headers) || "unknown";
  const { data: result, error } = await db.rpc("reserve_consultation_draft", {
    p_id: id, p_widget: widget.id, p_resume: tokenHash(token), p_source: sourceHash(source),
    p_text: question.text, p_path: path, p_bytes: question.bytes, p_mime: question.mime,
  });
  if (error) throw error;
  if (result === "limited") return fail(429, "too_many");
  if (result === "conflict") return fail(409, "conflict");
  if (!path) return widgetJson({ id, token });
  if (result === "existing") {
    const confirmed = await existing(db, { id, token }, "confirm");
    if (confirmed.ok) return widgetJson({ id, token, ready: true });
    if (confirmed.status !== 409) return confirmed;
  }
  const ticket = await db.storage.from(bucket).createSignedUploadUrl(path, { upsert: false });
  if (ticket.error) throw ticket.error;
  return widgetJson({ id, token, uploadUrl: ticket.data.signedUrl });
}

async function existing(db: Database, body: Body, action: "confirm" | "resume") {
  if (typeof body.id !== "string" || typeof body.token !== "string" || !verifyResumeToken(body.id, body.token))
    return fail(404, "unavailable");
  const { data: row, error } = await db.from("consultations")
    .select("id,widget_id,status,expires_at,question_ready,question_path,question_mime,question_bytes,buyer_name,buyer_email")
    .eq("id", body.id).eq("resume_hash", tokenHash(body.token)).maybeSingle();
  if (error) throw error;
  if (!row || (action === "resume" && row.widget_id !== body.widgetId)) return fail(404, "unavailable");
  if (!["pending","draft"].includes(row.status) || !row.expires_at || Date.parse(row.expires_at) <= Date.now())
    return fail(410, "unavailable");
  if (action === "resume") return row.question_ready
    ? widgetJson({ name: row.buyer_name ?? "", email: row.buyer_email ?? "" }) : fail(409, "upload_incomplete");
  if (row.question_ready) return widgetJson({ ok: true });
  if (!row.question_path || row.status !== "draft") return fail(409, "invalid_state");
  const { data: file, error: infoError } = await db.storage.from(bucket).info(row.question_path);
  if (infoError || !file) return fail(409, "upload_incomplete");
  const mime = String(file.contentType ?? file.metadata?.mimetype ?? "").split(";")[0].trim().toLowerCase();
  if (Number(file.size ?? file.metadata?.size) !== row.question_bytes || mime !== row.question_mime)
    return fail(422, "invalid_file");
  const storage = db.storage.from(bucket);
  const signed = await storage.createSignedUrl(row.question_path, 60);
  if (signed.error) throw signed.error;
  // Read only the container header, even if a storage gateway ignores Range.
  const header = await fetch(signed.data.signedUrl, {
    headers: { Range: "bytes=0-15" }, cache: "no-store", signal: AbortSignal.timeout(6000),
  });
  const reader = header.body?.getReader();
  if (!header.ok || !reader) {
    await reader?.cancel();
    return fail(503, "temporarily_unavailable");
  }
  const bytes = new Uint8Array(16);
  let length = 0;
  try {
    while (length < bytes.length) {
      const part = await reader.read();
      if (part.done) break;
      const slice = part.value.subarray(0, bytes.length - length);
      bytes.set(slice, length);
      length += slice.length;
    }
  } finally { await reader.cancel(); }
  if (!matchesContainer(bytes.subarray(0, length), mime as AudioType)) return fail(422, "invalid_file");
  const complete = await db.from("consultations").update({ question_ready: true })
    .eq("id", row.id).eq("status", "draft").gt("expires_at", new Date().toISOString()).select("id").maybeSingle();
  if (complete.error) throw complete.error;
  return complete.data ? widgetJson({ ok: true }) : fail(410, "unavailable");
}

export async function intake(req: Request, action: "draft" | "confirm" | "resume") {
  // 12k unicode characters fit even with JSON escaping in this envelope.
  const limit = 96 * 1024;
  if (Number(req.headers.get("content-length")) > limit) return fail(413, "too_large");
  const reader = req.body?.getReader();
  if (!reader) return fail(400, "bad_request");
  let body: Body;
  try {
    let size = 0;
    const chunks: Uint8Array[] = [];
    for (;;) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.byteLength;
      if (size > limit) { await reader.cancel(); return fail(413, "too_large"); }
      chunks.push(part.value);
    }
    body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (!body || typeof body !== "object" || Array.isArray(body)) return fail(400, "bad_request");
  } catch { return fail(400, "bad_request"); }
  try {
    const db = createServiceSupabase();
    return action === "draft" ? await draft(db, body, req) : await existing(db, body, action);
  } catch (error) {
    console.error("[consultation-intake]", action, error instanceof Error ? error.name : "database_or_storage");
    return fail(503, "temporarily_unavailable");
  }
}
