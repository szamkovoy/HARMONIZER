import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export const uuidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

function mac(scope: string, value: string): string {
  const key = process.env.ACCOUNT_CABINET_SECRET?.trim();
  if (!key) throw new Error("Missing required env: ACCOUNT_CABINET_SECRET");
  return createHmac("sha256", key).update(`consultation:v1:${scope}:${value}`).digest("hex");
}

export function draftId(widget: string, request: string): string {
  const h = mac("request", widget + "/" + request);
  return [h.slice(0,8),h.slice(8,12),h.slice(12,16),h.slice(16,20),h.slice(20,32)].join("-");
}

export const sourceHash = (source: string) => mac("source", source);
export const resumeToken = (id: string) => mac("checkout", id);
export const tokenHash = (token: string) => createHash("sha256").update(token).digest("hex");
export const answerToken = (id: string) => id + "." + mac("answer", id);

function equalSignature(input: unknown, expected: string): boolean {
  return typeof input === "string" && /^[a-f0-9]{64}$/.test(input)
    && timingSafeEqual(Buffer.from(input, "hex"), Buffer.from(expected, "hex"));
}

export function verifyResumeToken(id: string, token: string): boolean {
  return uuidPattern.test(id) && equalSignature(token, resumeToken(id));
}

export function verifyAnswerToken(token: string): string | null {
  const parts = token.split(".");
  if (parts.length !== 2 || !uuidPattern.test(parts[0])) return null;
  return equalSignature(parts[1], mac("answer", parts[0])) ? parts[0] : null;
}
