import { createServiceSupabase, errorResponse, json, requireAdmin } from "../../../_utils/supabase";
import { loadUnsuccessfulPayments } from "../../_utils/unsuccessfulPayments";

export const runtime = "nodejs";
export const maxDuration = 60;

/** Неуспешные одним списком: failed, брошенный pending старше часа, cancelled с renewal/lapsed. Оплата того же продукта в течение 3 суток строку скрывает. */
export async function GET(req: Request) {
  try {
    await requireAdmin(req);
    const lists = await loadUnsuccessfulPayments(createServiceSupabase());
    return json(lists);
  } catch (error) {
    return errorResponse(error);
  }
}
