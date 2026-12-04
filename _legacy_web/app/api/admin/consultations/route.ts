import { json } from "../../_utils/supabase";
import { adminConsultation, fail, summaryFields } from "./service";
import { decodeCursor, encodeCursor } from "./validation";

export async function GET(req: Request) {
  return adminConsultation(req, async db => {
    const params = new URL(req.url).searchParams;
    const size = Number(params.get("limit") ?? 40);
    if (!Number.isInteger(size) || size < 1 || size > 100) fail(400, "Некорректный размер страницы");
    let query = db.from("consultations").select(summaryFields)
      .order("created_at", { ascending: false }).order("id", { ascending: false }).limit(size + 1);
    if (params.get("needsResponse") === "1") query = query.eq("status", "paid");
    if (params.has("cursor")) {
      const cursor = decodeCursor(params.get("cursor")!);
      if (!cursor) fail(400, "Некорректный курсор");
      query = query.or(`created_at.lt.${cursor.created_at},and(created_at.eq.${cursor.created_at},id.lt.${cursor.id})`);
    }
    const { data, error } = await query;
    if (error) throw error;
    const items = data.slice(0, size);
    return json({ items, nextCursor: data.length > size ? encodeCursor(items[size - 1]) : null });
  });
}
