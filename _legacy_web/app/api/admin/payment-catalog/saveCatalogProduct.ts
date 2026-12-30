import { createServiceSupabase, errorResponse, json, requireAdmin } from "../../_utils/supabase";
import { findLavaOffer } from "../../account/lava";
import { WIDGET_LOCALES } from "../../../../lib/paymentWidget/copy";
import { CATALOG_SELECT, withLavaOffers } from "./catalogItem";

type PatchBody = {
  title?: string;
  description?: string | null;
  /** Опционально: правка цены (RUB и др. в каталоге). */
  amount?: number;
  active?: boolean;
  /** Оффер Lava (не продукт); null — отвязать. */
  lava_offer_id?: string | null;
  webinar_credits?: number | null;
  webinar_window_days?: number | null;
  letter_subject_i18n?: Record<string, string>;
  letter_body_i18n?: Record<string, string>;
  after_pay_mode?: string;
  automation_id?: string | null;
};

function localeMap(raw: unknown, maxLen: number): Record<string, string> | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const out: Record<string, string> = {};
  for (const locale of WIDGET_LOCALES) {
    const v = (raw as Record<string, unknown>)[locale];
    if (typeof v !== "string") continue;
    const t = v.trim();
    if (t) out[locale] = t.slice(0, maxLen);
  }
  return out;
}

function optionalPositiveInt(value: unknown): number | null | "invalid" {
  if (value === null || value === "") return null;
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0 || n > 1000) return "invalid";
  return n;
}

export async function saveCatalogProduct(req: Request, id: string | null) {
  try {
    await requireAdmin(req);
    const db = createServiceSupabase();
    const { data: current, error: readError } = id === null
      ? { data: null, error: null }
      : await db.from("payment_catalog").select("product_kind,after_pay_mode,automation_id,letter_subject_i18n,letter_body_i18n")
        .eq("id", id).maybeSingle();
    if (readError) throw readError;
    if (id !== null && !current) return json({ error: "Not found" }, { status: 404 });
    const free = !current || current.product_kind === "free";
    const body = (await req.json().catch(() => null)) as PatchBody | null;
    if (!body) return json({ error: "Invalid JSON" }, { status: 400 });

    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };

    if (id === null && !body.title?.trim()) return json({ error: "Укажите название" }, { status: 400 });
    if (free && [body.amount, body.lava_offer_id, body.webinar_credits, body.webinar_window_days].some(v => v !== undefined)) {
      return json({ error: "Для бесплатного продукта не задаются цены, офферы и пропуска" }, { status: 400 });
    }

    if (body.title !== undefined) {
      const title = String(body.title).trim();
      if (!title) return json({ error: "title must be non-empty" }, { status: 400 });
      if (title.length > 128) {
        return json({ error: "title max 128 chars (YooKassa description limit)" }, { status: 400 });
      }
      patch.title = title;
    }

    if (body.description !== undefined) {
      const desc =
        body.description == null ? null : String(body.description).trim() || null;
      if (desc && desc.length > 128) {
        return json(
          { error: "description max 128 chars (YooKassa description limit)" },
          { status: 400 },
        );
      }
      patch.description = desc;
    }

    if (body.amount !== undefined) {
      const amount = Number(body.amount);
      if (!Number.isFinite(amount) || amount <= 0) {
        return json({ error: "amount must be a positive number" }, { status: 400 });
      }
      patch.amount = amount;
    }

    if (body.active !== undefined) {
      patch.active = Boolean(body.active);
    }

    if (body.lava_offer_id !== undefined) {
      const offerId = body.lava_offer_id == null ? "" : String(body.lava_offer_id).trim();
      if (offerId) {
        const found = await findLavaOffer(offerId);
        if (!found) return json({ error: "Оффер Lava не найден" }, { status: 400 });
      }
      patch.lava_offer_id = offerId || null;
    }

    for (const key of ["webinar_credits", "webinar_window_days"] as const) {
      if (body[key] === undefined) continue;
      const n = optionalPositiveInt(body[key]);
      if (n === "invalid") return json({ error: `${key} must be a positive integer` }, { status: 400 });
      patch[key] = n;
    }

    if (body.letter_subject_i18n !== undefined) {
      const map = localeMap(body.letter_subject_i18n, 200);
      if (!map) return json({ error: "letter_subject_i18n must be an object" }, { status: 400 });
      patch.letter_subject_i18n = map;
    }
    if (body.letter_body_i18n !== undefined) {
      const map = localeMap(body.letter_body_i18n, 20000);
      if (!map) return json({ error: "letter_body_i18n must be an object" }, { status: 400 });
      patch.letter_body_i18n = map;
    }

    if (body.after_pay_mode !== undefined) {
      const mode = String(body.after_pay_mode).trim();
      if (mode !== "letter" && mode !== "automation" && !(free && mode === "none")) {
        return json({ error: "Некорректное действие продукта" }, { status: 400 });
      }
      patch.after_pay_mode = mode;
    }
    if (body.automation_id !== undefined) {
      const automationId = body.automation_id == null ? "" : String(body.automation_id).trim();
      patch.automation_id = automationId || null;
    }
    if (free || body.automation_id !== undefined || body.after_pay_mode !== undefined) {
      const mode = patch.after_pay_mode ?? current?.after_pay_mode ?? "none";
      const automationId =
        patch.automation_id !== undefined
          ? (patch.automation_id as string | null)
          : ((current?.automation_id as string | null) ?? null);
      if (mode === "automation") {
        if (!automationId) return json({ error: "Выберите автоцепочку" }, { status: 400 });
        const { data: automation } = await db
          .from("email_automations")
          .select("id, trigger_type, is_active")
          .eq("id", automationId)
          .maybeSingle();
        if (!automation) return json({ error: "Автоцепочка не найдена" }, { status: 400 });
        if (free) {
          const { data: steps, error } = await db.from("email_automation_steps").select("id")
            .eq("automation_id", automationId).limit(1);
          if (error) throw error;
          if (!automation.is_active || automation.trigger_type !== "manual" || !steps?.length) {
            return json({ error: "Выберите включённую цепочку с ручным запуском и хотя бы одним письмом" }, { status: 400 });
          }
        }
        patch.automation_id = automationId;
      } else {
        if (free && mode === "letter") {
          const subject = patch.letter_subject_i18n ?? current?.letter_subject_i18n;
          const bodyText = patch.letter_body_i18n ?? current?.letter_body_i18n;
          if (!subject?.ru?.trim() || !bodyText?.ru?.trim()) {
            return json({ error: "Заполните тему и текст письма на русском" }, { status: 400 });
          }
        }
        patch.after_pay_mode = mode;
        patch.automation_id = null;
      }
    }

    if (Object.keys(patch).length <= 1) {
      return json({ error: "Nothing to update" }, { status: 400 });
    }

    const catalog = db.from("payment_catalog");
    const write = id === null
      ? catalog.insert({ ...patch, provider: "free", tier: "free", product_kind: "free",
          currency: "RUB", amount: 0, product_ref: crypto.randomUUID() })
      : catalog.update(patch).eq("id", id);
    const { data, error } = await write
      .select(CATALOG_SELECT)
      .maybeSingle();
    if (error) throw error;
    if (!data) return json({ error: "Not found" }, { status: 404 });
    const { items } = await withLavaOffers([data as Record<string, unknown>]);
    return json({ item: items[0] });
  } catch (error) {
    return errorResponse(error);
  }
}
