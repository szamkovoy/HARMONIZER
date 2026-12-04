/**
 * Marketing channel transport — Resend or Amazon SES via EMAIL_MARKETING profile.
 * Never used by Auth OTP — OTP uses send-auth-email + EMAIL_OTP.
 *
 * `resendId` on send rows = provider message id (Resend id or SES MessageId).
 */

import { resolveMarketingTransportProfile } from "./emailTransportProfile";
import { sendMarketingEmailViaSes } from "./sesMarketingSend";

export type MarketingSendInput = {
  to: string;
  idempotencyKey?: string;
  singleAttempt?: boolean;
  subject: string;
  html: string;
  text: string;
  /** Omitted for purchase and webinar letters: no List-Unsubscribe header. */
  unsubscribeUrl?: string;
  /** Content locale for From display name (ru → Сергей Замковой, else Sergei Zamkovoi). */
  locale?: string | null;
  tags?: { name: string; value: string }[];
};

export type MarketingSendResult =
  | { ok: true; resendId: string }
  | { ok: false; detail: string; uncertain?: boolean };

/**
 * Letters that look Latin but are Cyrillic. A Russian keyboard or a paste
 * often drops one of these into an otherwise ASCII address, and Resend
 * rejects the whole `to` with "non-ASCII characters".
 */
const CYRILLIC_HOMOGLYPH: Record<string, string> = {
  а: "a",
  е: "e",
  о: "o",
  р: "p",
  с: "c",
  у: "y",
  х: "x",
  к: "k",
  м: "m",
  т: "t",
  і: "i",
  ї: "i",
  ј: "j",
  ѕ: "s",
  һ: "h",
};

const MARKETING_EMAIL_RE = /^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$/;

/**
 * Recipient for Resend/SES. Strips invisible characters, takes the address
 * out of `Name <email>`, and folds Cyrillic lookalikes to Latin.
 * A real non-Latin address (IDN) is refused with a short admin message
 * instead of a raw provider 422.
 */
export function normalizeMarketingRecipient(
  raw: string,
): { ok: true; email: string } | { ok: false; detail: string } {
  let s = raw.normalize("NFKC");
  s = s.replace(/[\u200B-\u200D\uFEFF\u2060\u00AD]/g, "");
  s = s.trim().toLowerCase();
  const angled = s.match(/<([^<>]+)>/);
  if (angled?.[1]) s = angled[1].trim();
  s = s.replace(/\s+/g, "");
  s = [...s].map((ch) => CYRILLIC_HOMOGLYPH[ch] ?? ch).join("");
  if (MARKETING_EMAIL_RE.test(s)) return { ok: true, email: s };
  return {
    ok: false,
    detail:
      "Адрес содержит символ не из латиницы. Введите его ещё раз латиницей, например name@yandex.ru",
  };
}

/** Same rule as Auth OTP: RU Cyrillic name, otherwise Latin. */
export function marketingSenderName(locale?: string | null): string {
  const loc = (locale ?? "ru").trim().toLowerCase().slice(0, 2);
  if (loc === "ru") return "Сергей Замковой";
  return "Sergei Zamkovoi";
}

function formatFrom(fromName: string, fromEmail: string): string {
  const name = fromName.trim();
  if (!name) return fromEmail;
  if (/^[A-Za-z0-9 ._-]+$/.test(name)) return `${name} <${fromEmail}>`;
  const escaped = name.replaceAll("\\", "\\\\").replaceAll('"', '\\"');
  return `"${escaped}" <${fromEmail}>`;
}

export function getMarketingTransportProfile() {
  return resolveMarketingTransportProfile({
    EMAIL_MARKETING: process.env.EMAIL_MARKETING,
  });
}

export function getMarketingFrom(locale?: string | null): {
  fromEmail: string;
  fromName: string;
} {
  const profile = getMarketingTransportProfile();
  // Display name always follows locale (same as OTP). Do not override with a
  // static env string — that would force one name for all languages.
  return {
    fromEmail:
      process.env.MAIL_MARKETING_FROM_EMAIL?.trim() || profile.defaultFromEmail,
    fromName: marketingSenderName(locale),
  };
}

export function getMarketingApiKey(): string {
  const profile = getMarketingTransportProfile();
  if (profile.provider !== "resend" || !profile.resendApiKeyEnv) return "";
  return (process.env[profile.resendApiKeyEnv] ?? "").trim();
}

export function getEmailPublicBaseUrl(): string {
  const explicit = process.env.EMAIL_PUBLIC_BASE_URL?.trim();
  if (explicit) return explicit.replace(/\/$/, "");
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim()
    || process.env.VERCEL_URL?.trim();
  if (vercel) return `https://${vercel.replace(/^https?:\/\//, "")}`;
  return "https://zamkovoi.yoga";
}

/** Plaintext fallback from HTML (very light). */
function listUnsubscribeHeaders(url: string | null | undefined): Record<string, string> | undefined {
  const trimmed = url?.trim();
  if (!trimmed) return undefined;
  return {
    "List-Unsubscribe": `<${trimmed}>`,
    "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
  };
}

export function htmlToPlaintext(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

async function sendViaResend(
  input: MarketingSendInput,
  fromEmail: string,
  fromName: string,
): Promise<MarketingSendResult> {
  const profile = getMarketingTransportProfile();
  const apiKey = getMarketingApiKey();
  if (!apiKey) {
    return {
      ok: false,
      detail: `${profile.resendApiKeyEnv ?? "RESEND_*_API_KEY"} is not set for EMAIL_MARKETING=${profile.id}`,
    };
  }

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      ...(input.idempotencyKey ? { "Idempotency-Key": input.idempotencyKey } : {}),
    },
    ...(input.idempotencyKey ? { signal: AbortSignal.timeout(20_000) } : {}),
    body: JSON.stringify({
      from: formatFrom(fromName, fromEmail),
      to: [input.to],
      subject: input.subject,
      html: input.html,
      text: input.text,
      ...(listUnsubscribeHeaders(input.unsubscribeUrl)
        ? { headers: listUnsubscribeHeaders(input.unsubscribeUrl) }
        : {}),
      tags: input.tags,
    }),
  });

  const bodyText = await res.text().catch(() => "");
  if (!res.ok) {
    return {
      ok: false,
      uncertain: res.status >= 500 || res.status === 409,
      detail: `Resend HTTP ${res.status}${bodyText ? `: ${bodyText.slice(0, 400)}` : ""}`,
    };
  }
  let resendId = "";
  try {
    const parsed = JSON.parse(bodyText) as { id?: string };
    resendId = parsed.id?.trim() ?? "";
  } catch {
    /* ignore */
  }
  if (!resendId) {
    return { ok: false, detail: "Resend response missing id", uncertain: true };
  }
  return { ok: true, resendId };
}

export async function sendMarketingEmail(
  input: MarketingSendInput,
): Promise<MarketingSendResult> {
  const recipient = normalizeMarketingRecipient(input.to);
  if (!recipient.ok) return recipient;
  input = { ...input, to: recipient.email };

  const profile = getMarketingTransportProfile();
  const { fromEmail, fromName } = getMarketingFrom(input.locale);

  if (profile.provider === "amazon") {
    const result = await sendMarketingEmailViaSes({
      fromName,
      fromEmail,
      to: input.to,
      subject: input.subject,
      html: input.html,
      text: input.text,
      unsubscribeUrl: input.unsubscribeUrl,
      singleAttempt: input.singleAttempt,
    });
    if (!result.ok) return result;
    return { ok: true, resendId: result.messageId };
  }

  return sendViaResend(input, fromEmail, fromName);
}

export const MARKETING_BATCH_MAX = 100;

export type MarketingBatchItem = Omit<MarketingSendInput, "tags"> & { key: string };

export type MarketingBatchResult =
  /** Provider accepted the request; `results` is aligned with the input order. */
  | { ok: true; results: ({ ok: true; resendId: string } | { ok: false; detail: string })[] }
  /** Provider refused the whole request and nothing was sent — rows may be re-queued. */
  | { ok: false; sent: false; rateLimited: boolean; detail: string }
  /** Network/timeout — unknown whether the provider sent; rows must stay claimed. */
  | { ok: false; sent: "unknown"; detail: string };

/**
 * Up to 100 letters in one provider request (Resend `/emails/batch`).
 * `idempotencyKey` is reused when a stale batch is retried so the provider
 * dedupes instead of sending twice. SES has no batch endpoint: letters go one
 * by one through `sendMarketingEmail`, which is why the result is per item.
 */
export async function sendMarketingEmailBatch(
  items: MarketingBatchItem[],
  opts: { idempotencyKey: string },
): Promise<MarketingBatchResult> {
  if (items.length === 0) return { ok: true, results: [] };
  if (items.length > MARKETING_BATCH_MAX) {
    return {
      ok: false,
      sent: false,
      rateLimited: false,
      detail: `Batch of ${items.length} exceeds ${MARKETING_BATCH_MAX}`,
    };
  }

  const profile = getMarketingTransportProfile();
  if (profile.provider === "amazon") {
    const results: ({ ok: true; resendId: string } | { ok: false; detail: string })[] = [];
    for (const item of items) {
      results.push(await sendMarketingEmail(item));
    }
    return { ok: true, results };
  }

  const apiKey = getMarketingApiKey();
  if (!apiKey) {
    return {
      ok: false,
      sent: false,
      rateLimited: false,
      detail: `${profile.resendApiKeyEnv ?? "RESEND_*_API_KEY"} is not set for EMAIL_MARKETING=${profile.id}`,
    };
  }

  const normalized = items.map((item) => normalizeMarketingRecipient(item.to));
  const payload: Record<string, unknown>[] = [];
  const payloadIndex: number[] = [];
  normalized.forEach((n, i) => {
    if (!n.ok) return;
    const item = items[i]!;
    const { fromEmail, fromName } = getMarketingFrom(item.locale);
    payload.push({
      from: formatFrom(fromName, fromEmail),
      to: [n.email],
      subject: item.subject,
      html: item.html,
      text: item.text,
      ...(listUnsubscribeHeaders(item.unsubscribeUrl)
        ? { headers: listUnsubscribeHeaders(item.unsubscribeUrl) }
        : {}),
    });
    payloadIndex.push(i);
  });

  const results: ({ ok: true; resendId: string } | { ok: false; detail: string })[] =
    normalized.map((n) => (n.ok ? { ok: false, detail: "not sent" } : n));
  if (payload.length === 0) return { ok: true, results };

  let res: Response;
  let bodyText = "";
  try {
    res = await fetch("https://api.resend.com/emails/batch", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "Idempotency-Key": opts.idempotencyKey,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(60_000),
    });
    bodyText = await res.text().catch(() => "");
  } catch (err) {
    return {
      ok: false,
      sent: "unknown",
      detail: err instanceof Error ? err.message : "Resend batch request failed",
    };
  }

  if (!res.ok) {
    // 5xx after the body was read: the provider may or may not have queued it.
    if (res.status >= 500) {
      return { ok: false, sent: "unknown", detail: `Resend HTTP ${res.status}: ${bodyText.slice(0, 400)}` };
    }
    return {
      ok: false,
      sent: false,
      rateLimited: res.status === 429,
      detail: `Resend HTTP ${res.status}${bodyText ? `: ${bodyText.slice(0, 400)}` : ""}`,
    };
  }

  let ids: (string | undefined)[] = [];
  try {
    const parsed = JSON.parse(bodyText) as { data?: { id?: string }[] };
    ids = (parsed.data ?? []).map((d) => d.id?.trim());
  } catch {
    return { ok: false, sent: "unknown", detail: "Resend batch response is not JSON" };
  }
  if (ids.length !== payload.length) {
    return {
      ok: false,
      sent: "unknown",
      detail: `Resend batch returned ${ids.length} ids for ${payload.length} letters`,
    };
  }
  ids.forEach((id, j) => {
    const i = payloadIndex[j]!;
    results[i] = id ? { ok: true, resendId: id } : { ok: false, detail: "Resend response missing id" };
  });
  return { ok: true, results };
}

/** Soft rate limit between provider calls. */
export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
