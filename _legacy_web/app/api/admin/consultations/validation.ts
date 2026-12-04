import { audioExtensions as extensions, type AudioType } from "../../_utils/consultationAudio";
export { matchesContainer, type AudioType } from "../../_utils/consultationAudio";

export const AUDIO_BUCKET = "consultation-audio";
export const MAX_AUDIO_BYTES = 32 * 1024 * 1024;
export const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const iso = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/;

export function decodeCursor(raw: string) {
  try {
    const [created_at, id] = JSON.parse(Buffer.from(raw, "base64url").toString("utf8"));
    if (typeof created_at === "string" && iso.test(created_at) && Number.isFinite(Date.parse(created_at)) &&
        typeof id === "string" && UUID.test(id)) return { created_at, id };
  } catch { /* Invalid cursor. */ }
  return null;
}

export function encodeCursor(row: { created_at: string; id: string }) {
  // Keep the database microseconds. Date.toISOString() would skip newer ties.
  return Buffer.from(JSON.stringify([row.created_at, row.id])).toString("base64url");
}

export function uploadSpec(mime: unknown, bytes: unknown) {
  if (typeof mime !== "string" || typeof bytes !== "number" || !Number.isInteger(bytes) ||
      bytes < 1 || bytes > MAX_AUDIO_BYTES) return null;
  const type = mime.split(";")[0].trim().toLowerCase();
  if (!Object.hasOwn(extensions, type)) return null;
  return { type: type as AudioType, ext: extensions[type as AudioType], bytes };
}

export function answerPlaybackPath(id: string, uploadPath: string) {
  const name = uploadPath.split("/")[2].split(".")[0];
  return `${id}/playback/${name}.m4a`;
}

export function ownAnswerPath(id: string, path: unknown): path is string {
  if (!UUID.test(id) || typeof path !== "string") return false;
  const [owner, dir, file, ...rest] = path.split("/");
  if (owner !== id || (dir !== "answers" && dir !== "playback") || !file || rest.length) return false;
  const [name, ext, ...extra] = file.split(".");
  return UUID.test(name) && (dir === "playback" ? ext === "m4a" : ["m4a", "ogg", "webm"].includes(ext)) && !extra.length;
}
